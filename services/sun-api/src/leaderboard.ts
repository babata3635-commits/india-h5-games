import { BOT_ID_PREFIX, hypeBots, type HypeBot } from './hype';
import { fixPlayerIds } from './player-id';
import { getSetting, type HypeSettings } from './settings';
import { generateKeyCode, hashKeyCode, normalizeKeyCode, uuid } from './crypto';
import type { Env } from './env';
import { ApiError, bad } from './errors';
import { vipLevels } from './vip';
import { redeemKey } from './wallet';

/**
 * 阳光消耗排行榜（大厅首页「Top 8」）和名次奖励。
 * - 消耗口径和 VIP 一样：道具扣费（spend）+ 竞猜下注（bet），竞猜赢回的 Sun 不抵扣（用户定）。
 * - 只排注册账号（游客没有昵称，也没有 VIP 等级）；已注销、被禁用/拉黑（未到期）的账号不上榜。
 * - 两个周期：day = 今天（印度时间 00:00 起），week = 本周（印度时间周一 00:00 起）。
 * - 不返回 userId，只给昵称、头像、VIP 等级、消耗数；isMe 标出自己。
 * - 前八名按周期缓存 LEADERBOARD_CACHE_SEC 秒（默认 60），每次请求只为登录用户另算自己的名次。
 * - 每个周期结束后结算（cron，印度时间 00:05；读榜时也会顺手检查）：前八名各得一个专属兑换 Key，
 *   只有本人能兑换，30 天有效，不享受 VIP 兑换加赠。奖励额度见 DEFAULT_REWARDS（用户定）。
 */

export type Period = 'day' | 'week';
export const PERIODS: Period[] = ['day', 'week'];
export const TOP_N = 8;
export const REWARD_KEY_DAYS = 30;

/** 用户定（2026-12-19）：周榜 300万/200万/100万，4–8 名各 50万；日榜 50万/20万/10万，4–8 名各 5万。 */
export const DEFAULT_REWARDS: Record<Period, number[]> = {
  week: [3_000_000, 2_000_000, 1_000_000, 500_000, 500_000, 500_000, 500_000, 500_000],
  day: [500_000, 200_000, 100_000, 50_000, 50_000, 50_000, 50_000, 50_000],
};

const IST = 5.5 * 3600_000;
const DAY = 86400_000;

/** 今天起点（印度时间 00:00），毫秒时间戳 */
export function dayStart(now: number): number {
  return Math.floor((now + IST) / DAY) * DAY - IST;
}
/** 本周起点（印度时间周一 00:00），毫秒时间戳 */
export function weekStart(now: number): number {
  const dow = (new Date(now + IST).getUTCDay() + 6) % 7; // 周一 = 0
  return dayStart(now) - dow * DAY;
}
export function periodStart(period: Period, now: number): number {
  return period === 'day' ? dayStart(now) : weekStart(now);
}
export function periodLength(period: Period): number {
  return period === 'day' ? DAY : 7 * DAY;
}

/** 每个可上榜用户在周期内的消耗。?1 = 起点，?2 = 终点（不含），?3 = 现在（判断封禁是否到期） */
const SPENT_CTE = `WITH spent AS (
  SELECT l.user_id AS user_id,
         -SUM(l.amount) AS spent,
         MAX(l.created_at) AS at
    FROM ledger l
    JOIN profiles p ON p.user_id = l.user_id AND p.registered_at IS NOT NULL AND p.deleted_at IS NULL
    JOIN users u ON u.id = l.user_id
   WHERE l.type IN ('spend', 'bet') AND l.created_at >= ?1 AND l.created_at < ?2
     AND (u.status = 'active' OR (u.ban_until IS NOT NULL AND u.ban_until <= ?3))
   GROUP BY l.user_id
)`;

type TopRow = {
  user_id: string;
  spent: number;
  nickname: string | null;
  avatar: string | null;
  code: string | null;
};

