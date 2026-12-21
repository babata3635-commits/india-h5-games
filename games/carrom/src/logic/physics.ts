/**
 * Carrom Adda 的圆盘物理（纯逻辑，不依赖 Phaser）。固定步长、完全确定：
 * 同一个盘面 + 同一杆，结果永远一样（不用 Math.random，只有加减乘除和 sqrt；
 * 出手方向的 sin/cos 只在 launch 时算一次）。
 *
 * 坐标：棋盘内沿（库边以内的台面）是 BOARD×BOARD 的正方形，x 向右、y 向下，
 * 左上角 (0,0)。玩家 0（人）坐在下方，玩家 1（AI）坐在上方。
 *
 *   子（goti）半径 COIN_R=26，母子（striker）半径 STRIKER_R=34，质量 1 : 2.2
 *   四个洞在四角，洞心离两边各 POCKET_INSET=42；圆心进入洞心 POCKET_R=44 以内就算进洞
 *     POCKETS[0] 左上 (42,42)   POCKETS[1] 右上 (958,42)
 *     POCKETS[2] 左下 (42,958)  POCKETS[3] 右下 (958,958)
 *   底线：玩家 0 在 y=BASE_Y[0]=840，玩家 1 在 y=BASE_Y[1]=160；
 *     母子圆心放在底线上 x∈[BASE_X_MIN=200, BASE_X_MAX=800]（两端就是两个底圈的圆心），
 *     不能压着任何一个子（strikerFree / freeStrikerX）。
 *   出手：Shot{x, angle, power}。方向向量 = (cos angle, sin angle)，和屏幕坐标一致
 *     （renderer 直接 atan2(dy, dx)）。只能朝前打：玩家 0 的 angle∈[-π+MIN_ANGLE, -MIN_ANGLE]
 *     （正上方 = -π/2），玩家 1 的 angle∈[MIN_ANGLE, π-MIN_ANGLE]（正下方 = π/2）。
 *     power∈[MIN_POWER, 1]，初速 = power × MAX_SPEED（单位/秒）。
 *
 * 运动模型：滑动摩擦 = 恒定减速度 FRICTION；圆-圆碰撞沿连心线按质量交换冲量，
 * 恢复系数 REST_DISC；撞库边法向速度乘 REST_CUSHION。不模拟旋转。
 * 每个 DT 里按当前最大速度自适应切子步（一步最多走 MAX_TRAVEL），最大力度也不会穿透。
 *
 * 两种用法：
 *   · 一步到位：simulate(board, player, shot) → 终盘 + 事件（AI、测试用）
 *   · 逐帧：launch(board, player, shot) 之后每帧调 step(board, events) 若干次（60fps 调 2 次），
 *     返回 false 表示全部停稳。事件带 step 序号，可以直接拿来配音效。
 */

export const BOARD = 1000;
export const CENTER = BOARD / 2;
export const COIN_R = 26;
export const STRIKER_R = 34;
export const COIN_MASS = 1;
export const STRIKER_MASS = 2.2;

export const POCKET_INSET = 42;
export const POCKET_R = 44;
export interface Pt {
  x: number;
  y: number;
}
/** 0 左上、1 右上、2 左下、3 右下。 */
export const POCKETS: readonly Pt[] = [
  { x: POCKET_INSET, y: POCKET_INSET },
  { x: BOARD - POCKET_INSET, y: POCKET_INSET },
  { x: POCKET_INSET, y: BOARD - POCKET_INSET },
  { x: BOARD - POCKET_INSET, y: BOARD - POCKET_INSET },
];

/** 两位玩家底线的 y（下标 = 玩家）。 */
export const BASE_Y: readonly [number, number] = [840, 160];
export const BASE_X_MIN = 200;
export const BASE_X_MAX = 800;

export const DT = 1 / 120;
/** 一杆最多模拟这么多步（15 秒），到点强制停下；正常 4 秒内就停了。 */
export const MAX_STEPS = 15 * 120;
export const MAX_SPEED = 2300;
export const MIN_POWER = 0.1;
/** 出手方向与底线的最小夹角。 */
export const MIN_ANGLE = (6 * Math.PI) / 180;
/** 滑动摩擦减速度（单位/秒²）。满力母子不碰任何东西能滑 MAX_SPEED²/(2·FRICTION)≈8000（台面撒了粉，滑得远）。 */
export const FRICTION = 330;
export const REST_DISC = 0.94;
export const REST_CUSHION = 0.85;
/** 一个子步里任何圆盘最多移动的距离；远小于最小半径，保证不穿透。 */
export const MAX_TRAVEL = 9;
const MAX_SUB = 8;
const STOP_SPEED = 3;
/** 法向速度低于它的碰撞 / 撞库不产生事件（免得开球时刷屏）。 */
export const EVENT_MIN_SPEED = 25;

