"use client";
// 游客注册提示：没登录（游客）玩到一定程度后弹出，说明不注册会少什么。可以一键注册，也可以继续以游客身份玩。
// - 有关卡的游戏：通关第 2 关后（游戏报"已通关 2 关"或"开始第 3 关"）提示，每次进游戏最多提示一次。
//   到了这一步之后，不管提示有没有弹，游客要用道具（花 Sun）就要先注册（items）。
// - 所有自研游戏：游客要花 Sun 但余额不够时提示；不注册就当作取消这次花费，游戏接着玩。
// - 外部游戏（不经阳光 SDK）：每款游戏累计玩 5 分钟后提示，每次进游戏最多提示一次。
// 按关卡、按时长这两种是自己弹出来的，后台「运营设置 → 自动弹窗」开了才弹（默认关，用户 2026-12-29 定）。
// 注册后（游客升级成注册账号，余额和存档都保留）游戏接着玩。
// 只在浏览器本地计数，是拉新提示，不是安全限制。构建时设 NEXT_PUBLIC_GUEST_GATE=off 可整体关闭。
import type { ProgressPayload } from "@khelo/sun-sdk";

export const GUEST_GATE_ON = process.env.NEXT_PUBLIC_GUEST_GATE !== "off";
/** 有关卡的游戏：游客通关几关后提示注册 */
export const GUEST_MAX_LEVELS = 2;
/** 外部游戏：游客每款玩多少秒后提示注册 */
export const GUEST_SECONDS = 5 * 60;

/**
 * 按关卡限制的游戏（slug）。这些游戏上报的 level 是真正的关卡号。
 * 其余自研游戏按 Sun 限制（跑酷、方块、Carrom、Goti、板球 Chakka 等上报的 level 是复活次数或段位，不能当关卡）。
 */
const LEVEL_GAMES = new Set(["match3", "diya", "rang", "cricket", "jod", "kancha", "bazaar", "bhoot", "jet", "sadak", "qila", "bagh"]);

/** levels = 按关卡；sun = 送的 Sun 花完为止；time = 按时长（外部游戏） */
export type GateMode = "levels" | "sun" | "time";
/** 提示的原因；items = 游客提示过之后还想用道具 */
export type GateReason = GateMode | "items";
export const gateMode = (slug: string, sdk = true): GateMode => (LEVEL_GAMES.has(slug) ? "levels" : sdk ? "sun" : "time");

const HIT = (slug: string) => `k24_guest_gate:${slug}`;
const TIME = (slug: string) => `k24_guest_time:${slug}`;

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, v: string) {
  try { localStorage.setItem(key, v); } catch { /* 无痕模式：不记 */ }
}

/** 这款游戏的游客额度是否已经用完（之前已经提示过，或试玩时间已满）。 */
export function guestLimitReached(slug: string, sdk = true): boolean {
  const mode = gateMode(slug, sdk);
  if (mode === "levels") return read(HIT(slug)) === "1";
  if (mode === "sun") return false; // Sun 用完是在要花 Sun 的那一刻才知道
  return guestSeconds(slug) >= GUEST_SECONDS;
}

/** 游戏上报进度时调用：有关卡的游戏超过额度就记下并返回 true。 */
export function checkLevelProgress(slug: string, p: ProgressPayload): boolean {
  if (gateMode(slug) !== "levels") return false;
  const cleared = typeof p.cleared === "number" ? p.cleared : 0;
  const level = typeof p.level === "number" ? p.level : 0;
  if (cleared >= GUEST_MAX_LEVELS || level > GUEST_MAX_LEVELS) {
    write(HIT(slug), "1");
    return true;
  }
  return false;
}

/** 上报的 level 是不是真正的关卡号 */
export const hasLevels = (slug: string) => LEVEL_GAMES.has(slug);

/**
 * 这一局结束后要不要出注册好礼按钮：有关卡的游戏过了第 every、2×every… 关时；没关卡的游戏每玩完 every 局。
 * 有的游戏不报输赢（won），用"刚打的就是已通关的最后一关"代替。
 */
export function badgeDue(slug: string, every: number, p: ProgressPayload, rounds: number): boolean {
  if (every < 1) return false;
  if (!hasLevels(slug)) return rounds > 0 && rounds % every === 0;
  const won = p.won ?? p.level === p.cleared;
  return won && p.level > 0 && p.level % every === 0;
}

export function guestSeconds(slug: string): number {
  const n = Number(read(TIME(slug)));
  return Number.isFinite(n) && n > 0 ? n : 0;
}
/** 加试玩时长，返回加完后的秒数。 */
export function addGuestSeconds(slug: string, s: number): number {
  const n = guestSeconds(slug) + s;
  write(TIME(slug), String(n));
  return n;
}
