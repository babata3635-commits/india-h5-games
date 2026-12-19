/** Gulal Drop 的纯函数：钉板几何、球的路径坐标、桶的颜色。 */
export const ROWS = 10;
export const SLOTS = ROWS + 1;

export interface Board {
  cx: number;
  top: number;
  dx: number;
  dy: number;
}

/** 第 row 排（0..ROWS-1）的所有钉子坐标。第 row 排有 row + 3 颗钉子。 */
export function pegsOf(b: Board, row: number) {
  const n = row + 3;
  return Array.from({ length: n }, (_, j) => ({
    x: b.cx + (j - (n - 1) / 2) * b.dx,
    y: b.top + row * b.dy,
  }));
}

/**
 * 球经过的点：第 k 个点是它碰到第 k 排钉子时的位置（k = 0..ROWS-1），最后一个点是落进的桶。
 * path[k] = 1 表示在第 k 排往右。球在第 k 排时已经往右走了 s 次，正好落在钉子 j = s + 1 的正上方。
 */
export function ballPoints(b: Board, path: number[]) {
  const pts: Array<{ x: number; y: number }> = [];
  let s = 0;
  for (let k = 0; k <= path.length; k++) {
    pts.push({ x: b.cx + (s - k / 2) * b.dx, y: b.top + k * b.dy });
    if (k < path.length) s += path[k]!;
  }
  return pts;
}

/** 桶的中心 x。 */
export const slotX = (b: Board, slot: number) => b.cx + (slot - ROWS / 2) * b.dx;

/** 桶的颜色：中间冷、两边热。 */
export function slotColor(slot: number) {
  const d = Math.abs(slot - ROWS / 2);
  return [0x6fe0d2, 0x8be06f, 0xffe27a, 0xffb347, 0xff7e5f, 0xf2542d][d]!;
}

export const multText = (x100: number) =>
  x100 >= 10000 ? `×${Math.round(x100 / 100)}` : `×${(x100 / 100).toFixed(x100 >= 1000 ? 1 : 2)}`;
