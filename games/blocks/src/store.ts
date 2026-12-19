import { GAME_CONFIG } from '../game.config';
import { loadJSON, saveJSON } from '../../_kit/src/storage';

const KEY = `${GAME_CONFIG.gameId}:best`;

export function loadBest(): number {
  return loadJSON<number>(KEY, 0);
}

export function saveBest(score: number): boolean {
  if (score <= loadBest()) return false;
  saveJSON(KEY, score);
  return true;
}
