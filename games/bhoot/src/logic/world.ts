/**
 * Bhoot Bhagao 的纯逻辑（不依赖 Phaser）：守墙射击 + 局内肉鸽三选一。
 *
 * 坐标 = 逻辑像素，场地 W×H（720×1280），原点左上，y 向下；墙线 y = WALL_Y，炮车沿墙左右移动。
 * 固定步长 DT = 1/60 秒，逻辑里不用 Math.random：同一关 + 同一串输入（每步的 targetX、何时选哪张卡、
 * 何时放鞭炮）结果永远一样。角度都是 atan2(dy, dx)：-π/2 朝上。
 *
 * 数值：炮的单发伤害 = BASE_DMG × 工坊倍率 × 技能；敌人血量 = REF_DPS × stage.hpScale × “基础火力要打几秒”，
 * 啃墙伤害 = bite × stage.atkScale。hpScale / atkScale 跟着“按正常收益升级工坊”的倍率走（见 stage.ts），
 * 所以数字越打越大，手感只看比值。分数不跟这些倍率走（击杀分 + Boss + 过关奖励），方便服务端校验上限。
 *
 * 渲染层：每帧调 step(targetX)，按 id 同步 ghosts / bullets / spits / orbs / clouds / fogs / patakhas /
 * kites / jugnus，再把返回的事件拿去播特效；state === 'pick' 时显示 choices，玩家点了调 choose(i)。
 */
import { makeRng, mixSeed, type Rng } from '../../../_kit/src/td';
import {
  EVOS,
  NUM,
  SKILLS,
  applyCard,
  at,
  drawCards,
  lvOf,
  newBuild,
  type Build,
  type Card,
  type CardId,
  type EvoId,
  type SkillId,
} from './skills';

export const W = 720;
export const H = 1280;
export const DT = 1 / 60;
/** 墙顶：鬼碰到这条线就停下来啃墙。 */
export const WALL_Y = 1060;
/** 炮车中心的 y：在墙线后面（墙头上），这样贴着墙啃的鬼也在炮口上方、打得到。 */
export const CART_Y = 1136;
/** 炮口相对炮车中心往上多少。 */
export const MUZZLE_UP = 50;
export const CART_MIN = 44;
export const CART_MAX = W - 44;
/** 炮车移动速度上限（px/秒）。 */
export const CART_SPEED = 1500;
export const BASE_DMG = 10;
/** 基础开火间隔（秒）。 */
export const FIRE_EVERY = 0.32;
export const BULLET_SPEED = 1150;
/** 自动微瞄的半角。 */
export const AIM_CONE = (20 * Math.PI) / 180;
/** 参考秒伤（0 级工坊、没技能、全中）。敌人血量以它为单位。 */
export const REF_DPS = BASE_DMG / FIRE_EVERY;
export const WALL_HP = 100;
export const MAX_BOMBS = 9;
/** 鞭炮串：对普通鬼 = 参考秒伤打这么多秒；对 Boss = 最大血量的比例；击退距离。 */
export const BOMB_SEC = 5;
export const BOMB_BOSS_FRAC = 0.06;
export const BOMB_PUSH = 260;
export const INVULN_BOMB = 1;
export const INVULN_REVIVE = 3;
export const REVIVE_WALL = 0.6;
/** 复活时清掉离墙这么近的鬼。 */
export const REVIVE_CLEAR = 300;
/** 盐线画在墙根：贴着墙啃的鬼也踩在上面。 */
export const SALT_Y = WALL_Y - 50;
/** 鼓的冲击波够得着离墙多远的鬼。 */
export const DHOL_REACH = 400;
/** 场上鬼的上限：到了 Boss 就先不召唤。 */
export const GHOST_CAP = 70;
export const BOSS_Y = 250;
export const BOSS_R = { mini: 66, big: 96 } as const;

export type MobKind =
  'chhota' | 'chotli' | 'matka' | 'lamboo' | 'jhaadu' | 'gubbara' | 'lalten' | 'thooki' | 'ullu';
export type GhostKind = MobKind | 'boss';
export type BossArche = 'imli' | 'nani' | 'pehelwan' | 'raja' | 'dhundh';
export type Formation = 'line' | 'vee' | 'column' | 'scatter';
export type SpitKind = 'bubble' | 'pod' | 'pin' | 'bolt';
/** 子弹长相，对应帧 b_mirchi / b_mirchi_big / b_fire / b_ice / b_split / b_seed。 */
export type BulletLook = 'mirchi' | 'big' | 'fire' | 'ice' | 'split' | 'seed';
/** 伤害来源：渲染层按它挑特效。 */
export type Src =
  | 'bullet'
  | 'seed'
  | 'burn'
  | 'poison'
  | 'salt'
  | 'bijli'
  | 'blast'
  | 'shatter'
  | 'jugnu'
  | 'patakha'
  | 'dhol'
  | 'bomb'
  | 'revive'
  | 'end';

/**
 * 普通鬼：r 半径，hp = 参考秒伤要打几秒，speed px/秒，bite 每秒啃墙（乘 atkScale），xp 经验，score 击杀分。
 */
export const KINDS: Record<
  MobKind,
  { r: number; hp: number; speed: number; bite: number; xp: number; score: number; desc: string }
> = {
  chhota: {
    r: 24,
    hp: 0.9,
    speed: 62,
    bite: 3,
    xp: 1,
    score: 10,
    desc: '小白布鬼：直线飘下，轻微左右晃',
  },
  chotli: {
    r: 20,
    hp: 0.5,
    speed: 120,
    bite: 2,
    xp: 1,
    score: 15,
    desc: '长辫小鬼：快，之字形，血少',
  },
  matka: {
    r: 28,
    hp: 1.3,
    speed: 44,
    bite: 4,
    xp: 2,
    score: 30,
    desc: '顶陶罐：罐碎前减伤 70%，碎后加速',
  },
  lamboo: {
    r: 34,
    hp: 5,
    speed: 38,
    bite: 9,
    xp: 4,
    score: 60,
    desc: '高个瘦鬼：血厚、慢、啃墙疼',
  },
  jhaadu: {
    r: 28,
    hp: 1.8,
    speed: 230,
    bite: 5,
    xp: 3,
    score: 50,
    desc: '骑扫帚：横着一道道扫下来，免疫减速',
  },
  gubbara: {
    r: 36,
    hp: 2.4,
    speed: 50,
    bite: 5,
    xp: 2,
    score: 40,
    desc: '气球胖鬼：死了分裂成 3 只小鬼',
  },
  lalten: {
    r: 26,
    hp: 2.2,
    speed: 42,
    bite: 2,
    xp: 3,
    score: 50,
    desc: '提灯鬼：定时给附近的鬼加护盾',
  },
  thooki: {
    r: 28,
    hp: 2,
    speed: 90,
    bite: 0,
    xp: 3,
    score: 50,
    desc: '停在半屏往墙吐泡泡（可被打掉）',
  },
  ullu: {
    r: 16,
    hp: 0.3,
    speed: 138,
    bite: 1,
    xp: 0.5,
    score: 8,
    desc: '猫头鹰鬼魂：成群、小、快',
  },
};
export const MOB_KINDS = Object.keys(KINDS) as MobKind[];
/** 陶罐：血量高于这个比例时罐子还在，受到的伤害 ×POT_TAKE。 */
export const POT_AT = 0.5;
export const POT_TAKE = 0.3;
/** gubbara 分裂出来的小鬼。 */
export const MINI = { r: 16, hp: 0.35, xp: 0.5, score: 5, speed: 1.2 } as const;
export const LALTEN_EVERY = 3.5;
export const LALTEN_R = 190;
/** 护盾 = 目标最大血量的比例。 */
export const LALTEN_SHIELD = 0.35;
export const THOOKI_EVERY = 3.2;
/** 泡泡 / 荚 / 擀面杖 / 王冠弹：半径、血量（参考秒伤打几秒）、砸墙伤害（乘 atkScale）、速度。 */
export const SPITS: Record<SpitKind, { r: number; hp: number; dmg: number; speed: number }> = {
  bubble: { r: 16, hp: 0.22, dmg: 4, speed: 150 },
  pod: { r: 18, hp: 0.5, dmg: 0, speed: 0 },
  pin: { r: 18, hp: 0.4, dmg: 5, speed: 210 },
  bolt: { r: 14, hp: 0.3, dmg: 4, speed: 230 },
};

export const BOSSES: Record<BossArche, { name: string; hpK: number; desc: string }> = {
  imli: {
    name: 'Imli Pret',
    hpK: 1,
    desc: '罗望子树精：扔罗望子荚（落地变小鬼，可打掉），召唤猫头鹰',
  },
  nani: { name: 'Bhootni Nani', hpK: 1, desc: '鬼奶奶：预警后冲锋砸地震墙，后面扔擀面杖' },
  pehelwan: {
    name: 'Pehelwan Pishach',
    hpK: 1.15,
    desc: '摔跤手：血超厚，一步步走向墙；捶地让炮停火',
  },
  raja: { name: 'Raja Bhoot', hpK: 0.9, desc: '鬼王：瞬移，召唤一排带盾小鬼护驾，打王冠弹' },
  dhundh: {
    name: 'Dhundh Daitya',
    hpK: 1,
    desc: '雾巨人：放雾（雾里的鬼不会被自动瞄准），召唤快鬼',
  },
};
export const BOSS_ORDER: BossArche[] = ['imli', 'nani', 'pehelwan', 'raja', 'dhundh'];
export const SCORE = {
  miniBoss: 800,
  boss: 2000,
  /** Boss / 荚召唤出来的小鬼。 */
  minion: 3,
  spit: 2,
  /** 过关奖励 = clearWall × 墙血比例 + clearStar × 星数。 */
  clearWall: 300,
  clearStar: 100,
} as const;

