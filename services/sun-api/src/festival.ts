import { hmacHex, uuid } from './crypto';
import { dayOf, getEco } from './economy';
import { type Env } from './env';
import { bitrefillConfigured, bitrefillRows } from './bitrefill';
import { ApiError } from './errors';
import { getSetting, type FestivalPrize, type FestivalSettings } from './settings';
import { networkOf } from './tasks';

/**
 * 节日活动·砸金蛋（docs/contracts/festival.md）。和其他模块只有三处接触：
 * 读 plays 表算锤子、读 user_marks 比对设备、往 ledger 写 bonus 流水加钱包。自己的数据只在 festival_draws。
 *
 * - 锤子不单独存：今天的锤子 = min(每天上限, 白送 + 今天玩完的局数 ÷ 每几局一把 + 今天看完的视频数 ÷ 每几条一把) − 今天已砸次数。
 *   看完的视频数 = 今天任务大厅发出的看视频奖励笔数（ledger note = task-video），所以看视频本身的奖励和次数不受这里影响。
 *   只算玩满 minPlaySec 秒、没退还、不是好友对战、不是竞猜的局（局数是前端上报的，所以不看分数，只看时长）。
 * - 砸一次 = 一个 D1 batch：写 festival_draws（UNIQUE(活动, 用户, 日, 第几次) 挡住连点和并发；
 *   库存、全站当天预算也在这条语句里再核一次）→ 写 ledger → 加余额。第一条没写进去，后两条都不生效。
 * - 抽到的奖没货了或超了当天预算，换成保底奖（不限量里最小的那个）。保底奖不受预算限制，所以预算是"大奖闸门"。
 */

const NOTE = 'festival';
const MARK_WINDOW_MS = 30 * 86_400_000;

/** 现在这个人能不能参加。test = 后台填的测试账号，不看开关和时间。 */
export function phaseOf(s: FestivalSettings, now: number) {
  if (!s.enabled) return 'off' as const;
  if (s.startAt && now < s.startAt) return 'soon' as const;
  if (s.endAt && now >= s.endAt) return 'ended' as const;
  return 'live' as const;
}

/** 保底奖：不限量的奖里金额最小的。parseSetting 保证至少有一个。 */
export const fallbackPrize = (s: FestivalSettings) =>
  s.prizes
    .filter((p) => p.stock === 0 && p.kind === 'sun')
    .sort((a, b) => a.amount - b.amount)[0] ?? s.prizes[0]!;

/** 按概率抽一个。r 是 [0, 1) 的随机数。 */
export function pickPrize(prizes: FestivalPrize[], r: number): FestivalPrize {
  let at = Math.floor(r * 10_000);
  for (const p of prizes) {
    at -= Math.round(p.pct * 100);
    if (at < 0) return p;
  }
  return prizes[prizes.length - 1]!;
}

function random01() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]! / 2 ** 32;
}

const publicPrizes = (s: FestivalSettings) =>
  s.prizes.map((p) => ({
    id: p.id,
    nameEn: p.nameEn,
    nameHi: p.nameHi,
    kind: p.kind,
    amount: p.amount,
    pct: p.pct,
    big: p.big,
  }));

/** 放进 /v1/promo 的一小段：大厅靠它决定要不要显示入口。出错时调用方按 active:false 处理。 */
export async function publicFestival(db: D1Database, now: number) {
  const s = await getSetting(db, 'festival');
  const phase = phaseOf(s, now);
  // testers：有测试账号时让大厅去问一下 /v1/festival（只有测试账号会拿到 active）
  // 活动结束（或关掉）后，中了实物的人还要回来填收货信息、看发货状态：奖池里有实物时也让大厅问一下
  const hasItems = phase !== 'soon' && s.prizes.some((p) => p.kind !== 'sun');
  if (phase !== 'live') return { active: false, testers: s.testIds.length > 0 || hasItems };
  return {
    active: true,
    testers: false,
    eventId: s.eventId,
    titleEn: s.titleEn,
    titleHi: s.titleHi,
    endAt: s.endAt || null,
  };
}

async function isTester(db: D1Database, s: FestivalSettings, userId: string) {
  if (!s.testIds.length) return false;
  const r = await db
    .prepare('SELECT code FROM friend_codes WHERE user_id = ?')
    .bind(userId)
    .first<{ code: string | null }>();
  return !!r?.code && s.testIds.includes(String(r.code));
}

