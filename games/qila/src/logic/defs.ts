/**
 * Qila Guard 的数值表：6 种武器 × 7 级形态，8 种敌人。
 * 每合成一级：总伤害 ×GROWTH，同时形态变化（多一支箭、溅射变大、会冰冻……），
 * 画面按 level 换外形和弹道特效（见 scenes）。
 */

export const MAX_LEVEL = 7;
/** 合成一级的总伤害倍率。两个 L 合成一个 L+1，还空出一个格子，所以略高于 2 就明显赚。 */
export const GROWTH = 2.2;

export const WEAPONS = ['archer', 'cannon', 'frost', 'bolt', 'venom', 'drum'] as const;
export type WeaponId = (typeof WEAPONS)[number];

/** 武器在第几关解锁（解锁前召唤不会抽到）。 */
export const UNLOCK: Record<WeaponId, number> = {
  archer: 1,
  cannon: 1,
  frost: 4,
  bolt: 8,
  venom: 13,
  drum: 19,
};

export interface WeaponForm {
  /** 两次出手之间的秒数。 */
  interval: number;
  /** 单次命中的基础伤害（未乘工坊倍率）。毒是每秒伤害，鼓是每次声波对每个敌人的伤害。 */
  dmg: number;
  /** archer：一次射几支箭；frost：一次冻几个；venom：一次下毒几个；cannon：几发炮弹。 */
  shots: number;
  /** archer：箭穿透后对身后下一个敌人的伤害比例（0 = 不穿透）。 */
  pierce: number;
  /** cannon：溅射半径（路径长度的比例）。 */
  splash: number;
  /** cannon：燃烧，每秒伤害占炮弹伤害的比例，持续 2 秒（0 = 不燃烧）。 */
  burn: number;
  /** frost：减速比例。 */
  slow: number;
  /** frost：每第几次出手把目标冻住 0.8 秒（0 = 不会）。 */
  freezeEvery: number;
  /** bolt：闪电连锁的目标数。 */
  chain: number;
  /** bolt：每跳一次的伤害衰减。 */
  falloff: number;
  /** venom：毒持续秒数。 */
  dotTime: number;
  /** venom：中毒目标死亡时把毒传给附近几个敌人。 */
  spread: number;
  /** venom：中毒目标受到的所有伤害增加的比例。 */
  vuln: number;
  /** drum：给相邻武器的攻速加成。 */
  haste: number;
  /** drum：加成范围，1 = 上下左右，2 = 周围八格，3 = 全场（全场时效果减半，相邻不减）。 */
  aura: number;
}

const blank: WeaponForm = {
  interval: 1,
  dmg: 0,
  shots: 1,
  pierce: 0,
  splash: 0,
  burn: 0,
  slow: 0,
  freezeEvery: 0,
  chain: 0,
  falloff: 1,
  dotTime: 0,
  spread: 0,
  vuln: 0,
  haste: 0,
  aura: 0,
};

/** 一次出手打多个目标时，单发伤害 = 总伤害 / 目标数^0.8，所以多目标形态总输出更高。 */
const per = (base: number, level: number, hits: number) =>
  (base * GROWTH ** (level - 1)) / hits ** 0.8;

function build(make: (level: number) => Partial<WeaponForm>): WeaponForm[] {
  const out: WeaponForm[] = [];
  for (let l = 1; l <= MAX_LEVEL; l++) out.push({ ...blank, ...make(l) });
  return out;
}

const pickBy = <T>(level: number, table: readonly T[]) => table[level - 1]!;

