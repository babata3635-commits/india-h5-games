import { ITEM_CD_MAX } from '../../../_kit/src/td';
/**
 * Qila Guard 的数值表：6 种武器 × 7 级形态；13 种小怪 + 分身 + 6 个 Boss；9 种掉落道具；6 种陷阱。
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
  'digger',
  'kite',
  'bomber',
  'thief',
  'fogger',
  'dholak',
  'decoy',
  'boss',
] as const;
export type EnemyId = (typeof ENEMIES)[number];

export interface EnemyDef {
  /** 血量（× 关卡血量单位）。Boss 还要再乘 BOSSES[id].hp。 */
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
  /** 属于第几章的怪（第一章的怪在第二章照样出现）。 */
  chapter: 1 | 2;
  /** Boss（具体是哪个看 Enemy.boss / BOSSES）。 */
  boss?: true;
  /** 飞行：cannon、venom 打不到，archer 伤害 ×KITE_ARCHER，冰冻无效（减速有效）。 */
  flying?: true;
  /** 只会被技能召唤出来，不进关卡主题（decoy）。 */
  summoned?: true;
}

/**
 * 每种怪的行为（数值在下面的常量里）：
 * grunt 普通步兵｜runner 每 3 秒冲刺 1 秒｜swarm 成群、血少｜brute 减速/冰冻减半｜
 * shield 盾挡下 guard 次单体直射｜splitter 死后碎成 3 只 swarm｜healer 给附近同伴回血｜
 * digger 走一段钻地一段（地下打不到）｜kite 飞行｜bomber 死时炸晕一件武器｜
 * thief 漏过去不扣心但偷金币｜fogger 周期放雾遮住同伴｜dholak 光环让同伴加速｜
 * decoy 雾术师的分身｜boss 见 BOSSES。
 */