export interface GroupDef {
  /** 波内时间（秒）。 */
  t: number;
  kind: MobKind;
  form: Formation;
  count: number;
  /** 队形中心 x（scatter 不用）。 */
  x: number;
  /** column / scatter / vee 里前后两只的间隔（秒）。 */
  gap: number;
  /** line / vee 里相邻两只的横向间距。 */
  spread: number;
}
export interface WaveDef {
  /** 这一波占多少秒；场上清空会提前进下一波。 */
  dur: number;
  hpMul: number;
  groups: GroupDef[];
}
export interface BossDef {
  arche: BossArche;
  mini: boolean;
  /** 血量 = 参考秒伤打这么多秒（再乘 hpScale 和原型系数）。 */
  hpSec: number;
}
export interface StageDef {
  n: number;
  seed: number;
  /** 敌人血量的绝对倍率（= 标准工坊火力 × 难度系数）。 */
  hpScale: number;
  /** 啃墙 / 砸墙伤害倍率（= 标准工坊墙血 × 难度系数）。 */
  atkScale: number;
  /** 鬼的移速系数。 */
  speed: number;
  /** 经验系数：让这一关的总经验刚好够升 levels 级。 */
  xpK: number;
  /** 这一关预计能升几级（给界面和测试看）。 */
  levels: number;
  waves: WaveDef[];
  boss: BossDef | null;
}
/** 无尽模式：第 i 段（一串波次 + 一个 Boss），打完接下一段，构筑不重置。 */
export type EndlessGen = (segment: number) => StageDef;

/** 局外工坊带进来的加成（见 karkhana.ts 的 loadoutOf）。 */
export interface Loadout {
  dmg: number;
  rate: number;
  wall: number;
  xp: number;
  /** 开局先选几张卡。 */
  startPicks: number;
}
export const NO_LOADOUT: Loadout = { dmg: 1, rate: 1, wall: 1, xp: 1, startPicks: 0 };

export interface WorldOpts {
  endless?: EndlessGen | null;
  loadout?: Partial<Loadout>;
  /** 抽卡的随机种子（默认 = 关卡种子）。想让每次重打出的卡不一样就传尝试次数之类的。 */
  cardSeed?: number;
}

export interface Ghost {
  id: number;
  kind: GhostKind;
  x: number;
  y: number;
  /** 这一步的实际速度（px/秒），渲染层可以用来倾斜 / 翻面。 */
  vx: number;
  vy: number;
  r: number;
  hp: number;
  maxHp: number;
  /** 护盾（lalten / 鬼王护卫）：先扣它。 */
  shield: number;
  /** matka 的罐子还在。 */
  armored: boolean;
  /** gubbara 分裂出来的小只；Boss 上表示小 Boss。 */
  mini: boolean;
  /** Boss / 荚召唤的：没经验。 */
  minion: boolean;
  /** 还要烧几秒 / 每秒烧多少。 */
  burn: number;
  burnDps: number;
  /** 减速比例（0–1）和剩余秒数。 */
  slow: number;
  slowT: number;
  /** 还要冻几秒。 */
  frozen: number;
  /** 蒜毒层数和剩余秒数。 */
  poison: number;
  poisonT: number;
  /** 在雾里：自动瞄准看不见，渲染层画淡一点。 */
  hidden: boolean;
  /** 正贴着墙啃。 */
  biting: boolean;
  /** 进场中的 Boss：不吃伤害。 */
  enter: boolean;
  age: number;
  xp: number;
  score: number;
  dead: boolean;
  // —— 以下是内部状态 ——
  bite: number;
  sp: number;
  mul: number;
  /** 运动时间（受减速影响）。 */
  mt: number;
  x0: number;
  ph: number;
  dir: number;
  mode: number;
  tm: number;
  cd: number;
  /** 还要被往回推多少像素。 */
  kb: number;
  /** 萤火虫撞击冷却。 */
  jc: number;
  hy: number;
}
export interface Boss extends Ghost {
  arche: BossArche;
  /** 当前阶段，从 0 开始。 */
  phase: number;
  phases: number;
  cds: number[];
  /** 'idle' 平时；'windup' 蓄力（冲锋 / 捶地前）；'charge' 冲下来；'back' 回去。 */
  act: 'idle' | 'windup' | 'charge' | 'back';
  actT: number;
  homeX: number;
}
export interface Bullet {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  angle: number;
  dmg: number;
  look: BulletLook;
  seed: boolean;
  crit: boolean;
  pierce: number;
  bounce: number;
  /** 带不带流派效果（小弹默认不带，Anaar 之后带火）。 */
  fx: boolean;
  /** 已经打过的鬼（穿透 / 弹射时不重复打）。 */
  hit: number[];
  life: number;
  dead: boolean;
}
export interface Spit {
  id: number;
  kind: SpitKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  dmg: number;
  /** pod：抛物线进度 0–1（渲染层可以按 sin(π·p) 抬高一点），落点 tx, ty。 */
  p: number;
  dur: number;
  x0: number;
  y0: number;
  tx: number;
  ty: number;
  dead: boolean;
}
/** 经验萤火虫。 */
export interface Orb {
  id: number;
  x: number;
  y: number;
  v: number;
  age: number;
  dead: boolean;
}
/** 蒜味毒雾。 */
export interface Cloud {
  id: number;
  x: number;
  y: number;
  r: number;
  life: number;
  tick: number;
  dead: boolean;
}
/** 雾巨人放的雾。 */
export interface Fog {
  id: number;
  x: number;
  y: number;
  r: number;
  life: number;
  dead: boolean;
}
/** 风筝扔出来的小鞭炮：从 (x0,y0) 飞到 (tx,ty)，p 是进度。 */
export interface Patakha {
  id: number;
  x: number;
  y: number;
  x0: number;
  y0: number;
  tx: number;
  ty: number;
  p: number;
  dur: number;
  dmg: number;
  r: number;
  dead: boolean;
}
export interface Buddy {
  id: number;
  x: number;
  y: number;
}
export interface Pt {
  x: number;
  y: number;
}

export type Ev =
  | { t: 'wave'; n: number; total: number }
  | { t: 'segment'; n: number }
  | { t: 'spawn'; id: number; kind: GhostKind; x: number; y: number; minion: boolean }
  /** 炮开火（一轮齐射一次）。 */
  | { t: 'shoot'; x: number; angle: number; n: number }
  | { t: 'hit'; id: number; x: number; y: number; dmg: number; crit: boolean; src: Src }
  | {
      t: 'kill';
      id: number;
      kind: GhostKind;
      x: number;
      y: number;
      r: number;
      score: number;
      mini: boolean;
      src: Src;
    }
  | { t: 'ignite'; id: number }
  | { t: 'chill'; id: number }
  | { t: 'freeze'; id: number; dur: number }
  /** 闪电链：pts[0] 是被子弹打中的那只，后面是依次跳到的。 */
  | { t: 'chain'; pts: Pt[]; ids: number[] }
  | { t: 'shatter'; id: number; x: number; y: number; r: number }
  /** 命中后分裂出小弹。 */
  | { t: 'split'; x: number; y: number; n: number; fire: boolean }
  | { t: 'bounce'; x: number; y: number }
  | { t: 'cloud'; id: number; x: number; y: number; r: number }
  /** 范围爆炸：agni（燃烧的鬼死掉）/ anaar / patakha（风筝的鞭炮）/ shatter。 */
  | { t: 'explode'; x: number; y: number; r: number; src: 'agni' | 'anaar' | 'patakha' | 'shatter' }
  | { t: 'throw'; id: number; kite: number; x: number; y: number; tx: number; ty: number }
  /** 鼓的冲击波；salted = 已进化成 Nagada。 */
  | { t: 'shock'; x: number; y: number; reach: number; salted: boolean; ids: number[] }
  | { t: 'potBreak'; id: number; x: number; y: number }
  /** gubbara 炸开：ids 是新出来的 3 只。 */
  | { t: 'burst'; id: number; x: number; y: number; ids: number[] }
  | { t: 'shield'; id: number; ids: number[] }
  | { t: 'shieldBreak'; id: number }
  | { t: 'spit'; id: number; kind: SpitKind; from: number; x: number; y: number }
  | { t: 'spitPop'; id: number; kind: SpitKind; x: number; y: number }
  | { t: 'podLand'; id: number; x: number; y: number }
  | { t: 'bite'; id: number; x: number; dmg: number }
  /** 墙掉血：src = 'bite' 啃、'spit' 泡泡等、'slam' 鬼奶奶砸地、'pound' 摔跤手捶地。 */
  | { t: 'wallHit'; dmg: number; wall: number; x: number; src: 'bite' | 'spit' | 'slam' | 'pound' }
  | { t: 'wallHeal'; amount: number; wall: number }
  | { t: 'orb'; id: number; x: number; y: number; v: number }
  | { t: 'xp'; v: number; xp: number; need: number }
  /** 升级了，进入选卡。start = 开局送的那次（工坊）。 */
  | { t: 'levelup'; level: number; start: boolean; choices: Card[] }
  | { t: 'reroll'; choices: Card[]; free: boolean }
  | { t: 'card'; id: CardId; level: number; evo: boolean }
  | { t: 'evolve'; id: EvoId; from: SkillId; with: SkillId }
  | { t: 'bomb' }
  | { t: 'revive'; cleared: number }
  | { t: 'bossWarn' }
  | { t: 'bossIn'; id: number; arche: BossArche; mini: boolean }
  | { t: 'bossPhase'; id: number; phase: number }
  /** Boss 蓄力：charge 冲锋（x 是落点）、pound 捶地。dur 秒后发动。 */
  | { t: 'bossCast'; id: number; kind: 'charge' | 'pound'; x: number; dur: number }
  | { t: 'quake'; x: number; y: number; kind: 'slam' | 'pound' }
  /** 炮被震停火 dur 秒。 */
  | { t: 'jam'; dur: number }
  | { t: 'teleport'; id: number; fx: number; fy: number; tx: number; ty: number }
  | { t: 'fog'; id: number; x: number; y: number; r: number; dur: number }
  | { t: 'bossDown'; id: number; arche: BossArche; x: number; y: number; mini: boolean }
  | { t: 'won' }
  | { t: 'lost' };

export type State = 'play' | 'pick' | 'won' | 'lost';

