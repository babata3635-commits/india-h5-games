/**
 * 商家广告统计（docs/contracts/promo-stats.md）。给在 SunQQ 投广告的商家报数：
 * 每条广告每天展示多少次、多少人看到、点击多少次/多少人、视频看完多少次。
 *
 * - 弹窗 popup、挂屏横幅 bar、电脑端竖幅 side：大厅显示时调 POST /v1/promo/seen 计一次展示。
 * - 点击：大厅的广告链接指向 GET /v1/go，这里计点击、生成点击 ID，再 302 跳到商家链接，
 *   链接上自动带 utm_source=sunqq、utm_medium=位置、utm_campaign=广告 id、sqclid=点击 ID，
 *   商家用自己网站上的统计（他们自己的 Meta 像素 / GA）看这些人后来注册了多少。
 * - 过关面板按钮 badge：后台给它填了跳转链接时就是一条商家广告，展示、点击和弹窗一样记。
 * - 视频 video（任务大厅看视频、看广告换道具）：服务端开始播放时计展示，看够秒数领奖时计看完。
 *
 * 防虚增：只认后台现在开着的广告（大厅报上来的 id 对不上就不记）；同一个人同一条广告一天最多算
 * VIEW_CAP 次展示、CLICK_CAP 次点击，另有去重人数；接口按 IP 限频（在 app.ts）。
 */
import { hmacHex, safeEqual } from './crypto';
import { bad } from './errors';
import { badgeAdId, getSetting, type AdCreative, type TaskVideo } from './settings';
import { istDay } from './tracking';

export const PLACEMENTS = ['popup', 'bar', 'side', 'video', 'badge'] as const;
export type Placement = (typeof PLACEMENTS)[number];
export const VIEW_CAP = 20;
export const CLICK_CAP = 5;
const SEEN_DAYS = 40;
const CLICK_DAYS = 180;

export const isPlacement = (v: unknown): v is Placement =>
  typeof v === 'string' && (PLACEMENTS as readonly string[]).includes(v);
const ID = /^[A-Za-z0-9_-]{1,40}$/;
/** 大厅本机的统计 ID（随机，不是登录凭据） */
export const VIEWER = /^[A-Za-z0-9_-]{8,64}$/;

type Found = { id: string; link: string; advertiser: string };

/** 后台现在开着的、这个位置上的这条广告。没开、没这条就是 null。 */
export async function findCreative(
  db: D1Database,
  placement: Placement,
  id: string,
): Promise<Found | null> {
  if (!ID.test(id)) return null;
  const pick = (list: (AdCreative | TaskVideo)[] | undefined) => {
    const c = (list ?? []).find((x) => x.id === id && x.enabled !== false);
    return c ? { id: c.id, link: c.link ?? '', advertiser: c.advertiser ?? '' } : null;
  };
  if (placement === 'popup') {
    const a = await getSetting(db, 'ads');
    return a.enabled && a.source === 'images' ? pick(a.creatives) : null;
  }
  if (placement === 'badge') {
    const s = await getSetting(db, 'signupBadge');
    return s.enabled && s.link && badgeAdId(s) === id
      ? { id, link: s.link, advertiser: s.advertiser }
      : null;
  }
  if (placement === 'video') return pick((await getSetting(db, 'tasks')).videos);
  const b = await getSetting(db, 'banner');
  if (!b.enabled) return null;
  return pick(placement === 'bar' ? b.creatives : b.side);
}

/**
 * 记一次展示或点击：这人今天这条第几次（超过上限不再加次数），第一次时人数 +1。
 * 返回是否算进了次数。
 */
async function bump(
  db: D1Database,
  kind: 'view' | 'click',
  placement: Placement,
  c: Found,
  viewer: string,
  now: number,
): Promise<boolean> {
  const day = istDay(now);
  const cap = kind === 'view' ? VIEW_CAP : CLICK_CAP;
  const row = await db
    .prepare(
      `INSERT INTO promo_seen (day, placement, creative_id, viewer, kind, n) VALUES (?1, ?2, ?3, ?4, ?5, 1)
       ON CONFLICT (day, placement, creative_id, viewer, kind) DO UPDATE SET n = n + 1 WHERE n < ?6
       RETURNING n`,
    )
    .bind(day, placement, c.id, viewer, kind, cap)
    .first<{ n: number }>();
  if (!row) return false;
  const [count, people] = kind === 'view' ? ['views', 'viewers'] : ['clicks', 'clickers'];
  const first = row.n === 1 ? 1 : 0;
  await db
    .prepare(
      `INSERT INTO promo_stats_daily (day, placement, creative_id, advertiser, ${count}, ${people})
       VALUES (?1, ?2, ?3, ?4, 1, ?5)
       ON CONFLICT (day, placement, creative_id) DO UPDATE SET
         ${count} = ${count} + 1, ${people} = ${people} + excluded.${people}, advertiser = excluded.advertiser`,
    )
    .bind(day, placement, c.id, c.advertiser, first)
    .run();
  return true;
}

