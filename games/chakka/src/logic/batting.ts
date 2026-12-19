/**
 * 击球判定：滑动输入 → 时机判定 → 击球/来球匹配 → 击球结果（出球速度、仰角、实际方向）。
 *
 * 输入来自滑动：aimDeg = 想打的方向；loft = 0 贴地 … 1 高吊；errMs = 松手时刻 − 最佳击球时刻
 * （负 = 早了，正 = 晚了）。不出手（leave）传 null。
 */
import { movement, type Delivery, type Length, type Line } from './delivery';
import { normDeg } from './field';
import { clamp, gauss, range, type Rng } from './rng';

export type ShotKind =
  'block' | 'straight' | 'cover' | 'cut' | 'late_cut' | 'flick' | 'pull' | 'glance';

export const SHOT_KINDS: ShotKind[] = [
  'block',
  'straight',
  'cover',
  'cut',
  'late_cut',
  'flick',
  'pull',
  'glance',
];

/** 各种击球的方向扇区中心（度），机器人和教程提示用 */
export const SHOT_CENTER: Record<ShotKind, number> = {
  block: 0,
  straight: 0,
  cover: 45,
  cut: 90,
  late_cut: 140,
  flick: -45,
  pull: -90,
  glance: -140,
};

export interface ShotInput {
  aimDeg: number;
  /** 0 = 贴地；(0,1] = 高吊程度 */
  loft: number;
  /** 轻点 = 防守挡球 */
  block?: boolean;
  errMs: number;
}

export function shotFromAim(aimDeg: number): ShotKind {
  const a = normDeg(aimDeg);
  if (Math.abs(a) <= 22) return 'straight';
  if (a > 0) return a <= 68 ? 'cover' : a <= 112 ? 'cut' : 'late_cut';
  return a >= -68 ? 'flick' : a >= -112 ? 'pull' : 'glance';
}

/** 击球 × 落点长度 的适配度（0..1）：例如 pull 打短球 = 1，pull 打满球 = 0.2 */
export const LENGTH_FIT: Record<ShotKind, Record<Length, number>> = {
  block: { yorker: 0.9, full: 1, good: 1, short: 0.8, bouncer: 0.5 },
  straight: { yorker: 0.75, full: 1, good: 0.7, short: 0.3, bouncer: 0.1 },
  cover: { yorker: 0.5, full: 1, good: 0.75, short: 0.35, bouncer: 0.1 },
  cut: { yorker: 0.15, full: 0.3, good: 0.7, short: 1, bouncer: 0.6 },
  late_cut: { yorker: 0.3, full: 0.4, good: 0.8, short: 0.85, bouncer: 0.4 },
  flick: { yorker: 0.7, full: 1, good: 0.7, short: 0.4, bouncer: 0.15 },
  pull: { yorker: 0.1, full: 0.2, good: 0.55, short: 1, bouncer: 0.9 },
  glance: { yorker: 0.5, full: 0.7, good: 0.8, short: 0.7, bouncer: 0.5 },
};

/** 击球 × 线路 的适配度：例如 cut 打宽 off 球 = 1，cut 打腿侧球 = 0.15 */
export const LINE_FIT: Record<ShotKind, Record<Line, number>> = {
  block: { wide_off: 0.6, off: 1, middle: 1, leg: 0.9 },
  straight: { wide_off: 0.5, off: 0.9, middle: 1, leg: 0.8 },
  cover: { wide_off: 0.9, off: 1, middle: 0.7, leg: 0.35 },
  cut: { wide_off: 1, off: 0.85, middle: 0.4, leg: 0.15 },
  late_cut: { wide_off: 1, off: 0.9, middle: 0.45, leg: 0.2 },
  flick: { wide_off: 0.2, off: 0.5, middle: 1, leg: 1 },
  pull: { wide_off: 0.45, off: 0.75, middle: 1, leg: 1 },
  glance: { wide_off: 0.1, off: 0.35, middle: 0.85, leg: 1 },
};

/** 这一球用这种击球有多合适（0..1）。高吊约克球/过短的球会打折。 */
export function suitability(
  shot: ShotKind,
  lofted: boolean,
  d: Pick<Delivery, 'length' | 'line'>,
): number {
  let s = LENGTH_FIT[shot][d.length] * LINE_FIT[shot][d.line];
  if (lofted) {
    if (d.length === 'yorker') s *= 0.45;
    else if (d.length === 'bouncer' && shot !== 'pull') s *= 0.6;
  }
  return s;
}

