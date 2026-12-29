// 广告归因与埋点。
//
// - 归因：大厅把落地参数（utm_*、fbclid/gclid/ttclid…、来源网站、像素 cookie）随埋点一起发来，
//   第一次发来时记进 attribution（first touch，只给 7 天内新建的账号记）。
// - 埋点：按天（印度时间）× 事件 × 来源 × 广告系列计数，存 track_daily，后台「投放数据」按这个出报表。
//   注册、兑换 Key 这种关键事件由服务端自己记（前端可以伪造，服务端不会）。
// - 服务端回传：注册 / 兑换 / 玩满 3 局时，按后台「投放设置」和 Worker 密钥，回传给
//   Meta Conversions API、TikTok Events API、GA4 Measurement Protocol。和浏览器像素用同一个 event_id 去重。
//
// 文档：docs/integration/ad-tracking.md
import type { Env } from './env';
import { bad } from './errors';
import { getSetting, type TrackingSettings } from './settings';

/** 大厅可以上报的事件。sign_up / redeem 只能服务端记。 */
export const CLIENT_EVENTS = [
  'first_open',
  'game_start',
  // 真的动手玩了（打飞机、弹珠会报，口径见 docs/integration/ad-tracking.md），像素事件叫 PlayedGame
  'real_play',
  'game_over',
  // 新玩家漏斗（每台设备一次，见 apps/lobby/lib/play-steps.ts）
  'howto_done',
  'step_play',
  'step_move1',
  'step_move5',
  'engaged',
  'share',
  'login',
  // 过关面板的注册好礼按钮：出现、点了
  'badge_show',
  'badge_tap',
] as const;
export const SERVER_EVENTS = ['sign_up', 'redeem'] as const;
export type TrackEvent = (typeof CLIENT_EVENTS)[number] | (typeof SERVER_EVENTS)[number];

/** 会回传给广告平台的事件（其余只进自己的报表） */
const CONVERSIONS = new Set<TrackEvent>(['sign_up', 'redeem', 'engaged']);

export interface Attribution {
  source: string;
  medium: string;
  campaign: string;
  content: string;
  term: string;
  clickType: string;
  clickId: string;
  fbp: string;
  fbc: string;
  gaCid: string;
  ttp: string;
  referrer: string;
  landing: string;
  firstSeen: number;
}

const ATTR_FIELDS: Record<keyof Omit<Attribution, 'firstSeen'>, number> = {
  source: 60,
  medium: 60,
  campaign: 120,
  content: 120,
  term: 120,
  clickType: 10,
  clickId: 500,
  fbp: 120,
  fbc: 600,
  gaCid: 60,
  ttp: 120,
  referrer: 300,
  landing: 300,
};
const CLICK_TYPES = new Set(['', 'fbclid', 'gclid', 'gbraid', 'wbraid', 'ttclid']);

const clean = (v: unknown, max: number) =>
  typeof v === 'string'
    ? [...v]
        .filter((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127)
        .join('')
        .trim()
        .slice(0, max)
    : '';

/** 校验大厅发来的归因。格式不对的字段丢掉，不报错（埋点不应该让页面出错）。 */
export function parseAttribution(v: unknown, now: number): Attribution | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const a = { firstSeen: now } as Attribution;
  for (const [k, max] of Object.entries(ATTR_FIELDS))
    (a as unknown as Record<string, string>)[k] = clean(o[k], max);
  a.source = a.source.toLowerCase() || 'direct';
  a.medium = a.medium.toLowerCase();
  if (!CLICK_TYPES.has(a.clickType)) a.clickType = a.clickId = '';
  if (!a.clickType) a.clickId = '';
  if (a.gaCid && !/^\d{1,20}\.\d{1,20}$/.test(a.gaCid)) a.gaCid = '';
  if (a.fbp && !/^fb\.\d\.\d{10,16}\.\d{1,25}$/.test(a.fbp)) a.fbp = '';
  if (a.fbc && !/^fb\.\d\.\d{10,16}\.[\w-]+$/.test(a.fbc)) a.fbc = '';
  const fs = o.firstSeen;
  // 浏览器存的首次时间：最多认 90 天前，不能比现在晚
  if (typeof fs === 'number' && Number.isFinite(fs) && fs <= now && fs > now - 90 * 86_400_000)
    a.firstSeen = Math.floor(fs);
  return a;
}

