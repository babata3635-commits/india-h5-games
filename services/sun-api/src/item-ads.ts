import { uuid } from './crypto';
import { dayOf } from './economy';
import { type Env } from './env';
import { ApiError, bad } from './errors';
import { listPrices, type Item } from './prices';
import { getSetting, type ItemAdSettings, type TaskVideo } from './settings';
import { promoSafe, recordVideoComplete, recordVideoView } from './promo-stats';

/**
 * 看广告换道具（docs/contracts/item-ads.md）。
 *
 * 开了这个玩法的游戏（settings.itemAds.games）：每局先送几个道具（数量在游戏里定），送的用完后每种可以花 Sun
 * 买 sunPerRun 次（默认 1），再要就看一条视频拿一个；跳关只能看视频。这里只管「看了没有、今天和这一局还能看几次」，不动钱包：
 * - start：挑一条视频（任务大厅那一批，轮着放），记下开始时间和要看几秒；
 * - claim：看够秒数才算数。视频都放不出来时（failed）按兜底规则每局白送 fallbackFree 个。
 * 道具本身在游戏里生效，和花 Sun 买的一样；服务端不发 ticket，也不计入对局校验。
 */

/** 开始看之后多久内必须来领 */
const AD_TTL_MS = 2 * 3600_000;
/** 只能看广告、不能花 Sun 的道具（用户 2026-12-28 定：跳关必须看视频）。它结束这一关，不占每局的视频次数 */
const AD_ONLY: readonly Item[] = ['skip_level', 'unlock'];
/**
 * 看一次广告永久解锁的游戏（item = unlock，不用在价格表里配价格）：Jugaad Jet 的 Garuda 战机（用户 2026-12-28 定）。
 * 解锁记在游戏的本地存档里（按账号分开），服务端只管看没看够秒数。
 */
const UNLOCK_GAMES: readonly string[] = ['jet'];

const liveVideos = (videos: TaskVideo[]) => videos.filter((v) => v.enabled);
const minSecOf = (s: ItemAdSettings, v: TaskVideo) =>
  v.sec > 0 ? Math.max(1, Math.min(Math.round(v.sec), s.maxSec)) : s.maxSec;
const publicVideo = (v: TaskVideo) => ({
  id: v.id,
  url: v.url,
  poster: v.poster,
  title: v.title,
  link: v.link,
});

async function config(db: D1Database, gameId: string) {
  const s = await getSetting(db, 'itemAds');
  if (!s.enabled || !s.games.includes(gameId)) return null;
  const videos = liveVideos((await getSetting(db, 'tasks')).videos);
  // 一条能放的视频都没有：不开，游戏照旧花 Sun，免得道具拿不到
  if (!videos.length) return null;
  return { s, videos };
}

/** 这个游戏哪些道具能看广告拿（有价格的都能） */
async function adItems(db: D1Database, gameId: string): Promise<Item[]> {
  const items = new Set((await listPrices(db, gameId)).map((p) => p.item));
  if (UNLOCK_GAMES.includes(gameId)) items.add('unlock');
  else items.delete('unlock');
  return [...items];
}

/**
 * 花 Sun 之前问一句：这个道具现在能不能花 Sun 买。
 * ad = 只能看广告；limit = 这一局已经花 Sun 买够了（没有正在进行的局时不限，由游戏自己数）。
 * 同一个 clientOrderId 的重试不算新的一次。
 */
