import { hmacHex, uuid } from './crypto';
import { claimDaily, dayOf, getEco, grantReward } from './economy';
import { type Env } from './env';
import { ApiError, bad } from './errors';
import { ensurePlayerId, normalizePlayerId, userIdByPlayerId } from './player-id';
import { getSetting, type TaskSettings, type TaskVideo } from './settings';
import { promoSafe, recordVideoComplete, recordVideoView } from './promo-stats';

/**
 * 任务大厅（docs/contracts/tasks.md）：每日登录、看视频、邀请好友、注册。
 * 奖励都走 economy.ts 的 grantReward()（进钱包、写 bonus 流水、按 ref 幂等），这里只管资格和次数。
 *
 * - 看视频：start 记开始时间，看够秒数才能 claim。长视频（≥ videoMinSec 秒）看满 videoMinSec 秒，
 *   短视频要看完整条，奖励不同。每天 videoPerDay 次（长短合计），
 *   流水 ref = task-video:<userId>:<day>:<第几次>，并发重复领也只成一次。
 *   当天累计看满几次另有达标奖（videoGoals），ref = task-video-goal:<userId>:<day>:<档位>。
 * - 邀请：新账号带邀请人的玩家 ID 调 bind；对方注册并玩满 inviteMinPlays 局后，邀请人来领。
 *   流水 ref = task-invite:<被邀请人>，每个被邀请人只发一次。领的时候比对双方用过的设备（IP 默认不查），重合就作废。
 */

const VIDEO_NOTE = 'task-video';
const GOAL_NOTE = 'task-video-goal';
const INVITE_NOTE = 'task-invite';
/** 开始看之后多久内必须来领（防止攒一堆开始记录） */
const WATCH_TTL_MS = 2 * 3600_000;
/** 比对 IP/设备时往前看多久 */
const MARK_WINDOW_MS = 30 * 86_400_000;

const DEV = /^[a-f0-9]{16,128}$/;

/** IPv6 同一个家庭/手机的地址后半段会变，只取前 64 位；IPv4 用整个地址。 */
export function networkOf(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [head = '', tail] = ip.toLowerCase().split('::');
  const h = head ? head.split(':') : [];
  const rest = tail ? tail.split(':') : [];
  const full =
    tail === undefined
      ? h
      : [...h, ...Array<string>(Math.max(0, 8 - h.length - rest.length)).fill('0'), ...rest];
  return full
    .slice(0, 4)
    .map((x) => x.replace(/^0+(?=.)/, ''))
    .join(':');
}

/** 记下这个账号这次用的 IP 和设备（HMAC 后再存）。dev 是大厅算好的设备摘要，可空。 */
export async function touchMarks(
  env: Env,
  userId: string,
  ip: string,
  dev: string | undefined,
  now: number,
) {
  const rows: [string, string][] = [];
  if (ip && ip !== 'unknown')
    rows.push(['ip', await hmacHex(env.KEY_PEPPER, `mark-ip|${networkOf(ip)}`)]);
  if (dev && DEV.test(dev)) rows.push(['dev', await hmacHex(env.KEY_PEPPER, `mark-dev|${dev}`)]);
  if (!rows.length) return;
  await env.DB.batch(
    rows.map(([kind, value]) =>
      env.DB.prepare(
        `INSERT INTO user_marks (user_id, kind, value, seen_at) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT (user_id, kind, value) DO UPDATE SET seen_at = excluded.seen_at`,
      ).bind(userId, kind, value, now),
    ),
  );
}

export const cleanDev = (v: unknown) => (typeof v === 'string' && DEV.test(v) ? v : undefined);