export const ENEMY: Record<EnemyId, EnemyDef> = {
  grunt: { hp: 1, speed: 0.06, armor: 0, coin: 4, cost: 1, from: 1, gap: 0.77, chapter: 1 },
  runner: { hp: 0.5, speed: 0.096, armor: 0, coin: 3, cost: 0.8, from: 3, gap: 0.51, chapter: 1 },
  swarm: { hp: 0.22, speed: 0.084, armor: 0, coin: 1, cost: 0.28, from: 6, gap: 0.19, chapter: 1 },
  brute: { hp: 4.2, speed: 0.038, armor: 0, coin: 14, cost: 3.4, from: 9, gap: 1.87, chapter: 1 },
  shield: { hp: 1.5, speed: 0.05, armor: 0, coin: 8, cost: 2.1, from: 14, gap: 1.1, chapter: 1 },
  splitter: {
    hp: 1.8,
    speed: 0.054,
    armor: 0,
    coin: 6,
    cost: 2.4,
    from: 20,
    gap: 1.19,
    chapter: 1,
  },
  healer: { hp: 1.5, speed: 0.054, armor: 0, coin: 9, cost: 2.4, from: 27, gap: 1.7, chapter: 1 },
  digger: { hp: 1.3, speed: 0.05, armor: 0, coin: 7, cost: 2.2, from: 33, gap: 1.3, chapter: 1 },
  kite: {
    hp: 0.64,
    speed: 0.064,
    armor: 0,
    coin: 6,
    cost: 1.7,
    from: 51,
    gap: 0.9,
    chapter: 2,
    flying: true,
  },
  bomber: { hp: 1.2, speed: 0.055, armor: 0, coin: 7, cost: 2.1, from: 54, gap: 1.2, chapter: 2 },
  thief: { hp: 0.6, speed: 0.11, armor: 0, coin: 10, cost: 1.3, from: 57, gap: 1.4, chapter: 2 },
  fogger: { hp: 1.4, speed: 0.05, armor: 0, coin: 9, cost: 2.6, from: 63, gap: 2.2, chapter: 2 },
  dholak: { hp: 1.6, speed: 0.05, armor: 0, coin: 9, cost: 2.5, from: 72, gap: 2, chapter: 2 },
  decoy: {
    hp: 3,
    speed: 0.04,
    armor: 0,
    coin: 2,
    cost: 2,
    from: 60,
    gap: 1,
    chapter: 2,
    summoned: true,
  },
  boss: {
    hp: 20,
    speed: 0.025,
    armor: 0.06,
    coin: 60,
    cost: 28,
    from: 10,
    gap: 2.55,
    chapter: 1,
    boss: true,
  },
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
/** 碎片从陶罐身后这么远的地方滚出来（贴着城门打碎时还有时间补刀）。 */
export const SPLIT_BACK = 0.03;

/** runner：每走 DASH_EVERY 秒冲刺 DASH_TIME 秒，冲刺时速度 ×DASH_MULT。 */
export const DASH_EVERY = 3;
export const DASH_TIME = 1;
export const DASH_MULT = 1.7;
/** brute：减速比例和冰冻时间都只吃这么多（Boss 也是）。 */
export const TOUGH_CC = 0.5;
/** shield：盾能挡几下单体直射（按段）。 */
export const guardAt = (band: number) => 3 + Math.min(2, Math.floor(band / 4));
/** digger：地面走 DIG_UP 秒 → 地下走 DIG_DOWN 秒（速度 ×DIG_SPEED，打不到）；过了 DIG_LIMIT 不再钻。 */
export const DIG_UP = 3.2;
export const DIG_DOWN = 1.8;
export const DIG_SPEED = 1.3;
export const DIG_LIMIT = 0.86;
/** kite：archer 对飞行怪的伤害倍率。 */
export const KITE_ARCHER = 1.5;
/** bomber：死时炸晕一件随机武器的秒数。 */
export const BOMB_STUN = 2;
/** thief：走到城门偷走当前金币的比例。 */
export const STEAL_PCT = 0.3;
/** fogger：每 FOG_EVERY 秒给 FOG_RANGE 内的敌人（含自己）罩 FOG_TIME 秒雾。 */
export const FOG_EVERY = 5;
export const FOG_RANGE = 0.08;
export const FOG_TIME = 3;
/** dholak：DHOLAK_RANGE 内的同伴（不含自己）移动 +DHOLAK_HASTE。 */
export const DHOLAK_RANGE = 0.1;
export const DHOLAK_HASTE = 0.3;

// ───────────── Boss ─────────────

export const BOSS_IDS = ['ret', 'pathar', 'aandhi', 'kohra', 'garaj', 'ghanghor'] as const;
export type BossId = (typeof BOSS_IDS)[number];

export interface BossDef {
  id: BossId;
  /** i18n key（界面的文案表里要有）。 */
  name: string;
  chapter: 1 | 2;
  kind: 'mini' | 'big' | 'final';
  /** 第一次出场的关。 */
  stage: number;
  /** 狂暴版出场的关（多一招、血 ×ENRAGE_HP）。 */
  enragedStage?: number;
  /** 血量倍率（× ENEMY.boss.hp × 关卡血量单位）。 */
  hp: number;
  /** 速度倍率（× ENEMY.boss.speed）。 */
  speed: number;
  /** 血量每掉 1/3 进一个阶段（phase 事件）。 */
  phases?: true;
  /** 技能参数（秒 / 比例），名字和 skill 事件的 skill 对应。 */
  skill: Readonly<Record<string, number>>;
}

/** 狂暴版的血量倍率。 */
export const ENRAGE_HP = 1.2;

export const BOSSES: Record<BossId, BossDef> = {
  // 沙王：吼一声震晕一件武器；狂暴：召唤 swarm
  ret: {
    id: 'ret',
    name: 'qila.boss.ret',
    chapter: 1,
    kind: 'mini',
    stage: 10,
    enragedStage: 30,
    hp: 1.3,
    speed: 1,
    skill: { roarEvery: ROAR_EVERY, roarStun: ROAR_STUN, summonEvery: 9, summonCount: 4 },
  },
  // 石鼓巨人：跺脚让全场敌人加速；狂暴：石化减伤
  pathar: {
    id: 'pathar',
    name: 'qila.boss.pathar',
    chapter: 1,
    kind: 'mini',
    stage: 20,
    enragedStage: 40,
    hp: 1.15,
    speed: 1,
    skill: {
      stompEvery: 6,
      stompHaste: 0.4,
      stompTime: 2,
      hardenEvery: 10,
      hardenTime: 2.5,
      hardenCut: 0.7,
    },
  },
  // 沙暴战车（大 Boss）：吼；66% / 33% 血各来一次沙暴（震晕一整排）+ 入口刷 runner
  aandhi: {
    id: 'aandhi',
    name: 'qila.boss.aandhi',
    chapter: 1,
    kind: 'big',
    stage: 50,
    hp: 3.8,
    speed: 0.8,
    phases: true,
    skill: { roarEvery: 8, roarStun: ROAR_STUN, stormStun: 3, stormRunners: 5 },
  },
  // 雾术师：向前瞬移并放雾；狂暴：瞬移时留下分身
  kohra: {
    id: 'kohra',
    name: 'qila.boss.kohra',
    chapter: 2,
    kind: 'mini',
    stage: 60,
    enragedStage: 80,
    hp: 1.1,
    speed: 0.9,
    skill: {
      blinkEvery: 9,
      blinkDist: 0.06,
      fogRange: FOG_RANGE,
      fogTime: 3,
      decoys: 2,
      decoyHp: 0.15,
    },
  },
  // 雷鸣石像：预警后雷劈两格；狂暴：下雨给全场敌人回血
  garaj: {
    id: 'garaj',
    name: 'qila.boss.garaj',
    chapter: 2,
    kind: 'mini',
    stage: 70,
    enragedStage: 90,
    hp: 1.5,
    speed: 1,
    skill: {
      thunderEvery: 7,
      thunderWarn: 1.2,
      thunderSlots: 2,
      thunderStun: 2.5,
      rainEvery: 10,
      rainHeal: 0.08,
    },
  },
  // 最终 Boss：三阶段（吼 + 召唤 → 放雾 + 瞬移 → 雷劈 + 加速）
  ghanghor: {
    id: 'ghanghor',
    name: 'qila.boss.ghanghor',
    chapter: 2,
    kind: 'final',
    stage: 100,
    hp: 2.6,
    speed: 0.72,
    phases: true,
    skill: {
      roarEvery: 7,
      roarStun: ROAR_STUN,
      summonEvery: 10,
      summonGrunts: 2,
      summonShields: 1,
      blinkEvery: 8,
      blinkDist: 0.05,
      fogRange: FOG_RANGE,
      fogTime: 3,
      thunderEvery: 6,
      thunderWarn: 1.2,
      thunderSlots: 2,
      thunderStun: 2.5,
      rush: 0.3,
    },
  },
};

/** 第 n 关的 Boss（不是 Boss 关返回 null）。 */
export function bossAt(n: number): { id: BossId; enraged: boolean } | null {
  for (const id of BOSS_IDS) {
    const b = BOSSES[id];
    if (b.stage === n) return { id, enraged: false };
    if (b.enragedStage === n) return { id, enraged: true };
  }
  return null;
}

// ───────────── 掉落道具 ─────────────

export const DROPS = [
  'pouch',
  'josh',
  'chill',
  'patakha',
  'bijli',
  'dawa',
  'bori',
  'magnet',
  'scroll',
] as const;
export type DropId = (typeof DROPS)[number];

/** 每段（band 0–9）的掉落池。 */
export const BAND_DROPS: readonly (readonly DropId[])[] = [
  ['pouch', 'josh'],
  ['pouch', 'josh', 'chill'],
  ['pouch', 'chill', 'patakha'],
  ['josh', 'patakha', 'bori'],
  ['pouch', 'patakha', 'bori', 'dawa'],
  ['pouch', 'bijli', 'chill'],
  ['bijli', 'magnet', 'josh'],
  ['patakha', 'magnet', 'bori'],
  ['bijli', 'scroll', 'chill', 'dawa'],
  DROPS,
];

/** 打死一只怪掉道具的基础概率（DropMeter 连续不掉会加）。 */
export const DROP_RATE = 0.06;
/** 掉落权重：小东西不容易掉，大块头容易掉。没写的是 1。 */
export const DROP_WEIGHT: Partial<Record<EnemyId, number>> = { swarm: 0.35, decoy: 0, brute: 2 };
/** 从掉落池里抽道具的权重：金币、回心和升级最值钱（bot 实测），出得少一些。没写的是 1。 */
export const DROP_PICK: Partial<Record<DropId, number>> = { pouch: 0.7, dawa: 0.4, scroll: 0.35 };
/** 道具在场上停几秒（点一下马上捡，不点到时自己飞进道具包）、同时最多几个。 */
export const DROP_LIFE = 3;
export const DROP_MAX = 3;

/** 捡到就直接入账、不进道具包也没有冷却的道具。 */
export const INSTANT: ReadonlySet<DropId> = new Set<DropId>(['pouch']);
/**
 * 用完一个后这种道具的冷却秒数：威力越大越长，后面的段威力涨、冷却也跟着涨，最长 20 秒。
 */
const COOLDOWN: Record<DropId, number> = {
  pouch: 0,
  magnet: 8,
  josh: 10,
  bori: 11,
  chill: 12,
  patakha: 12,
  bijli: 14,
  dawa: 16,
  scroll: 18,
};
export const cooldownOf = (type: DropId, band: number) =>
  COOLDOWN[type] ? Math.min(ITEM_CD_MAX, COOLDOWN[type] + 0.4 * band) : 0;

/** 各道具的效果数值，band = 第几段（0–9）。 */
export const DROP_FX = {
  /** pouch：金币 = 当前召唤价 × 这个倍数（0.8 → 1.5）。 */
  pouchMult: (band: number) => 0.8 + (0.7 * band) / 9,
  /** josh：全部武器攻速加成（0.4 → 0.8），持续 joshTime 秒。 */
  joshHaste: (band: number) => 0.4 + (0.4 * band) / 9,
  joshTime: 6,
  /** chill：冻住全场的秒数（2 → 3），Boss / brute 减半，飞行怪改成强减速。 */
  chillTime: (band: number) => 2 + band / 9,
  chillSlow: 0.6,
  /** patakha：炸最前面敌人周围 patakhaRadius 内的一团，伤害 = hpUnit × 这个倍数。 */
  patakhaDmg: (band: number) => 2 + 0.2 * band,
  patakhaRadius: 0.08,
  /** bijli：连锁打最前面 bijliChain 个，每个伤害 = hpUnit × 这个倍数。 */
  bijliDmg: (band: number) => 1.5 + 0.15 * band,
  bijliChain: 8,
  /** bori：沙袋放在最前面敌人前方 boriAhead 处，堵 boriTime 秒。 */
  boriAhead: 0.03,
  boriTime: 4,
  /** magnet：magnetTime 秒内击杀金币 ×magnetMult。 */
  magnetTime: 10,
  magnetMult: 2,
} as const;

// ───────────── 陷阱 ─────────────

export const TRAPS = ['net', 'rock', 'storm', 'bolt', 'fog', 'mud'] as const;
export type TrapKind = (typeof TRAPS)[number];

/** 每段（band 0–9）会出的陷阱。 */
export const BAND_TRAPS: readonly (readonly TrapKind[])[] = [
  [],
  ['net'],
  ['rock'],
  ['storm'],
  ['net', 'rock'],
  ['bolt'],
  ['fog'],
  ['mud', 'net'],
  ['bolt', 'rock'],
  ['storm', 'bolt', 'fog'],
];

/** 波次进行中平均每隔这么多秒出一个陷阱（实际在 ±TRAP_JITTER 里随机），同时最多 TRAP_MAX 个。 */
export const TRAP_EVERY = 14;
export const TRAP_JITTER = 3;
export const TRAP_MAX = 2;
/** 第 1 关、每段第一关（11、21…）的第一波不出陷阱；前 TRAP_INTRO 关（新手期）每关第一波都不出。 */
export const TRAP_INTRO = 30;

export const TRAP_FX = {
  /** net：罩住一件武器（不能开火、不能拖、不能拆），点 netTaps 下或 netTime 秒解开。 */
  netTaps: 2,
  netTime: 6,
  /** rock：占住一个空炮位，点 rockTaps 下或 rockTime 秒消失；没有空位时砸晕一件武器 rockStun 秒。 */
  rockTaps: 3,
  rockTime: 12,
  rockStun: 2,
  /** storm：预警 stormWarn 秒标一整排，之后这排的武器攻速 ×(1 - stormSlow)，持续 stormTime 秒。 */
  stormWarn: 1.5,
  stormSlow: 0.5,
  stormTime: 5,
  /** bolt：预警 boltWarn 秒标一个有武器的格子，然后震晕那一格里的武器 boltStun 秒。 */
  boltWarn: 1.5,
  boltStun: 3,
  /** fog：路上一段 fogLen 起雾 fogTime 秒，段内敌人被遮住。 */
  fogLen: 0.16,
  fogTime: 8,
  /** mud：路上一段 mudLen 变滑 mudTime 秒，段内敌人 +mudHaste 速度。 */
  mudLen: 0.2,
  mudTime: 8,
  mudHaste: 0.35,
} as const;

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