export async function sunBlocked(
  db: D1Database,
  userId: string,
  o: { gameId: string; item: Item; clientOrderId: string },
): Promise<'ad' | 'limit' | null> {
  const c = await config(db, o.gameId);
  if (!c) return null;
  if (AD_ONLY.includes(o.item) || c.s.sunPerRun <= 0) return 'ad';
  const r = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM orders
       WHERE user_id = ?1 AND game_id = ?2 AND item = ?3 AND client_order_id <> ?4
         AND created_at >= (SELECT MAX(started_at) FROM plays
                            WHERE user_id = ?1 AND game_id = ?2 AND ended_at IS NULL)`,
    )
    .bind(userId, o.gameId, o.item, o.clientOrderId)
    .first<{ n: number }>();
  return (r?.n ?? 0) >= c.s.sunPerRun ? 'limit' : null;
}

const watchedSince = async (db: D1Database, userId: string, since: number) =>
  (
    await db
      .prepare(
        `SELECT COUNT(*) AS n FROM item_ads
         WHERE user_id = ? AND claimed_at >= ? AND fallback = 0`,
      )
      .bind(userId, since)
      .first<{ n: number }>()
  )?.n ?? 0;

const watchedInPlay = async (db: D1Database, userId: string, playId: string, fallback: 0 | 1) =>
  (
    await db
      .prepare(
        `SELECT COUNT(*) AS n FROM item_ads
         WHERE user_id = ? AND play_id = ? AND claimed_at IS NOT NULL AND fallback = ?`,
      )
      .bind(userId, playId, fallback)
      .first<{ n: number }>()
  )?.n ?? 0;

/** GET /v1/item-ads?gameId=：大厅在游戏 init 时拿，转给游戏。 */
export async function itemAdInfo(env: Env, userId: string, gameId: string, now: number) {
  const c = await config(env.DB, gameId);
  if (!c) return { on: false as const };
  const items = await adItems(env.DB, gameId);
  if (!items.length) return { on: false as const };
  const d = dayOf(env, now);
  const done = await watchedSince(env.DB, userId, d.start);
  return {
    on: true as const,
    items,
    adOnly: AD_ONLY.filter((i) => items.includes(i)),
    sunPerRun: c.s.sunPerRun,
    perRun: c.s.perRun,
    perDay: c.s.perDay,
    dayLeft: Math.max(0, c.s.perDay - done),
    nextAt: d.next,
  };
}

export interface StartItemAd {
  gameId: string;
  item: Item;
  level?: number;
  playId?: string;
  /** 这台设备上放不出来的视频 id，挑片时跳过 */
  skip?: unknown;
}

export async function startItemAd(env: Env, userId: string, input: StartItemAd, now: number) {
  const skip = input.skip ?? [];
  if (!Array.isArray(skip) || skip.length > 200 || skip.some((x) => typeof x !== 'string'))
    throw bad('skip must be a list of video ids');
  const db = env.DB;
  const c = await config(db, input.gameId);
  if (!c) throw new ApiError('FORBIDDEN', 'item ads are off for this game');
  if (!(await adItems(db, input.gameId)).includes(input.item))
    throw bad('item is not available by ad');

  // 这一局：只认自己的、这个游戏的、还没结束的局；对不上就当没有局（不按局限次数，只按天）
  let playId: string | null = null;
  if (input.playId && !AD_ONLY.includes(input.item)) {
    const p = await db
      .prepare(
        `SELECT id FROM plays WHERE id = ? AND user_id = ? AND game_id = ? AND ended_at IS NULL`,
      )
      .bind(input.playId, userId, input.gameId)
      .first<{ id: string }>();
    playId = p?.id ?? null;
  }
  const d = dayOf(env, now);
  const [dayDone, runDone] = await Promise.all([
    watchedSince(db, userId, d.start),
    playId ? watchedInPlay(db, userId, playId, 0) : 0,
  ]);
  if (dayDone >= c.s.perDay)
    throw new ApiError('DAILY_LIMIT', 'no more item ads today', { scope: 'day', nextAt: d.next });
  if (runDone >= c.s.perRun)
    throw new ApiError('DAILY_LIMIT', 'no more item ads this run', { scope: 'run' });

  const playable = c.videos.filter((v) => !skip.includes(v.id));
  if (!playable.length) throw new ApiError('NOT_FOUND', 'no other video');
  // 轮着放：从这个账号上次放的那条往后排
  const last = await db
    .prepare(`SELECT video_id FROM item_ads WHERE user_id = ? ORDER BY started_at DESC LIMIT 1`)
    .bind(userId)
    .first<{ video_id: string }>();
  const from = c.videos.findIndex((v) => v.id === last?.video_id) + 1;
  const video = [...c.videos.slice(from), ...c.videos.slice(0, from)].find((v) =>
    playable.includes(v),
  )!;

  const id = `ia_${uuid()}`;
  const minSec = minSecOf(c.s, video);
  // 同一时间只留一个没领的
  await db.batch([
    db.prepare(`DELETE FROM item_ads WHERE user_id = ? AND claimed_at IS NULL`).bind(userId),
    db
      .prepare(
        `INSERT INTO item_ads (id, user_id, game_id, item, level, play_id, video_id, min_sec, started_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        userId,
        input.gameId,
        input.item,
        input.level ?? null,
        playId,
        video.id,
        minSec,
        now,
      ),
  ]);
  await promoSafe(recordVideoView(db, video, userId, now));
  return {
    adId: id,
    video: publicVideo(video),
    minSec,
    claimAt: now + minSec * 1000,
    dayLeft: c.s.perDay - dayDone,
    runLeft: c.s.perRun - runDone,
  };
}