/** 今天（统计时区）已经发了几笔某种任务奖励 */
async function grantedToday(db: D1Database, userId: string, note: string, start: number) {
  const r = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM ledger
       WHERE user_id = ? AND type = 'bonus' AND note = ? AND created_at >= ?`,
    )
    .bind(userId, note, start)
    .first<{ n: number }>();
  return r?.n ?? 0;
}

/** 这个视频要看几秒、给多少 */
const videoRule = (s: TaskSettings, v: TaskVideo) =>
  v.sec >= s.videoMinSec
    ? { minSec: s.videoMinSec, reward: s.videoReward }
    : { minSec: v.sec, reward: s.videoShortReward };
const liveVideos = (s: TaskSettings) =>
  s.videoPerDay > 0 ? s.videos.filter((v) => v.enabled && videoRule(s, v).reward > 0) : [];
/** 每人每天实际能看几次：每条视频都设了上限时，不会超过各条上限之和 */
const dailyMax = (s: TaskSettings, videos: TaskVideo[]) =>
  videos.length && videos.every((v) => v.perUser)
    ? Math.min(
        s.videoPerDay,
        videos.reduce((n, v) => n + (v.perUser ?? 0), 0),
      )
    : s.videoPerDay;
const goalRef = (userId: string, day: number, count: number) =>
  `${GOAL_NOTE}:${userId}:${day}:${count}`;
const publicVideo = (v: TaskVideo) => ({
  id: v.id,
  url: v.url,
  poster: v.poster,
  title: v.title,
  link: v.link,
  pixel: v.pixel,
});

// ---------- 列表 ----------

interface RefRow {
  invitee_id: string;
  status: 'pending' | 'paid' | 'rejected';
  bound_at: number;
  nickname: string | null;
  registered: number;
  plays: number;
}

async function referrals(db: D1Database, inviterId: string) {
  const r = await db
    .prepare(
      `SELECT r.invitee_id, r.status, r.bound_at, p.nickname,
              (p.registered_at IS NOT NULL AND p.deleted_at IS NULL) AS registered,
              (SELECT COUNT(*) FROM plays x WHERE x.user_id = r.invitee_id AND x.ended_at IS NOT NULL) AS plays
       FROM referrals r LEFT JOIN profiles p ON p.user_id = r.invitee_id
       WHERE r.inviter_id = ? ORDER BY r.bound_at DESC LIMIT 200`,
    )
    .bind(inviterId)
    .all<RefRow>();
  return r.results;
}

const isReady = (x: RefRow, s: TaskSettings) =>
  x.status === 'pending' && !!x.registered && x.plays >= s.inviteMinPlays;

/** GET /v1/tasks：任务大厅的全部内容。 */
export async function taskList(env: Env, userId: string, now: number) {
  const db = env.DB;
  const [s, eco, u] = await Promise.all([
    getSetting(db, 'tasks'),
    getSetting(db, 'economy'),
    getEco(db, userId),
  ]);
  const bonus = await getSetting(db, 'bonus');
  const d = dayOf(env, now);
  const registered = !!u.registered;

  const [dailyDone, videoDone, inviteToday, goalRows] = await Promise.all([
    registered && eco.dailyLogin > 0
      ? db
          .prepare(`SELECT 1 FROM ledger WHERE type = 'bonus' AND ref = ?`)
          .bind(`daily:${userId}:${d.day}`)
          .first()
      : null,
    grantedToday(db, userId, VIDEO_NOTE, d.start),
    registered ? grantedToday(db, userId, INVITE_NOTE, d.start) : 0,
    db
      .prepare(
        `SELECT ref FROM ledger
         WHERE user_id = ? AND type = 'bonus' AND note = ? AND created_at >= ?`,
      )
      .bind(userId, GOAL_NOTE, d.start)
      .all<{ ref: string }>(),
  ]);

  const videos = liveVideos(s);
  const videoOn = videos.length > 0;
  const allowed = registered || s.videoGuests;
  const goalsClaimed = new Set(goalRows.results.map((r) => r.ref));
  const goals = s.videoGoals.map((g) => {
    const claimed = goalsClaimed.has(goalRef(userId, d.day, g.count));
    return { ...g, claimed, ready: videoOn && allowed && !claimed && videoDone >= g.count };
  });
  const inviteOn = s.inviteReward > 0;
  const refs = registered && inviteOn ? await referrals(db, userId) : [];
  const ready = refs.filter((x) => isReady(x, s)).length;
  const inviteLeft = Math.max(0, s.invitePerDay - inviteToday);

  const daily = {
    amount: eco.dailyLogin,
    enabled: eco.dailyLogin > 0,
    claimable: registered && eco.dailyLogin > 0 && !dailyDone,
    nextAt: d.next,
  };
  const video = {
    enabled: videoOn,
    /** 现在有的长/短视频各给多少；没有这一类视频时为 null */
    longReward: videos.some((v) => v.sec >= s.videoMinSec) ? s.videoReward : null,
    shortReward: videos.some((v) => v.sec < s.videoMinSec) ? s.videoShortReward : null,
    minSec: s.videoMinSec,
    perDay: dailyMax(s, videos),
    done: videoDone,
    /** 当天累计达标奖，ready = 可以领 */
    goals,
    /** 游客能不能做（不能时界面提示先注册） */
    allowed,
    nextAt: d.next,
  };
  const invite = {
    enabled: inviteOn,
    reward: s.inviteReward,
    perDay: s.invitePerDay,
    minPlays: s.inviteMinPlays,
    /** 邀请码 = 自己的玩家 ID；游客没有（先注册） */
    code: registered && inviteOn ? await ensurePlayerId(db, userId, now) : null,
    ready,
    /** 今天还能领几个（超出的留到明天） */
    todayLeft: inviteLeft,
    pending: refs.filter((x) => x.status === 'pending' && !isReady(x, s)).length,
    paid: refs.filter((x) => x.status === 'paid').length,
    friends: refs.slice(0, 20).map((x) => ({
      name: x.nickname || null,
      status: isReady(x, s) ? 'ready' : x.status,
      registered: !!x.registered,
      plays: Math.min(x.plays, s.inviteMinPlays),
      at: x.bound_at,
    })),
  };
  const register = { amount: bonus.register, done: registered };
  const claimable =
    (daily.claimable ? 1 : 0) +
    goals.filter((g) => g.ready).length +
    (ready > 0 && inviteLeft > 0 ? 1 : 0);
  return { registered, claimable, daily, video, invite, register };
}

// ---------- 每日登录（接口在 economy.ts，这里转一下，任务大厅一个入口） ----------

export const claimDailyTask = claimDaily;

// ---------- 看视频 ----------

/** skip：这台设备上放不出来的视频 id（文件失效、被拦截插件挡住），挑片时跳过。 */
export async function startVideo(
  env: Env,
  userId: string,
  videoId: unknown,
  now: number,
  skip: unknown = [],
) {
  if (!Array.isArray(skip) || skip.length > 200 || skip.some((x) => typeof x !== 'string'))
    throw bad('skip must be a list of video ids');
  const db = env.DB;
  const [s, u] = await Promise.all([getSetting(db, 'tasks'), getEco(db, userId)]);
  const videos = liveVideos(s);
  if (!videos.length) throw new ApiError('BAD_REQUEST', 'video task is off');
  if (!u.registered && !s.videoGuests) throw new ApiError('FORBIDDEN', 'sign up first');
  const d = dayOf(env, now);
  const done = await grantedToday(db, userId, VIDEO_NOTE, d.start);
  if (done >= s.videoPerDay)
    throw new ApiError('DAILY_LIMIT', 'no more videos today', { nextAt: d.next });

  let video = typeof videoId === 'string' ? videos.find((v) => v.id === videoId) : undefined;
  if (!video) {
    const playable = videos.filter((v) => !skip.includes(v.id));
    if (!playable.length) throw new ApiError('NOT_FOUND', 'no other video');
    // 轮着放：从上次打开的那条往后排（没看完就关掉的也算放过，下次换下一条）
    const [last, today] = await Promise.all([
      db
        .prepare(
          `SELECT video_id FROM task_watches WHERE user_id = ? ORDER BY started_at DESC LIMIT 1`,
        )
        .bind(userId)
        .first<{ video_id: string }>(),
      db
        .prepare(
          `SELECT video_id, COUNT(*) AS n FROM task_watches WHERE user_id = ? AND claimed_at >= ?
           GROUP BY video_id`,
        )
        .bind(userId, d.start)
        .all<{ video_id: string; n: number }>(),
    ]);
    const seen = new Map(today.results.map((r) => [r.video_id, r.n]));
    const from = videos.findIndex((v) => v.id === last?.video_id) + 1;
    video = [...videos.slice(from), ...videos.slice(0, from)].find(
      (v) => playable.includes(v) && !(v.perUser && (seen.get(v.id) ?? 0) >= v.perUser),
    );
    if (!video) throw new ApiError('DAILY_LIMIT', 'no more videos today', { nextAt: d.next });
  }
  const rule = videoRule(s, video);
  const id = `w_${uuid()}`;
  // 同一时间只留一个没领的：否则同时开 5 个，等 30 秒就能一起领
  await db.batch([
    db.prepare(`DELETE FROM task_watches WHERE user_id = ? AND claimed_at IS NULL`).bind(userId),
    db
      .prepare(
        `INSERT INTO task_watches (id, user_id, video_id, min_sec, reward, started_at) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(id, userId, video.id, rule.minSec, rule.reward, now),
  ]);
  await promoSafe(recordVideoView(db, video, userId, now));
  return {
    watchId: id,
    video: publicVideo(video),
    minSec: rule.minSec,
    claimAt: now + rule.minSec * 1000,
    reward: rule.reward,
    done,
    perDay: dailyMax(s, videos),
  };
}

