import { uuid, verifyTicket } from './crypto';
import { getLimits, type Env } from './env';
import { ApiError } from './errors';
import { vipPlayAmount } from '@khelo/sun-vip';
import { getVip } from './vip';

export async function startSession(db: D1Database, userId: string, gameId: string, now: number) {
  const id = `s_${uuid()}`;
  await db
    .prepare('INSERT INTO sessions (id, user_id, game_id, started_at) VALUES (?, ?, ?, ?)')
    .bind(id, userId, gameId, now)
    .run();
  return id;
}

interface SessionRow {
  id: string;
  game_id: string;
  started_at: number;
  ended_at: number | null;
  flags: string;
}

export interface EndInput {
  sessionId: string;
  score: number;
  level: number;
  tickets: string[];
}

/**
 * 结算一局。核对：
 * - ticket 签名正确、属于该用户和该游戏、是本局期间买的、以前没被用过（用过就作废）
 * - 分数不超过「基础值 + 每秒上限 × 服务端计时的时长」，关卡不超过上限
 * 有问题的对局照样记录，但打上 flags、不发 Stars 和在线 Sun，返回 ok:false。
 * 正常的对局按时长发 Stars，并发在线 Sun（按 VIP 等级加成，见 packages/sun-vip），返回 sunEarned。
 * 同一局重复结算只生效第一次。
 */
export async function endSession(env: Env, userId: string, input: EndInput, now: number) {
  const db = env.DB;
  const limits = getLimits(env);
  const s = await db
    .prepare(
      'SELECT id, game_id, started_at, ended_at, flags FROM sessions WHERE id = ? AND user_id = ?',
    )
    .bind(input.sessionId, userId)
    .first<SessionRow>();
  if (!s) throw new ApiError('SESSION_NOT_FOUND');
  if (s.ended_at !== null) return { ok: s.flags === '', sunEarned: 0 };
  const elapsedSec = Math.max(0, (now - s.started_at) / 1000);
  if (elapsedSec > limits.sessionMaxSec) throw new ApiError('SESSION_EXPIRED');

  const flags = new Set<string>();

  // ticket：一次性。逐个原子地标记为已用，标记不上的就是伪造/重复/别人的/别的游戏的
  const orderIds = new Set<string>();
  for (const t of input.tickets) {
    const orderId = await verifyTicket(env.TOKEN_SECRET, t, userId);
    if (!orderId || orderIds.has(orderId)) flags.add('bad_ticket');
    else orderIds.add(orderId);
  }
  let ticketsUsed = 0;
  if (orderIds.size > 0) {
    const res = await db.batch(
      [...orderIds].map((id) =>
        db
          .prepare(
            `UPDATE orders SET session_id = ?1, consumed_at = ?2
             WHERE id = ?3 AND user_id = ?4 AND game_id = ?5 AND session_id IS NULL AND created_at >= ?6`,
          )
          .bind(s.id, now, id, userId, s.game_id, s.started_at),
      ),
    );
    ticketsUsed = res.reduce((n, r) => n + (r.meta.changes ?? 0), 0);
    if (ticketsUsed !== orderIds.size) flags.add('bad_ticket');
  }

  const gl = await db
    .prepare(
      'SELECT max_score_per_sec, max_score_base, max_level FROM game_limits WHERE game_id = ?',
    )
    .bind(s.game_id)
    .first<{ max_score_per_sec: number; max_score_base: number; max_level: number }>();
  const perSec = gl?.max_score_per_sec ?? limits.maxScorePerSec;
  const base = gl?.max_score_base ?? limits.maxScoreBase;
  const maxLevel = gl?.max_level ?? limits.maxLevel;
  if (input.score > base + perSec * elapsedSec) flags.add('score_cap');
  if (input.level > maxLevel) flags.add('level_cap');

  const flagStr = [...flags].sort().join(',');
  const earned = flagStr ? 0 : Math.floor(elapsedSec / limits.starsEverySec) * limits.starsPerStep;
  // 当天（按统计时区）已经发过的 Stars，封顶在 SQL 里算，避免并发结算绕过上限
  const tz = limits.statsTzOffsetMin * 60_000;
  const dayStart = Math.floor((now + tz) / 86_400_000) * 86_400_000 - tz;
  const award = `MIN(?1, MAX(0, ?2 - (SELECT COALESCE(SUM(stars_awarded), 0) FROM sessions
                 WHERE user_id = ?3 AND ended_at >= ?4)))`;

  const [, upd] = await db.batch([
    db
      .prepare(
        `UPDATE users SET stars = stars + ${award}
         WHERE id = ?3 AND EXISTS (SELECT 1 FROM sessions WHERE id = ?5 AND ended_at IS NULL)`,
      )
      .bind(earned, limits.starsDailyCap, userId, dayStart, s.id),
    db
      .prepare(
        `UPDATE sessions SET stars_awarded = ${award}, ended_at = ?6, score = ?7, level = ?8,
                tickets_used = ?9, flags = ?10
         WHERE id = ?5 AND ended_at IS NULL`,
      )
      .bind(
        earned,
        limits.starsDailyCap,
        userId,
        dayStart,
        s.id,
        now,
        input.score,
        input.level,
        ticketsUsed,
        flagStr,
      ),
  ]);
  if (upd?.meta.changes !== 1) {
    // 并发的另一个请求先结算了
    const again = await db
      .prepare('SELECT flags FROM sessions WHERE id = ?')
      .bind(s.id)
      .first<{ flags: string }>();
    return { ok: again?.flags === '', sunEarned: 0 };
  }
  if (flagStr) return { ok: false, sunEarned: 0 };
  return { ok: true, sunEarned: await awardPlaySun(env, userId, s, elapsedSec, dayStart, now) };
}

