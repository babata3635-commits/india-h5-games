/**
 * 100 关版的“路上的东西”（纯逻辑定义，不依赖 Phaser）：道具、陷阱、小怪、Boss 扔出来的东西。
 *
 * 一章 = 10 关，一共 10 章。前 5 章是「印度公路」，第 51 关起是「风暴之夜」（新画风、新道具、新陷阱、新小怪）。
 * 每章最后一关是 Boss（第 50 关大 Boss，第 100 关最终 Boss）。章节表见 CHAPTERS。
 *
 * 坐标同 race.ts：z = 沿路米数，x = 半路宽为单位。东西的 vx 是米/秒（横向），vz 是米/秒（沿路，负 = 迎面开来）。
 */
import type { Zone } from './track';

/** 道具：碰到就自动生效。 */
export type PickKind =
  | 'chai' // 一杯茶：氮气 +半格
  | 'helmet' // 头盔：护盾 +1
  | 'mirchi' // 辣椒：3 秒冲撞（撞开车流、撞翻飞车党，自己不吃亏）
  | 'patakha' // 鞭炮：炸晕前面最近的一个对手 / 小怪
  | 'battery' // 第二段：电池，氮气 +1 格
  | 'bubble' // 第二段：泡泡盾，护盾 +1 并无敌 1 秒
  | 'rocket' // 第二段：火箭冲刺，4 秒超速冲撞
  | 'bijli'; // 第二段：闪电，劈晕前面最近的两个

/** 陷阱（关卡开始就摆在路上）和 Boss 招式扔出来的东西。 */
export type TrapKind =
  | 'pothole' // 坑：颠一下
  | 'breaker' // 减速带：太快（>108 km/h）压过去会颠
  | 'cones' // 施工路锥 + 路障，封一条道：撞上算事故
  | 'manhole' // 没盖的井：颠一下
  | 'sand' // 沙堆：减速
  | 'puddle' // 水坑：溅一脸，看不清 + 减速
  | 'gravel' // 碎石：打滑
  | 'oil' // 油污：打滑
  | 'rockfall' // 落石：靠近时先出影子，1.2 秒后石头落下
  | 'rock' // 落下来的石头（事故）
  | 'nails' // 钉子带：扎胎，晃一下 + 掉速
  | 'ice' // 冰面：打滑
  | 'drift' // 雪堆：减速
  | 'cracker' // 地上的烟花：每 2.4 秒喷一次，喷的时候撞上算事故
  | 'laser' // 激光门：一开一关
  | 'hay' // Boss：干草捆（颠 + 掉速）
  | 'coconut' // Boss：往后滚的椰子（事故）
  | 'barrel' // Boss：往后滚的油桶（事故）
  | 'snowball' // Boss：往后滚的雪球（事故）
  | 'blast'; // Boss：落地的烟花炮弹（先出红圈，炸的那一下算事故）

/**
 * 小怪：各有各的行为（见 race.ts stepThings）。
 * 按美术规范 v2，不画牛、猴、蛇、象和宗教符号：横穿的动物用山羊、孔雀、绵羊。
 */
export type EnemyKind =
  | 'goat' // 山羊：一小群慢慢横穿马路，走到一半可能停下来。只能躲，撞了算自己事故
  | 'peacock' // 孔雀：站在路边，摩托一靠近就扑腾着窜过马路
  | 'camel' // 骆驼：在一条道里慢慢往前走，左右晃
  | 'goon' // 飞车党：挡你的道、贴到旁边会侧身撞你；从后面撞上去能把他撞翻，掉道具
  | 'wrongway' // 逆行的小摩托：迎面开过来，按喇叭闪灯。只有冲撞 / 鞭炮能放倒
  | 'sheep' // 绵羊群：慢慢横穿（雪山）
  | 'baraat' // 迎亲马队：骑马的新郎带着乐手横穿马路
  | 'drone'; // 无人机：飞在你前面往路上扔路锥（先出红圈），鞭炮 / 冲撞能打下来

export type ThingKind = PickKind | TrapKind | EnemyKind;

/** 碰到之后怎样。 */
export type Effect = 'pickup' | 'crash' | 'bump' | 'slow' | 'slide' | 'splash' | 'jump' | 'none';