export async function claimVideo(env: Env, userId: string, watchId: string, now: number) {
  const db = env.DB;
  const s = await getSetting(db, 'tasks');
  const w = await db
    .prepare(`SELECT * FROM task_watches WHERE id = ? AND user_id = ?`)
    .bind(watchId, userId)
    .first<{
      id: string;
      video_id: string;
      started_at: number;
      claimed_at: number | null;
      min_sec: number;
      reward: number;
    }>();
  if (!w) throw new ApiError('NOT_FOUND', 'unknown watch');
  if (w.claimed_at) return { granted: false as const, reason: 'already' };
  // 允许 1 秒误差（网络往返）
  const waitMs = w.started_at + w.min_sec * 1000 - 1000 - now;
  if (waitMs > 0) return { granted: false as const, reason: 'too_soon', waitMs };
  if (now - w.started_at > WATCH_TTL_MS) return { granted: false as const, reason: 'expired' };
  const d = dayOf(env, now);
  const done = await grantedToday(db, userId, VIDEO_NOTE, d.start);
  if (done >= s.videoPerDay) return { granted: false as const, reason: 'limit', nextAt: d.next };
  // 先占住这次观看，再发奖励：并发重复提交只有一个能往下走
  const lock = await db
    .prepare(`UPDATE task_watches SET claimed_at = ? WHERE id = ? AND claimed_at IS NULL`)
    .bind(now, watchId)
    .run();
  if (!lock.meta.changes) return { granted: false as const, reason: 'already' };
  const r = await grantReward(
    db,
    userId,
    w.reward,
    `${VIDEO_NOTE}:${userId}:${d.day}:${done + 1}`,
    VIDEO_NOTE,
    now,
  );
  if (!r.granted) {
    await db.prepare(`UPDATE task_watches SET claimed_at = NULL WHERE id = ?`).bind(watchId).run();
    return { granted: false as const, reason: 'busy' };
  }
  await promoSafe(recordVideoComplete(db, w.video_id, now));
  return { ...r, done: done + 1, perDay: dailyMax(s, liveVideos(s)), nextAt: d.next };
}

