import { hiloRules } from './hilo';
import { rallyRules } from './rally';
import { minesRules } from './mines';
import { dropRules } from './drop';
import type { Rules } from './types';

export * from './types';
export * from './config';
export * from './rng';
export * from './hilo';
export * from './rally';
export * from './mines';
export * from './drop';
export { LocalRounds } from './local';
export type { LocalRoundsOptions } from './local';

/** 所有竞猜游戏的规则，按 gameId 查。新增竞猜游戏时在这里注册。 */
export const RULES: Record<string, Rules> = {
  [hiloRules.gameId]: hiloRules as Rules,
  [rallyRules.gameId]: rallyRules as Rules,
  [minesRules.gameId]: minesRules as Rules,
  [dropRules.gameId]: dropRules as Rules,
};

export function rulesFor(gameId: string): Rules | undefined {
  return Object.prototype.hasOwnProperty.call(RULES, gameId) ? RULES[gameId] : undefined;
}