interface Spawn {
  at: number;
  kind: MobKind;
  x: number;
  mul: number;
}
interface Blast {
  x: number;
  y: number;
  r: number;
  dmg: number;
  src: Src;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const UP = -Math.PI / 2;
const TAU = Math.PI * 2;

function compact<T extends { dead: boolean }>(list: T[]) {
  let j = 0;
  for (const it of list) if (!it.dead) list[j++] = it;
  list.length = j;
}

/** 升到下一级要多少经验（level = 已经升了几次）。 */
export const xpNeed = (level: number) => 5 + 3 * level;
/** 从 0 升 levels 级一共要多少经验。 */
export const xpTotal = (levels: number) => 5 * levels + 1.5 * levels * (levels - 1);

export class World {
  state: State = 'play';
  stage: StageDef;
  readonly loadout: Loadout;
  cart = { x: W / 2, y: CART_Y };
  /** 炮口这一刻的朝向（弧度，-π/2 = 正上）。 */
  aim = UP;
  ghosts: Ghost[] = [];
  bullets: Bullet[] = [];
  spits: Spit[] = [];
  orbs: Orb[] = [];
  clouds: Cloud[] = [];
  fogs: Fog[] = [];
  patakhas: Patakha[] = [];
  /** 风筝（Patang）的位置。 */
  kites: Buddy[] = [];
  /** 绕着炮车转的萤火虫（Jugnu）。 */
  jugnus: Buddy[] = [];
  boss: Boss | null = null;
  /** 构筑：每张卡的等级 + 已进化的。 */
  build: Build = newBuild();
  /** 选卡时的三张卡（state === 'pick' 时有效）。 */
  choices: Card[] = [];
  wall: number;
  wallMax: number;
  /** 局内等级（升了几次）。 */
  level = 0;
  xp = 0;
  score = 0;
  kills = 0;
  time = 0;
  /** 第几波（从 1 开始）。 */
  wave = 0;
  /** 无尽模式打到第几段（从 0 开始）。 */
  segment = 0;
  bombs = 1;
  bombsUsed = 0;
  revives = 0;
  /** 还剩几次免费换卡。 */
  freeRerolls = 1;
  /** 一共换了几次（含付费）。 */
  rerolls = 0;
  /** 墙还剩几秒无敌（鞭炮 / 复活后）。 */
  invuln = 0;
  /** 炮还要停火几秒（摔跤手捶地）。 */
  jam = 0;
  /** 墙一共掉了多少血。 */
  wallLost = 0;
  /** 距离鼓的下一次冲击波还有几秒（没有鼓时为 0）。 */
  dholT = 0;

  private readonly endless: EndlessGen | null;
  private rng: Rng;
  private cardRng: Rng;
  private nextId = 1;
  private tick = 0;
  private ev: Ev[] = [];
  private waveIdx = -1;
  private waveT = 0;
  private gap = 0.8;
  private resting = true;
  private groupIdx = 0;
  private spawns: Spawn[] = [];
  private bossState: 'none' | 'warn' | 'in' | 'done' = 'none';
  private bossWait = 0;
  private ending = -1;
  private fireT = 0;
  private cloudCd = 0;
  private kiteCd: number[] = [];
  private blasts: Blast[] = [];
  private startPicks = 0;
  private pickIsStart = false;

  constructor(stage: StageDef | null, opts: WorldOpts = {}) {
    this.endless = opts.endless ?? null;
    if (!stage && !this.endless) throw new Error('World: 需要 stage 或 endless');
    this.stage = stage ?? this.endless!(0);
    this.loadout = { ...NO_LOADOUT, ...opts.loadout };
    this.rng = makeRng(this.stage.seed);
    this.cardRng = makeRng(mixSeed(opts.cardSeed ?? this.stage.seed, 0xca4d));
    this.wallMax = Math.round(WALL_HP * this.loadout.wall);
    this.wall = this.wallMax;
    this.startPicks = Math.max(0, Math.floor(this.loadout.startPicks));
    if (this.startPicks > 0) this.openPick(true);
  }

  // ———————————————————— 读数 ————————————————————

  get isEndless() {
    return this.endless !== null;
  }
  get waveTotal() {
    return this.stage.waves.length;
  }
  /** 升到下一级需要的经验。 */
  get xpNeed() {
    return xpNeed(this.level);
  }
  /** 某张技能卡现在几级。 */
  lv(id: SkillId) {
    return lvOf(this.build, id);
  }
  has(evo: EvoId) {
    return !!this.build.evo[evo];
  }
  /** 炮的单发基础伤害（工坊 + Mirchi Power + Nimbu，不含暴击和多管折算）。 */
  get dmg() {
    return (
      BASE_DMG *
      this.loadout.dmg *
      (1 + at(NUM.mirchi, this.lv('mirchi'))) *
      (1 + at(NUM.nimbuDmg, this.lv('nimbu')))
    );
  }
  /** 开火间隔（秒）。 */
  get fireEvery() {
    return FIRE_EVERY / (this.loadout.rate * (1 + at(NUM.tez, this.lv('tez'))));
  }
  /** 一轮打几发。 */
  get shots() {
    return 1 + this.lv('donali');
  }
  /** 炮管档位 0–3（帧 barrel_0..3），跟着 Mirchi Power 走。 */
  get barrel() {
    return Math.min(3, Math.ceil((this.lv('mirchi') * 3) / 5));
  }
  /** 盐线：没有 Namak Rekha 时是 null。 */
  get salt(): { y: number; h: number } | null {
    const l = this.lv('namak');
    return l ? { y: SALT_Y, h: at(NUM.saltH, l) } : null;
  }
  /** 进度 0–1（失败结算金币用）。 */
  progress() {
    if (this.state === 'won') return 1;
    const waves = this.stage.waves;
    const total = waves.length + (this.stage.boss ? 1 : 0);
    let done = clamp(this.waveIdx, 0, waves.length);
    if (this.boss && !this.boss.enter) done += 1 - this.boss.hp / this.boss.maxHp;
    else if (!this.resting && this.waveIdx >= 0 && this.waveIdx < waves.length)
      done += clamp(this.waveT / waves[this.waveIdx]!.dur, 0, 1);
    else if (this.resting && this.waveIdx >= 0) done += 1;
    return clamp(done / Math.max(1, total), 0, 0.99);
  }

  /** 墙血 ≥70% 三星、≥35% 两星、过了一星；没过关 0 星。 */
  stars() {
    if (this.state !== 'won') return 0;
    const f = this.wall / this.wallMax;
    return f >= 0.7 ? 3 : f >= 0.35 ? 2 : 1;
  }
  /** 过关奖励：墙血比例 × 300 + 星数 × 100（最多 600）。 */
  clearBonus() {
    return (
      Math.round((SCORE.clearWall * this.wall) / this.wallMax) + this.stars() * SCORE.clearStar
    );
  }
  /** 结算分：过关时 = score + 过关奖励；没过关 / 无尽模式 = score。 */
  finalScore() {
    return this.score + (this.state === 'won' ? this.clearBonus() : 0);
  }

  // ———————————————————— 外部操作 ————————————————————

  /** 选第 i 张卡。事件跟下一次 step 一起返回。 */
  choose(i: number): boolean {
    if (this.state !== 'pick') return false;
    const c = this.choices[i];
    if (!c) return false;
    this.take(c);
    if (this.pickIsStart) this.startPicks--;
    else {
      this.xp -= xpNeed(this.level);
      this.level++;
    }
    this.choices = [];
    this.state = 'play';
    if (this.startPicks > 0) this.openPick(true);
    else if (this.xp >= xpNeed(this.level)) this.openPick(false);
    return true;
  }

  /**
   * 换一批卡。有免费次数先用免费的；没有的话要传 paid = true（渲染层先扣 Sun 成功了再调）。
   */
  reroll(paid = false): boolean {
    if (this.state !== 'pick') return false;
    const free = this.freeRerolls > 0;
    if (!free && !paid) return false;
    if (free) this.freeRerolls--;
    this.rerolls++;
    this.choices = drawCards(
      this.cardRng,
      this.build,
      3,
      this.choices.map((c) => c.id),
    );
    this.ev.push({ t: 'reroll', choices: this.choices, free });
    return true;
  }

  /** 放鞭炮串（Patakha Ladi）：全屏伤害 + 击退 + 清泡泡。 */
  useBomb(): boolean {
    if (this.state !== 'play' || this.bombs <= 0) return false;
    this.bombs--;
    this.bombsUsed++;
    this.ev.push({ t: 'bomb' });
    for (const s of this.spits) {
      s.dead = true;
      this.ev.push({ t: 'spitPop', id: s.id, kind: s.kind, x: s.x, y: s.y });
    }
    const dmg = REF_DPS * this.stage.hpScale * BOMB_SEC;
    for (const g of [...this.ghosts]) {
      if (g.dead || g.enter || g.y < -g.r) continue;
      const boss = g.kind === 'boss';
      g.kb = Math.max(g.kb, boss ? BOMB_PUSH * 0.25 : BOMB_PUSH);
      this.hurt(g, boss ? g.maxHp * BOMB_BOSS_FRAC : dmg * g.mul, 'bomb', g.x, g.y, false, true);
    }
    this.invuln = Math.max(this.invuln, INVULN_BOMB);
    return true;
  }
  addBombs(n: number) {
    this.bombs = clamp(this.bombs + n, 0, MAX_BOMBS);
  }
  /** 复活：墙修好 60%、清掉靠墙的鬼和泡泡、3 秒无敌。次数上限由场景管。 */
  revive(): boolean {
    if (this.state !== 'lost') return false;
    this.state = 'play';
    this.revives++;
    this.wall = Math.round(this.wallMax * REVIVE_WALL);
    this.invuln = INVULN_REVIVE;
    for (const s of this.spits) s.dead = true;
    let cleared = 0;
    for (const g of [...this.ghosts]) {
      if (g.dead || g.y < WALL_Y - REVIVE_CLEAR) continue;
      if (g.kind === 'boss') {
        g.kb = Math.max(g.kb, 320);
        continue;
      }
      cleared++;
      this.kill(g, 'revive');
    }
    this.ev.push({ t: 'revive', cleared });
    return true;
  }

  // ———————————————————— 主循环 ————————————————————