export type Mode = 'classic' | 'quick';
export type DiscKind = 'striker' | 'queen' | 'white' | 'black';

/** 每方的子数。 */
export const COINS: Readonly<Record<Mode, number>> = { classic: 9, quick: 5 };
export const STRIKER_ID = 0;
export const QUEEN_ID = 1;

export interface Disc {
  /** = 在 discs 里的下标。0 母子，1 皇后，接着是白子，再是黑子。 */
  id: number;
  kind: DiscKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 是否在台面上（进洞 / 母子没摆上来时为 false）。 */
  on: boolean;
}

export interface BoardState {
  discs: Disc[];
  /** 本杆已经模拟了多少步。 */
  step: number;
  moving: boolean;
}

export interface Shot {
  /** 母子在底线上的 x。 */
  x: number;
  /** 弧度，方向 = (cos, sin)，y 向下。 */
  angle: number;
  /** 0..1 */
  power: number;
}

export type PhysEvent =
  /** 两个圆盘相撞：speed = 法向相对速度，(x,y) = 接触点。a 的 id 小于 b。 */
  | { t: 'hit'; step: number; a: number; b: number; speed: number; x: number; y: number }
  /** 撞库边：side 0 左 1 右 2 上 3 下。 */
  | { t: 'cushion'; step: number; id: number; speed: number; side: number; x: number; y: number }
  | { t: 'pocket'; step: number; id: number; kind: DiscKind; pocket: number };

export function radiusOf(id: number): number {
  return id === STRIKER_ID ? STRIKER_R : COIN_R;
}

// ---------- 开局摆法 ----------

/** 相邻两子圆心距（留 1 单位缝，开球前谁也不挨着谁）。 */
export const RING_GAP = 2 * COIN_R + 1;

/**
 * 开局摆法（不含母子）：皇后在正中，外面按六边形密排。
 *  classic：内圈 6（白黑相间）+ 外圈 12 → 9 白 9 黑
 *  quick  ：内圈 6（白黑相间）+ 外圈 4 → 5 白 5 黑
 * 颜色关于中心 180° 反对称（一方看到的局面 = 另一方看到的局面换色），先后手之外没有座位优势。
 */
export function layout(mode: Mode): { kind: DiscKind; x: number; y: number }[] {
  const out: { kind: DiscKind; x: number; y: number }[] = [{ kind: 'queen', x: CENTER, y: CENTER }];
  const put = (kind: DiscKind, deg: number, r: number) => {
    const a = (deg * Math.PI) / 180;
    // 四舍五入到 1/1000，免得不同引擎的 sin/cos 末位差异带进盘面
    out.push({
      kind,
      x: Math.round((CENTER + Math.cos(a) * r) * 1000) / 1000,
      y: Math.round((CENTER + Math.sin(a) * r) * 1000) / 1000,
    });
  };
  for (let k = 0; k < 6; k++) put(k % 2 === 0 ? 'white' : 'black', 90 + 60 * k, RING_GAP);
  if (mode === 'classic') {
    const outer: DiscKind[] = ['white', 'black', 'white', 'black', 'white', 'white'];
    for (let k = 0; k < 12; k++) {
      const c = k < 6 ? outer[k]! : outer[k - 6] === 'white' ? 'black' : 'white';
      put(c, 90 + 30 * k, k % 2 === 0 ? 2 * RING_GAP : Math.sqrt(3) * RING_GAP);
    }
  } else {
    put('white', 150, 2 * RING_GAP);
    put('black', 210, 2 * RING_GAP);
    put('black', 330, 2 * RING_GAP);
    put('white', 30, 2 * RING_GAP);
  }
  return out;
}

