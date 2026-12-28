import { ITEM_CD_MAX } from '../../../_kit/src/td';
/**
 * Bagh Bachao 的数值表：6 种作物 × 5 级形态，15 种害虫（含 2 种小虫）+ 6 个 Boss，
 * 8 种掉落道具，5 种陷阱。100 关分 10 段（band），每段的新虫/掉落/陷阱都在这里。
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
  // 第一章：晴天菜园
  'beetle',
  'locust',
  'hopper',
  'snail',
  'cater',
  'moth',
  'aphid',
  'larva',
  // 第二章：冬天傍晚的芥菜花田
  'parrot',
  'mole',
  'stink',
  'termite',
  'mite',
  'frostbug',
  'leafcut',
  // Boss
  'stag',
  'ghonga',
  'tiddi',
  'surang',
  'pala',
  'deemak',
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
  /** 第几关开始出现（Boss = 第一次出场的关；larva/mite 不单独出场，写 9999）。 */
  from: number;
  gap: number;
  /** 属于第几章的害虫（第一章的害虫第二章照样出现）。 */
  chapter: 1 | 2;
  /** Boss：啃穿漏进屋直接输；减速减半、不吃砸晕；详细参数在 BOSSES。 */
  boss?: true;
  /** 别的虫生出来的小虫（larva、mite），不会被排进波次。 */
  minion?: true;
  /** 飞虫：直接飞过作物，不停下来啃（parrot 会停下来啄一次）。 */
  fly?: boolean;
  /** 切叶蚁的叶盾：能挡几次辣椒直射。 */
  guard?: number;
}

export const PEST: Record<PestId, PestDef> = {
  // 普通甲虫：一直往前爬，碰到作物就啃
  beetle: {
    hp: 1,
    speed: 0.32,
    bite: 12,
    armor: 0,
    drop: 6,
    cost: 1,
    from: 1,
    gap: 1.6,
    chapter: 1,
  },
  // 蝗虫：快、血少，成群来
  locust: {
    hp: 0.35,
    speed: 0.58,
    bite: 6,
    armor: 0,
    drop: 3,
    cost: 0.6,
    from: 4,
    gap: 0.9,
    chapter: 1,
  },
  // 蚱蜢：第一次碰到作物直接跳过去
  hopper: {
    hp: 0.9,
    speed: 0.4,
    bite: 10,
    armor: 0,
    drop: 6,
    cost: 1.3,
    from: 11,
    gap: 1.6,
    chapter: 1,
  },
  // 蜗牛：慢、有甲，爬过的格子留 5 秒黏液（黏液上的作物出手慢 40%）
  snail: {
    hp: 2.7,
    speed: 0.17,
    bite: 14,
    armor: 0.1,
    drop: 14,
    cost: 3,
    from: 15,
    gap: 3,
    chapter: 1,
  },
  // 毛虫：死后爬出 2 只幼虫
  cater: {
    hp: 1.8,
    speed: 0.28,
    bite: 12,
    armor: 0,
    drop: 8,
    cost: 2.4,
    from: 18,
    gap: 2.2,
    chapter: 1,
  },
  // 飞蛾：飞过作物不啃
  moth: {
    hp: 0.8,
    speed: 0.42,
    bite: 0,
    armor: 0,
    drop: 7,
    cost: 1.5,
    from: 24,
    gap: 1.8,
    chapter: 1,
    fly: true,
  },
  // 蚜虫：每 4 秒在身后繁殖一只（同行上限 6 只，新蚜虫的血是它当前血量的 60%）
  aphid: {
    hp: 0.5,
    speed: 0.3,
    bite: 6,
    armor: 0,
    drop: 2,
    cost: 2.2,
    from: 33,
    gap: 1.5,
    chapter: 1,
  },
  // 毛虫死后爬出来的幼虫，不单独出场
  larva: {
    hp: 0.35,
    speed: 0.5,
    bite: 5,
    armor: 0,
    drop: 1,
    cost: 0.5,
    from: 9999,
    gap: 0.5,
    chapter: 1,
    minion: true,
  },

  // 鹦鹉（飞）：飞到本行等级最高的作物上啄 2.5 秒，然后一路飞走不再停；飞着的时候椰子砸不到
  parrot: {
    hp: 0.8,
    speed: 0.4,
    bite: 24,
    armor: 0,
    drop: 8,
    cost: 2.6,
    from: 51,
    gap: 2,
    chapter: 2,
    fly: true,
  },
  // 鼹鼠：从地下钻过本行最右边那棵作物，在它背后钻出来
  mole: {
    hp: 1.15,
    speed: 0.24,
    bite: 14,
    armor: 0,
    drop: 9,
    cost: 3.5,
    from: 54,
    gap: 2.4,
    chapter: 2,
  },
  // 臭虫：死时放臭气，周围 3×3 的作物 2 秒不能出手
  stink: {
    hp: 1.2,
    speed: 0.27,
    bite: 12,
    armor: 0,
    drop: 8,
    cost: 2.8,
    from: 57,
    gap: 2,
    chapter: 2,
  },
  // 白蚁兵：每 3 秒往相邻一行放一只小白蚁（mite）
  termite: {
    hp: 2.2,
    speed: 0.2,
    bite: 12,
    armor: 0.04,
    drop: 12,
    cost: 3.8,
    from: 63,
    gap: 3,
    chapter: 2,
  },
  // 小白蚁：白蚁兵 / 白蚁女王放出来的，不单独出场
  mite: {
    hp: 0.16,
    speed: 0.36,
    bite: 4,
    armor: 0,
    drop: 1,
    cost: 0.3,
    from: 9999,
    gap: 0.5,
    chapter: 2,
    minion: true,
  },
  // 霜虫：本行它左边 2 格内的作物出手慢 35%；薄荷的减速对它无效
  frostbug: {
    hp: 2,
    speed: 0.24,
    bite: 12,
    armor: 0,
    drop: 10,
    cost: 2.8,
    from: 67,
    gap: 2.6,
    chapter: 2,
  },
  // 切叶蚁：举着叶盾，挡 guard 次辣椒直射
  leafcut: {
    hp: 1.3,
    speed: 0.34,
    bite: 11,
    armor: 0,
    drop: 8,
    cost: 2.1,
    from: 72,
    gap: 1.8,
    chapter: 2,
    guard: 3,
  },

  stag: {
    hp: 30,
    speed: 0.1,
    bite: 70,
    armor: 0.06,
    drop: 60,
    cost: 26,
    from: 10,
    gap: 3,
    chapter: 1,
    boss: true,
  },
  ghonga: {
    hp: 27,
    speed: 0.09,
    bite: 60,
    armor: 0.08,
    drop: 70,
    cost: 28,
    from: 20,
    gap: 3,
    chapter: 1,
    boss: true,
  },
  tiddi: {
    hp: 56,
    speed: 0.1,
    bite: 60,
    armor: 0.04,
    drop: 120,
    cost: 40,
    from: 50,
    gap: 3,
    chapter: 1,
    boss: true,
  },
  surang: {
    hp: 24,
    speed: 0.08,
    bite: 70,
    armor: 0.05,
    drop: 80,
    cost: 30,
    from: 60,
    gap: 3,
    chapter: 2,
    boss: true,
  },
  pala: {
    hp: 70,
    speed: 0.11,
    bite: 65,
    armor: 0.06,
    drop: 80,
    cost: 30,
    from: 70,
    gap: 3,
    chapter: 2,
    boss: true,
  },
  deemak: {
    hp: 70,
    speed: 0.075,
    bite: 80,
    armor: 0.05,
    drop: 200,
    cost: 60,
    from: 100,
    gap: 3,
    chapter: 2,
    boss: true,
  },
};

