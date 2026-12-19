/**
 * Bagh Bachao 的数值表：6 种作物 × 5 级形态，8 种害虫。
 * 菜园 5 行 × 7 列，害虫从右边进来往左爬，爬过最左边就进了屋（扣生命）。
 * 每合成一级：伤害 ×GROWTH、血量变厚，同时攻击方式变化（多一发、带火、穿透、溅到邻行……）。
 */

export const ROWS = 5;
export const COLS = 7;
export const CELLS = ROWS * COLS;
export const MAX_LEVEL = 5;
export const GROWTH = 2.3;
export const HP_GROWTH = 1.9;
export const HEARTS = 3;

export const PLANTS = ['mirchi', 'matka', 'kaddu', 'pudina', 'nariyal', 'haldi'] as const;
export type PlantId = (typeof PLANTS)[number];

/** 作物在第几关解锁。 */
export const UNLOCK: Record<PlantId, number> = {
  mirchi: 1,
  matka: 1,
  kaddu: 3,
  pudina: 6,
  nariyal: 10,
  haldi: 16,
};
/** 种一棵要的水。 */
export const COST: Record<PlantId, number> = {
  mirchi: 50,
  matka: 50,
  kaddu: 50,
  pudina: 75,
  nariyal: 100,
  haldi: 125,
};

export interface PlantForm {
  hp: number;
  /** 两次出手之间的秒数（matka 是两次出水之间）。 */
  interval: number;
  /** 单次命中的基础伤害（未乘工坊倍率）。 */
  dmg: number;
  /** mirchi：一次吐几颗；nariyal：一次扔几个。 */
  shots: number;
  /** mirchi：穿透后对后面一只的伤害比例。 */
  pierce: number;
  /** mirchi：点燃，每秒伤害占单发伤害的比例，烧 2 秒。 */
  burn: number;
  /** nariyal：同一行里的溅射半径（格）。 */
  splash: number;
  /** nariyal：溅到上下邻行的伤害比例（0 = 不溅）。 */
  side: number;
  /** nariyal：砸晕秒数。 */
  stun: number;
  /** pudina：减速比例。 */
  slow: number;
  /** pudina：是否打穿整行。 */
  lane: boolean;
  /** pudina：每第几次出手把命中的都冻住 1 秒。 */
  freezeEvery: number;
  /** haldi：爆发半径（格）和覆盖上下几行。 */
  radius: number;
  rows: number;
  /** haldi：被粉沾到的害虫受到的伤害增加比例（持续 3 秒）。 */
  vuln: number;
  /** kaddu：对正在啃它的害虫每秒反伤。 */
  thorns: number;
  /** kaddu：每秒回血占最大血量的比例。 */
  regen: number;
  /** kaddu：被啃掉时炸开的伤害（0 = 不炸）。 */
  boom: number;
  /** matka：每次出多少水。 */
  water: number;
  /** matka：出水时给上下左右的作物回的血（最大血量比例）。 */
  heal: number;
}

const blank: PlantForm = {
  hp: 60,
  interval: 1,
  dmg: 0,
  shots: 1,
  pierce: 0,
  burn: 0,
  splash: 0,
  side: 0,
  stun: 0,
  slow: 0,
  lane: false,
  freezeEvery: 0,
  radius: 0,
  rows: 0,
  vuln: 0,
  thorns: 0,
  regen: 0,
  boom: 0,
  water: 0,
  heal: 0,
};

const g = (base: number, level: number, growth = GROWTH) => base * growth ** (level - 1);
const per = (base: number, level: number, hits: number) => g(base, level) / hits ** 0.8;
const by = <T>(level: number, table: readonly T[]) => table[level - 1]!;

function build(make: (level: number) => Partial<PlantForm>): PlantForm[] {
  const out: PlantForm[] = [];
  for (let l = 1; l <= MAX_LEVEL; l++) out.push({ ...blank, ...make(l) });
  return out;
}