/** 新盘面：母子不在台上，子按 layout 摆好。id：0 母子，1 皇后，2.. 白子，之后黑子。 */
export function createBoard(mode: Mode): BoardState {
  const l = layout(mode);
  const discs: Disc[] = [
    { id: 0, kind: 'striker', x: CENTER, y: BASE_Y[0], vx: 0, vy: 0, on: false },
  ];
  for (const kind of ['queen', 'white', 'black'] as const)
    for (const c of l)
      if (c.kind === kind)
        discs.push({ id: discs.length, kind, x: c.x, y: c.y, vx: 0, vy: 0, on: true });
  return { discs, step: 0, moving: false };
}

export function cloneBoard(b: BoardState): BoardState {
  const src = b.discs;
  const discs = new Array<Disc>(src.length);
  for (let i = 0; i < src.length; i++) {
    const d = src[i]!;
    discs[i] = { id: d.id, kind: d.kind, x: d.x, y: d.y, vx: d.vx, vy: d.vy, on: d.on };
  }
  return { discs, step: b.step, moving: b.moving };
}

// ---------- 摆母子 / 出手 ----------

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** 把角度夹到该玩家允许的朝前范围里。 */
export function clampAngle(player: number, angle: number): number {
  let a = Math.atan2(Math.sin(angle), Math.cos(angle));
  if (player === 1) a = -a;
  // 现在按玩家 0 处理：合法范围 [-π+MIN, -MIN]
  if (a > 0) a = a < Math.PI / 2 ? -MIN_ANGLE : -Math.PI + MIN_ANGLE;
  a = clamp(a, -Math.PI + MIN_ANGLE, -MIN_ANGLE);
  return player === 1 ? -a : a;
}

/** 母子摆在 (x, 底线) 会不会压到子。 */
export function strikerFree(b: BoardState, player: number, x: number): boolean {
  const y = BASE_Y[player as 0 | 1];
  const rr = STRIKER_R + COIN_R + 0.5;
  for (let i = 1; i < b.discs.length; i++) {
    const d = b.discs[i]!;
    if (!d.on) continue;
    const dx = d.x - x;
    const dy = d.y - y;
    if (dx * dx + dy * dy < rr * rr) return false;
  }
  return true;
}

/** 离 want 最近的、不压子的底线 x（整条底线都被堵死时返回夹过的 want，实战中不会发生）。 */
export function freeStrikerX(b: BoardState, player: number, want: number): number {
  const x0 = clamp(want, BASE_X_MIN, BASE_X_MAX);
  if (strikerFree(b, player, x0)) return x0;
  for (let k = 1; k <= BASE_X_MAX - BASE_X_MIN; k++) {
    // 先试靠近棋盘中线的一侧，保证确定性
    const first = x0 <= CENTER ? x0 + k : x0 - k;
    const second = x0 <= CENTER ? x0 - k : x0 + k;
    if (first >= BASE_X_MIN && first <= BASE_X_MAX && strikerFree(b, player, first)) return first;
    if (second >= BASE_X_MIN && second <= BASE_X_MAX && strikerFree(b, player, second))
      return second;
  }
  return x0;
}

/** 把一杆修成合法的：x 夹进底线并避开子，角度朝前，力度进范围。 */
export function legalShot(b: BoardState, player: number, shot: Shot): Shot {
  return {
    x: freeStrikerX(b, player, shot.x),
    angle: clampAngle(player, shot.angle),
    power: clamp(shot.power, MIN_POWER, 1),
  };
}

/** 把母子摆到该玩家底线上（不检查是否压子，静止）。 */
export function setStriker(b: BoardState, player: number, x: number): void {
  const s = b.discs[STRIKER_ID]!;
  s.x = clamp(x, BASE_X_MIN, BASE_X_MAX);
  s.y = BASE_Y[player as 0 | 1];
  s.vx = 0;
  s.vy = 0;
  s.on = true;
}

/** 出手：摆好母子并给初速。之后调 step 推进。不做合法性修正（先过一遍 legalShot）。 */
export function launch(b: BoardState, player: number, shot: Shot): void {
  setStriker(b, player, shot.x);
  const s = b.discs[STRIKER_ID]!;
  const v = clamp(shot.power, 0, 1) * MAX_SPEED;
  s.vx = Math.cos(shot.angle) * v;
  s.vy = Math.sin(shot.angle) * v;
  b.step = 0;
  b.moving = true;
}

// ---------- 推进 ----------

// 子步里复用的临时数组（同步调用，不会重入）
const actIdx: number[] = [];
const onIdx: number[] = [];