export interface ThingDef {
  cat: 'pickup' | 'trap' | 'enemy' | 'shot';
  /** 碰撞宽 / 长（米）。 */
  w: number;
  len: number;
  effect: Effect;
  /** AI 和机器人要不要躲（道具不躲、减速带不用躲）。 */
  avoid: boolean;
  /** 能不能被冲撞 / 鞭炮放倒（放倒会掉道具）。 */
  knock?: boolean;
  /** 只在第二段（sadak2 图集）。 */
  part2?: boolean;
}

export const THINGS: Record<ThingKind, ThingDef> = {
  chai: { cat: 'pickup', w: 1.4, len: 1.6, effect: 'pickup', avoid: false },
  helmet: { cat: 'pickup', w: 1.4, len: 1.6, effect: 'pickup', avoid: false },
  mirchi: { cat: 'pickup', w: 1.4, len: 1.6, effect: 'pickup', avoid: false },
  patakha: { cat: 'pickup', w: 1.4, len: 1.6, effect: 'pickup', avoid: false },
  battery: { cat: 'pickup', w: 1.4, len: 1.6, effect: 'pickup', avoid: false, part2: true },
  bubble: { cat: 'pickup', w: 1.4, len: 1.6, effect: 'pickup', avoid: false, part2: true },
  rocket: { cat: 'pickup', w: 1.4, len: 1.6, effect: 'pickup', avoid: false, part2: true },
  bijli: { cat: 'pickup', w: 1.4, len: 1.6, effect: 'pickup', avoid: false, part2: true },

  pothole: { cat: 'trap', w: 1.5, len: 1.4, effect: 'bump', avoid: true },
  breaker: { cat: 'trap', w: 99, len: 1, effect: 'jump', avoid: false },
  cones: { cat: 'trap', w: 2.6, len: 2, effect: 'crash', avoid: true },
  manhole: { cat: 'trap', w: 1.3, len: 1.3, effect: 'bump', avoid: true },
  sand: { cat: 'trap', w: 2.6, len: 5, effect: 'slow', avoid: true },
  puddle: { cat: 'trap', w: 2.6, len: 4, effect: 'splash', avoid: true },
  gravel: { cat: 'trap', w: 2.4, len: 4, effect: 'slide', avoid: true },
  oil: { cat: 'trap', w: 2.2, len: 3.5, effect: 'slide', avoid: true },
  rockfall: { cat: 'trap', w: 2, len: 2, effect: 'crash', avoid: true },
  rock: { cat: 'shot', w: 2, len: 2, effect: 'crash', avoid: true },
  nails: { cat: 'trap', w: 2.6, len: 1, effect: 'bump', avoid: true, part2: true },
  ice: { cat: 'trap', w: 2.8, len: 6, effect: 'slide', avoid: true, part2: true },
  drift: { cat: 'trap', w: 2.6, len: 4, effect: 'slow', avoid: true, part2: true },
  cracker: { cat: 'trap', w: 1.6, len: 1.6, effect: 'crash', avoid: true, part2: true },
  laser: { cat: 'trap', w: 3.4, len: 0.8, effect: 'crash', avoid: true, part2: true },
  hay: { cat: 'shot', w: 1.6, len: 1.6, effect: 'bump', avoid: true },
  coconut: { cat: 'shot', w: 1, len: 1, effect: 'crash', avoid: true },
  barrel: { cat: 'shot', w: 1.3, len: 1.3, effect: 'crash', avoid: true },
  snowball: { cat: 'shot', w: 1.4, len: 1.4, effect: 'crash', avoid: true, part2: true },
  blast: { cat: 'shot', w: 2.6, len: 2.6, effect: 'crash', avoid: true, part2: true },

  goat: { cat: 'enemy', w: 2.4, len: 1.4, effect: 'crash', avoid: true },
  peacock: { cat: 'enemy', w: 0.9, len: 0.9, effect: 'bump', avoid: true },
  camel: { cat: 'enemy', w: 1.4, len: 3, effect: 'crash', avoid: true },
  goon: { cat: 'enemy', w: 0.8, len: 2.1, effect: 'bump', avoid: true, knock: true },
  wrongway: { cat: 'enemy', w: 0.9, len: 2, effect: 'crash', avoid: true, knock: true },
  sheep: { cat: 'enemy', w: 2.6, len: 1.6, effect: 'crash', avoid: true, part2: true },
  baraat: { cat: 'enemy', w: 3, len: 1.8, effect: 'crash', avoid: true, part2: true },
  drone: { cat: 'enemy', w: 1.2, len: 1.2, effect: 'none', avoid: false, knock: true, part2: true },
};

