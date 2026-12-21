import { GAME_CONFIG } from '../game.config';
import { loadJSON, saveJSON } from '../../_kit/src/storage';
import type { CricketLevel } from './logic/innings';

const files = import.meta.glob<CricketLevel>('../levels/level-*.json', {
  eager: true,
  import: 'default',
});

export const LEVELS: CricketLevel[] = Object.values(files).sort((a, b) => a.id - b.id);

export interface Progress {
  /** 已解锁的最高关 */
  unlocked: number;
  stars: Record<string, number>;
}

const KEY = `${GAME_CONFIG.gameId}:progress`;

export function loadProgress(): Progress {
  const p = loadJSON<Progress>(KEY, { unlocked: 1, stars: {} });
  return { unlocked: Math.max(1, p.unlocked ?? 1), stars: p.stars ?? {} };
}

/** 记录过关（跳关也算过关，给 1 星）并解锁下一关。 */
export function recordWin(level: number, stars: number): Progress {
  const p = loadProgress();
  p.stars[level] = Math.max(p.stars[level] ?? 0, stars);
  p.unlocked = Math.min(LEVELS.length, Math.max(p.unlocked, level + 1));
  saveJSON(KEY, p);
  return p;
}

/** 已经通过的关卡数（游客试玩限制用，随进度一起报给大厅）。 */
export function clearedCount(): number {
  return Object.keys(loadProgress().stars).length;
}
