import { BOT_ID_PREFIX, recordBots, type RecordBot } from './hype';
import { fixPlayerIds } from './player-id';
import { getSetting, levelCapOf, type HypeSettings, type RecordGame } from './settings';
import { ApiError } from './errors';
import { vipLevels } from './vip';

/**
 * 游戏记录榜（改版第 5 批，取代阳光消耗榜；docs/contracts/records.md）。
 * - 数据来自 game_bests（经营核心 v2 的 /v1/play/end 写入，分数已按 game_limits 核对，好友对战不记）。
 * - 每款游戏一个榜，按后台配置的 by 排：level = 最高关，score = 最高分，time = 最快获胜用时（毫秒，越小越好）；同成绩时先达到的排前面。
 * - 只排注册账号；游客、已注销、被禁用/拉黑（未到期）的账号不上榜（和消耗榜一样）。
 * - 只做荣誉，不发奖（分数是游戏前端报的，有作弊风险，用户 12-22 同意先不发奖）。
 * - 人气展示（后台开关）打开时混入虚拟玩家，只影响显示：真实玩家的名次会算上成绩更高的虚拟玩家。
 * - 不返回 userId，只给 8 位玩家 ID（点开资料卡）、昵称、头像、军衔。
 */

export type RecordEntry = {
  rank: number;
  playerId: string | null;
  name: string | null;
  avatar: string | null;
  level: number | null;
  value: number;
  at: number;
  isMe: boolean;
};
export type RecordBoard = {
  game: string;
  by: RecordGame['by'];
  /** 上榜人数（有成绩的注册玩家） */
  players: number;
  updatedAt: number;
  top: RecordEntry[];
  /**
   * 带 token 时才有：自己的最好成绩。游客也有成绩（注册后直接上榜），但 rank 为 null、registered 为 false。
   * 没玩过：value = 0、rank = null。
   */
  me: { rank: number | null; value: number; registered: boolean } | null;
};

/** v = 成绩列，at = 创下的时间，dir / better = 怎么算更好（用时越小越好） */
const COLS = {
  level: { v: 'b.best_level', at: 'COALESCE(b.level_at, b.updated_at)', dir: 'DESC', better: '>' },
  score: { v: 'b.best_score', at: 'COALESCE(b.score_at, b.updated_at)', dir: 'DESC', better: '>' },
  time: { v: 'b.best_time', at: 'COALESCE(b.time_at, b.updated_at)', dir: 'ASC', better: '<' },
} as const;
/** 成绩列；按关卡排且封顶的榜用 MIN(最高关, 封顶值)（见 settings.ts 的 LEVEL_CAPS） */
const col = (game: RecordGame) => {
  const c = COLS[game.by];
  const cap = levelCapOf(game);
  return cap ? { ...c, v: `MIN(${c.v}, ${Math.floor(cap)})` } : c;
};
/** 排序用：负数 = a 更好 */
const compare = (by: RecordGame['by'], a: number, b: number) => (by === 'time' ? a - b : b - a);

/** 可上榜的账号（?2 = 现在，判断封禁是否到期） */
const ELIGIBLE = `p.registered_at IS NOT NULL AND p.deleted_at IS NULL
  AND (u.status = 'active' OR (u.ban_until IS NOT NULL AND u.ban_until <= ?2))`;

export async function recordGames(db: D1Database) {
  const s = await getSetting(db, 'records');
  return { games: s.games, topN: s.topN };
}

type TopRow = {
  user_id: string;
  v: number;
  at: number;
  nickname: string | null;
  avatar: string | null;
  code: string | null;
};
type Cached = {
  at: number;
  by: RecordGame['by'];
  rows: TopRow[];
  players: number;
  levels: Record<string, number | null>;
  hype: HypeSettings;
  cap: number | undefined;
};
const cache = new WeakMap<D1Database, Map<string, Cached>>();

/** 后台改了配置后清缓存 */
export function clearRecordCache(db: D1Database) {
  cache.delete(db);
}

async function loadTop(db: D1Database, game: RecordGame, topN: number, now: number, ttlMs: number) {
  let byGame = cache.get(db);
  if (!byGame) cache.set(db, (byGame = new Map()));
  const hit = byGame.get(game.id);
  if (
    hit &&
    hit.by === game.by &&
    hit.cap === levelCapOf(game) &&
    hit.rows.length <= topN &&
    now - hit.at < ttlMs
  )
    return hit;
  const c = col(game);
  const from = `FROM game_bests b
      JOIN profiles p ON p.user_id = b.user_id
      JOIN users u ON u.id = b.user_id
      LEFT JOIN friend_codes fc ON fc.user_id = b.user_id
     WHERE b.game_id = ?1 AND ${c.v} > 0 AND ${ELIGIBLE}`;
  const [top, count] = await Promise.all([
    db
      .prepare(
        `SELECT b.user_id, ${c.v} AS v, ${c.at} AS at, p.nickname, p.avatar, fc.code ${from}
         ORDER BY v ${c.dir}, at ASC, b.user_id
         LIMIT ${topN}`,
      )
      .bind(game.id, now)
      .all<TopRow>(),
    db.prepare(`SELECT COUNT(*) AS n ${from}`).bind(game.id, now).first<{ n: number }>(),
  ]);
  const rows = top.results;
  // 点名字能打开资料卡：每人都要有玩家 ID
  await fixPlayerIds(db, rows, (r) => r.user_id, now);
  const [levels, hype] = await Promise.all([
    vipLevels(
      db,
      rows.map((r) => r.user_id),
    ),
    getSetting(db, 'hype'),
  ]);
  const out: Cached = {
    at: now,
    by: game.by,
    rows,
    players: Number(count?.n ?? 0),
    levels,
    hype,
    cap: levelCapOf(game),
  };
  byGame.set(game.id, out);
  return out;
}

