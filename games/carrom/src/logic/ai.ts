/**
 * Carrom Adda 的 AI 对手。确定性：随机数只从 (s.seed, s.shotNo, s.turn, opts.seed) 派生，
 * 不改动对局状态，同一局面多次调用结果一致（除非设了 maxMs 时间预算，那就取决于机器快慢）。
 *
 * 思路（四个等级共用）：
 *  1. 生成候选杆：母子位置（底线上每 50 一个点 + “三点一线”的位置）× 目标子 × 四个洞，
 *     用“幽灵球”几何算出直接薄切的瞄准方向；再加经过左 / 右 / 对面库边一次反弹的翻袋打法
 *     （库边法向恢复系数不是 1，反弹点有闭式解）。路线被挡、切角太薄的直接丢掉。
 *  2. 按几何先验（切角、距离、子到洞的路线是否通畅）排序，只对前 maxSims 个候选用真实物理
 *     + 真实规则试算（cloneState → playShot），按结果打分：得子、送子、犯规、皇后、输赢、连杆。
 *  3. hard / ustad 再对最好的几杆加上自己的手抖各试几次，挑“抖了也稳”的那杆。
 *  4. 最后给选中的杆加上等级对应的瞄准噪声（角度 / 力度 / 落位），偶尔“看走眼”（噪声放大）。
 *
 *  easy   试算少、手抖大、常看走眼 —— 休闲玩家明显打得过
 *  normal 试算中等、手抖中等
 *  hard   试算多、手稳、会挑稳的杆
 *  ustad  试算最多、几乎不抖、带一点走位意识 —— 强，但仍会失手
 */
import { makeRng, mixSeed } from '../../../_kit/src/td';
import {
  type BoardState,
  type Pt,
  type Shot,
  BASE_X_MAX,
  BASE_X_MIN,
  BASE_Y,
  BOARD,
  COIN_MASS,
  COIN_R,
  FRICTION,
  MAX_SPEED,
  MIN_ANGLE,
  MIN_POWER,
  POCKETS,
  POCKET_R,
  QUEEN_ID,
  REST_CUSHION,
  REST_DISC,
  STRIKER_MASS,
  STRIKER_R,
  clamp,
  strikerFree,
} from './physics';
import {
  type AiLevel,
  type GameEvent,
  type MatchState,
  cloneState,
  current,
  fixShot,
  mustCover,
  placeStriker,
  playShot,
  queenEligible,
} from './rules';

export const AI_LEVELS: readonly AiLevel[] = ['easy', 'normal', 'hard', 'ustad'];

export interface AiParams {
  /** 第 2 步最多试算多少个候选（每个 = 一次整杆模拟）。 */
  maxSims: number;
  /** 瞄准角度噪声的标准差（弧度）。 */
  angleNoise: number;
  /** 力度噪声的相对标准差。 */
  powerNoise: number;
  /** 母子落位噪声的标准差（棋盘单位）。 */
  xNoise: number;
  /** 看走眼的概率：这一杆的噪声放大 blunderMul 倍。 */
  blunder: number;
  blunderMul: number;
  /** 会不会打一库翻袋。 */
  bank: boolean;
  /** 对最好的 robustTop 杆各加噪再试 robust 次，取平均分。0 = 不做。 */
  robust: number;
  robustTop: number;
  /** 走位权重（考虑打完后双方的子离洞多近）。 */
  positional: number;
}

export const AI_PARAMS: Readonly<Record<AiLevel, AiParams>> = {
  easy: {
    maxSims: 20,
    angleNoise: 0.03,
    powerNoise: 0.14,
    xNoise: 3.5,
    blunder: 0.18,
    blunderMul: 2.5,
    bank: true,
    robust: 0,
    robustTop: 0,
    positional: 0,
  },
  normal: {
    maxSims: 24,
    angleNoise: 0.024,
    powerNoise: 0.12,
    xNoise: 3,
    blunder: 0.15,
    blunderMul: 2.5,
    bank: true,
    robust: 0,
    robustTop: 0,
    positional: 0,
  },
  hard: {
    maxSims: 50,
    angleNoise: 0.016,
    powerNoise: 0.08,
    xNoise: 1.5,
    blunder: 0.08,
    blunderMul: 2.5,
    bank: true,
    robust: 2,
    robustTop: 3,
    positional: 1,
  },
  ustad: {
    maxSims: 100,
    angleNoise: 0.0115,
    powerNoise: 0.05,
    xNoise: 1,
    blunder: 0.04,
    blunderMul: 2.5,
    bank: true,
    robust: 3,
    robustTop: 4,
    positional: 2,
  },
};

