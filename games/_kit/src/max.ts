import { loadJSON, saveJSON } from './storage';

/**
 * 竞猜游戏的 Max 版：同一个游戏，押注档位翻倍（玩法、赔率、返奖率不变）。
 * 余额旁边的红色 MAX 按钮切换；服务端是独立的 gameId `<id>-max`（独立配置和对局）。
 * 大厅也可以用 ?max=1 直接打开 Max 版。选择按游戏记在本地。
 */
const key = (gameId: string) => `khelo:max:${gameId}`;
const state = new Map<string, boolean>();

export function isMax(gameId: string): boolean {
  let v = state.get(gameId);
  if (v === undefined) {
    const q =
      typeof location !== 'undefined' ? new URLSearchParams(location.search).get('max') : null;
    v = q === '1' ? true : q === '0' ? false : loadJSON<boolean>(key(gameId), false) === true;
    state.set(gameId, v);
  }
  return v;
}

export function setMax(gameId: string, on: boolean) {
  state.set(gameId, on);
  saveJSON(key(gameId), on);
}
