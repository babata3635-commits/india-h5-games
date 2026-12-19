import { describe, expect, it } from 'vitest';
import { hiloOdds } from '@khelo/sun-rounds';
import { multText, pctText, schemeOf } from '../src/kites';

describe('hilo 显示', () => {
  it('倍数和概率的文字', () => {
    expect(multText(145)).toBe('×1.45');
    expect(multText(1152)).toBe('×11.5');
    expect(pctText(0.5833)).toBe('58');
  });
  it('每个数字都有配色', () => {
    for (let n = 1; n <= 13; n++) expect(schemeOf(n)).toMatch(/^kite_/);
  });
  it('7 的两边倍数一样', () => {
    expect(hiloOdds(7, 'hi', 9600)!.x100).toBe(hiloOdds(7, 'lo', 9600)!.x100);
  });
});