function substep(b: BoardState, h: number, out: PhysEvent[] | null, full: boolean): void {
  const ds = b.discs;
  const n = ds.length;
  const dec = FRICTION * h;
  onIdx.length = 0;
  actIdx.length = 0;
  // 1) 摩擦 + 位移 + 进洞 + 库边
  for (let i = 0; i < n; i++) {
    const d = ds[i]!;
    if (!d.on) continue;
    if (d.vx !== 0 || d.vy !== 0) {
      const sp = Math.sqrt(d.vx * d.vx + d.vy * d.vy);
      if (sp <= dec || sp < STOP_SPEED) {
        d.vx = 0;
        d.vy = 0;
      } else {
        const k = (sp - dec) / sp;
        d.vx *= k;
        d.vy *= k;
        d.x += d.vx * h;
        d.y += d.vy * h;
        // 进洞：只有角上才需要算
        const px = d.x < CENTER ? POCKET_INSET : BOARD - POCKET_INSET;
        const py = d.y < CENTER ? POCKET_INSET : BOARD - POCKET_INSET;
        const qx = d.x - px;
        const qy = d.y - py;
        if (qx * qx + qy * qy <= POCKET_R * POCKET_R) {
          d.on = false;
          d.vx = 0;
          d.vy = 0;
          if (out)
            out.push({
              t: 'pocket',
              step: b.step,
              id: i,
              kind: d.kind,
              pocket: (d.x < CENTER ? 0 : 1) + (d.y < CENTER ? 0 : 2),
            });
          continue;
        }
        const r = i === 0 ? STRIKER_R : COIN_R;
        const hi = BOARD - r;
        if (d.x < r) {
          d.x = r;
          if (d.vx < 0) {
            if (full && out && -d.vx >= EVENT_MIN_SPEED)
              out.push({ t: 'cushion', step: b.step, id: i, speed: -d.vx, side: 0, x: 0, y: d.y });
            d.vx = -d.vx * REST_CUSHION;
          }
        } else if (d.x > hi) {
          d.x = hi;
          if (d.vx > 0) {
            if (full && out && d.vx >= EVENT_MIN_SPEED)
              out.push({
                t: 'cushion',
                step: b.step,
                id: i,
                speed: d.vx,
                side: 1,
                x: BOARD,
                y: d.y,
              });
            d.vx = -d.vx * REST_CUSHION;
          }
        }
        if (d.y < r) {
          d.y = r;
          if (d.vy < 0) {
            if (full && out && -d.vy >= EVENT_MIN_SPEED)
              out.push({ t: 'cushion', step: b.step, id: i, speed: -d.vy, side: 2, x: d.x, y: 0 });
            d.vy = -d.vy * REST_CUSHION;
          }
        } else if (d.y > hi) {
          d.y = hi;
          if (d.vy > 0) {
            if (full && out && d.vy >= EVENT_MIN_SPEED)
              out.push({
                t: 'cushion',
                step: b.step,
                id: i,
                speed: d.vy,
                side: 3,
                x: d.x,
                y: BOARD,
              });
            d.vy = -d.vy * REST_CUSHION;
          }
        }
      }
    }
    onIdx.push(i);
  }
  // 2) 圆-圆碰撞：只看至少有一个在动的对子；被撞醒的子在下一遍里继续传递
  for (let pass = 0; pass < 4; pass++) {
    actIdx.length = 0;
    for (let k = 0; k < onIdx.length; k++) {
      const d = ds[onIdx[k]!]!;
      if (d.vx !== 0 || d.vy !== 0) actIdx.push(d.id);
    }
    let any = false;
    for (let ai = 0; ai < actIdx.length; ai++) {
      const i = actIdx[ai]!;
      const a = ds[i]!;
      for (let k = 0; k < onIdx.length; k++) {
        const j = onIdx[k]!;
        if (j === i) continue;
        const c = ds[j]!;
        // 两个都在动的对子只处理一次
        if (j < i && (c.vx !== 0 || c.vy !== 0)) continue;
        const rr = (i === 0 || j === 0 ? STRIKER_R : COIN_R) + COIN_R;
        const dx = c.x - a.x;
        if (dx >= rr || dx <= -rr) continue;
        const dy = c.y - a.y;
        if (dy >= rr || dy <= -rr) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr) continue;
        const dist = Math.sqrt(d2);
        let nx = dist > 1e-9 ? dx / dist : 1;
        let ny = dist > 1e-9 ? dy / dist : 0;
        // 法线按“刚碰上的那一刻”算：沿相对速度往回退到两圆刚好相切的位置。
        // 不然子步里已经压进去几个单位，出射方向会偏（撞得越快偏得越多）
        const wx = c.vx - a.vx;
        const wy = c.vy - a.vy;
        const w2 = wx * wx + wy * wy;
        if (w2 > 1e-9) {
          const dw = dx * wx + dy * wy;
          const disc = dw * dw - w2 * (d2 - rr * rr);
          const tau = (dw + Math.sqrt(disc > 0 ? disc : 0)) / w2;
          if (tau > 0 && tau <= h * 1.5) {
            const cx0 = dx - wx * tau;
            const cy0 = dy - wy * tau;
            const l0 = Math.sqrt(cx0 * cx0 + cy0 * cy0);
            if (l0 > 1e-9) {
              nx = cx0 / l0;
              ny = cy0 / l0;
            }
          }
        }
        const ia = i === 0 ? 1 / STRIKER_MASS : 1 / COIN_MASS;
        const ic = j === 0 ? 1 / STRIKER_MASS : 1 / COIN_MASS;
        // 位置修正：按质量反比推开
        const push = (rr - dist) / (ia + ic);
        a.x -= nx * push * ia;
        a.y -= ny * push * ia;
        c.x += nx * push * ic;
        c.y += ny * push * ic;
        const vn = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
        if (vn < 0) {
          const jn = (-(1 + REST_DISC) * vn) / (ia + ic);
          a.vx -= jn * ia * nx;
          a.vy -= jn * ia * ny;
          c.vx += jn * ic * nx;
          c.vy += jn * ic * ny;
          any = true;
          if (full && out && -vn >= EVENT_MIN_SPEED) {
            const ra = i === 0 ? STRIKER_R : COIN_R;
            out.push({
              t: 'hit',
              step: b.step,
              a: i < j ? i : j,
              b: i < j ? j : i,
              speed: -vn,
              x: a.x + nx * ra,
              y: a.y + ny * ra,
            });
          }
        }
      }
    }
    if (!any) break;
  }
}