export interface AiOpts {
  /** 额外混进随机数的种子（默认 0）。 */
  seed?: number;
  /** 覆盖等级参数（比如模拟“手更抖的普通玩家”）。 */
  params?: Partial<AiParams>;
  /** 覆盖试算上限。 */
  maxSims?: number;
  /** 时间预算（毫秒）：超时就用已经试算出的最好一杆。设了它结果就和机器速度有关，默认不限。 */
  maxMs?: number;
  /** false = 不加瞄准噪声（提示道具 / 测试用）。 */
  noise?: boolean;
  /**
   * 跟手：出手方领先对手几个子（可为负）。传了就按比分调手感：领先时手更抖、落后时更稳，
   * 让单人对局咬得更紧（每个子 ±15%，夹在 0.85–1.6 倍）。不传 = 不调（好友对战代打就不传）。
   */
  lead?: number;
}

export type ShotKind = 'direct' | 'bank' | 'nudge';

export interface AiChoice {
  /** 已经过 fixShot，可以直接 shoot。 */
  shot: Shot;
  /** 加噪声之前的那一杆（提示线可以画它）。 */
  ideal: Shot;
  kind: ShotKind;
  /** 瞄的子和洞（nudge 时 pocket = -1）。 */
  target: number;
  pocket: number;
  /** 无噪声试算的评分，>0 大致表示“预计有收获”。 */
  value: number;
  /** 实际做了多少次整杆模拟。 */
  sims: number;
  blundered: boolean;
}

interface Cand {
  x: number;
  angle: number;
  power: number;
  prior: number;
  kind: ShotKind;
  target: number;
  pocket: number;
}

const RS = STRIKER_R;
const SUM = STRIKER_R + COIN_R;
/** 碰撞后子的速度 / 母子法向速度。 */
const KICK = ((1 + REST_DISC) * STRIKER_MASS) / (STRIKER_MASS + COIN_MASS);
const SIN_MIN = Math.sin(MIN_ANGLE);
const NUDGE_SIMS = 24;

// 线段 a→b 周围 clear 距离内有没有别的子（skip 除外）
function segClear(
  b: BoardState,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  clear: number,
  skip: number,
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) return true;
  const c2 = clear * clear;
  for (let i = 1; i < b.discs.length; i++) {
    if (i === skip) continue;
    const d = b.discs[i]!;
    if (!d.on) continue;
    const t = clamp(((d.x - ax) * dx + (d.y - ay) * dy) / len2, 0, 1);
    const px = ax + dx * t - d.x;
    const py = ay + dy * t - d.y;
    if (px * px + py * py < c2) return false;
  }
  return true;
}

function nearPocket(x: number, y: number, margin: number): boolean {
  for (const p of POCKETS) {
    const dx = p.x - x;
    const dy = p.y - y;
    if (dx * dx + dy * dy < (POCKET_R + margin) * (POCKET_R + margin)) return true;
  }
  return false;
}

/** 当前出手方这一杆该瞄哪些子。 */
function targetsOf(s: MatchState, P: number): number[] {
  const me = s.players[P as 0 | 1];
  const out: number[] = [];
  const covering = mustCover(s, P);
  // 只剩最后一子而皇后还在台上：打进去是犯规，只能先打皇后
  const lastTrap = me.bag.length === s.coins - 1 && s.queen === 'board';
  if (queenEligible(s, P) && !covering) out.push(QUEEN_ID);
  if (!lastTrap || out.length === 0)
    for (const d of s.board.discs) if (d.on && d.kind === me.color) out.push(d.id);
  return out;
}

interface Route {
  angle: number;
  /** 出手点 → 反弹点（直接打时为 0）、反弹点 → 幽灵球 的长度。 */
  len1: number;
  len2: number;
  /** 反弹后剩下的速度比例（直接打 = 1）。 */
  keepF: number;
  /** 到达幽灵球时的方向（单位向量）。 */
  dx: number;
  dy: number;
}

