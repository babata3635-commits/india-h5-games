import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import { createApp } from '../src/app';
import type { Env } from '../src/env';

export const ADMIN = 'test-admin-token-0123456789abcdef';

/** 把迁移文件拆成单条语句（触发器的 BEGIN…END 里有分号，要整体保留）。 */
export function splitSql(sql: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (const line of sql.split('\n')) {
    if (line.trim().startsWith('--') || !line.trim()) continue;
    cur += line + '\n';
    const t = cur.trim();
    const isTrigger = /^CREATE TRIGGER/i.test(t);
    if (isTrigger ? /END;$/i.test(t) : t.endsWith(';')) {
      out.push(t);
      cur = '';
    }
  }
  return out;
}

export async function setup(overrides: Partial<Env> = {}) {
  const proxy = await getPlatformProxy<{ DB: D1Database }>({ persist: false });
  const db = proxy.env.DB;
  const dir = join(__dirname, '../migrations');
  for (const f of readdirSync(dir).sort()) {
    for (const stmt of splitSql(readFileSync(join(dir, f), 'utf8'))) await db.prepare(stmt).run();
  }
  // 其他测试按"没有新人奖励"写的余额；奖励本身在 bonus.test.ts 里测（会删掉这一行）
  await db
    .prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ('bonus', '{"guestStart":0,"register":0}', 0)`,
    )
    .run();
  // 好友互转的老用例按"新账号马上能转"写；转出方的账号年龄/局数门槛在 economy.test.ts 里测
  await db
    .prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES ('transfers', '{"senderMinHours":0,"senderMinPlays":0}', 0)`,
    )
    .run();
  const env: Env = {
    DB: db,
    TOKEN_SECRET: 'test-token-secret-0123456789abcdef-xyz',
    KEY_PEPPER: 'test-key-pepper-0123456789abcdef-xyz',
    ADMIN_TOKEN: ADMIN,
    ALLOWED_ORIGINS: 'https://lobby.test',
    LEGACY_KEYS_ENABLED: 'false',
    ...overrides,
  };
  const app = createApp();

  const call = async (
    method: string,
    path: string,
    opts: {
      token?: string;
      body?: unknown;
      ip?: string;
      env?: Partial<Env>;
      country?: string;
    } = {},
  ) => {
    if (method === 'GET') opts = { ...opts, body: undefined };
    const headers: Record<string, string> = { 'cf-connecting-ip': opts.ip ?? '10.0.0.1' };
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    if (opts.country) headers['cf-ipcountry'] = opts.country;
    if (opts.body !== undefined) headers['content-type'] = 'application/json';
    const res = await app.request(
      `http://api.test/v1${path}`,
      { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) },
      { ...env, ...opts.env },
    );
    const text = await res.text();
    let json: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
    try {
      json = JSON.parse(text);
    } catch {
      /* csv */
    }
    return { status: res.status, json, text, headers: res.headers };
  };

  let n = 0;
  const guest = async (ip?: string) => {
    const r = await call('POST', '/auth/guest', {
      body: { deviceId: `device-${Date.now()}-${n++}-abcdef` },
      ip,
    });
    return r.json as { token: string; userId: string };
  };
  const mintKeys = async (count: number, amount: number, extra: Record<string, unknown> = {}) => {
    const r = await call('POST', '/admin/keys/batch', {
      token: ADMIN,
      body: { count, amount, source: 'test', ...extra },
    });
    return r.json as { batchId: string; keys: string[] };
  };
  /** 新建一个游客并直接充到指定余额（走真实的生成 Key → 兑换流程） */
  const fundedGuest = async (amount: number) => {
    const g = await guest();
    const { keys } = await mintKeys(1, amount);
    await call('POST', '/keys/redeem', { token: g.token, body: { code: keys[0] } });
    return g;
  };

  return { db, env, app, call, guest, mintKeys, fundedGuest, dispose: () => proxy.dispose() };
}

export type T = Awaited<ReturnType<typeof setup>>;