function stepCore(b: BoardState, out: PhysEvent[] | null, full: boolean): boolean {
  const ds = b.discs;
  let vmax2 = 0;
  for (let i = 0; i < ds.length; i++) {
    const d = ds[i]!;
    if (!d.on) continue;
    const v2 = d.vx * d.vx + d.vy * d.vy;
    if (v2 > vmax2) vmax2 = v2;
  }
  if (vmax2 === 0) {
    b.moving = false;
    return false;
  }
  const sub = clamp(Math.ceil((Math.sqrt(vmax2) * DT) / MAX_TRAVEL), 1, MAX_SUB);
  const h = DT / sub;
  for (let k = 0; k < sub; k++) substep(b, h, out, full);
  b.step++;
  let moving = false;
  if (b.step >= MAX_STEPS) {
    for (const d of ds) {
      d.vx = 0;
      d.vy = 0;
    }
  } else {
    for (let i = 0; i < ds.length; i++) {
      const d = ds[i]!;
      if (d.on && (d.vx !== 0 || d.vy !== 0)) {
        moving = true;
        break;
      }
    }
  }
  b.moving = moving;
  return moving;
}

/**
 * 推进一个 DT（1/120 秒）。事件追加到 out；返回是否还有圆盘在动。
 * 60fps 的渲染每帧调 2 次即可；想快进就多调几次。full=false 时只记进洞事件。
 */
export function step(b: BoardState, out?: PhysEvent[], full = true): boolean {
  return stepCore(b, out ?? null, full);
}

/** 跑到全部停稳。full=false 时只记进洞事件（AI 批量模拟用，省分配）。返回走了多少步。 */
export function runToRest(b: BoardState, out?: PhysEvent[], full = true): number {
  let n = 0;
  while (b.moving && n <= MAX_STEPS) {
    stepCore(b, out ?? null, full);
    n++;
  }
  return n;
}