interface Counts {
  plays: number;
  videos: number;
  drawn: number;
  /** 今天转发过没有 */
  shared: boolean;
}

/** 今天转发过的记号：存在 user_marks（kind=dev），值带账号，和设备标记、别人的记号都对不上 */
const shareMark = (s: FestivalSettings, userId: string, day: number) =>
  `fz-share:${s.eventId}:${day}:${userId}`;

async function countsToday(
  env: Env,
  s: FestivalSettings,
  userId: string,
  day: { day: number; start: number },
): Promise<Counts> {
  const eco = await getSetting(env.DB, 'economy');
  const exempt = eco.feeExempt.flatMap((g) => [g, `${g}-max`]);
  const marks = exempt.map(() => '?').join(',');
  const since = Math.max(day.start, s.startAt || 0);
  const [p, d, v, sh] = await env.DB.batch<{ n: number }>([
    env.DB.prepare(
      `SELECT COUNT(*) AS n FROM plays
       WHERE user_id = ? AND ended_at >= ? AND refunded_at IS NULL AND party = 0
         AND ended_at - started_at >= ?
         ${exempt.length ? `AND game_id NOT IN (${marks})` : ''}`,
    ).bind(userId, since, eco.minPlaySec * 1000, ...exempt),
    env.DB.prepare(
      `SELECT COUNT(*) AS n FROM festival_draws WHERE event_id = ? AND user_id = ? AND day = ?`,
    ).bind(s.eventId, userId, day.day),
    env.DB.prepare(
      `SELECT COUNT(*) AS n FROM ledger
       WHERE user_id = ? AND type = 'bonus' AND note = 'task-video' AND created_at >= ?`,
    ).bind(userId, since),
    env.DB.prepare(
      `SELECT COUNT(*) AS n FROM user_marks WHERE user_id = ? AND kind = 'dev' AND value = ?`,
    ).bind(userId, shareMark(s, userId, day.day)),
  ]);
  return {
    shared: s.shareHammers > 0 && (sh?.results[0]?.n ?? 0) > 0,
    plays: p?.results[0]?.n ?? 0,
    drawn: d?.results[0]?.n ?? 0,
    videos: s.videosPerHammer > 0 ? (v?.results[0]?.n ?? 0) : 0,
  };
}

/** 玩游戏挣到的锤子。开了「首局先给」：第 1 局给 1 把，之后每 N 局再给 1 把（N=2 就是第 1、3、5 局）。 */
const playHammers = (s: FestivalSettings, plays: number) =>
  s.firstPlayHammer
    ? plays >= 1
      ? 1 + Math.floor((plays - 1) / s.playsPerHammer)
      : 0
    : Math.floor(plays / s.playsPerHammer);
/** 再玩几局得下一把 */
const playsToNext = (s: FestivalSettings, plays: number) =>
  s.firstPlayHammer
    ? plays < 1
      ? 1
      : s.playsPerHammer - ((plays - 1) % s.playsPerHammer)
    : s.playsPerHammer - (plays % s.playsPerHammer);

const capped = (n: number, cap: number) => (cap > 0 ? Math.min(n, cap) : n);
/** 今天靠玩游戏、看视频各挣了几把（各有每天上限） */
const fromPlays = (s: FestivalSettings, c: Counts) =>
  capped(playHammers(s, c.plays), s.playHammersPerDay);
const fromVideos = (s: FestivalSettings, c: Counts) =>
  s.videosPerHammer > 0
    ? capped(Math.floor(c.videos / s.videosPerHammer), s.videoHammersPerDay)
    : 0;

const earnedOf = (s: FestivalSettings, c: Counts) =>
  Math.min(
    s.hammersPerDay,
    s.freeHammers + fromPlays(s, c) + fromVideos(s, c) + (c.shared ? s.shareHammers : 0),
  );