export async function getRecordBoard(
  db: D1Database,
  opts: { gameId: string; now: number; ttlSec: number; userId?: string | null },
): Promise<RecordBoard> {
  const { gameId, now, userId } = opts;
  const s = await getSetting(db, 'records');
  const game = s.games.find((g) => g.id === gameId);
  if (!game) throw new ApiError('NOT_FOUND', 'this game has no record board');
  let t = await loadTop(db, game, s.topN, now, opts.ttlSec * 1000);

  // 自己的成绩和名次每次现算（前 N 名有缓存，刚破纪录时缓存里还是旧成绩）
  let me: RecordBoard['me'] = null;
  if (userId) {
    const c = col(game);
    const r = await db
      .prepare(
        `SELECT (SELECT ${c.v} FROM game_bests b WHERE b.user_id = ?3 AND b.game_id = ?1) AS v,
                (SELECT ${c.at} FROM game_bests b WHERE b.user_id = ?3 AND b.game_id = ?1) AS at,
                EXISTS (SELECT 1 FROM profiles p JOIN users u ON u.id = p.user_id
                         WHERE p.user_id = ?3 AND ${ELIGIBLE}) AS registered`,
      )
      .bind(game.id, now, userId)
      .first<{ v: number | null; at: number | null; registered: number }>();
    const value = Number(r?.v ?? 0);
    const registered = !!r?.registered;
    let rank: number | null = null;
    if (registered && value > 0) {
      const above = await db
        .prepare(
          `SELECT COUNT(*) AS n FROM game_bests b
             JOIN profiles p ON p.user_id = b.user_id
             JOIN users u ON u.id = b.user_id
            WHERE b.game_id = ?1 AND ${ELIGIBLE} AND b.user_id <> ?3
              AND ${c.v} > 0 AND (${c.v} ${c.better} ?4 OR (${c.v} = ?4 AND (${c.at} < ?5 OR (${c.at} = ?5 AND b.user_id < ?3))))`,
        )
        .bind(game.id, now, userId, value, Number(r?.at ?? now))
        .first<{ n: number }>();
      rank = Number(above?.n ?? 0) + 1;
    }
    me = { rank, value, registered };
    // 自己该在前 N 名里、缓存却还没更新：马上重读一次
    const cached = t.rows.find((x) => x.user_id === userId);
    if (rank !== null && rank <= s.topN && Number(cached?.v ?? 0) !== value)
      t = await loadTop(db, game, s.topN, now, -1);
  }

  const bots = t.hype.records ? recordBots(t.hype, game, now) : [];
  const real = t.rows.map((r) => ({
    playerId: r.code,
    name: r.nickname,
    avatar: r.avatar,
    level: t.levels[r.user_id] ?? null,
    value: Number(r.v),
    at: Number(r.at),
    isMe: !!userId && r.user_id === userId,
  }));
  const fake = bots.map(({ playerId, name, avatar, level, value }) => ({
    playerId,
    name,
    avatar,
    level,
    value,
    at: now,
    isMe: false,
  }));
  // sort 是稳定的：真实玩家在前，同成绩时排在虚拟玩家前面
  const top = [...real, ...fake]
    .sort((a, b) => compare(game.by, a.value, b.value))
    .slice(0, s.topN)
    .map((e, i) => ({ rank: i + 1, ...e }));
  if (me?.rank) {
    const mine = me.value;
    me.rank += bots.filter((b) => compare(game.by, b.value, mine) < 0).length;
  }
  return { game: game.id, by: game.by, players: t.players + bots.length, updatedAt: t.at, top, me };
}

/** 资料卡用：按 ID 找记录榜里的虚拟玩家（记录榜人气关着时找不到）。 */
export async function findRecordBot(
  db: D1Database,
  playerId: string,
  now: number,
): Promise<RecordBot | null> {
  if (!playerId.startsWith(BOT_ID_PREFIX)) return null;
  const hype = await getSetting(db, 'hype');
  if (!hype.records) return null;
  const { games } = await getSetting(db, 'records');
  for (const g of games) {
    const bot = recordBots(hype, g, now).find((b) => b.playerId === playerId);
    if (bot) return bot;
  }
  return null;
}