  /** 推进一个 DT。targetX = 手指想让炮车去的 x（null = 不动）。选卡 / 结束时不推进，只吐事件。 */
  step(targetX: number | null): Ev[] {
    if (this.state !== 'play') return this.flush();
    this.tick++;
    this.time += DT;
    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - DT);
    if (this.jam > 0) this.jam = Math.max(0, this.jam - DT);
    if (targetX !== null) {
      const dx = clamp(targetX, CART_MIN, CART_MAX) - this.cart.x;
      const max = CART_SPEED * DT;
      this.cart.x += clamp(dx, -max, max);
    }
    this.runWaves();
    this.fire();
    this.moveBullets();
    this.moveGhosts();
    this.moveSpits();
    this.buddies();
    if (this.tick % 15 === 0) this.dots();
    this.drainBlasts();
    this.moveOrbs();
    this.upkeep();
    compact(this.ghosts);
    compact(this.bullets);
    compact(this.spits);
    compact(this.orbs);
    compact(this.clouds);
    compact(this.fogs);
    compact(this.patakhas);
    if (this.boss?.dead) this.boss = null;
    this.checkEnd();
    return this.flush();
  }

  private flush() {
    const out = this.ev;
    this.ev = [];
    return out;
  }

  // ———————————————————— 波次 ————————————————————

  private runWaves() {
    const waves = this.stage.waves;
    if (this.spawns.length) {
      let j = 0;
      for (const s of this.spawns) {
        if (s.at <= this.time) this.spawnMob(s.kind, s.x, s.mul);
        else this.spawns[j++] = s;
      }
      this.spawns.length = j;
    }
    if (this.bossState === 'warn') {
      this.bossWait -= DT;
      if (this.bossWait <= 0) this.spawnBoss(this.stage.boss!);
    }
    if (this.bossState !== 'none' || this.waveIdx >= waves.length) return;
    if (this.resting) {
      // 波间喘息
      this.gap -= DT;
      if (this.gap > 0) return;
      this.resting = false;
      this.waveIdx++;
      this.waveT = 0;
      this.groupIdx = 0;
      if (this.waveIdx >= waves.length) {
        if (this.stage.boss) {
          this.bossState = 'warn';
          this.bossWait = 1.8;
          this.ev.push({ t: 'bossWarn' });
        }
        return;
      }
      this.wave++;
      this.ev.push({ t: 'wave', n: this.waveIdx + 1, total: waves.length });
    }
    const cur = waves[this.waveIdx]!;
    this.waveT += DT;
    while (this.groupIdx < cur.groups.length && cur.groups[this.groupIdx]!.t <= this.waveT)
      this.launch(cur.groups[this.groupIdx++]!, cur.hpMul);
    const allOut = this.groupIdx >= cur.groups.length && this.spawns.length === 0;
    // 场上空了、后面的组还要等一会儿：别干等
    if (!allOut && this.spawns.length === 0 && this.ghosts.length === 0) {
      const next = cur.groups[this.groupIdx];
      if (next && next.t - this.waveT > 0.8) this.waveT = next.t - 0.8;
    }
    const last = this.waveIdx === waves.length - 1;
    const clear = allOut && this.ghosts.length === 0;
    const timeUp = allOut && this.waveT >= cur.dur;
    // 清场了歇 1.5 秒；时间到了没清完，下一波直接压上来。
    // 最后一波：没 Boss 就一直等到清场，有 Boss 最多多等 6 秒。
    if (clear) this.rest(1.5);
    else if (timeUp && !last) this.rest(0);
    else if (timeUp && this.stage.boss && this.waveT >= cur.dur + 6) this.rest(0);
  }

  private rest(gap: number) {
    this.resting = true;
    this.gap = gap;
  }

  private launch(g: GroupDef, mul: number) {
    const n = g.count;
    const mid = (n - 1) / 2;
    for (let i = 0; i < n; i++) {
      let x = g.x;
      let at = 0;
      switch (g.form) {
        case 'line':
          x = g.x + (i - mid) * g.spread;
          break;
        case 'vee':
          x = g.x + (i - mid) * g.spread;
          at = Math.abs(i - mid) * g.gap;
          break;
        case 'column':
          at = i * g.gap;
          break;
        case 'scatter':
          x = this.rng.range(60, W - 60);
          at = i * g.gap;
          break;
      }
      this.spawns.push({ at: this.time + at, kind: g.kind, x: clamp(x, 50, W - 50), mul });
    }
  }

  private mobHp(kind: MobKind, mul: number) {
    return Math.max(1, Math.round(REF_DPS * this.stage.hpScale * KINDS[kind].hp * mul));
  }

  private makeGhost(kind: GhostKind, x: number, y: number, r: number, hp: number): Ghost {
    return {
      id: this.nextId++,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      r,
      hp,
      maxHp: hp,
      shield: 0,
      armored: false,
      mini: false,
      minion: false,
      burn: 0,
      burnDps: 0,
      slow: 0,
      slowT: 0,
      frozen: 0,
      poison: 0,
      poisonT: 0,
      hidden: false,
      biting: false,
      enter: false,
      age: 0,
      xp: 0,
      score: 0,
      dead: false,
      bite: 0,
      sp: 0,
      mul: 1,
      mt: 0,
      x0: x,
      ph: 0,
      dir: 1,
      mode: 0,
      tm: 0,
      cd: 0,
      kb: 0,
      jc: 0,
      hy: 0,
    };
  }

  /** 放一只普通鬼。y 不传 = 从屏幕上方进来。 */
  private spawnMob(kind: MobKind, x: number, mul: number, y?: number, minion = false): Ghost {
    const k = KINDS[kind];
    const g = this.makeGhost(kind, x, y ?? -k.r - 10, k.r, this.mobHp(kind, mul));
    g.mul = mul;
    g.sp = k.speed;
    g.bite = k.bite;
    g.xp = minion ? 0 : k.xp;
    g.score = minion ? SCORE.minion : k.score;
    g.minion = minion;
    g.ph = this.rng.range(0, TAU);
    g.cd = 1;
    switch (kind) {
      case 'matka':
        g.armored = true;
        break;
      case 'jhaadu':
        g.dir = x < W / 2 ? 1 : -1;
        g.x = g.dir > 0 ? -k.r : W + k.r;
        g.y = y ?? this.rng.range(130, 210);
        g.hy = g.y;
        break;
      case 'thooki':
        g.hy = this.rng.range(330, 520);
        g.cd = THOOKI_EVERY * 0.6;
        break;
      case 'lalten':
        g.cd = LALTEN_EVERY * 0.5;
        break;
    }
    this.ghosts.push(g);
    this.ev.push({ t: 'spawn', id: g.id, kind, x: g.x, y: g.y, minion });
    return g;
  }

  private spawnBoss(def: BossDef) {
    const r = def.mini ? BOSS_R.mini : BOSS_R.big;
    const hp = Math.round(REF_DPS * this.stage.hpScale * def.hpSec * BOSSES[def.arche].hpK);
    const b: Boss = {
      ...this.makeGhost('boss', W / 2, -r - 30, r, hp),
      arche: def.arche,
      phase: 0,
      phases: def.mini ? 2 : 3,
      cds: [3, 5.5, 4],
      act: 'idle',
      actT: 0,
      homeX: W / 2,
    };
    b.mini = def.mini;
    b.enter = true;
    b.score = def.mini ? SCORE.miniBoss : SCORE.boss;
    b.bite = 7;
    b.ph = this.rng.range(0, TAU);
    this.ghosts.push(b);
    this.boss = b;
    this.bossState = 'in';
    this.ev.push({ t: 'spawn', id: b.id, kind: 'boss', x: b.x, y: b.y, minion: false });
    this.ev.push({ t: 'bossIn', id: b.id, arche: def.arche, mini: def.mini });
  }

  // ———————————————————— 开火 ————————————————————

  /** 自动微瞄：锥内离墙最近的（看得见的）鬼或泡泡；没有就朝正上。 */
  private pickAim(): number {
    const mx = this.cart.x;
    const my = CART_Y - MUZZLE_UP;
    let best = -Infinity;
    let ang = UP;
    const tryAt = (x: number, y: number, vx: number, vy: number) => {
      if (y < 0 || y >= my - 10 || y <= best) return;
      const t = Math.hypot(x - mx, y - my) / BULLET_SPEED;
      const dx = x + vx * t - mx;
      const dy = y + vy * t - my;
      const off = Math.atan2(dx, -dy);
      if (Math.abs(off) > AIM_CONE) return;
      best = y;
      ang = UP + off;
    };
    for (const g of this.ghosts) if (!g.dead && !g.hidden && !g.enter) tryAt(g.x, g.y, g.vx, g.vy);
    for (const s of this.spits) if (!s.dead && s.kind !== 'pod') tryAt(s.x, s.y, s.vx, s.vy);
    return ang;
  }

  private fire() {
    if (this.jam > 0 || this.ending >= 0) return;
    this.fireT += DT;
    const every = this.fireEvery;
    if (this.fireT < every) return;
    // 场上没东西就不打（省事，也好看）
    if (this.ghosts.length === 0 && this.spits.length === 0) {
      this.fireT = every;
      this.aim = UP;
      return;
    }
    this.aim = this.pickAim();
    while (this.fireT >= every) {
      this.fireT -= every;
      this.volley();
    }
  }

  private volley() {
    const n = this.shots;
    const dl = this.lv('donali');
    const each = this.dmg * (dl ? at(NUM.donaliTotal, dl) / n : 1);
    const gap = (NUM.donaliGap * Math.PI) / 180;
    const tl = this.lv('teekha');
    const look: BulletLook = this.lv('agni')
      ? 'fire'
      : this.lv('kulfi')
        ? 'ice'
        : this.lv('rai')
          ? 'split'
          : 'mirchi';
    for (let i = 0; i < n; i++) {
      const a = this.aim + (i - (n - 1) / 2) * gap;
      const crit = tl > 0 && this.rng.next() < at(NUM.critChance, tl);
      this.bullets.push({
        id: this.nextId++,
        x: this.cart.x + Math.cos(a) * 20,
        y: CART_Y - MUZZLE_UP,
        vx: Math.cos(a) * BULLET_SPEED,
        vy: Math.sin(a) * BULLET_SPEED,
        r: crit ? 11 : 8,
        angle: a,
        dmg: each * (crit ? at(NUM.critMult, tl) : 1),
        look: crit ? 'big' : look,
        seed: false,
        crit,
        pierce: this.lv('nimbu'),
        bounce: at(NUM.tappaN, this.lv('tappa')),
        fx: true,
        hit: [],
        life: 3,
        dead: false,
      });
    }
    this.ev.push({ t: 'shoot', x: this.cart.x, angle: this.aim, n });
  }