/** 大厅报上来的一批展示（一次最多 10 条）。对不上后台广告的忽略。 */
export async function recordViews(
  db: D1Database,
  items: unknown,
  viewer: unknown,
  now: number,
): Promise<number> {
  if (typeof viewer !== 'string' || !VIEWER.test(viewer)) throw bad('viewer is invalid');
  if (!Array.isArray(items) || items.length > 10) throw bad('items must be a list (max 10)');
  let n = 0;
  for (const it of items) {
    const x = (it ?? {}) as Record<string, unknown>;
    // 视频的展示由服务端在开始播放时记，大厅报的不算
    if (!isPlacement(x.p) || x.p === 'video' || typeof x.c !== 'string') continue;
    const c = await findCreative(db, x.p, x.c);
    if (c && (await bump(db, 'view', x.p, c, viewer, now))) n++;
  }
  return n;
}

/** 统计出错不能连累发奖励：只打日志。 */
export const promoSafe = (p: Promise<unknown>) =>
  p.then(
    () => undefined,
    (e) => console.error('promo stats failed', e),
  );

/** 服务端开始放视频（任务大厅 / 换道具）时调：按账号去重。 */
export async function recordVideoView(
  db: D1Database,
  video: TaskVideo,
  userId: string,
  now: number,
) {
  await bump(
    db,
    'view',
    'video',
    { id: video.id, link: video.link, advertiser: video.advertiser ?? '' },
    userId,
    now,
  );
}

/** 视频看够秒数、领到奖励时调。 */
export async function recordVideoComplete(db: D1Database, videoId: string, now: number) {
  const c = await findCreative(db, 'video', videoId);
  await db
    .prepare(
      `INSERT INTO promo_stats_daily (day, placement, creative_id, advertiser, completes) VALUES (?1, 'video', ?2, ?3, 1)
       ON CONFLICT (day, placement, creative_id) DO UPDATE SET completes = completes + 1`,
    )
    .bind(istDay(now), videoId, c?.advertiser ?? '')
    .run();
}

/** 给商家链接加 utm 和点击 ID。商家链接里写了 {click_id} 的，也替换成点击 ID。已有的同名参数不覆盖。 */
export function landingUrl(
  link: string,
  placement: Placement,
  creativeId: string,
  clickId: string,
) {
  const u = new URL(link.replaceAll('{click_id}', clickId).replaceAll('%7Bclick_id%7D', clickId));
  const add = (k: string, v: string) => {
    if (!u.searchParams.has(k)) u.searchParams.set(k, v);
  };
  add('utm_source', 'sunqq');
  add('utm_medium', placement);
  add('utm_campaign', creativeId);
  add('sqclid', clickId);
  return u.toString();
}

/**
 * 点击：计数、记一行点击 ID，返回要跳去的商家地址。没有这条广告或没填链接就返回 null（app.ts 跳回首页）。
 * 爬虫/预取（isBot）只跳不记。
 */
export async function recordClick(
  db: D1Database,
  input: {
    placement: unknown;
    id: unknown;
    viewer: unknown;
    country: string;
    isBot: boolean;
    now: number;
  },
): Promise<string | null> {
  if (!isPlacement(input.placement) || typeof input.id !== 'string') return null;
  const c = await findCreative(db, input.placement, input.id);
  if (!c || !c.link) return null;
  const clickId = crypto.randomUUID().replaceAll('-', '');
  const viewer = typeof input.viewer === 'string' && VIEWER.test(input.viewer) ? input.viewer : '';
  // 统计出错（例如还没建表）也要照样跳到商家网站
  if (!input.isBot && viewer)
    await promoSafe(countClick(db, input.placement, c, clickId, viewer, input.country, input.now));
  return landingUrl(c.link, input.placement, c.id, clickId);
}

