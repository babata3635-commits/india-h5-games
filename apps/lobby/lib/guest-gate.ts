"use client";
// 游客试玩限制：没登录（游客）玩到一定程度后，挡住游戏、要求注册/登录才能继续。
// - 有关卡的游戏：通关第 2 关后（游戏报"已通关 2 关"或"开始第 3 关"）就挡住。
// - 没有关卡的游戏（无尽跑酷、对战、竞猜、外部游戏）：每款游戏累计试玩 5 分钟后挡住。
// 登录后（游客升级成注册账号，余额和存档都保留）立刻解除，游戏接着玩。
// 只在浏览器本地计数，是拉新提示，不是安全限制。构建时设 NEXT_PUBLIC_GUEST_GATE=off 可整体关闭。
import type { ProgressPayload } from "@khelo/sun-sdk";

export const GUEST_GATE_ON = process.env.NEXT_PUBLIC_GUEST_GATE !== "off";
/** 有关卡的游戏：游客最多通关几关 */
export const GUEST_MAX_LEVELS = 2;
/** 没关卡的游戏：游客每款最多玩多少秒 */
export const GUEST_SECONDS = 5 * 60;

/**
 * 按关卡限制的游戏（slug）。这些游戏上报的 level 是真正的关卡号。
 * 不在这里的游戏都按时长限制（跑酷、方块、Carrom、Goti、板球 Chakka 等上报的 level 是复活次数或段位，不能当关卡）。
 */
const LEVEL_GAMES = new Set(["match3", "diya", "rang", "cricket", "jod", "kancha", "jet", "sadak", "qila", "bagh"]);

export type GateMode = "levels" | "time";
export const gateMode = (slug: string): GateMode => (LEVEL_GAMES.has(slug) ? "levels" : "time");

const HIT = (slug: string) => `k24_guest_gate:${slug}`;
const TIME = (slug: string) => `k24_guest_time:${slug}`;

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, v: string) {
  try { localStorage.setItem(key, v); } catch { /* 无痕模式：不记 */ }
}

/** 这款游戏的游客额度是否已经用完（之前已经被挡过，或试玩时间已满）。 */
export function guestLimitReached(slug: string): boolean {
  if (gateMode(slug) === "levels") return read(HIT(slug)) === "1";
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
