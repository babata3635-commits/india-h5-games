import { hashDevice, hashKeyCode, normalizeKeyCode, signTicket, uuid } from './crypto';
import { getLimits, type Env } from './env';
import { ApiError } from './errors';
import { resolvePrice, type Item } from './prices';
import { vipRedeemBonus, xpForSpend } from '@khelo/sun-vip';
import { getVip } from './vip';
import { getSetting } from './settings';
import { xpView } from './economy';

export interface UserRow {
  id: string;
  balance: number;
  stars: number;
  status: 'active' | 'banned';
  created_at: number;
  last_seen_at: number;
}

/** 游客登录：同一个 deviceId 永远对应同一个用户。只存 deviceId 的哈希。 */
export async function guestLogin(env: Env, deviceId: string, now: number, welcomeBonus = 0) {
  const db = env.DB;
  const deviceHash = await hashDevice(env.KEY_PEPPER, deviceId);
  const row = await db
    .prepare(
      `INSERT INTO users (id, device_hash, created_at, last_seen_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (device_hash) DO UPDATE SET last_seen_at = excluded.last_seen_at
       RETURNING id, status, created_at`,
    )
    .bind(`u_${uuid()}`, deviceHash, now, now)
    .first<{ id: string; status: string; created_at: number }>();
  if (!row) throw new ApiError('INTERNAL');
  // 被封禁的游客照样能登录（只读，能看到封禁原因）；写操作由 app.ts 的 auth 中间件拒绝
  const isNew = row.created_at === now;
  if (isNew && welcomeBonus > 0) {
    // 每个用户最多一笔：账本里已有 bonus 记录时两条语句都不生效
    await db.batch([
      db
        .prepare(
          `UPDATE users SET balance = balance + ?2
           WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM ledger WHERE type = 'bonus' AND ref = ?1)`,
        )
        .bind(row.id, welcomeBonus),
      db
        .prepare(
          `INSERT OR IGNORE INTO ledger (user_id, type, amount, balance_after, ref, note, created_at)
           SELECT id, 'bonus', ?2, balance, id, 'welcome', ?3 FROM users WHERE id = ?1`,
        )
        .bind(row.id, welcomeBonus, now),
    ]);
  }
  return { userId: row.id, isNew };
}

export async function getUser(db: D1Database, userId: string): Promise<UserRow> {
  const u = await db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<UserRow>();
  if (!u) throw new ApiError('UNAUTHORIZED', 'unknown user');
  return u;
}

// ---------- Key 兑换 ----------

export type RedeemFailure = 'KEY_INVALID' | 'KEY_USED';

/**
 * 兑换 Key。整个过程是一个事务（D1 batch）：
 * 1) 把 Key 标记为已被该用户兑换（只有未兑换、未作废、未过期的才会命中）
 * 2) 给用户加余额  3) 写账本
 * 第 1 步没命中时后两步都不会生效，所以同一个 Key 并发兑换也只会成功一次。
 */
export async function redeemKey(
  env: Env,
  userId: string,
  code: string,
  now: number,
): Promise<
  | {
      ok: true;
      redemptionId: string;
      credited: number;
      vipBonus: number;
      vipLevel: number | null;
      balance: number;
    }
  | { ok: false; reason: RedeemFailure }