export interface SimResult {
  /** 停稳后的盘面（入参不会被改）。 */
  board: BoardState;
  /** 按发生顺序；opts.pocketsOnly 时只有 pocket 事件。 */
  events: PhysEvent[];
  /** 进洞的圆盘 id，按顺序（含母子 0）。 */
  pocketed: number[];
  strikerPocketed: boolean;
  /** 母子第一个碰到的子，没碰到任何子为 -1（pocketsOnly 时恒为 -1）。 */
  firstHit: number;
  steps: number;
}

/** 整杆模拟到停稳，不改入参。shot 原样使用（要修正请先 legalShot）。 */
export function simulate(
  board: BoardState,
  player: number,
  shot: Shot,
  opts: { pocketsOnly?: boolean } = {},
): SimResult {
  const b = cloneBoard(board);
  const events: PhysEvent[] = [];
  launch(b, player, shot);
  const steps = runToRest(b, events, !opts.pocketsOnly);
  const pocketed: number[] = [];
  let firstHit = -1;
  for (const e of events) {
    if (e.t === 'pocket') pocketed.push(e.id);
    else if (e.t === 'hit' && firstHit < 0 && e.a === STRIKER_ID) firstHit = e.b;
  }
  return {
    board: b,
    events,
    pocketed,
    strikerPocketed: pocketed.includes(STRIKER_ID),
    firstHit,
    steps,
  };
}

// ---------- 瞄准线预览 ----------

export interface ShotPreview {
  /** 母子圆心走过的折线：起点、每个库边反弹点、终点。 */
  path: Pt[];
  /** 折线为什么结束：撞到子 / 掉洞 / 滑停 / 反弹次数用完。 */
  end: 'coin' | 'pocket' | 'stop' | 'bounces';
  /** 撞到的第一个子（end==='coin' 时）。 */
  hit: {
    id: number;
    kind: DiscKind;
    /** 被撞子的圆心。 */
    cx: number;
    cy: number;
    /** 被撞子的出射方向（单位向量）和初速。 */
    dirX: number;
    dirY: number;
    speed: number;
    /** 母子碰后的方向（单位向量；几乎停住时为 0,0）和速度。 */
    strikerDirX: number;
    strikerDirY: number;
    strikerSpeed: number;
  } | null;
}

// 射线 p + t·d（d 为单位向量）与圆 (c, r) 的第一个交点的 t；不相交或在身后返回 Infinity
function rayCircle(px: number, py: number, dx: number, dy: number, c: Pt, r: number): number {
  const ox = c.x - px;
  const oy = c.y - py;
  const along = ox * dx + oy * dy;
  if (along <= 0) return Infinity;
  const perp2 = ox * ox + oy * oy - along * along;
  if (perp2 >= r * r) return Infinity;
  const t = along - Math.sqrt(r * r - perp2);
  return t > 0 ? t : 0;
}

/**
 * 便宜的解析预览（不跑模拟）：母子从出手到第一次碰子为止的路径，最多经过 maxBounces 次库边，
 * 外加被撞子的出射方向。考虑了摩擦（力度不够会半路滑停）和库边的速度损失，
 * 和真实模拟只差离散步长级别的误差。免费瞄准线用 maxBounces=0（到第一个库边为止），
 * 付费的加长瞄准线用 1~3。
 */