/** 某个周期的前八名（同分时最后一笔消耗更早的排前面） */
async function topRows(db: D1Database, from: number, to: number, now: number): Promise<TopRow[]> {
  const { results } = await db
    .prepare(
      `${SPENT_CTE}
       SELECT s.user_id, s.spent, p.nickname, p.avatar, fc.code
         FROM spent s JOIN profiles p ON p.user_id = s.user_id
         LEFT JOIN friend_codes fc ON fc.user_id = s.user_id
        WHERE s.spent > 0
        ORDER BY s.spent DESC, s.at ASC
        LIMIT ${TOP_N}`,
    )
    .bind(from, to, now)
    .all<TopRow>();
  return results;
}

// ---------- 奖励额度（settings 表 key = 'leaderboard'，可以不改代码调整） ----------

export async function rewardTable(db: D1Database): Promise<Record<Period, number[]>> {
  const row = await db
    .prepare(`SELECT value FROM settings WHERE key = 'leaderboard'`)
    .first<{ value: string }>();
  const out = { day: [...DEFAULT_REWARDS.day], week: [...DEFAULT_REWARDS.week] };
  if (!row) return out;
  try {
    const o = JSON.parse(row.value) as Record<string, unknown>;
    for (const p of PERIODS) {
      const v = o[p];
      if (Array.isArray(v) && v.length <= TOP_N && v.every((n) => Number.isInteger(n) && n >= 0))
        out[p] = v as number[];
    }
  } catch {
    /* 坏数据：用默认值 */
  }
  return out;
}