/** 领当天累计达标奖（看满 count 次）。每档每天一次。 */
export async function claimVideoGoal(env: Env, userId: string, count: number, now: number) {
  const db = env.DB;
  const [s, u] = await Promise.all([getSetting(db, 'tasks'), getEco(db, userId)]);
  if (!u.registered && !s.videoGuests) throw new ApiError('FORBIDDEN', 'sign up first');
  const goal = s.videoGoals.find((g) => g.count === count);
  if (!goal) throw new ApiError('NOT_FOUND', 'unknown goal');
  const d = dayOf(env, now);
  if ((await grantedToday(db, userId, VIDEO_NOTE, d.start)) < goal.count)
    return { granted: false as const, reason: 'not_yet' };
  const ref = goalRef(userId, d.day, goal.count);
  const r = await grantReward(db, userId, goal.reward, ref, GOAL_NOTE, now);
  if (!r.granted) return { granted: false as const, reason: 'already' };
  return { ...r, nextAt: d.next };
}

// ---------- 邀请 ----------

/**
 * 新账号绑定邀请人（大厅在落地带 ?inv=<玩家ID> 时调）。只有账号建立 inviteMaxAgeHours 小时内能绑，
 * 每个账号只能绑一次。游客也可以先绑（注册后才算数）。
 */
