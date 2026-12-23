import { bucketCapFor, rankLevelFor, rankStatus, type RankStatus } from '@khelo/sun-vip';
import { uuid } from './crypto';
import { getLimits, type Env } from './env';
import { ApiError } from './errors';
import { ensurePlayerId } from './player-id';
import { getSetting, type EconomySettings, TIME_GAMES } from './settings';

/**
 * 经营核心 v2（docs/contracts/economy-v2.md）。
 *
 * - 阳光桶：自动恢复、有上限，只能付开局费，不能送好友。不存流水，只存 users.bucket / bucket_at，
 *   读的时候按时间算：现在的量 = min(上限, bucket + 过去的分钟数 × 每分钟恢复量)。bucket 为 NULL = 满。
 * - 钱包：users.balance，和以前一样。开局费先扣桶，桶不够的部分扣钱包（记一笔 spend，item = play）。
 * - 经验：users.xp。花 Sun（开局费、道具、竞猜下注）按比例给，玩完一局、破纪录、每日首局另给。
 * 每个改钱的操作都是一个 D1 batch（事务）：第 1 条语句是闸门，没命中时后面的都不生效。
 */

export interface UserEco {
  id: string;
  balance: number;
  stars: number;
  status: string;
  created_at: number;
  bucket: number | null;
  bucket_at: number | null;
  xp: number;
  free_plays_used: number;
  xp_day: number;
  registered: number;
}

const ECO_SQL = `SELECT u.id, u.balance, u.stars, u.status, u.created_at, u.bucket, u.bucket_at, u.xp,
    u.free_plays_used, u.xp_day,
    EXISTS (SELECT 1 FROM profiles p WHERE p.user_id = u.id AND p.registered_at IS NOT NULL
            AND p.deleted_at IS NULL) AS registered
  FROM users u WHERE u.id = ?`;

export async function getEco(db: D1Database, userId: string): Promise<UserEco> {
  const u = await db.prepare(ECO_SQL).bind(userId).first<UserEco>();
  if (!u) throw new ApiError('UNAUTHORIZED', 'unknown user');
  return u;
}

/** 统计时区（默认印度时间）的「第几天」和这一天的起点。 */
export function dayOf(env: Env, now: number) {
  const tz = getLimits(env).statsTzOffsetMin * 60_000;
  const day = Math.floor((now + tz) / 86_400_000);
  return { day, start: day * 86_400_000 - tz, next: (day + 1) * 86_400_000 - tz };
}

/** 桶里现在有多少。 */
export function bucketAmount(
  u: Pick<UserEco, 'bucket' | 'bucket_at'>,
  cap: number,
  perMin: number,
  now: number,
): number {
  if (u.bucket === null || u.bucket === undefined) return cap;
  const gained = Math.max(0, Math.floor(((now - (u.bucket_at ?? now)) * perMin) / 60_000));
  return Math.max(0, Math.min(cap, Math.floor(u.bucket) + gained));
}

/**
 * 同上，SQL 版（在事务里用，避免并发开局把桶扣成负数）。c = 上限，r = 每分钟，n = 现在。
 * 必须 CAST：D1 把 JS 数字都绑成 REAL，除法会得到小数，小数会一路带进钱包和流水。
 */
const bucketSql = (c: string, r: string, n: string) =>
  `CAST(MAX(0, MIN(${c}, COALESCE(bucket, ${c}) + MAX(0, ((${n} - COALESCE(bucket_at, ${n})) * ${r}) / 60000))) AS INTEGER)`;

export interface BucketView {
  amount: number;
  cap: number;
  perMin: number;
  fullAt: number | null;
  serverNow: number;
}

export function bucketView(u: UserEco, s: EconomySettings, now: number): BucketView {
  const cap = bucketCapFor(u.xp, s.bucketCap);
  const amount = bucketAmount(u, cap, s.bucketPerMin, now);
  const fullAt =
    amount >= cap || s.bucketPerMin <= 0
      ? null
      : now + Math.ceil(((cap - amount) * 60_000) / s.bucketPerMin);
  return { amount, cap, perMin: s.bucketPerMin, fullAt, serverNow: now };
}

export interface XpView {
  earned: number;
  total: number;
  level: number;
  leveledUp: boolean;
}

