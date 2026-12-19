/**
 * Goti Raja 棋盘几何（纯数据，无 Phaser）。
 * 15×15 十字棋盘，坐标单位 = 格，返回的都是格中心（0.5..14.5），y 向下。
 * 颜色顺时针：0 红(左下) 1 绿(左上) 2 黄(右上) 3 蓝(右下)。
 * 主环 52 格，绝对下标 0 = 红方起点，color*13 = 各色起点，顺时针递增。
 * progress：-1 营地，0..50 主环(相对自己起点)，51..55 回家直道，56 到家。
 */
export interface Pt {
  x: number;
  y: number;
}

export const TRACK_LEN = 52;
export const YARD = -1;
export const LAST_TRACK = 50; // 主环上最后一格的 progress
export const HOME = 56;
export const COLORS = 4;

// 绕中心顺时针转 90°（屏幕坐标），连续坐标版
const rot = (p: Pt): Pt => ({ x: 15 - p.y, y: p.x });
function rotN(p: Pt, n: number): Pt {
  let q = p;
  for (let i = 0; i < n; i++) q = rot(q);
  return q;
}
const c = (x: number, y: number): Pt => ({ x: x + 0.5, y: y + 0.5 });

// 红方的四分之一圈（13 格），其余旋转得到
const QUARTER: Pt[] = [
  c(6, 13),
  c(6, 12),
  c(6, 11),
  c(6, 10),
  c(6, 9),
  c(5, 8),
  c(4, 8),
  c(3, 8),
  c(2, 8),
  c(1, 8),
  c(0, 8),
  c(0, 7),
  c(0, 6),
];

/** 主环 52 格的格中心坐标，下标 = 绝对格号。 */
export const TRACK: readonly Pt[] = Array.from({ length: TRACK_LEN }, (_, i) =>
  rotN(QUARTER[i % 13]!, Math.floor(i / 13)),
);

/** 各色起点的绝对格号。 */
export const START_CELLS: readonly number[] = [0, 13, 26, 39];
/** 星格（起点 +8）。 */
export const STAR_CELLS: readonly number[] = [8, 21, 34, 47];
/** 安全格：4 个起点 + 4 个星格，不同颜色可共存、不吃子。 */
export const SAFE: ReadonlySet<number> = new Set([...START_CELLS, ...STAR_CELLS]);

/** 回家直道：HOME_COLS[color][0..4] 对应 progress 51..55。 */
export const HOME_COLS: readonly (readonly Pt[])[] = Array.from({ length: COLORS }, (_, col) =>
  [13, 12, 11, 10, 9].map((y) => rotN(c(7, y), col)),
);

/** 中心点。 */
export const CENTER: Pt = { x: 7.5, y: 7.5 };

const YARD_RED: Pt[] = [
  { x: 2, y: 11 },
  { x: 4, y: 11 },
  { x: 2, y: 13 },
  { x: 4, y: 13 },
];
/** 营地 4 个停靠点：YARD_SPOTS[color][token]。 */
export const YARD_SPOTS: readonly (readonly Pt[])[] = Array.from({ length: COLORS }, (_, col) =>
  YARD_RED.map((p) => rotN(p, col)),
);
/** 营地 6×6 区域左上角（格单位）。 */
export const YARD_RECTS: readonly Pt[] = [
  { x: 0, y: 9 },
  { x: 0, y: 0 },
  { x: 9, y: 0 },
  { x: 9, y: 9 },
];

/** 到家后停在中心各色三角里，按 token 稍微错开。 */
export const HOME_SPOTS: readonly (readonly Pt[])[] = Array.from({ length: COLORS }, (_, col) =>
  [0, 1, 2, 3].map((t) =>
    rotN({ x: 7.5 + (t - 1.5) * 0.3, y: 8.45 - Math.abs(t - 1.5) * 0.18 }, col),
  ),
);

/** progress → 主环绝对格号；不在主环上（营地/直道/到家）返回 null。 */
export function absCell(color: number, progress: number): number | null {
  if (progress < 0 || progress > LAST_TRACK) return null;
  return (color * 13 + progress) % TRACK_LEN;
}

/** 该 progress 是否安全格（直道和家也算安全）。 */
export function isSafe(color: number, progress: number): boolean {
  if (progress > LAST_TRACK) return true;
  const a = absCell(color, progress);
  return a !== null && SAFE.has(a);
}

/** 棋子的渲染位置（格中心）。 */
export function cellOf(color: number, progress: number, tokenIdx = 0): Pt {
  const t = ((tokenIdx % 4) + 4) % 4;
  let p: Pt;
  if (progress < 0) p = YARD_SPOTS[color]![t]!;
  else if (progress <= LAST_TRACK) p = TRACK[(color * 13 + progress) % TRACK_LEN]!;
  else if (progress < HOME) p = HOME_COLS[color]![progress - 51]!;
  else p = HOME_SPOTS[color]![t]!;
  return { x: p.x, y: p.y };
}

/** 同格 n 个棋子的扇开偏移（格单位），UI 可再配合缩小棋子。 */
export function stackOffsets(n: number): Pt[] {
  if (n <= 1) return [{ x: 0, y: 0 }];
  if (n === 2)
    return [
      { x: -0.17, y: 0 },
      { x: 0.17, y: 0 },
    ];
  if (n === 3)
    return [
      { x: -0.18, y: 0.12 },
      { x: 0.18, y: 0.12 },
      { x: 0, y: -0.18 },
    ];
  if (n === 4)
    return [
      { x: -0.18, y: -0.18 },
      { x: 0.18, y: -0.18 },
      { x: -0.18, y: 0.18 },
      { x: 0.18, y: 0.18 },
    ];
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    return { x: Math.cos(a) * 0.24, y: Math.sin(a) * 0.24 };
  });
}