/** GET /v1/festival：活动内容、奖池和概率、我今天的锤子。 */
export async function festivalState(env: Env, userId: string, now: number) {
  const db = env.DB;
  const s = await getSetting(db, 'festival');
  let phase: 'off' | 'soon' | 'ended' | 'live' = phaseOf(s, now);
  const test = phase !== 'live' && (await isTester(db, s, userId));
  if (test) phase = 'live';
  if (phase !== 'live')
    return {
      active: false as const,
      phase,
      startAt: s.startAt || null,
      // 活动不开时，还没处理完的实物奖（等填地址、等发货）仍让玩家进得来
      pendingClaims: await pendingClaims(db, s, userId),
      openClaims: await openClaims(db, userId),
    };
  const u = await getEco(db, userId);
  const d = dayOf(env, now);
  const c = await countsToday(env, s, userId, d);
  const earned = earnedOf(s, c);
  const allowed = !!u.registered || !s.registeredOnly;
  const full = earned >= s.hammersPerDay;
  const playFull = s.playHammersPerDay > 0 && fromPlays(s, c) >= s.playHammersPerDay;
  const videoFull = s.videoHammersPerDay > 0 && fromVideos(s, c) >= s.videoHammersPerDay;
  const toNext = full || playFull ? 0 : playsToNext(s, c.plays);
  const videosToNext =
    full || videoFull || s.videosPerHammer <= 0
      ? 0
      : s.videosPerHammer - (c.videos % s.videosPerHammer);
  const eco = await getSetting(db, 'economy');
  return {
    active: true as const,
    test,
    eventId: s.eventId,
    titleEn: s.titleEn,
    titleHi: s.titleHi,
    endAt: s.endAt || null,
    serverNow: now,
    registered: !!u.registered,
    allowed,
    hammers: allowed ? Math.max(0, earned - c.drawn) : 0,
    drawn: c.drawn,
    perDay: s.hammersPerDay,
    playsPerHammer: s.playsPerHammer,
    firstPlayHammer: s.firstPlayHammer,
    /** 再玩几局得下一把；今天的锤子已经拿满时为 0 */
    playsToNext: toNext,
    /** 每看几条视频得一把（0 = 看视频不给）；再看几条得下一把 */
    videosPerHammer: s.videosPerHammer,
    videosToNext,
    /** 每天靠玩游戏、看视频各最多几把（0 = 不限）；一局至少玩几秒才算 */
    playHammersPerDay: s.playHammersPerDay,
    videoHammersPerDay: s.videoHammersPerDay,
    minPlaySec: eco.minPlaySec,
    /** 转发一次给几把（0 = 不给）；今天转发过没有；现在转发还能不能多拿 */
    shareHammers: s.shareHammers,
    shared: c.shared,
    canShare: allowed && s.shareHammers > 0 && !c.shared && !full,
    nextAt: d.next,
    /** 我中的实物奖里还没填收货信息的有几个（入口红点、弹窗提醒用） */
    pendingClaims: await pendingClaims(db, s, userId),
    openClaims: await openClaims(db, userId),
    prizes: publicPrizes(s),
    /** 未砸中展示奖品：其余五个蛋里显示的东西（空 = 大厅用奖池里别的奖） */
    showcase: s.showcase,
  };
}

/** POST /v1/festival/share：玩家点了转发。每天记一次，给 shareHammers 把锤子。转没转出去验证不了，只认点击。 */
export async function festivalShare(env: Env, userId: string, now: number) {
  const db = env.DB;
  const s = await getSetting(db, 'festival');
  if (phaseOf(s, now) !== 'live' && !(await isTester(db, s, userId)))
    throw new ApiError('FORBIDDEN', 'the event is not running');
  const u = await getEco(db, userId);
  if (u.status !== 'active') throw new ApiError('FORBIDDEN', 'account is not active');
  if (s.shareHammers > 0 && (u.registered || !s.registeredOnly))
    await db
      .prepare(
        `INSERT OR IGNORE INTO user_marks (user_id, kind, value, seen_at) VALUES (?1, 'dev', ?2, ?3)`,
      )
      .bind(userId, shareMark(s, userId, dayOf(env, now).day), now)
      .run();
  return festivalState(env, userId, now);
}

/** 同一台设备今天有没有别的账号砸过 */
async function deviceUsed(
  db: D1Database,
  s: FestivalSettings,
  userId: string,
  day: number,
  now: number,
) {
  const r = await db
    .prepare(
      `SELECT 1 FROM user_marks x JOIN user_marks y ON y.kind = x.kind AND y.value = x.value
       WHERE x.user_id = ?1 AND x.kind = 'dev' AND x.seen_at >= ?2 AND y.user_id != ?1 AND y.seen_at >= ?2
         AND EXISTS (SELECT 1 FROM festival_draws f WHERE f.event_id = ?3 AND f.day = ?4 AND f.user_id = y.user_id)
       LIMIT 1`,
    )
    .bind(userId, now - MARK_WINDOW_MS, s.eventId, day)
    .first();
  return !!r;
}