/** 印度时间的日期 YYYY-MM-DD（报表按印度的一天算） */
export const istDay = (ms: number) => new Date(ms + 5.5 * 3_600_000).toISOString().slice(0, 10);

const NEW_ACCOUNT_MS = 7 * 86_400_000;
/** 建档后多久内还能补像素 ID */
const LATE_IDS_MS = 30 * 60_000;

/** 记首次来源：已经有的不覆盖；7 天前建的老账号不记。返回这个账号的（来源, 广告系列）。 */
export async function saveAttribution(
  db: D1Database,
  userId: string,
  a: Attribution | null,
  userAgent: string,
  now: number,
): Promise<{ source: string; campaign: string }> {
  if (!a) return sourceOf(db, userId);
  // 三条一次发给 D1：建档（已有就跳过）、补像素 ID、读来源
  const res = await db.batch<{ source: string; campaign: string }>([
    db
      .prepare(
        `INSERT OR IGNORE INTO attribution
           (user_id, source, medium, campaign, content, term, click_type, click_id, fbp, fbc, ga_cid, ttp,
            referrer, landing, user_agent, first_seen, created_at)
         SELECT id, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17
         FROM users WHERE id = ?1 AND created_at > ?18`,
      )
      .bind(
        userId,
        a.source,
        a.medium,
        a.campaign,
        a.content,
        a.term,
        a.clickType,
        a.clickId,
        a.fbp,
        a.fbc,
        a.gaCid,
        a.ttp,
        a.referrer,
        a.landing,
        clean(userAgent, 400),
        a.firstSeen,
        now,
        now - NEW_ACCOUNT_MS,
      ),
    // 像素脚本常常比第一次上报晚到：建档后 30 分钟内，同一次点击进来的可以把空着的浏览器 ID 补上。
    // 来源、广告系列、已有的 ID 都不改。
    db
      .prepare(
        `UPDATE attribution SET
           fbp = CASE WHEN fbp = '' THEN ?2 ELSE fbp END,
           fbc = CASE WHEN fbc = '' THEN ?3 ELSE fbc END,
           ga_cid = CASE WHEN ga_cid = '' THEN ?4 ELSE ga_cid END,
           ttp = CASE WHEN ttp = '' THEN ?5 ELSE ttp END
         WHERE user_id = ?1 AND source = ?6 AND click_id = ?7 AND user_agent = ?8 AND created_at > ?9
           AND ((fbp = '' AND ?2 <> '') OR (fbc = '' AND ?3 <> '') OR (ga_cid = '' AND ?4 <> '') OR (ttp = '' AND ?5 <> ''))`,
      )
      .bind(
        userId,
        a.fbp,
        a.fbc,
        a.gaCid,
        a.ttp,
        a.source,
        a.clickId,
        clean(userAgent, 400),
        now - LATE_IDS_MS,
      ),
    db.prepare(SOURCE_SQL).bind(userId),
  ]);
  return res[2]?.results[0] ?? NO_SOURCE;
}

const SOURCE_SQL = 'SELECT source, campaign FROM attribution WHERE user_id = ?';
const NO_SOURCE = { source: 'unknown', campaign: '' };

async function sourceOf(db: D1Database, userId: string) {
  const row = await db
    .prepare(SOURCE_SQL)
    .bind(userId)
    .first<{ source: string; campaign: string }>();
  return row ?? NO_SOURCE;
}

export interface CountedEvent {
  event: TrackEvent;
  value: number;
}

/** 计数（一次 batch，多条 upsert） */
export async function countEvents(
  db: D1Database,
  src: { source: string; campaign: string },
  events: CountedEvent[],
  now: number,
) {
  if (!events.length) return;
  const day = istDay(now);
  const stmt = db.prepare(
    `INSERT INTO track_daily (day, event, source, campaign, count, value) VALUES (?1, ?2, ?3, ?4, 1, ?5)
     ON CONFLICT (day, event, source, campaign) DO UPDATE SET count = count + 1, value = value + excluded.value`,
  );
  await db.batch(events.map((e) => stmt.bind(day, e.event, src.source, src.campaign, e.value)));
}