async function countClick(
  db: D1Database,
  placement: Placement,
  c: Found,
  clickId: string,
  viewer: string,
  country: string,
  now: number,
) {
  const counted = await bump(db, 'click', placement, c, viewer, now);
  if (counted)
    await db
      .prepare(
        `INSERT INTO promo_clicks (id, at, day, placement, creative_id, advertiser, viewer, country)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
      )
      .bind(clickId, now, istDay(now), placement, c.id, c.advertiser, viewer, country.slice(0, 4))
      .run();
}

export interface PromoRow {
  advertiser: string;
  placement: Placement;
  creativeId: string;
  views: number;
  viewers: number;
  clicks: number;
  clickers: number;
  completes: number;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const checkRange = (from: string, to: string) => {
  if (!DAY.test(from) || !DAY.test(to)) throw bad('from/to must be YYYY-MM-DD');
};

/**
 * 一段日期（含两端，印度时间）每条广告的合计。人数是每天去重后相加（跨天同一个人算多次）。
 * advertiser 给了就只看这个商家。
 */
export async function promoStats(db: D1Database, from: string, to: string, advertiser?: string) {
  checkRange(from, to);
  const where = advertiser === undefined ? '' : 'AND advertiser = ?3';
  const q = db.prepare(
    `SELECT advertiser, placement, creative_id AS creativeId, SUM(views) AS views, SUM(viewers) AS viewers,
            SUM(clicks) AS clicks, SUM(clickers) AS clickers, SUM(completes) AS completes
     FROM promo_stats_daily WHERE day BETWEEN ?1 AND ?2 ${where}
     GROUP BY advertiser, placement, creative_id ORDER BY advertiser, SUM(views) DESC`,
  );
  const { results } = await (
    advertiser === undefined ? q.bind(from, to) : q.bind(from, to, advertiser)
  ).all<PromoRow>();
  return results;
}

/** 商家的每天合计（报数页用） */
export async function promoDaily(db: D1Database, from: string, to: string, advertiser: string) {
  checkRange(from, to);
  const { results } = await db
    .prepare(
      `SELECT day, SUM(views) AS views, SUM(viewers) AS viewers, SUM(clicks) AS clicks,
              SUM(clickers) AS clickers, SUM(completes) AS completes
       FROM promo_stats_daily WHERE day BETWEEN ?1 AND ?2 AND advertiser = ?3
       GROUP BY day ORDER BY day DESC`,
    )
    .bind(from, to, advertiser)
    .all<{
      day: string;
      views: number;
      viewers: number;
      clicks: number;
      clickers: number;
      completes: number;
    }>();
  return results;
}

/** 全站每天新来的人（first_open）：总数和其中从 Meta（facebook/instagram 广告）来的。商家想知道站点流量。 */
export async function siteTraffic(db: D1Database, from: string, to: string) {
  checkRange(from, to);
  const { results } = await db
    .prepare(
      `SELECT day, SUM(count) AS visitors,
              SUM(CASE WHEN source IN ('facebook', 'fb', 'instagram', 'ig', 'meta') THEN count ELSE 0 END) AS fromMeta
       FROM track_daily WHERE event = 'first_open' AND day BETWEEN ?1 AND ?2
       GROUP BY day ORDER BY day DESC`,
    )
    .bind(from, to)
    .all<{ day: string; visitors: number; fromMeta: number }>();
  return results;
}

/** 后台里所有出现过的商家名（设置里填的 + 统计里有的） */
export async function advertisers(db: D1Database): Promise<string[]> {
  const [a, s, b, t, rows] = await Promise.all([
    getSetting(db, 'ads'),
    getSetting(db, 'signupBadge'),
    getSetting(db, 'banner'),
    getSetting(db, 'tasks'),
    db
      .prepare(`SELECT DISTINCT advertiser FROM promo_stats_daily WHERE advertiser != ''`)
      .all<{ advertiser: string }>(),
  ]);
  const names = new Set<string>(rows.results.map((r) => r.advertiser));
  for (const c of [s, ...a.creatives, ...b.creatives, ...(b.side ?? []), ...t.videos])
    if (c.advertiser) names.add(c.advertiser);
  return [...names].sort();
}

/** 商家报数链接的签名：有签名才能看这个商家的数（链接本身就是密码，不用登录）。 */
export const reportSig = (secret: string, advertiser: string) =>
  hmacHex(secret, `promo-report|${advertiser}`).then((h) => h.slice(0, 32));

export async function checkReportSig(secret: string, advertiser: string, sig: string) {
  return safeEqual(sig, await reportSig(secret, advertiser));
}

export async function cleanupPromoStats(db: D1Database, now: number) {
  await db.batch([
    db.prepare('DELETE FROM promo_seen WHERE day < ?').bind(istDay(now - SEEN_DAYS * 86_400_000)),
    db.prepare('DELETE FROM promo_clicks WHERE at < ?').bind(now - CLICK_DAYS * 86_400_000),
  ]);
}
