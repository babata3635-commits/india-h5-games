import { describe, expect, it } from 'vitest';
import {
  VIP_TIERS,
  spentFromTotals,
  vipLevelFor,
  vipPlayAmount,
  vipRedeemBonus,
  vipStatus,
} from '../src';

describe('vip', () => {
  it('has 10 increasing tiers ending at 100M', () => {
    expect(VIP_TIERS).toHaveLength(10);
    for (let i = 1; i < VIP_TIERS.length; i++) {
      expect(VIP_TIERS[i]!.minSpent).toBeGreaterThan(VIP_TIERS[i - 1]!.minSpent);
      expect(VIP_TIERS[i]!.redeemBonusPct).toBeGreaterThan(VIP_TIERS[i - 1]!.redeemBonusPct);
    }
    expect(VIP_TIERS[9]!.minSpent).toBe(100_000_000);
  });
  it('maps spend to level', () => {
    expect(vipLevelFor(0)).toBe(1);
    expect(vipLevelFor(29_999)).toBe(1);
    expect(vipLevelFor(30_000)).toBe(2);
    expect(vipLevelFor(100_000)).toBe(3);
    expect(vipLevelFor(500_000)).toBe(4);
    expect(vipLevelFor(99_999_999)).toBe(9);
    expect(vipLevelFor(100_000_000)).toBe(10);
    expect(vipLevelFor(5e9)).toBe(10);
    expect(vipLevelFor(-5)).toBe(1);
  });
  it('reports progress', () => {
    const s = vipStatus(65_000);
    expect(s).toMatchObject({ level: 2, nextAt: 100_000, redeemBonusPct: 2 });
    expect(s.progress).toBeCloseTo(0.5);
    expect(vipStatus(2e8)).toMatchObject({ level: 10, nextAt: null, progress: 1 });
  });
  it('computes redeem bonus', () => {
    expect(vipRedeemBonus(1, 100_000)).toBe(0);
    expect(vipRedeemBonus(5, 50_000)).toBe(4_000);
    expect(vipRedeemBonus(10, 100_000)).toBe(25_000);
  });
  it('multiplies online play rewards', () => {
    expect(VIP_TIERS.map((t) => t.playBonusPct)).toEqual([
      0, 5, 10, 20, 30, 50, 100, 200, 300, 500,
    ]);
    expect(vipPlayAmount(null, 200)).toBe(200);
    expect(vipPlayAmount(1, 200)).toBe(200);
    expect(vipPlayAmount(4, 200)).toBe(240);
    expect(vipPlayAmount(7, 200)).toBe(400);
    expect(vipPlayAmount(10, 200)).toBe(1200);
  });
  it('counts only net wager loss', () => {
    // 竞猜赢回的 Sun 不抵扣消耗：下注多少就算多少
    expect(spentFromTotals({ spend: -5000, bet: -1000, win: 1500 })).toBe(6000);
    expect(spentFromTotals({ spend: -5000, bet: -1000, win: 400 })).toBe(6000);
  });
});