/**
 * 母子从底线 sx 出发、到达幽灵球位置 (gx,gy) 的路线。via: 0 直接；1 左库；2 右库；3 对面库。
 * 库边只损失法向速度（×REST_CUSHION），所以入射斜率 m 满足 Δ = a·m + q·m/e，有闭式解。
 * 路线不合法（不朝前 / 被挡 / 反弹点在洞口）返回 null。
 */
function route(
  b: BoardState,
  P: number,
  sx: number,
  gx: number,
  gy: number,
  via: number,
  skip: number,
): Route | null {
  const baseY = BASE_Y[P as 0 | 1];
  const fwd = P === 0 ? -1 : 1;
  let wx = sx;
  let wy: number = baseY;
  let len1 = 0;
  let keepF = 1;
  if (via !== 0) {
    if (via === 3) {
      const farY = P === 0 ? RS : BOARD - RS;
      const a = Math.abs(farY - baseY);
      const q = Math.abs(farY - gy);
      wx = sx + (a * (gx - sx)) / (a + q / REST_CUSHION);
      wy = farY;
    } else {
      const W = via === 1 ? RS : BOARD - RS;
      const a = Math.abs(W - sx);
      const q = Math.abs(W - gx);
      wx = W;
      wy = baseY + (a * (gy - baseY)) / (a + q / REST_CUSHION);
    }
    if (wx < RS || wx > BOARD - RS || wy < RS || wy > BOARD - RS) return null;
    if (nearPocket(wx, wy, 12)) return null;
    const ix = wx - sx;
    const iy = wy - baseY;
    len1 = Math.sqrt(ix * ix + iy * iy);
    if (len1 < 1) return null;
    const nrm = via === 3 ? Math.abs(iy) / len1 : Math.abs(ix) / len1;
    keepF = Math.sqrt(1 - nrm * nrm + REST_CUSHION * REST_CUSHION * nrm * nrm);
  }
  const lx = gx - wx;
  const ly = gy - wy;
  const len2 = Math.sqrt(lx * lx + ly * ly);
  if (len2 < 1) return null;
  // 第一段方向必须朝前
  const fx = via === 0 ? lx : wx - sx;
  const fy = via === 0 ? ly : wy - baseY;
  const fl = via === 0 ? len2 : len1;
  if ((fy * fwd) / fl < SIN_MIN + 0.01) return null;
  if (!segClear(b, wx, wy, gx, gy, SUM - 1, skip)) return null;
  if (via !== 0 && !segClear(b, sx, baseY, wx, wy, SUM - 1, -1)) return null;
  return { angle: Math.atan2(fy, fx), len1, len2, keepF, dx: lx / len2, dy: ly / len2 };
}

// 到达幽灵球时还要有 vImp 的速度，需要多大的 power（可能 > 1）
function powerFor(r: Route, vImp: number): number {
  let v0sq = vImp * vImp + 2 * FRICTION * r.len2;
  if (r.len1 > 0) v0sq = v0sq / (r.keepF * r.keepF) + 2 * FRICTION * r.len1;
  return Math.sqrt(v0sq) / MAX_SPEED;
}