  // ———————————————————— 子弹 ————————————————————

  private nearestGhost(x: number, y: number, range: number, skip: readonly number[]): Ghost | null {
    let best: Ghost | null = null;
    let bd = range * range;
    for (const g of this.ghosts) {
      if (g.dead || g.enter || g.y < -g.r || skip.includes(g.id)) continue;
      const d = (g.x - x) ** 2 + (g.y - y) ** 2;
      if (d < bd) {
        bd = d;
        best = g;
      }
    }
    return best;
  }

  private redirect(b: Bullet, tg: Ghost | null) {
    if (!tg) return;
    const a = Math.atan2(tg.y - b.y, tg.x - b.x);
    const sp = Math.hypot(b.vx, b.vy);
    b.vx = Math.cos(a) * sp;
    b.vy = Math.sin(a) * sp;
    b.angle = a;
  }

  private moveBullets() {
    const tl = this.lv('tappa');
    for (const b of this.bullets) {
      if (b.dead) continue;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      b.life -= DT;
      // 屏幕边：有弹射次数就反弹并找下一只，没有就飞出去
      const out = b.x < 0 || b.x > W || b.y < 0;
      if (out && b.bounce > 0) {
        b.bounce--;
        if (b.x < 0 || b.x > W) b.vx = -b.vx;
        if (b.y < 0) b.vy = -b.vy;
        b.x = clamp(b.x, 0, W);
        b.y = Math.max(0, b.y);
        b.angle = Math.atan2(b.vy, b.vx);
        b.hit.length = 0;
        this.redirect(b, this.nearestGhost(b.x, b.y, at(NUM.tappaRange, tl) * 1.6, b.hit));
        this.ev.push({ t: 'bounce', x: b.x, y: b.y });
      } else if (b.life <= 0 || b.x < -30 || b.x > W + 30 || b.y < -30 || b.y > H) {
        b.dead = true;
        continue;
      }
      for (const s of this.spits) {
        if (s.dead) continue;
        const rr = s.r + b.r;
        if ((s.x - b.x) ** 2 + (s.y - b.y) ** 2 > rr * rr) continue;
        s.hp -= b.dmg;
        if (s.hp <= 0) {
          s.dead = true;
          this.score += SCORE.spit;
          this.ev.push({ t: 'spitPop', id: s.id, kind: s.kind, x: s.x, y: s.y });
        }
        if (b.pierce > 0) b.pierce--;
        else b.dead = true;
        break;
      }
      if (b.dead) continue;
      for (const g of this.ghosts) {
        if (g.dead || g.enter) continue;
        const rr = g.r * 0.92 + b.r;
        const dx = g.x - b.x;
        if (dx > rr || dx < -rr) continue;
        const dy = g.y - b.y;
        if (dx * dx + dy * dy > rr * rr || b.hit.includes(g.id)) continue;
        this.onHit(b, g);
        if (b.dead) break;
      }
    }
  }

  private onHit(b: Bullet, g: Ghost) {
    const hx = b.x;
    const hy = b.y;
    this.hurt(g, b.dmg, b.seed ? 'seed' : 'bullet', hx, hy, b.crit);
    if (b.fx) this.flavor(g, b.seed);
    // 分裂：只有主弹会分
    const rl = this.lv('rai');
    if (rl && !b.seed) {
      const anaar = this.has('anaar');
      const n = at(NUM.raiN, rl) + (anaar ? NUM.anaarSeeds : 0);
      const dmg = this.dmg * at(NUM.raiDmg, rl);
      const base = b.angle;
      for (let i = 0; i < n; i++) {
        const a =
          base + ((i - (n - 1) / 2) * 1.5) / Math.max(1, n - 1) + this.rng.range(-0.08, 0.08);
        this.bullets.push({
          id: this.nextId++,
          x: hx,
          y: hy,
          vx: Math.cos(a) * 640,
          vy: Math.sin(a) * 640,
          r: 6,
          angle: a,
          dmg,
          look: anaar ? 'fire' : 'seed',
          seed: true,
          crit: false,
          pierce: 0,
          bounce: 0,
          fx: anaar,
          hit: [g.id],
          life: 0.5,
          dead: false,
        });
      }
      this.ev.push({ t: 'split', x: hx, y: hy, n, fire: anaar });
    }
    b.hit.push(g.id);
    if (b.pierce > 0) {
      b.pierce--;
      return;
    }
    if (b.bounce > 0) {
      const tl = this.lv('tappa');
      const tg = this.nearestGhost(hx, hy, at(NUM.tappaRange, tl), b.hit);
      if (tg) {
        b.bounce--;
        b.dmg *= at(NUM.tappaKeep, tl);
        b.life = Math.max(b.life, 1);
        this.redirect(b, tg);
        this.ev.push({ t: 'bounce', x: hx, y: hy });
        return;
      }
    }
    b.dead = true;
  }

  /** 流派效果：火 / 冰 / 雷 / 蒜。小弹（Anaar 之后）只带火。 */
  private flavor(g: Ghost, seedOnly: boolean) {
    const al = this.lv('agni');
    if (al && !g.dead) {
      if (g.burn <= 0) this.ev.push({ t: 'ignite', id: g.id });
      g.burn = NUM.burnSec;
      g.burnDps = Math.max(g.burnDps, this.dmg * at(NUM.burnDps, al));
    }
    if (seedOnly) return;
    const kl = this.lv('kulfi');
    if (kl) {
      const r = at(NUM.chillR, kl);
      for (const o of this.ghosts) {
        if (o.dead || o.enter || o.kind === 'jhaadu') continue;
        if (o !== g && (o.x - g.x) ** 2 + (o.y - g.y) ** 2 > r * r) continue;
        const boss = o.kind === 'boss';
        const s = at(NUM.chill, kl) * (boss ? 0.5 : 1);
        if (o.slowT <= 0) this.ev.push({ t: 'chill', id: o.id });
        o.slow = Math.max(o.slowT > 0 ? o.slow : 0, s);
        o.slowT = Math.max(o.slowT, NUM.chillSec);
        // 冻结只看被直接打中的那只
        if (o !== g || kl < SKILLS.kulfi.max || boss || o.frozen > 0) continue;
        const p = NUM.freezeChance * (this.has('toofan') ? 2 : 1);
        if (this.rng.next() < p) {
          o.frozen = NUM.freezeSec;
          this.ev.push({ t: 'freeze', id: o.id, dur: NUM.freezeSec });
        }
      }
    }
    const bl = this.lv('bijli');
    if (bl && this.rng.next() < at(NUM.boltChance, bl)) this.chain(g, bl);
    const ll = this.lv('lahsun');
    if (ll && this.cloudCd <= 0) this.cloudAt(g.x, g.y, ll);
  }

  private chain(from: Ghost, bl: number) {
    const dmg = this.dmg * at(NUM.boltDmg, bl);
    const toofan = this.has('toofan');
    const pts: Pt[] = [];
    const ids: number[] = [];
    let cur: Ghost | null = from;
    const jumps = at(NUM.boltJumps, bl);
    for (let j = 0; j <= jumps && cur; j++) {
      pts.push({ x: cur.x, y: cur.y });
      ids.push(cur.id);
      const wasFrozen = cur.frozen > 0;
      const cx = cur.x;
      const cy = cur.y;
      if (!cur.dead) this.hurt(cur, dmg, 'bijli', cx, cy, false);
      if (toofan && wasFrozen) {
        cur.frozen = 0;
        this.ev.push({ t: 'shatter', id: cur.id, x: cx, y: cy, r: NUM.shatterR });
        this.ev.push({ t: 'explode', x: cx, y: cy, r: NUM.shatterR, src: 'shatter' });
        this.blasts.push({
          x: cx,
          y: cy,
          r: NUM.shatterR,
          dmg: this.dmg * NUM.shatterDmg,
          src: 'shatter',
        });
      }
      cur = this.nearestGhost(cx, cy, NUM.boltRange, ids);
    }
    this.ev.push({ t: 'chain', pts, ids });
  }

  private cloudAt(x: number, y: number, ll: number) {
    const r = at(NUM.cloudR, ll);
    this.cloudCd = 0.3;
    // 附近已经有一团：续上就行
    for (const c of this.clouds) {
      if (!c.dead && (c.x - x) ** 2 + (c.y - y) ** 2 < (r * 0.6) ** 2) {
        c.life = NUM.cloudSec;
        return;
      }
    }
    if (this.clouds.length >= 24) return;
    const c: Cloud = { id: this.nextId++, x, y, r, life: NUM.cloudSec, tick: 0, dead: false };
    this.clouds.push(c);
    this.ev.push({ t: 'cloud', id: c.id, x, y, r });
  }

  private addPoison(g: Ghost, n: number) {
    const ll = Math.max(1, this.lv('lahsun'));
    g.poison = Math.min(at(NUM.poisonMax, ll), g.poison + n);
    g.poisonT = NUM.poisonSec;
  }

  // ———————————————————— 伤害 / 击杀 ————————————————————

  private hurt(g: Ghost, dmg: number, src: Src, x: number, y: number, crit: boolean, raw = false) {
    if (g.dead || g.enter || dmg <= 0) return;
    if (g.armored && !raw) dmg *= POT_TAKE;
    // Kulfi：被减速 / 冻住的鬼更怕打
    if (g.slowT > 0 || g.frozen > 0) dmg *= 1 + at(NUM.frost, this.lv('kulfi'));
    if (g.shield > 0) {
      const take = Math.min(g.shield, dmg);
      g.shield -= take;
      dmg -= take;
      if (g.shield <= 0) this.ev.push({ t: 'shieldBreak', id: g.id });
    }
    g.hp -= dmg;
    this.ev.push({ t: 'hit', id: g.id, x, y, dmg, crit, src });
    if (g.armored && g.hp <= g.maxHp * POT_AT) {
      g.armored = false;
      this.ev.push({ t: 'potBreak', id: g.id, x: g.x, y: g.y });
    }
    if (g.hp <= 0) this.kill(g, src);
    else if (g.kind === 'boss') this.checkPhase(g as Boss);
  }

