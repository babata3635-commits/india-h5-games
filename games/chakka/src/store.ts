import { GAME_CONFIG } from '../game.config';
import { loadJSON, saveJSON } from '../../_kit/src/storage';
import { LEVELS } from './levels';
import { BATTERS, MAX_UPGRADE, batterById, batterStats, upgradeCost } from './logic/batters';

/** 本地存档：关卡进度、金币、击球手解锁/升级、Super Over 最高分。 */
export interface Save {
  /** 已解锁的最高关 */
  unlocked: number;
  stars: Record<string, number>;
  coins: number;
  /** 击球手 id → 升级等级；没有 = 未解锁 */
  batters: Record<string, number>;
  selected: string;
  bestSuper: number;
}

const KEY = `${GAME_CONFIG.gameId}:save`;

export function loadSave(): Save {
  const s = loadJSON<Partial<Save>>(KEY, {});
  const batters = { [BATTERS[0]!.id]: 0, ...(s.batters ?? {}) };
  return {
    unlocked: Math.min(LEVELS.length, Math.max(1, s.unlocked ?? 1)),
    stars: s.stars ?? {},
    coins: Math.max(0, s.coins ?? 0),
    batters,
    selected: s.selected && s.selected in batters ? s.selected : BATTERS[0]!.id,
    bestSuper: s.bestSuper ?? 0,
  };
}

export function writeSave(s: Save) {
  saveJSON(KEY, s);
}

/** 当前选中的击球手属性（含升级） */
export function currentBatter(s: Save = loadSave()) {
  const def = batterById(s.selected);
  return { def, level: s.batters[def.id] ?? 0, stats: batterStats(def, s.batters[def.id] ?? 0) };
}

/** 记录过关（跳关按 1 星）并解锁下一关；返回这次新增的星星数。 */
export function recordWin(level: number, stars: number): number {
  const s = loadSave();
  const before = s.stars[level] ?? 0;
  s.stars[level] = Math.max(before, stars);
  s.unlocked = Math.min(LEVELS.length, Math.max(s.unlocked, level + 1));
  writeSave(s);
  return Math.max(0, stars - before);
}

export function addCoins(n: number): number {
  const s = loadSave();
  s.coins += Math.max(0, Math.round(n));
  writeSave(s);
  return s.coins;
}

export function recordSuper(runs: number): boolean {
  const s = loadSave();
  if (runs <= s.bestSuper) return false;
  s.bestSuper = runs;
  writeSave(s);
  return true;
}

export function selectBatter(id: string): boolean {
  const s = loadSave();
  if (!(id in s.batters)) return false;
  s.selected = id;
  writeSave(s);
  return true;
}

/** 用金币解锁击球手 */
export function unlockBatter(id: string): boolean {
  const s = loadSave();
  const def = batterById(id);
  if (id in s.batters || s.coins < def.unlockCost) return false;
  s.coins -= def.unlockCost;
  s.batters[id] = 0;
  s.selected = id;
  writeSave(s);
  return true;
}

/** 用金币升一级 */
export function upgradeBatter(id: string): boolean {
  const s = loadSave();
  const lv = s.batters[id];
  if (lv === undefined || lv >= MAX_UPGRADE) return false;
  const cost = upgradeCost(batterById(id), lv);
  if (cost === null || s.coins < cost) return false;
  s.coins -= cost;
  s.batters[id] = lv + 1;
  writeSave(s);
  return true;
}
