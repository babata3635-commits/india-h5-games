import { findRecordBot } from './records';
import { uuid } from './crypto';
import { getLimits, type Env } from './env';
import { ApiError, bad } from './errors';
import { paidLeftSql } from './rounds';
import { vipLevels } from './vip';
import { getUser } from './wallet';
import { ensurePlayerId, fixPlayerIds, normalizePlayerId } from './player-id';

/**
 * 好友与好友互转 Sun。
 * - 对外只用好友码（8 位，不含 0/1/I/L/O），不暴露 userId。
 * - 只能转给「双方都同意了的好友」，并且成为好友满 friendMinHours 小时、双方账号都满 accountMinHours 小时。
 * - 每人每天转出总额 / 次数、每人每天收到总额都有上限；充值买的 Sun 默认不能转。
 * - Sun 不能提现、不能换钱；互转只是好友之间赠送。
 * 设置存在 settings 表（key = 'transfers'），运营后台可以直接改，不用重新部署。
 */

export interface TransferSettings {
  /** 1 = 允许互转，0 = 关闭（好友功能照常） */
  enabled: number;
  /** 单笔最少 / 最多 */
  minAmount: number;
  maxAmount: number;
  /** 每人每天最多转出多少 Sun、几笔；每人每天最多收到多少 Sun。0 = 不限 */
  dailySendCap: number;
  dailySendCount: number;
  dailyReceiveCap: number;
  /** 成为好友满多少小时才能转 */
  friendMinHours: number;
  /** 转出和收款的账号都要注册满多少小时 */
  accountMinHours: number;
  /**
   * 转出方另外的门槛（经营核心 v2：防小号领了奖励就转走）：账号满多少小时、玩完多少局才能转出。0 = 不限
   */
  senderMinHours: number;
  senderMinPlays: number;
  /** 每人最多多少好友 */
  maxFriends: number;
  /** 每人每天最多发多少个好友申请 */
  requestsPerDay: number;
  /** 1 = 充值买的 Sun 也能转。默认 0：只能转 Key 兑换、赠送、游戏里赢的 Sun，防止有人买了 Sun 转手倒卖 */
  paidSunTransferable: number;
}

export const DEFAULT_TRANSFER: TransferSettings = {
  enabled: 1,
  minAmount: 1_000,
  maxAmount: 100_000,
  dailySendCap: 200_000,
  dailySendCount: 10,
  dailyReceiveCap: 300_000,
  friendMinHours: 24,
  accountMinHours: 24,
  senderMinHours: 168,
  senderMinPlays: 20,
  maxFriends: 200,
  requestsPerDay: 30,
  paidSunTransferable: 0,
};

const RANGES: Record<keyof TransferSettings, [number, number]> = {
  enabled: [0, 1],
  minAmount: [1, 1e9],
  maxAmount: [1, 1e9],
  dailySendCap: [0, 1e12],
  dailySendCount: [0, 1000],
  dailyReceiveCap: [0, 1e12],
  friendMinHours: [0, 24 * 365],
  accountMinHours: [0, 24 * 365],
  senderMinHours: [0, 24 * 365],
  senderMinPlays: [0, 100000],
  maxFriends: [1, 5000],
  requestsPerDay: [1, 1000],
  paidSunTransferable: [0, 1],
};

export async function transferSettings(db: D1Database): Promise<TransferSettings> {
  const row = await db
    .prepare(`SELECT value FROM settings WHERE key = 'transfers'`)
    .first<{ value: string }>();
  const out = { ...DEFAULT_TRANSFER };
  if (!row) return out;
  try {
    const o = JSON.parse(row.value) as Record<string, unknown>;
    for (const k of Object.keys(DEFAULT_TRANSFER) as (keyof TransferSettings)[]) {
      const v = o[k];
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    }
  } catch {
    /* 坏数据：用默认值 */
  }
  return out;
}