// ───────────── 害虫技能参数 ─────────────

/** 蜗牛黏液留几秒、黏液格上的作物出手慢多少。 */
export const SLIME_TIME = 5;
export const SLIME_SLOW = 0.4;
/** 蚜虫：几秒繁殖一次、同行上限、新蚜虫血量占母体当前血量的比例。 */
export const BREED_EVERY = 4;
export const BREED_CAP = 6;
export const BREED_HP = 0.6;
/** 鹦鹉啄几秒。 */
export const PECK_TIME = 2.5;
/** 臭虫的臭气让周围 3×3 的作物几秒不能出手。 */
export const GAS_TIME = 2;
/** 白蚁兵几秒放一只小白蚁。 */
export const MITE_EVERY = 3;
/** 霜虫光环：左边几格、出手慢多少。 */
export const AURA_REACH = 2;
export const AURA_SLOW = 0.35;
/** 场上害虫总数的保险上限（繁殖/召唤到这个数就不再生）。 */
export const PEST_CAP = 90;

// ───────────── Boss ─────────────

export const BOSS_IDS = ['stag', 'ghonga', 'tiddi', 'surang', 'pala', 'deemak'] as const;
export type BossId = (typeof BOSS_IDS)[number];

/** 所有 Boss 共有的字段；各自的技能参数见 BOSSES 里每一项（单位：秒 / 格 / 比例）。 */
export interface BossInfo {
  id: BossId;
  /** 名字的 i18n key（界面线程自己加词条）。 */
  name: string;
  kind: 'mini' | 'big' | 'final';
  /** 第一次出场的关。 */
  stage: number;
  /** 狂暴版出场的关（没有狂暴版 = 0）。 */
  enragedStage: number;
  /** 血量倍率（× 关卡血量单位），和 PEST[id].hp 相同。 */
  hp: number;
  /** 狂暴版血量再乘这个数。 */
  enrageHp: number;
  /** 这个 Boss 会发的 skill 事件名（狂暴才有的排在 enragedSkills）。 */
  skills: readonly string[];
  enragedSkills: readonly string[];
}

