/**
 * VIP 等级规则。
 *
 * - 等级只看「累计消耗的 Sun」：游戏道具扣费（ledger type=spend）+ 竞猜下注额（ledger type=bet）。
 *   用户定（2026-12-19）：消耗按实际花出去的 Sun 固定计算，竞猜赢回的 Sun 不抵扣消耗。好友互转、管理员调整都不算消耗。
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
  { level: 2, minSpent: 30_000, redeemBonusPct: 2, playBonusPct: 5 },
  { level: 3, minSpent: 100_000, redeemBonusPct: 4, playBonusPct: 10 },
  { level: 4, minSpent: 500_000, redeemBonusPct: 6, playBonusPct: 20 },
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
 * 从流水算累计消耗：spend 的绝对值 + 竞猜下注的绝对值。赢回的 Sun（win）不抵扣。
 * 服务端用 SQL 算同样的数（见 sun-api src/vip.ts、src/leaderboard.ts），本函数给本地钱包和测试用。
 */
export function spentFromTotals(t: { spend: number; bet: number; win?: number }): number {
  return Math.abs(t.spend || 0) + Math.abs(t.bet || 0);
}

// ---------------------------------------------------------------------------
// 军衔（经营核心 v2，用户 2026-12-22 定）：等级改按「经验值」升，名字从小兵到皇帝。
// 上面按累计消耗的 VIP_TIERS / vipStatus 只留给还没改版的旧界面和本地假钱包；
// 服务端和新界面一律用下面的 RANKS / rankStatus。约定见 docs/contracts/economy-v2.md。
// ---------------------------------------------------------------------------

export interface Rank {
  /** 1..10 */
  level: number;
  key: string;
  en: string;
  hi: string;
  /** 达到该军衔需要的累计经验 */
  minXp: number;
  /** 阳光桶上限在基础值（后台 economy.bucketCap，默认 3 万）上多加多少 */
  bucketBonus: number;
  /** 兑换 Key 时的加赠比例（百分比，整数），沿用原 VIP 的数值 */
  redeemBonusPct: number;
}

export const RANKS: readonly Rank[] = [
  {
    level: 1,
    key: 'soldier',
    en: 'Soldier',
    hi: 'सिपाही',
    minXp: 0,
    bucketBonus: 0,
    redeemBonusPct: 0,
  },
  {
    level: 2,
    key: 'guard',
    en: 'Guard',
    hi: 'रक्षक',
    minXp: 300,
    bucketBonus: 2_000,
    redeemBonusPct: 2,
  },
  {
    level: 3,
    key: 'knight',
    en: 'Knight',
    hi: 'अश्वारोही',
    minXp: 1_000,
    bucketBonus: 5_000,
    redeemBonusPct: 4,
  },
  {
    level: 4,
    key: 'warrior',
    en: 'Warrior',
    hi: 'योद्धा',
    minXp: 3_000,
    bucketBonus: 10_000,
    redeemBonusPct: 6,
  },
  {
    level: 5,
    key: 'champion',
    en: 'Champion',
    hi: 'वीर',
    minXp: 8_000,
    bucketBonus: 15_000,
    redeemBonusPct: 8,
  },
  {
    level: 6,
    key: 'general',
    en: 'General',
    hi: 'सेनापति',
    minXp: 20_000,
    bucketBonus: 20_000,
    redeemBonusPct: 10,
  },
  {
    level: 7,
    key: 'noble',
    en: 'Noble',
    hi: 'सरदार',
    minXp: 50_000,
    bucketBonus: 30_000,
    redeemBonusPct: 13,
  },
  {
    level: 8,
    key: 'lord',
    en: 'Lord',
    hi: 'किलेदार',
    minXp: 120_000,
    bucketBonus: 40_000,
    redeemBonusPct: 16,
  },
  {
    level: 9,
    key: 'king',
    en: 'King',
    hi: 'राजा',
    minXp: 300_000,
    bucketBonus: 50_000,
    redeemBonusPct: 20,
  },
  {
    level: 10,
    key: 'emperor',
    en: 'Emperor',
    hi: 'सम्राट',
    minXp: 600_000,
    bucketBonus: 70_000,
    redeemBonusPct: 25,
  },
];

export const RANK_MAX_LEVEL = RANKS.length;

export function rankOf(level: number): Rank {
  const i = Math.min(Math.max(Math.floor(level) || 1, 1), RANK_MAX_LEVEL) - 1;
  return RANKS[i]!;
}

export function rankLevelFor(xp: number): number {
  const x = Math.max(0, Math.floor(xp) || 0);
  let level = 1;
  for (const r of RANKS) if (x >= r.minXp) level = r.level;
  return level;
}

/** 该经验对应的阳光桶上限。base = 后台设置的基础上限。 */
export function bucketCapFor(xp: number, base: number): number {
  return Math.max(0, Math.floor(base) || 0) + rankOf(rankLevelFor(xp)).bucketBonus;
}

export interface RankStatus {
  level: number;
  key: string;
  xp: number;
  /** 下一级需要的累计经验；满级为 null */
  nextAt: number | null;
  /** 本级到下一级的进度 0..1；满级为 1 */
  progress: number;
  bucketCap: number;
  redeemBonusPct: number;
  /** 已取消的在线产出加成，恒为 0（兼容旧前端） */
  playBonusPct: 0;
  /** 已废弃，恒为 0（兼容旧前端） */
  spent: 0;
}

export function rankStatus(xp: number, bucketBase = 30_000): RankStatus {
  const x = Math.max(0, Math.floor(xp) || 0);
  const level = rankLevelFor(x);
  const r = rankOf(level);
  const next = level < RANK_MAX_LEVEL ? rankOf(level + 1) : null;
  return {
    level,
    key: r.key,
    xp: x,
    nextAt: next ? next.minXp : null,
    progress: next ? (x - r.minXp) / (next.minXp - r.minXp) : 1,
    bucketCap: bucketCapFor(x, bucketBase),
    redeemBonusPct: r.redeemBonusPct,
    playBonusPct: 0,
    spent: 0,
  };
}

/** 花掉 amount 阳光得多少经验（每 1000 得 per1000，向下取整）。 */
export function xpForSpend(amount: number, per1000: number): number {
  if (!(amount > 0) || !(per1000 > 0)) return 0;
  return Math.floor((Math.floor(amount) * Math.floor(per1000)) / 1000);
}