export interface ClientEvent {
  event: (typeof CLIENT_EVENTS)[number];
  value: number;
  /** 和浏览器像素一致的 event_id，服务端回传用来去重 */
  id: string;
  game: string;
  url: string;
}

export function parseEvents(v: unknown): ClientEvent[] {
  if (!Array.isArray(v)) throw bad('events must be a list');
  if (v.length > 20) throw bad('at most 20 events per request');
  const out: ClientEvent[] = [];
  for (const x of v) {
    const o = (x ?? {}) as Record<string, unknown>;
    if (!(CLIENT_EVENTS as readonly string[]).includes(o.name as string)) continue; // 不认识的事件跳过
    const value =
      typeof o.value === 'number' && Number.isInteger(o.value) && o.value >= 0 && o.value < 1e9
        ? o.value
        : 0;
    out.push({
      event: o.name as ClientEvent['event'],
      value,
      id: /^[A-Za-z0-9_.:-]{1,80}$/.test(String(o.id ?? '')) ? String(o.id) : '',
      game: /^[a-z0-9-]{1,40}$/.test(String(o.game ?? '')) ? String(o.game) : '',
      url: clean(o.url, 300),
    });
  }
  return out;
}

// ---------------- 服务端回传 ----------------

export interface ConversionInput {
  userId: string;
  event: TrackEvent;
  /** 和浏览器像素一致，用来去重 */
  eventId: string;
  value: number;
  ip: string;
  userAgent: string;
  url: string;
  now: number;
}

type AttrRow = {
  fbp: string;
  fbc: string;
  ga_cid: string;
  ttp: string;
  click_type: string;
  click_id: string;
  landing: string;
};