// ———————————————————————————— Boss

export type BossId =
  | 'toofan'
  | 'bijli'
  | 'sher'
  | 'guru'
  | 'dhoom'
  | 'barish'
  | 'saaya'
  | 'barf'
  | 'patakha'
  | 'sultan';

/**
 * Boss 招式：
 * - drop：往自己身后放一个东西（kind），玩家在他身后 10–140 米时才放；
 * - roll：往后扔一个会滚的东西（比路上的车慢，玩家会追上去），带一点左右弹；
 * - rain：在玩家前方的车道上先出影子 / 红圈，warn 秒后落下（rock / blast / laser）；
 * - swipe：并排时先闪一下，再侧身撞过来；
 * - block：玩家在正后方 40 米内时，挡到玩家那条道上；
 * - splash：玩家紧跟在后面时溅他一身水（看不清 1.4 秒）；
 * - flash：远光灯晃眼（看不清 1 秒）；
 * - burst：自己开 2 秒氮气。
 */
export type MoveKind = 'drop' | 'roll' | 'rain' | 'swipe' | 'block' | 'splash' | 'flash' | 'burst';
export interface Move {
  m: MoveKind;
  kind?: TrapKind;
  /** 一次放几个（rain 会落在不同车道上）。 */
  n?: number;
}
export interface BossDef {
  id: BossId;
  name: string;
  /** 小 Boss / 第 50 关大 Boss / 第 100 关最终 Boss。 */
  tier: 'mini' | 'big' | 'final';
  /** 碰撞尺寸（米）。大 Boss 是油罐车。 */
  w: number;
  len: number;
  /** 两招之间隔几秒（会随关卡缩短一点）。 */
  cd: number;
  /** 各阶段的招式（按 Boss 跑过的赛程平均分阶段），轮着放。 */
  phases: Move[][];
}