export function xpView(before: number, total: number): XpView {
  return {
    earned: total - before,
    total,
    level: rankLevelFor(total),
    leveledUp: rankLevelFor(total) > rankLevelFor(before),
  };
}

/** 军衔只对注册账号显示（游客也攒经验，注册后直接看到）。 */
export function rankFor(u: UserEco, s: EconomySettings): RankStatus | null {
  return u.registered ? rankStatus(u.xp, s.bucketCap) : null;
}

const dailyRef = (userId: string, day: number) => `daily:${userId}:${day}`;

/** GET /v1/wallet 的完整内容。 */
export async function walletView(env: Env, userId: string, now: number) {
  const db = env.DB;
  const [s, u] = await Promise.all([getSetting(db, 'economy'), getEco(db, userId)]);
  const d = dayOf(env, now);
  const claimed =
    u.registered && s.dailyLogin > 0
      ? await db
          .prepare(`SELECT 1 FROM ledger WHERE type = 'bonus' AND ref = ?`)
          .bind(dailyRef(userId, d.day))
          .first()
      : null;
  return {
    balance: u.balance,
    stars: u.stars,
    bucket: bucketView(u, s, now),
    play: {
      fee: s.playFee,
      freeLeft: Math.max(0, s.freeRounds - u.free_plays_used),
      refundSec: s.refundSec,
    },
    daily: {
      amount: s.dailyLogin,
      claimable: !!u.registered && s.dailyLogin > 0 && !claimed,
      nextAt: d.next,
    },
    vip: rankFor(u, s),
  };
}

// ---------- 奖励 ----------

/**
 * 发一笔奖励进钱包（每日登录、任务大厅的看视频/邀请等都走这里）。
 * ref 全局唯一（ledger 的 UNIQUE(type, ref)）= 幂等：同一个 ref 只发一次。封禁账号不发。
 */
export async function grantReward(
  db: D1Database,
  userId: string,
  amount: number,
  ref: string,
  note: string,
  now: number,
): Promise<{ granted: true; amount: number; balance: number } | { granted: false }> {
  if (!(amount > 0)) return { granted: false };
  const [ins, upd] = await db.batch<{ balance: number }>([
    db
      .prepare(
        `INSERT OR IGNORE INTO ledger (user_id, type, amount, balance_after, ref, note, created_at)
         SELECT id, 'bonus', ?2, balance + ?2, ?3, ?4, ?5 FROM users WHERE id = ?1 AND status = 'active'`,
      )
      .bind(userId, amount, ref, note, now),
    // changes() = 1：上一条（写流水）真的插入了才加余额
    db
      .prepare(
        `UPDATE users SET balance = balance + ?2 WHERE id = ?1 AND changes() = 1 RETURNING balance`,
      )
      .bind(userId, amount),
  ]);
  const balance = upd?.results[0]?.balance;
  if (!ins?.meta.changes || balance === undefined) return { granted: false };
  return { granted: true, amount, balance };
}

/** 每日登录奖励：只给注册账号，统计时区每天一次。 */
export async function claimDaily(env: Env, userId: string, now: number) {
  const db = env.DB;
  const [s, u] = await Promise.all([getSetting(db, 'economy'), getEco(db, userId)]);
  const d = dayOf(env, now);
  if (s.dailyLogin <= 0) return { granted: false as const, reason: 'disabled', nextAt: d.next };
  if (!u.registered) return { granted: false as const, reason: 'guest', nextAt: d.next };
  const r = await grantReward(db, userId, s.dailyLogin, dailyRef(userId, d.day), 'daily', now);
  if (!r.granted) return { granted: false as const, reason: 'already', nextAt: d.next };
  return { ...r, nextAt: d.next };
}

// ---------- 开局 ----------

interface PlayRow {
  id: string;
  user_id: string;
  game_id: string;
  level: number | null;
  fee: number;
  from_bucket: number;
  from_wallet: number;
  free: number;
  party: number;
  xp_start: number;
  xp_end: number;
  started_at: number;
  ended_at: number | null;
  refunded_at: number | null;
  score: number | null;
  flags: string;
}

export interface StartPlayInput {
  gameId: string;
  clientPlayId: string;
  level?: number;
  /** 好友房间码（好友对战不收费、不给经验；服务端会核对这个人确实在房间里） */
  party?: string;
}