> {
  const normalized = normalizeKeyCode(code);
  if (!normalized) return { ok: false, reason: 'KEY_INVALID' };
  // 专属 Key（排行榜奖励，keys.owner_user_id）只有本人能兑换，也不享受 VIP 加赠。
  // VIP 加赠：按兑换前的等级。比例放进同一个事务里按 Key 面额算，Key 没兑换成功就不会生效。
  const vip = await getVip(env.DB, userId); // 游客为 null：没有加赠
  const bonusPct = vip?.redeemBonusPct ?? 0;
  const codeHash = await hashKeyCode(env.KEY_PEPPER, normalized);
  const legacyOk = env.LEGACY_KEYS_ENABLED === 'true' ? 1 : 0;
  const redemptionId = `r_${uuid()}`;
  const db = env.DB;

  const [mark, credit, , bonus] = await db.batch<{ balance: number; amount: number }>([
    db
      .prepare(
        `UPDATE keys SET redeemed_by = ?1, redeemed_at = ?2, redemption_id = ?3
         WHERE code_hash = ?4 AND redeemed_by IS NULL
           AND (kind = 'generated' OR ?5 = 1)
           AND (owner_user_id IS NULL OR owner_user_id = ?1)
           AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND status = 'active')
           AND EXISTS (SELECT 1 FROM key_batches b WHERE b.id = keys.batch_id
                       AND b.revoked_at IS NULL AND (b.expires_at IS NULL OR b.expires_at > ?2))
         RETURNING amount`,
      )
      .bind(userId, now, redemptionId, codeHash, legacyOk),
    db
      .prepare(
        `UPDATE users SET balance = balance + (SELECT amount FROM keys WHERE redemption_id = ?2)
         WHERE id = ?1 AND EXISTS (SELECT 1 FROM keys WHERE redemption_id = ?2)
         RETURNING balance`,
      )
      .bind(userId, redemptionId),
    db
      .prepare(
        `INSERT INTO ledger (user_id, type, amount, balance_after, ref, note, created_at)
         SELECT u.id, 'redeem', k.amount, u.balance, k.id, b.source, ?3
         FROM keys k JOIN users u ON u.id = ?1 JOIN key_batches b ON b.id = k.batch_id
         WHERE k.redemption_id = ?2`,
      )
      .bind(userId, redemptionId, now),
    // 4) VIP 加赠：单独一笔 bonus 流水（ref = vip:<redemptionId>），加赠为 0 时不写
    db
      .prepare(
        `UPDATE users SET balance = balance + (SELECT CAST(amount * ?3 / 100 AS INTEGER) FROM keys WHERE redemption_id = ?2)
         WHERE id = ?1 AND ?3 > 0 AND EXISTS (SELECT 1 FROM keys WHERE redemption_id = ?2 AND owner_user_id IS NULL AND CAST(amount * ?3 / 100 AS INTEGER) > 0)
         RETURNING balance`,
      )
      .bind(userId, redemptionId, bonusPct),
    db
      .prepare(
        `INSERT INTO ledger (user_id, type, amount, balance_after, ref, item, note, created_at)
         SELECT u.id, 'bonus', CAST(k.amount * ?3 / 100 AS INTEGER), u.balance, 'vip:' || ?2, 'vip', ?4, ?5
         FROM keys k JOIN users u ON u.id = ?1
         WHERE k.redemption_id = ?2 AND k.owner_user_id IS NULL AND ?3 > 0 AND CAST(k.amount * ?3 / 100 AS INTEGER) > 0`,
      )
      .bind(userId, redemptionId, bonusPct, `${vip?.key ?? 'rank'} +${bonusPct}%`, now),
  ]);

  const credited = mark?.results[0]?.amount;
  const afterBonus = bonus?.results[0]?.balance;
  const balance = afterBonus ?? credit?.results[0]?.balance;
  if (credited !== undefined && balance !== undefined) {
    const vipBonus = afterBonus !== undefined && vip ? vipRedeemBonus(vip.level, credited) : 0;
    return { ok: true, redemptionId, credited, vipBonus, vipLevel: vip?.level ?? null, balance };
  }

  const existing = await db
    .prepare('SELECT redeemed_by FROM keys WHERE code_hash = ?')
    .bind(codeHash)
    .first<{ redeemed_by: string | null }>();
  // 不存在、已作废、已过期、旧 Key 未开放，对外都是 KEY_INVALID
  return { ok: false, reason: existing?.redeemed_by ? 'KEY_USED' : 'KEY_INVALID' };
}

// ---------- 扣费 ----------

export interface SpendInput {
  gameId: string;
  item: Item;
  level?: number;
  clientOrderId: string;
}

interface OrderRow {
  id: string;
  game_id: string;
  item: string;
  level: number | null;
  price: number;
}

/**
 * 扣费。价格只看服务端价格表，客户端不传金额。
 * 按 (userId, clientOrderId) 幂等：重复请求返回同一个订单和 ticket，不会重复扣。
 * 余额检查、建订单、扣余额、写账本在同一个事务里，并发请求不会超扣。
 */