/** 这一球的“最佳击球”列表（适配度从高到低），教程/hint/机器人用 */
export function bestShots(
  d: Pick<Delivery, 'length' | 'line'>,
): Array<{ shot: ShotKind; suit: number }> {
  return SHOT_KINDS.filter((s) => s !== 'block')
    .map((shot) => ({ shot, suit: suitability(shot, false, d) }))
    .sort((a, b) => b.suit - a.suit);
}

export type Judgement = 'perfect' | 'good' | 'early' | 'late' | 'miss' | 'leave';
export type Contact = 'middle' | 'edge' | 'miss';
export type EdgeKind = 'outside' | 'inside' | 'top';

export interface TimingWindows {
  perfectMs: number;
  goodMs: number;
}

export interface BattingContext {
  /** 关卡基础时机窗口（已乘过击球手 Timing 属性和 hot streak） */
  windows: TimingWindows;
  /** 最大出球速度（m/s），来自击球手 Power（已乘过 hot streak） */
  maxExit: number;
  /** 这一球是否已被 hint “读出”（横向变化的惩罚减半以上） */
  revealed: boolean;
}

export interface Hit {
  /** 出球速度 m/s */
  speed: number;
  /** 仰角（度）；≤ 5 视为贴地滚动 */
  launchDeg: number;
  /** 实际方向（度） */
  dirDeg: number;
}

export interface ContactResult {
  shot: ShotKind | null;
  lofted: boolean;
  judgement: Judgement;
  contact: Contact;
  edge?: EdgeKind;
  /** 击球 × 来球适配度 */
  suit: number;
  /** 综合击球质量 0..1 */
  quality: number;
  /** 这一球实际生效的时机窗口（毫秒） */
  windows: TimingWindows;
  hit?: Hit;
  /** 没打到且出局 */
  dismissal?: 'bowled' | 'lbw';
}

/** 击球手属性 → 时机窗口。timing 1..10；hot streak 再放大 30%。 */
export function timingWindows(
  base: TimingWindows,
  timingStat: number,
  hot: boolean,
): TimingWindows {
  const k = (0.86 + 0.034 * timingStat) * (hot ? 1.3 : 1);
  return { perfectMs: base.perfectMs * k, goodMs: base.goodMs * k };
}

/** 击球手属性 → 最大出球速度（m/s）。power 1..10。 */
export function maxExitSpeed(powerStat: number, hot: boolean): number {
  return (28.5 + 1.05 * powerStat) * (hot ? 1.1 : 1);
}

/** 没碰到球：看球会不会打中三柱门。 */
function missOutcome(d: Delivery, shot: ShotKind | null, rng: Rng): 'bowled' | 'lbw' | undefined {
  if (!d.hitsStumps) return undefined;
  if (shot === null) return 'bowled';
  // 挥棒落空：横拍打直线球，腿容易挡在门前 → LBW
  const across = shot === 'flick' || shot === 'pull' || shot === 'glance';
  const pLbw = across && (d.length === 'full' || d.length === 'yorker') ? 0.6 : across ? 0.35 : 0.2;
  return rng() < pLbw ? 'lbw' : 'bowled';
}