/** 运营后台改设置：传哪些字段改哪些，其余保持。 */
export async function putTransferSettings(
  db: D1Database,
  patch: Record<string, unknown>,
  now: number,
): Promise<TransferSettings> {
  const cur = await transferSettings(db);
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in RANGES)) throw bad(`unknown setting ${k}`);
    const [min, max] = RANGES[k as keyof TransferSettings];
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)
      throw bad(`${k} must be an integer between ${min} and ${max}`);
    cur[k as keyof TransferSettings] = v;
  }
  if (cur.minAmount > cur.maxAmount) throw bad('minAmount must not exceed maxAmount');
  await db
    .prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES ('transfers', ?1, ?2)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    )
    .bind(JSON.stringify(cur), now)
    .run();
  return cur;
}

// ---------- 玩家 ID（原好友码，见 player-id.ts） ----------

/** 兼容旧名字：好友码就是玩家 ID。 */
export const normalizeFriendCode = normalizePlayerId;
export const myFriendCode = ensurePlayerId;

async function userByCode(db: D1Database, code: unknown) {
  const c = normalizePlayerId(code);
  if (!c) throw bad('player id must be 8 digits');
  const row = await db
    .prepare(
      `SELECT u.id, u.status FROM friend_codes f JOIN users u ON u.id = f.user_id WHERE f.code = ?`,
    )
    .bind(c)
    .first<{ id: string; status: string }>();
  if (!row || row.status !== 'active') throw new ApiError('NOT_FOUND', 'no player with this id');
  return { userId: row.id, code: c };
}

/**
 * 昵称来自账号模块的 profiles 表（迁移 0006）。那个模块还没上线时表不存在，就都用 null，
 * 前端显示成「Player XXXX-XXXX」。
 */
async function profilesOf(
  db: D1Database,
  ids: string[],
): Promise<Map<string, { name: string | null; avatar: string | null }>> {
  const out = new Map<string, { name: string | null; avatar: string | null }>();
  if (ids.length === 0) return out;
  try {
    const { results } = await db
      .prepare(
        `SELECT user_id, nickname, avatar FROM profiles
         WHERE deleted_at IS NULL AND user_id IN (SELECT value FROM json_each(?))`,
      )
      .bind(JSON.stringify(ids))
      .all<{ user_id: string; nickname: string | null; avatar: string | null }>();
    for (const r of results) out.set(r.user_id, { name: r.nickname, avatar: r.avatar });
  } catch {
    /* profiles 表还没有 */
  }
  return out;
}

// ---------- 好友 ----------

function dayStart(env: Env, now: number) {
  const tz = getLimits(env).statsTzOffsetMin * 60_000;
  return Math.floor((now + tz) / 86_400_000) * 86_400_000 - tz;
}

async function usageToday(db: D1Database, userId: string, since: number) {
  const r = await db
    .prepare(
      `SELECT
         (SELECT COALESCE(SUM(amount), 0) FROM transfers WHERE from_user = ?1 AND created_at >= ?2) AS sent,
         (SELECT COUNT(*) FROM transfers WHERE from_user = ?1 AND created_at >= ?2) AS sentCount,
         (SELECT COALESCE(SUM(amount), 0) FROM transfers WHERE to_user = ?1 AND created_at >= ?2) AS received`,
    )
    .bind(userId, since)
    .first<{ sent: number; sentCount: number; received: number }>();
  return { sent: r?.sent ?? 0, sentCount: r?.sentCount ?? 0, received: r?.received ?? 0 };
}

/** 玩完了多少局（新的开局记录 + 改版前的对局记录）。u 是 SQL 参数占位符。 */
const playsDoneSql = (u: string) => `(
  (SELECT COUNT(*) FROM plays WHERE user_id = ${u} AND ended_at IS NOT NULL)
  + (SELECT COUNT(*) FROM sessions WHERE user_id = ${u} AND ended_at IS NOT NULL))`;