/**
 * 同一个 IP 中奖品的记号前缀。festival_draws 没有 IP 列，不想为此改表，
 * 所以每中一个实物/线上奖品，往 user_marks 记一条 kind='ip'、值 = 这个前缀 + 砸蛋编号（HMAC 后的值，不存原文）。
 * 值带 fz: 前缀且每条都不同，不会和普通 IP 标记（邀请防刷用）对上。
 */
async function ipTagOf(env: Env, s: FestivalSettings, ip: string) {
  if (!ip || ip === 'unknown') return '';
  const h = await hmacHex(env.KEY_PEPPER, `fz-ip|${s.eventId}|${networkOf(ip)}`);
  return `fz:${h.slice(0, 40)}:`;
}

/** 这个 IP 最后一次中奖品已经过了 ipPrizeDays 天：把它的记号清掉，重新从 0 算。 */
async function resetIpMarks(db: D1Database, s: FestivalSettings, ipTag: string, now: number) {
  if (!ipTag) return;
  await db
    .prepare(
      `DELETE FROM user_marks WHERE kind = 'ip' AND value >= ?1 AND value < ?1 || '~'
         AND NOT EXISTS (SELECT 1 FROM user_marks WHERE kind = 'ip' AND value >= ?1 AND value < ?1 || '~' AND seen_at > ?2)`,
    )
    .bind(ipTag, now - s.ipPrizeDays * 86_400_000)
    .run();
}

/** 写一次砸蛋。返回 false = 没写进去（这个次数被并发占了，或库存/预算在这一瞬间用完了）。 */
async function writeDraw(
  db: D1Database,
  s: FestivalSettings,
  userId: string,
  day: number,
  seq: number,
  prize: FestivalPrize,
  rolled: string | null,
  guard: boolean,
  now: number,
  ipTag: string,
): Promise<{ balance: number; id: string } | null> {
  const ref = `${NOTE}:${s.eventId}:${userId}:${day}:${seq}`;
  const id = uuid();
  const [ins, , upd] = await db.batch<{ balance: number }>([
    db
      .prepare(
        `INSERT OR IGNORE INTO festival_draws (id, event_id, user_id, day, seq, prize_id, kind, amount, rolled, created_at)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10
         WHERE EXISTS (SELECT 1 FROM users WHERE id = ?3 AND status = 'active')
           AND NOT EXISTS (SELECT 1 FROM ledger WHERE type = 'bonus' AND ref = ?13)
           AND (?11 = 0 OR (SELECT COUNT(*) FROM festival_draws WHERE event_id = ?2 AND prize_id = ?6) < ?11)
           AND (?12 = 0 OR (SELECT COALESCE(SUM(amount), 0) FROM festival_draws
                            WHERE event_id = ?2 AND day = ?4 AND kind = 'sun') + ?8 <= ?12)
           AND (?14 = 0 OR (SELECT COUNT(*) FROM festival_draws
                            WHERE event_id = ?2 AND user_id = ?3 AND day = ?4 AND kind != 'sun') < ?14)
           AND (?15 = 0 OR (SELECT COUNT(*) FROM user_marks
                            WHERE kind = 'ip' AND value >= ?16 AND value < ?16 || '~') < ?15)`,
      )
      .bind(
        id,
        s.eventId,
        userId,
        day,
        seq,
        prize.id,
        prize.kind,
        prize.amount,
        rolled,
        now,
        guard ? prize.stock : 0,
        guard ? s.dailyBudget : 0,
        ref,
        // 实物、线上奖品：每人每天最多中几个。阳光奖不限
        guard && prize.kind !== 'sun' ? s.prizesPerDay : 0,
        // 同一个 IP 最多中几个奖品（过期的记号在砸之前已经清掉）
        guard && prize.kind !== 'sun' && ipTag ? s.ipPrizes : 0,
        ipTag,
      ),
    ...(prize.kind !== 'sun'
      ? [
          // 实物、线上奖品：不动钱包，写一条绑定账号的领取记录，等玩家填收货信息
          db
            .prepare(
              `INSERT INTO festival_claims (id, event_id, user_id, prize_id, prize_en, prize_hi, created_at, updated_at)
               SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7 WHERE changes() = 1`,
            )
            .bind(id, s.eventId, userId, prize.id, prize.nameEn, prize.nameHi, now),
          db.prepare(`SELECT balance FROM users WHERE id = ?1 AND changes() = 1`).bind(userId),
          ...(ipTag
            ? [
                db
                  .prepare(
                    `INSERT OR IGNORE INTO user_marks (user_id, kind, value, seen_at)
                     SELECT ?1, 'ip', ?2, ?3 WHERE changes() = 1`,
                  )
                  .bind(userId, ipTag + id, now),
              ]
            : []),
        ]
      : [
          db
            .prepare(
              `INSERT INTO ledger (user_id, type, amount, balance_after, ref, note, created_at)
               SELECT id, 'bonus', ?2, balance + ?2, ?3, ?4, ?5 FROM users WHERE id = ?1 AND changes() = 1`,
            )
            .bind(userId, prize.amount, ref, NOTE, now),
          db
            .prepare(
              `UPDATE users SET balance = balance + ?2 WHERE id = ?1 AND changes() = 1 RETURNING balance`,
            )
            .bind(userId, prize.amount),
        ]),
  ]);
  const balance = upd?.results[0]?.balance;
  return ins?.meta.changes && balance !== undefined ? { balance, id } : null;
}

