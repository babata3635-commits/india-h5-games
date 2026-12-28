/**
 * 道具冷却（秒）：威力越大冷却越长，最多 20 秒（用户 12-28 定）。用一次之后这么久不能再用同一种；
 * 掉落的和花 Sun 买的共用一个冷却。撤回只是改正手误，不设冷却。冷却时照常点牌。
 */
import type { BagLoot } from './geo';

export const COOLDOWN_S: Record<BagLoot, number> = {
  undo: 0,
  shuffle: 8,
  out: 10,
  magnet: 14,
  lantern: 16,
  cage: 20,
};
