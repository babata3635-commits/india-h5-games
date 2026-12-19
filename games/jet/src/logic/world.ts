/**
 * Jugaad Jet 的纯逻辑（不依赖 Phaser）：竖版弹幕射击。
 *
 * 坐标 = 逻辑像素，场地 W×H（720×1280），原点在左上，y 向下。固定步长 DT = 1/60 秒，
 * 逻辑里不用 Math.random：同一关 + 同一串输入（每步的 target、何时放炸弹）结果永远一样。
 * 角度都是 atan2(dy, dx)：0 朝右，π/2 朝下，-π/2 朝上。
 *
 * 数值：玩家每发子弹的伤害 = stage.power × 武器系数，敌人血量 = REF_DPS × power × “几秒打死”，
 * 所以关卡越往后数字越大，但手感只取决于“敌人血量 / 玩家秒伤”这个比值。
 * 分数不跟 power 走（击杀分 + 宝石 + 过关奖励），方便服务端做上限校验。
 *
 * 渲染层只需要：每帧调 step(target)，按 id 同步 enemies / bullets / ebullets / pickups / beams，
 * 再把返回的事件拿去播音效和特效。
 */
import { makeRng, type Rng } from '../../../_kit/src/td';

export const W = 720;
export const H = 1280;
export const DT = 1 / 60;

/** 玩家判定点半径（立绘有 120px 高，判定点很小是这类游戏的惯例）。 */
export const PLAYER_R = 9;
export const PLAYER_SPEED = 2400;
export const MAX_HP = 3;
export const MAX_BOMBS = 5;
export const MAX_LEVEL = 8;
export const INVULN_HIT = 1.6;
export const INVULN_BOMB = 2;
export const INVULN_REVIVE = 3;
export const MAGNET_R = 140;
export const PICK_R = 44;
/** 场上敌弹上限：到了就不再发新的。 */
export const EB_CAP = 250;
/** 参考秒伤（每 1 点 power）：spark 3 级贴脸全中。敌人血量以它为单位。 */
export const REF_DPS = 18;
/** 敌弹 / 敌机判定比画面小一圈：碰撞半径 = r × 这个系数 + PLAYER_R。 */
export const EB_HIT = 0.7;
export const BODY_HIT = 0.75;
/** 被打中时清掉这个范围内的敌弹。 */
export const HIT_CLEAR_R = 240;
export const BOSS_Y = 230;
export const BOSS_R = { mini: 68, big: 96 } as const;
/** 炸弹对 Boss 造成最大血量的这个比例。 */
export const BOMB_BOSS_FRAC = 0.06;
/** 炸弹对普通敌人的伤害：相当于参考秒伤打这么多秒（tank / carrier 这种厚的炸不死）。 */
export const BOMB_SEC = 3;

export type WeaponType = 'spark' | 'chakri' | 'rocket';
export type EnemyKind =
  'puff' | 'zig' | 'gunner' | 'diver' | 'spinner' | 'tank' | 'mine' | 'carrier' | 'boss';
export type MobKind = Exclude<EnemyKind, 'boss'>;
export type BossArche = 'chimney' | 'pankha' | 'genset' | 'tanker' | 'kabaad';
/** 玩家子弹：spark 直射、chakri 扇形弹、rocket 追踪火箭、stream 火箭武器附带的细直射。 */
export type BulletKind = 'spark' | 'chakri' | 'rocket' | 'stream';
export type EBulletKind = 'small' | 'round' | 'big';
export type PickupKind = 'p' | 'w_spark' | 'w_chakri' | 'w_rocket' | 'gem' | 'heart' | 'bomb';
export type Formation = 'line' | 'vee' | 'column' | 'snake' | 'arc' | 'diag' | 'scatter';

export const EB_R: Record<EBulletKind, number> = { small: 7, round: 11, big: 17 };

/** 普通敌人：r 画面半径，hp = 参考秒伤要打几秒，score 击杀分。 */
export const KINDS: Record<MobKind, { r: number; hp: number; score: number; desc: string }> = {
  puff: { r: 22, hp: 0.12, score: 10, desc: '小烟雾无人机，直直往下飞（也会走弧线、斜线）' },
  zig: { r: 22, hp: 0.16, score: 15, desc: '左右摆的蛇形机' },
  gunner: { r: 30, hp: 0.8, score: 40, desc: '飞进来悬停，朝玩家打瞄准弹，几秒后飞走' },
  diver: { r: 26, hp: 0.45, score: 30, desc: '进场停一下（dash 事件），然后朝玩家当时的位置俯冲' },
  spinner: { r: 34, hp: 1.4, score: 60, desc: '悬停，转着圈放环形弹' },
  tank: { r: 52, hp: 4.5, score: 120, desc: '又大又慢，打扇形弹，必掉 p' },
  mine: { r: 28, hp: 0.6, score: 30, desc: '慢慢飘下来，被打爆时放一圈子弹' },
  carrier: { r: 60, hp: 6, score: 150, desc: '慢速母舰，悬停着不断放出 puff' },
};

export const BOSSES: Record<BossArche, { name: string; desc: string }> = {
  chimney: { name: 'Dhuan Dada', desc: '大烟囱：扇形弹 + 瞄准连发，后面加环形弹和光柱' },
  pankha: { name: 'Toofan Pankha', desc: '巨型吊扇：螺旋弹，会放小兵' },
  genset: { name: 'Genset Raja', desc: '柴油发电机：竖直光柱（先预警）+ 瞄准连发' },
  tanker: { name: 'Tanker Tau', desc: '油罐车：放小兵 + 大扇形弹墙' },
  kabaad: { name: 'Kabaad King', desc: '废铁机甲：慢速大环形弹 + 快速瞄准弹 + 地雷' },
};
export const BOSS_ORDER: BossArche[] = ['chimney', 'pankha', 'genset', 'tanker', 'kabaad'];
export const SCORE = {
  miniBoss: 800,
  boss: 2000,
  gem: 25,
  /** 满级后再吃 p。 */
  pMax: 50,
  clearPerHp: 100,
  noHit: 300,
} as const;