export function previewShot(
  board: BoardState,
  player: number,
  shot: Shot,
  maxBounces = 0,
): ShotPreview {
  let px = clamp(shot.x, BASE_X_MIN, BASE_X_MAX);
  let py: number = BASE_Y[player as 0 | 1];
  const v0 = clamp(shot.power, 0, 1) * MAX_SPEED;
  let vx = Math.cos(shot.angle) * v0;
  let vy = Math.sin(shot.angle) * v0;
  const path: Pt[] = [{ x: px, y: py }];
  const lo = STRIKER_R;
  const hi = BOARD - STRIKER_R;
  let bounces = 0;
  for (;;) {
    const sp = Math.sqrt(vx * vx + vy * vy);
    if (sp < STOP_SPEED) return { path, end: 'stop', hit: null };
    const dx = vx / sp;
    const dy = vy / sp;
    const reach = (sp * sp) / (2 * FRICTION);
    // 库边
    let tw = Infinity;
    let wallX = false;
    if (dx > 1e-12) tw = (hi - px) / dx;
    else if (dx < -1e-12) tw = (lo - px) / dx;
    if (dx !== 0) wallX = true;
    let ty = Infinity;
    if (dy > 1e-12) ty = (hi - py) / dy;
    else if (dy < -1e-12) ty = (lo - py) / dy;
    if (ty < tw) {
      tw = ty;
      wallX = false;
    }
    // 子
    let tc = Infinity;
    let hitId = -1;
    for (let i = 1; i < board.discs.length; i++) {
      const d = board.discs[i]!;
      if (!d.on) continue;
      const t = rayCircle(px, py, dx, dy, d, STRIKER_R + COIN_R);
      if (t < tc) {
        tc = t;
        hitId = i;
      }
    }
    // 洞
    let tp = Infinity;
    for (const p of POCKETS) tp = Math.min(tp, rayCircle(px, py, dx, dy, p, POCKET_R));
    const t = Math.min(tw, tc, tp);
    if (reach <= t) {
      path.push({ x: px + dx * reach, y: py + dy * reach });
      return { path, end: 'stop', hit: null };
    }
    const spAt = Math.sqrt(Math.max(0, sp * sp - 2 * FRICTION * t));
    px += dx * t;
    py += dy * t;
    path.push({ x: px, y: py });
    if (tp <= t) return { path, end: 'pocket', hit: null };
    if (tc <= t) {
      const c = board.discs[hitId]!;
      const nx0 = c.x - px;
      const ny0 = c.y - py;
      const nl = Math.sqrt(nx0 * nx0 + ny0 * ny0) || 1;
      const nx = nx0 / nl;
      const ny = ny0 / nl;
      const vn = spAt * (dx * nx + dy * ny);
      const jn = ((1 + REST_DISC) * vn) / (1 / STRIKER_MASS + 1 / COIN_MASS);
      const sx = dx * spAt - (jn / STRIKER_MASS) * nx;
      const sy = dy * spAt - (jn / STRIKER_MASS) * ny;
      const ss = Math.sqrt(sx * sx + sy * sy);
      return {
        path,
        end: 'coin',
        hit: {
          id: hitId,
          kind: c.kind,
          cx: c.x,
          cy: c.y,
          dirX: nx,
          dirY: ny,
          speed: jn / COIN_MASS,
          strikerDirX: ss > 1e-6 ? sx / ss : 0,
          strikerDirY: ss > 1e-6 ? sy / ss : 0,
          strikerSpeed: ss,
        },
      };
    }
    // 撞库
    if (bounces >= maxBounces) return { path, end: 'bounces', hit: null };
    bounces++;
    vx = dx * spAt;
    vy = dy * spAt;
    if (wallX) vx = -vx * REST_CUSHION;
    else vy = -vy * REST_CUSHION;
  }
}

/** 台面上还剩几个某种子。 */
export function countOn(b: BoardState, kind: DiscKind): number {
  let n = 0;
  for (const d of b.discs) if (d.on && d.kind === kind) n++;
  return n;
}

/**
 * 把一个子摆回台面：优先正中，被占了就找离中心最近的空位（一圈圈往外找，顺序固定）。
 * 返回摆放的位置。母子不算占位（结算时它已经被拿走）。
 */
export function returnToCenter(b: BoardState, id: number): Pt {
  const d = b.discs[id]!;
  const gap = 2 * COIN_R + 1;
  const free = (x: number, y: number) => {
    if (x < COIN_R || x > BOARD - COIN_R || y < COIN_R || y > BOARD - COIN_R) return false;
    for (let i = 1; i < b.discs.length; i++) {
      const o = b.discs[i]!;
      if (!o.on || i === id) continue;
      const dx = o.x - x;
      const dy = o.y - y;
      if (dx * dx + dy * dy < gap * gap) return false;
    }
    return true;
  };
  let x = CENTER;
  let y = CENTER;
  search: if (!free(x, y)) {
    for (let ring = 1; ring <= 40; ring++) {
      const r = ring * 14;
      const n = ring * 8;
      for (let k = 0; k < n; k++) {
        // 整数网格化的角度表，避免依赖 sin/cos 的末位
        const a = (k / n) * Math.PI * 2 - Math.PI / 2;
        const cx = Math.round(CENTER + Math.cos(a) * r);
        const cy = Math.round(CENTER + Math.sin(a) * r);
        if (free(cx, cy)) {
          x = cx;
          y = cy;
          break search;
        }
      }
    }
  }
  d.x = x;
  d.y = y;
  d.vx = 0;
  d.vy = 0;
  d.on = true;
  return { x, y };
}