export function resolveContact(
  input: ShotInput | null,
  d: Delivery,
  ctx: BattingContext,
  rng: Rng,
): ContactResult {
  if (!input) {
    return {
      shot: null,
      lofted: false,
      judgement: 'leave',
      contact: 'miss',
      suit: 0,
      quality: 0,
      windows: ctx.windows,
      dismissal: missOutcome(d, null, rng),
    };
  }
  const shot: ShotKind = input.block ? 'block' : shotFromAim(input.aimDeg);
  const lofted = !input.block && input.loft > 0.05;
  const suit = suitability(shot, lofted, d);
  const ballMs = d.speedKmh / 3.6;

  // 生效窗口：适配度越高窗口越大；横向变化大的球窗口变小（hint 读出后影响小很多）
  const move = clamp(movement(d) / 0.6, 0, 1);
  let wm = (0.55 + 0.6 * suit) * (1 - 0.25 * move * (ctx.revealed ? 0.35 : 1));
  if (shot === 'block') wm *= 1.8;
  const windows = { perfectMs: ctx.windows.perfectMs * wm, goodMs: ctx.windows.goodMs * wm };
  const a = Math.abs(input.errMs);
  const mistimedMs = windows.goodMs * 1.7 + 18;
  const judgement: Judgement =
    a <= windows.perfectMs
      ? 'perfect'
      : a <= windows.goodMs
        ? 'good'
        : a <= mistimedMs
          ? input.errMs < 0
            ? 'early'
            : 'late'
          : 'miss';

  const base = { shot, lofted, judgement, suit, windows };
  if (judgement === 'miss') {
    return { ...base, contact: 'miss', quality: 0, dismissal: missOutcome(d, shot, rng) };
  }

  // 碰到了：中心 / 擦边 / 落空 的概率
  let pEdge: number;
  let pMiss = 0;
  let quality: number;
  if (judgement === 'perfect') {
    pEdge = 0.01 + (1 - suit) * 0.1;
    quality = 1 - 0.12 * (a / Math.max(1, windows.perfectMs));
  } else if (judgement === 'good') {
    pEdge = 0.04 + (1 - suit) * 0.24 + move * 0.08;
    const u = (a - windows.perfectMs) / Math.max(1, windows.goodMs - windows.perfectMs);
    quality = 0.85 - 0.3 * u;
  } else {
    pEdge = 0.28 + (1 - suit) * 0.35;
    pMiss = 0.18 + (1 - suit) * 0.3;
    const u = (a - windows.goodMs) / Math.max(1, mistimedMs - windows.goodMs);
    quality = 0.4 - 0.2 * u;
  }
  if (shot === 'block') {
    pEdge *= 0.3;
    pMiss *= 0.4;
  }
  quality *= 0.6 + 0.4 * suit;

  const roll = rng();
  if (roll < pMiss) {
    return { ...base, contact: 'miss', quality: 0, dismissal: missOutcome(d, shot, rng) };
  }
  if (roll < pMiss + pEdge) {
    // 擦边：短球横拍 → 顶边高飞；远离身体的球 → 外边飞向守门员/slip；其余 → 内边
    const topEdge =
      (shot === 'pull' || shot === 'cut') && (d.length === 'short' || d.length === 'bouncer');
    if (topEdge && rng() < 0.6) {
      const dir = shot === 'pull' ? range(rng, -150, -60) : range(rng, 70, 160);
      return {
        ...base,
        contact: 'edge',
        edge: 'top',
        quality: 0.1,
        hit: { speed: range(rng, 15, 20), launchDeg: range(rng, 52, 70), dirDeg: dir },
      };
    }
    const awayFromBody =
      d.line === 'off' || d.line === 'wide_off' || d.swing > 0.15 || d.turn > 0.15;
    if (rng() < (awayFromBody ? 0.75 : 0.35)) {
      return {
        ...base,
        contact: 'edge',
        edge: 'outside',
        quality: 0.1,
        hit: {
          speed: ballMs * range(rng, 0.45, 0.62),
          launchDeg: rng() < 0.55 ? range(rng, 6, 18) : 0,
          dirDeg: range(rng, 150, 179),
        },
      };
    }
    // 内边：直线球有小概率切进三柱门
    if (d.hitsStumps && rng() < 0.2) {
      return { ...base, contact: 'edge', edge: 'inside', quality: 0, dismissal: 'bowled' };
    }
    return {
      ...base,
      contact: 'edge',
      edge: 'inside',
      quality: 0.1,
      hit: { speed: ballMs * range(rng, 0.35, 0.5), launchDeg: 0, dirDeg: -range(rng, 140, 178) },
    };
  }

  // 打在中心
  let speed: number;
  let launchDeg = 0;
  if (shot === 'block') {
    speed = range(rng, 4, 9);
  } else if (shot === 'late_cut' || shot === 'glance') {
    // 借力打力：主要靠来球速度
    speed = ballMs * (0.42 + 0.36 * quality) + 3;
    if (lofted) speed = Math.max(speed, ctx.maxExit * 0.72 * quality);
  } else {
    speed = ctx.maxExit * (0.32 + 0.68 * quality) + clamp((d.speedKmh - 100) / 50, -0.5, 1) * 1.5;
  }
  if (lofted) {
    // 质量差的高吊球 = 打高不打远
    launchDeg = 20 + 18 * clamp(input.loft, 0, 1) + (1 - quality) * 26;
  } else {
    speed *= 0.9;
    // 贴地球打早了偶尔会挑起来
    if (judgement === 'early' && rng() < 0.3) launchDeg = range(rng, 14, 34);
  }
  // 打早 → 球偏向 leg 侧；打晚 → 偏向 off 侧
  const pull = clamp(input.errMs / Math.max(1, windows.goodMs), -1.8, 1.8) * 19;
  const dirDeg = normDeg(input.aimDeg + pull + gauss(rng) * (2.5 + (1 - quality) * 7));
  return { ...base, contact: 'middle', quality, hit: { speed, launchDeg, dirDeg } };
}
