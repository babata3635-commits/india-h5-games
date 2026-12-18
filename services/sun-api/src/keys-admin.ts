import { generateKeyCode, hashKeyCode, normalizeKeyCode, uuid } from './crypto';
import type { Env } from './env';
import { ApiError, bad } from './errors';

const ROWS_PER_STMT = 16; // 每行 6 个参数，D1 单条语句最多 100 个参数

async function insertKeys(
  env: Env,
  batch: D1PreparedStatement,
  rows: { code: string; amount: number }[],
  batchId: string,
  kind: 'generated' | 'legacy',
) {
  const db = env.DB;
  const stmts = [batch];
  for (let i = 0; i < rows.length; i += ROWS_PER_STMT) {
    const chunk = rows.slice(i, i + ROWS_PER_STMT);
    const args: unknown[] = [];
    for (const r of chunk) {
      const normalized = normalizeKeyCode(r.code);
      if (!normalized) throw bad(`invalid key code: ${r.code}`);
      args.push(
        `k_${uuid()}`,
        await hashKeyCode(env.KEY_PEPPER, normalized),
        normalized.slice(-4),
        batchId,
        kind,
        r.amount,
      );
    }
    stmts.push(
      db
        .prepare(
          `INSERT INTO keys (id, code_hash, hint, batch_id, kind, amount) VALUES ${chunk
            .map(() => '(?, ?, ?, ?, ?, ?)')
            .join(', ')}`,
        )
        .bind(...args),
    );
  }
  try {
    await db.batch(stmts); // 一个事务：要么整批成功，要么一个都不写
  } catch (e) {
    if (String(e).includes('UNIQUE')) throw new ApiError('BAD_REQUEST', 'some keys already exist');
    throw e;
  }
}

export interface BatchInput {
  count: number;
  amount: number;
  source: string;
  note?: string;
  expiresAt?: number;
}

/** 生成一批新 Key。明文只在这里返回一次，数据库只存哈希。 */
export async function createBatch(env: Env, input: BatchInput, now: number) {
  const batchId = `b_${uuid()}`;
  const codes = Array.from({ length: input.count }, generateKeyCode);
  await insertKeys(
    env,
    env.DB.prepare(
      `INSERT INTO key_batches (id, kind, amount, count, source, note, expires_at, created_at)
       VALUES (?, 'generated', ?, ?, ?, ?, ?, ?)`,
    ).bind(
      batchId,
      input.amount,
      input.count,
      input.source,
      input.note ?? null,
      input.expiresAt ?? null,
      now,
    ),
    codes.map((code) => ({ code, amount: input.amount })),
    batchId,
    'generated',
  );
  return {
    batchId,
    amount: input.amount,
    source: input.source,
    expiresAt: input.expiresAt ?? null,
    keys: codes,
  };
}

/**
 * 导入已经发出去的旧 Key 清单（KH100-XXXX 这类）。只有清单里的才认；
 * 而且要 LEGACY_KEYS_ENABLED=true 才能兑换。
 */
export async function importLegacy(
  env: Env,
  rows: { code: string; amount: number }[],
  source: string,
  note: string | undefined,
  now: number,
) {
  const batchId = `b_${uuid()}`;
  await insertKeys(
    env,
    env.DB.prepare(
      `INSERT INTO key_batches (id, kind, count, source, note, created_at) VALUES (?, 'legacy', ?, ?, ?, ?)`,
    ).bind(batchId, rows.length, source, note ?? null, now),
    rows,
    batchId,
    'legacy',
  );
  return { batchId, imported: rows.length };
}

export async function listBatches(db: D1Database, limit: number) {
  const { results } = await db
    .prepare(
      `SELECT b.id AS batchId, b.kind, b.amount, b.count, b.source, b.note,
              b.expires_at AS expiresAt, b.revoked_at AS revokedAt, b.created_at AS createdAt,
              (SELECT COUNT(*) FROM keys k WHERE k.batch_id = b.id AND k.redeemed_by IS NOT NULL) AS redeemed,
              (SELECT COALESCE(SUM(amount), 0) FROM keys k WHERE k.batch_id = b.id AND k.redeemed_by IS NOT NULL) AS redeemedAmount
       FROM key_batches b ORDER BY b.created_at DESC LIMIT ?`,
    )
    .bind(limit)
    .all();
  return results;
}

/** 作废一批 Key：还没兑换的不能再兑换，已经兑换的不受影响。 */
export async function revokeBatch(db: D1Database, batchId: string, now: number) {
  const r = await db
    .prepare('UPDATE key_batches SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
    .bind(now, batchId)
    .run();
  if (r.meta.changes !== 1) {
    const b = await db.prepare('SELECT id FROM key_batches WHERE id = ?').bind(batchId).first();
    if (!b) throw new ApiError('NOT_FOUND', 'batch not found');
  }
  return { ok: true };
}

/** 客服查询：某个 Key 是否存在、是否已被兑换（不返回明文）。 */
export async function lookupKey(env: Env, code: string) {
  const normalized = normalizeKeyCode(code);
  if (!normalized) throw bad('invalid key code');
  const row = await env.DB.prepare(
    `SELECT k.id AS keyId, k.kind, k.amount, k.batch_id AS batchId, k.redeemed_by AS redeemedBy,
            k.redeemed_at AS redeemedAt, b.source, b.revoked_at AS revokedAt, b.expires_at AS expiresAt
     FROM keys k JOIN key_batches b ON b.id = k.batch_id WHERE k.code_hash = ?`,
  )
    .bind(await hashKeyCode(env.KEY_PEPPER, normalized))
    .first();
  if (!row) throw new ApiError('NOT_FOUND', 'key not found');
  return row;
}

export function keysToCsv(b: Awaited<ReturnType<typeof createBatch>>): string {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const exp = b.expiresAt ? new Date(b.expiresAt).toISOString() : '';
  return (
    'code,amount,batch_id,source,expires_at\n' +
    b.keys.map((k) => [k, b.amount, b.batchId, esc(b.source), exp].join(',')).join('\n') +
    '\n'
  );
}
