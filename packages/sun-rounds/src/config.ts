import { badRound, type WagerConfig } from './types';

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** 校验并合并运营配置的覆盖项。未知字段报错，避免拼错了没人发现。 */
export function mergeConfig(defaults: WagerConfig, override: unknown): WagerConfig {
  if (override === undefined || override === null) return defaults;
  if (typeof override !== 'object' || Array.isArray(override))
    throw badRound('config must be an object');
  const o = override as Record<string, unknown>;
  const out: WagerConfig = { ...defaults, stakes: [...defaults.stakes] };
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
