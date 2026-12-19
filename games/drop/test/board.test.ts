import { describe, expect, it } from 'vitest';
import { ROWS, ballPoints, multText, pegsOf, slotX, type Board } from '../src/board';

const B: Board = { cx: 360, top: 200, dx: 56, dy: 52 };

describe('钉板几何', () => {
  it('球每一排都正好落在一颗钉子上方，最后落进路径对应的桶', () => {
    for (let n = 0; n < 200; n++) {
      const path: number[] = Array.from({ length: ROWS }, () => (Math.random() < 0.5 ? 0 : 1));
      const pts = ballPoints(B, path);
      expect(pts).toHaveLength(ROWS + 1);
      for (let k = 0; k < ROWS; k++) {
        const hit = pegsOf(B, k).some((p) => Math.abs(p.x - pts[k]!.x) < 1e-6);
        expect(hit).toBe(true);
        expect(Math.abs(pts[k + 1]!.x - pts[k]!.x)).toBeCloseTo(B.dx / 2, 6);
      }
      const slot = path.reduce((a, v) => a + v, 0);
      expect(pts[ROWS]!.x).toBeCloseTo(slotX(B, slot), 6);
    }
  });
  it('倍数文字', () => {
    expect(multText(27)).toBe('×0.27');
    expect(multText(2236)).toBe('×22.4');
    expect(multText(82680)).toBe('×827');
  });
});
