/**
 * Shaadi Sajao 的物品目录（纯数据，不依赖 Phaser）。
 * chain id / 级数和美术图帧共用：物品帧 `<chain>_<tier>`（tier 从 1 开始），生成器帧 `gen_<chain>`。
 *
 * “价值”是全游戏数值的基准单位：1 级物品 = 1，合成一次翻倍（tier t = 2^(t-1)），
 * 约等于“做出它要点几下生成器”。订单奖励、经验、卖价都从价值换算，调数值只动这里的常量。
 */

export type ChainId =
  | 'phool'
  | 'mithai'
  | 'roshni'
  | 'kapda'
  | 'mehendi'
  | 'baaja'
  | 'gehna'
  | 'rasoi'
  | 'coin'
  | 'bolt';

export interface ChainDef {
  id: ChainId;
  /** 最高级数 */
  tiers: number;
  /** 生成器图帧 id；资源链（coin/bolt）没有生成器 */
  gen: string | null;
  /**
   * 解锁时机：本季累计完成多少件装修后解锁（0 = 开局就有）。
   * 第 1 章 8 件 → 8 = 进入第 2 章时。资源链用 -1（不靠解锁）。
   */
  unlockAt: number;
  /** 资源链：点一下收什么 */
  resource?: 'coins' | 'energy';
}

/** 每章 8 件装修（story.ts 也用这个数） */
export const TASKS_PER_CHAPTER = 8;

export const CHAINS: Record<ChainId, ChainDef> = {
  phool: { id: 'phool', tiers: 8, gen: 'gen_phool', unlockAt: 0 },
  mithai: { id: 'mithai', tiers: 8, gen: 'gen_mithai', unlockAt: 0 },
  // 第 1 章中（做完 4 件）
  roshni: { id: 'roshni', tiers: 7, gen: 'gen_roshni', unlockAt: 4 },
  kapda: { id: 'kapda', tiers: 7, gen: 'gen_kapda', unlockAt: TASKS_PER_CHAPTER * 1 },
  mehendi: { id: 'mehendi', tiers: 6, gen: 'gen_mehendi', unlockAt: TASKS_PER_CHAPTER * 2 },
  baaja: { id: 'baaja', tiers: 7, gen: 'gen_baaja', unlockAt: TASKS_PER_CHAPTER * 3 },
  gehna: { id: 'gehna', tiers: 7, gen: 'gen_gehna', unlockAt: TASKS_PER_CHAPTER * 4 },
  rasoi: { id: 'rasoi', tiers: 7, gen: 'gen_rasoi', unlockAt: TASKS_PER_CHAPTER * 5 },
  coin: { id: 'coin', tiers: 4, gen: null, unlockAt: -1, resource: 'coins' },
  bolt: { id: 'bolt', tiers: 3, gen: null, unlockAt: -1, resource: 'energy' },
};

/** 有生成器的 8 条链，按解锁顺序 */
export const GEN_CHAINS: ChainId[] = [
  'phool',
  'mithai',
  'roshni',
  'kapda',
  'mehendi',
  'baaja',
  'gehna',
  'rasoi',
];
export const RESOURCE_CHAINS: ChainId[] = ['coin', 'bolt'];
export const ALL_CHAINS: ChainId[] = [...GEN_CHAINS, ...RESOURCE_CHAINS];

export const isChain = (x: unknown): x is ChainId =>
  typeof x === 'string' && Object.prototype.hasOwnProperty.call(CHAINS, x);
export const isResource = (chain: ChainId) => CHAINS[chain].resource !== undefined;
export const maxTier = (chain: ChainId) => CHAINS[chain].tiers;
/** 物品图帧 */
export const itemFrame = (chain: ChainId, tier: number) => `${chain}_${tier}`;
/** 生成器图帧 */
export const genFrame = (chain: ChainId) => `gen_${chain}`;

/** 物品价值：tier t = 2^(t-1)（约等于几下生成器） */
export const itemValue = (tier: number) => 2 ** (tier - 1);

/** 卖价（金币）：故意比订单给的少很多，卖只是清格子。 */
export const SELL_RATE = 0.5;
export const sellPrice = (chain: ChainId, tier: number) =>
  isResource(chain) ? 0 : Math.max(1, Math.round(itemValue(tier) * SELL_RATE));

/** 金币链点开给多少金币（下标 = tier-1）。合成后比分开点多 20–25%，鼓励攒着合。 */
export const COIN_YIELD = [5, 12, 30, 75];
/** 体力链点开给多少体力（下标 = tier-1） */
export const BOLT_YIELD = [5, 12, 30];
export function resourceYield(chain: ChainId, tier: number): { coins: number; energy: number } {
  if (chain === 'coin') return { coins: COIN_YIELD[tier - 1] ?? 0, energy: 0 };
  if (chain === 'bolt') return { coins: 0, energy: BOLT_YIELD[tier - 1] ?? 0 };
  return { coins: 0, energy: 0 };
}

// ───────── 生成器 ─────────

export const GEN_MAX_LEVEL = 5;
/** 生成器等级 L（1..5）点一下出 1/2/3 级的概率 */
export const GEN_TIER_ODDS: ReadonlyArray<readonly [number, number, number]> = [
  [0.85, 0.15, 0],
  [0.74, 0.23, 0.03],
  [0.63, 0.3, 0.07],
  [0.54, 0.35, 0.11],
  [0.46, 0.39, 0.15],
];
/** 生成器次数：基础 + 每级加几次 */
export const GEN_CHARGES_BASE = 12;
export const GEN_CHARGES_PER_LEVEL = 2;
/** 次数用完后的冷却（毫秒） */
export const GEN_COOLDOWN_MS = 3 * 60 * 1000;
/** “惊喜”掉落概率（代替本次物品）：金币 1 级 / 体力 1 级 */
export const SURPRISE_CHANCE = 0.05;
export const SURPRISE_BOLT_SHARE = 0.4;

export const genCharges = (level: number) =>
  GEN_CHARGES_BASE + GEN_CHARGES_PER_LEVEL * (Math.min(GEN_MAX_LEVEL, Math.max(1, level)) - 1);
export const genOdds = (level: number) =>
  GEN_TIER_ODDS[Math.min(GEN_MAX_LEVEL, Math.max(1, Math.floor(level))) - 1]!;
/** 等级 L 的生成器点一下平均出多少价值（不算惊喜），数值模拟用 */
export function genAvgValue(level: number) {
  const o = genOdds(level);
  return o[0] * 1 + o[1] * 2 + o[2] * 4;
}

/** 本季做完 done 件装修时，哪些链（有生成器的）已解锁。第二季起全开。 */
export function unlockedChains(season: number, done: number): ChainId[] {
  if (season > 1) return GEN_CHAINS.slice();
  return GEN_CHAINS.filter((c) => CHAINS[c].unlockAt <= done);
}
