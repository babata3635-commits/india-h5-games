// 新玩家漏斗：进到游戏（关掉玩法说明；没有自动弹说明时就是打开游戏页）→ 开始第一局 → 走完第 1 步 → 走完第 5 步。只进自己的报表，不发广告像素。
// 只统计每台设备第一款打开的游戏，每一步只记一次，所以能直接和 first_open（新访客）比。
// 看过玩法说明的老玩家不会有起点，不计入。
import type { PlayStep } from "@khelo/sun-sdk";
import { track, type TrackName } from "@/lib/track";

const KEY = "k24_steps";
/** ready（菜单出来了，见 lib/visit.ts）、real（真的在玩，见 GameStage）不属于这个漏斗 */
export type FunnelStep = Exclude<PlayStep, "ready" | "real">;
const EVENTS: Record<FunnelStep, TrackName> = { play: "step_play", move1: "step_move1", move5: "step_move5" };
type State = { game: string; done: string[] };

function read(): State | null {
  try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; }
}
/** 存不进去（无痕模式）就不记，免得重复计数 */
function write(s: State): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}

/** 第一次关掉玩法说明，或不弹说明直接进游戏时调用：从这款游戏开始记 */
export function beginSteps(game: string) {
  if (read() || !write({ game, done: [] })) return;
  track("howto_done", { game });
}

export function recordStep(game: string, step: FunnelStep) {
  const s = read();
  if (!s || s.game !== game || s.done.includes(step)) return;
  if (write({ game, done: [...s.done, step] })) track(EVENTS[step], { game });
}
