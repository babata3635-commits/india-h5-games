// 每次打开游戏页的记录：加载多久、多久能玩、多久点开始、停留多久。
//
// 大厅（apps/lobby/lib/visit.ts）同一次打开会报好几次（进来、能玩了、点开始、10/30/60 秒、切走），
// 每次都带目前为止的全部数字，这里按 id 合并：各步时间只记第一次，停留取最大。
import { bad } from './errors';
import { istDay } from './tracking';

const DAY = 86_400_000;
const KEEP_DAYS = 90;
/** 同一次打开最多更新多久 */
const OPEN_MS = DAY;
/** 单次停留最多认 6 小时，更久的多半是忘了关 */
const MAX_MS = 6 * 3_600_000;
/** 报表一次最多算这么多行（取最新的） */
const MAX_ROWS = 20_000;

export interface VisitInput {
  id: string;
  game: string;
  source: string;
  campaign: string;
  adId: string;
  landing: boolean;
  loadMs: number | null;
  readyMs: number | null;
  playMs: number | null;
  stayMs: number;
}

const ms = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v), MAX_MS) : null;
const text = (v: unknown, max: number) =>
  typeof v === 'string'
    ? v
        .replace(/\p{Cc}/gu, '')
        .trim()
        .slice(0, max)
    : '';

export function parseVisit(b: Record<string, unknown>): VisitInput {
  const id = String(b.id ?? '');
  const game = String(b.game ?? '');
  if (!/^[A-Za-z0-9-]{16,64}$/.test(id)) throw bad('id is invalid');
  if (!/^[a-z0-9-]{1,40}$/.test(game)) throw bad('game is invalid');
  const adId = String(b.adId ?? '');
  return {
    id,
    game,
    source: text(b.source, 60).toLowerCase() || 'direct',
    campaign: text(b.campaign, 120),
    adId: /^[\w-]{1,40}$/.test(adId) ? adId : '',
    landing: b.landing === true,
    loadMs: ms(b.loadMs),
    readyMs: ms(b.readyMs),
    playMs: ms(b.playMs),
    stayMs: ms(b.stayMs) ?? 0,
  };
}

export async function saveVisit(
  db: D1Database,
  v: VisitInput,
  userId: string | null,
  now: number,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO game_visits
         (id, day, at, user_id, game, source, campaign, ad_id, landing, load_ms, ready_ms, play_ms, stay_ms)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
       ON CONFLICT (id) DO UPDATE SET
         user_id = COALESCE(user_id, excluded.user_id),
         load_ms = COALESCE(load_ms, excluded.load_ms),
         ready_ms = COALESCE(ready_ms, excluded.ready_ms),
         play_ms = COALESCE(play_ms, excluded.play_ms),
         stay_ms = MAX(stay_ms, excluded.stay_ms)
       WHERE game = excluded.game AND at > ?14`,
    )
    .bind(
      v.id,
      istDay(now),
      now,
      userId,
      v.game,
      v.source,
      v.campaign,
      v.adId,
      v.landing ? 1 : 0,
      v.loadMs,
      v.readyMs,
      v.playMs,
      v.stayMs,
      now - OPEN_MS,
    )
    .run();
}

/** 一组毫秒数的中位数、平均数（秒，一位小数）和样本数 */
export interface Summary {
  n: number;
  median: number | null;
  avg: number | null;
}
export function summarize(values: (number | null)[]): Summary {
  const a = values.filter((v): v is number => v !== null).sort((x, y) => x - y);
  if (!a.length) return { n: 0, median: null, avg: null };
  const mid = a.length >> 1;
  const sec = (v: number) => Math.round(v / 100) / 10;
  return {
    n: a.length,
    median: sec(a.length % 2 ? a[mid]! : (a[mid - 1]! + a[mid]!) / 2),
    avg: sec(a.reduce((s, v) => s + v, 0) / a.length),
  };
}

type Row = {
  source: string;
  campaign: string;
  game: string;
  landing: number;
  load_ms: number | null;
  ready_ms: number | null;
  play_ms: number | null;
  stay_ms: number;
};

export interface VisitReportRow {
  source: string;
  campaign: string;
  game: string;
  visits: number;
  /** 打开网页 → 加载好 / 能玩（只算直接打开游戏页的） */
  load: Summary;
  ready: Summary;
  /** 走到能玩、点了开始的次数（含站内跳转进来的） */
  readyCount: number;
  playCount: number;
  stay: Summary;
}

/** 一段日期（含两端，印度时间）按来源 × 广告系列 × 游戏汇总。adOnly = 只看带 utm_id 的真实广告点击。 */
export async function visitReport(db: D1Database, from: string, to: string, adOnly: boolean) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to))
    throw bad('from/to must be YYYY-MM-DD');
  const { results } = await db
    .prepare(
      `SELECT source, campaign, game, landing, load_ms, ready_ms, play_ms, stay_ms FROM game_visits
       WHERE day BETWEEN ?1 AND ?2 ${adOnly ? "AND ad_id <> ''" : ''}
       ORDER BY at DESC LIMIT ?3`,
    )
    .bind(from, to, MAX_ROWS)
    .all<Row>();
  const groups = new Map<string, Row[]>();
  for (const r of results) {
    const k = [r.source, r.campaign, r.game].join('\u0000');
    const g = groups.get(k);
    if (g) g.push(r);
    else groups.set(k, [r]);
  }
  const items: VisitReportRow[] = [...groups.values()].map((g) => {
    const landed = g.filter((r) => r.landing);
    return {
      source: g[0]!.source,
      campaign: g[0]!.campaign,
      game: g[0]!.game,
      visits: g.length,
      load: summarize(landed.map((r) => r.load_ms)),
      ready: summarize(landed.map((r) => r.ready_ms)),
      readyCount: g.filter((r) => r.ready_ms !== null).length,
      playCount: g.filter((r) => r.play_ms !== null).length,
      stay: summarize(g.map((r) => r.stay_ms)),
    };
  });
  return {
    items: items.sort((a, b) => b.visits - a.visits),
    truncated: results.length === MAX_ROWS,
  };
}

export async function cleanupVisits(db: D1Database, now: number) {
  await db
    .prepare('DELETE FROM game_visits WHERE day < ?')
    .bind(istDay(now - KEEP_DAYS * DAY))
    .run();
}
