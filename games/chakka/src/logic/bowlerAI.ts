/**
 * 会“读人”的 AI 投手：
 * - 从投手会的球种里按权重选球；关卡越难变化球越多；
 * - 统计玩家最近的击球倾向（爱打哪边、爱不爱高吊、最常用哪种击球），
 *   专挑让这些击球变得危险的线路/落点；
 * - 每个 over 之间调整守备阵型，把人挪到玩家最常打的区域。
 */
import { suitability, type ShotKind } from './batting';
import {
  REPERTOIRE,
  isSpin,
  type BowlerSpec,
  type DeliveryKind,
  type DeliveryPlan,
  type Length,
  type Line,
} from './delivery';
import {
  POSITIONS,
  angleGap,
  boundaryDist,
  buildField,
  polar,
  type FieldPreset,
  type Fielder,
  type Venue,
} from './field';
import { weighted, type Rng } from './rng';

export interface ShotRecord {
  shot: ShotKind;
  lofted: boolean;
  /** 实际击出的方向；没碰到球 = null */
  dirDeg: number | null;
  runs: number;
}

export const TENDENCY_WINDOW = 12;

export interface TendencySummary {
  n: number;
  legShare: number;
  offShare: number;
  loftShare: number;
  /** 平均每球得分 */
  runRate: number;
  /** 最常用的击球及占比（最多 3 种） */
  favourites: Array<{ shot: ShotKind; share: number }>;
  /** 得分最多的方向（度）；样本不够 = null */
  hotDeg: number | null;
  /** hot 方向上的球是不是多数飞出了圈（高吊/边界球） */
  hotIsDeep: boolean;
}

export function summarize(recent: readonly ShotRecord[]): TendencySummary {
  const list = recent.slice(-TENDENCY_WINDOW).filter((r) => r.shot !== 'block');
  const n = list.length;
  const empty: TendencySummary = {
    n,
    legShare: 0,
    offShare: 0,
    loftShare: 0,
    runRate: 0,
    favourites: [],
    hotDeg: null,
    hotIsDeep: false,
  };
  if (n === 0) return empty;
  const counts = new Map<ShotKind, number>();
  let leg = 0;
  let off = 0;
  let loft = 0;
  let runs = 0;
  for (const r of list) {
    counts.set(r.shot, (counts.get(r.shot) ?? 0) + 1);
    if (r.shot === 'flick' || r.shot === 'pull' || r.shot === 'glance') leg += 1;
    if (r.shot === 'cover' || r.shot === 'cut' || r.shot === 'late_cut') off += 1;
    if (r.lofted) loft += 1;
    runs += r.runs;
  }
  const favourites = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([shot, c]) => ({ shot, share: c / n }));

  // 得分热区：把 360° 分成 12 个 30° 扇区，按得分加权
  const bins = new Array<number>(12).fill(0);
  const deep = new Array<number>(12).fill(0);
  const hits = new Array<number>(12).fill(0);
  for (const r of list) {
    if (r.dirDeg === null || r.runs <= 0) continue;
    const b = Math.floor(((((r.dirDeg + 180) % 360) + 360) % 360) / 30) % 12;
    bins[b]! += r.runs;
    hits[b]! += 1;
    if (r.runs >= 4 || r.lofted) deep[b]! += 1;
  }
  let top = -1;
  for (let i = 0; i < 12; i++) if (hits[i]! >= 2 && (top < 0 || bins[i]! > bins[top]!)) top = i;
  return {
    n,
    legShare: leg / n,
    offShare: off / n,
    loftShare: loft / n,
    runRate: runs / n,
    favourites,
    hotDeg: top >= 0 ? top * 30 - 180 + 15 : null,
    hotIsDeep: top >= 0 && deep[top]! * 2 >= hits[top]!,
  };
}

/** 球种的“名义落点”（AI 评估用；实际落点还带投手准度的随机偏差） */
export function nominalLength(kind: DeliveryKind, spin: boolean): Length {
  switch (kind) {
    case 'full':
      return 'full';
    case 'yorker':
      return 'yorker';
    case 'bouncer':
      return spin ? 'short' : 'bouncer';
    default:
      return 'good';
  }
}

const LINE_WEIGHTS: Record<'pace' | 'spin' | 'yorker' | 'bouncer', Array<[Line, number]>> = {
  pace: [
    ['wide_off', 1],
    ['off', 4],
    ['middle', 3],
    ['leg', 1],
  ],
  spin: [
    ['wide_off', 0.8],
    ['off', 3],
    ['middle', 4],
    ['leg', 1.4],
  ],
  yorker: [
    ['wide_off', 0.6],
    ['off', 2],
    ['middle', 5],
    ['leg', 2],
  ],
  bouncer: [
    ['wide_off', 0.3],
    ['off', 2],
    ['middle', 4],
    ['leg', 1.5],
  ],
};

export interface PlanContext {
  /** 0..1：AI 针对玩家倾向做调整的力度 */
  adapt: number;
  /** 这个 over 里已经投过的球种（避免连投三颗一样的；bouncer 后接 yorker 的套路） */
  lastKinds: readonly DeliveryKind[];
}

/** 这颗球（名义上）对玩家常用击球的克制程度 0..1（1 = 玩家爱用的击球全都不合适） */
export function dangerTo(t: TendencySummary, length: Length, line: Line): number {
  if (t.favourites.length === 0) return 0.5;
  let fit = 0;
  let total = 0;
  for (const f of t.favourites) {
    fit += f.share * suitability(f.shot, t.loftShare > 0.5, { length, line });
    total += f.share;
  }
  return 1 - fit / Math.max(1e-6, total);
}