export const BOSSES: Record<BossId, BossDef> = {
  toofan: {
    id: 'toofan',
    name: 'Toofan Singh',
    tier: 'mini',
    w: 0.9,
    len: 2.3,
    cd: 3.4,
    phases: [[{ m: 'drop', kind: 'hay' }, { m: 'burst' }, { m: 'drop', kind: 'hay' }]],
  },
  bijli: {
    id: 'bijli',
    name: 'Bijli Rani',
    tier: 'mini',
    w: 0.8,
    len: 2.2,
    cd: 2.8,
    phases: [[{ m: 'swipe' }, { m: 'burst' }, { m: 'drop', kind: 'oil' }]],
  },
  sher: {
    id: 'sher',
    name: 'Sher Khan',
    tier: 'mini',
    w: 0.9,
    len: 2.3,
    cd: 3,
    phases: [
      [{ m: 'roll', kind: 'coconut', n: 2 }, { m: 'swipe' }, { m: 'roll', kind: 'coconut' }],
    ],
  },
  guru: {
    id: 'guru',
    name: 'Ghat Guru',
    tier: 'mini',
    w: 0.9,
    len: 2.3,
    cd: 3.2,
    phases: [
      [{ m: 'rain', kind: 'rock', n: 1 }, { m: 'block' }, { m: 'rain', kind: 'rock', n: 2 }],
    ],
  },
  dhoom: {
    id: 'dhoom',
    name: 'Dhoom Dev',
    tier: 'big',
    w: 3,
    len: 11,
    cd: 2.6,
    phases: [
      [{ m: 'roll', kind: 'barrel', n: 2 }, { m: 'block' }, { m: 'roll', kind: 'barrel' }],
      [
        { m: 'drop', kind: 'oil', n: 2 },
        { m: 'roll', kind: 'barrel', n: 2 },
        { m: 'block' },
        { m: 'burst' },
      ],
    ],
  },
  barish: {
    id: 'barish',
    name: 'Barish Baba',
    tier: 'mini',
    w: 0.9,
    len: 2.3,
    cd: 2.8,
    phases: [[{ m: 'splash' }, { m: 'drop', kind: 'puddle', n: 2 }, { m: 'burst' }]],
  },
  saaya: {
    id: 'saaya',
    name: 'Kaala Saaya',
    tier: 'mini',
    w: 0.9,
    len: 2.3,
    cd: 2.7,
    phases: [[{ m: 'drop', kind: 'nails', n: 2 }, { m: 'flash' }, { m: 'swipe' }]],
  },
  barf: {
    id: 'barf',
    name: 'Barf Begum',
    tier: 'mini',
    w: 0.9,
    len: 2.3,
    cd: 2.7,
    phases: [[{ m: 'roll', kind: 'snowball', n: 2 }, { m: 'drop', kind: 'ice' }, { m: 'block' }]],
  },
  patakha: {
    id: 'patakha',
    name: 'Patakha Prince',
    tier: 'mini',
    w: 0.9,
    len: 2.3,
    cd: 2.6,
    phases: [
      [{ m: 'rain', kind: 'blast', n: 2 }, { m: 'burst' }, { m: 'rain', kind: 'blast', n: 1 }],
    ],
  },
  sultan: {
    id: 'sultan',
    name: 'Sultan Speed',
    tier: 'final',
    w: 1,
    len: 2.5,
    cd: 2.4,
    phases: [
      [{ m: 'rain', kind: 'laser', n: 1 }, { m: 'swipe' }, { m: 'drop', kind: 'oil' }],
      [{ m: 'rain', kind: 'blast', n: 2 }, { m: 'flash' }, { m: 'roll', kind: 'barrel', n: 2 }],
      [
        { m: 'rain', kind: 'laser', n: 2 },
        { m: 'roll', kind: 'snowball', n: 2 },
        { m: 'block' },
        { m: 'rain', kind: 'blast', n: 2 },
        { m: 'burst' },
      ],
    ],
  },
};

// ———————————————————————————— 章节

export interface Chapter {
  /** 1–10。 */
  idx: number;
  zone: Zone;
  lanes: number;
  /** 1 = 印度公路，2 = 风暴之夜。 */
  part: 1 | 2;
  /** 这一章路上摆的陷阱（权重）。 */
  traps: [TrapKind, number][];
  /** 这一章的小怪（权重）。 */
  enemies: [EnemyKind, number][];
  /** 路上的道具和小怪掉的道具（权重）。 */
  picks: [PickKind, number][];
  boss: BossId;
}