export interface WaveDef {
  /** 关内时间（秒）。场上清空时会提前放下一波。 */
  t: number;
  kind: MobKind;
  form: Formation;
  count: number;
  /** 队形中心 x；arc / diag 不用。 */
  x: number;
  /** 悬停类（gunner / spinner / carrier）的悬停高度、diver 的停顿高度、arc 的入场高度。 */
  y: number;
  /** arc / diag 从哪一侧进：-1 左，1 右。 */
  side: -1 | 1;
  /** column / snake / arc / diag / scatter 里前后两架的间隔（秒）。 */
  gap: number;
  /** line / vee 里相邻两架的横向间距。 */
  spread: number;
  hpMul: number;
  /** 这一波中间那架带的道具（打掉才掉）。 */
  drop: PickupKind | null;
}
export interface BossDef {
  arche: BossArche;
  mini: boolean;
  /** 血量 = 参考秒伤打这么多秒。 */
  hpSec: number;
}
export interface StageDef {
  n: number;
  seed: number;
  /** 玩家伤害基数（敌人血量同步涨）。 */
  power: number;
  /** 敌人血量系数。 */
  hpK: number;
  /** 敌弹速度系数（上限 1.5）。 */
  bulletSpeed: number;
  /** 敌弹数量系数（0.6–1.45）。 */
  density: number;
  /** 敌人开火频率系数。 */
  rate: number;
  /** puff / zig 顺手打一发瞄准弹的概率。 */
  pester: number;
  waves: WaveDef[];
  boss: BossDef | null;
}
/** 无尽模式：第 i 段（一段 = 一串波次 + 一个 Boss），打完接下一段，玩家状态不重置。 */
export type EndlessGen = (segment: number) => StageDef;

export interface Player {
  x: number;
  y: number;
  hp: number;
  /** 还剩几秒无敌。 */
  invuln: number;
}
export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  maxHp: number;
  /** 朝向（diver 瞄准方向、spinner 自转、其余为飞行方向）。 */
  angle: number;
  age: number;
  score: number;
  /** 带着的道具（渲染层可以给它加个光圈）。 */
  carry: PickupKind | null;
  /** Boss 或 carrier 放出来的小兵。 */
  minion: boolean;
  /** 进场中的 Boss：不吃伤害。 */
  shield: boolean;
  dead: boolean;
  // —— 以下是内部状态 ——
  path: 'down' | 'sine' | 'arc' | 'hover' | 'dive';
  /** 0 进场，1 悬停 / 停顿，2 离场 / 俯冲。 */
  mode: number;
  sp: number;
  dx: number;
  x0: number;
  ax: number;
  ay: number;
  ph: number;
  dir: number;
  tm: number;
  cd: number;
  n: number;
}
export interface Boss extends Enemy {
  arche: BossArche;
  mini: boolean;
  /** 当前阶段，从 0 开始。 */
  phase: number;
  phases: number;
  cds: number[];
  spin: number;
  ring: number;
  flip: number;
}
export interface Bullet {
  id: number;
  kind: BulletKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  angle: number;
  dmg: number;
  life: number;
  tg: Enemy | null;
  dead: boolean;
}
export interface EBullet {
  id: number;
  kind: EBulletKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dead: boolean;
}
export interface Pickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dead: boolean;
}
/** 竖直光柱：warn > 0 时只是预警，之后 on = true 持续 life 秒，期间碰到就掉血。 */
export interface Beam {
  id: number;
  x: number;
  w: number;
  /** 光柱顶端（Boss 的 y）。 */
  y: number;
  warn: number;
  life: number;
  on: boolean;
  dead: boolean;
}

export type Ev =
  | { t: 'spawn'; id: number; kind: EnemyKind }
  | { t: 'hit'; id: number; dmg: number; x: number; y: number }
  | { t: 'kill'; id: number; kind: EnemyKind; x: number; y: number; score: number; r: number }
  /** 玩家开火（约每 0.1 秒最多一次，给音效用）。 */
  | { t: 'shoot'; weapon: WeaponType; level: number }
  /** 敌人开火（同样节流）。 */
  | { t: 'ebShoot'; kind: EBulletKind; x: number; y: number }
  | { t: 'drop'; id: number; kind: PickupKind; x: number; y: number }
  | { t: 'pickup'; kind: PickupKind; x: number; y: number }
  /** 武器换了或升 / 降级了。 */
  | { t: 'weapon'; type: WeaponType; level: number; up: boolean }
  | { t: 'playerHit'; hp: number; x: number; y: number }
  | { t: 'bomb'; x: number; y: number }
  | { t: 'revive' }
  /** diver 停住瞄准，0.75 秒后俯冲。 */
  | { t: 'dash'; id: number }
  | { t: 'bossIn'; id: number; arche: BossArche; mini: boolean }
  | { t: 'bossPhase'; id: number; phase: number }
  | { t: 'bossDown'; id: number; x: number; y: number; mini: boolean }
  | { t: 'beamWarn'; id: number; x: number; w: number; dur: number }
  | { t: 'beam'; id: number; x: number; w: number; dur: number }
  /** 屏幕中间的大字：'warning'（Boss 要来了）、'segment'（无尽模式进入第 n 段）。 */
  | { t: 'waveText'; text: 'warning' | 'segment'; n: number }
  | { t: 'won' }
  | { t: 'lost' };

export type State = 'play' | 'won' | 'lost';

// ———————————————————— 武器 ————————————————————

/** 各等级的总威力：1 级 1.0，8 级 2.75。 */
const lv = (level: number) => 1 + 0.25 * (level - 1);
const SPARK_N = [1, 2, 2, 3, 3, 4, 5, 5];
const SPARK_BIG = [0, 0, 1, 0, 1, 0, 0, 1];
const CHAKRI_N = [3, 3, 5, 5, 7, 7, 9, 9];
const CHAKRI_DEG = [18, 26, 36, 46, 54, 62, 70, 78];
const ROCKET_N = [1, 2, 2, 3, 3, 4, 4, 5];
const SPARK_EVERY = 5;
const CHAKRI_EVERY = 8;
const STREAM_EVERY = 6;
const ROCKET_EVERY = 36;
/** 相对 spark 的总秒伤：chakri 总量大但散，rocket 总量小但自己找目标。 */
const CHAKRI_TOTAL = 1.7;
const STREAM_TOTAL = 0.3;
const ROCKET_TOTAL = 0.5;
const ROCKET_SPEED = 760;
const ROCKET_TURN = 6;

/** 某武器某等级的理论秒伤（每 1 点 power，全部命中）。给调数值和结算界面用。 */
export function weaponDps(type: WeaponType, level: number) {
  const base = (60 / SPARK_EVERY) * lv(level);
  return type === 'spark'
    ? base
    : type === 'chakri'
      ? base * CHAKRI_TOTAL
      : base * (STREAM_TOTAL + ROCKET_TOTAL);
}

// ———————————————————— Boss 招式 ————————————————————

type Atk =
  /** 扇形：n 发，相邻夹角 gap（弧度）；aimed 时对准玩家，否则朝下并左右交替偏一点。 */
  | {
      a: 'fan';
      n: number;
      gap: number;
      every: number;
      speed: number;
      kind: EBulletKind;
      aimed: boolean;
    }
  /** 环形：n 发均匀一圈，每次转一个偏移。 */
  | { a: 'ring'; n: number; every: number; speed: number; kind: EBulletKind }
  /** 螺旋：arms 条臂，每 every 秒各出一发，角度按 turn（弧度/秒）转。 */
  | { a: 'spiral'; arms: number; turn: number; every: number; speed: number; kind: EBulletKind }
  /** 瞄准连发：同一方向 n 发，速度递减，飞出来是一串。 */
  | { a: 'burst'; n: number; every: number; speed: number; kind: EBulletKind }
  /** 竖直光柱：lanes 道，第一道对准玩家当前位置，先预警 warn 秒。 */
  | { a: 'beam'; lanes: number; every: number }
  | { a: 'minion'; kind: MobKind; n: number; every: number };