  private kill(g: Ghost, src: Src) {
    if (g.dead) return;
    g.dead = true;
    g.hp = 0;
    const quiet = src === 'end';
    const score = quiet ? 0 : g.score;
    this.score += score;
    if (!quiet) this.kills++;
    this.ev.push({
      t: 'kill',
      id: g.id,
      kind: g.kind,
      x: g.x,
      y: g.y,
      r: g.r,
      score,
      mini: g.mini,
      src,
    });
    if (quiet) return;
    if (g.xp > 0) {
      const o: Orb = {
        id: this.nextId++,
        x: g.x,
        y: g.y,
        v: g.xp * this.stage.xpK,
        age: 0,
        dead: false,
      };
      this.orbs.push(o);
      this.ev.push({ t: 'orb', id: o.id, x: o.x, y: o.y, v: o.v });
    }
    // 燃烧着死掉：Agni 满级小爆炸，Anaar 更大
    if (g.burn > 0 && this.lv('agni') >= SKILLS.agni.max) {
      const anaar = this.has('anaar');
      const r = anaar ? NUM.anaarBlastR : NUM.burnBlastR;
      this.blasts.push({
        x: g.x,
        y: g.y,
        r,
        dmg: this.dmg * (anaar ? NUM.anaarBlastDmg : NUM.burnBlastDmg),
        src: 'blast',
      });
      this.ev.push({ t: 'explode', x: g.x, y: g.y, r, src: anaar ? 'anaar' : 'agni' });
    }
    if (g.kind === 'gubbara') {
      const ids: number[] = [];
      for (let i = -1; i <= 1; i++) {
        const c = this.spawnMob(
          'chhota',
          clamp(g.x + i * 44, 30, W - 30),
          g.mul,
          g.y - 8 - (i ? 0 : 22),
        );
        c.mini = true;
        c.r = MINI.r;
        c.hp = c.maxHp = Math.max(1, Math.round(REF_DPS * this.stage.hpScale * MINI.hp * g.mul));
        c.xp = g.minion ? 0 : MINI.xp;
        c.score = MINI.score;
        c.sp *= MINI.speed;
        c.minion = g.minion;
        c.kb = 30;
        ids.push(c.id);
      }
      this.ev.push({ t: 'burst', id: g.id, x: g.x, y: g.y, ids });
    }
    if (g.kind === 'boss') this.bossDown(g as Boss);
  }

  private drainBlasts() {
    let guard = 0;
    while (this.blasts.length && guard++ < 60) {
      const b = this.blasts.shift()!;
      for (const g of [...this.ghosts]) {
        if (g.dead) continue;
        const rr = b.r + g.r * 0.6;
        if ((g.x - b.x) ** 2 + (g.y - b.y) ** 2 > rr * rr) continue;
        this.hurt(g, b.dmg, b.src, g.x, g.y, false);
      }
    }
    this.blasts.length = 0;
  }

  /** 持续伤害：每 0.25 秒结算一次（火 / 毒 / 盐线）。 */
  private dots() {
    const dt = 15 * DT;
    const salt = this.salt;
    const sl = this.lv('namak');
    const pl = Math.max(1, this.lv('lahsun'));
    for (const g of [...this.ghosts]) {
      if (g.dead || g.enter) continue;
      if (g.burn > 0) this.hurt(g, g.burnDps * dt, 'burn', g.x, g.y, false);
      if (g.poison > 0 && !g.dead)
        this.hurt(g, this.dmg * at(NUM.poisonDps, pl) * g.poison * dt, 'poison', g.x, g.y, false);
      if (salt && !g.dead && Math.abs(g.y - salt.y) < salt.h / 2 + g.r * 0.5) {
        this.hurt(g, this.dmg * at(NUM.saltDps, sl) * dt, 'salt', g.x, g.y, false);
        if (g.kind !== 'jhaadu' && !g.dead) {
          const s = at(NUM.saltSlow, sl) * (g.kind === 'boss' ? 0.5 : 1);
          g.slow = Math.max(g.slowT > 0 ? g.slow : 0, s);
          g.slowT = Math.max(g.slowT, 0.4);
        }
      }
    }
  }

  // ———————————————————— 墙 ————————————————————

  private hitWall(dmg: number, x: number, src: 'bite' | 'spit' | 'slam' | 'pound') {
    if (this.invuln > 0 || this.state !== 'play' || dmg <= 0) return;
    const d = dmg * this.stage.atkScale;
    this.wall = Math.max(0, this.wall - d);
    this.wallLost += d;
    this.ev.push({ t: 'wallHit', dmg: d, wall: this.wall, x, src });
    if (this.wall <= 0) {
      this.state = 'lost';
      this.ev.push({ t: 'lost' });
    }
  }

  private heal(amount: number) {
    const before = this.wall;
    this.wall = Math.min(this.wallMax, this.wall + amount);
    if (this.wall > before)
      this.ev.push({ t: 'wallHeal', amount: this.wall - before, wall: this.wall });
  }

  // ———————————————————— 鬼的移动 ————————————————————

  private moveGhosts() {
    const k = this.stage.speed;
    const fogs = this.fogs;
    for (const g of this.ghosts) {
      if (g.dead) continue;
      const px = g.x;
      const py = g.y;
      g.age += DT;
      if (g.jc > 0) g.jc -= DT;
      if (g.burn > 0) {
        g.burn -= DT;
        if (g.burn <= 0) g.burnDps = 0;
      }
      if (g.slowT > 0) {
        g.slowT -= DT;
        if (g.slowT <= 0) g.slow = 0;
      }
      if (g.poisonT > 0) {
        g.poisonT -= DT;
        if (g.poisonT <= 0) g.poison = 0;
      }
      let f = (1 - g.slow) * k;
      if (g.frozen > 0) {
        g.frozen -= DT;
        f = 0;
      }
      if (g.kb > 0) {
        const d = Math.min(g.kb, 720 * DT);
        g.kb -= d;
        g.y = Math.max(g.kind === 'boss' ? 120 : -g.r, g.y - d);
        g.biting = false;
        if (g.kind === 'jhaadu') g.hy = Math.max(120, g.hy - d);
        f = 0;
      }
      const dt = DT * f;
      g.mt += dt;
      if (g.kind === 'boss') this.moveBoss(g as Boss, dt, f);
      else if (!g.biting) this.moveMob(g, dt);
      // 到墙了：停下来啃
      const line = WALL_Y - g.r * 0.7;
      if (!g.biting && g.kind !== 'thooki' && g.y >= line && g.kb <= 0) {
        g.y = line;
        if (g.kind !== 'boss' || (g as Boss).act === 'idle') {
          g.biting = true;
          g.tm = 0.5;
        }
      }
      if (g.biting && f > 0) {
        g.tm -= DT;
        if (g.tm <= 0) {
          g.tm = 1;
          this.ev.push({ t: 'bite', id: g.id, x: g.x, dmg: g.bite * this.stage.atkScale });
          this.hitWall(g.bite, g.x, 'bite');
        }
      }
      if (f > 0 && !g.dead) this.mobAct(g, dt);
      g.vx = (g.x - px) / DT;
      g.vy = (g.y - py) / DT;
      g.hidden = false;
      for (const fg of fogs) {
        if (!fg.dead && g.kind !== 'boss' && (g.x - fg.x) ** 2 + (g.y - fg.y) ** 2 < fg.r * fg.r) {
          g.hidden = true;
          break;
        }
      }
    }
  }

  private moveMob(g: Ghost, dt: number) {
    switch (g.kind) {
      case 'chotli':
        g.y += g.sp * dt;
        // 之字形：三角波
        g.x = clamp(
          g.x0 + (Math.abs(((g.mt * 0.55 + g.ph / TAU) % 1) * 4 - 2) - 1) * 95,
          26,
          W - 26,
        );
        break;
      case 'matka':
        g.y += (g.armored ? g.sp : KINDS.chhota.speed) * dt;
        g.x = g.x0 + Math.sin(g.mt * 1.3 + g.ph) * 10;
        break;
      case 'ullu':
        g.y += g.sp * dt;
        g.x = clamp(g.x0 + Math.sin(g.mt * 4 + g.ph) * 42, 20, W - 20);
        break;
      case 'lamboo':
        g.y += g.sp * dt;
        break;
      case 'thooki':
        if (g.y < g.hy) g.y = Math.min(g.hy, g.y + g.sp * dt);
        else g.x = clamp(g.x0 + Math.sin(g.mt * 0.7 + g.ph) * 70, 40, W - 40);
        break;
      case 'jhaadu': {
        // mode 0 横扫；1 往下降一道
        if (g.mode === 0) {
          g.x += g.dir * g.sp * dt;
          g.y += 10 * dt;
          if ((g.dir > 0 && g.x > W - 40) || (g.dir < 0 && g.x < 40)) {
            g.mode = 1;
            g.dir = -g.dir;
            g.hy = g.y + 165;
          }
        } else {
          g.y = Math.min(g.hy, g.y + 300 * dt);
          if (g.y >= g.hy) g.mode = 0;
        }
        break;
      }
      default:
        // chhota / gubbara / lalten
        g.y += g.sp * dt;
        g.x = clamp(g.x0 + Math.sin(g.mt * 1.6 + g.ph) * 18, 20, W - 20);
    }
  }

  /** 鬼的主动行为：lalten 加盾、thooki 吐泡泡。 */
  private mobAct(g: Ghost, dt: number) {
    if (g.kind === 'lalten') {
      g.cd -= dt;
      if (g.cd > 0 || g.y < 40) return;
      g.cd = LALTEN_EVERY;
      const ids: number[] = [];
      for (const o of this.ghosts) {
        if (o === g || o.dead || o.kind === 'lalten' || o.kind === 'boss') continue;
        if ((o.x - g.x) ** 2 + (o.y - g.y) ** 2 > LALTEN_R * LALTEN_R) continue;
        o.shield = Math.max(o.shield, o.maxHp * LALTEN_SHIELD);
        ids.push(o.id);
      }
      if (ids.length) this.ev.push({ t: 'shield', id: g.id, ids });
    } else if (g.kind === 'thooki') {
      if (g.y < g.hy) return;
      g.cd -= dt;
      if (g.cd > 0) return;
      g.cd = THOOKI_EVERY;
      this.spit('bubble', g, g.x + this.rng.range(-40, 40));
    }
  }