export const CHAPTERS: Chapter[] = [
  {
    idx: 1,
    zone: 'fields',
    lanes: 3,
    part: 1,
    traps: [
      ['pothole', 3],
      ['breaker', 2],
    ],
    enemies: [['goat', 1]],
    picks: [
      ['chai', 3],
      ['helmet', 2],
    ],
    boss: 'toofan',
  },
  {
    idx: 2,
    zone: 'city',
    lanes: 4,
    part: 1,
    traps: [
      ['cones', 3],
      ['manhole', 3],
      ['pothole', 2],
    ],
    enemies: [
      ['goon', 3],
      ['goat', 1],
    ],
    picks: [
      ['chai', 3],
      ['helmet', 2],
      ['mirchi', 2],
    ],
    boss: 'bijli',
  },
  {
    idx: 3,
    zone: 'coast',
    lanes: 3,
    part: 1,
    traps: [
      ['sand', 3],
      ['puddle', 3],
      ['pothole', 1],
    ],
    enemies: [
      ['wrongway', 2],
      ['goon', 2],
    ],
    picks: [
      ['chai', 3],
      ['helmet', 2],
      ['mirchi', 2],
      ['patakha', 1],
    ],
    boss: 'sher',
  },
  {
    idx: 4,
    zone: 'ghat',
    lanes: 2,
    part: 1,
    traps: [
      ['rockfall', 3],
      ['gravel', 3],
      ['pothole', 1],
    ],
    enemies: [
      ['peacock', 3],
      ['wrongway', 1],
    ],
    picks: [
      ['chai', 3],
      ['helmet', 2],
      ['mirchi', 1],
      ['patakha', 2],
    ],
    boss: 'guru',
  },
  {
    idx: 5,
    zone: 'desert',
    lanes: 4,
    part: 1,
    traps: [
      ['sand', 3],
      ['oil', 3],
      ['breaker', 1],
    ],
    enemies: [
      ['camel', 3],
      ['goon', 2],
      ['goat', 1],
    ],
    picks: [
      ['chai', 3],
      ['helmet', 2],
      ['mirchi', 2],
      ['patakha', 2],
    ],
    boss: 'dhoom',
  },
  {
    idx: 6,
    zone: 'monsoon',
    lanes: 3,
    part: 2,
    traps: [
      ['puddle', 4],
      ['pothole', 2],
      ['manhole', 2],
    ],
    enemies: [
      ['goon', 2],
      ['wrongway', 2],
      ['goat', 1],
    ],
    picks: [
      ['battery', 3],
      ['bubble', 2],
      ['rocket', 2],
    ],
    boss: 'barish',
  },
  {
    idx: 7,
    zone: 'night',
    lanes: 3,
    part: 2,
    traps: [
      ['nails', 3],
      ['pothole', 2],
      ['cones', 2],
    ],
    enemies: [
      ['goon', 3],
      ['wrongway', 2],
    ],
    picks: [
      ['battery', 3],
      ['bubble', 2],
      ['rocket', 2],
      ['bijli', 2],
    ],
    boss: 'saaya',
  },
  {
    idx: 8,
    zone: 'snow',
    lanes: 3,
    part: 2,
    traps: [
      ['ice', 3],
      ['drift', 2],
      ['rockfall', 2],
    ],
    enemies: [
      ['sheep', 3],
      ['peacock', 1],
    ],
    picks: [
      ['battery', 3],
      ['bubble', 2],
      ['rocket', 1],
      ['bijli', 2],
    ],
    boss: 'barf',
  },
  {
    idx: 9,
    zone: 'diwali',
    lanes: 4,
    part: 2,
    traps: [
      ['cracker', 3],
      ['cones', 2],
      ['nails', 1],
    ],
    enemies: [
      ['baraat', 2],
      ['goon', 2],
      ['drone', 1],
    ],
    picks: [
      ['battery', 3],
      ['bubble', 2],
      ['rocket', 2],
      ['bijli', 2],
    ],
    boss: 'patakha',
  },
  {
    idx: 10,
    zone: 'neon',
    lanes: 4,
    part: 2,
    traps: [
      ['laser', 3],
      ['oil', 2],
      ['nails', 1],
    ],
    enemies: [
      ['drone', 3],
      ['goon', 2],
      ['wrongway', 1],
    ],
    picks: [
      ['battery', 3],
      ['bubble', 2],
      ['rocket', 2],
      ['bijli', 2],
    ],
    boss: 'sultan',
  },
];

export const STAGES_PER_CHAPTER = 10;
export function chapterOf(n: number): Chapter {
  const i = Math.min(CHAPTERS.length, Math.max(1, Math.ceil(n / STAGES_PER_CHAPTER)));
  return CHAPTERS[i - 1]!;
}

/**
 * 道具不是捡到就用：捡到的放进背包攒着（每种最多 INV_MAX 个），玩家自己点着用。
 * 用一次进入冷却，威力越大冷却越长（秒，最长 20 秒，用户 12-28 定）。
 */
export const INV_MAX = 9;
export const COOLDOWN: Record<PickKind, number> = {
  chai: 5,
  helmet: 10,
  patakha: 8,
  mirchi: 12,
  battery: 7,
  bubble: 13,
  bijli: 15,
  rocket: 20,
};

/** 道具效果的数值。 */
export const PICK = {
  chaiNitro: 0.5,
  batteryNitro: 1,
  /** 冲撞秒数和极速倍数（相对 VMAX）。 */
  mirchi: { time: 3, cap: 1.12 },
  rocket: { time: 4, cap: 1.45 },
  /** 鞭炮 / 闪电：打多远、打几个、被打中的晕几秒。 */
  patakha: { range: 90, n: 1 },
  bijli: { range: 130, n: 2 },
  zapStun: 1.3,
  bubbleInvuln: 1,
} as const;