async function sha256(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 我们的事件 → 各平台事件名 */
export const PLATFORM_NAMES: Record<
  'sign_up' | 'redeem' | 'engaged',
  { meta: string; tiktok: string; ga4: string }
> = {
  sign_up: { meta: 'CompleteRegistration', tiktok: 'CompleteRegistration', ga4: 'sign_up' },
  redeem: { meta: 'RedeemKey', tiktok: 'SubmitForm', ga4: 'earn_virtual_currency' },
  engaged: { meta: 'PlayedThreeGames', tiktok: 'ViewContent', ga4: 'engaged_player' },
};

export const META_API = 'https://graph.facebook.com/v26.0';
export const TIKTOK_API = 'https://business-api.tiktok.com/open_api/v1.3/event/track/';
export const GA4_API = 'https://www.google-analytics.com/mp/collect';

export interface Request3 {
  platform: 'meta' | 'tiktok' | 'ga4';
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

/** 拼各平台的回传请求（纯函数，测试用）。没配好的平台不出现在结果里。 */
export async function buildConversionRequests(
  env: Pick<Env, 'META_CAPI_TOKEN' | 'TIKTOK_EVENTS_TOKEN' | 'GA4_API_SECRET'>,
  cfg: TrackingSettings,
  input: ConversionInput,
  attr: AttrRow | null,
): Promise<Request3[]> {
  if (!cfg.enabled || !cfg.serverSide || !CONVERSIONS.has(input.event)) return [];
  const names = PLATFORM_NAMES[input.event as keyof typeof PLATFORM_NAMES];
  const externalId = await sha256(input.userId);
  const t = Math.floor(input.now / 1000);
  const url = input.url || attr?.landing || '';
  const out: Request3[] = [];

  if (cfg.metaPixelId && env.META_CAPI_TOKEN) {
    const userData: Record<string, unknown> = {
      external_id: [externalId],
      client_ip_address: input.ip,
      client_user_agent: input.userAgent,
    };
    if (attr?.fbp) userData.fbp = attr.fbp;
    if (attr?.fbc) userData.fbc = attr.fbc;
    const ev: Record<string, unknown> = {
      event_name: names.meta,
      event_time: t,
      event_id: input.eventId,
      action_source: 'website',
      user_data: userData,
    };
    if (url) ev.event_source_url = url;
    if (input.event === 'redeem') ev.custom_data = { sun: input.value };
    const body: Record<string, unknown> = { data: [ev] };
    if (cfg.metaTestCode) body.test_event_code = cfg.metaTestCode;
    out.push({
      platform: 'meta',
      url: `${META_API}/${cfg.metaPixelId}/events?access_token=${encodeURIComponent(env.META_CAPI_TOKEN)}`,
      headers: { 'content-type': 'application/json' },
      body,
    });
  }

  if (cfg.tiktokPixelId && env.TIKTOK_EVENTS_TOKEN) {
    const user: Record<string, unknown> = {
      external_id: externalId,
      ip: input.ip,
      user_agent: input.userAgent,
    };
    if (attr?.click_type === 'ttclid' && attr.click_id) user.ttclid = attr.click_id;
    if (attr?.ttp) user.ttp = attr.ttp;
    const ev: Record<string, unknown> = {
      event: names.tiktok,
      event_time: t,
      event_id: input.eventId,
      user,
    };
    if (url) ev.page = { url };
    const body: Record<string, unknown> = {
      event_source: 'web',
      event_source_id: cfg.tiktokPixelId,
      data: [ev],
    };
    if (cfg.tiktokTestCode) body.test_event_code = cfg.tiktokTestCode;
    out.push({
      platform: 'tiktok',
      url: TIKTOK_API,
      headers: { 'content-type': 'application/json', 'Access-Token': env.TIKTOK_EVENTS_TOKEN },
      body,
    });
  }

  // GA4 回传必须有浏览器的 client_id（_ga cookie），否则 GA 认不出是谁，不发
  if (cfg.ga4Id && env.GA4_API_SECRET && attr?.ga_cid) {
    const params: Record<string, unknown> = { engagement_time_msec: 1 };
    if (input.event === 'redeem') {
      params.virtual_currency_name = 'Sun';
      params.value = input.value;
    }
    out.push({
      platform: 'ga4',
      url: `${GA4_API}?measurement_id=${encodeURIComponent(cfg.ga4Id)}&api_secret=${encodeURIComponent(env.GA4_API_SECRET)}`,
      headers: { 'content-type': 'application/json' },
      body: {
        client_id: attr.ga_cid,
        user_id: externalId,
        timestamp_micros: input.now * 1000,
        events: [{ name: names.ga4, params }],
      },
    });
  }
  return out;
}

/** 发回传并记日志。失败不重试、不报错（不能影响注册/兑换本身）。 */
export async function sendConversions(
  env: Env,
  input: ConversionInput,
  fetcher: typeof fetch = fetch,
) {
  const cfg = await getSetting(env.DB, 'tracking');
  if (!cfg.enabled || !cfg.serverSide || !CONVERSIONS.has(input.event)) return;
  const attr = await env.DB.prepare(
    'SELECT fbp, fbc, ga_cid, ttp, click_type, click_id, landing FROM attribution WHERE user_id = ?',
  )
    .bind(input.userId)
    .first<AttrRow>();
  const reqs = await buildConversionRequests(env, cfg, input, attr);
  if (!reqs.length) return;
  const log = env.DB.prepare(
    `INSERT INTO conversion_log (at, user_id, event, platform, ok, status, detail) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const results = await Promise.all(
    reqs.map(async (r) => {
      try {
        const res = await fetcher(r.url, {
          method: 'POST',
          headers: r.headers,
          body: JSON.stringify(r.body),
          signal: AbortSignal.timeout(8000),
        });
        const text = (await res.text()).slice(0, 300);
        // TikTok 出错也回 200，看 body 里的 code
        let ok = res.ok;
        if (ok && r.platform === 'tiktok') {
          try {
            ok = (JSON.parse(text) as { code?: number }).code === 0;
          } catch {
            ok = false;
          }
        }
        return log.bind(
          input.now,
          input.userId,
          input.event,
          r.platform,
          ok ? 1 : 0,
          res.status,
          ok ? '' : text,
        );
      } catch (e) {
        return log.bind(
          input.now,
          input.userId,
          input.event,
          r.platform,
          0,
          0,
          String(e).slice(0, 300),
        );
      }
    }),
  );
  await env.DB.batch(results);
}

/** 服务端事件：计数 + 回传 */
export async function serverEvent(env: Env, input: ConversionInput) {
  const db = env.DB;
  if (input.event === 'sign_up')
    await db
      .prepare('UPDATE attribution SET signed_up_at = ? WHERE user_id = ? AND signed_up_at IS NULL')
      .bind(input.now, input.userId)
      .run();
  await countEvents(
    db,
    await sourceOf(db, input.userId),
    [{ event: input.event, value: input.value }],
    input.now,
  );
  await sendConversions(env, input);
}

// ---------------- 报表 ----------------

export interface ReportRow {
  source: string;
  campaign: string;
  events: Record<string, { count: number; value: number }>;
}

/** 按来源/广告系列汇总一段日期（含两端，印度时间）的埋点。另附这些天新来用户的 Sun 消耗和兑换。 */
export async function trackingReport(
  db: D1Database,
  from: string,
  to: string,
  by: 'campaign' | 'source',
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to))
    throw bad('from/to must be YYYY-MM-DD');
  const campaignCol = by === 'campaign' ? 'campaign' : "''";
  const { results } = await db
    .prepare(
      `SELECT source, ${campaignCol} AS campaign, event, SUM(count) AS count, SUM(value) AS value
       FROM track_daily WHERE day BETWEEN ?1 AND ?2
       GROUP BY source, ${campaignCol}, event`,
    )
    .bind(from, to)
    .all<{ source: string; campaign: string; event: string; count: number; value: number }>();
  const rows = new Map<string, ReportRow>();
  for (const r of results) {
    const k = `${r.source}\u0000${r.campaign}`;
    let row = rows.get(k);
    if (!row) rows.set(k, (row = { source: r.source, campaign: r.campaign, events: {} }));
    row.events[r.event] = { count: r.count, value: r.value };
  }
  // 这段时间来的用户（按归因建档时间），到现在为止一共花了多少 Sun
  const start = Date.parse(`${from}T00:00:00+05:30`);
  const end = Date.parse(`${to}T00:00:00+05:30`) + 86_400_000;
  const spend = await db
    .prepare(
      `SELECT a.source, ${by === 'campaign' ? 'a.campaign' : "''"} AS campaign,
              COUNT(DISTINCT a.user_id) AS users, COALESCE(-SUM(CASE WHEN l.type = 'spend' THEN l.amount END), 0) AS spent
       FROM attribution a LEFT JOIN ledger l ON l.user_id = a.user_id
       WHERE a.created_at >= ?1 AND a.created_at < ?2
       GROUP BY 1, 2`,
    )
    .bind(start, end)
    .all<{ source: string; campaign: string; users: number; spent: number }>();
  for (const r of spend.results) {
    const k = `${r.source}\u0000${r.campaign}`;
    let row = rows.get(k);
    if (!row) rows.set(k, (row = { source: r.source, campaign: r.campaign, events: {} }));
    row.events.cohort_users = { count: r.users, value: 0 };
    row.events.cohort_spend = { count: 0, value: Math.abs(r.spent) };
  }
  return [...rows.values()].sort(
    (a, b) => (b.events.first_open?.count ?? 0) - (a.events.first_open?.count ?? 0),
  );
}

export async function conversionLog(db: D1Database, limit: number) {
  const { results } = await db
    .prepare(
      'SELECT at, user_id AS userId, event, platform, ok, status, detail FROM conversion_log ORDER BY id DESC LIMIT ?',
    )
    .bind(limit)
    .all();
  const stats = await db
    .prepare(
      `SELECT platform, SUM(ok) AS ok, COUNT(*) - SUM(ok) AS failed FROM conversion_log WHERE at > ? GROUP BY platform`,
    )
    .bind(Date.now() - 86_400_000)
    .all();
  return { items: results, last24h: stats.results };
}

export async function cleanupTracking(db: D1Database, now: number) {
  await db
    .prepare('DELETE FROM conversion_log WHERE at < ?')
    .bind(now - 14 * 86_400_000)
    .run();
}
