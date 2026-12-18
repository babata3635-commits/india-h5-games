import { describe, expect, it } from 'vitest';
import patternsFile from '../levels/patterns.json';
import stagesFile from '../levels/stages.json';
import {
  Course,
  deliveryBonus,
  jumpParams,
  makeRng,
  stageAt,
  totalScore,
  type PatternsFile,
  type StagesFile,
} from '../src/logic/course';

const STAGES = stagesFile as unknown as StagesFile;
const PATTERNS = (patternsFile as unknown as PatternsFile).patterns;

describe('stageAt', () => {
  it('picks the stage by distance', () => {
    expect(stageAt(STAGES.stages, 0).speed).toBe(7);
    expect(stageAt(STAGES.stages, 399).speed).toBe(8);
    expect(stageAt(STAGES.stages, 99999).speed).toBe(12.5);
  });
});

describe('Course', () => {
  it('is deterministic for a seed', () => {
    const a = new Course(STAGES.stages, PATTERNS, makeRng(7));
    const b = new Course(STAGES.stages, PATTERNS, makeRng(7));
    for (let i = 0; i < 50; i++) expect(a.next()).toEqual(b.next());
  });

  it('always moves forward, only uses allowed tiers, and respects maxPerRun', () => {
    const c = new Course(STAGES.stages, PATTERNS, makeRng(123));
    const used: Record<string, number> = {};
    let last = '';
    let prevCursor = c.cursorM;
    while (c.cursorM < 6000) {
      const startM = c.cursorM;
      const stage = stageAt(STAGES.stages, startM);
      const spawns = c.next();
      const name = spawns[0]!.pattern;
      const p = PATTERNS[name]!;
      expect(c.cursorM).toBeGreaterThanOrEqual(prevCursor + p.len + stage.gapM[0]);
      expect(name).not.toBe(last);
      if (p.maxPerRun === undefined) expect(Object.keys(stage.tiers)).toContain(String(p.tier));
      for (const s of spawns) expect(s.atM).toBeGreaterThanOrEqual(startM);
      used[name] = (used[name] ?? 0) + 1;
      last = name;
      prevCursor = c.cursorM;
    }
    for (const [name, n] of Object.entries(used)) {
      const max = PATTERNS[name]!.maxPerRun;
      if (max !== undefined) expect(n).toBeLessThanOrEqual(max);
    }
  });

  it('skipTo pushes the next pattern past the safe zone', () => {
    const c = new Course(STAGES.stages, PATTERNS, makeRng(1));
    c.skipTo(500);
    for (const s of c.next()) expect(s.atM).toBeGreaterThanOrEqual(500);
  });
});

describe('physics and scoring', () => {
  it('jump reaches the configured apex and lands on time', () => {
    const { v0, g } = jumpParams(3.6, 0.62);
    const tApex = v0 / g;
    expect(v0 * tApex - 0.5 * g * tApex * tApex).toBeCloseTo(3.6, 5);
    expect(2 * tApex).toBeCloseTo(0.62, 5);
  });
  it('scores distance, coins and bonus', () => {
    expect(totalScore({ meters: 120.9, coins: 7, bonus: 525 })).toBe(120 + 70 + 525);
  });
  it('delivery bonus grows then caps', () => {
    expect(deliveryBonus(1)).toBe(100);
    expect(deliveryBonus(30)).toBe(1000);
  });
});
