import { vipLevels } from './vip';

/**
 * 阳光消耗排行榜（大厅首页右侧「Top 8」）。
 * - 消耗口径和 VIP 一样：道具扣费（spend）+ 竞猜净输（bet + win 为负的部分，赢了不算负消耗）。
 * - 只排注册账号（游客没有昵称，也没有 VIP 等级）；已注销、被禁用/拉黑（未到期）的账号不上榜。
 * - 两个周期：week = 本周（印度时间周一 00:00 起），all = 累计。
 * - 不返回 userId，只给昵称、头像、VIP 等级、消耗数；isMe 标出自己。
 * - 前八名按周期缓存 LEADERBOARD_CACHE_SEC 秒（默认 60），每次请求只为登录用户另算自己的名次。
 */

export type Period = 'week' | 'all';
export const TOP_N = 8;

const IST = 5.5 * 3600_000;
const DAY = 86400_000;

/** 本周起点（印度时间周一 00:00），毫秒时间戳 */
export function weekStart(now: number): number {
  const local = now + IST;
  const dow = (new Date(local).getUTCDay() + 6) % 7; // 周一 = 0
  return Math.floor(local / DAY) * DAY - dow * DAY - IST;
}

/** 每个可上榜用户在周期内的消耗。?1 = 周期起点，?2 = 现在 */
const SPENT_CTE = `WITH spent AS (
  SELECT l.user_id AS user_id,
         -SUM(CASE WHEN l.type = 'spend' THEN l.amount ELSE 0 END)
           + MAX(0, -SUM(CASE WHEN l.type IN ('bet', 'win') THEN l.amount ELSE 0 END)) AS spent
    FROM ledger l
    JOIN profiles p ON p.user_id = l.user_id AND p.registered_at IS NOT NULL AND p.deleted_at IS NULL
    JOIN users u ON u.id = l.user_id
   WHERE l.type IN ('spend', 'bet', 'win') AND l.created_at >= ?1
     AND (u.status = 'active' OR (u.ban_until IS NOT NULL AND u.ban_until <= ?2))
   GROUP BY l.user_id
)`;

type TopRow = {
  user_id: string;
  spent: number;
  nickname: string | null;
  avatar: string | null;
  at: number;
};
export type LeaderEntry = {
  rank: number;
  name: string | null;
  avatar: string | null;
  level: number | null;
  spent: number;
  isMe: boolean;
};
export type Leaderboard = {
  period: Period;
  since: number;
  updatedAt: number;
  top: LeaderEntry[];
  /** 登录的注册用户才有：自己的名次（没消耗时 rank = null） */
  me: { rank: number | null; spent: number } | null;
};

type Cached = { at: number; since: number; rows: TopRow[]; levels: Record<string, number | null> };
const cache = new WeakMap<D1Database, Map<Period, Cached>>();

async function loadTop(
  db: D1Database,
  period: Period,
  now: number,
  ttlMs: number,
): Promise<Cached> {
  let byPeriod = cache.get(db);
  if (!byPeriod) cache.set(db, (byPeriod = new Map()));
  const since = period === 'week' ? weekStart(now) : 0;
  const hit = byPeriod.get(period);
  if (hit && hit.since === since && now - hit.at < ttlMs) return hit;

  // 同分时先到的排前面（最后一笔消耗更早）
  const { results } = await db
    .prepare(
      `${SPENT_CTE}
       SELECT s.user_id, s.spent, p.nickname, p.avatar,
              (SELECT MAX(created_at) FROM ledger WHERE user_id = s.user_id AND type IN ('spend', 'bet')) AS at
         FROM spent s JOIN profiles p ON p.user_id = s.user_id
        WHERE s.spent > 0
        ORDER BY s.spent DESC, at ASC
        LIMIT ${TOP_N}`,
    )
    .bind(since, now)
    .all<TopRow>();
  const levels = await vipLevels(
    db,
    results.map((r) => r.user_id),
  );
  const out: Cached = { at: now, since, rows: results, levels };
  byPeriod.set(period, out);
  return out;
}

export async function getLeaderboard(
  db: D1Database,
  opts: { period: Period; now: number; ttlSec: number; userId?: string | null },
): Promise<Leaderboard> {
  const { period, now, userId } = opts;
  const t = await loadTop(db, period, now, opts.ttlSec * 1000);
  const top = t.rows.map((r, i) => ({
    rank: i + 1,
    name: r.nickname,
    avatar: r.avatar,
    level: t.levels[r.user_id] ?? null,
    spent: Number(r.spent),
    isMe: !!userId && r.user_id === userId,
  }));

  let me: Leaderboard['me'] = null;
  if (userId) {
    const mine = top.find((e) => e.isMe);
    if (mine) me = { rank: mine.rank, spent: mine.spent };
    else {
      const r = await db
        .prepare(
          `${SPENT_CTE}
           SELECT (SELECT spent FROM spent WHERE user_id = ?3) AS mine,
                  (SELECT COUNT(*) FROM spent WHERE spent > COALESCE((SELECT spent FROM spent WHERE user_id = ?3), 0)) AS above,
                  EXISTS (SELECT 1 FROM profiles WHERE user_id = ?3 AND registered_at IS NOT NULL AND deleted_at IS NULL) AS registered`,
        )
        .bind(t.since, now, userId)
        .first<{ mine: number | null; above: number; registered: number }>();
      if (r?.registered) {
        const spent = Number(r.mine ?? 0);
        me = { rank: spent > 0 ? Number(r.above) + 1 : null, spent };
      }
    }
  }
  return { period, since: t.since, updatedAt: t.at, top, me };
}
