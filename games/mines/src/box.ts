/** Mithai Box 的纯函数：格子坐标、点心花色、倍数文字。 */
export const COLS = 5;
export const CHOICES = [3, 5, 8, 12];

export function cellXY(i: number, W: number, gridY: number, cell: number) {
  const col = i % COLS;
  const row = Math.floor(i / COLS);
  return {
    x: W / 2 + (col - (COLS - 1) / 2) * cell,
    y: gridY + cell / 2 + row * cell,
  };
}

/** 每格显示哪种点心（纯装饰）：同一局里固定，换一局会变。 */
export function sweetOf(cell: number, roundId: string) {
  let h = cell * 31 + 7;
  for (let k = 0; k < roundId.length; k++) h = (h * 33 + roundId.charCodeAt(k)) >>> 0;
  return h % 4;
}

export const multText = (x100: number) => `×${(x100 / 100).toFixed(2)}`;