export async function putRewardTable(db: D1Database, body: unknown, now: number) {
  const b = (body ?? {}) as Record<string, unknown>;
  const cur = await rewardTable(db);
  for (const p of PERIODS) {
    const v = b[p];
    if (v === undefined) continue;
    if (
      !Array.isArray(v) ||
      v.length > TOP_N ||
      !v.every((n) => Number.isInteger(n) && n >= 0 && n <= 1e9)
    )
      throw bad(`${p} must be up to ${TOP_N} whole numbers`);
    cur[p] = v as number[];
  }
  await db
    .prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES ('leaderboard', ?1, ?2)
       ON CONFLICT (key) DO UPDATE SET value = ?1, updated_at = ?2`,
    )
    .bind(JSON.stringify(cur), now)
    .run();
  cache.delete(db);
  return cur;
}

// ---------- 榜单 ----------

export type LeaderEntry = {
  rank: number;
  /** 8 位玩家 ID，点开资料卡用 */
  playerId: string | null;
  name: string | null;
  avatar: string | null;
  level: number | null;
  spent: number;
  reward: number;
  isMe: boolean;
};
export type Leaderboard = {
  period: Period;
  since: number;
  endsAt: number;
  updatedAt: number;
  rewards: number[];
  top: LeaderEntry[];
  /** 登录的注册用户才有：自己的名次（没消耗时 rank = null） */
  me: { rank: number | null; spent: number } | null;
};

type Cached = {
  at: number;
  since: number;
  rows: TopRow[];
  levels: Record<string, number | null>;
  rewards: number[];
  hype: HypeSettings;
};
const cache = new WeakMap<D1Database, Map<Period, Cached>>();

async function loadTop(
  db: D1Database,
  period: Period,
  now: number,
  ttlMs: number,
): Promise<Cached> {
  let byPeriod = cache.get(db);
  if (!byPeriod) cache.set(db, (byPeriod = new Map()));
  const since = periodStart(period, now);
  const hit = byPeriod.get(period);
  if (hit && hit.since === since && now - hit.at < ttlMs) return hit;
  const rows = await topRows(db, since, since + periodLength(period), now);
  // 点名字能打开资料卡：每人都要有玩家 ID
  await fixPlayerIds(db, rows, (r) => r.user_id, now);
  const [levels, table, hype] = await Promise.all([
    vipLevels(
      db,
      rows.map((r) => r.user_id),
    ),
    rewardTable(db),
    getSetting(db, 'hype'),
  ]);
  const out: Cached = { at: now, since, rows, levels, rewards: table[period], hype };
  byPeriod.set(period, out);
  return out;
}

export async function getLeaderboard(
  db: D1Database,
  opts: { period: Period; now: number; ttlSec: number; userId?: string | null },
): Promise<Leaderboard> {
  const { period, now, userId } = opts;
  const t = await loadTop(db, period, now, opts.ttlSec * 1000);
  const real = t.rows.map((r) => ({
    playerId: r.code,
    name: r.nickname,
    avatar: r.avatar,
    level: t.levels[r.user_id] ?? null,
    spent: Number(r.spent),
    isMe: !!userId && r.user_id === userId,
  }));
  // 人气展示（后台开关）：混入虚拟玩家，只影响显示；结算和发奖只看真实账本
  const hype = t.hype;
  const bots = hype.leaderboard
    ? hypeBots(hype, period, t.since, periodLength(period), now).map((b) => ({
        playerId: b.playerId,
        name: b.name,
        avatar: b.avatar,
        level: b.level,
        spent: b.spent,
        isMe: false,
      }))
    : [];
  const top = [...real, ...bots]
    .sort((a, b) => b.spent - a.spent)
    .slice(0, TOP_N)
    .map((e, i) => ({ rank: i + 1, ...e, reward: t.rewards[i] ?? 0 }));
  const botsAbove = (spent: number) => bots.filter((b) => b.spent > spent).length;

  let me: Leaderboard['me'] = null;
  if (userId) {
    const mine = top.find((e) => e.isMe);
    if (mine) me = { rank: mine.rank, spent: mine.spent };
    else {
      const r = await db
        .prepare(
          `${SPENT_CTE}
           SELECT (SELECT spent FROM spent WHERE user_id = ?4) AS mine,
                  (SELECT COUNT(*) FROM spent WHERE spent > COALESCE((SELECT spent FROM spent WHERE user_id = ?4), 0)) AS above,
                  EXISTS (SELECT 1 FROM profiles WHERE user_id = ?4 AND registered_at IS NOT NULL AND deleted_at IS NULL) AS registered`,
        )
        .bind(t.since, t.since + periodLength(period), now, userId)
        .first<{ mine: number | null; above: number; registered: number }>();
      if (r?.registered) {
        const spent = Number(r.mine ?? 0);
        me = { rank: spent > 0 ? Number(r.above) + 1 + botsAbove(spent) : null, spent };
      }
    }
  }
  return {
    period,
    since: t.since,
    endsAt: t.since + periodLength(period),
    updatedAt: t.at,
    rewards: t.rewards,
    top,
    me,
  };
}

/** 资料卡用：按 ID 找当前日榜/周榜里的虚拟玩家（排行榜人气关着时找不到）。 */
export async function findHypeBot(
  db: D1Database,
  playerId: string,
  now: number,
): Promise<HypeBot | null> {
  if (!playerId.startsWith(BOT_ID_PREFIX)) return null;
  const hype = await getSetting(db, 'hype');
  if (!hype.leaderboard) return null;
  for (const period of PERIODS) {
    const since = periodStart(period, now);
    const bot = hypeBots(hype, period, since, periodLength(period), now).find(
      (b) => b.playerId === playerId,
    );
    if (bot) return bot;
  }
  return null;
}

// ---------- 结算发奖 ----------

/**
 * 结算一个已经结束的周期：前八名各发一个专属 Key。重复调用安全（每个周期只结算一次）。
 * endAt：消耗榜停止时（records.spendStopAt）最后一期提前收尾，只算到这个时间。
 */
export async function settlePeriod(
  env: Env,
  period: Period,
  start: number,
  now: number,
  endAt?: number,
) {
  const db = env.DB;
  const end = Math.min(start + periodLength(period), endAt ?? Infinity);
  if (end > now) throw bad('period has not ended yet');
  const claim = await db
    .prepare(
      `INSERT OR IGNORE INTO leaderboard_settlements (period, period_start, period_end, settled_at)
       VALUES (?, ?, ?, ?)`,
    )
    .bind(period, start, end, now)
    .run();
  if (claim.meta.changes !== 1) return { period, start, settled: false, winners: 0 };

  try {
    const [rows, table] = await Promise.all([topRows(db, start, end, now), rewardTable(db)]);
    const prizes = rows
      .map((r, i) => ({ ...r, rank: i + 1, amount: table[period][i] ?? 0 }))
      .filter((r) => r.amount > 0);
    const expiresAt = now + REWARD_KEY_DAYS * DAY;
    const batchId = `b_${uuid()}`;
    const label = `leaderboard:${period}:${new Date(start + IST).toISOString().slice(0, 10)}`;
    const stmts: D1PreparedStatement[] = [];
    if (prizes.length) {
      stmts.push(
        db
          .prepare(
            `INSERT INTO key_batches (id, kind, amount, count, source, note, expires_at, created_at)
             VALUES (?, 'generated', NULL, ?, ?, ?, ?, ?)`,
          )
          .bind(batchId, prizes.length, label, '排行榜奖励（专属 Key）', expiresAt, now),
      );
    }
    for (const p of prizes) {
      const code = generateKeyCode();
      const normalized = normalizeKeyCode(code)!; // 哈希和兑换时一样，按规范化后的写法算
      const keyId = `k_${uuid()}`;
      stmts.push(
        db
          .prepare(
            `INSERT INTO keys (id, code_hash, hint, batch_id, kind, amount, owner_user_id)
             VALUES (?, ?, ?, ?, 'generated', ?, ?)`,
          )
          .bind(
            keyId,
            await hashKeyCode(env.KEY_PEPPER, normalized),
            normalized.slice(-4),
            batchId,
            p.amount,
            p.user_id,
          ),
        db
          .prepare(
            `INSERT INTO leaderboard_rewards (id, period, period_start, rank, user_id, spent, amount, key_id, code, expires_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            `lr_${uuid()}`,
            period,
            start,
            p.rank,
            p.user_id,
            Number(p.spent),
            p.amount,
            keyId,
            code,
            expiresAt,
            now,
          ),
      );
    }
    stmts.push(
      db
        .prepare(
          `UPDATE leaderboard_settlements SET winners = ?, total = ? WHERE period = ? AND period_start = ?`,
        )
        .bind(
          prizes.length,
          prizes.reduce((a, p) => a + p.amount, 0),
          period,
          start,
        ),
    );
    await db.batch(stmts); // 一个事务：Key 和发奖记录要么都写进去，要么都没有
    return { period, start, settled: true, winners: prizes.length };
  } catch (e) {
    // 发奖失败：撤掉占位，下次再试
    await db
      .prepare(`DELETE FROM leaderboard_settlements WHERE period = ? AND period_start = ?`)
      .bind(period, start)
      .run();
    throw e;
  }
}