/** POST /v1/festival/draw：用一把锤子砸一次。 */
export async function festivalDraw(env: Env, userId: string, now: number, ip = '') {
  const db = env.DB;
  const s = await getSetting(db, 'festival');
  if (phaseOf(s, now) !== 'live' && !(await isTester(db, s, userId)))
    throw new ApiError('FORBIDDEN', 'the event is not running');
  const u = await getEco(db, userId);
  if (u.status !== 'active') throw new ApiError('FORBIDDEN', 'account is not active');
  if (s.registeredOnly && !u.registered) return { ok: false as const, reason: 'sign_up' };
  const d = dayOf(env, now);
  const c = await countsToday(env, s, userId, d);
  if (earnedOf(s, c) - c.drawn <= 0)
    return {
      ok: false as const,
      reason: c.drawn >= s.hammersPerDay ? 'limit' : 'no_hammer',
      nextAt: d.next,
    };
  if (s.oneDevice && c.drawn === 0 && (await deviceUsed(db, s, userId, d.day, now)))
    return { ok: false as const, reason: 'device' };

  const ipTag = s.ipPrizes > 0 ? await ipTagOf(env, s, ip) : '';
  await resetIpMarks(db, s, ipTag, now);
  const rolled = pickPrize(s.prizes, random01());
  const fallback = fallbackPrize(s);
  const seq = c.drawn + 1;
  let prize = rolled;
  let done = await writeDraw(db, s, userId, d.day, seq, prize, null, true, now, ipTag);
  if (done === null && rolled.id !== fallback.id) {
    // 没货、超预算，或这个人今天、这个 IP 这几天的奖品次数满了：换保底奖再写一次。次数已被并发占掉时这次也写不进去
    prize = fallback;
    done = await writeDraw(db, s, userId, d.day, seq, prize, rolled.id, false, now, ipTag);
  } else if (done === null) {
    done = await writeDraw(db, s, userId, d.day, seq, prize, null, false, now, ipTag);
  }
  if (done === null) return { ok: false as const, reason: 'busy' };
  const balance = done.balance;
  const earned = earnedOf(s, c);
  return {
    ok: true as const,
    prize: {
      id: prize.id,
      nameEn: prize.nameEn,
      nameHi: prize.nameHi,
      kind: prize.kind,
      amount: prize.amount,
      big: prize.big,
      /** 兑奖链接只给中奖的人 */
      claimUrl: prize.claimUrl ?? '',
    },
    /** 实物奖：领取记录的编号，接着用它填收货信息 */
    claimId: prize.kind !== 'sun' ? done.id : null,
    balance,
    hammers: Math.max(0, earned - seq),
    drawn: seq,
    perDay: s.hammersPerDay,
  };
}

// ---------- 实物奖：领取记录 ----------