/** 这个人是不是真的在这个好友房间里（房间是 Durable Object）。没开好友房间功能时一律不算。 */
async function inPartyRoom(env: Env, userId: string, gameId: string, code: string, now: number) {
  if (!env.PARTY || !/^[A-HJKMNP-Z2-9]{6}$/.test(code)) return false;
  try {
    const pid = await ensurePlayerId(env.DB, userId, now);
    const stub = env.PARTY.get(env.PARTY.idFromName(code));
    const res = await stub.fetch(`https://room/member?pid=${encodeURIComponent(pid)}`);
    if (!res.ok) return false;
    const j = (await res.json()) as { gameId?: string; member?: boolean };
    return j.member === true && j.gameId === gameId;
  } catch {
    return false;
  }
}

function playView(p: PlayRow, u: UserEco, s: EconomySettings, now: number) {
  return {
    playId: p.id,
    fee: p.fee,
    free: p.free === 1,
    party: p.party === 1,
    fromBucket: p.from_bucket,
    fromWallet: p.from_wallet,
    balance: u.balance,
    bucket: bucketView(u, s, now),
    freeLeft: Math.max(0, s.freeRounds - u.free_plays_used),
    refundUntil: p.started_at + s.refundSec * 1000,
    xp: xpView(u.xp - p.xp_start, u.xp),
  };
}

/**
 * 开一局：收开局费（先桶后钱包）。按 (userId, clientPlayId) 幂等。
 * 免费的情况：账号的前 freeRounds 局；好友对战（partyFee 关）；fee 设成 0。
 */
export async function startPlay(env: Env, userId: string, input: StartPlayInput, now: number) {
  const db = env.DB;
  const [s, u0] = await Promise.all([getSetting(db, 'economy'), getEco(db, userId)]);
  if (s.feeExempt.includes(input.gameId) || s.feeExempt.includes(input.gameId.replace(/-max$/, '')))
    throw new ApiError('BAD_REQUEST', 'this game has no entry fee');

  const find = () =>
    db
      .prepare('SELECT * FROM plays WHERE user_id = ? AND client_play_id = ?')
      .bind(userId, input.clientPlayId)
      .first<PlayRow>();
  const replay = async (p: PlayRow) => {
    if (p.game_id !== input.gameId)
      throw new ApiError('ORDER_MISMATCH', 'clientPlayId was already used for another game');
    return playView(p, await getEco(db, userId), s, now);
  };
  const dup = await find();
  if (dup) return replay(dup);

  const party = input.party
    ? await inPartyRoom(env, userId, input.gameId, input.party, now)
    : false;
  const noFee = party && !s.partyFee;
  const noXp = party && !s.partyXp;
  const fee = noFee ? 0 : s.playFee;
  const cap = bucketCapFor(u0.xp, s.bucketCap);
  const id = `p_${uuid()}`;
  // ?1 id ?2 user ?3 clientPlayId ?4 game ?5 level ?6 fee ?7 freeRounds ?8 cap ?9 perMin ?10 now
  // ?11 party ?12 xpPer1000（好友对战不给经验时传 0）
  const cur = bucketSql('?8', '?9', '?10');
  const isFree = `(?6 > 0 AND free_plays_used < ?7)`;
  const due = `(CASE WHEN ${isFree} THEN 0 ELSE ?6 END)`;
  const [ins, upd] = await db.batch<{ balance: number }>([
    db
      .prepare(
        `INSERT INTO plays (id, user_id, client_play_id, game_id, level, fee, from_bucket, from_wallet,
                            free, party, xp_start, started_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ${due}, MIN(${cur}, ${due}), ${due} - MIN(${cur}, ${due}),
                CASE WHEN ${isFree} THEN 1 ELSE 0 END, ?11, CAST((${due} * ?12) / 1000 AS INTEGER), ?10
         FROM users WHERE id = ?2 AND status = 'active' AND ${cur} + balance >= ${due}
         ON CONFLICT (user_id, client_play_id) DO NOTHING`,
      )
      .bind(
        id,
        userId,
        input.clientPlayId,
        input.gameId,
        input.level ?? null,
        fee,
        s.freeRounds,
        cap,
        s.bucketPerMin,
        now,
        party ? 1 : 0,
        noXp ? 0 : s.xpPer1000,
      ),
    db
      .prepare(
        `UPDATE users SET
           bucket = ${bucketSql('?3', '?4', '?5')} - (SELECT from_bucket FROM plays WHERE id = ?2),
           bucket_at = ?5,
           balance = balance - (SELECT from_wallet FROM plays WHERE id = ?2),
           free_plays_used = free_plays_used + (SELECT free FROM plays WHERE id = ?2),
           xp = xp + (SELECT xp_start FROM plays WHERE id = ?2)
         WHERE id = ?1 AND EXISTS (SELECT 1 FROM plays WHERE id = ?2)
         RETURNING balance`,
      )
      .bind(userId, id, cap, s.bucketPerMin, now),
    db
      .prepare(
        `INSERT INTO ledger (user_id, type, amount, balance_after, ref, game_id, item, created_at)
         SELECT u.id, 'spend', -p.from_wallet, u.balance, p.id, p.game_id, 'play', p.started_at
         FROM plays p JOIN users u ON u.id = p.user_id WHERE p.id = ?1 AND p.from_wallet > 0`,
      )
      .bind(id),
  ]);
  if (ins?.meta.changes === 1 && upd?.results[0]) {
    const p = (await db.prepare('SELECT * FROM plays WHERE id = ?').bind(id).first<PlayRow>())!;
    return playView(p, await getEco(db, userId), s, now);
  }
  const raced = await find();
  if (raced) return replay(raced);
  if (u0.status !== 'active') throw new ApiError('FORBIDDEN', 'account disabled');
  const have = bucketAmount(u0, cap, s.bucketPerMin, now);
  const short = fee - u0.balance - have;
  throw new ApiError('INSUFFICIENT', 'not enough Sun to start', {
    fee,
    price: fee,
    bucket: have,
    balance: u0.balance,
    // 只靠桶自己恢复，什么时候够开一局（恢复速度为 0 或上限不够时为 null）
    nextPlayAt:
      s.bucketPerMin > 0 && cap + u0.balance >= fee
        ? now + Math.ceil((Math.max(0, short) * 60_000) / s.bucketPerMin)
        : null,
  });
}

