import { describe, expect, it } from 'vitest';
import { isKnownHighEnd, isSevere, type DeviceInfo } from '../src/hdrules';

const android = (gpu: string, memory?: number): DeviceInfo => ({
  ua: 'Mozilla/5.0 (Linux; Android 14; K) Chrome/140 Mobile',
  gpu,
  memory,
  touchPoints: 5,
  screenW: 393,
  screenH: 873,
});
const iphone = (screenW: number, screenH: number): DeviceInfo => ({
  ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile Safari',
  gpu: 'Apple GPU',
  touchPoints: 5,
  screenW,
  screenH,
});
const desktop = (gpu: string, touchPoints = 0): DeviceInfo => ({
  ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/140',
  gpu,
  touchPoints,
  screenW: 1512,
  screenH: 982,
});

describe('isKnownHighEnd', () => {
  it('旗舰安卓准许', () => {
    for (const g of [
      'Adreno (TM) 750',
      'ANGLE (Qualcomm, Adreno (TM) 830, OpenGL ES 3.2)',
      'Immortalis-G720',
      'Mali-G715',
      'Xclipse 940',
    ])
      expect(isKnownHighEnd(android(g, 8)), g).toBe(true);
  });
  it('中低端安卓、内存不足、认不出的都不准', () => {
    for (const g of [
      'Adreno (TM) 610',
      'Adreno (TM) 619',
      'Adreno (TM) 710',
      'Adreno (TM) 720',
      'Mali-G57 MC2',
      'Mali-G610',
      'Mali-G615',
      'PowerVR Rogue GE8320',
      'Xclipse 540',
      '',
    ])
      expect(isKnownHighEnd(android(g, 8)), g).toBe(false);
    expect(isKnownHighEnd(android('Adreno (TM) 750', 4))).toBe(false);
    expect(isKnownHighEnd(android('Adreno (TM) 750'))).toBe(false);
  });
  it('iPhone 只认 14 Pro 以后才有的屏幕尺寸，横着拿也一样', () => {
    expect(isKnownHighEnd(iphone(393, 852))).toBe(true);
    expect(isKnownHighEnd(iphone(932, 430))).toBe(true);
    expect(isKnownHighEnd(iphone(390, 844))).toBe(false);
    expect(isKnownHighEnd(iphone(375, 812))).toBe(false);
  });
  it('电脑只认独显和 M 系芯片，iPad 不算', () => {
    expect(isKnownHighEnd(desktop('ANGLE (Apple, ANGLE Metal Renderer: Apple M2)'))).toBe(true);
    expect(isKnownHighEnd(desktop('ANGLE (Intel, Intel(R) UHD Graphics 620)'))).toBe(false);
    expect(isKnownHighEnd(desktop('Google SwiftShader'))).toBe(false);
    expect(isKnownHighEnd(desktop('Apple M2', 5))).toBe(false);
  });
});

describe('isSevere', () => {
  it('持续很卡才算，偶尔一帧很长不算', () => {
    expect(isSevere(Array(12).fill(90))).toBe(true);
    expect(isSevere([600, 600, 600])).toBe(true);
    expect(isSevere([16, 5000])).toBe(false);
    expect(isSevere(Array(60).fill(17))).toBe(false);
    expect(isSevere(Array(40).fill(30))).toBe(false);
  });
});
