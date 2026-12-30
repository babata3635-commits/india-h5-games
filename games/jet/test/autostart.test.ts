import { describe, expect, it } from 'vitest';
import { REAL_PLAY_SECS, REAL_STAY_SECS, RealPlay } from '../src/autostart';
import { autoStart } from '../../_kit/src/autorule';

describe('广告新玩家直接开打', () => {
  it('只对带 auto=1、没过第 1 关、不是进好友房间的玩家', () => {
    expect(autoStart('?lang=hi&auto=1', 0, null)).toBe(true);
    expect(autoStart('?lang=hi', 0, null)).toBe(false);
    expect(autoStart('?auto=1', 1, null)).toBe(false);
    expect(autoStart('?auto=1', 0, 'ABCDEF')).toBe(false);
  });

  it('累计操控够久才算真的在玩，只报一次', () => {
    const r = new RealPlay();
    let hits = 0;
    for (let t = 0; t < REAL_PLAY_SECS - 0.5; t += 0.1) if (r.add(0.1)) hits++;
    expect(hits).toBe(0);
    for (let t = 0; t < 20; t += 0.1) if (r.add(0.1)) hits++;
    expect(hits).toBe(1);
  });

  it('掉帧时按真实时间算；切后台回来的那一帧不算满', () => {
    const slow = new RealPlay();
    let frames = 0;
    while (!slow.add(1 / 12)) frames++;
    expect((frames + 1) / 12).toBeCloseTo(REAL_PLAY_SECS, 0);
    expect(new RealPlay().add(60)).toBe(false);
  });

  it('动手后又待够久也算；没动手只待着不算；两条只报一次', () => {
    const r = new RealPlay();
    let hits = 0;
    const wait = (secs: number) => {
      for (let t = 0; t < secs; t += 0.1) if (r.tick(0.1)) hits++;
    };
    wait(60);
    expect(hits).toBe(0);
    expect(r.act()).toBe(true);
    expect(r.act()).toBe(false);
    wait(REAL_STAY_SECS - 1);
    expect(hits).toBe(0);
    wait(5);
    expect(hits).toBe(1);
    for (let t = 0; t < 10; t += 0.1) if (r.add(0.1)) hits++;
    expect(hits).toBe(1);
  });
});
