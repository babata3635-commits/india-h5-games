/**
 * 投球：投手类型、球种、线路/落点、以及给伪 3D 渲染用的飞行轨迹。
 *
 * 轨迹是简化的物理模型：出手点 → 落地点（pitch）→ 击球点（y = 0），
 * 竖直方向是抛体 + 一次弹跳，水平方向匀速（落地后减速），横向 = 空中摆动（二次曲线）+ 落地后转向。
 * 所有时间对外都是“游戏时间”（= 物理时间 × timeScale），渲染和击球判定用同一条时间轴。
 */
import { PITCH, type Venue } from './field';
import { clamp, range, type Rng } from './rng';

export type BowlerType = 'pace' | 'swing' | 'seam' | 'offspin' | 'legspin' | 'mystery';

export type DeliveryKind =
  | 'good_length'
  | 'full'
  | 'yorker'
  | 'bouncer'
  | 'slower'
  | 'outswing'
  | 'inswing'
  | 'offbreak'
  | 'legbreak'
  | 'googly';

/** 线路：到达击球手时相对中柱的横向位置 */
export type Line = 'wide_off' | 'off' | 'middle' | 'leg';
/** 落点长度（决定该用什么击球） */
export type Length = 'yorker' | 'full' | 'good' | 'short' | 'bouncer';

export const LINES: Line[] = ['wide_off', 'off', 'middle', 'leg'];
export const LENGTHS: Length[] = ['yorker', 'full', 'good', 'short', 'bouncer'];

export interface BowlerSpec {
  /** i18n: chakka.bowler.<id> */
  id: string;
  type: BowlerType;
  speedKmh: [number, number];
  /** 0..1：越高线路/落点越准（低 = 经常送出好打的“烂球”） */
  accuracy: number;
  /** 0..1：变化球的比例 */
  variety: number;
}

export const isSpin = (t: BowlerType) => t === 'offspin' || t === 'legspin' || t === 'mystery';

/** 各类投手会的球种和基础权重（variety 越高，非主力球种权重越大） */
export const REPERTOIRE: Record<BowlerType, Array<[DeliveryKind, number, boolean]>> = {
  // [球种, 权重, 是否主力球]
  pace: [
    ['good_length', 5, true],
    ['full', 2, true],
    ['yorker', 2, false],
    ['bouncer', 2, false],
    ['slower', 2, false],
  ],
  swing: [
    ['good_length', 3, true],
    ['full', 2, true],
    ['outswing', 3, false],
    ['inswing', 3, false],
    ['yorker', 1.5, false],
  ],
  seam: [
    ['good_length', 6, true],
    ['full', 1.5, true],
    ['bouncer', 2, false],
    ['slower', 2, false],
  ],
  offspin: [
    ['offbreak', 6, true],
    ['full', 1.5, true],
    ['good_length', 2, false],
    ['slower', 1.5, false],
  ],
  legspin: [
    ['legbreak', 6, true],
    ['full', 1.5, true],
    ['googly', 3, false],
    ['slower', 1, false],
  ],
  mystery: [
    ['offbreak', 3, true],
    ['legbreak', 3, true],
    ['googly', 3, false],
    ['slower', 2, false],
    ['yorker', 2, false],
  ],
};

export interface DeliveryPlan {
  kind: DeliveryKind;
  line: Line;
  /** 绕到三柱门另一侧出手（角度不同） */
  aroundWicket?: boolean;
}

export interface Delivery {
  kind: DeliveryKind;
  /** 出手动作“看起来像”的球种（googly 看起来像 legbreak，慢速球看起来像普通球）。
   *  没用 hint 时 UI 只能显示这个。 */
  looksLike: DeliveryKind;
  bowlerType: BowlerType;
  line: Line;
  length: Length;
  speedKmh: number;
  /** 空中摆动（米，+ = 向 off 侧） */
  swing: number;
  /** 落地后的横向偏移（米，到击球点为止，+ = 向 off 侧） */
  turn: number;
  release: { x: number; y: number; z: number };
  /** 落地点 */
  pitch: { x: number; y: number };
  /** 到达击球点（y = 0）时的位置 */
  atBatter: { x: number; z: number };
  /** 到达三柱门时的位置 */
  atStumps: { x: number; z: number };
  /** 不碰的话会不会打中三柱门 */
  hitsStumps: boolean;
  /** 游戏时间（秒）：落地 / 到达击球点 */
  tBounce: number;
  tHit: number;
  timeScale: number;
  /** 轨迹内部参数（物理时间） */
  k: {
    v1: number;
    v2: number;
    tb: number;
    th: number;
    vz0: number;
    vzb: number;
    vx2: number;
  };
}