/** 还等着玩家动手的奖品数（入口红点） */
async function pendingClaims(db: D1Database, s: FestivalSettings, userId: string) {
  try {
    const r = await db
      .prepare(
        `SELECT prize_en AS en, prize_hi AS hi, prize_id AS prizeId, event_id AS eventId,
                (SELECT d.kind FROM festival_draws d WHERE d.id = festival_claims.id) AS kind
         FROM festival_claims WHERE user_id = ? AND status = 'pending'`,
      )
      .bind(userId)
      .all<{ en: string; hi: string; prizeId: string; eventId: string; kind: string | null }>();
    // 只数还要玩家动手的：要填资料的（话费、实物）和配了兑奖链接的。其他线上奖品不用填，等我们发就行
    return r.results.filter(
      (c) =>
        c.kind !== 'digital' ||
        /recharge|top[\s-]?up|रिचार्ज|रीचार्ज/i.test(`${c.en} ${c.hi}`) ||
        (c.eventId === s.eventId && !!s.prizes.find((p) => p.id === c.prizeId)?.claimUrl),
    ).length;
  } catch {
    // 表还没建（迁移 0031 没跑）时当没有：不能因为它让整个活动打不开
    return 0;
  }
}

/** 还没完结的实物奖：等填地址、等发货，加上最近 14 天内发货或被拒的（让玩家看得到结果） */
async function openClaims(db: D1Database, userId: string) {
  try {
    const r = await db
      .prepare(
        `SELECT COUNT(*) AS n FROM festival_claims
         WHERE user_id = ?1 AND (status IN ('pending', 'submitted') OR updated_at >= ?2)`,
      )
      .bind(userId, Date.now() - 14 * 86_400_000)
      .first<{ n: number }>();
    return r?.n ?? 0;
  } catch {
    return 0;
  }
}

const CLAIM_COLS = `id, (SELECT d.kind FROM festival_draws d WHERE d.id = festival_claims.id) AS kind, event_id AS eventId, prize_id AS prizeId, prize_en AS prizeEn, prize_hi AS prizeHi, status,
  name, phone, line1, line2, city, state, pin, tracking, note, created_at AS at, submitted_at AS submittedAt`;

/** GET /v1/festival/claims：我中过的实物奖（活动结束后也能看、能填）。 */
export async function myClaims(env: Env, userId: string) {
  const r = await env.DB.prepare(
    `SELECT ${CLAIM_COLS} FROM festival_claims WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`,
  )
    .bind(userId)
    .all<Record<string, unknown>>();
  // 奖品配了兑奖链接的，带给中奖的人（只认本期的奖品编号）
  const s = await getSetting(env.DB, 'festival');
  const link = (c: Record<string, unknown>) =>
    c.eventId === s.eventId ? (s.prizes.find((p) => p.id === c.prizeId)?.claimUrl ?? '') : '';
  return { items: r.results.map((c) => ({ ...c, claimUrl: link(c) })) };
}

export interface ClaimAddress {
  name: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pin: string;
}

/** 校验玩家填的收货信息。电话只留数字和开头的 +。 */
export function parseAddress(b: Record<string, unknown>): ClaimAddress {
  const text = (k: string, min: number, max: number) => {
    const v = typeof b[k] === 'string' ? (b[k] as string).replace(/\s+/g, ' ').trim() : '';
    if (v.length < min || v.length > max)
      throw new ApiError('BAD_REQUEST', `${k} must be ${min} to ${max} characters`);
    return v;
  };
  const phone = text('phone', 7, 20).replace(/[\s().-]/g, '');
  if (!/^\+?\d{7,15}$/.test(phone))
    throw new ApiError('BAD_REQUEST', 'phone must be 7 to 15 digits');
  const pin = text('pin', 3, 12);
  if (!/^[A-Za-z0-9 -]+$/.test(pin)) throw new ApiError('BAD_REQUEST', 'pin looks wrong');
  return {
    name: text('name', 2, 60),
    phone,
    line1: text('line1', 5, 120),
    line2: text('line2', 0, 120),
    city: text('city', 2, 60),
    state: text('state', 2, 60),
    pin,
  };
}

/**
 * 线上奖品（会员、话费）只要一个充值账号：account 存在 name 列，备注存在 line1 列，其余留空。
 * 这样不用给表加列，后台列表、注销清空都和实物走同一套。
 */