async function playsDone(db: D1Database, userId: string) {
  const r = await db
    .prepare(`SELECT ${playsDoneSql('?1')} AS n`)
    .bind(userId)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

async function transferable(db: D1Database, userId: string, balance: number, s: TransferSettings) {
  if (s.paidSunTransferable === 1) return balance;
  const r = await db
    .prepare(`SELECT ${paidLeftSql('?1')} AS paid`)
    .bind(userId)
    .first<{ paid: number }>();
  return Math.max(0, balance - (r?.paid ?? 0));
}

/** 好友页需要的全部数据：我的好友码、好友、收到/发出的申请、互转规则和今天已用额度。 */
export async function friendsOverview(env: Env, userId: string, now: number) {
  const db = env.DB;
  const code = await myFriendCode(db, userId, now);
  const s = await transferSettings(db);
  const u = await getUser(db, userId);
  const [friends, incoming, outgoing] = await db.batch<{
    id: string;
    code: string;
    at: number;
  }>([
    db
      .prepare(
        `SELECT f.friend_id AS id, c.code, f.since AS at FROM friends f
         LEFT JOIN friend_codes c ON c.user_id = f.friend_id JOIN users u ON u.id = f.friend_id
         WHERE f.user_id = ? AND u.status = 'active' ORDER BY f.since DESC`,
      )
      .bind(userId),
    db
      .prepare(
        `SELECT r.from_user AS id, c.code, r.created_at AS at FROM friend_requests r
         LEFT JOIN friend_codes c ON c.user_id = r.from_user JOIN users u ON u.id = r.from_user
         WHERE r.to_user = ? AND u.status = 'active' ORDER BY r.created_at DESC LIMIT 100`,
      )
      .bind(userId),
    db
      .prepare(
        `SELECT r.to_user AS id, c.code, r.created_at AS at FROM friend_requests r
         LEFT JOIN friend_codes c ON c.user_id = r.to_user
         WHERE r.from_user = ? ORDER BY r.created_at DESC LIMIT 100`,
      )
      .bind(userId),
  ]);
  const all = [...friends!.results, ...incoming!.results, ...outgoing!.results];
  await fixPlayerIds(db, all, (r) => r.id, now);
  const ids = [...new Set(all.map((r) => r.id))];
  const names = await profilesOf(db, ids);
  // VIP 等级（只有注册账号有，游客是 null），头像上显示
  const levels = await vipLevels(db, ids);
  const view = (r: { id: string; code: string; at: number }) => ({
    code: r.code,
    name: names.get(r.id)?.name ?? null,
    avatar: names.get(r.id)?.avatar ?? null,
    level: levels[r.id] ?? null,
    at: r.at,
  });
  const friendMs = s.friendMinHours * 3_600_000;
  const accountReadyAt = u.created_at + Math.max(s.accountMinHours, s.senderMinHours) * 3_600_000;
  return {
    code,
    friends: friends!.results.map((r) => ({ ...view(r), canSendAt: r.at + friendMs })),
    incoming: incoming!.results.map(view),
    outgoing: outgoing!.results.map(view),
    transfer: {
      ...publicRules(s),
      accountReadyAt,
      minPlays: s.senderMinPlays,
      plays: s.senderMinPlays > 0 ? await playsDone(db, userId) : 0,
      balance: u.balance,
      transferable: await transferable(db, userId, u.balance, s),
      today: await usageToday(db, userId, dayStart(env, now)),
    },
  };
}

const publicRules = (s: TransferSettings) => ({
  enabled: s.enabled === 1,
  minAmount: s.minAmount,
  maxAmount: s.maxAmount,
  dailySendCap: s.dailySendCap,
  dailySendCount: s.dailySendCount,
  dailyReceiveCap: s.dailyReceiveCap,
  friendMinHours: s.friendMinHours,
  maxFriends: s.maxFriends,
  paidSunTransferable: s.paidSunTransferable === 1,
});

async function friendCount(db: D1Database, userId: string) {
  const r = await db
    .prepare('SELECT COUNT(*) AS n FROM friends WHERE user_id = ?')
    .bind(userId)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

async function makeFriends(db: D1Database, a: string, b: string, now: number) {
  await db.batch([
    db
      .prepare('INSERT OR IGNORE INTO friends (user_id, friend_id, since) VALUES (?1, ?2, ?3)')
      .bind(a, b, now),
    db
      .prepare('INSERT OR IGNORE INTO friends (user_id, friend_id, since) VALUES (?2, ?1, ?3)')
      .bind(a, b, now),
    db
      .prepare(
        `DELETE FROM friend_requests WHERE (from_user = ?1 AND to_user = ?2) OR (from_user = ?2 AND to_user = ?1)`,
      )
      .bind(a, b),
  ]);
}

async function isFriend(db: D1Database, a: string, b: string) {
  return !!(await db
    .prepare('SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ?')
    .bind(a, b)
    .first());
}

/** 发好友申请。对方已经申请过我 → 直接成为好友。 */
export async function requestFriend(db: D1Database, userId: string, code: unknown, now: number) {
  const s = await transferSettings(db);
  const target = await userByCode(db, code);
  if (target.userId === userId) throw bad('that is your own code');
  if (await isFriend(db, userId, target.userId)) return { status: 'friends' as const };
  if ((await friendCount(db, userId)) >= s.maxFriends)
    throw new ApiError('FRIEND_LIMIT', 'friend list is full', { maxFriends: s.maxFriends });

  const reverse = await db
    .prepare('SELECT 1 FROM friend_requests WHERE from_user = ? AND to_user = ?')
    .bind(target.userId, userId)
    .first();
  if (reverse) {
    if ((await friendCount(db, target.userId)) >= s.maxFriends)
      throw new ApiError('FRIEND_LIMIT', "the other player's friend list is full");
    await makeFriends(db, userId, target.userId, now);
    return { status: 'friends' as const };
  }
  await db
    .prepare(
      'INSERT OR IGNORE INTO friend_requests (from_user, to_user, created_at) VALUES (?, ?, ?)',
    )
    .bind(userId, target.userId, now)
    .run();
  return { status: 'requested' as const };
}

export async function respondFriend(
  db: D1Database,
  userId: string,
  code: unknown,
  accept: boolean,
  now: number,
) {
  const from = await userByCode(db, code);
  const req = await db
    .prepare('SELECT 1 FROM friend_requests WHERE from_user = ? AND to_user = ?')
    .bind(from.userId, userId)
    .first();
  if (!req) {
    if (accept && (await isFriend(db, userId, from.userId))) return { status: 'friends' as const };
    throw new ApiError('NOT_FOUND', 'no pending request from this player');
  }
  if (!accept) {
    await db
      .prepare('DELETE FROM friend_requests WHERE from_user = ? AND to_user = ?')
      .bind(from.userId, userId)
      .run();
    return { status: 'declined' as const };
  }
  const s = await transferSettings(db);
  if ((await friendCount(db, userId)) >= s.maxFriends)
    throw new ApiError('FRIEND_LIMIT', 'friend list is full', { maxFriends: s.maxFriends });
  if ((await friendCount(db, from.userId)) >= s.maxFriends)
    throw new ApiError('FRIEND_LIMIT', "the other player's friend list is full");
  await makeFriends(db, userId, from.userId, now);
  return { status: 'friends' as const };
}

/** 删好友，或撤回我发出的申请。 */
export async function removeFriend(db: D1Database, userId: string, code: unknown) {
  const other = await userByCode(db, code);
  await db.batch([
    db
      .prepare(
        'DELETE FROM friends WHERE (user_id = ?1 AND friend_id = ?2) OR (user_id = ?2 AND friend_id = ?1)',
      )
      .bind(userId, other.userId),
    db
      .prepare('DELETE FROM friend_requests WHERE from_user = ?1 AND to_user = ?2')
      .bind(userId, other.userId),
  ]);
  return { status: 'removed' as const };
}

// ---------- 互转 ----------

interface TransferRow {
  id: string;
  to_user: string;
  amount: number;
  created_at: number;
}

/**
 * 转 Sun 给好友。一个事务（D1 batch）里：检查所有条件并建转账记录 → 扣转出方 → 加收款方 → 两边各写一笔账本。
 * 第一步没命中时后面都不生效；并发请求也不会超额。按 (转出方, clientTransferId) 幂等。
 */
export async function transfer(
  env: Env,
  userId: string,
  input: { toCode: unknown; amount: number; clientTransferId: string },
  now: number,
) {
  const db = env.DB;
  const s = await transferSettings(db);
  const target = await userByCode(db, input.toCode);
  const amount = input.amount;

  const findExisting = () =>
    db
      .prepare(
        'SELECT id, to_user, amount, created_at FROM transfers WHERE from_user = ? AND client_transfer_id = ?',
      )
      .bind(userId, input.clientTransferId)
      .first<TransferRow>();
  const replay = async (t: TransferRow) => {
    if (t.to_user !== target.userId || t.amount !== amount)
      throw new ApiError(
        'ORDER_MISMATCH',
        'clientTransferId was already used for another transfer',
      );
    const u = await getUser(db, userId);
    return { transferId: t.id, amount: t.amount, toCode: target.code, balance: u.balance };
  };

  const prior = await findExisting();
  if (prior) return replay(prior);

  if (s.enabled !== 1) throw new ApiError('TRANSFER_DISABLED', 'Sun transfers are turned off');
  if (target.userId === userId) throw bad('cannot send Sun to yourself');
  if (amount < s.minAmount || amount > s.maxAmount)
    throw bad(`amount must be between ${s.minAmount} and ${s.maxAmount}`);

  const since = dayStart(env, now);
  const big = Number.MAX_SAFE_INTEGER;
  const id = `t_${uuid()}`;
  const accountBefore = now - s.accountMinHours * 3_600_000;
  const note = (u: string) => `(SELECT code FROM friend_codes WHERE user_id = ${u})`;

  const [created, debited] = await db.batch<{ balance: number }>([
    db
      .prepare(
        `INSERT INTO transfers (id, from_user, to_user, amount, client_transfer_id, created_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6
         WHERE (SELECT balance FROM users WHERE id = ?2 AND status = 'active' AND created_at <= ?12 AND created_at <= ?14)
               - (CASE WHEN ?13 = 1 THEN 0 ELSE ${paidLeftSql('?2')} END) >= ?4
           AND EXISTS (SELECT 1 FROM users WHERE id = ?3 AND status = 'active' AND created_at <= ?12)
           AND EXISTS (SELECT 1 FROM friends WHERE user_id = ?2 AND friend_id = ?3 AND since <= ?11)
           AND ${playsDoneSql('?2')} >= ?15
           AND (SELECT COALESCE(SUM(amount), 0) FROM transfers WHERE from_user = ?2 AND created_at >= ?7) + ?4 <= ?8
           AND (SELECT COUNT(*) FROM transfers WHERE from_user = ?2 AND created_at >= ?7) < ?10
           AND (SELECT COALESCE(SUM(amount), 0) FROM transfers WHERE to_user = ?3 AND created_at >= ?7) + ?4 <= ?9
         ON CONFLICT (from_user, client_transfer_id) DO NOTHING`,
      )
      .bind(
        id,
        userId,
        target.userId,
        amount,
        input.clientTransferId,
        now,
        since,
        s.dailySendCap > 0 ? s.dailySendCap : big,
        s.dailyReceiveCap > 0 ? s.dailyReceiveCap : big,
        s.dailySendCount > 0 ? s.dailySendCount : big,
        now - s.friendMinHours * 3_600_000,
        accountBefore,
        s.paidSunTransferable,
        now - s.senderMinHours * 3_600_000,
        s.senderMinPlays,
      ),
    db
      .prepare(
        `UPDATE users SET balance = balance - ?3
         WHERE id = ?1 AND EXISTS (SELECT 1 FROM transfers WHERE id = ?2)
         RETURNING balance`,
      )
      .bind(userId, id, amount),
    db
      .prepare(
        `UPDATE users SET balance = balance + ?3 WHERE id = ?1 AND EXISTS (SELECT 1 FROM transfers WHERE id = ?2)`,
      )
      .bind(target.userId, id, amount),
    db
      .prepare(
        `INSERT INTO ledger (user_id, type, amount, balance_after, ref, note, created_at)
         SELECT t.from_user, 'transfer_out', -t.amount, u.balance, t.id, ${note('t.to_user')}, t.created_at
         FROM transfers t JOIN users u ON u.id = t.from_user WHERE t.id = ?1`,
      )
      .bind(id),
    db
      .prepare(
        `INSERT INTO ledger (user_id, type, amount, balance_after, ref, note, created_at)
         SELECT t.to_user, 'transfer_in', t.amount, u.balance, t.id, ${note('t.from_user')}, t.created_at
         FROM transfers t JOIN users u ON u.id = t.to_user WHERE t.id = ?1`,
      )
      .bind(id),
  ]);

  const balance = debited?.results[0]?.balance;
  if (created?.meta.changes === 1 && balance !== undefined)
    return { transferId: id, amount, toCode: target.code, balance };

  const raced = await findExisting();
  if (raced) return replay(raced);
  return whyRejected(env, s, userId, target.userId, amount, now);
}

async function whyRejected(
  env: Env,
  s: TransferSettings,
  userId: string,
  toUser: string,
  amount: number,
  now: number,
): Promise<never> {
  const db = env.DB;
  const me = await getUser(db, userId);
  if (me.status !== 'active') throw new ApiError('FORBIDDEN', 'account disabled');
  const f = await db
    .prepare('SELECT since FROM friends WHERE user_id = ? AND friend_id = ?')
    .bind(userId, toUser)
    .first<{ since: number }>();
  if (!f) throw new ApiError('NOT_FRIENDS', 'you can only send Sun to friends');
  const friendReady = f.since + s.friendMinHours * 3_600_000;
  if (friendReady > now)
    throw new ApiError('TRANSFER_TOO_SOON', 'new friends must wait before sending Sun', {
      availableAt: friendReady,
    });
  const other = await getUser(db, toUser);
  const accountMs = s.accountMinHours * 3_600_000;
  const accountReady = Math.max(me.created_at, other.created_at) + accountMs;
  if (other.status !== 'active') throw new ApiError('NOT_FOUND', 'no player with this id');
  if (accountReady > now)
    throw new ApiError('TRANSFER_TOO_SOON', 'new accounts must wait before sending Sun', {
      availableAt: accountReady,
    });
  const senderReady = me.created_at + s.senderMinHours * 3_600_000;
  if (senderReady > now)
    throw new ApiError('TRANSFER_TOO_SOON', 'new accounts must wait before sending Sun', {
      availableAt: senderReady,
    });
  if (s.senderMinPlays > 0) {
    const plays = await playsDone(db, userId);
    if (plays < s.senderMinPlays)
      throw new ApiError('TRANSFER_TOO_SOON', 'play a few more games before sending Sun', {
        reason: 'plays',
        plays,
        minPlays: s.senderMinPlays,
      });
  }
  if (me.balance < amount)
    throw new ApiError('INSUFFICIENT', 'not enough Sun', { balance: me.balance, price: amount });
  const free = await transferable(db, userId, me.balance, s);
  if (free < amount)
    throw new ApiError('TRANSFER_FUNDS', 'purchased Sun cannot be sent to friends', {
      balance: me.balance,
      transferable: free,
    });
  const since = dayStart(env, now);
  const mine = await usageToday(db, userId, since);
  const theirs = await usageToday(db, toUser, since);
  const reason =
    s.dailySendCount > 0 && mine.sentCount >= s.dailySendCount
      ? 'send_count'
      : s.dailySendCap > 0 && mine.sent + amount > s.dailySendCap
        ? 'send_cap'
        : 'receive_cap';
  throw new ApiError('DAILY_LIMIT', 'daily transfer limit reached', {
    reason,
    sentToday: mine.sent,
    sentCountToday: mine.sentCount,
    dailySendCap: s.dailySendCap,
    dailySendCount: s.dailySendCount,
    // 不告诉对方具体收了多少，只告诉还能收多少
    receiverRoom: s.dailyReceiveCap > 0 ? Math.max(0, s.dailyReceiveCap - theirs.received) : null,
  });
}

/** 我的转账记录（转出和收到），按时间倒序。cursor 是上一页最后一条的 rowid。 */
export async function myTransfers(db: D1Database, userId: string, limit: number, cursor?: string) {
  const before = cursor && /^\d+$/.test(cursor) ? Number(cursor) : Number.MAX_SAFE_INTEGER;
  const { results } = await db
    .prepare(
      `SELECT t.rowid AS rid, t.id, t.amount, t.created_at AS createdAt,
              CASE WHEN t.from_user = ?1 THEN 'out' ELSE 'in' END AS direction,
              CASE WHEN t.from_user = ?1 THEN t.to_user ELSE t.from_user END AS other,
              c.code
       FROM transfers t
       LEFT JOIN friend_codes c ON c.user_id = CASE WHEN t.from_user = ?1 THEN t.to_user ELSE t.from_user END
       WHERE (t.from_user = ?1 OR t.to_user = ?1) AND t.rowid < ?2
       ORDER BY t.rowid DESC LIMIT ?3`,
    )
    .bind(userId, before, limit + 1)
    .all<{
      rid: number;
      id: string;
      amount: number;
      createdAt: number;
      direction: 'in' | 'out';
      other: string;
      code: string | null;
    }>();
  const page = await fixPlayerIds(db, results.slice(0, limit), (r) => r.other, Date.now());
  const names = await profilesOf(db, [...new Set(page.map((r) => r.other))]);
  return {
    items: page.map((r) => ({
      id: r.id,
      direction: r.direction,
      amount: r.amount,
      code: r.code,
      name: names.get(r.other)?.name ?? null,
      avatar: names.get(r.other)?.avatar ?? null,
      createdAt: r.createdAt,
    })),
    nextCursor: results.length > limit ? String(page[page.length - 1]!.rid) : null,
  };
}

/** 后台：最近的转账（可按用户筛选），带双方 userId 和好友码，方便查刷子。 */
export async function adminTransfers(
  db: D1Database,
  userId: string | undefined,
  limit: number,
  cursor?: string,
) {
  const before = cursor && /^\d+$/.test(cursor) ? Number(cursor) : Number.MAX_SAFE_INTEGER;
  const { results } = await db
    .prepare(
      `SELECT t.rowid AS rid, t.id, t.from_user AS fromUser, fc.code AS fromCode,
              t.to_user AS toUser, tc.code AS toCode, t.amount, t.created_at AS createdAt
       FROM transfers t
       LEFT JOIN friend_codes fc ON fc.user_id = t.from_user
       LEFT JOIN friend_codes tc ON tc.user_id = t.to_user
       WHERE t.rowid < ?1 AND (?2 IS NULL OR t.from_user = ?2 OR t.to_user = ?2)
       ORDER BY t.rowid DESC LIMIT ?3`,
    )
    .bind(before, userId ?? null, limit + 1)
    .all<{ rid: number }>();
  const page = results.slice(0, limit);
  return {
    items: page.map(({ rid: _rid, ...r }) => r),
    nextCursor: results.length > limit ? String(page[page.length - 1]!.rid) : null,
  };
}

/** 后台：今天转出最多 / 收到最多的用户，用来发现刷子和倒卖。 */
export async function transferTop(env: Env, now: number) {
  const db = env.DB;
  const since = dayStart(env, now);
  const [senders, receivers, totals] = await db.batch([
    db
      .prepare(
        `SELECT from_user AS userId, COUNT(*) AS n, SUM(amount) AS total, COUNT(DISTINCT to_user) AS peers
         FROM transfers WHERE created_at >= ? GROUP BY from_user ORDER BY total DESC LIMIT 20`,
      )
      .bind(since),
    db
      .prepare(
        `SELECT to_user AS userId, COUNT(*) AS n, SUM(amount) AS total, COUNT(DISTINCT from_user) AS peers
         FROM transfers WHERE created_at >= ? GROUP BY to_user ORDER BY total DESC LIMIT 20`,
      )
      .bind(since),
    db
      .prepare(
        `SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS total FROM transfers WHERE created_at >= ?`,
      )
      .bind(since),
  ]);
  return {
    since,
    today: totals!.results[0],
    topSenders: senders!.results,
    topReceivers: receivers!.results,
  };
}

/** 后台：按好友码查 userId。 */
export async function userIdByCode(db: D1Database, code: unknown) {
  return (await userByCode(db, code)).userId;
}

// ---------- 玩家资料卡 ----------

export type Relation = 'self' | 'friend' | 'requested' | 'incoming' | 'none' | 'closed';

/**
 * 点开任意玩家看到的资料卡：头像、昵称、VIP 等级、玩家 ID、阳光余额、个人签名，以及和我的关系。
 * 余额公开是用户定的（12-19）。被封号 / 已注销的玩家对外等于不存在（404）。
 */
export async function playerCard(env: Env, viewerId: string, playerId: unknown, _now: number) {
  const db = env.DB;
  const pid = normalizePlayerId(playerId);
  if (!pid) throw bad('player id must be 8 digits');
  const row = await db
    .prepare(
      `SELECT u.id, u.balance, u.status, u.created_at, p.nickname, p.avatar, p.bio, p.registered_at, p.deleted_at
       FROM friend_codes f JOIN users u ON u.id = f.user_id
       LEFT JOIN profiles p ON p.user_id = u.id
       WHERE f.code = ?`,
    )
    .bind(pid)
    .first<{
      id: string;
      balance: number;
      status: string;
      created_at: number;
      nickname: string | null;
      avatar: string | null;
      bio: string | null;
      registered_at: number | null;
      deleted_at: number | null;
    }>();
  if (!row) {
    // 记录榜人气里的虚拟玩家：有资料卡，但不收好友申请（所以也收不到 Sun）
    const bot = await findRecordBot(db, pid, _now);
    if (bot)
      return {
        playerId: pid,
        name: bot.name,
        avatar: bot.avatar,
        bio: bot.bio || null,
        level: bot.level,
        registered: true,
        balance: bot.balance,
        relation: 'closed' as const,
        canSendAt: null,
      };
  }
  if (!row || row.status !== 'active' || row.deleted_at)
    throw new ApiError('NOT_FOUND', 'no player with this id');

  let relation: Relation = 'none';
  let canSendAt: number | null = null;
  if (row.id === viewerId) relation = 'self';
  else {
    const [fr, out, inc] = await db.batch<{ since?: number }>([
      db
        .prepare('SELECT since FROM friends WHERE user_id = ? AND friend_id = ?')
        .bind(viewerId, row.id),
      db
        .prepare('SELECT 1 AS x FROM friend_requests WHERE from_user = ? AND to_user = ?')
        .bind(viewerId, row.id),
      db
        .prepare('SELECT 1 AS x FROM friend_requests WHERE from_user = ? AND to_user = ?')
        .bind(row.id, viewerId),
    ]);
    const since = fr!.results[0]?.since;
    if (since !== undefined) {
      relation = 'friend';
      const s = await transferSettings(db);
      const me = await getUser(db, viewerId);
      const hour = 3_600_000;
      canSendAt = Math.max(
        since + s.friendMinHours * hour,
        Math.max(me.created_at, row.created_at) + s.accountMinHours * hour,
      );
    } else if (out!.results.length) relation = 'requested';
    else if (inc!.results.length) relation = 'incoming';
  }
  const level = (await vipLevels(db, [row.id]))[row.id] ?? null;
  return {
    playerId: pid,
    name: row.nickname,
    avatar: row.avatar,
    bio: row.bio,
    level,
    registered: !!row.registered_at,
    balance: row.balance,
    relation,
    canSendAt,
  };
}
