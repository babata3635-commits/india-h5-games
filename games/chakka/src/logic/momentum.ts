/**
 * 气势条 / Hot hand：连续打好球把气势条攒满 → 进入 hot streak（接下来 N 球：时机窗口更大、力量更大、
 * 渲染层放慢动作）。出局清零；打空/被骗会掉。
 */
import type { Contact, Judgement } from './batting';
import { clamp } from './rng';

export const HOT_BALLS = 6;

export interface Momentum {
  /** 0..100 */
  meter: number;
  /** 剩余的 hot streak 球数（>0 = 正在 hot） */
  hotBalls: number;
}

export const newMomentum = (): Momentum => ({ meter: 0, hotBalls: 0 });
export const isHot = (m: Momentum) => m.hotBalls > 0;

export interface MomentumEvent {
  judgement: Judgement;
  contact: Contact;
  runs: number;
  out: boolean;
}

/** 这一球给气势条带来的变化量（不在 hot 状态时） */
export function momentumGain(e: MomentumEvent): number {
  if (e.out) return -100;
  let g = 0;
  if (e.contact === 'middle') {
    if (e.judgement === 'perfect') g = 22;
    else if (e.judgement === 'good') g = 12;
    else g = -6;
  } else if (e.contact === 'edge') g = -8;
  else if (e.judgement !== 'leave') g = -12;
  if (e.runs >= 6) g += 14;
  else if (e.runs >= 4) g += 9;
  return g;
}

/** 返回新的状态 + 这一球是否刚点燃 hot streak。 */
export function updateMomentum(m: Momentum, e: MomentumEvent): { m: Momentum; ignited: boolean } {
  if (e.out) return { m: { meter: 0, hotBalls: 0 }, ignited: false };
  if (m.hotBalls > 0) {
    const hotBalls = m.hotBalls - 1;
    return { m: { meter: Math.round((hotBalls / HOT_BALLS) * 100), hotBalls }, ignited: false };
  }
  const meter = clamp(m.meter + momentumGain(e), 0, 100);
  if (meter >= 100) return { m: { meter: 100, hotBalls: HOT_BALLS }, ignited: true };
  return { m: { meter, hotBalls: 0 }, ignited: false };
}