const REFUNDS_PER_DAY = 20;

/** 开局后 refundSec 秒内、还没结束的局：原路退回，并收回开局给的经验。 */
export async function refundPlay(env: Env, userId: string, playId: string, now: number) {
  const db = env.DB;
  const [s, u0] = await Promise.all([getSetting(db, 'economy'), getEco(db, userId)]);
  const cap = bucketCapFor(u0.xp, s.bucketCap);
  const d = dayOf(env, now);
  const [mark] = await db.batch([
    db
      .prepare(
        `UPDATE plays SET refunded_at = ?3
         WHERE id = ?1 AND user_id = ?2 AND ended_at IS NULL AND refunded_at IS NULL
           AND started_at >= ?3 - ?4 * 1000
           AND (SELECT COUNT(*) FROM plays WHERE user_id = ?2 AND refunded_at >= ?5) < ?6`,
      )
      .bind(playId, userId, now, s.refundSec, d.start, REFUNDS_PER_DAY),
    // 桶的退桶（可以暂时高过上限，下次读的时候封顶）、钱包的退钱包、免费局退次数
    db
      .prepare(
        `UPDATE users SET
           bucket = ${bucketSql('?3', '?4', '?5')} + (SELECT from_bucket FROM plays WHERE id = ?2),
           bucket_at = ?5,
           balance = balance + (SELECT from_wallet FROM plays WHERE id = ?2),
           free_plays_used = MAX(0, free_plays_used - (SELECT free FROM plays WHERE id = ?2)),
           xp = MAX(0, xp - (SELECT xp_start FROM plays WHERE id = ?2))
         WHERE id = ?1 AND EXISTS (SELECT 1 FROM plays WHERE id = ?2 AND user_id = ?1 AND refunded_at = ?5)`,
      )
      .bind(userId, playId, cap, s.bucketPerMin, now),
    db
      .prepare(
        `INSERT OR IGNORE INTO ledger (user_id, type, amount, balance_after, ref, game_id, item, note, created_at)
         SELECT u.id, 'adjust', p.from_wallet, u.balance, 'refund:' || p.id, p.game_id, 'play', 'play refund', ?2
         FROM plays p JOIN users u ON u.id = p.user_id
         WHERE p.id = ?1 AND p.user_id = ?3 AND p.refunded_at = ?2 AND p.from_wallet > 0`,
      )
      .bind(playId, now, userId),
  ]);
  const refunded = mark?.meta.changes === 1;
  const u = refunded ? await getEco(db, userId) : u0;
  return {
    refunded,
    balance: u.balance,
    bucket: bucketView(u, s, now),
    freeLeft: Math.max(0, s.freeRounds - u.free_plays_used),
  };
}

