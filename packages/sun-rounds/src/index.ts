import { hiloRules } from './hilo';
import { rallyRules } from './rally';
import { minesRules } from './mines';
import { dropRules } from './drop';
import { maxVariant } from './max';
import type { Rules } from './types';

export * from './types';
export * from './config';
export * from './rng';
export * from './hilo';
export * from './rally';
export * from './mines';
export * from './drop';
export * from './max';
export { LocalRounds } from './local';
export type { LocalRoundsOptions } from './local';

/** 基础版竞猜游戏。新增竞猜游戏时在这里注册，会自动带上 Max 版（gameId 加 -max，押注翻倍）。 */
export const BASE_RULES = [hiloRules, rallyRules, minesRules, dropRules] as Rules[];

/** 所有竞猜游戏的规则（含 Max 版），按 gameId 查。 */
export const RULES: Record<string, Rules> = Object.fromEntries(
  BASE_RULES.flatMap((r) => [r, maxVariant(r)]).map((r) => [r.gameId, r]),
);

export function rulesFor(gameId: string): Rules | undefined {
  return Object.prototype.hasOwnProperty.call(RULES, gameId) ? RULES[gameId] : undefined;
}