const G = 9.81;

const LINE_X: Record<Line, number> = { wide_off: 0.5, off: 0.24, middle: 0.02, leg: -0.2 };

export function lineOf(x: number): Line {
  return x > 0.38 ? 'wide_off' : x > 0.12 ? 'off' : x > -0.1 ? 'middle' : 'leg';
}
export function lengthOf(pitchY: number, spin: boolean): Length {
  if (spin)
    return pitchY < 1.2 ? 'yorker' : pitchY < 3.6 ? 'full' : pitchY < 5.8 ? 'good' : 'short';
  return pitchY < 1.5
    ? 'yorker'
    : pitchY < 4.3
      ? 'full'
      : pitchY < 7.8
        ? 'good'
        : pitchY < 9.6
          ? 'short'
          : 'bouncer';
}

/** 各球种的目标落点（离击球手的距离，米）：[快球 lo, hi, 旋转球 lo, hi] */
const PITCH_Y: Record<DeliveryKind, [number, number, number, number]> = {
  good_length: [5.6, 7.4, 3.4, 5],
  full: [2.4, 4, 1.6, 2.9],
  yorker: [0.2, 1.3, 0.2, 1.1],
  bouncer: [9.8, 11.6, 6.2, 7.5],
  slower: [4.4, 7, 3.2, 5],
  outswing: [3.2, 5.8, 3.2, 5],
  inswing: [3.2, 5.8, 3.2, 5],
  offbreak: [3.2, 5.2, 3.2, 5.2],
  legbreak: [3.2, 5.2, 3.2, 5.2],
  googly: [3.2, 5.2, 3.2, 5.2],
};

export interface DeliveryOpts {
  /** 游戏时间 / 物理时间（>1 = 放慢，前期关卡更大） */
  timeScale: number;
  /** 球速倍率（前期关卡的投手更慢） */
  speedFactor: number;
}