export async function bindInvite(env: Env, userId: string, code: unknown, now: number) {
  const db = env.DB;
  const s = await getSetting(db, 'tasks');
  if (!(s.inviteReward > 0)) return { bound: false as const, reason: 'disabled' };
  const pid = normalizePlayerId(code);
  if (!pid) throw bad('code must be a player id');
  const inviterId = await userIdByPlayerId(db, pid);
  if (!inviterId) return { bound: false as const, reason: 'unknown' };
  if (inviterId === userId) return { bound: false as const, reason: 'self' };
  const [me, inviter] = await Promise.all([getEco(db, userId), getEco(db, inviterId)]);
  if (!inviter.registered || inviter.status !== 'active')
    return { bound: false as const, reason: 'unknown' };
  if (now - me.created_at > s.inviteMaxAgeHours * 3600_000)
    return { bound: false as const, reason: 'too_old' };
  // 不能互相邀请（A 邀请了 B，B 再来绑 A）
  const loop = await db
    .prepare(`SELECT 1 FROM referrals WHERE invitee_id = ? AND inviter_id = ?`)
    .bind(inviterId, userId)
    .first();
  if (loop) return { bound: false as const, reason: 'self' };
  const ins = await db
    .prepare(`INSERT OR IGNORE INTO referrals (invitee_id, inviter_id, bound_at) VALUES (?, ?, ?)`)
    .bind(userId, inviterId, now)
    .run();
  if (!ins.meta.changes) return { bound: false as const, reason: 'already' };
  return { bound: true as const };
}

/** 两个账号有没有用过同一个 IP / 同一台设备（最近 30 天） */
async function sharedMark(db: D1Database, a: string, b: string, kind: 'ip' | 'dev', now: number) {
  const r = await db
    .prepare(
      `SELECT 1 FROM user_marks x JOIN user_marks y ON y.kind = x.kind AND y.value = x.value
       WHERE x.user_id = ?1 AND y.user_id = ?2 AND x.kind = ?3 AND x.seen_at >= ?4 AND y.seen_at >= ?4
       LIMIT 1`,
    )
    .bind(a, b, kind, now - MARK_WINDOW_MS)
    .first();
  return !!r;
}

/** 邀请人领已达标的邀请奖励（一次领完，受每日个数限制，超出的明天再领）。 */
export async function claimInvites(env: Env, userId: string, now: number) {
  const db = env.DB;
  const [s, u] = await Promise.all([getSetting(db, 'tasks'), getEco(db, userId)]);
  if (!u.registered) throw new ApiError('FORBIDDEN', 'sign up first');
  const d = dayOf(env, now);
  if (!(s.inviteReward > 0)) return { granted: 0, amount: 0, rejected: 0, nextAt: d.next };
  let today = await grantedToday(db, userId, INVITE_NOTE, d.start);
  const ready = (await referrals(db, userId)).filter((x) => isReady(x, s)).reverse(); // 先邀请的先领
  let granted = 0;
  let rejected = 0;
  let balance: number | undefined;
  for (const x of ready) {
    if (today >= s.invitePerDay) break;
    const reason =
      (s.inviteBlockSameDevice && (await sharedMark(db, userId, x.invitee_id, 'dev', now))
        ? 'same_device'
        : null) ??
      (s.inviteBlockSameIp && (await sharedMark(db, userId, x.invitee_id, 'ip', now))
        ? 'same_ip'
        : null);
    if (reason) {
      await db
        .prepare(
          `UPDATE referrals SET status = 'rejected', reason = ? WHERE invitee_id = ? AND status = 'pending'`,
        )
        .bind(reason, x.invitee_id)
        .run();
      rejected++;
      continue;
    }
    const r = await grantReward(
      db,
      userId,
      s.inviteReward,
      `${INVITE_NOTE}:${x.invitee_id}`,
      INVITE_NOTE,
      now,
    );
    await db
      .prepare(
        `UPDATE referrals SET status = 'paid', paid_at = ? WHERE invitee_id = ? AND status = 'pending'`,
      )
      .bind(now, x.invitee_id)
      .run();
    if (r.granted) {
      granted++;
      today++;
      balance = r.balance;
    }
  }
  const left = ready.length - granted - rejected;
  return {
    granted,
    amount: granted * s.inviteReward,
    rejected,
    /** 达标但今天领满了、明天再领的个数 */
    waiting: left,
    ...(balance !== undefined ? { balance } : {}),
    nextAt: d.next,
  };
}