/**
 * 该结算的周期（每个周期 start、截止 end）：平时是上一个日榜和上一个周榜；
 * 消耗榜停了（records.spendStopAt，用户 12-22 定改成记录榜）之后，只剩停止那一刻收尾的最后一期，
 * 之后的周期不再结算。还没到停止时间时照常。
 */
export function duePeriods(now: number, stopAt: number) {
  const out: { period: Period; start: number; end?: number }[] = [];
  for (const p of PERIODS) {
    if (stopAt > 0 && now >= stopAt) {
      // 停止时刻所在的那一期（日榜正好在 0 点结束；周榜提前收尾）
      const last = periodStart(p, stopAt - 1);
      const end = Math.min(last + periodLength(p), stopAt);
      out.push({ period: p, start: last, ...(end < last + periodLength(p) ? { end } : {}) });
      // 停止前一期，万一 cron 漏跑也补上
      const prev = last - periodLength(p);
      if (prev + periodLength(p) <= now) out.push({ period: p, start: prev });
    } else {
      out.push({ period: p, start: periodStart(p, now) - periodLength(p) });
    }
  }
  return out;
}

async function spendStopAt(db: D1Database) {
  return (await getSetting(db, 'records')).spendStopAt;
}

/** 结算上一个日榜和上一个周榜（cron 每天印度时间 00:05 跑；读榜时也会检查）。 */
export async function settleDue(env: Env, now: number) {
  const out = [];
  for (const d of duePeriods(now, await spendStopAt(env.DB)))
    out.push(await settlePeriod(env, d.period, d.start, now, d.end));
  return out;
}

