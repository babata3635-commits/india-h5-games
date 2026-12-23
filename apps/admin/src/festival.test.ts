import { describe, expect, it } from 'vitest';
import { avgSun, fromIst, pctTotal, toIst } from './pages/Festival';

describe('节日活动页的小工具', () => {
  it('时间按印度时间填，和电脑时区无关', () => {
    // 2027-01-14 00:00 印度时间 = 2027-01-13 18:30 UTC
    const ms = Date.UTC(2027, 0, 13, 18, 30);
    expect(fromIst('2027-01-14T00:00')).toBe(ms);
    expect(toIst(ms)).toBe('2027-01-14T00:00');
    expect(toIst(0)).toBe('');
    expect(fromIst('')).toBe(0);
  });
  it('概率合计不受小数误差影响', () => {
    expect(pctTotal([{ pct: 99.93 }, { pct: 0.07 }])).toBe(100);
    expect(pctTotal([{ pct: 33.33 }, { pct: 33.33 }, { pct: 33.33 }])).toBe(99.99);
  });
  it('平均每次发多少', () => {
    expect(
      avgSun([
        { pct: 50, amount: 5000 },
        { pct: 50, amount: 15000 },
      ]),
    ).toBe(10000);
  });
});