/** 按计划生成一颗球（带投手准度造成的随机偏差）。 */
export function createDelivery(
  plan: DeliveryPlan,
  bowler: BowlerSpec,
  venue: Venue,
  opts: DeliveryOpts,
  rng: Rng,
): Delivery {
  const spin = isSpin(bowler.type);
  const { kind } = plan;
  const loose = 1 - bowler.accuracy;

  // 球速
  let kmh = range(rng, bowler.speedKmh[0], bowler.speedKmh[1]) * opts.speedFactor;
  if (kind === 'bouncer') kmh *= 1.04;
  if (kind === 'yorker') kmh *= spin ? 1.15 : 1.02;
  if (kind === 'slower') kmh *= range(rng, 0.7, 0.78);
  const v1 = kmh / 3.6;

  // 落点 & 线路（准度差 → 偏差大）
  const py = PITCH_Y[kind];
  let pitchY = range(rng, spin ? py[2] : py[0], spin ? py[3] : py[1]);
  pitchY = clamp(pitchY + (rng() * 2 - 1) * loose * 2.2, 0.15, spin ? 8 : 12.2);
  const targetX = LINE_X[plan.line] + (rng() * 2 - 1) * (0.05 + loose * 0.2);

  // 横向变化
  let swing = (rng() * 2 - 1) * 0.04;
  let turn = 0;
  const swingK = venue.swing * (bowler.type === 'swing' ? 1 : 0.55);
  if (kind === 'outswing') swing = range(rng, 0.25, 0.55) * swingK;
  if (kind === 'inswing') swing = -range(rng, 0.25, 0.55) * swingK;
  if (kind === 'offbreak') turn = -range(rng, 0.15, 0.4) * venue.turn;
  if (kind === 'legbreak') turn = range(rng, 0.18, 0.45) * venue.turn;
  if (kind === 'googly') turn = -range(rng, 0.15, 0.36) * venue.turn;
  if (!spin && (kind === 'good_length' || kind === 'full' || kind === 'bouncer')) {
    const amt = bowler.type === 'seam' ? range(rng, 0.06, 0.24) : range(rng, 0, 0.06);
    turn = (rng() < 0.5 ? -1 : 1) * amt * venue.seam;
  }
  if (kind === 'slower') turn = (rng() < 0.5 ? -1 : 1) * range(rng, 0.02, 0.1);

  // 出手点：右手 over the wicket 在 off 侧一点；around the wicket 在 leg 侧更远
  const release = {
    x: plan.aroundWicket ? -0.95 : spin ? 0.6 : 0.45,
    y: PITCH.releaseY,
    z: spin ? 1.95 : 2.15,
  };

  // 竖直：出手 → 落地（抛体），落地反弹
  const tb = (release.y - pitchY) / v1;
  const vz0 = (-release.z + 0.5 * G * tb * tb) / tb;
  const vImpact = vz0 - G * tb;
  const skid = kind === 'slower' ? venue.skid : 0;
  const e = (spin ? 0.47 : 0.52) * venue.bounce * (1 - 0.22 * skid);
  const vzb = -vImpact * e;
  const keep = clamp((spin ? 0.8 : 0.88) + 0.07 * skid, 0.5, 0.97);
  const v2 = v1 * keep;
  const th = pitchY / v2;

  // 横向：xh = xb + 落地前的横向速度延续 + turn，反解落地点 xb
  const c = (0.85 * th) / tb;
  const xb = (targetX - turn + (release.x - swing) * c) / (1 + c);
  const vx2 = ((xb - release.x + swing) / tb) * 0.85;

  const zAt = (tau: number) => {
    const z = vzb * tau - 0.5 * G * tau * tau;
    if (z >= 0) return z;
    // 第二次落地后贴地滚（约克球、过短的旋转球）
    return 0.04;
  };
  const xAt = (tau: number) => xb + vx2 * tau + turn * (tau / Math.max(th, 1e-6));
  const ts = th + PITCH.crease / v2;
  const atBatter = { x: xAt(th), z: zAt(th) };
  const atStumps = { x: xAt(ts), z: zAt(ts) };

  return {
    kind,
    looksLike:
      kind === 'googly'
        ? 'legbreak'
        : kind === 'slower'
          ? spin
            ? 'offbreak'
            : 'good_length'
          : kind,
    bowlerType: bowler.type,
    line: lineOf(atBatter.x),
    length: lengthOf(pitchY, spin),
    speedKmh: Math.round(kmh),
    swing,
    turn,
    release,
    pitch: { x: xb, y: pitchY },
    atBatter,
    atStumps,
    hitsStumps:
      Math.abs(atStumps.x) <= PITCH.stumpHalfWidth + 0.036 &&
      atStumps.z <= PITCH.stumpHeight + 0.03,
    tBounce: tb * opts.timeScale,
    tHit: (tb + th) * opts.timeScale,
    timeScale: opts.timeScale,
    k: { v1, v2, tb, th, vz0, vzb, vx2 },
  };
}

export interface BallPos {
  x: number;
  y: number;
  z: number;
}

/**
 * 球在游戏时间 t（秒，出手 = 0）时的位置。t 可以超过 tHit（球飞过击球手到守门员）。
 */
export function ballAt(d: Delivery, t: number): BallPos {
  const tp = Math.max(0, t) / d.timeScale;
  const { v1, v2, tb, th, vz0, vzb, vx2 } = d.k;
  if (tp <= tb) {
    const s = tp / tb;
    return {
      x: d.release.x + (d.pitch.x - d.release.x - d.swing) * s + d.swing * s * s,
      y: d.release.y - v1 * tp,
      z: Math.max(0, d.release.z + vz0 * tp - 0.5 * G * tp * tp),
    };
  }
  const tau = tp - tb;
  const z = vzb * tau - 0.5 * G * tau * tau;
  return {
    x: d.pitch.x + vx2 * tau + d.turn * (tau / Math.max(th, 1e-6)),
    y: d.pitch.y - v2 * tau,
    z: z >= 0 ? z : 0.04,
  };
}

/** 横向总变化量（米）：摆动 + 转向，用来算“这球有多难读” */
export function movement(d: Delivery): number {
  return Math.abs(d.swing) + Math.abs(d.turn);
}
