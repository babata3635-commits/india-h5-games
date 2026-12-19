import { describe, expect, it } from 'vitest';
import { COLS, cellXY, multText, sweetOf } from '../src/box';

describe('Mithai Box 布局', () => {
  it('25 格在画面里居中、不重叠', () => {
    const seen = new Set<string>();
    for (let i = 0; i < COLS * COLS; i++) {
      const { x, y } = cellXY(i, 720, 250, 124);
      expect(x).toBeGreaterThan(62);
      expect(x).toBeLessThan(720 - 62);
      seen.add(`${x},${y}`);
    }
    expect(seen.size).toBe(25);
    expect(cellXY(12, 720, 250, 124).x).toBe(360);
  });
  it('点心花色稳定且在 0–3', () => {
    for (let i = 0; i < 25; i++) {
      const s = sweetOf(i, 'g_abc');
      expect(s).toBe(sweetOf(i, 'g_abc'));
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThan(4);
    }
    expect(multText(108)).toBe('×1.08');
  });
});
