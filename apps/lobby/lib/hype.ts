// 人气展示（后台「运营设置 → 人气展示」，sun-api GET /v1/promo 的 hype）：
// 在线人数、自研游戏「N 人在玩」、首页动态滚动条。数字由时间算出来：
// 同一分钟里所有人看到的一样，按印度时间凌晨少、晚上 9 点左右多，每分钟小幅变动。
// 动态里只有「通过第几关 / 升到什么军衔 / 开始玩」，不出现竞猜输赢和 Sun 金额。
import type { GameDefinition } from "@/data/games";

export type HypeConfig =
  | { enabled: false }
  | { enabled: true; onlineMin: number; onlineMax: number; perGame: boolean; ticker: boolean };

const IST_MIN = 330;

function hash(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
function strHash(s: string): number {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return h;
}

// 印度时间每小时的热度（0 点到 23 点），中间按分钟线性插值
const HOURLY = [0.45, 0.3, 0.18, 0.08, 0, 0.04, 0.12, 0.25, 0.38, 0.45, 0.5, 0.55, 0.62, 0.6, 0.55, 0.55, 0.6, 0.68, 0.78, 0.88, 0.96, 1, 0.9, 0.68];

/** 一天里的热度 0–1：印度时间凌晨 4 点最低，晚上 9 点最高。 */
export function dayCurve(now: number): number {
  const m = (((Math.floor(now / 60_000) + IST_MIN) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const f = (m - h * 60) / 60;
  return HOURLY[h]! * (1 - f) + HOURLY[(h + 1) % 24]! * f;
}

/** 全站在线人数（每分钟一个值，±3% 抖动） */
export function onlineCount(cfg: { onlineMin: number; onlineMax: number }, now: number): number {
  const minute = Math.floor(now / 60_000);
  const base = cfg.onlineMin + (cfg.onlineMax - cfg.onlineMin) * dayCurve(now);
  const jitter = 1 + (hash(minute) - 0.5) * 0.06;
  return Math.max(0, Math.round(base * jitter));
}

/** 某款游戏「在玩」人数：在线人数按游戏固定权重分，主推游戏多一些 */
export function gamePlaying(cfg: { onlineMin: number; onlineMax: number }, slug: string, now: number, featured = false): number {
  const total = onlineCount(cfg, now);
  const w = 0.03 + hash(strHash(slug)) * 0.06 + (featured ? 0.05 : 0);
  const minute = Math.floor(now / 60_000);
  const jitter = 1 + (hash(minute * 131 + strHash(slug)) - 0.5) * 0.14;
  return Math.max(1, Math.round(total * w * jitter));
}

const NAMES = [
  "Aarav", "Vivaan", "Aditya", "Arjun", "Rohan", "Kabir", "Ishaan", "Sai", "Krish", "Ananya",
  "Diya", "Saanvi", "Priya", "Kavya", "Meera", "Riya", "Neha", "Pooja", "Rahul", "Vikram",
  "Sandeep", "Manish", "Deepak", "Amit", "Ravi", "Karan", "Nikhil", "Harpreet", "Sneha", "Arnav",
  "Yash", "Dev", "Tanvi", "Ayaan", "Zoya", "Imran", "Farhan", "Lakshmi", "Gaurav", "Siddharth",
];

/** 有编号关卡的游戏和动态里最多显示到第几关（不超过实际关数；999 关的只到 180）。
 *  没列的（方块比分数，克朗棋、Ludo 是段位，婚礼是章节）只显示"开始玩"。上新游戏时在这里加一条。 */
const MAX_SHOWN_LEVEL: Record<string, number> = {
  jet: 180, sadak: 180, bazaar: 180, qila: 180, bagh: 180, kancha: 180, jod: 180,
  match3: 92, chakka: 60, bhoot: 30, diya: 30, rang: 30,
};

export type HypeEvent =
  | { kind: "level"; name: string; game: GameDefinition; level: number }
  | { kind: "rank"; name: string; level: number }
  | { kind: "joined"; name: string; game: GameDefinition };

/** 第 i 条动态（i = 时间片序号），games 只传非竞猜的自研游戏 */
export function hypeEvent(i: number, games: GameDefinition[]): HypeEvent | null {
  if (games.length === 0) return null;
  const r = (k: number) => hash(i * 7919 + k);
  const name = NAMES[Math.floor(r(1) * NAMES.length)]! + (r(2) < 0.3 ? String(Math.floor(r(3) * 90) + 10) : "");
  const game = games[Math.floor(r(4) * games.length)]!;
  const k = r(5);
  if (k < 0.15) return { kind: "rank", name: name.replace(/\d+$/, ""), level: 2 + Math.floor(r(6) * 5) };
  const max = MAX_SHOWN_LEVEL[game.slug];
  if (k < 0.45 || !max) return { kind: "joined", name, game };
  return { kind: "level", name, game, level: 3 + Math.floor(Math.pow(r(7), 1.6) * (max - 2)) };
}
