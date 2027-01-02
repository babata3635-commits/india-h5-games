"use client";
// 游戏记录榜（sun-api /v1/records、/v1/records/:game，规则见 docs/contracts/records.md）。
// 取代阳光消耗榜（改版第 5 批）。公开接口：不登录也能看；带 token 多返回自己的最好成绩和名次。
// 只做荣誉不发奖。
import { allGames, type GameDefinition } from "@/data/games";
import type { Lang } from "./i18n";
import { currentToken, SUN_API } from "./server-wallet";

/** level = 最高关，score = 最高分，time = 最快用时（毫秒，越小越好） */
export type RecordBy = "level" | "score" | "time";
export type RecordGame = { id: string; by: RecordBy };
export type RecordEntry = { rank: number; playerId: string | null; name: string | null; avatar: string | null; level: number | null; value: number; at: number; isMe: boolean };
export type RecordBoard = {
  game: string;
  by: RecordBy;
  players: number;
  updatedAt: number;
  top: RecordEntry[];
  me: { rank: number | null; value: number; registered: boolean } | null;
};

/** 一局结束后大厅广播（SunGameFrame）：记录榜据此刷新、提示破纪录 */
export const PLAY_END_EVENT = "k24:play-end";
export type PlayEndDetail = { gameId: string; best: { score: number; level: number; time?: number | null; newBest: boolean }; leveledUp: boolean };

/** 游戏页退出了全屏（GameStage）：游戏下面的记录榜这时才看得见 */
export const STAGE_WINDOWED_EVENT = "k24:stage-windowed";

/** 接口没回来之前先用这份（和 sun-api settings.ts 的 DEFAULT_RECORD_GAMES 一致） */
export const DEFAULT_RECORD_GAMES: RecordGame[] = [
  { id: "jet", by: "score" }, { id: "sadak", by: "time" }, { id: "carrom", by: "time" }, { id: "chakka", by: "score" },
  { id: "bhoot", by: "level" }, { id: "shaadi", by: "level" }, { id: "bazaar", by: "level" }, { id: "qila", by: "level" },
  { id: "bagh", by: "level" }, { id: "kancha", by: "level" }, { id: "jod", by: "level" }, { id: "blocks", by: "score" },
];

let gamesPromise: Promise<RecordGame[]> | null = null;
/** 有记录榜的游戏（后台可改；一次会话只取一次） */
export function fetchRecordGames(): Promise<RecordGame[]> {
  if (!SUN_API) return Promise.resolve(DEFAULT_RECORD_GAMES);
  gamesPromise ??= fetch(`${SUN_API}/v1/records`)
    .then((r) => (r.ok ? (r.json() as Promise<{ games: RecordGame[] }>) : Promise.reject(r.status)))
    .then((j) => j.games)
    .catch(() => { gamesPromise = null; return DEFAULT_RECORD_GAMES; });
  return gamesPromise;
}

export async function fetchRecordBoard(gameId: string): Promise<RecordBoard | null> {
  if (!SUN_API) return null;
  const headers: Record<string, string> = {};
  // 游客 token 也带上：游客能看到自己的成绩（没有名次，提示注册上榜）
  const tok = currentToken();
  if (tok) headers.authorization = `Bearer ${tok}`;
  try {
    const res = await fetch(`${SUN_API}/v1/records/${encodeURIComponent(gameId)}`, { headers });
    if (!res.ok) return null;
    return (await res.json()) as RecordBoard;
  } catch {
    return null;
  }
}

/** 上榜的注册玩家不到这么多时，游戏界面只显示自己的最好成绩，不出名次和榜（前 10 名都坐不满，榜是空的）。人够了自动出现 */
export const PEEK_MIN_PLAYERS = 10;
export type RecordPeekView = { best: number | null; rank: number | null; /** 可以点开前 10 名 */ board: boolean; /** 游客：提示注册后有名次 */ join: boolean };
/** 游戏界面那个小入口显示什么；null = 没有可显示的 */
export function recordPeek(b: RecordBoard | null): RecordPeekView | null {
  if (!b) return null;
  const best = b.me && b.me.value > 0 ? b.me.value : null;
  const board = b.players >= PEEK_MIN_PLAYERS;
  if (best === null && !board) return null;
  return { best, board, rank: board && best !== null ? b.me!.rank : null, join: board && best !== null && !b.me!.registered };
}

/** 记录榜游戏 id（= sdkGameId）→ 大厅里的游戏；下架的、大厅没有的返回 undefined */
export function recordGameDef(id: string): GameDefinition | undefined {
  return allGames.find((g) => g.sdkGameId === id);
}

/** 段位类游戏的"关"其实是段位（克朗棋 1–12 段） */
const TIER_GAMES = new Set(["carrom", "goti"]);

/** 榜上名字最多显示几个字，超出用 … 代替（用户定：固定字符数）。按字素切，印地语元音符号和 emoji 不会切坏 */
export const NAME_MAX = 10;
export function shortName(name: string, max = NAME_MAX): string {
  const chars = typeof Intl !== "undefined" && "Segmenter" in Intl
    ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(name), (s) => s.segment)
    : Array.from(name);
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : name;
}

/** 用时：4:07、1:02:30 */
export function formatTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`;
}

/** 赛车大家只差零点几秒，写到百分之一秒：0:57.42 */
const lapTime = (ms: number) => `${formatTime(ms)}.${String(Math.floor((ms % 1000) / 10)).padStart(2, "0")}`;

/** Hinglish 和英文写法一样。成绩怎么写：Stage 23 / Chapter 3 / Tier 5 / 85 runs / 12,400 / 4:07。不写 "Lv"，免得看成玩家等级（用户定） */
export function formatRecord(gameId: string, by: RecordBy, value: number, lang: Lang): string {
  const hi = lang === "hi";
  if (by === "time") return gameId === "sadak" ? lapTime(value) : formatTime(value);
  if (by === "score") {
    const n = value.toLocaleString("en-IN");
    return gameId === "chakka" ? (hi ? `${n} रन` : `${n} runs`) : n;
  }
  if (TIER_GAMES.has(gameId)) return hi ? `टियर ${value}` : `Tier ${value}`;
  if (gameId === "shaadi") return hi ? `अध्याय ${value}` : `Chapter ${value}`;
  return hi ? `स्टेज ${value}` : `Stage ${value}`;
}
