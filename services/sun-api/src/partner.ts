import { deriveKeyCode, hashKeyCode, normalizeKeyCode, safeEqual, uuid } from './crypto';
import { getLimits, type Env } from './env';
import { ApiError } from './errors';

/**
 * 合作方（例如短剧站 Dramapx）的服务器按需领取 Key。
 * 配置在环境变量 PARTNERS_JSON（用 wrangler secret 设置）：
 *   {"dramapx":{"secret":"≥32 位随机串","amounts":[100000,200000],"dailyCap":5000,"keyTtlDays":90}}
 */
export interface PartnerConfig {
  secret: string;
  /** 允许发的面额（Sun）。不在列表里的一律拒绝 */
  amounts: number[];
  /** 每天最多发多少个 Key（按统计时区分天） */
  dailyCap: number;
  /** Key 有效天数；不填表示不过期 */
  keyTtlDays?: number;
}

export function getPartners(env: Env): Record<string, PartnerConfig> {
  if (!env.PARTNERS_JSON) return {};
  try {
    const raw = JSON.parse(env.PARTNERS_JSON) as Record<string, Partial<PartnerConfig>>;
    const out: Record<string, PartnerConfig> = {};
    for (const [id, p] of Object.entries(raw)) {
      if (
        /^[a-z0-9][a-z0-9-]{1,30}$/.test(id) &&
        typeof p.secret === 'string' &&
        p.secret.length >= 32 &&
        Array.isArray(p.amounts) &&
        p.amounts.every((a) => Number.isInteger(a) && a > 0) &&
        Number.isInteger(p.dailyCap) &&
        p.dailyCap! > 0
      ) {
        out[id] = {
          secret: p.secret,
          amounts: p.amounts,
          dailyCap: p.dailyCap!,
          keyTtlDays:
            Number.isInteger(p.keyTtlDays) && p.keyTtlDays! > 0 ? p.keyTtlDays : undefined,
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** Authorization: Bearer <partnerId>.<secret> */
export async function authPartner(env: Env, header: string | undefined) {
  const m = /^Bearer ([a-z0-9-]+)\.(.+)$/.exec(header ?? '');
  if (!m) return null;
  const cfg = getPartners(env)[m[1]!];
  // 没有这个合作方时也做一次比较，避免通过耗时判断合作方是否存在
  const ok = await safeEqual(m[2]!, cfg?.secret ?? 'no-such-partner');
  return cfg && ok ? { id: m[1]!, cfg } : null;
}

interface IssueRow {
  key_id: string;
  amount: number;
  redeemed_at: number | null;
  expires_at: number | null;
}

const findIssue = (db: D1Database, partner: string, requestId: string) =>
  db
    .prepare(
      `SELECT i.key_id, i.amount, k.redeemed_at, b.expires_at
       FROM partner_issues i JOIN keys k ON k.id = i.key_id JOIN key_batches b ON b.id = k.batch_id
       WHERE i.partner = ? AND i.request_id = ?`,
    )
    .bind(partner, requestId)
    .first<IssueRow>();

/**
 * 发一个 Key。按 (partner, requestId) 幂等：
 * Key 是由服务端密钥和 requestId 确定地算出来的，所以重试会拿到同一个 Key，
 * 而数据库里仍然只有哈希。
 */
export async function issueKey(
  env: Env,
  partner: { id: string; cfg: PartnerConfig },
  input: { requestId: string; amount: number; userRef?: string },
  now: number,
) {
  const db = env.DB;
  const { id, cfg } = partner;
  if (!cfg.amounts.includes(input.amount))
    throw new ApiError('BAD_REQUEST', `amount must be one of: ${cfg.amounts.join(', ')}`);

  const code = await deriveKeyCode(env.KEY_PEPPER, `${id}|${input.requestId}`);
  const result = (row: IssueRow) => ({
    code,
    amount: row.amount,
    requestId: input.requestId,
    expiresAt: row.expires_at,
    redeemed: row.redeemed_at !== null,
  });

  const existing = await findIssue(db, id, input.requestId);
  if (existing) {
    if (existing.amount !== input.amount)
      throw new ApiError('ORDER_MISMATCH', 'requestId was already used with a different amount');
    return result(existing);
  }

  const tz = getLimits(env).statsTzOffsetMin * 60_000;
  const day = Math.floor((now + tz) / 86_400_000);
  const dayStart = day * 86_400_000 - tz;
  const today = await db
    .prepare('SELECT COUNT(*) AS n FROM partner_issues WHERE partner = ? AND created_at >= ?')
    .bind(id, dayStart)
    .first<{ n: number }>();
  if ((today?.n ?? 0) >= cfg.dailyCap)
    throw new ApiError('RATE_LIMITED', 'daily issue cap reached', {
      retryAfter: Math.ceil((dayStart + 86_400_000 - now) / 1000),
    });

  // 每个合作方每天每个面额一个批次，后台的批次列表里能看到发放和兑换进度
  const date = new Date(day * 86_400_000).toISOString().slice(0, 10);
  const batchId = `b_${id}_${date}_${input.amount}`;
  const expiresAt = cfg.keyTtlDays ? dayStart + (cfg.keyTtlDays + 1) * 86_400_000 : null;
  const keyId = `k_${uuid()}`;
  const codeHash = await hashKeyCode(env.KEY_PEPPER, normalizeKeyCode(code)!);
  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO key_batches (id, kind, amount, count, source, note, expires_at, created_at)
         VALUES (?, 'generated', ?, 0, ?, ?, ?, ?)`,
      )
      .bind(batchId, input.amount, id, `API 发放 ${date}`, expiresAt, now),
    db
      .prepare(
        `UPDATE key_batches SET count = count + 1 WHERE id = ?1
         AND NOT EXISTS (SELECT 1 FROM partner_issues WHERE partner = ?2 AND request_id = ?3)`,
      )
      .bind(batchId, id, input.requestId),
    db
      .prepare(
        `INSERT INTO keys (id, code_hash, hint, batch_id, kind, amount)
         SELECT ?1, ?2, ?3, ?4, 'generated', ?5
         WHERE NOT EXISTS (SELECT 1 FROM partner_issues WHERE partner = ?6 AND request_id = ?7)`,
      )
      .bind(keyId, codeHash, code.slice(-4), batchId, input.amount, id, input.requestId),
    db
      .prepare(
        `INSERT OR IGNORE INTO partner_issues (partner, request_id, key_id, amount, user_ref, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(id, input.requestId, keyId, input.amount, input.userRef ?? null, now),
  ]);

  const row = await findIssue(db, id, input.requestId);
  if (!row) throw new ApiError('INTERNAL');
  if (row.amount !== input.amount)
    throw new ApiError('ORDER_MISMATCH', 'requestId was already used with a different amount');
  return result(row);
}

/** 查某次发放的 Key 有没有被兑换（不返回 Key 明文之外的任何玩家信息）。 */
export async function issueStatus(db: D1Database, partnerId: string, requestId: string) {
  const row = await findIssue(db, partnerId, requestId);
  if (!row) throw new ApiError('NOT_FOUND', 'unknown requestId');
  return {
    requestId,
    amount: row.amount,
    expiresAt: row.expires_at,
    redeemed: row.redeemed_at !== null,
    redeemedAt: row.redeemed_at,
  };
}