/**
 * 在线 Sun：每满 playSunEverySec 秒给 playSunPerStep，每天封顶 playSunDailyCap，两者都按 VIP 加成。
 * 记一笔 bonus 流水（ref = play:<sessionId>，item = play）。封顶在 SQL 里算（同一事务），并发结算也不会超。
 */
async function awardPlaySun(
  env: Env,
  userId: string,
  s: SessionRow,
  elapsedSec: number,
  dayStart: number,
  now: number,
): Promise<number> {
  const limits = getLimits(env);
  if (limits.playSunPerStep <= 0 || limits.playSunEverySec <= 0) return 0;
  const steps = Math.floor(elapsedSec / limits.playSunEverySec);
  if (steps <= 0) return 0;
  const vip = await getVip(env.DB, userId);
  const level = vip?.level ?? null;
  const earned = vipPlayAmount(level, limits.playSunPerStep) * steps;
  const cap = vipPlayAmount(level, limits.playSunDailyCap);
  const db = env.DB;
  const ref = `play:${s.id}`;
  const award = `MIN(?2, MAX(0, ?3 - (SELECT COALESCE(SUM(amount), 0) FROM ledger
                 WHERE user_id = ?1 AND type = 'bonus' AND item = 'play' AND created_at >= ?4)))`;
  const [, ins] = await db.batch<{ amount: number }>([
    db
      .prepare(
        `UPDATE users SET balance = balance + ${award}
         WHERE id = ?1 AND ${award} > 0 AND NOT EXISTS (SELECT 1 FROM ledger WHERE type = 'bonus' AND ref = ?5)`,
      )
      .bind(userId, earned, cap, dayStart, ref),
    db
      .prepare(
        `INSERT OR IGNORE INTO ledger (user_id, type, amount, balance_after, ref, game_id, item, note, created_at)
         SELECT id, 'bonus', ${award}, balance, ?5, ?6, 'play', ?7, ?8 FROM users
         WHERE id = ?1 AND ${award} > 0
         RETURNING amount`,
      )
      .bind(
        userId,
        earned,
        cap,
        dayStart,
        ref,
        s.game_id,
        level ? `VIP${level} online` : 'online',
        now,
      ),
  ]);
  return ins?.results[0]?.amount ?? 0;
}