function genCandidates(s: MatchState, P: number, bank: boolean): Cand[] {
  const b = s.board;
  const baseY = BASE_Y[P as 0 | 1];
  const fwd = P === 0 ? -1 : 1;
  const xs: number[] = [];
  for (let x = BASE_X_MIN; x <= BASE_X_MAX; x += 50) if (strikerFree(b, P, x)) xs.push(x);
  const targets = targetsOf(s, P);
  const lastTrap = s.queen === 'board' && s.players[P as 0 | 1].bag.length === s.coins - 1;
  const out: Cand[] = [];
  // 每个（目标, 洞, 打法）只留先验最好的两个母子位置
  let group: Cand[] = [];
  const flush = () => {
    group.sort((a, c) => c.prior - a.prior);
    for (let i = 0; i < group.length && i < 2; i++) {
      const c = group[i]!;
      out.push(c);
      // 同一条线再给一个大力版本
      const p2 = Math.min(1, c.power * 1.45);
      if (p2 > c.power + 0.03) out.push({ ...c, power: p2, prior: c.prior * 0.7 });
    }
    group = [];
  };

  for (const tid of targets) {
    const t = b.discs[tid]!;
    const want = tid === QUEEN_ID ? (lastTrap ? 1.6 : 1.15) : 1;
    for (let k = 0; k < 4; k++) {
      const pk = POCKETS[k]!;
      const ux0 = pk.x - t.x;
      const uy0 = pk.y - t.y;
      const dTK = Math.sqrt(ux0 * ux0 + uy0 * uy0);
      if (dTK < 1) continue;
      const ux = ux0 / dTK;
      const uy = uy0 / dTK;
      const gx = t.x - ux * SUM;
      const gy = t.y - uy * SUM;
      if (gx < RS || gx > BOARD - RS || gy < RS || gy > BOARD - RS) continue;
      // 子到洞口的路
      const open = segClear(
        b,
        t.x,
        t.y,
        pk.x - ux * POCKET_R,
        pk.y - uy * POCKET_R,
        2 * COIN_R - 2,
        tid,
      );
      const vc = Math.sqrt(2 * FRICTION * Math.max(0, dTK - POCKET_R * 0.5));
      const pos = xs.slice();
      // 三点一线的母子位置
      if (uy * fwd > 0.05) {
        const lx = gx - (ux * (gy - baseY)) / uy;
        if (lx >= BASE_X_MIN && lx <= BASE_X_MAX && strikerFree(b, P, lx)) pos.push(lx);
      }
      for (let via = 0; via < (bank ? 4 : 1); via++) {
        for (const sx of pos) {
          const r = route(b, P, sx, gx, gy, via, tid);
          if (!r) continue;
          const cut = r.dx * ux + r.dy * uy;
          if (cut < 0.3) continue;
          const need = powerFor(r, vc / (cut * KICK));
          if (need > 0.95) continue;
          group.push({
            x: sx,
            angle: r.angle,
            power: clamp(need * 1.3 + 0.04, MIN_POWER, 1),
            prior:
              want *
              cut *
              cut *
              (1 - dTK / 1700) *
              (1 - (r.len1 + r.len2) / 3200) *
              (open ? 1 : 0.12) *
              (via === 0 ? 1 : 0.4),
            kind: via === 0 ? 'direct' : 'bank',
            target: tid,
            pocket: k,
          });
        }
        flush();
      }
    }
  }
  return out;
}

/**
 * 没有像样的进攻线路时的保底（比如子贴在自己身后的库边上）：绕着目标子每 30° 取一个撞击点，
 * 直接或借一库去碰它，把子撞向最顺的那个洞 / 撞到好打的位置。全部交给试算去挑。
 */
function genNudges(s: MatchState, P: number): Cand[] {
  const b = s.board;
  const fwd = P === 0 ? -1 : 1;
  const out: Cand[] = [];
  const xs = [BASE_X_MIN + 60, 500, BASE_X_MAX - 60].filter((x) => strikerFree(b, P, x));
  for (const tid of targetsOf(s, P)) {
    const t = b.discs[tid]!;
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6;
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      const gx = t.x - nx * SUM;
      const gy = t.y - ny * SUM;
      if (gx < RS || gx > BOARD - RS || gy < RS || gy > BOARD - RS) continue;
      // 撞出去的方向离哪个洞最顺
      let aim = -1;
      let pocket = -1;
      for (let i = 0; i < 4; i++) {
        const px = POCKETS[i]!.x - t.x;
        const py = POCKETS[i]!.y - t.y;
        const c = (px * nx + py * ny) / Math.sqrt(px * px + py * py);
        if (c > aim) {
          aim = c;
          pocket = i;
        }
      }
      for (let via = 0; via < 4; via++) {
        for (const sx of xs) {
          const r = route(b, P, sx, gx, gy, via, tid);
          if (!r) continue;
          const cut = r.dx * nx + r.dy * ny;
          if (cut < 0.2) continue;
          const need = powerFor(r, 900 / (cut * KICK));
          if (need > 0.95) continue;
          out.push({
            x: sx,
            angle: r.angle,
            power: clamp(need, MIN_POWER, 1),
            prior: 0.05 * (0.5 + cut) * (1.2 + aim) * (via === 0 ? 1 : 0.7),
            kind: 'nudge',
            target: tid,
            pocket,
          });
        }
      }
    }
  }
  if (out.length === 0) {
    // 什么都够不着：朝对面库打几杆不同角度的，总有一杆能弹回来碰到点什么
    for (const [x, ang, power] of [
      [500, Math.PI / 2, 0.5],
      [BASE_X_MIN + 120, 1.2, 0.6],
      [BASE_X_MAX - 120, Math.PI - 1.2, 0.6],
      [BASE_X_MIN, 1.45, 0.75],
      [BASE_X_MAX, Math.PI - 1.45, 0.75],
    ] as const)
      out.push({ x, angle: fwd * ang, power, prior: 0.001, kind: 'nudge', target: -1, pocket: -1 });
  }
  return out;
}

