import { describe, expect, it } from 'vitest';
import { stretchedWidth } from '../src/fill';

describe('stretchedWidth', () => {
  it('fills a small side gap, caps the stretch, and leaves full-width screens alone', () => {
    // iPhone 11 浏览器全屏 414×719：等比缩放宽 404，缺 10，铺满
    expect(stretchedWidth(404.4, 414)).toBe(414);
    // 很矮的屏幕：只拉到上限
    expect(stretchedWidth(300, 414)).toBeCloseTo(318);
    expect(stretchedWidth(414, 414)).toBe(414);
  });
});