const BEAM_WARN = 0.95;
const BEAM_LIFE = 0.7;
const BEAM_W = 110;

/** 每个原型 3 个阶段；小 Boss 只用前两个。 */
const BOSS_PHASES: Record<BossArche, Atk[][]> = {
  chimney: [
    [
      { a: 'fan', n: 5, gap: 0.2, every: 1.6, speed: 250, kind: 'round', aimed: true },
      { a: 'burst', n: 3, every: 2.7, speed: 330, kind: 'small' },
    ],
    [
      { a: 'ring', n: 12, every: 2.0, speed: 210, kind: 'round' },
      { a: 'fan', n: 3, gap: 0.24, every: 1.3, speed: 290, kind: 'small', aimed: true },
    ],
    [
      { a: 'beam', lanes: 1, every: 3.6 },
      { a: 'ring', n: 10, every: 2.3, speed: 220, kind: 'round' },
      { a: 'burst', n: 4, every: 2.1, speed: 340, kind: 'small' },
    ],
  ],
  pankha: [
    [{ a: 'spiral', arms: 2, turn: 1.7, every: 0.17, speed: 230, kind: 'small' }],
    [
      { a: 'spiral', arms: 3, turn: -1.3, every: 0.24, speed: 220, kind: 'small' },
      { a: 'minion', kind: 'puff', n: 2, every: 4.5 },
    ],
    [
      { a: 'spiral', arms: 2, turn: 2.3, every: 0.15, speed: 250, kind: 'small' },
      { a: 'ring', n: 10, every: 2.8, speed: 170, kind: 'big' },
    ],
  ],
  genset: [
    [
      { a: 'burst', n: 4, every: 1.9, speed: 330, kind: 'small' },
      { a: 'beam', lanes: 1, every: 4.2 },
    ],
    [
      { a: 'beam', lanes: 2, every: 3.7 },
      { a: 'fan', n: 5, gap: 0.22, every: 1.7, speed: 250, kind: 'round', aimed: true },
    ],
    [
      { a: 'beam', lanes: 3, every: 3.5 },
      { a: 'ring', n: 12, every: 2.1, speed: 210, kind: 'round' },
    ],
  ],
  tanker: [
    [
      { a: 'minion', kind: 'zig', n: 3, every: 5 },
      { a: 'fan', n: 7, gap: 0.26, every: 1.8, speed: 230, kind: 'round', aimed: false },
    ],
    [
      { a: 'minion', kind: 'gunner', n: 1, every: 7 },
      { a: 'ring', n: 14, every: 2.2, speed: 200, kind: 'round' },
    ],
    [
      { a: 'spiral', arms: 2, turn: 1.5, every: 0.2, speed: 230, kind: 'small' },
      { a: 'fan', n: 5, gap: 0.2, every: 1.9, speed: 270, kind: 'round', aimed: true },
    ],
  ],
  kabaad: [
    [
      { a: 'ring', n: 10, every: 2.3, speed: 160, kind: 'big' },
      { a: 'burst', n: 3, every: 1.6, speed: 320, kind: 'small' },
    ],
    [
      { a: 'fan', n: 3, gap: 0.2, every: 1.25, speed: 300, kind: 'small', aimed: true },
      { a: 'minion', kind: 'mine', n: 2, every: 6 },
    ],
    [
      { a: 'spiral', arms: 4, turn: 0.9, every: 0.32, speed: 190, kind: 'round' },
      { a: 'beam', lanes: 1, every: 4.4 },
    ],
  ],
};
/** Boss 各阶段有哪些招（给渲染层 / 文档看）。 */
export function bossAttacks(arche: BossArche, phase: number): string[] {
  return (BOSS_PHASES[arche][phase] ?? []).map((a) => a.a);
}

const HOVER_TIME: Partial<Record<MobKind, number>> = { gunner: 5, spinner: 7, carrier: 13 };
const DOWN = Math.PI / 2;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function compact<T extends { dead: boolean }>(list: T[]) {
  let j = 0;
  for (let i = 0; i < list.length; i++) {
    const o = list[i]!;
    if (!o.dead) list[j++] = o;
  }
  list.length = j;
}

interface Spawn {
  at: number;
  kind: MobKind;
  x: number;
  y: number;
  wave: WaveDef;
  carry: PickupKind | null;
  ph: number;
}

export class World {
  stage: StageDef;
  /** 无尽模式当前第几段（从 0 开始）；战役模式恒为 0。 */
  segment = 0;
  state: State = 'play';
  time = 0;
  /** 当前关（段）内的时间：场上清空时会往前跳到下一波。 */
  stageT = 0;
  score = 0;
  /** 玩家被打中的次数。 */
  hits = 0;
  kills = 0;
  bombs = 1;
  player: Player = { x: W / 2, y: H - 240, hp: MAX_HP, invuln: 0 };
  weapon: { type: WeaponType; level: number } = { type: 'spark', level: 2 };
  enemies: Enemy[] = [];
  /** 玩家子弹。 */
  bullets: Bullet[] = [];
  /** 敌弹。 */
  ebullets: EBullet[] = [];
  pickups: Pickup[] = [];
  beams: Beam[] = [];
  /** 场上的 Boss（它同时也在 enemies 里，kind = 'boss'）。 */
  boss: Boss | null = null;

  private readonly endless: EndlessGen | null;
  private rng: Rng;
  private nextId = 1;
  private tick = 0;
  private ev: Ev[] = [];
  private waveIdx = 0;
  private spawns: Spawn[] = [];
  private bossState: 'none' | 'warn' | 'in' | 'done' = 'none';
  private bossWait = 0;
  private ending = -1;
  private lastShootEv = -99;
  private lastEbEv = -99;

  constructor(stage: StageDef | null, endless: EndlessGen | null = null) {
    this.endless = endless;
    const first = stage ?? endless?.(0);
    if (!first) throw new Error('World needs a stage or an endless generator');
    this.stage = first;
    this.rng = makeRng(first.seed);
    this.bossState = first.boss ? 'none' : 'done';
  }

  get isEndless() {
    return this.endless !== null;
  }
  /** 还剩几秒无敌（= player.invuln）。 */
  get invuln() {
    return this.player.invuln;
  }
  /** 当前武器的每发伤害基数（= stage.power）。 */
  get power() {
    return this.stage.power;
  }

