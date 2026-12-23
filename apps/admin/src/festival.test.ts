import { describe, expect, it } from 'vitest';
import { addressLine, avgSun, fromIst, pctTotal, toIst } from './pages/Festival';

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
  it('实物不算进平均发放；地址拼成一行，空的跳过', () => {
    expect(
      avgSun([
        { pct: 99, amount: 10000 },
        { pct: 1, amount: 0 },
      ]),
    ).toBe(9900);
    expect(
      addressLine({ line1: '12 MG Road', line2: '', city: 'Pune', state: 'MH', pin: '411001' }),
    ).toBe('12 MG Road, Pune, MH, 411001');
  });
});