export function parseAccount(b: Record<string, unknown>): ClaimAddress {
  const text = (k: string, min: number, max: number) => {
    const v = typeof b[k] === 'string' ? (b[k] as string).replace(/\s+/g, ' ').trim() : '';
    if (v.length < min || v.length > max)
      throw new ApiError('BAD_REQUEST', `${k} must be ${min} to ${max} characters`);
    return v;
  };
  return {
    name: text('account', 3, 120),
    phone: '',
    line1: text('remark', 0, 120),
    line2: '',
    city: '',
    state: '',
    pin: '',
  };
}

/** POST /v1/festival/claims/:id/address：填或改收货信息（线上奖品填充值账号）。发货、拒绝之后不能再改。 */
export async function submitClaim(
  env: Env,
  userId: string,
  claimId: string,
  b: Record<string, unknown>,
  now: number,
) {
  const kind = await env.DB.prepare(
    `SELECT d.kind FROM festival_claims f JOIN festival_draws d ON d.id = f.id WHERE f.id = ? AND f.user_id = ?`,
  )
    .bind(claimId, userId)
    .first<{ kind: string }>();
  if (!kind) throw new ApiError('NOT_FOUND', 'unknown prize');
  const a = kind.kind === 'digital' ? parseAccount(b) : parseAddress(b);
  const r = await env.DB.prepare(
    `UPDATE festival_claims SET name = ?3, phone = ?4, line1 = ?5, line2 = ?6, city = ?7, state = ?8, pin = ?9,
            status = 'submitted', submitted_at = ?10, updated_at = ?10
     WHERE id = ?1 AND user_id = ?2 AND status IN ('pending', 'submitted')`,
  )
    .bind(claimId, userId, a.name, a.phone, a.line1, a.line2, a.city, a.state, a.pin, now)
    .run();
  if (!r.meta.changes) {
    const row = await env.DB.prepare(
      `SELECT status FROM festival_claims WHERE id = ? AND user_id = ?`,
    )
      .bind(claimId, userId)
      .first<{ status: string }>();
    if (!row) throw new ApiError('NOT_FOUND', 'unknown prize');
    return { ok: false as const, reason: 'locked', status: row.status };
  }
  return { ok: true as const, status: 'submitted' };
}

/** 后台：实物发放列表。status 可省（全部）。 */
export async function adminClaims(env: Env, status: string | undefined, limit: number) {
  const ok = ['pending', 'submitted', 'shipped', 'rejected'];
  const filter = status && ok.includes(status) ? status : null;
  const r = await env.DB.prepare(
    `SELECT f.id, (SELECT d.kind FROM festival_draws d WHERE d.id = f.id) AS kind, f.user_id AS userId, c.code AS playerId, p.nickname, f.event_id AS eventId, f.prize_id AS prizeId,
            f.prize_en AS prizeEn, f.status, f.name, f.phone, f.line1, f.line2, f.city, f.state, f.pin,
            f.tracking, f.note, f.created_at AS at, f.submitted_at AS submittedAt, f.updated_at AS updatedAt
     FROM festival_claims f LEFT JOIN profiles p ON p.user_id = f.user_id
       LEFT JOIN friend_codes c ON c.user_id = f.user_id
     WHERE (?1 IS NULL OR f.status = ?1) ORDER BY f.created_at DESC LIMIT ?2`,
  )
    .bind(filter, limit)
    .all<Record<string, unknown>>();
  const n = await env.DB.prepare(
    `SELECT status, COUNT(*) AS n FROM festival_claims GROUP BY status`,
  ).all<{ status: string; n: number }>();
  const counts: Record<string, number> = { pending: 0, submitted: 0, shipped: 0, rejected: 0 };
  for (const x of n.results) counts[x.status] = x.n;
  // Bitrefill：每条线上奖品配没配商品、下过的订单状态
  const s = await getSetting(env.DB, 'festival');
  const orders = await bitrefillRows(
    env,
    r.results.filter((x) => x.kind === 'digital').map((x) => String(x.id)),
  );
  const items = r.results.map((x) => {
    if (x.kind !== 'digital') return x;
    const p = x.eventId === s.eventId ? s.prizes.find((q) => q.id === x.prizeId) : undefined;
    return {
      ...x,
      bitrefillProduct: p?.bitrefillProduct ?? '',
      bitrefillPackage: p?.bitrefillPackage ?? '',
      bitrefill: orders[String(x.id)] ?? null,
    };
  });
  return { items, counts, bitrefill: bitrefillConfigured(env) };
}