/** FORMS[plant][level - 1] */
export const FORMS: Record<PlantId, PlantForm[]> = {
  // 辣椒：单发 → 连发更快 → 双发 → 火辣椒（点燃）→ 三发穿透
  mirchi: build((l) => {
    const shots = by(l, [1, 1, 2, 2, 3]);
    return {
      hp: g(60, l, HP_GROWTH),
      interval: l >= 2 ? 0.85 : 1,
      shots,
      dmg: per(10, l, shots) * (l >= 2 ? 0.85 : 1),
      burn: l >= 4 ? 0.25 : 0,
      pierce: l >= 5 ? 0.5 : 0,
    };
  }),
  // 水罐：出水越来越多 → 顺便给旁边的作物浇水回血
  matka: build((l) => ({
    hp: g(50, l, HP_GROWTH),
    interval: 8,
    water: by(l, [25, 54, 116, 250, 540]),
    heal: l >= 3 ? by(l, [0, 0, 0.06, 0.09, 0.12]) : 0,
  })),
  // 南瓜：肉盾 → 带刺反伤 → 自己回血 → 被啃掉会炸
  kaddu: build((l) => ({
    hp: g(320, l, 2.1),
    thorns: g(4, l),
    regen: l >= 3 ? 0.02 : 0,
    boom: l >= 5 ? g(40, l) : 0,
  })),
  // 薄荷：减速 → 更凉 → 一口气吹穿整行 → 定期冻住
  pudina: build((l) => ({
    hp: g(60, l, HP_GROWTH),
    interval: 1.2,
    dmg: g(5, l),
    slow: by(l, [0.35, 0.4, 0.45, 0.5, 0.55]),
    lane: l >= 3,
    freezeEvery: l >= 5 ? 4 : 0,
  })),
  // 椰子：砸一片 → 溅到邻行 → 砸晕 → 一次两个
  nariyal: build((l) => {
    const shots = l >= 5 ? 2 : 1;
    return {
      hp: g(70, l, HP_GROWTH),
      interval: 2.6,
      shots,
      dmg: per(34, l, shots),
      splash: by(l, [0.8, 0.9, 1, 1.1, 1.3]),
      side: l >= 3 ? 0.6 : 0,
      stun: l >= 4 ? 0.6 : 0,
    };
  }),
  // 姜黄：周围一圈爆粉 → 圈更大 → 沾粉易伤 → 覆盖上下两行
  haldi: build((l) => ({
    hp: g(80, l, HP_GROWTH),
    interval: 2.5,
    dmg: g(13, l),
    radius: by(l, [1.5, 1.7, 2, 2.2, 2.6]),
    rows: l >= 5 ? 2 : 1,
    vuln: l >= 4 ? 0.2 : 0,
  })),
};

export const PESTS = [
  'beetle',
  'locust',
  'hopper',
  'snail',
  'cater',
  'moth',
  'larva',
  'stag',
] as const;
export type PestId = (typeof PESTS)[number];

export interface PestDef {
  /** 血量（× 关卡血量单位）。 */
  hp: number;
  /** 每秒爬几格。 */
  speed: number;
  /** 每秒啃掉作物多少血（× 关卡强度倍率）。 */
  bite: number;
  /** 护甲：每次命中减掉的伤害（× 关卡血量单位），至少还受 25%。 */
  armor: number;
  /** 打死掉多少水。 */
  drop: number;
  cost: number;
  from: number;
  gap: number;
  /** 飞虫：直接飞过作物，不停下来啃。 */
  fly?: boolean;
}

export const PEST: Record<PestId, PestDef> = {
  beetle: { hp: 1, speed: 0.32, bite: 12, armor: 0, drop: 6, cost: 1, from: 1, gap: 1.6 },
  locust: { hp: 0.35, speed: 0.58, bite: 6, armor: 0, drop: 3, cost: 0.6, from: 4, gap: 0.9 },
  hopper: { hp: 0.9, speed: 0.45, bite: 10, armor: 0, drop: 6, cost: 1.3, from: 11, gap: 1.6 },
  snail: { hp: 3.6, speed: 0.17, bite: 14, armor: 0.1, drop: 14, cost: 3, from: 15, gap: 3 },
  cater: { hp: 1.8, speed: 0.28, bite: 12, armor: 0, drop: 8, cost: 2.4, from: 18, gap: 2.2 },
  moth: {
    hp: 0.8,
    speed: 0.42,
    bite: 0,
    armor: 0,
    drop: 7,
    cost: 1.5,
    from: 24,
    gap: 1.8,
    fly: true,
  },
  // 毛虫死后爬出来的幼虫，不单独出场
  larva: { hp: 0.35, speed: 0.5, bite: 5, armor: 0, drop: 1, cost: 0.5, from: 9999, gap: 0.5 },
  stag: { hp: 22, speed: 0.1, bite: 70, armor: 0.06, drop: 60, cost: 26, from: 10, gap: 3 },
};

/** 毛虫死后爬出几只幼虫。 */
export const SPLIT_INTO = 2;
export const START_WATER = 175;
/** 自然降水：每 RAIN_EVERY 秒给 RAIN 水。 */
export const RAIN_EVERY = 3;
export const RAIN = 12;
/** 种子盘几个格子、换一盘要多少水。 */
export const TRAY = 3;
export const REROLL_COST = 20;
/** 水桶（Sun 道具 extra_moves）给的水。 */
export const CRATE_WATER = 250;
/** 第一波害虫出现前的准备时间（秒）。 */
export const PREP_TIME = 9;
/** 害虫从哪进来、爬到哪算进屋。 */
export const SPAWN_X = COLS + 0.4;
export const LEAK_X = -0.3;