/** 所有 (球种, 线路) 候选的权重表（测试和调试面板也用） */
export function planWeights(
  bowler: BowlerSpec,
  t: TendencySummary,
  ctx: PlanContext,
): Array<[DeliveryPlan, number]> {
  const spin = isSpin(bowler.type);
  const out: Array<[DeliveryPlan, number]> = [];
  const last = ctx.lastKinds[ctx.lastKinds.length - 1];
  const prev = ctx.lastKinds[ctx.lastKinds.length - 2];
  for (const [kind, w0, stock] of REPERTOIRE[bowler.type]) {
    let wk = stock ? w0 : w0 * (0.15 + 1.6 * bowler.variety);
    if (last === kind && prev === kind) wk *= 0.3;
    if (last === 'bouncer' && kind === 'yorker') wk *= 1 + 1.5 * ctx.adapt;
    if (t.n >= 4 && t.loftShare > 0.5 && (kind === 'slower' || kind === 'yorker'))
      wk *= 1 + ctx.adapt;
    const lines =
      kind === 'yorker'
        ? LINE_WEIGHTS.yorker
        : kind === 'bouncer'
          ? LINE_WEIGHTS.bouncer
          : spin
            ? LINE_WEIGHTS.spin
            : LINE_WEIGHTS.pace;
    const length = nominalLength(kind, spin);
    for (const [line, wl] of lines) {
      let w = wk * wl;
      if (t.n >= 4 && ctx.adapt > 0) {
        w *= Math.exp(ctx.adapt * 2.2 * (dangerTo(t, length, line) - 0.5));
      }
      out.push([{ kind, line }, w]);
    }
  }
  return out;
}

export function pickPlan(
  bowler: BowlerSpec,
  t: TendencySummary,
  ctx: PlanContext,
  rng: Rng,
): DeliveryPlan {
  const plan = weighted(planWeights(bowler, t, ctx), rng);
  return { ...plan, aroundWicket: rng() < 0.12 * ctx.adapt };
}

export interface FieldContext {
  maxDeep: number;
  adapt: number;
  /** 当前 over 序号（0 起） */
  over: number;
  /** 最后一个 over（生涯模式）→ 收缩防守 */
  death: boolean;
}

export interface FieldPlan {
  preset: FieldPreset;
  fielders: Fielder[];
  /** 这个 over 被专门挪去热区的守场员 id（没有 = null），UI 可以高亮“Field change!” */
  movedId: number | null;
}

export function choosePreset(
  bowler: BowlerSpec,
  t: TendencySummary,
  ctx: FieldContext,
  rng: Rng,
): FieldPreset {
  const spin = isSpin(bowler.type);
  let preset: FieldPreset = spin ? 'spin_ring' : ctx.over === 0 ? 'attacking' : 'balanced';
  if (ctx.maxDeep >= 4 && (ctx.death || t.runRate >= 1.9)) preset = spin ? 'spread' : 'death';
  else if (ctx.maxDeep >= 3 && t.n >= 5 && t.runRate >= 2.4) preset = 'spread';
  if (t.n >= 5 && rng() < ctx.adapt + 0.15) {
    if (t.legShare >= 0.62) preset = 'leg_heavy';
    else if (t.offShare >= 0.62) preset = 'off_heavy';
  }
  return preset;
}

/** 每个 over 开始时调用：选阵型 + 针对热区挪一个人。 */
export function chooseField(
  bowler: BowlerSpec,
  t: TendencySummary,
  ctx: FieldContext,
  venue: Venue,
  rng: Rng,
): FieldPlan {
  const preset = choosePreset(bowler, t, ctx, rng);
  const fielders = buildField(preset, venue, ctx.maxDeep, !isSpin(bowler.type));
  let movedId: number | null = null;
  if (t.hotDeg !== null && ctx.adapt >= 0.3 && rng() < ctx.adapt + 0.2) {
    const hot = t.hotDeg;
    const field = fielders.filter((f) => f.role === 'field');
    const deepNow = field.filter((f) => f.deep).length;
    const wantDeep = t.hotIsDeep && ctx.maxDeep > 0;
    const angle = (f: Fielder) => Math.atan2(f.x, f.y) * (180 / Math.PI);
    // 热区已经有人守（同深度、20° 以内）就不动
    const covered = field.some((f) => f.deep === wantDeep && angleGap(angle(f), hot) < 20);
    if (!covered) {
      // 挪走离热区最远、且不是 slip 的人；要去深位而名额满了，就从深位里挑
      const pool = field.filter(
        (f) =>
          f.pos !== 'slip' && (wantDeep && deepNow >= ctx.maxDeep ? f.deep : !f.deep || !wantDeep),
      );
      let pickF: Fielder | undefined;
      for (const f of pool) {
        if (!pickF || angleGap(angle(f), hot) > angleGap(angle(pickF), hot)) pickF = f;
      }
      if (pickF) {
        const r = wantDeep
          ? boundaryDist(venue, hot) - 4
          : Math.min(24, boundaryDist(venue, hot) - 6);
        const p = polar(hot, r);
        pickF.x = p.x;
        pickF.y = p.y;
        pickF.deep = wantDeep;
        movedId = pickF.id;
      }
    }
  }
  return { preset, fielders, movedId };
}

/** 给 UI 用：阵型里每个位置的方向角（画小地图标签） */
export function positionDeg(f: Fielder): number {
  return f.role === 'field' && f.pos in POSITIONS
    ? POSITIONS[f.pos as keyof typeof POSITIONS].deg
    : f.role === 'keeper'
      ? 180
      : 0;
}