  private spit(kind: SpitKind, from: Ghost, tx: number, mul = 1) {
    const k = SPITS[kind];
    const a = Math.atan2(WALL_Y - from.y, clamp(tx, 30, W - 30) - from.x);
    const s: Spit = {
      id: this.nextId++,
      kind,
      x: from.x,
      y: from.y + from.r * 0.4,
      vx: Math.cos(a) * k.speed,
      vy: Math.sin(a) * k.speed,
      r: k.r,
      hp: Math.max(1, REF_DPS * this.stage.hpScale * k.hp * mul),
      dmg: k.dmg,
      p: 0,
      dur: 0,
      x0: from.x,
      y0: from.y,
      tx,
      ty: WALL_Y,
      dead: false,
    };
    this.spits.push(s);
    this.ev.push({ t: 'spit', id: s.id, kind, from: from.id, x: s.x, y: s.y });
    return s;
  }

  private moveSpits() {
    for (const s of this.spits) {
      if (s.dead) continue;
      if (s.kind === 'pod') {
        s.p += DT / s.dur;
        const px = s.x;
        const py = s.y;
        s.x = s.x0 + (s.tx - s.x0) * s.p;
        s.y = s.y0 + (s.ty - s.y0) * s.p;
        s.vx = (s.x - px) / DT;
        s.vy = (s.y - py) / DT;
        if (s.p >= 1) {
          s.dead = true;
          this.ev.push({ t: 'podLand', id: s.id, x: s.tx, y: s.ty });
          if (this.ghosts.length < GHOST_CAP) this.spawnMob('chhota', s.tx, 0.8, s.ty, true);
        }
        continue;
      }
      s.x += s.vx * DT;
      s.y += s.vy * DT;
      if (s.y >= WALL_Y - 8) {
        s.dead = true;
        this.ev.push({ t: 'spitPop', id: s.id, kind: s.kind, x: s.x, y: s.y });
        this.hitWall(s.dmg, s.x, 'spit');
      }
    }
  }

  // ———————————————————— Boss ————————————————————

  private checkPhase(b: Boss) {
    const want = Math.min(b.phases - 1, Math.floor((1 - b.hp / b.maxHp) * b.phases));
    if (want > b.phase) {
      b.phase = want;
      this.ev.push({ t: 'bossPhase', id: b.id, phase: want });
    }
  }

  private summon(kind: MobKind, x: number, y: number, mul: number, shield = 0) {
    if (this.ghosts.length >= GHOST_CAP) return null;
    const g = this.spawnMob(kind, clamp(x, 40, W - 40), mul, y, true);
    if (shield > 0) g.shield = g.maxHp * shield;
    if (kind === 'thooki') g.hy = Math.max(g.hy, y);
    return g;
  }

  private moveBoss(b: Boss, dt: number, f: number) {
    if (b.enter) {
      b.y += 170 * DT;
      if (b.y >= BOSS_Y) {
        b.y = BOSS_Y;
        b.enter = false;
      }
      return;
    }
    if (f <= 0) return;
    const quick = 1 - 0.14 * b.phase;
    const mini = b.mini;
    const big = mini ? 0 : 1;
    // —— 移动 ——
    if (b.act === 'idle' && !b.biting) {
      const span = b.arche === 'raja' ? 90 : W / 2 - b.r - 40;
      const tx = clamp(b.homeX + Math.sin(b.mt * 0.55 + b.ph) * span, b.r + 10, W - b.r - 10);
      b.x += clamp(tx - b.x, -150 * dt, 150 * dt);
      if (b.arche === 'pehelwan') b.y += 6 * dt;
      else {
        const hy = b.arche === 'raja' ? b.hy || BOSS_Y : BOSS_Y;
        b.y += clamp(hy - b.y, -110 * dt, 110 * dt);
      }
    }
    // —— 蓄力 / 冲锋 ——
    if (b.act === 'windup') {
      b.actT -= dt;
      if (b.actT <= 0) {
        if (b.arche === 'nani') b.act = 'charge';
        else {
          // 摔跤手捶地：炮停火 + 震一下墙
          b.act = 'idle';
          const dur = 1 + 0.2 * b.phase;
          this.jam = Math.max(this.jam, dur);
          this.ev.push({ t: 'quake', x: b.x, y: b.y + b.r, kind: 'pound' });
          this.ev.push({ t: 'jam', dur });
          this.hitWall(mini ? 2 : 3, b.x, 'pound');
        }
      }
      return;
    }
    if (b.act === 'charge') {
      b.y += 950 * dt;
      const stop = WALL_Y - 230;
      if (b.y >= stop) {
        b.y = stop;
        b.act = 'back';
        this.ev.push({ t: 'quake', x: b.x, y: WALL_Y, kind: 'slam' });
        this.hitWall(mini ? 4 : 5, b.x, 'slam');
      }
      return;
    }
    if (b.act === 'back') {
      b.y -= 260 * dt;
      if (b.y <= BOSS_Y) {
        b.y = BOSS_Y;
        b.act = 'idle';
      }
      return;
    }
    // —— 招式 ——
    const cd = b.cds;
    for (let i = 0; i < cd.length; i++) if (cd[i]! > 0) cd[i] = cd[i]! - dt;
    const mul = 0.9;
    switch (b.arche) {
      case 'imli':
        if (cd[0]! <= 0) {
          cd[0] = 3.4 * quick;
          const n = 1 + big + (b.phase > 0 ? 1 : 0);
          for (let i = 0; i < n; i++) this.pod(b);
        }
        if (cd[1]! <= 0) {
          cd[1] = 9 * quick;
          const n = 3 + b.phase + big;
          for (let i = 0; i < n; i++)
            this.summon('ullu', this.rng.range(60, W - 60), -20 - i * 30, mul);
        }
        break;
      case 'nani':
        if (cd[0]! <= 0) {
          cd[0] = 8.5 * quick;
          b.act = 'windup';
          b.actT = 0.9;
          this.ev.push({ t: 'bossCast', id: b.id, kind: 'charge', x: b.x, dur: 0.9 });
        } else if (b.phase > 0 && cd[1]! <= 0) {
          cd[1] = 4.6 * quick;
          const n = 2 + big;
          for (let i = 0; i < n; i++)
            this.spit('pin', b, b.x + (i - (n - 1) / 2) * 170 + this.rng.range(-30, 30));
        }
        break;
      case 'pehelwan':
        if (cd[0]! <= 0) {
          cd[0] = 6.5 * quick;
          b.act = 'windup';
          b.actT = 0.8;
          this.ev.push({ t: 'bossCast', id: b.id, kind: 'pound', x: b.x, dur: 0.8 });
        } else if (b.phase > 0 && cd[1]! <= 0) {
          cd[1] = 10 * quick;
          for (let i = 0; i < 1 + big; i++)
            this.summon('matka', this.rng.range(80, W - 80), b.y + b.r + 20, mul);
        }
        break;
      case 'raja':
        if (cd[0]! <= 0) {
          cd[0] = 7 * quick;
          const fx = b.x;
          const fy = b.y;
          b.homeX = this.rng.range(140, W - 140);
          b.hy = this.rng.range(200, 400);
          b.x = b.homeX;
          b.y = b.hy;
          b.ph = -b.mt * 0.55;
          this.ev.push({ t: 'teleport', id: b.id, fx, fy, tx: b.x, ty: b.y });
          // 护卫还剩很多就不再补，免得越打越多
          const alive = this.ghosts.reduce((c, g) => c + (g.minion && !g.dead ? 1 : 0), 0);
          const n = alive >= 6 ? 0 : 2 + b.phase + big;
          for (let i = 0; i < n; i++)
            this.summon('chhota', b.x + (i - (n - 1) / 2) * 78, b.y + b.r + 40, mul, 0.35);
        }
        if (cd[1]! <= 0) {
          cd[1] = 3.6 * quick;
          const n = 1 + big + (b.phase > 1 ? 1 : 0);
          for (let i = 0; i < n; i++) this.spit('bolt', b, this.cart.x + (i - (n - 1) / 2) * 120);
        }
        break;
      case 'dhundh':
        if (cd[0]! <= 0) {
          cd[0] = 6 * quick;
          if (this.fogs.length < 3) {
            const fg: Fog = {
              id: this.nextId++,
              x: this.rng.range(140, W - 140),
              y: this.rng.range(420, 820),
              r: mini ? 150 : 175,
              life: 7,
              dead: false,
            };
            this.fogs.push(fg);
            this.ev.push({ t: 'fog', id: fg.id, x: fg.x, y: fg.y, r: fg.r, dur: fg.life });
          }
        }
        if (cd[1]! <= 0) {
          cd[1] = 7 * quick;
          const x = this.rng.range(120, W - 120);
          for (let i = 0; i < 2 + big; i++) this.summon('chotli', x, -20 - i * 46, mul);
          for (let i = 0; i < b.phase * 2; i++)
            this.summon('ullu', this.rng.range(60, W - 60), -20 - i * 30, mul);
        }
        if (cd[2]! <= 0) {
          cd[2] = 5 * quick;
          for (let i = 0; i < 1 + big; i++) this.spit('bubble', b, this.rng.range(80, W - 80), 1.5);
        }
        break;
    }
  }

  /** 罗望子荚：抛到墙前某处，落地变小鬼；飞行中可以打掉。 */
  private pod(b: Boss) {
    const k = SPITS.pod;
    const s: Spit = {
      id: this.nextId++,
      kind: 'pod',
      x: b.x,
      y: b.y,
      vx: 0,
      vy: 0,
      r: k.r,
      hp: Math.max(1, REF_DPS * this.stage.hpScale * k.hp),
      dmg: 0,
      p: 0,
      dur: 1.5,
      x0: b.x,
      y0: b.y,
      tx: this.rng.range(70, W - 70),
      ty: this.rng.range(520, 800),
      dead: false,
    };
    this.spits.push(s);
    this.ev.push({ t: 'spit', id: s.id, kind: 'pod', from: b.id, x: s.x, y: s.y });
  }

