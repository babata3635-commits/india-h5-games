import { badRound, type Rng, type WagerConfig } from './types';

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** 校验并合并运营配置的覆盖项。未知字段报错，避免拼错了没人发现。 */
export function mergeConfig(defaults: WagerConfig, override: unknown): WagerConfig {
  if (override === undefined || override === null) return defaults;
  if (typeof override !== 'object' || Array.isArray(override))
    throw badRound('config must be an object');
  const o = override as Record<string, unknown>;
  const out: WagerConfig = {
    ...defaults,
    stakes: [...defaults.stakes],
    lucky: defaults.lucky.map(([x, b]) => [x, b] as [number, number]),
  };
  for (const [k, v] of Object.entries(o)) {
    switch (k) {
      case 'enabled':
        if (typeof v !== 'boolean') throw badRound('enabled must be a boolean');
        out.enabled = v;
        break;
      case 'minStake':
      case 'maxStake':
        if (!isInt(v, 1, 1e9)) throw badRound(`${k} must be an integer between 1 and 1e9`);
        out[k] = v;
        break;
      case 'maxPayout':
        if (!isInt(v, 1, 1e12)) throw badRound('maxPayout must be an integer between 1 and 1e12');
        out.maxPayout = v;
        break;
      case 'rtpBps':
        // 返奖率不允许超过 100%（否则可以被刷），也不允许低到离谱
        if (!isInt(v, 5000, 9900)) throw badRound('rtpBps must be between 5000 and 9900');
        out.rtpBps = v;
        break;
      case 'stakes':
        if (!Array.isArray(v) || v.length < 1 || v.length > 8 || !v.every((x) => isInt(x, 1, 1e9)))
          throw badRound('stakes must be 1-8 positive integers');
        out.stakes = [...(v as number[])].sort((a, b) => a - b);
        break;
      case 'lucky': {
        if (
          !Array.isArray(v) ||
          v.length > 8 ||
          !v.every(
            (e) =>
              Array.isArray(e) && e.length === 2 && isInt(e[0], 2, 100) && isInt(e[1], 1, 5000),
          )
        )
          throw badRound('lucky must be up to 8 [multiplier 2-100, bps 1-5000] pairs');
        const table = (v as Array<[number, number]>).map(([x, b]) => [x, b] as [number, number]);
        if (table.reduce((a, [, b]) => a + b, 0) > 5000)
          throw badRound('lucky chances must add up to at most 5000 bps');
        out.lucky = table.sort((a, b) => a[0] - b[0]);
        break;
      }
      default:
        throw badRound(`unknown config field: ${k}`);
    }
  }
  if (out.minStake > out.maxStake) throw badRound('minStake must not exceed maxStake');
  out.stakes = out.stakes.filter((s) => s >= out.minStake && s <= out.maxStake);
  if (out.stakes.length === 0) out.stakes = [out.minStake];
  return out;
}

export function checkStake(v: unknown, cfg: WagerConfig, name = 'stake'): number {
  if (!isInt(v, cfg.minStake, cfg.maxStake))
    throw badRound(`${name} must be an integer between ${cfg.minStake} and ${cfg.maxStake}`);
  return v;
}

/** 倍数统一用「百分之一」的整数表示（196 = ×1.96），派奖向下取整，永远不多给。 */
export const applyX100 = (amount: number, x100: number) => Math.floor((amount * x100) / 100);

/** 幸运加倍的期望倍数（万分比，10000 = 不加倍）。 */
export const luckyEvBps = (lucky: Array<[number, number]>) =>
  10000 + lucky.reduce((a, [x, b]) => a + b * (x - 1), 0);

/** 扣掉幸运加倍的期望后，基础赔率用的返奖率（万分比）。基础 × 加倍期望 ≤ rtpBps。 */
export const baseBps = (cfg: Pick<WagerConfig, 'rtpBps' | 'lucky'>) =>
  Math.floor((cfg.rtpBps * 10000) / luckyEvBps(cfg.lucky));

/** 抽一次幸运加倍，返回倍数（没抽中 = 1）。不管输赢都要抽，保证和结果独立。 */
export function drawLucky(lucky: Array<[number, number]>, rng: Rng): number {
  let r = rng.int(10000);
  for (const [x, b] of lucky) {
    if (r < b) return x;
    r -= b;
  }
  return 1;
}
