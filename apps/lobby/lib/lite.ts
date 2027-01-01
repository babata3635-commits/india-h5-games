// 广告访客"先加载游戏"（lite/entry.ts，说明见 docs/integration/lite-landing.md）在大厅这一侧的交接。
//
// 那段脚本在大厅自己的脚本下载之前就跑：回答游戏的 init、记这次打开（/v1/visit）、游戏加载好时发 ViewContent。
// 大厅脚本后到，GameStage 挂上来时用 takeLite 接手：沿用同一条打开记录，已经发过的事件不再发第二次。
import type { Visit } from "@/lib/visit";

export const LITE_KEY = "__k24lite";

export type LiteState = {
  /** 游戏页的 slug */
  game: string;
  /** 这次打开的记录：已经报过"进来了"，加载好、能玩的时间到了也已经记上 */
  visit: Visit;
  /** 已经替大厅发掉的：load = 游戏加载好（game_start / ViewContent），real = 真的在玩（real_play / PlayedGame） */
  sent: { load: boolean; real: boolean };
  /** 大厅接手后调用：脚本不再听游戏的消息和加载事件 */
  stop(): void;
};

/** 接手（只能取一次）。不是这个游戏页的就结束那条记录，返回 null。 */
export function takeLite(game: string): LiteState | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { [LITE_KEY]?: LiteState };
  const st = w[LITE_KEY];
  if (!st) return null;
  delete w[LITE_KEY];
  st.stop();
  if (st.game === game) return st;
  st.visit.end();
  return null;
}