/** Boss 血量到这两个比例时进入第 2、3 阶段（发 phase 事件，并各掉一个道具）。 */
export const BOSS_PHASES = [0.66, 0.33] as const;

export const BOSSES = {
  // 大锹甲：每 8 秒冲锋 1.5 格，撞到作物重咬一口；狂暴：每 10 秒在相邻行召唤 3 只 beetle
  stag: {
    id: 'stag',
    name: 'boss.stag',
    kind: 'mini',
    stage: 10,
    enragedStage: 30,
    hp: PEST.stag.hp,
    enrageHp: 1.1,
    skills: ['charge'],
    enragedSkills: ['summon'],
    chargeEvery: 8,
    chargeDist: 1.5,
    /** 重咬 = 几秒的啃咬量。 */
    chargeBite: 1.5,
    summonEvery: 10,
    summonCount: 3,
  },
  // 巨蜗牛：每 7 秒缩壳 2 秒无敌（缩壳时不动不啃），一路留黏液；狂暴：缩壳时回 8% 血
  ghonga: {
    id: 'ghonga',
    name: 'boss.ghonga',
    kind: 'mini',
    stage: 20,
    enragedStage: 40,
    hp: PEST.ghonga.hp,
    enrageHp: 1.2,
    skills: ['shell', 'slime'],
    enragedSkills: [],
    shellEvery: 7,
    shellTime: 2,
    shellHeal: 0.08,
  },
  // 蝗虫女王：每 6 秒换一行（顺势往前扑 0.4 格），每 9 秒在 3 行各刷 2 只 locust；66%、33% 时全部 5 行各刷 locust
  tiddi: {
    id: 'tiddi',
    name: 'boss.tiddi',
    kind: 'big',
    stage: 50,
    enragedStage: 0,
    hp: PEST.tiddi.hp,
    enrageHp: 1,
    skills: ['shift', 'swarm'],
    enragedSkills: [],
    shiftEvery: 6,
    /** 换行时顺势往前扑几格。 */
    shiftHop: 0.4,
    swarmEvery: 9,
    swarmRows: 3,
    swarmPerRow: 2,
    /** 进阶段时每行刷几只。 */
    phasePerRow: 3,
  },
  // 鼹鼠头领：每 8 秒钻地 2 秒（不可选中，前进 1.5 格），钻出时震晕周围 3×3 作物 1.5 秒；狂暴：钻出时放 2 只 mole
  surang: {
    id: 'surang',
    name: 'boss.surang',
    kind: 'mini',
    stage: 60,
    enragedStage: 80,
    hp: PEST.surang.hp,
    enrageHp: 1.1,
    skills: ['quake'],
    enragedSkills: ['summon'],
    burrowEvery: 8,
    burrowTime: 2,
    burrowDist: 1.5,
    quakeStun: 1.5,
    moles: 2,
  },
  // 霜甲虫王：每 7 秒预警 1.2 秒标 3×3，然后冻住区域内的格子 3 秒；狂暴：每 10 秒冰雹砸一整行（-20% 最大血量）
  pala: {
    id: 'pala',
    name: 'boss.pala',
    kind: 'mini',
    stage: 70,
    enragedStage: 90,
    hp: PEST.pala.hp,
    enrageHp: 1.05,
    skills: ['frostWarn', 'frost'],
    enragedSkills: ['hail'],
    frostEvery: 7,
    frostWarn: 1.2,
    frostTime: 3,
    hailEvery: 10,
    hailDmg: 0.2,
  },
  // 白蚁女王三阶段：①每行放 mite ②钻地 + 震地 ③冰冻区域 + 自身速度 +30%
  deemak: {
    id: 'deemak',
    name: 'boss.deemak',
    kind: 'final',
    stage: 100,
    enragedStage: 0,
    hp: PEST.deemak.hp,
    enrageHp: 1,
    skills: ['spawn', 'quake', 'frostWarn', 'frost'],
    enragedSkills: [],
    miteEvery: 6,
    burrowEvery: 8,
    burrowTime: 2,
    burrowDist: 1,
    quakeStun: 1.5,
    frostEvery: 7,
    frostWarn: 1.2,
    frostTime: 3,
    haste: 0.3,
  },
} as const satisfies Record<BossId, BossInfo & Record<string, unknown>>;