/** FORMS[weapon][level - 1] */
export const FORMS: Record<WeaponId, WeaponForm[]> = {
  // 弓：单发 → 双发 → 三发穿透 → 五发箭雨
  archer: build((l) => {
    const shots = pickBy(l, [1, 1, 2, 2, 3, 3, 5]);
    return { interval: 0.5, shots, dmg: per(10, l, shots), pierce: l >= 5 ? 0.5 : 0 };
  }),
  // 炮：溅射越来越大 → 燃烧弹 → 双管
  cannon: build((l) => {
    const shots = l >= 7 ? 2 : 1;
    return {
      interval: 1.6,
      shots,
      dmg: per(24, l, shots),
      splash: pickBy(l, [0.05, 0.055, 0.07, 0.075, 0.09, 0.095, 0.11]),
      burn: l >= 5 ? 0.2 : 0,
    };
  }),
  // 冰：减速更强 → 一次两个 → 会冻住 → 暴风雪打全场
  frost: build((l) => {
    const shots = pickBy(l, [1, 1, 2, 2, 3, 3, 99]);
    return {
      interval: 1,
      shots,
      dmg: per(7, l, Math.min(shots, 6)),
      slow: pickBy(l, [0.3, 0.34, 0.38, 0.42, 0.46, 0.5, 0.55]),
      freezeEvery: l >= 5 ? 4 : 0,
    };
  }),
  // 电：连锁更多 → 不衰减 → 双重雷击
  bolt: build((l) => {
    const chain = pickBy(l, [3, 3, 4, 5, 6, 7, 9]);
    return {
      interval: l >= 7 ? 0.75 : 1.1,
      chain,
      dmg: per(11, l, chain) * (l >= 7 ? 0.75 : 1),
      falloff: l >= 5 ? 1 : 0.8,
    };
  }),
  // 毒：持续伤害（无视护甲）→ 死后传染 → 中毒者易伤 → 一次两个
  venom: build((l) => {
    const shots = l >= 7 ? 2 : 1;
    return {
      interval: 1.2,
      shots,
      dmg: per(7, l, shots),
      dotTime: 4,
      spread: l >= 3 ? (l >= 6 ? 3 : 2) : 0,
      vuln: l >= 5 ? 0.15 : 0,
    };
  }),
  // 鼓：声波打全场，同时给旁边的武器加攻速；范围 上下左右 → 八格 → 全场
  drum: build((l) => ({
    interval: 2,
    dmg: 2.4 * GROWTH ** (l - 1),
    haste: pickBy(l, [0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5]),
    aura: l >= 7 ? 3 : l >= 5 ? 2 : 1,
  })),
};

export const ENEMIES = [
  'grunt',
  'runner',
  'swarm',
  'brute',
  'shield',
  'splitter',
  'healer',
  'boss',
] as const;
export type EnemyId = (typeof ENEMIES)[number];

export interface EnemyDef {
  /** 血量（× 关卡血量单位）。 */
  hp: number;
  /** 每秒走过路径的比例。 */
  speed: number;
  /** 护甲：每次命中减掉的伤害（× 关卡血量单位），至少还会受到 25% 伤害。 */
  armor: number;
  /** 击杀给的金币。 */
  coin: number;
  /** 关卡生成时的“预算”占用。 */
  cost: number;
  /** 从第几关开始出现。 */
  from: number;
  /** 同一组里两只之间的间隔秒数。 */
  gap: number;
}

export const ENEMY: Record<EnemyId, EnemyDef> = {
  grunt: { hp: 1, speed: 0.06, armor: 0, coin: 4, cost: 1, from: 1, gap: 0.77 },
  runner: { hp: 0.5, speed: 0.114, armor: 0, coin: 3, cost: 0.8, from: 3, gap: 0.51 },
  swarm: { hp: 0.22, speed: 0.084, armor: 0, coin: 1, cost: 0.28, from: 6, gap: 0.19 },
  brute: { hp: 4.2, speed: 0.038, armor: 0, coin: 14, cost: 3.4, from: 9, gap: 1.87 },
  shield: { hp: 1.6, speed: 0.05, armor: 0.1, coin: 8, cost: 2.1, from: 14, gap: 1.1 },
  splitter: { hp: 1.8, speed: 0.054, armor: 0, coin: 6, cost: 2.4, from: 20, gap: 1.19 },
  healer: { hp: 1.5, speed: 0.054, armor: 0, coin: 9, cost: 2.4, from: 27, gap: 1.7 },
  boss: { hp: 20, speed: 0.025, armor: 0.06, coin: 60, cost: 28, from: 10, gap: 2.55 },
};

/** 治疗者：每 HEAL_EVERY 秒给 HEAL_RANGE 内的同伴回 HEAL_PCT 的最大血量。 */
export const HEAL_EVERY = 2;
export const HEAL_RANGE = 0.09;
export const HEAL_PCT = 0.05;
/** Boss 每隔 ROAR_EVERY 秒吼一次，震晕一件随机武器 ROAR_STUN 秒。 */
export const ROAR_EVERY = 7;
export const ROAR_STUN = 3;
/** 分裂怪死后放出几只小怪。 */
export const SPLIT_INTO = 3;

export const COLS = 5;
export const ROWS = 3;
export const SLOTS = COLS * ROWS;
export const HEARTS = 3;
export const START_COINS = 100;
/** 第 k 次召唤（从 0 数）的价格。 */
export const summonCost = (k: number) => 20 + 4 * k;
/** 拆掉一件武器退回的金币比例（按当前召唤价）。 */
export const SCRAP_REFUND = 0.25;
/** 补给箱（Sun 道具 extra_moves）给的金币。 */
export const CRATE_COINS = 160;
/** 清完第 w 波（从 0 数）的奖励金币。 */
export const waveBonus = (w: number) => 24 + 8 * w;