  /** 3 星 = 一次没被打中；2 星 = 只被打中 1 次；其余 1 星。没过关 0 星。 */
  stars() {
    if (this.state !== 'won') return 0;
    return this.hits === 0 ? 3 : this.hits === 1 ? 2 : 1;
  }
  /** 过关奖励：剩余血量 × 100，一次没被打中再 +300。 */
  clearBonus() {
    return this.player.hp * SCORE.clearPerHp + (this.hits === 0 ? SCORE.noHit : 0);
  }
  /** 结算分：过关时 = score + 过关奖励；没过关 / 无尽模式 = score。 */
  finalScore() {
    return this.score + (this.state === 'won' ? this.clearBonus() : 0);
  }

  // ———————————————————— 外部操作 ————————————————————

  /** 放炸弹（Mega Anaar）。事件会跟下一次 step 一起返回。 */
  useBomb(): boolean {
    if (this.state !== 'play' || this.bombs <= 0) return false;
    this.bombs--;
    const p = this.player;
    this.ev.push({ t: 'bomb', x: p.x, y: p.y });
    this.clearThreats();
    const dmg = Math.round(REF_DPS * this.stage.power * this.stage.hpK * BOMB_SEC);
    for (const e of [...this.enemies]) {
      if (e.dead || e.y < -e.r || e.shield) continue;
      this.damage(e, e.kind === 'boss' ? Math.ceil(e.maxHp * BOMB_BOSS_FRAC) : dmg, e.x, e.y, true);
    }
    p.invuln = Math.max(p.invuln, INVULN_BOMB);
    return true;
  }
  addBombs(n: number) {
    this.bombs = clamp(this.bombs + n, 0, MAX_BOMBS);
  }
  /** 复活：满血、清弹、3 秒无敌。次数上限由场景管。 */
  revive() {
    if (this.state !== 'lost') return false;
    this.state = 'play';
    this.player.hp = MAX_HP;
    this.player.invuln = INVULN_REVIVE;
    this.clearThreats();
    this.ev.push({ t: 'revive' });
    return true;
  }

  // ———————————————————— 主循环 ————————————————————