/**
 * 后台改一条领取记录：标记已发货（可带快递单号）、拒绝（note 写原因，玩家能看到）、退回待处理。
 * 没填收货信息的不能标记发货。
 */
export async function adminUpdateClaim(
  env: Env,
  claimId: string,
  b: Record<string, unknown>,
  now: number,
) {
  const status = b.status;
  if (status !== 'shipped' && status !== 'rejected' && status !== 'submitted')
    throw new ApiError('BAD_REQUEST', 'status must be shipped, rejected or submitted');
  const text = (k: string) => {
    const v = typeof b[k] === 'string' ? (b[k] as string).trim() : '';
    if (v.length > 200) throw new ApiError('BAD_REQUEST', `${k} is too long`);
    return v;
  };
  const row = await env.DB.prepare(`SELECT status, name FROM festival_claims WHERE id = ?`)
    .bind(claimId)
    .first<{ status: string; name: string | null }>();
  if (!row) throw new ApiError('NOT_FOUND', 'unknown claim');
  if (status !== 'rejected' && !row.name)
    throw new ApiError('BAD_REQUEST', 'the player has not filled in a delivery address yet');
  await env.DB.prepare(
    `UPDATE festival_claims SET status = ?2, tracking = ?3, note = ?4, updated_at = ?5 WHERE id = ?1`,
  )
    .bind(claimId, status, text('tracking'), text('note'), now)
    .run();
  return { ok: true, status };
}

// ---------- 后台 ----------

/** 后台「节日活动」页的数字：今天发了多少、每个奖出了几个。 */
export async function festivalStats(env: Env, now: number) {
  const db = env.DB;
  const s = await getSetting(db, 'festival');
  const d = dayOf(env, now);
  const [today, all, byPrize] = await db.batch<Record<string, number | string>>([
    db
      .prepare(
        `SELECT COUNT(*) AS draws, COUNT(DISTINCT user_id) AS players, COALESCE(SUM(amount), 0) AS sun
         FROM festival_draws WHERE event_id = ? AND day = ?`,
      )
      .bind(s.eventId, d.day),
    db
      .prepare(
        `SELECT COUNT(*) AS draws, COUNT(DISTINCT user_id) AS players, COALESCE(SUM(amount), 0) AS sun
         FROM festival_draws WHERE event_id = ?`,
      )
      .bind(s.eventId),
    db
      .prepare(
        `SELECT prize_id, COUNT(*) AS n FROM festival_draws WHERE event_id = ? GROUP BY prize_id`,
      )
      .bind(s.eventId),
  ]);
  const out: Record<string, number> = {};
  for (const r of byPrize?.results ?? []) out[String(r.prize_id)] = Number(r.n);
  return {
    eventId: s.eventId,
    phase: phaseOf(s, now),
    serverNow: now,
    dailyBudget: s.dailyBudget,
    today: today?.results[0] ?? { draws: 0, players: 0, sun: 0 },
    total: all?.results[0] ?? { draws: 0, players: 0, sun: 0 },
    byPrize: out,
  };
}

/** 最近的中奖记录（当前这一期）。 */
export async function festivalDraws(env: Env, limit: number, bigOnly: boolean) {
  const s = await getSetting(env.DB, 'festival');
  const big = s.prizes.filter((p) => p.big).map((p) => p.id);
  if (bigOnly && !big.length) return { items: [] };
  const r = await env.DB.prepare(
    `SELECT f.id, f.user_id AS userId, c.code AS playerId, p.nickname, f.prize_id AS prizeId,
            f.amount, f.rolled, f.created_at AS at
     FROM festival_draws f LEFT JOIN profiles p ON p.user_id = f.user_id
       LEFT JOIN friend_codes c ON c.user_id = f.user_id
     WHERE f.event_id = ? ${bigOnly ? `AND f.prize_id IN (${big.map(() => '?').join(',')})` : ''}
     ORDER BY f.created_at DESC LIMIT ?`,
  )
    .bind(s.eventId, ...(bigOnly ? big : []), limit)
    .all();
  return { items: r.results };
}
