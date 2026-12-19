import type { Rules, WagerConfig } from './types';

/** Max 版的 gameId 后缀：hilo → hilo-max。 */
export const MAX_SUFFIX = '-max';

/** Max 版的默认押注倍数（押注档位、上下限、单局最高派奖都乘它）。 */
export const MAX_FACTOR = 2;

export const maxGameId = (gameId: string) => `${gameId}${MAX_SUFFIX}`;

/** Max 版的默认配置：押注翻倍，赔率、返奖率、幸运加倍不变。 */
export function maxDefaults(d: WagerConfig, factor = MAX_FACTOR): WagerConfig {
  return {
    ...d,
    minStake: d.minStake * factor,
    maxStake: d.maxStake * factor,
    stakes: d.stakes.map((s) => s * factor),
    maxPayout: d.maxPayout * factor,
    lucky: d.lucky.map(([x, b]) => [x, b] as [number, number]),
  };
}

/**
 * 同一套规则的 Max 版：独立的 gameId（独立的后台配置、对局、开关），押注翻倍。
 * 规则函数原样复用，所以玩法、赔率和服务端结算完全一致。
 */
export function maxVariant<S, V>(rules: Rules<S, V>): Rules<S, V> {
  return { ...rules, gameId: maxGameId(rules.gameId), defaults: maxDefaults(rules.defaults) };
}