  /** 推进一个 DT。target 是手指对应的场地坐标（null = 没按着，飞机不动）。 */
  step(target: { x: number; y: number } | null): Ev[] {
    if (this.state !== 'play') return this.flush();
    this.tick++;
    this.time += DT;
    this.stageT += DT;
    const p = this.player;
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - DT);
    if (target) {
      const dx = target.x - p.x;
      const dy = target.y - p.y;
      const d = Math.hypot(dx, dy);
      const max = PLAYER_SPEED * DT;
      const k = d > max ? max / d : 1;
      p.x = clamp(p.x + dx * k, 24, W - 24);
      p.y = clamp(p.y + dy * k, 60, H - 40);
    }
    this.runWaves();
    if (this.ending < 0) this.fire();
    this.moveBullets();
    this.moveEnemies();
    this.moveEBullets();
    this.moveBeams();
    this.movePickups();
    compact(this.enemies);
    compact(this.bullets);
    compact(this.ebullets);
    compact(this.pickups);
    compact(this.beams);
    this.checkPlayerHit();
    this.checkClear();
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
    // 场上空了就别干等
    if (
      this.waveIdx < waves.length &&
      this.enemies.length === 0 &&
      this.spawns.length === 0 &&
      waves[this.waveIdx]!.t - this.stageT > 1.2
    )
      this.stageT = waves[this.waveIdx]!.t - 1.2;
    while (this.waveIdx < waves.length && waves[this.waveIdx]!.t <= this.stageT)
      this.launch(waves[this.waveIdx++]!);
    if (this.spawns.length) {
      let j = 0;
      for (const s of this.spawns) {
        if (s.at <= this.stageT) this.spawnMob(s.kind, s.x, s.y, s.wave, s.carry, s.ph);
        else this.spawns[j++] = s;
      }
      this.spawns.length = j;
    }
    // Boss：波次放完、场上清空（或等了 8 秒）就预警，1.6 秒后进场
    if (this.bossState === 'none' && this.waveIdx >= waves.length && this.spawns.length === 0) {
      this.bossWait += DT;
      if (this.enemies.length === 0 || this.bossWait > 8) {
        this.bossState = 'warn';
        this.bossWait = 1.6;
        this.ev.push({ t: 'waveText', text: 'warning', n: this.stage.n });
      }
    } else if (this.bossState === 'warn') {
      this.bossWait -= DT;
      if (this.bossWait <= 0) this.spawnBoss(this.stage.boss!);
    }
  }

  private launch(w: WaveDef) {
    const n = w.count;
    const mid = (n - 1) / 2;
    const carryAt = Math.floor(mid);
    const ph = this.rng.range(0, Math.PI * 2);
    for (let i = 0; i < n; i++) {
      let x = w.x;
      let y = -40;
      let at = 0;
      switch (w.form) {
        case 'line':
          x = w.x + (i - mid) * w.spread;
          break;
        case 'vee':
          // 中间那架打头，两翼依次晚一点
          x = w.x + (i - mid) * w.spread;
          at = Math.abs(i - mid) * 0.22;
          break;
        case 'column':
        case 'snake':
          at = i * w.gap;
          break;
        case 'arc':
          x = w.side < 0 ? -30 : W + 30;
          y = w.y;
          at = i * w.gap;
          break;
        case 'diag':
          x = w.side < 0 ? 70 : W - 70;
          at = i * w.gap;
          break;
        case 'scatter':
          x = this.rng.range(70, W - 70);
          at = i * w.gap;
          break;
      }
      this.spawns.push({
        at: this.stageT + at,
        kind: w.kind,
        x: clamp(x, w.form === 'arc' ? -40 : 40, w.form === 'arc' ? W + 40 : W - 40),
        y,
        wave: w,
        carry: i === carryAt ? w.drop : null,
        ph,
      });
    }
  }

  private mobHp(kind: MobKind, hpMul: number) {
    const s = this.stage;
    return Math.max(1, Math.round(REF_DPS * s.power * KINDS[kind].hp * s.hpK * hpMul));
  }

  private makeEnemy(kind: EnemyKind, x: number, y: number, r: number, hp: number): Enemy {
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
      angle: DOWN,
      age: 0,
      score: 0,
      carry: null,
      minion: false,
      shield: false,
      dead: false,
      path: 'down',
      mode: 0,
      sp: 0,
      dx: 0,
      x0: x,
      ax: x,
      ay: 0,
      ph: 0,
      dir: 1,
      tm: 0,
      cd: 0,
      n: 0,
    };
  }

  private spawnMob(
    kind: MobKind,
    x: number,
    y: number,
    w: WaveDef | null,
    carry: PickupKind | null,
    ph: number,
  ) {
    const k = KINDS[kind];
    const e = this.makeEnemy(kind, x, y, k.r, this.mobHp(kind, w?.hpMul ?? 1));
    const s = this.stage;
    e.score = k.score;
    e.carry = carry;
    e.ph = ph;
    const form = w?.form ?? 'line';
    switch (kind) {
      case 'puff':
      case 'zig': {
        e.sp = kind === 'puff' ? 200 : 170;
        if (form === 'arc') {
          e.path = 'arc';
          e.dir = w!.side;
          e.sp = 280;
        } else if (form === 'diag') {
          e.dx = -w!.side * 125;
        } else if (kind === 'zig' || form === 'snake') {
          e.path = 'sine';
          // 一串里每架出生时间不同、相位相同，飞出来就是一条蛇
          e.ph = form === 'snake' ? 0 : ph + x * 0.01;
          e.dx = form === 'snake' ? 150 : 90;
          e.x0 = clamp(x, 60 + e.dx, W - 60 - e.dx);
        }
        // 偶尔顺手打一发
        e.cd = this.rng.next() < s.pester ? this.rng.range(0.9, 2.2) : Infinity;
        break;
      }
      case 'gunner':
      case 'spinner':
      case 'carrier':
        e.path = 'hover';
        e.ax = x;
        e.ay = (w?.y ?? 260) + this.rng.range(-20, 20);
        e.tm = HOVER_TIME[kind]!;
        e.cd = kind === 'carrier' ? 1.2 : this.rng.range(0.5, 1.1);
        break;
      case 'diver':
        e.path = 'dive';
        e.ay = (w?.y ?? 200) + this.rng.range(-40, 40);
        break;
      case 'tank':
        e.sp = 46;
        e.cd = 1.6;
        break;
      case 'mine':
        e.sp = 88;
        e.dx = this.rng.range(-28, 28);
        break;
    }
    this.enemies.push(e);
    this.ev.push({ t: 'spawn', id: e.id, kind });
    return e;
  }

  private spawnBoss(def: BossDef) {
    const s = this.stage;
    const hp = Math.max(1, Math.round(REF_DPS * s.power * def.hpSec * s.hpK));
    const base = this.makeEnemy('boss', W / 2, -140, def.mini ? BOSS_R.mini : BOSS_R.big, hp);
    const b: Boss = {
      ...base,
      arche: def.arche,
      mini: def.mini,
      phase: 0,
      phases: def.mini ? 2 : 3,
      cds: [],
      spin: 0,
      ring: 0,
      flip: 1,
    };
    b.score = def.mini ? SCORE.miniBoss : SCORE.boss;
    b.shield = true;
    this.boss = b;
    this.bossState = 'in';
    this.enemies.push(b);
    this.ev.push({ t: 'spawn', id: b.id, kind: 'boss' });
    this.ev.push({ t: 'bossIn', id: b.id, arche: b.arche, mini: b.mini });
  }

  // ———————————————————— 玩家开火 ————————————————————

  private shot(
    kind: BulletKind,
    x: number,
    y: number,
    ang: number,
    speed: number,
    r: number,
    dmg: number,
  ) {
    this.bullets.push({
      id: this.nextId++,
      kind,
      x,
      y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      r,
      angle: ang,
      dmg: Math.max(1, Math.round(dmg)),
      life: 2.4,
      tg: null,
      dead: false,
    });
  }

  private fire() {
    const { type, level } = this.weapon;
    const p = this.player;
    const pw = this.stage.power;
    const L = level - 1;
    const total = lv(level);
    let fired = false;
    if (type === 'spark') {
      if (this.tick % SPARK_EVERY === 0) {
        const n = SPARK_N[L]!;
        const big = SPARK_BIG[L] === 1;
        for (let i = 0; i < n; i++)
          this.shot(
            'spark',
            p.x + (i - (n - 1) / 2) * 18,
            p.y - 40,
            -DOWN,
            1500,
            big ? 9 : 6,
            (pw * total) / n,
          );
        fired = true;
      }
    } else if (type === 'chakri') {
      if (this.tick % CHAKRI_EVERY === 0) {
        const n = CHAKRI_N[L]!;
        const spread = (CHAKRI_DEG[L]! * Math.PI) / 180;
        const dmg = (pw * total * CHAKRI_TOTAL * CHAKRI_EVERY) / SPARK_EVERY / n;
        for (let i = 0; i < n; i++)
          this.shot(
            'chakri',
            p.x,
            p.y - 36,
            -DOWN + (i / (n - 1) - 0.5) * spread,
            1200,
            L % 2 ? 9 : 7,
            dmg,
          );
        fired = true;
      }
    } else {
      if (this.tick % STREAM_EVERY === 0) {
        const n = level >= 4 ? 2 : 1;
        const dmg = (pw * total * STREAM_TOTAL * STREAM_EVERY) / SPARK_EVERY / n;
        for (let i = 0; i < n; i++)
          this.shot('stream', p.x + (i - (n - 1) / 2) * 20, p.y - 40, -DOWN, 1500, 5, dmg);
        fired = true;
      }
      if (this.tick % ROCKET_EVERY === 0) {
        const n = ROCKET_N[L]!;
        const dmg = (pw * total * ROCKET_TOTAL * ROCKET_EVERY) / SPARK_EVERY / n;
        for (let i = 0; i < n; i++) {
          const off = n === 1 ? 0 : (i / (n - 1) - 0.5) * 2;
          this.shot('rocket', p.x + off * 26, p.y - 20, -DOWN + off * 0.9, ROCKET_SPEED, 9, dmg);
        }
        fired = true;
      }
    }
    if (fired && this.tick - this.lastShootEv >= 6) {
      this.lastShootEv = this.tick;
      this.ev.push({ t: 'shoot', weapon: type, level });
    }
  }

  private nearest(x: number, y: number): Enemy | null {
    let best: Enemy | null = null;
    let bd = Infinity;
    for (const e of this.enemies) {
      if (e.dead || e.shield || e.y < 0 || e.y > H) continue;
      const d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  private moveBullets() {
    const enemies = this.enemies;
    for (const b of this.bullets) {
      if (b.kind === 'rocket') {
        b.life -= DT;
        if (b.life <= 0) {
          b.dead = true;
          continue;
        }
        if (!b.tg || b.tg.dead || b.tg.y > H || b.tg.y < 0) b.tg = this.nearest(b.x, b.y);
        if (b.tg) {
          let d = Math.atan2(b.tg.y - b.y, b.tg.x - b.x) - b.angle;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          b.angle += clamp(d, -ROCKET_TURN * DT, ROCKET_TURN * DT);
          b.vx = Math.cos(b.angle) * ROCKET_SPEED;
          b.vy = Math.sin(b.angle) * ROCKET_SPEED;
        }
      }
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      if (b.y < -30 || b.y > H + 30 || b.x < -30 || b.x > W + 30) {
        b.dead = true;
        continue;
      }
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i]!;
        if (e.dead || e.y < -e.r * 0.5) continue;
        const dx = e.x - b.x;
        const dy = e.y - b.y;
        const rr = e.r + b.r;
        if (dx * dx + dy * dy < rr * rr) {
          b.dead = true;
          this.damage(e, b.dmg, b.x, b.y, false);
          break;
        }
      }
    }
  }

  // ———————————————————— 伤害、击杀、掉落 ————————————————————

  private damage(e: Enemy, dmg: number, x: number, y: number, byBomb: boolean) {
    if (e.dead || e.shield) return;
    e.hp -= dmg;
    this.ev.push({ t: 'hit', id: e.id, dmg, x, y });
    if (e.hp <= 0) {
      e.hp = 0;
      this.kill(e, byBomb);
    } else if (e === this.boss) this.checkPhase(this.boss);
  }

  private kill(e: Enemy, byBomb: boolean) {
    e.dead = true;
    this.kills++;
    this.score += e.score;
    this.ev.push({ t: 'kill', id: e.id, kind: e.kind, x: e.x, y: e.y, score: e.score, r: e.r });
    if (e === this.boss) {
      const b = this.boss;
      this.boss = null;
      this.bossState = 'done';
      this.ev.push({ t: 'bossDown', id: b.id, x: b.x, y: b.y, mini: b.mini });
      this.clearThreats();
      for (const m of this.enemies) if (m.minion && !m.dead) this.kill(m, true);
      const gems = b.mini ? 4 : 8;
      for (let i = 0; i < gems; i++) {
        const a = (i / gems) * Math.PI * 2;
        this.drop('gem', b.x + Math.cos(a) * 50, b.y + Math.sin(a) * 50);
      }
      this.drop('p', b.x, b.y);
      return;
    }
    if (e.kind === 'mine' && !byBomb) {
      const s = this.stage;
      const n = clamp(Math.round(8 * s.density), 6, 12);
      this.ring(e.x, e.y, n, this.rng.range(0, 6.28), 190, 'small');
    }
    if (e.carry) this.drop(e.carry, e.x, e.y);
    if (e.minion && this.bossState === 'in') return;
    const r = this.rng.next();
    switch (e.kind) {
      case 'puff':
        if (r < 0.12) this.drop('gem', e.x, e.y);
        break;
      case 'zig':
        if (r < 0.15) this.drop('gem', e.x, e.y);
        break;
      case 'diver':
      case 'mine':
        if (r < 0.3) this.drop('gem', e.x, e.y);
        break;
      case 'gunner':
        if (r < 0.05 && this.player.hp < MAX_HP) this.drop('heart', e.x, e.y);
        else if (r < 0.5) this.drop('gem', e.x, e.y);
        break;
      case 'spinner':
        if (r < 0.08 && this.player.hp < MAX_HP) this.drop('heart', e.x, e.y);
        else this.drop('gem', e.x, e.y);
        break;
      case 'tank':
        if (e.carry !== 'p') this.drop('p', e.x, e.y);
        this.drop('gem', e.x - 30, e.y);
        break;
      case 'carrier':
        if (r < 0.15) this.drop('bomb', e.x, e.y);
        else if (r < 0.3 && this.player.hp < MAX_HP) this.drop('heart', e.x, e.y);
        else if (r < 0.65)
          this.drop(this.rng.pick(['w_spark', 'w_chakri', 'w_rocket'] as const), e.x, e.y);
        else this.drop('p', e.x, e.y);
        this.drop('gem', e.x + 30, e.y);
        this.drop('gem', e.x - 30, e.y);
        break;
    }
  }

  private drop(kind: PickupKind, x: number, y: number) {
    const p: Pickup = {
      id: this.nextId++,
      kind,
      x: clamp(x, 30, W - 30),
      y: Math.max(y, 40),
      vx: 0,
      vy: 115,
      r: kind === 'gem' ? 16 : 24,
      dead: false,
    };
    this.pickups.push(p);
    this.ev.push({ t: 'drop', id: p.id, kind, x: p.x, y: p.y });
  }

  /** 清掉所有敌弹和光柱。 */
  private clearThreats() {
    for (const b of this.ebullets) b.dead = true;
    for (const b of this.beams) b.dead = true;
    this.ebullets.length = 0;
    this.beams.length = 0;
  }

  // ———————————————————— 敌弹 ————————————————————

  private eb(x: number, y: number, ang: number, speed: number, kind: EBulletKind) {
    if (this.ebullets.length >= EB_CAP) return;
    const v = speed * this.stage.bulletSpeed;
    this.ebullets.push({
      id: this.nextId++,
      kind,
      x,
      y,
      vx: Math.cos(ang) * v,
      vy: Math.sin(ang) * v,
      r: EB_R[kind],
      dead: false,
    });
    if (this.tick - this.lastEbEv >= 8) {
      this.lastEbEv = this.tick;
      this.ev.push({ t: 'ebShoot', kind, x, y });
    }
  }
  private aim(x: number, y: number) {
    return Math.atan2(this.player.y - y, this.player.x - x);
  }
  /** n 发扇形，相邻夹角 gap。 */
  private fan(
    x: number,
    y: number,
    center: number,
    n: number,
    gap: number,
    speed: number,
    kind: EBulletKind,
  ) {
    for (let i = 0; i < n; i++) this.eb(x, y, center + (i - (n - 1) / 2) * gap, speed, kind);
  }
  private ring(x: number, y: number, n: number, offset: number, speed: number, kind: EBulletKind) {
    for (let i = 0; i < n; i++) this.eb(x, y, offset + (i / n) * Math.PI * 2, speed, kind);
  }
  /** 同一方向一串，后面的慢一点。 */
  private burst(x: number, y: number, ang: number, n: number, speed: number, kind: EBulletKind) {
    for (let i = 0; i < n; i++) this.eb(x, y, ang, speed * (1 - i * 0.11), kind);
  }

  private moveEBullets() {
    for (const b of this.ebullets) {
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      if (b.y > H + 30 || b.y < -60 || b.x < -30 || b.x > W + 30) b.dead = true;
    }
  }

  private moveBeams() {
    for (const b of this.beams) {
      if (!b.on) {
        b.warn -= DT;
        if (b.warn <= 0) {
          b.on = true;
          this.ev.push({ t: 'beam', id: b.id, x: b.x, w: b.w, dur: b.life });
        }
      } else {
        b.life -= DT;
        if (b.life <= 0) b.dead = true;
      }
    }
  }

  // ———————————————————— 敌人 ————————————————————

  /** 离玩家太近、或已经飞到玩家身后的敌人不开火。 */
  private canFire(e: Enemy) {
    return e.y > 30 && e.y < this.player.y - 200 && e.x > 0 && e.x < W;
  }

  private moveEnemies() {
    const s = this.stage;
    const list = this.enemies;
    // 过程中可能有新敌人加进来（carrier / Boss 放小兵），它们下一步再动
    const count = list.length;
    for (let i = 0; i < count; i++) {
      const e = list[i]!;
      if (e.dead) continue;
      const px = e.x;
      const py = e.y;
      e.age += DT;
      if (e.kind === 'boss') {
        this.moveBoss(e as Boss);
      } else {
        switch (e.path) {
          case 'down':
            // tank 磨蹭 13 秒还没被打掉就加速开走，免得越攒越多
            if (e.kind === 'tank' && e.age > 13 && e.sp < 170) e.sp += 60 * DT;
            e.y += e.sp * DT;
            e.x += e.dx * DT;
            break;
          case 'sine':
            e.y += e.sp * DT;
            e.x = e.x0 + e.dx * Math.sin(e.age * 2.2 + e.ph);
            break;
          case 'arc': {
            const a = (e.dir < 0 ? 0 : Math.PI) - e.dir * 0.85 * e.age;
            e.x += Math.cos(a) * e.sp * DT;
            e.y += Math.sin(a) * e.sp * DT;
            e.angle = a;
            break;
          }
          case 'hover':
            if (e.mode === 0) {
              e.y += 340 * DT;
              if (e.y >= e.ay) {
                e.y = e.ay;
                e.mode = 1;
              }
            } else if (e.mode === 1) {
              const amp = e.kind === 'carrier' ? 110 : 28;
              const om = e.kind === 'carrier' ? 0.5 : 1.3;
              e.x = clamp(e.ax + amp * Math.sin((e.age - 1) * om + e.ph), e.r, W - e.r);
              e.tm -= DT;
              if (e.tm <= 0) e.mode = 2;
            } else {
              e.y -= 300 * DT;
            }
            break;
          case 'dive':
            if (e.mode === 0) {
              e.y += 360 * DT;
              if (e.y >= e.ay) {
                e.mode = 1;
                e.tm = 0.75;
                this.ev.push({ t: 'dash', id: e.id });
              }
            } else if (e.mode === 1) {
              e.angle = this.aim(e.x, e.y);
              e.tm -= DT;
              if (e.tm <= 0) {
                e.mode = 2;
                // 只往下冲：玩家在它上面时就直冲下去
                if (Math.sin(e.angle) < 0.3) e.angle = DOWN;
                e.sp = 820 * Math.min(1.25, s.bulletSpeed);
              }
            } else {
              e.x += Math.cos(e.angle) * e.sp * DT;
              e.y += Math.sin(e.angle) * e.sp * DT;
            }
            break;
        }
        this.mobFire(e);
        if (e.age > 1 && (e.y > H + 80 || e.y < -130 || e.x < -150 || e.x > W + 150)) e.dead = true;
      }
      e.vx = (e.x - px) / DT;
      e.vy = (e.y - py) / DT;
    }
  }

  private mobFire(e: Enemy) {
    const s = this.stage;
    switch (e.kind) {
      case 'puff':
      case 'zig':
        if (e.age >= e.cd) {
          e.cd = Infinity;
          if (this.canFire(e)) this.eb(e.x, e.y, this.aim(e.x, e.y), 250, 'small');
        }
        break;
      case 'gunner':
        if (e.mode !== 1) break;
        e.cd -= DT;
        if (e.cd <= 0) {
          e.cd = 1.7 / s.rate;
          if (this.canFire(e))
            this.burst(
              e.x,
              e.y + 10,
              this.aim(e.x, e.y),
              s.density < 0.8 ? 1 : s.density < 1.1 ? 2 : 3,
              290,
              'round',
            );
        }
        break;
      case 'spinner':
        e.angle += 1.5 * DT;
        if (e.mode !== 1) break;
        e.cd -= DT;
        if (e.cd <= 0) {
          e.cd = 1.5 / s.rate;
          e.n++;
          if (this.canFire(e))
            this.ring(
              e.x,
              e.y,
              clamp(Math.round(8 * s.density), 6, 14),
              e.ph + e.n * 0.3,
              200,
              'small',
            );
        }
        break;
      case 'tank':
        e.cd -= DT;
        if (e.cd <= 0) {
          e.cd = 2.7 / s.rate;
          if (this.canFire(e))
            this.fan(
              e.x,
              e.y + 20,
              this.aim(e.x, e.y),
              s.density < 0.9 ? 3 : 5,
              0.21,
              230,
              'round',
            );
        }
        break;
      case 'carrier':
        if (e.mode !== 1) break;
        e.cd -= DT;
        if (e.cd <= 0 && e.n < 8) {
          e.cd = 2.4;
          e.n += 2;
          for (const side of [-1, 1]) {
            const m = this.spawnMob(
              'puff',
              clamp(e.x + side * 44, 40, W - 40),
              e.y + 30,
              null,
              null,
              0,
            );
            m.hp = m.maxHp = this.mobHp('puff', 1);
            m.minion = true;
            m.dx = side * 40;
          }
        }
        break;
    }
  }

  private moveBoss(b: Boss) {
    const s = this.stage;
    if (b.mode === 0) {
      b.y += 130 * DT;
      if (b.y >= BOSS_Y) {
        b.y = BOSS_Y;
        b.mode = 1;
        b.shield = false;
        b.tm = 0.8;
        b.age = 0;
        this.resetAtk(b);
      }
      return;
    }
    b.x = W / 2 + Math.sin(b.age * 0.55) * (b.mini ? 170 : 200);
    b.y = BOSS_Y + Math.sin(b.age * 0.9) * 24;
    if (b.tm > 0) {
      b.tm -= DT;
      return;
    }
    const dens = s.density * (b.mini ? 0.8 : 1);
    const dn = (n: number, lo: number, cap: number) => clamp(Math.round(n * dens), lo, cap);
    const atks = BOSS_PHASES[b.arche][b.phase]!;
    for (let i = 0; i < atks.length; i++) {
      const a = atks[i]!;
      b.cds[i]! -= DT;
      if (b.cds[i]! > 0) continue;
      const y = b.y + b.r * 0.4;
      switch (a.a) {
        case 'fan': {
          b.cds[i]! += a.every / s.rate;
          b.flip = -b.flip;
          const n = dn(a.n, 3, a.n + 2);
          // 不瞄准的弹墙每次左右错开半个间隔，上一轮的缝这一轮就是子弹
          const c = a.aimed ? this.aim(b.x, y) : DOWN + b.flip * a.gap * 0.25;
          this.fan(b.x, y, c, n, a.gap, a.speed, a.kind);
          break;
        }
        case 'ring':
          b.cds[i]! += a.every / s.rate;
          b.ring += 0.37;
          this.ring(b.x, y, dn(a.n, 8, 18), b.ring, a.speed, a.kind);
          break;
        case 'spiral': {
          b.cds[i]! += a.every / clamp(dens, 0.7, 1.25);
          b.spin += a.turn * a.every;
          for (let k = 0; k < a.arms; k++)
            this.eb(b.x, y, b.spin + (k / a.arms) * Math.PI * 2, a.speed, a.kind);
          break;
        }
        case 'burst':
          b.cds[i]! += a.every / s.rate;
          this.burst(b.x, y, this.aim(b.x, y), dn(a.n, 2, a.n + 1), a.speed, a.kind);
          break;
        case 'beam': {
          b.cds[i]! += a.every;
          const lanes = b.mini ? Math.min(a.lanes, 2) : a.lanes;
          const xs = [clamp(this.player.x, BEAM_W / 2, W - BEAM_W / 2)];
          // 其余几道随机，但彼此至少隔 190px：总有站得下的缝
          for (let k = 1, tries = 0; k < lanes && tries < 20; tries++) {
            const x = this.rng.range(BEAM_W / 2, W - BEAM_W / 2);
            if (xs.every((o) => Math.abs(o - x) >= BEAM_W + 80)) {
              xs.push(x);
              k++;
            }
          }
          for (const x of xs) {
            const beam: Beam = {
              id: this.nextId++,
              x,
              w: BEAM_W,
              y: b.y,
              warn: BEAM_WARN,
              life: BEAM_LIFE,
              on: false,
              dead: false,
            };
            this.beams.push(beam);
            this.ev.push({ t: 'beamWarn', id: beam.id, x, w: BEAM_W, dur: BEAM_WARN });
          }
          break;
        }
        case 'minion': {
          b.cds[i]! += a.every;
          let alive = 0;
          for (const e of this.enemies) if (e.minion && !e.dead) alive++;
          if (alive >= 4) break;
          for (let k = 0; k < a.n; k++) {
            const off = (k - (a.n - 1) / 2) * 110;
            const m = this.spawnMob(a.kind, clamp(b.x + off, 60, W - 60), b.y + 20, null, null, k);
            m.minion = true;
            m.score = 0;
            if (m.path === 'hover') m.ay = b.y + 190;
          }
          break;
        }
      }
    }
  }

  private resetAtk(b: Boss) {
    const atks = BOSS_PHASES[b.arche][b.phase]!;
    b.cds = atks.map((a, i) => (a.a === 'beam' || a.a === 'minion' ? 1.2 : 0.2) + i * 0.45);
  }

  private checkPhase(b: Boss) {
    const next = b.phase + 1;
    if (next >= b.phases) return;
    if (b.hp / b.maxHp > 1 - next / b.phases) return;
    b.phase = next;
    b.tm = 1.1;
    this.resetAtk(b);
    this.clearThreats();
    this.drop('p', b.x, b.y + 40);
    this.ev.push({ t: 'bossPhase', id: b.id, phase: next });
  }

  // ———————————————————— 道具 ————————————————————

  private movePickups() {
    const p = this.player;
    const all = this.ending >= 0;
    for (const k of this.pickups) {
      const dx = p.x - k.x;
      const dy = p.y - k.y;
      const d = Math.hypot(dx, dy);
      if (d < PICK_R) {
        k.dead = true;
        this.collect(k);
        continue;
      }
      if (all || d < MAGNET_R) {
        const v = all ? 1500 : 560;
        k.vx = (dx / d) * v;
        k.vy = (dy / d) * v;
      } else {
        k.vx = 0;
        k.vy = 115;
      }
      k.x += k.vx * DT;
      k.y += k.vy * DT;
      if (k.y > H + 40) k.dead = true;
    }
  }

  private collect(k: Pickup) {
    const w = this.weapon;
    this.ev.push({ t: 'pickup', kind: k.kind, x: k.x, y: k.y });
    const levelUp = () => {
      if (w.level >= MAX_LEVEL) {
        this.score += SCORE.pMax;
        return;
      }
      w.level++;
      this.ev.push({ t: 'weapon', type: w.type, level: w.level, up: true });
    };
    switch (k.kind) {
      case 'p':
        levelUp();
        break;
      case 'w_spark':
      case 'w_chakri':
      case 'w_rocket': {
        const type = k.kind.slice(2) as WeaponType;
        // 同类型的武器牌当 p 用
        if (type === w.type) levelUp();
        else {
          w.type = type;
          this.ev.push({ t: 'weapon', type, level: w.level, up: true });
        }
        break;
      }
      case 'gem':
        this.score += SCORE.gem;
        break;
      case 'heart':
        if (this.player.hp < MAX_HP) this.player.hp++;
        else this.score += SCORE.gem;
        break;
      case 'bomb':
        if (this.bombs < MAX_BOMBS) this.bombs++;
        else this.score += SCORE.gem;
        break;
    }
  }

  // ———————————————————— 玩家被打中 ————————————————————

  private checkPlayerHit() {
    const p = this.player;
    if (p.invuln > 0 || this.ending >= 0) return;
    let hit = false;
    for (const b of this.ebullets) {
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const rr = PLAYER_R + b.r * EB_HIT;
      if (dx * dx + dy * dy < rr * rr) {
        hit = true;
        break;
      }
    }
    if (!hit)
      for (const e of this.enemies) {
        if (e.dead) continue;
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const rr = PLAYER_R + e.r * BODY_HIT;
        if (dx * dx + dy * dy < rr * rr) {
          hit = true;
          break;
        }
      }
    if (!hit)
      for (const b of this.beams) {
        if (b.on && p.y > b.y && Math.abs(p.x - b.x) < b.w / 2 + PLAYER_R - 4) {
          hit = true;
          break;
        }
      }
    if (!hit) return;
    this.hits++;
    p.hp--;
    p.invuln = INVULN_HIT;
    const w = this.weapon;
    if (w.level > 1) {
      w.level--;
      this.ev.push({ t: 'weapon', type: w.type, level: w.level, up: false });
    }
    for (const b of this.ebullets) {
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      if (dx * dx + dy * dy < HIT_CLEAR_R * HIT_CLEAR_R) b.dead = true;
    }
    compact(this.ebullets);
    this.ev.push({ t: 'playerHit', hp: p.hp, x: p.x, y: p.y });
    if (p.hp <= 0) {
      this.state = 'lost';
      this.ev.push({ t: 'lost' });
    }
  }

  // ———————————————————— 过关 ————————————————————

  private checkClear() {
    if (this.state !== 'play') return;
    if (this.ending >= 0) {
      this.ending -= DT;
      if (this.ending > 0) return;
      this.ending = -1;
      if (this.endless) {
        // 无尽：接下一段，玩家状态带过去，送一颗炸弹
        this.segment++;
        this.stage = this.endless(this.segment);
        this.stageT = 0;
        this.waveIdx = 0;
        this.bossWait = 0;
        this.bossState = this.stage.boss ? 'none' : 'done';
        this.addBombs(1);
        this.ev.push({ t: 'waveText', text: 'segment', n: this.segment + 1 });
      } else {
        this.state = 'won';
        this.ev.push({ t: 'won' });
      }
      return;
    }
    if (
      this.bossState === 'done' &&
      this.waveIdx >= this.stage.waves.length &&
      this.spawns.length === 0 &&
      this.enemies.length === 0
    ) {
      // 留 1.2 秒把道具吸过来、放完爆炸
      this.ending = 1.2;
      this.clearThreats();
    }
  }
}