/** 读榜时用：该结算的都结算过就什么都不做（每个实例每天最多查一次）。 */
const lastChecked = new WeakMap<D1Database, number>();
export async function settleIfDue(env: Env, now: number) {
  const today = dayStart(now);
  if (lastChecked.get(env.DB) === today) return;
  const due = duePeriods(now, await spendStopAt(env.DB));
  const r = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM leaderboard_settlements
      WHERE (period, period_start) IN (${due.map(() => '(?, ?)').join(', ')})`,
  )
    .bind(...due.flatMap((d) => [d.period, d.start]))
    .first<{ n: number }>();
  if (Number(r?.n) < due.length) await settleDue(env, now);
  lastChecked.set(env.DB, today);
}

// ---------- 我的奖励 ----------

type RewardRow = {
  id: string;
  period: Period;
  period_start: number;
  rank: number;
  spent: number;
  amount: number;
  code: string;
  expires_at: number;
  created_at: number;
  redeemed_at: number | null;
};

export async function myRewards(db: D1Database, userId: string, now: number) {
  const { results } = await db
    .prepare(
      `SELECT r.id, r.period, r.period_start, r.rank, r.spent, r.amount, r.code, r.expires_at, r.created_at,
              k.redeemed_at
         FROM leaderboard_rewards r JOIN keys k ON k.id = r.key_id
        WHERE r.user_id = ? ORDER BY r.created_at DESC, r.period LIMIT 50`,
    )
    .bind(userId)
    .all<RewardRow>();
  return results.map((r) => ({
    id: r.id,
    period: r.period,
    periodStart: r.period_start,
    rank: r.rank,
    spent: r.spent,
    amount: r.amount,
    code: r.code,
    expiresAt: r.expires_at,
    createdAt: r.created_at,
    status: r.redeemed_at ? 'redeemed' : r.expires_at <= now ? 'expired' : 'ready',
    redeemedAt: r.redeemed_at,
  }));
}

/** 一键领奖：用奖励 Key 兑换（走正常兑换流程，记 redeem 流水）。 */
export async function claimReward(env: Env, userId: string, rewardId: string, now: number) {
  const r = await env.DB.prepare(
    `SELECT code FROM leaderboard_rewards WHERE id = ? AND user_id = ?`,
  )
    .bind(rewardId, userId)
    .first<{ code: string }>();
  if (!r) throw new ApiError('NOT_FOUND', 'reward not found');
  return redeemKey(env, userId, r.code, now);
}

// ---------- 运营后台 ----------

export async function adminRewards(db: D1Database, limit: number) {
  const [rewards, settlements] = await Promise.all([
    db
      .prepare(
        `SELECT r.id, r.period, r.period_start AS periodStart, r.rank, r.user_id AS userId,
                p.nickname, r.spent, r.amount, k.hint, r.expires_at AS expiresAt,
                r.created_at AS createdAt, k.redeemed_at AS redeemedAt
           FROM leaderboard_rewards r JOIN keys k ON k.id = r.key_id
           LEFT JOIN profiles p ON p.user_id = r.user_id
          ORDER BY r.created_at DESC, r.period, r.rank LIMIT ?`,
      )
      .bind(limit)
      .all(),
    db
      .prepare(
        `SELECT period, period_start AS periodStart, period_end AS periodEnd, winners, total, settled_at AS settledAt
           FROM leaderboard_settlements ORDER BY settled_at DESC, period LIMIT 60`,
      )
      .all(),
  ]);
  return { rewards: rewards.results, settlements: settlements.results };
}