// 子离洞多近（0..1），走位评估用
function ease(d: Pt): number {
  let best = 0;
  for (const p of POCKETS) {
    const dx = p.x - d.x;
    const dy = p.y - d.y;
    const e = 1 - Math.sqrt(dx * dx + dy * dy) / 480;
    if (e > best) best = e;
  }
  return best;
}

/** 一杆打完后的局面对 P 有多好（相对出手前）。 */
function evaluate(before: MatchState, after: MatchState, P: number, positional: number): number {
  if (after.winner === P) return 1000;
  if (after.winner === 1 - P) return -1000;
  const O = (1 - P) as 0 | 1;
  const m0 = before.players[P as 0 | 1];
  const m1 = after.players[P as 0 | 1];
  const o0 = before.players[O];
  const o1 = after.players[O];
  let v =
    10 * (m1.bag.length - m0.bag.length) -
    9 * (o1.bag.length - o0.bag.length) -
    10 * (m1.due - m0.due) -
    3 * (m1.fouls - m0.fouls);
  if (after.queen !== before.queen) {
    if (after.queen === 'covered') v += after.queenBy === P ? 25 : -25;
    else if (after.queen === 'pending') v += 9;
    else if (before.queen === 'pending') v -= 9;
  }
  const kept = after.turn === P;
  if (kept) v += 4;
  if (positional > 0) {
    let mine = 0;
    let theirs = 0;
    for (const d of after.board.discs) {
      if (!d.on) continue;
      if (d.kind === m1.color) mine += ease(d);
      else if (d.kind === o1.color) theirs += ease(d);
    }
    v += positional * (kept ? mine - 0.3 * theirs : 0.3 * mine - theirs);
  }
  return v;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * 单人对局（主页低 / 中 / 高）在 AI_PARAMS 之上的微调。
 * 只在单人对局传进 chooseShot（soloOpts）；好友对战代打不用，仍是原来的 normal。
 */
export const SOLO_PARAMS: Readonly<Partial<Record<AiLevel, Partial<AiParams>>>> = {
  // 低档：新手约 60%
  easy: { maxSims: 8, angleNoise: 0.05, powerNoise: 0.23, xNoise: 7, blunder: 0.32, bank: false },
  // 中档：普通玩家约 25%（12-22 从 40% 调低）
  normal: { maxSims: 40, angleNoise: 0.017, powerNoise: 0.09, xNoise: 2, blunder: 0.09 },
  // 高档：普通玩家约 5%（12-22 加强，且不按比分放水）
  ustad: {
    maxSims: 120,
    angleNoise: 0.007,
    powerNoise: 0.03,
    xNoise: 0.6,
    blunder: 0.02,
    robust: 4,
    robustTop: 5,
  },
};

/** 高档（ustad）不按比分放水：领先了也不手抖。 */
const SOLO_NO_ADAPT: readonly AiLevel[] = ['ustad'];

/** 单人对局给 chooseShot 的参数：等级微调 + 按比分调手感（lead = AI 领先的子数）。 */
export function soloOpts(level: AiLevel, lead: number): Pick<AiOpts, 'lead' | 'params'> {
  return { lead: SOLO_NO_ADAPT.includes(level) ? undefined : lead, params: SOLO_PARAMS[level] };
}

/**
 * 给当前出手方选一杆。level 默认取该座位的等级（人类座位按 normal）。
 * 不改动 s。返回的 shot 可以直接传给 shoot / playShot。
 */
export function chooseShot(
  s: MatchState,
  level: AiLevel = current(s).level ?? 'normal',
  opts: AiOpts = {},
): AiChoice {
  const P = s.turn;
  const prm: AiParams = { ...AI_PARAMS[level], ...opts.params };
  if (opts.maxSims !== undefined) prm.maxSims = opts.maxSims;
  if (opts.lead !== undefined) {
    const f = Math.min(1.6, Math.max(0.85, 1 + 0.15 * opts.lead));
    prm.angleNoise *= f;
    prm.powerNoise *= f;
    prm.xNoise *= f;
    prm.blunder = Math.min(0.5, prm.blunder * f);
  }
  const rng = makeRng(mixSeed((s.seed ^ (opts.seed ?? 0)) >>> 0, s.shotNo * 2 + P + 1));
  // 四个均匀数之和 ≈ 正态，σ=1
  const gauss = () => (rng.next() + rng.next() + rng.next() + rng.next() - 2) * Math.sqrt(3);
  const deadline = opts.maxMs !== undefined ? now() + opts.maxMs : Infinity;

  let cands = genCandidates(s, P, prm.bank);
  // 进攻线路太少：加上保底的“碰一碰”候选，并保证至少试算 NUDGE_SIMS 个
  const stuck = cands.length < 4;
  if (stuck) cands = cands.concat(genNudges(s, P));
  cands.sort((a, c) => c.prior - a.prior);
  const n = Math.max(
    1,
    Math.min(cands.length, stuck ? Math.max(prm.maxSims, NUDGE_SIMS) : prm.maxSims),
  );

  const base = cloneState(s);
  let sims = 0;
  const trial = (shot: Shot): number => {
    const t = cloneState(base);
    playShot(t, shot, true);
    sims++;
    return evaluate(base, t, P, prm.positional);
  };
  const jitter = (c: Shot, mul: number): Shot => ({
    x: c.x + gauss() * prm.xNoise * mul,
    angle: c.angle + gauss() * prm.angleNoise * mul,
    power: c.power * (1 + gauss() * prm.powerNoise * mul),
  });

  const scored: { c: Cand; v: number }[] = [];
  for (let i = 0; i < n; i++) {
    const c = cands[i]!;
    scored.push({ c, v: trial(c) });
    if (now() > deadline) break;
  }
  // 分数相同按先验（scored 本来就是先验顺序，稳定排序）
  scored.sort((a, c) => c.v - a.v);
  let best = scored[0]!;
  if (prm.robust > 0 && scored.length > 1) {
    let bestMean = -Infinity;
    const top = Math.min(prm.robustTop, scored.length);
    for (let i = 0; i < top; i++) {
      const e = scored[i]!;
      let sum = e.v;
      let cnt = 1;
      for (let r = 0; r < prm.robust && now() <= deadline; r++) {
        sum += trial(jitter(e.c, 1));
        cnt++;
      }
      const mean = sum / cnt;
      if (mean > bestMean) {
        bestMean = mean;
        best = e;
      }
    }
  }

  const c = best.c;
  const ideal = fixShot(s, c);
  const blundered = opts.noise !== false && rng.next() < prm.blunder;
  const shot = opts.noise === false ? ideal : fixShot(s, jitter(c, blundered ? prm.blunderMul : 1));
  return {
    shot,
    ideal,
    kind: c.kind,
    target: c.target,
    pocket: c.pocket,
    value: best.v,
    sims,
    blundered,
  };
}

/** 提示道具：按 hard 的眼光挑一杆，不加噪声。 */
export function hintShot(s: MatchState): AiChoice {
  return chooseShot(s, 'hard', { noise: false, params: { robust: 0 } });
}

export interface AiTurn {
  choice: AiChoice;
  events: GameEvent[];
}

/** AI 想一杆并直接打完（模拟器 / 测试用；正式场景请自己 chooseShot → placeStriker → shoot → advance）。 */
export function aiPlay(s: MatchState, level?: AiLevel, opts?: AiOpts): AiTurn {
  const choice = chooseShot(s, level, opts);
  placeStriker(s, choice.shot.x);
  return { choice, events: playShot(s, choice.shot, true) };
}