interface AdRow {
  id: string;
  game_id: string;
  play_id: string | null;
  video_id: string;
  min_sec: number;
  started_at: number;
  claimed_at: number | null;
}

/**
 * 看完了来领。failed = 视频放不出来（大厅把能换的都换过了）：按兜底规则白送，每局最多 fallbackFree 个
 * （没有局的按 10 分钟内算）。
 */
export async function claimItemAd(
  env: Env,
  userId: string,
  adId: string,
  failed: boolean,
  now: number,
) {
  const db = env.DB;
  const w = await db
    .prepare(
      `SELECT id, game_id, play_id, video_id, min_sec, started_at, claimed_at FROM item_ads
       WHERE id = ? AND user_id = ?`,
    )
    .bind(adId, userId)
    .first<AdRow>();
  if (!w) throw new ApiError('NOT_FOUND', 'unknown ad');
  if (w.claimed_at) return { granted: false as const, reason: 'already' };
  if (now - w.started_at > AD_TTL_MS) return { granted: false as const, reason: 'expired' };
  const c = await config(db, w.game_id);
  if (!c) return { granted: false as const, reason: 'off' };
  const d = dayOf(env, now);

  if (failed) {
    if (c.s.fallbackFree <= 0) return { granted: false as const, reason: 'unavailable' };
    const used = w.play_id
      ? await watchedInPlay(db, userId, w.play_id, 1)
      : ((
          await db
            .prepare(
              `SELECT COUNT(*) AS n FROM item_ads
               WHERE user_id = ? AND game_id = ? AND fallback = 1 AND claimed_at >= ?`,
            )
            .bind(userId, w.game_id, now - 600_000)
            .first<{ n: number }>()
        )?.n ?? 0);
    if (used >= c.s.fallbackFree) return { granted: false as const, reason: 'unavailable' };
  } else {
    // 允许 1 秒误差（网络往返）
    const waitMs = w.started_at + w.min_sec * 1000 - 1000 - now;
    if (waitMs > 0) return { granted: false as const, reason: 'too_soon', waitMs };
    const [dayDone, runDone] = await Promise.all([
      watchedSince(db, userId, d.start),
      w.play_id ? watchedInPlay(db, userId, w.play_id, 0) : 0,
    ]);
    if (dayDone >= c.s.perDay || runDone >= c.s.perRun)
      return { granted: false as const, reason: 'limit', nextAt: d.next };
  }
  // 并发重复提交只有一个能成
  const lock = await db
    .prepare(`UPDATE item_ads SET claimed_at = ?, fallback = ? WHERE id = ? AND claimed_at IS NULL`)
    .bind(now, failed ? 1 : 0, adId)
    .run();
  if (!lock.meta.changes) return { granted: false as const, reason: 'already' };
  if (!failed) await promoSafe(recordVideoComplete(db, w.video_id, now));
  const dayDone = await watchedSince(db, userId, d.start);
  return {
    granted: true as const,
    fallback: failed,
    dayLeft: Math.max(0, c.s.perDay - dayDone),
  };
}

/** 后台：最近几天每款游戏、每种道具看了多少次广告、白送了多少个。 */
export async function itemAdStats(env: Env, days: number, now: number) {
  const tz = dayOf(env, now);
  const since = tz.start - (days - 1) * 86_400_000;
  const offset = tz.start - tz.day * 86_400_000;
  const { results } = await env.DB.prepare(
    `SELECT CAST((claimed_at - ?1) / 86400000 AS INTEGER) AS day, game_id, item,
            SUM(CASE WHEN fallback = 0 THEN 1 ELSE 0 END) AS watched,
            SUM(fallback) AS fallback, COUNT(DISTINCT user_id) AS users
     FROM item_ads WHERE claimed_at >= ?2
     GROUP BY day, game_id, item ORDER BY day DESC, game_id, item`,
  )
    .bind(offset, since)
    .all<{
      day: number;
      game_id: string;
      item: string;
      watched: number;
      fallback: number;
      users: number;
    }>();
  return {
    rows: results.map((r) => ({
      dayStart: r.day * 86_400_000 + offset,
      gameId: r.game_id,
      item: r.item,
      watched: r.watched,
      fallback: r.fallback,
      users: r.users,
    })),
  };
}