export async function spend(env: Env, userId: string, input: SpendInput, now: number) {
  const db = env.DB;
  const findOrder = () =>
    db
      .prepare(
        'SELECT id, game_id, item, level, price FROM orders WHERE user_id = ? AND client_order_id = ?',
      )
      .bind(userId, input.clientOrderId)
      .first<OrderRow>();

  const replay = async (o: OrderRow, counted: boolean) => {
    if (
      o.game_id !== input.gameId ||
      o.item !== input.item ||
      (!counted && (o.level ?? undefined) !== input.level)
    )
      throw new ApiError(
        'ORDER_MISMATCH',
        'clientOrderId was already used for a different purchase',
      );
    const u = await getUser(db, userId);
    return {
      orderId: o.id,
      ticket: await signTicket(env.TOKEN_SECRET, o.id, userId),
      balance: u.balance,
      price: o.price,
    };
  };

  // 「按次数计价」的道具：level = 本局（该游戏最近一个未结算的对局）里已买次数 + 1
  const gl = await db
    .prepare('SELECT counted_items FROM game_limits WHERE game_id = ?')
    .bind(input.gameId)
    .first<{ counted_items: string }>();
  const counted = (gl?.counted_items ?? '').split(',').includes(input.item);

  const existing = await findOrder();
  if (existing) return replay(existing, counted);

  let level = input.level;
  if (counted) {
    const n = await db
      .prepare(
        `SELECT COUNT(*) AS n FROM orders
         WHERE user_id = ?1 AND game_id = ?2 AND item = ?3 AND created_at >= COALESCE(
           (SELECT MAX(started_at) FROM sessions WHERE user_id = ?1 AND game_id = ?2 AND ended_at IS NULL),
           ?4)`,
      )
      .bind(userId, input.gameId, input.item, now)
      .first<{ n: number }>();
    level = (n?.n ?? 0) + 1;
  }

  const price = await resolvePrice(db, input.gameId, input.item, level);
  if (price === null) throw new ApiError('BAD_REQUEST', 'item is not for sale');

  const limits = getLimits(env);
  const tz = limits.statsTzOffsetMin * 60_000;
  const dayStart = Math.floor((now + tz) / 86_400_000) * 86_400_000 - tz;
  const cap = limits.dailySpendCap > 0 ? limits.dailySpendCap : Number.MAX_SAFE_INTEGER;
  const spentToday = `(SELECT COALESCE(-SUM(amount), 0) FROM ledger
                       WHERE user_id = ?2 AND type = 'spend' AND created_at >= ?9)`;

  const orderId = `o_${uuid()}`;
  const eco = await getSetting(db, 'economy');
  const [created, debited] = await db.batch<{ balance: number; xp: number }>([
    db
      .prepare(
        `INSERT INTO orders (id, user_id, client_order_id, game_id, item, level, price, created_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
         WHERE (SELECT balance FROM users WHERE id = ?2 AND status = 'active') >= ?7
           AND ${spentToday} + ?7 <= ?10
         ON CONFLICT (user_id, client_order_id) DO NOTHING`,
      )
      .bind(
        orderId,
        userId,
        input.clientOrderId,
        input.gameId,
        input.item,
        level ?? null,
        price,
        now,
        dayStart,
        cap,
      ),
    db
      .prepare(
        `UPDATE users SET balance = balance - ?3, xp = xp + CAST((?3 * ?4) / 1000 AS INTEGER)
         WHERE id = ?1 AND EXISTS (SELECT 1 FROM orders WHERE id = ?2)
         RETURNING balance, xp`,
      )
      .bind(userId, orderId, price, eco.xpPer1000),
    db
      .prepare(
        `INSERT INTO ledger (user_id, type, amount, balance_after, ref, game_id, item, created_at)
         SELECT u.id, 'spend', -o.price, u.balance, o.id, o.game_id, o.item, o.created_at
         FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?1`,
      )
      .bind(orderId),
  ]);

  const balance = debited?.results[0]?.balance;
  if (created?.meta.changes === 1 && balance !== undefined) {
    const xp = debited?.results[0]?.xp ?? 0;
    return {
      orderId,
      ticket: await signTicket(env.TOKEN_SECRET, orderId, userId),
      balance,
      price,
      xp: xpView(xp - xpForSpend(price, eco.xpPer1000), xp),
    };
  }

  // 没建成订单：要么同一个 clientOrderId 的并发请求抢先了，要么余额不足
  const raced = await findOrder();
  if (raced) return replay(raced, counted);
  const u = await getUser(db, userId);
  if (u.status !== 'active') throw new ApiError('FORBIDDEN', 'account disabled');
  if (u.balance >= price)
    throw new ApiError('DAILY_LIMIT', 'daily spend limit reached', { balance: u.balance, price });
  throw new ApiError('INSUFFICIENT', 'not enough Sun', { balance: u.balance, price });
}

// ---------- 管理员调账 ----------

/** 人工加/减余额（客服补偿、纠错）。减到负数会被拒绝。 */
export async function adjust(
  db: D1Database,
  userId: string,
  amount: number,
  reason: string,
  now: number,
) {
  const ref = `a_${uuid()}`;
  const [, upd] = await db.batch<{ balance: number }>([
    db
      .prepare(
        `INSERT INTO ledger (user_id, type, amount, balance_after, ref, note, created_at)
         SELECT id, 'adjust', ?2, balance + ?2, ?3, ?4, ?5 FROM users
         WHERE id = ?1 AND balance + ?2 >= 0`,
      )
      .bind(userId, amount, ref, reason, now),
    db
      .prepare(
        `UPDATE users SET balance = balance + ?2
         WHERE id = ?1 AND EXISTS (SELECT 1 FROM ledger WHERE type = 'adjust' AND ref = ?3)
         RETURNING balance`,
      )
      .bind(userId, amount, ref),
  ]);
  const balance = upd?.results[0]?.balance;
  if (balance === undefined) {
    await getUserOr404(db, userId);
    throw new ApiError('INSUFFICIENT', 'adjustment would make the balance negative');
  }
  return { balance, ref };
}

export async function getUserOr404(db: D1Database, userId: string): Promise<UserRow> {
  const u = await db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<UserRow>();
  if (!u) throw new ApiError('NOT_FOUND', 'user not found');
  return u;
}