export const isBossId = (id: PestId): id is BossId => PEST[id].boss === true;

/** 第 n 关的 Boss（不是 Boss 关返回 null）。第二次出场是狂暴版。 */
export function bossAt(n: number): { id: BossId; enraged: boolean } | null {
  for (const id of BOSS_IDS) {
    const b: BossInfo = BOSSES[id];
    if (b.stage === n) return { id, enraged: false };
    if (b.enragedStage === n) return { id, enraged: true };
  }
  return null;
}

// ───────────── 掉落道具 ─────────────

export const DROPS = [
  'bucket',
  'khaad',
  'spray',
  'scare',
  'rain',
  'thanda',
  'dawa',
  'golden',
] as const;
export type DropId = (typeof DROPS)[number];

/** 每段（band 0–9）的掉落池。 */
export const BAND_DROPS: readonly (readonly DropId[])[] = [
  ['bucket', 'khaad'],
  ['bucket', 'khaad', 'thanda'],
  ['bucket', 'spray', 'thanda'],
  ['khaad', 'spray', 'scare'],
  ['bucket', 'spray', 'scare', 'dawa'],
  ['bucket', 'rain', 'thanda'],
  ['rain', 'scare', 'khaad'],
  ['spray', 'rain', 'scare'],
  ['golden', 'thanda', 'rain', 'dawa'],
  DROPS,
];
/** 打死一只普通害虫的基础掉率（DropMeter 连续没掉会涨）；larva/mite/繁殖出来的蚜虫按 DROP_MINION 折算。 */
export const DROP_RATE = 0.06;
export const DROP_MINION = 0.3;
/** 场上最多几个、停几秒（点一下马上捡，不点到时自己飞进道具包）。 */
export const DROP_MAX = 3;
export const DROP_TIME = 3;
/** 捡到就直接入账、不进道具包也没有冷却的道具。 */
export const INSTANT: ReadonlySet<DropId> = new Set<DropId>(['bucket']);
/**
 * 用完一个后这种道具的冷却秒数：威力越大越长，后面的段威力涨、冷却也跟着涨，最长 20 秒。
 */
const COOLDOWN: Record<DropId, number> = {
  bucket: 0,
  rain: 9,
  scare: 10,
  khaad: 11,
  spray: 12,
  thanda: 13,
  dawa: 16,
  golden: 18,
};
export const cooldownOf = (type: DropId, band: number) =>
  COOLDOWN[type] ? Math.min(ITEM_CD_MAX, COOLDOWN[type] + 0.4 * band) : 0;

/** 各道具的数值；band = 第几段（0–9）。 */
export const DROP_FX = {
  /** 水桶给的水：60 → 150。 */
  bucket: (band: number) => 60 + 10 * band,
  /** 肥料：出手加快的比例和持续秒数。 */
  khaadBoost: 0.5,
  khaadTime: 6,
  /** 喷雾伤害（× 当前血量单位）。 */
  spray: (band: number) => 1.5 + 0.15 * band,
  /** 稻草人：推回几格、减速多少、几秒（Boss 推不动，减速减半）。 */
  scarePush: 1.5,
  scareSlow: 0.5,
  scareTime: 3,
  /** 雨云：给的水和回血比例。 */
  rain: (band: number) => 40 + 5 * band,
  rainHeal: 0.3,
  /** 冰露冻几秒：2 → 3（Boss 减半）。 */
  thanda: (band: number) => 2 + band / 9,
} as const;

// ───────────── 陷阱 ─────────────

export const TRAPS = ['weed', 'hail', 'wind', 'frost', 'hole'] as const;
export type TrapKind = (typeof TRAPS)[number];

/** 每段（band 0–9）会出的陷阱。 */
export const BAND_TRAPS: readonly (readonly TrapKind[])[] = [
  [],
  ['weed'],
  ['hail'],
  ['wind'],
  ['weed', 'hail'],
  ['frost'],
  ['hole'],
  ['frost', 'weed'],
  ['hail', 'hole'],
  ['weed', 'frost', 'hole'],
];
/** 波次进行中大约每几秒出一个陷阱（实际在 ±TRAP_JITTER 秒内随机）、同时最多几个。 */
export const TRAP_EVERY = 14;
export const TRAP_JITTER = 3;
export const TRAP_MAX = 2;
export const TRAP_FX = {
  weedTaps: 2,
  weedTime: 15,
  hailWarn: 1.5,
  hailDmg: 0.25,
  windLock: 3,
  frostWarn: 1.5,
  frostCells: 2,
  frostTime: 4,
  holeTaps: 3,
  holeTime: 12,
  /** 地洞每秒掉的最大血量比例。 */
  holeDps: 0.04,
} as const;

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
