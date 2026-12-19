import data from '../levels/levels.json';
import type { LevelConfig } from './logic/levels';

/** 60 关生涯配置（tools/gen-levels.ts 生成，target 已由模拟器调好）。 */
export const LEVELS = data as unknown as LevelConfig[];

export function levelById(id: number): LevelConfig {
  return LEVELS[Math.min(LEVELS.length, Math.max(1, id)) - 1]!;
}
