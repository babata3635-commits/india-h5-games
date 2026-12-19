/**
 * VIP 等级规则。
 *
 * - 等级只看「累计消耗的 Sun」：游戏道具扣费（ledger type=spend）+ 竞猜的净输额（bet+win 之和为负的部分）。
 *   竞猜只算净输，避免靠来回下注刷等级。好友互转、管理员调整都不算消耗。
 * - 一共 10 级，VIP1 是起点（0 消耗），VIP10 需要累计消耗 1 亿 Sun。
 * - 等级越高，产出越多：
 *   1) 兑换 Game Key 时按 redeemBonusPct 额外加赠（单独记一笔 bonus 流水，Key 面额不变）；
 *   2) 玩自研游戏按在线时长发的 Sun，按 playBonusPct 加成（每档奖励和每日上限都放大）。
 *      用户定：前四级轻微，VIP5/6/7 +30/50/100%，VIP8/9 +200/300%，VIP10 +500%。
 * - 改门槛或加赠比例只改这里：服务端结算和大厅展示用的是同一份表。
 */

export interface VipTier {
  /** 1..10 */
  level: number;
  /** 达到该等级需要的累计消耗（Sun） */
  minSpent: number;
  /** 兑换 Key 时的加赠比例（百分比，整数） */
  redeemBonusPct: number;
  /** 在线游戏产出 Sun 的加成（百分比，整数） */
  playBonusPct: number;
}

export const VIP_MAX_SPENT = 100_000_000;

export const VIP_TIERS: readonly VipTier[] = [
  { level: 1, minSpent: 0, redeemBonusPct: 0, playBonusPct: 0 },
  { level: 2, minSpent: 100_000, redeemBonusPct: 2, playBonusPct: 5 },
  { level: 3, minSpent: 300_000, redeemBonusPct: 4, playBonusPct: 10 },
  { level: 4, minSpent: 800_000, redeemBonusPct: 6, playBonusPct: 20 },
  { level: 5, minSpent: 2_000_000, redeemBonusPct: 8, playBonusPct: 30 },
  { level: 6, minSpent: 5_000_000, redeemBonusPct: 10, playBonusPct: 50 },
  { level: 7, minSpent: 10_000_000, redeemBonusPct: 13, playBonusPct: 100 },
  { level: 8, minSpent: 20_000_000, redeemBonusPct: 16, playBonusPct: 200 },
  { level: 9, minSpent: 50_000_000, redeemBonusPct: 20, playBonusPct: 300 },
  { level: 10, minSpent: VIP_MAX_SPENT, redeemBonusPct: 25, playBonusPct: 500 },
];

export const VIP_MAX_LEVEL = VIP_TIERS.length;

export interface VipStatus {
  level: number;
  /** 累计消耗 */
  spent: number;
  redeemBonusPct: number;
  playBonusPct: number;
  /** 下一级的门槛；已满级为 null */
  nextAt: number | null;
  /** 本级到下一级的进度 0..1；满级为 1 */
  progress: number;
}

export function vipTier(level: number): VipTier {
  const i = Math.min(Math.max(Math.floor(level) || 1, 1), VIP_MAX_LEVEL) - 1;
  return VIP_TIERS[i]!;
}

export function vipLevelFor(spent: number): number {
  const s = Math.max(0, Math.floor(spent) || 0);
  let level = 1;
  for (const t of VIP_TIERS) if (s >= t.minSpent) level = t.level;
  return level;
}

export function vipStatus(spent: number): VipStatus {
  const s = Math.max(0, Math.floor(spent) || 0);
  const level = vipLevelFor(s);
  const tier = vipTier(level);
  const next = level < VIP_MAX_LEVEL ? vipTier(level + 1) : null;
  return {
    level,
    spent: s,
    redeemBonusPct: tier.redeemBonusPct,
    playBonusPct: tier.playBonusPct,
    nextAt: next ? next.minSpent : null,
    progress: next ? (s - tier.minSpent) / (next.minSpent - tier.minSpent) : 1,
  };
}

/** 兑换 Key 时该等级额外加赠的 Sun（向下取整）。 */
export function vipRedeemBonus(level: number, credited: number): number {
  if (!(credited > 0)) return 0;
  return Math.floor((credited * vipTier(level).redeemBonusPct) / 100);
}

/** 在线游戏产出按等级加成后的数量（向下取整）。level 为 null（游客）时不加成。 */
export function vipPlayAmount(level: number | null, base: number): number {
  if (!(base > 0)) return 0;
  const pct = level ? vipTier(level).playBonusPct : 0;
  return Math.floor((base * (100 + pct)) / 100);
}

/**
 * 从流水算累计消耗：spend 的绝对值 + 竞猜净输（bet 为负、win 为正，合计为负时才算）。
 * 服务端用 SQL 算同样的数（见 sun-api src/vip.ts），本函数给本地钱包和测试用。
 */
export function spentFromTotals(t: { spend: number; bet: number; win: number }): number {
  const items = Math.abs(t.spend || 0);
  const wagerNet = (t.bet || 0) + (t.win || 0);
  return items + Math.max(0, -wagerNet);
}