export interface EndPlayInput {
  playId: string;
  score: number;
  level: number;
  cleared?: boolean;
  /** 获胜用时（毫秒）。只有 TIME_GAMES 里的游戏会记 */
  timeMs?: number;
}

/** 用时低于这个数不可信，不记（克朗棋困难档经典局要几分钟；赛车第 1 关全程用氮气约 57 秒） */
const MIN_TIME_MS = 45_000;

/**
 * 结束一局：核对分数（和 sessions/end 同一套 game_limits），记个人最好成绩，给经验。
 * 同一局只生效第一次。好友对战不记成绩；partyXp 关时不给经验。
 */
export async function endPlay(env: Env, userId: string, input: EndPlayInput, now: number) {
  const db = env.DB;
  const p = await db
    .prepare('SELECT * FROM plays WHERE id = ? AND user_id = ?')
    .bind(input.playId, userId)
    .first<PlayRow>();
  if (!p) throw new ApiError('NOT_FOUND', 'play not found');
  const [s, u0] = await Promise.all([getSetting(db, 'economy'), getEco(db, userId)]);
  const bestOf = () =>
    db
      .prepare(
        'SELECT best_score, best_level, best_time FROM game_bests WHERE user_id = ? AND game_id = ?',
      )
      .bind(userId, p.game_id)
      .first<{ best_score: number; best_level: number; best_time: number | null }>();
  const done = async (ok: boolean, newBest: boolean, parts: Record<string, number>) => {
    const b = await bestOf();
    const earned = Object.values(parts).reduce((a, x) => a + x, 0);
    const u = earned > 0 ? await getEco(db, userId) : u0;
    return {
      ok,
      best: {
        score: b?.best_score ?? 0,
        level: b?.best_level ?? 0,
        time: b?.best_time ?? null,
        newBest,
      },
      xp: { ...xpView(u.xp - earned, u.xp), parts },
    };
  };
  const none = { finish: 0, record: 0, firstOfDay: 0 };
  if (p.ended_at !== null || p.refunded_at !== null) return done(p.flags === '', false, none);

  const limits = getLimits(env);
  const elapsedSec = Math.max(0, (now - p.started_at) / 1000);
  const gl = await db
    .prepare(
      'SELECT max_score_per_sec, max_score_base, max_level FROM game_limits WHERE game_id = ?',
    )
    .bind(p.game_id)
    .first<{ max_score_per_sec: number; max_score_base: number; max_level: number }>();
  const flags: string[] = [];
  if (elapsedSec > limits.sessionMaxSec) flags.push('expired');
  if (
    input.score >
    (gl?.max_score_base ?? limits.maxScoreBase) +
      (gl?.max_score_per_sec ?? limits.maxScorePerSec) * elapsedSec
  )
    flags.push('score_cap');
  if (input.level > (gl?.max_level ?? limits.maxLevel)) flags.push('level_cap');
  const flagStr = flags.sort().join(',');
  const ok = flagStr === '';
  const party = p.party === 1;
  const giveXp = ok && !(party && !s.partyXp);
  const record = ok && !party; // 好友对战不记成绩

  // 用时不能比服务端看到的整局还长（留 5 秒误差），也不能短得离谱；不合理就只是不记用时
  const time =
    record &&
    input.timeMs !== undefined &&
    TIME_GAMES.includes(p.game_id) &&
    input.timeMs >= MIN_TIME_MS &&
    input.timeMs <= elapsedSec * 1000 + 5000
      ? input.timeMs
      : null;

  const best = await bestOf();
  const newBest =
    record &&
    (input.score > (best?.best_score ?? 0) ||
      input.level > (best?.best_level ?? 0) ||
      (time !== null && time < (best?.best_time ?? Infinity)));
  const d = dayOf(env, now);
  const parts = {
    finish: giveXp && elapsedSec >= s.minPlaySec ? s.xpFinish : 0,
    record: giveXp && newBest ? s.xpRecord : 0,
    // 实际发不发由下面的 SQL 按 xp_day 决定（并发结束两局也只发一次）
    firstOfDay: giveXp && elapsedSec >= s.minPlaySec && u0.xp_day < d.day ? s.xpFirstDaily : 0,
  };
  const base = parts.finish + parts.record;
  const mine = `EXISTS (SELECT 1 FROM plays WHERE id = ?1 AND user_id = ?2 AND ended_at = ?3)`;
  const stmts = [
    db
      .prepare(
        `UPDATE plays SET ended_at = ?3, score = ?4, level = ?5, cleared = ?6, flags = ?7, xp_end = ?8
         WHERE id = ?1 AND user_id = ?2 AND ended_at IS NULL AND refunded_at IS NULL`,
      )
      .bind(
        p.id,
        userId,
        now,
        input.score,
        input.level,
        input.cleared === undefined ? null : input.cleared ? 1 : 0,
        flagStr,
        base + parts.firstOfDay,
      ),
    db
      .prepare(
        `UPDATE users SET
           xp = xp + ?4 + CASE WHEN ?5 > 0 AND xp_day < ?6 THEN ?5 ELSE 0 END,
           xp_day = CASE WHEN ?5 > 0 THEN MAX(xp_day, ?6) ELSE xp_day END
         WHERE id = ?2 AND ${mine}`,
      )
      .bind(p.id, userId, now, base, parts.firstOfDay, d.day),
  ];
  if (record)
    stmts.push(
      db
        .prepare(
          // score_at / level_at（迁移 0028）：最好成绩创下的时间，记录榜同分时先达到的排前面。
          // SQLite 的 UPDATE SET 里读到的都是改之前的值，所以几列的先后不影响。
          `INSERT INTO game_bests (user_id, game_id, best_score, best_level, plays, updated_at, score_at, level_at, best_time, time_at)
           SELECT ?2, ?4, ?5, ?6, 1, ?3, ?3, ?3, ?7, CASE WHEN ?7 IS NULL THEN NULL ELSE ?3 END WHERE ${mine}
           ON CONFLICT (user_id, game_id) DO UPDATE SET
             best_score = MAX(best_score, excluded.best_score),
             best_level = MAX(best_level, excluded.best_level),
             score_at = CASE WHEN excluded.best_score > best_score OR score_at IS NULL THEN excluded.updated_at ELSE score_at END,
             level_at = CASE WHEN excluded.best_level > best_level OR level_at IS NULL THEN excluded.updated_at ELSE level_at END,
             best_time = CASE WHEN excluded.best_time < COALESCE(best_time, 9e15) THEN excluded.best_time ELSE best_time END,
             time_at = CASE WHEN excluded.best_time < COALESCE(best_time, 9e15) THEN excluded.updated_at ELSE time_at END,
             plays = plays + 1, updated_at = excluded.updated_at`,
        )
        .bind(p.id, userId, now, p.game_id, input.score, input.level, time),
    );
  const res = await db.batch(stmts);
  if (res[0]?.meta.changes !== 1) {
    // 并发的另一个请求先结束了这一局
    const again = await db
      .prepare('SELECT flags FROM plays WHERE id = ?')
      .bind(p.id)
      .first<{ flags: string }>();
    return done(again?.flags === '', false, none);
  }
  return done(ok, newBest, parts);
}

// ---------- 花 Sun 给经验（道具、竞猜下注） ----------

/** 拼进 UPDATE users 的片段：`xp = xp + <这个>`。amount、per1000 是 SQL 表达式或占位符。 */
export const spendXpSql = (amount: string, per1000: string) =>
  `CAST(((${amount}) * ${per1000}) / 1000 AS INTEGER)`;

export async function xpPer1000(db: D1Database): Promise<number> {
  return (await getSetting(db, 'economy')).xpPer1000;
}