  private bossDown(b: Boss) {
    this.ev.push({ t: 'bossDown', id: b.id, arche: b.arche, x: b.x, y: b.y, mini: b.mini });
    this.bossState = 'done';
    // 小弟、泡泡、雾一起散掉
    for (const g of this.ghosts) if (!g.dead) this.kill(g, 'end');
    for (const s of this.spits) s.dead = true;
    for (const f of this.fogs) f.dead = true;
    this.spawns.length = 0;
    this.jam = 0;
  }

  // ———————————————————— 伙伴 / 装置 ————————————————————

  private buddies() {
    const cx = this.cart.x;
    if (this.cloudCd > 0) this.cloudCd -= DT;
    // —— 萤火虫环 ——
    const jl = this.lv('jugnu');
    const jn = at(NUM.jugnuN, jl) * (this.has('jhund') ? 2 : 1);
    while (this.jugnus.length < jn) this.jugnus.push({ id: this.nextId++, x: cx, y: CART_Y });
    if (jn) {
      const rx = 140 + 14 * jl;
      const ry = 105 + 10 * jl;
      const dmg = this.dmg * at(NUM.jugnuDmg, jl);
      const toxic = this.has('jhund');
      for (let i = 0; i < jn; i++) {
        const j = this.jugnus[i]!;
        const a = this.time * 2.6 + (i * TAU) / jn;
        j.x = cx + Math.cos(a) * rx;
        j.y = CART_Y - 70 + Math.sin(a) * ry;
        for (const g of this.ghosts) {
          if (g.dead || g.enter || g.jc > 0) continue;
          const rr = g.r + 16;
          if ((g.x - j.x) ** 2 + (g.y - j.y) ** 2 > rr * rr) continue;
          g.jc = 0.45;
          this.hurt(g, dmg, 'jugnu', j.x, j.y, false);
          if (toxic && !g.dead) this.addPoison(g, 2);
        }
      }
    }
    // —— 风筝 ——
    const pl = this.lv('patang');
    const kn = pl ? (this.has('baazi') ? 3 : 1) : 0;
    while (this.kites.length < kn) {
      this.kites.push({ id: this.nextId++, x: W / 2, y: 420 });
      this.kiteCd.push(1 + this.kites.length * 0.6);
    }
    for (let i = 0; i < kn; i++) {
      const k = this.kites[i]!;
      k.x = W / 2 + Math.sin(this.time * 0.6 + i * 2.1) * 250;
      k.y = 400 + Math.sin(this.time * 0.93 + i * 1.7) * 90 + i * 30;
      this.kiteCd[i]! -= DT;
      if (this.kiteCd[i]! > 0) continue;
      const tg = this.crowd();
      if (!tg) {
        this.kiteCd[i] = 0.3;
        continue;
      }
      this.kiteCd[i] = at(NUM.patangEvery, pl);
      const dur = 0.55;
      const p: Patakha = {
        id: this.nextId++,
        x: k.x,
        y: k.y,
        x0: k.x,
        y0: k.y,
        tx: tg.x + tg.vx * dur,
        ty: tg.y + tg.vy * dur,
        p: 0,
        dur,
        dmg: this.dmg * at(NUM.patangDmg, pl),
        r: NUM.patangR,
        dead: false,
      };
      this.patakhas.push(p);
      this.ev.push({ t: 'throw', id: p.id, kite: k.id, x: p.x, y: p.y, tx: p.tx, ty: p.ty });
    }
    for (const p of this.patakhas) {
      p.p += DT / p.dur;
      p.x = p.x0 + (p.tx - p.x0) * p.p;
      p.y = p.y0 + (p.ty - p.y0) * p.p;
      if (p.p >= 1) {
        p.dead = true;
        this.blasts.push({ x: p.tx, y: p.ty, r: p.r, dmg: p.dmg, src: 'patakha' });
        this.ev.push({ t: 'explode', x: p.tx, y: p.ty, r: p.r, src: 'patakha' });
      }
    }
    // —— 鼓 ——
    const dl = this.lv('dhol');
    if (dl) {
      this.dholT -= DT;
      if (this.dholT <= 0) {
        const near = this.ghosts.filter((g) => !g.dead && !g.enter && g.y > WALL_Y - DHOL_REACH);
        if (!near.length) this.dholT = 0.25;
        else {
          this.dholT = at(NUM.dholEvery, dl);
          const salted = this.has('nagada');
          const push = at(NUM.dholPush, dl);
          for (const g of near) {
            g.kb = Math.max(g.kb, g.kind === 'boss' ? push * 0.25 : push);
            if (!salted) continue;
            if (g.kind !== 'jhaadu') {
              g.slow = Math.max(
                g.slowT > 0 ? g.slow : 0,
                NUM.nagadaSlow * (g.kind === 'boss' ? 0.5 : 1),
              );
              g.slowT = Math.max(g.slowT, NUM.nagadaSlowSec);
            }
            this.hurt(g, this.dmg * NUM.nagadaDmg, 'dhol', g.x, g.y, false);
          }
          this.ev.push({
            t: 'shock',
            x: cx,
            y: WALL_Y,
            reach: DHOL_REACH,
            salted,
            ids: near.map((g) => g.id),
          });
        }
      }
    }
    // —— 毒雾 ——
    for (const c of this.clouds) {
      c.life -= DT;
      if (c.life <= 0) {
        c.dead = true;
        continue;
      }
      c.tick -= DT;
      if (c.tick > 0) continue;
      c.tick = NUM.cloudTick;
      for (const g of this.ghosts) {
        if (g.dead || g.enter) continue;
        const rr = c.r + g.r * 0.5;
        if ((g.x - c.x) ** 2 + (g.y - c.y) ** 2 < rr * rr) this.addPoison(g, 1);
      }
    }
    for (const f of this.fogs) {
      f.life -= DT;
      if (f.life <= 0) f.dead = true;
    }
  }

  /** 风筝的目标：周围鬼最多的那只（平手挑离墙近的）。 */
  private crowd(): Ghost | null {
    let best: Ghost | null = null;
    let bv = -1;
    for (const g of this.ghosts) {
      if (g.dead || g.enter || g.y < 20) continue;
      let v = g.y / 2000 + (g.kind === 'boss' ? 1.5 : 0);
      for (const o of this.ghosts)
        if (!o.dead && (o.x - g.x) ** 2 + (o.y - g.y) ** 2 < 110 * 110) v += 1;
      if (v > bv) {
        bv = v;
        best = g;
      }
    }
    return best;
  }

  // ———————————————————— 经验 / 选卡 ————————————————————

  private moveOrbs() {
    const tx = this.cart.x;
    const ty = CART_Y - 20;
    for (const o of this.orbs) {
      o.age += DT;
      const dx = tx - o.x;
      const dy = ty - o.y;
      const d = Math.hypot(dx, dy);
      // 先原地飘一下，再加速飞向炮车
      const sp = o.age < 0.25 ? 40 : 260 + (o.age - 0.25) * 2200;
      if (d < 34 || d < sp * DT) {
        o.dead = true;
        this.gainXp(o.v);
        continue;
      }
      o.x += (dx / d) * sp * DT;
      o.y += (dy / d) * sp * DT;
    }
  }

  private gainXp(v: number) {
    this.xp += v * this.loadout.xp;
    this.ev.push({ t: 'xp', v, xp: this.xp, need: xpNeed(this.level) });
    if (this.state === 'play' && this.ending < 0 && this.xp >= xpNeed(this.level))
      this.openPick(false);
  }

  private openPick(start: boolean) {
    this.choices = drawCards(this.cardRng, this.build, 3);
    if (!this.choices.length) return;
    this.pickIsStart = start;
    this.state = 'pick';
    this.ev.push({
      t: 'levelup',
      level: this.level + (start ? 0 : 1),
      start,
      choices: this.choices,
    });
  }

  private take(c: Card) {
    applyCard(this.build, c);
    this.ev.push({ t: 'card', id: c.id, level: c.level, evo: c.evo });
    if (c.evo) {
      const e = EVOS[c.id as EvoId];
      this.ev.push({ t: 'evolve', id: e.id, from: e.a, with: e.b });
      return;
    }
    switch (c.id) {
      case 'deewar': {
        const add = Math.round(WALL_HP * this.loadout.wall * NUM.deewarMax);
        this.wallMax += add;
        this.heal(add + this.wallMax * NUM.deewarHeal);
        break;
      }
      case 'chai':
        this.heal(this.wallMax * NUM.chaiHeal);
        break;
      case 'dhol':
        if (c.level === 1) this.dholT = 1.5;
        break;
    }
  }

  private upkeep() {
    const ll = this.lv('lepa');
    if (ll && this.wall < this.wallMax && this.tick % 30 === 0)
      this.wall = Math.min(this.wallMax, this.wall + this.wallMax * at(NUM.lepa, ll) * 0.5);
  }

  // ———————————————————— 过关 / 下一段 ————————————————————

  private checkEnd() {
    if (this.state !== 'play') return;
    if (this.ending >= 0) {
      this.ending -= DT;
      if (this.ending > 0) return;
      if (this.endless) {
        this.nextSegment();
        return;
      }
      this.state = 'won';
      this.ev.push({ t: 'won' });
      return;
    }
    const s = this.stage;
    const wavesDone = this.waveIdx >= s.waves.length && this.spawns.length === 0;
    const done = s.boss ? this.bossState === 'done' : wavesDone && this.ghosts.length === 0;
    if (done) this.ending = 1.4;
  }

  private nextSegment() {
    this.segment++;
    this.stage = this.endless!(this.segment);
    this.waveIdx = -1;
    this.waveT = 0;
    this.groupIdx = 0;
    this.gap = 1.5;
    this.resting = true;
    this.bossState = 'none';
    this.ending = -1;
    this.heal(this.wallMax * 0.2);
    this.addBombs(1);
    this.ev.push({ t: 'segment', n: this.segment });
  }
}
