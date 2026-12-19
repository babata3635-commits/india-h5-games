import { describe, expect, it } from 'vitest';
import {
  BATTERS,
  BOTS,
  FIELD_PRESETS,
  HOT_BALLS,
  LEVEL_COUNT,
  MAX_REVIVES,
  MAX_UPGRADE,
  Match,
  PITCH,
  REPERTOIRE,
  SHOT_KINDS,
  VENUES,
  VENUE_ORDER,
  angleOf,
  ballAt,
  batterStats,
  bestShots,
  botShot,
  boundaryDist,
  buildField,
  buildLevel,
  carryDistance,
  chooseField,
  coinsFor,
  createDelivery,
  dangerTo,
  dirVec,
  fieldSkill,
  isBeyondBoundary,
  makeRng,
  maxExitSpeed,
  newMomentum,
  normDeg,
  planWeights,
  recommendShot,
  regionOf,
  resolveContact,
  resolveFlight,
  runOutRisk,
  runTime,
  runnerSpeed,
  shotFromAim,
  simulateInnings,
  suitability,
  summarize,
  superOverLevel,
  timingWindows,
  updateMomentum,
  upgradeCost,
  type BowlerSpec,
  type Delivery,
  type DeliveryKind,
  type Line,
  type ShotRecord,
} from '../src/logic';

const pace: BowlerSpec = {
  id: 'toofan',
  type: 'pace',
  speedKmh: [130, 145],
  accuracy: 1,
  variety: 0.5,
};
const spinner: BowlerSpec = {
  id: 'firki',
  type: 'legspin',
  speedKmh: [80, 90],
  accuracy: 1,
  variety: 0.5,
};
const OPTS = { timeScale: 1.5, speedFactor: 1 };
const mk = (
  kind: DeliveryKind,
  line: Line,
  seed = 1,
  bowler = pace,
  venue = VENUES.maidan,
): Delivery => createDelivery({ kind, line }, bowler, venue, OPTS, makeRng(seed));
const CTX = { windows: { perfectMs: 40, goodMs: 100 }, maxExit: 34, revealed: false };

describe('field geometry', () => {
  it('angles: 0 = straight, +90 = off side, -90 = leg side', () => {
    expect(dirVec(0)).toMatchObject({ x: 0, y: 1 });
    expect(dirVec(90).x).toBeCloseTo(1);
    expect(dirVec(-90).x).toBeCloseTo(-1);
    expect(angleOf({ x: 1, y: 1 })).toBeCloseTo(45);
    expect(normDeg(270)).toBe(-90);
    expect(normDeg(-190)).toBe(170);
  });

  it('names the regions', () => {
    expect(regionOf(0)).toBe('straight');
    expect(regionOf(20)).toBe('long_off');
    expect(regionOf(40)).toBe('extra_cover');
    expect(regionOf(60)).toBe('cover');
    expect(regionOf(90)).toBe('point');
    expect(regionOf(150)).toBe('third_man');
    expect(regionOf(-20)).toBe('long_on');
    expect(regionOf(-45)).toBe('mid_wicket');
    expect(regionOf(-90)).toBe('square_leg');
    expect(regionOf(-150)).toBe('fine_leg');
    expect(regionOf(180)).toBe('third_man');
  });

  it('boundary distance lands exactly on the rope, 35–70 m from the batter', () => {
    for (const id of VENUE_ORDER) {
      const v = VENUES[id];
      for (let deg = -180; deg < 180; deg += 15) {
        const r = boundaryDist(v, deg);
        const d = dirVec(deg);
        expect(r).toBeGreaterThan(25);
        expect(r).toBeLessThan(72);
        expect(isBeyondBoundary(v, { x: d.x * (r - 0.1), y: d.y * (r - 0.1) })).toBe(false);
        expect(isBeyondBoundary(v, { x: d.x * (r + 0.1), y: d.y * (r + 0.1) })).toBe(true);
      }
      // 直线方向 = 半轴 + 球道中点偏移
      expect(boundaryDist(v, 0)).toBeCloseTo(v.straight + PITCH.centerY, 5);
    }
  });

  it('every preset has 9 fielders + keeper + bowler, inside the rope, respecting maxDeep', () => {
    for (const id of VENUE_ORDER) {
      for (const preset of Object.keys(FIELD_PRESETS) as Array<keyof typeof FIELD_PRESETS>) {
        for (const maxDeep of [0, 1, 3, 5]) {
          const f = buildField(preset, VENUES[id], maxDeep, true);
          expect(f).toHaveLength(11);
          expect(f.filter((x) => x.role === 'field')).toHaveLength(9);
          expect(f.filter((x) => x.deep).length).toBeLessThanOrEqual(maxDeep);
          for (const x of f) expect(isBeyondBoundary(VENUES[id], x)).toBe(false);
          // 没有两个人站在同一个点
          const keys = new Set(f.map((x) => `${x.x.toFixed(1)},${x.y.toFixed(1)}`));
          expect(keys.size).toBe(11);
        }
      }
    }
  });
});

describe('deliveries', () => {
  it('trajectory starts at release, bounces on the pitch spot, reaches y=0 at tHit', () => {
    for (let seed = 1; seed <= 40; seed++) {
      for (const bowler of [pace, spinner]) {
        for (const [kind] of REPERTOIRE[bowler.type]) {
          const d = mk(kind, 'off', seed, bowler);
          const a = ballAt(d, 0);
          expect(a.x).toBeCloseTo(d.release.x);
          expect(a.y).toBeCloseTo(PITCH.releaseY);
          expect(a.z).toBeCloseTo(d.release.z);
          const b = ballAt(d, d.tBounce);
          expect(b.x).toBeCloseTo(d.pitch.x, 4);
          expect(b.y).toBeCloseTo(d.pitch.y, 4);
          expect(b.z).toBeLessThan(0.02);
          const h = ballAt(d, d.tHit);
          expect(h.y).toBeCloseTo(0, 4);
          expect(h.x).toBeCloseTo(d.atBatter.x, 4);
          expect(h.z).toBeCloseTo(d.atBatter.z, 4);
          expect(d.tHit).toBeGreaterThan(d.tBounce);
          // 高度永不为负，球一直向击球手飞
          let lastY = Infinity;
          for (let t = 0; t <= d.tHit + 0.3; t += 0.02) {
            const p = ballAt(d, t);
            expect(p.z).toBeGreaterThanOrEqual(0);
            expect(p.y).toBeLessThan(lastY);
            lastY = p.y;
          }
        }
      }
    }
  });

  it('lengths behave: yorker at the toes, bouncer above the stumps, faster ball arrives sooner', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const y = mk('yorker', 'middle', seed);
      const b = mk('bouncer', 'middle', seed);
      const g = mk('good_length', 'middle', seed);
      expect(y.length).toBe('yorker');
      expect(y.atBatter.z).toBeLessThan(0.35);
      expect(b.length).toBe('bouncer');
      expect(b.atBatter.z).toBeGreaterThan(1.2);
      expect(b.hitsStumps).toBe(false);
      expect(g.length).toBe('good');
      expect(g.atBatter.z).toBeGreaterThan(0.25);
      expect(g.atBatter.z).toBeLessThan(1.3);
      const slow = mk('slower', 'middle', seed);
      expect(slow.speedKmh).toBeLessThan(g.speedKmh * 0.9);
      expect(slow.tHit).toBeGreaterThan(g.tHit);
      expect(slow.looksLike).toBe('good_length');
    }
  });

  it('line: accurate bowler hits the asked line; straight full balls hit the stumps, wide ones miss', () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (const line of ['wide_off', 'off', 'middle', 'leg'] as Line[]) {
        expect(mk('full', line, seed).line).toBe(line);
      }
      expect(mk('full', 'middle', seed).hitsStumps).toBe(true);
      expect(mk('full', 'wide_off', seed).hitsStumps).toBe(false);
    }
  });

  it('swing and spin move the right way; venue conditions scale them', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const swingB: BowlerSpec = { ...pace, type: 'swing' };
      expect(mk('outswing', 'off', seed, swingB).swing).toBeGreaterThan(0.2);
      expect(mk('inswing', 'off', seed, swingB).swing).toBeLessThan(-0.2);
      expect(mk('legbreak', 'middle', seed, spinner).turn).toBeGreaterThan(0);
      const goog = mk('googly', 'middle', seed, spinner);
      expect(goog.turn).toBeLessThan(0);
      expect(goog.looksLike).toBe('legbreak');
      const dusty = mk('legbreak', 'middle', seed, spinner, VENUES.gully).turn;
      const dewy = mk('legbreak', 'middle', seed, spinner, VENUES.stadium).turn;
      expect(dusty).toBeGreaterThan(dewy);
      // 摆动球在空中是弯的：中点偏离直线
      const d = mk('outswing', 'off', seed, swingB);
      const mid = ballAt(d, d.tBounce / 2);
      const straightMid = (d.release.x + d.pitch.x) / 2;
      expect(Math.abs(mid.x - straightMid)).toBeGreaterThan(0.04);
    }
  });

  it('dew makes slower balls skid on (stadium) compared to a dry pitch', () => {
    const dry = mk('slower', 'middle', 7, pace, VENUES.maidan);
    const dew = mk('slower', 'middle', 7, pace, VENUES.stadium);
    expect(dew.k.v2 / dew.k.v1).toBeGreaterThan(dry.k.v2 / dry.k.v1);
    expect(dew.atBatter.z).toBeLessThan(dry.atBatter.z);
  });

  it('inaccurate bowlers spray it around more', () => {
    const spread = (acc: number) => {
      const ys: number[] = [];
      for (let s = 1; s <= 200; s++) {
        ys.push(
          createDelivery(
            { kind: 'good_length', line: 'off' },
            { ...pace, accuracy: acc },
            VENUES.maidan,
            OPTS,
            makeRng(s),
          ).pitch.y,
        );
      }
      const m = ys.reduce((a, b) => a + b, 0) / ys.length;
      return Math.sqrt(ys.reduce((a, b) => a + (b - m) ** 2, 0) / ys.length);
    };
    expect(spread(0.3)).toBeGreaterThan(spread(0.95) * 1.5);
  });
});

describe('batting', () => {
  it('maps swipe direction to shots', () => {
    expect(shotFromAim(0)).toBe('straight');
    expect(shotFromAim(45)).toBe('cover');
    expect(shotFromAim(90)).toBe('cut');
    expect(shotFromAim(150)).toBe('late_cut');
    expect(shotFromAim(-45)).toBe('flick');
    expect(shotFromAim(-90)).toBe('pull');
    expect(shotFromAim(-150)).toBe('glance');
  });

  it('matchup matrix: right shot for the ball is sweet, wrong shot is risky', () => {
    expect(suitability('pull', false, { length: 'short', line: 'middle' })).toBe(1);
    expect(suitability('pull', false, { length: 'full', line: 'middle' })).toBeLessThan(0.3);
    expect(suitability('straight', false, { length: 'full', line: 'middle' })).toBe(1);
    expect(suitability('straight', false, { length: 'bouncer', line: 'middle' })).toBeLessThan(0.2);
    expect(suitability('cut', false, { length: 'short', line: 'wide_off' })).toBe(1);
    expect(suitability('cut', false, { length: 'short', line: 'leg' })).toBeLessThan(0.2);
    // 高吊约克球打折
    expect(suitability('straight', true, { length: 'yorker', line: 'middle' })).toBeLessThan(
      suitability('straight', false, { length: 'yorker', line: 'middle' }) * 0.5,
    );
    expect(bestShots({ length: 'short', line: 'leg' })[0]!.shot).toBe('pull');
    expect(bestShots({ length: 'full', line: 'off' })[0]!.shot).toBe('cover');
    for (const s of SHOT_KINDS) {
      for (const length of ['yorker', 'full', 'good', 'short', 'bouncer'] as const) {
        for (const line of ['wide_off', 'off', 'middle', 'leg'] as const) {
          const v = suitability(s, false, { length, line });
          expect(v).toBeGreaterThan(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('timing judgement: perfect / good / early / late / miss', () => {
    const d = mk('full', 'middle', 3);
    const j = (errMs: number) =>
      resolveContact({ aimDeg: 0, loft: 0, errMs }, d, CTX, makeRng(1)).judgement;
    expect(j(0)).toBe('perfect');
    expect(j(30)).toBe('perfect');
    expect(j(-80)).toBe('good');
    expect(j(-150)).toBe('early');
    expect(j(150)).toBe('late');
    expect(j(400)).toBe('miss');
    // 用错击球 → 窗口变小
    const wrong = resolveContact({ aimDeg: -90, loft: 0, errMs: 30 }, d, CTX, makeRng(1));
    expect(wrong.shot).toBe('pull');
    expect(wrong.windows.perfectMs).toBeLessThan(30);
    expect(wrong.judgement).not.toBe('perfect');
  });

  it('timing stat and hot streak widen the window; power and hot raise exit speed', () => {
    const base = { perfectMs: 40, goodMs: 100 };
    expect(timingWindows(base, 8, false).goodMs).toBeGreaterThan(
      timingWindows(base, 3, false).goodMs,
    );
    expect(timingWindows(base, 5, true).perfectMs).toBeCloseTo(
      timingWindows(base, 5, false).perfectMs * 1.3,
    );
    expect(maxExitSpeed(9, false)).toBeGreaterThan(maxExitSpeed(3, false));
    expect(maxExitSpeed(5, true)).toBeCloseTo(maxExitSpeed(5, false) * 1.1);
  });

  it('early pulls the ball to leg, late pushes it to off; perfect goes where aimed', () => {
    const d = mk('full', 'middle', 3);
    const avgDir = (errMs: number) => {
      let sum = 0;
      let n = 0;
      for (let s = 1; s <= 300; s++) {
        const r = resolveContact({ aimDeg: 0, loft: 0, errMs }, d, CTX, makeRng(s));
        if (r.contact === 'middle' && r.hit) {
          sum += r.hit.dirDeg;
          n++;
        }
      }
      return sum / n;
    };
    expect(Math.abs(avgDir(0))).toBeLessThan(2);
    expect(avgDir(-80)).toBeLessThan(-8);
    expect(avgDir(80)).toBeGreaterThan(8);
  });

  it('better timing = faster off the bat; loft trades safety for carry', () => {
    const d = mk('full', 'middle', 3);
    const speed = (errMs: number, loft: number) => {
      const r = resolveContact({ aimDeg: 0, loft, errMs }, d, CTX, makeRng(11));
      return r.hit!;
    };
    expect(speed(0, 0).speed).toBeGreaterThan(speed(-90, 0).speed);
    expect(speed(0, 0).launchDeg).toBe(0);
    expect(speed(0, 1).launchDeg).toBeGreaterThan(30);
    // 打得不准的高吊球飞得更高、更慢
    expect(speed(-90, 1).launchDeg).toBeGreaterThan(speed(0, 1).launchDeg);
  });

  it('wrong shot edges and misses far more often than the right shot', () => {
    const short = mk('bouncer', 'middle', 5);
    const bad = { edge: 0, n: 0 };
    const ok = { edge: 0, n: 0 };
    for (let s = 1; s <= 600; s++) {
      const e = (s % 7) * 10 - 30;
      const a = resolveContact({ aimDeg: 0, loft: 0, errMs: e }, short, CTX, makeRng(s));
      const b = resolveContact({ aimDeg: -90, loft: 0, errMs: e }, short, CTX, makeRng(s));
      bad.n++;
      ok.n++;
      if (a.contact !== 'middle') bad.edge++;
      if (b.contact !== 'middle') ok.edge++;
    }
    expect(bad.edge).toBeGreaterThan(ok.edge * 3);
  });

  it('leaving or missing a straight ball gets you bowled/LBW; a wide one is safe', () => {
    const straight = mk('full', 'middle', 3);
    const wide = mk('full', 'wide_off', 3);
    expect(resolveContact(null, straight, CTX, makeRng(1)).dismissal).toBe('bowled');
    expect(resolveContact(null, wide, CTX, makeRng(1)).dismissal).toBeUndefined();
    const outs = new Set<string>();
    for (let s = 1; s <= 80; s++) {
      const r = resolveContact({ aimDeg: -45, loft: 0, errMs: 500 }, straight, CTX, makeRng(s));
      expect(r.contact).toBe('miss');
      outs.add(r.dismissal ?? 'none');
    }
    expect([...outs].sort()).toEqual(['bowled', 'lbw']);
  });

  it('block is safe: big window, soft contact', () => {
    const d = mk('yorker', 'middle', 4);
    let middle = 0;
    for (let s = 1; s <= 200; s++) {
      const r = resolveContact(
        { aimDeg: 0, loft: 0, block: true, errMs: ((s % 9) - 4) * 20 },
        d,
        CTX,
        makeRng(s),
      );
      expect(r.shot).toBe('block');
      if (r.contact === 'middle') {
        middle++;
        expect(r.hit!.speed).toBeLessThan(10);
      }
    }
    expect(middle).toBeGreaterThan(180);
  });

  it('hint (revealed) softens the penalty for lateral movement', () => {
    const d = mk('legbreak', 'middle', 3, spinner, VENUES.gully);
    const a = resolveContact({ aimDeg: 0, loft: 0, errMs: 0 }, d, CTX, makeRng(1));
    const b = resolveContact(
      { aimDeg: 0, loft: 0, errMs: 0 },
      d,
      { ...CTX, revealed: true },
      makeRng(1),
    );
    expect(b.windows.goodMs).toBeGreaterThan(a.windows.goodMs);
  });
});

describe('flight and fielding', () => {
  const skill = fieldSkill(0.5);
  const runner = { speed: runnerSpeed(5) };
  const noField = buildField('balanced', VENUES.maidan, 2, true).filter(() => false);

  it('carry grows with exit speed; thin hill air carries further', () => {
    const c = (speed: number, v = VENUES.maidan) =>
      carryDistance({ speed, launchDeg: 30, dirDeg: 0 }, v);
    expect(c(36)).toBeGreaterThan(c(30));
    expect(c(30)).toBeGreaterThan(c(24));
    expect(c(34)).toBeGreaterThan(60);
    expect(c(34)).toBeLessThan(85);
    expect(c(34, VENUES.hill)).toBeGreaterThan(c(34) + 2);
  });

  it('clears the rope on the full = six; along the ground = four; weak = stops short', () => {
    const six = resolveFlight(
      { speed: 37, launchDeg: 30, dirDeg: 0 },
      VENUES.maidan,
      noField,
      skill,
      runner,
      makeRng(1),
    );
    expect(six.kind).toBe('six');
    expect(six.runOptions).toEqual([{ runs: 6, risk: 0 }]);
    const four = resolveFlight(
      { speed: 34, launchDeg: 0, dirDeg: 45 },
      VENUES.maidan,
      noField,
      skill,
      runner,
      makeRng(1),
    );
    expect(four.kind).toBe('four');
    expect(four.runOptions[0]!.runs).toBe(4);
    const bounceFour = resolveFlight(
      { speed: 30, launchDeg: 18, dirDeg: 45 },
      VENUES.gully,
      noField,
      skill,
      runner,
      makeRng(1),
    );
    expect(bounceFour.kind).toBe('four');
    expect(bounceFour.firstBounce).toBeDefined();
    const soft = resolveFlight(
      { speed: 8, launchDeg: 0, dirDeg: 45 },
      VENUES.maidan,
      noField,
      skill,
      runner,
      makeRng(1),
    );
    expect(soft.kind).toBe('fielded');
    expect(Math.hypot(soft.at.x, soft.at.y)).toBeLessThan(15);
  });

  it('slow sandy outfield stops the ball sooner than concrete', () => {
    const roll = (v: typeof VENUES.gully) => {
      const r = resolveFlight(
        { speed: 18, launchDeg: 0, dirDeg: 0 },
        { ...v, square: 200, straight: 200 },
        noField,
        skill,
        runner,
        makeRng(1),
      );
      return Math.hypot(r.at.x, r.at.y);
    };
    expect(roll(VENUES.gully)).toBeGreaterThan(roll(VENUES.coastal) + 3);
  });

  it('a skier straight to a fielder is caught (mostly); a ground ball is never a catch', () => {
    const field = buildField('spread', VENUES.maidan, 5, true);
    const longOn = field.find((f) => f.pos === 'long_on')!;
    const deg = angleOf(longOn);
    let caught = 0;
    for (let s = 1; s <= 200; s++) {
      const r = resolveFlight(
        { speed: 27, launchDeg: 45, dirDeg: deg },
        VENUES.maidan,
        field,
        fieldSkill(0.9),
        runner,
        makeRng(s),
      );
      if (r.kind === 'caught') {
        caught++;
        expect(r.runOptions).toEqual([]);
      } else expect(['dropped', 'six']).toContain(r.kind);
    }
    expect(caught).toBeGreaterThan(150);
    for (let s = 1; s <= 50; s++) {
      const r = resolveFlight(
        { speed: 20, launchDeg: 0, dirDeg: deg },
        VENUES.maidan,
        field,
        fieldSkill(0.9),
        runner,
        makeRng(s),
      );
      expect(r.kind).not.toBe('caught');
    }
  });

  it('hard and straight at a ring fielder = no run; into a gap = runs; deeper = more runs', () => {
    const field = buildField('balanced', VENUES.stadium, 2, true);
    const cover = field.find((f) => f.pos === 'cover')!;
    const direct = resolveFlight(
      { speed: 26, launchDeg: 0, dirDeg: angleOf(cover) },
      VENUES.stadium,
      field,
      skill,
      runner,
      makeRng(1),
    );
    expect(direct.kind).toBe('fielded');
    expect(direct.fielderId).toBe(cover.id);
    expect(direct.runOptions[0]!.runs).toBe(0);
    // 抢 1 分有风险选项
    expect(direct.runOptions[1]?.runs).toBe(1);
    expect(direct.runOptions[1]!.risk).toBeGreaterThan(0.1);
    const soft = resolveFlight(
      { speed: 9, launchDeg: 0, dirDeg: 70 },
      VENUES.stadium,
      field,
      skill,
      runner,
      makeRng(1),
    );
    expect(soft.runOptions[0]!.runs).toBeGreaterThanOrEqual(1);
    const deep = resolveFlight(
      { speed: 24, launchDeg: 0, dirDeg: 17 },
      VENUES.stadium,
      buildField('spread', VENUES.stadium, 5, true),
      skill,
      runner,
      makeRng(1),
    );
    expect(deep.kind).toBe('fielded');
    expect(Math.hypot(deep.at.x, deep.at.y)).toBeGreaterThan(40);
    expect(deep.runOptions[0]!.runs).toBeGreaterThanOrEqual(1);
  });

  it('run options: first is safe, second is one more with a risk; path ends where the ball is fielded', () => {
    const field = buildField('balanced', VENUES.maidan, 2, true);
    for (let s = 1; s <= 300; s++) {
      const rng = makeRng(s);
      const hit = {
        speed: 8 + rng() * 26,
        launchDeg: rng() < 0.5 ? 0 : 10 + rng() * 40,
        dirDeg: rng() * 360 - 180,
      };
      const r = resolveFlight(hit, VENUES.maidan, field, skill, runner, rng);
      const last = r.path[r.path.length - 1]!;
      expect(last.x).toBeCloseTo(r.at.x);
      expect(last.y).toBeCloseTo(r.at.y);
      if (r.kind === 'caught') continue;
      expect(r.runOptions[0]!.risk).toBe(0);
      expect(r.runOptions.length).toBeLessThanOrEqual(2);
      if (r.runOptions[1]) {
        expect(r.runOptions[1].runs).toBe(r.runOptions[0]!.runs + 1);
        expect(r.runOptions[1].risk).toBeGreaterThan(0);
        expect(r.runOptions[1].risk).toBeLessThan(0.9);
      }
      for (const o of r.runOptions) expect(o.runs).toBeLessThanOrEqual(6);
    }
  });

  it('running stat: faster batter runs quicker, risk grows the later you are', () => {
    expect(runTime(1, { speed: runnerSpeed(9) })).toBeLessThan(
      runTime(1, { speed: runnerSpeed(2) }),
    );
    expect(runTime(2, runner)).toBeGreaterThan(runTime(1, runner) * 1.9);
    expect(runOutRisk(0.6, 0.8)).toBeGreaterThan(runOutRisk(-0.6, 0.8));
    expect(runOutRisk(0, 0.9)).toBeGreaterThan(runOutRisk(0, 0.4));
  });
});

describe('adaptive bowler', () => {
  const rec = (shot: ShotRecord['shot'], dirDeg: number, runs = 4, lofted = false): ShotRecord => ({
    shot,
    lofted,
    dirDeg,
    runs,
  });

  it('summarises tendencies', () => {
    const t = summarize([
      ...Array(8).fill(rec('pull', -90, 4, true)),
      rec('cover', 45, 1),
      rec('block', 0, 0),
    ]);
    expect(t.n).toBe(9);
    expect(t.legShare).toBeCloseTo(8 / 9);
    expect(t.loftShare).toBeCloseTo(8 / 9);
    expect(t.favourites[0]!.shot).toBe('pull');
    expect(t.hotDeg).not.toBeNull();
    expect(Math.abs(t.hotDeg! + 90)).toBeLessThanOrEqual(15);
    expect(t.hotIsDeep).toBe(true);
    expect(summarize([]).hotDeg).toBeNull();
  });

  it('bowls away from what the player keeps hitting (and more so with higher adapt)', () => {
    const puller = summarize(Array(10).fill(rec('pull', -90)));
    const share = (adapt: number, pred: (kind: DeliveryKind, line: Line) => boolean) => {
      const w = planWeights(pace, puller, { adapt, lastKinds: [] });
      const total = w.reduce((a, [, x]) => a + x, 0);
      return w.filter(([p]) => pred(p.kind, p.line)).reduce((a, [, x]) => a + x, 0) / total;
    };
    const feedsPull = (k: DeliveryKind, l: Line) =>
      k === 'bouncer' && (l === 'middle' || l === 'leg');
    expect(share(0.9, feedsPull)).toBeLessThan(share(0, feedsPull) * 0.6);
    const starves = (k: DeliveryKind) => k === 'yorker' || k === 'full';
    expect(share(0.9, starves)).toBeGreaterThan(share(0, starves) * 1.25);
    expect(dangerTo(puller, 'yorker', 'off')).toBeGreaterThan(dangerTo(puller, 'bouncer', 'leg'));
  });

  it('avoids a third identical ball in a row and sets up bouncer → yorker', () => {
    const none = summarize([]);
    const w = (lastKinds: DeliveryKind[], kind: DeliveryKind) =>
      planWeights(pace, none, { adapt: 0.8, lastKinds })
        .filter(([p]) => p.kind === kind)
        .reduce((a, [, x]) => a + x, 0);
    expect(w(['good_length', 'good_length'], 'good_length')).toBeLessThan(
      w([], 'good_length') * 0.5,
    );
    expect(w(['bouncer'], 'yorker')).toBeGreaterThan(w([], 'yorker') * 1.5);
  });

  it('shifts the field toward the hot zone', () => {
    const lover = summarize(Array(10).fill(rec('pull', -90, 4, true)));
    let heavy = 0;
    let moved = 0;
    for (let s = 1; s <= 100; s++) {
      const plan = chooseField(
        pace,
        lover,
        { maxDeep: 4, adapt: 0.9, over: 1, death: false },
        VENUES.stadium,
        makeRng(s),
      );
      expect(plan.fielders).toHaveLength(11);
      expect(plan.fielders.filter((f) => f.deep).length).toBeLessThanOrEqual(4);
      const guards = plan.fielders.filter((f) => f.deep && Math.abs(angleOf(f) + 90) < 40).length;
      if (plan.preset === 'leg_heavy') heavy++;
      if (guards >= 1) moved++;
    }
    expect(heavy).toBeGreaterThan(70);
    expect(moved).toBeGreaterThan(90);
    // adapt = 0：不针对
    const plain = chooseField(
      pace,
      lover,
      { maxDeep: 2, adapt: 0, over: 1, death: false },
      VENUES.stadium,
      makeRng(1),
    );
    expect(plain.movedId).toBeNull();
  });
});

describe('momentum', () => {
  it('fills on good shots, ignites, lasts HOT_BALLS balls, resets on a wicket', () => {
    let m = newMomentum();
    const good = { judgement: 'perfect' as const, contact: 'middle' as const, runs: 4, out: false };
    let ignited = false;
    let balls = 0;
    while (!ignited) {
      ({ m, ignited } = updateMomentum(m, good));
      balls++;
      expect(balls).toBeLessThan(8);
    }
    expect(balls).toBeGreaterThanOrEqual(3);
    expect(m.hotBalls).toBe(HOT_BALLS);
    for (let i = 0; i < HOT_BALLS; i++) ({ m } = updateMomentum(m, good));
    expect(m.hotBalls).toBe(0);
    expect(m.meter).toBe(0);
    m = { meter: 80, hotBalls: 0 };
    expect(
      updateMomentum(m, { judgement: 'miss', contact: 'miss', runs: 0, out: false }).m.meter,
    ).toBeLessThan(80);
    expect(updateMomentum(m, { ...good, out: true }).m).toEqual({ meter: 0, hotBalls: 0 });
    expect(updateMomentum({ meter: 100, hotBalls: 3 }, { ...good, out: true }).m.hotBalls).toBe(0);
  });
});

describe('batters and coins', () => {
  it('six original batters with distinct profiles, upgrades 0–5', () => {
    expect(BATTERS).toHaveLength(6);
    expect(new Set(BATTERS.map((b) => b.id)).size).toBe(6);
    expect(BATTERS[0]!.unlockCost).toBe(0);
    for (const b of BATTERS) {
      let prev = batterStats(b, 0);
      let total = 0;
      for (let lv = 1; lv <= MAX_UPGRADE; lv++) {
        const s = batterStats(b, lv);
        expect(s.power).toBeGreaterThanOrEqual(prev.power);
        expect(s.timing).toBeGreaterThanOrEqual(prev.timing);
        expect(s.running).toBeGreaterThanOrEqual(prev.running);
        for (const v of Object.values(s)) expect(v).toBeLessThanOrEqual(10);
        const cost = upgradeCost(b, lv - 1)!;
        expect(cost).toBeGreaterThan(total === 0 ? 0 : upgradeCost(b, lv - 2)!);
        total += cost;
        prev = s;
      }
      expect(upgradeCost(b, MAX_UPGRADE)).toBeNull();
      expect(batterStats(b, 99)).toEqual(batterStats(b, MAX_UPGRADE));
    }
  });

  it('coins come from runs, boundaries, wins and first-time stars', () => {
    const base = {
      mode: 'career' as const,
      runs: 30,
      fours: 3,
      sixes: 2,
      won: false,
      levelId: 10,
      newStars: 0,
    };
    expect(coinsFor(base)).toBe(30 + 3 + 4);
    expect(coinsFor({ ...base, won: true, newStars: 2 })).toBe(37 + 15 + 5 + 40);
    expect(coinsFor({ ...base, mode: 'super', won: true, newStars: 3 })).toBe(37);
  });
});

describe('match state machine', () => {
  const level = { ...buildLevel(20), target: 30 };
  const batter = batterStats(BATTERS[0]!, 2);
  const best = (d: Delivery) => {
    const s = bestShots(d)[0]!.shot;
    return {
      aimDeg: {
        straight: 0,
        cover: 45,
        cut: 90,
        late_cut: 140,
        flick: -45,
        pull: -90,
        glance: -140,
        block: 0,
      }[s],
      loft: 0,
      errMs: 0,
    };
  };

  it('is deterministic for a seed', () => {
    const a = simulateInnings(level, batter, BOTS.mid, 42);
    const b = simulateInnings(level, batter, BOTS.mid, 42);
    const c = simulateInnings(level, batter, BOTS.mid, 43);
    expect(a).toEqual(b);
    expect(JSON.stringify(c)).not.toBe(JSON.stringify(a));
  });

  it('enforces the per-ball phases', () => {
    const m = new Match({ mode: 'career', level, batter, seed: 1 });
    expect(() => m.playShot(null)).toThrow();
    expect(() => m.commit()).toThrow();
    const d = m.nextDelivery();
    expect(() => m.nextDelivery()).toThrow();
    const play = m.playShot(best(d));
    expect(play.delivery).toBe(d);
    const r = m.commit();
    expect(m.ballsBowled).toBe(1);
    expect(m.ballsLeft).toBe(level.balls - 1);
    expect(m.history).toHaveLength(1);
    expect(r.status).toBe(m.status);
  });

  it('wins when the target is reached and stops', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const m = new Match({ mode: 'career', level: { ...level, target: 8 }, batter, seed });
      while (m.status === 'playing') {
        m.playShot(best(m.nextDelivery()));
        m.commit();
      }
      if (m.status === 'won') {
        expect(m.runs).toBeGreaterThanOrEqual(8);
        expect(m.stars()).toBeGreaterThanOrEqual(1);
        expect(() => m.nextDelivery()).toThrow();
        expect(m.sdkScore()).toEqual({ score: m.runs, level: 20 });
        return;
      }
    }
    throw new Error('never won');
  });

  it('stars: 1 = win, 2 = fast or no wicket lost, 3 = both', () => {
    const m = new Match({
      mode: 'career',
      level: { ...level, target: 10, starBalls: 3 },
      batter,
      seed: 1,
    });
    expect(m.stars()).toBe(0);
    m.runs = 10;
    m.ballsBowled = level.balls - 3;
    expect(m.stars()).toBe(3);
    m.wicketsLost = 1;
    expect(m.stars()).toBe(2);
    m.ballsBowled = level.balls - 1;
    expect(m.stars()).toBe(1);
    m.wicketsLost = 0;
    expect(m.stars()).toBe(2);
  });

  it('leaving straight balls gets you all out; revive gives one wicket, max twice', () => {
    const m = new Match({
      mode: 'career',
      level: { ...level, balls: 600, target: 9999 },
      batter,
      seed: 5,
    });
    const untilAllOut = () => {
      while (m.status === 'playing') {
        m.nextDelivery();
        m.playShot(null);
        m.commit();
      }
    };
    untilAllOut();
    expect(m.status).toBe('all_out');
    expect(m.wicketsLost).toBe(3);
    expect(m.runs).toBe(0);
    for (let i = 1; i <= MAX_REVIVES; i++) {
      expect(m.canRevive()).toBe(true);
      expect(m.revive()).toBe(true);
      expect(m.wicketsLeft).toBe(1);
      expect(m.status).toBe('playing');
      untilAllOut();
    }
    expect(m.canRevive()).toBe(false);
    expect(m.revive()).toBe(false);
    expect(m.revives).toBe(MAX_REVIVES);
  });

  it('rebowl undoes the last ball exactly once per ball', () => {
    const m = new Match({ mode: 'career', level: { ...level, target: 9999 }, batter, seed: 9 });
    expect(m.canRebowl()).toBe(false);
    m.playShot(best(m.nextDelivery()));
    m.commit();
    const before = {
      runs: m.runs,
      balls: m.ballsBowled,
      wk: m.wicketsLeft,
      mo: { ...m.momentum },
      hist: [...m.history],
      recent: m.recent.length,
    };
    m.nextDelivery();
    m.playShot(null);
    m.commit();
    expect(m.ballsBowled).toBe(2);
    expect(m.canRebowl()).toBe(true);
    expect(m.rebowl()).toBe(true);
    expect({
      runs: m.runs,
      balls: m.ballsBowled,
      wk: m.wicketsLeft,
      mo: { ...m.momentum },
      hist: [...m.history],
      recent: m.recent.length,
    }).toEqual(before);
    expect(m.canRebowl()).toBe(false);
    // 重投的这一球打完后不能再重投
    m.playShot(best(m.nextDelivery()));
    m.commit();
    expect(m.canRebowl()).toBe(false);
    expect(m.rebowl()).toBe(false);
    // 下一球又可以了
    m.playShot(best(m.nextDelivery()));
    m.commit();
    expect(m.canRebowl()).toBe(true);
  });

  it('rebowl can rescue the wicket that ended the innings', () => {
    const m = new Match({
      mode: 'career',
      level: { ...level, wickets: 1, target: 9999 },
      batter,
      seed: 5,
    });
    while (m.status === 'playing') {
      m.nextDelivery();
      m.playShot(null);
      m.commit();
    }
    expect(m.status).toBe('all_out');
    expect(m.rebowl()).toBe(true);
    expect(m.status).toBe('playing');
    expect(m.wicketsLeft).toBe(1);
  });

  it('hint reveals the next 6 balls', () => {
    const m = new Match({ mode: 'career', level: { ...level, target: 9999 }, batter, seed: 3 });
    expect(m.revealed).toBe(false);
    m.useHint();
    for (let i = 0; i < 6; i++) {
      expect(m.revealed).toBe(true);
      m.playShot(best(m.nextDelivery()));
      m.commit();
      if (m.status !== 'playing') return;
    }
    expect(m.revealed).toBe(false);
  });

  it('pushing for an extra run can run you out (and credits the completed runs)', () => {
    let runOuts = 0;
    let pushes = 0;
    for (let seed = 1; seed <= 400 && pushes < 120; seed++) {
      const m = new Match({ mode: 'career', level: { ...level, target: 9999 }, batter, seed });
      const d = m.nextDelivery();
      const play = m.playShot({ ...best(d), errMs: 40 });
      if (play.options.length < 2) continue;
      pushes++;
      const r = m.commit(1);
      if (r.out === 'run_out') {
        runOuts++;
        expect(r.runs).toBe(play.options[1]!.runs - 1);
        expect(m.wicketsLost).toBe(1);
      } else expect(r.runs).toBe(play.options[1]!.runs);
    }
    expect(pushes).toBeGreaterThan(50);
    expect(runOuts).toBeGreaterThan(0);
    expect(runOuts).toBeLessThan(pushes);
  });

  it('bowlers rotate each over and the field is re-set', () => {
    const lv = { ...buildLevel(45), target: 9999 };
    const m = new Match({ mode: 'career', level: lv, batter, seed: 2 });
    const seen: string[] = [];
    const fields = new Set<unknown>();
    while (m.status === 'playing') {
      const d = m.nextDelivery();
      if (m.ballInOver === 0) seen.push(m.bowler.id);
      fields.add(m.field);
      m.playShot({ aimDeg: 0, loft: 0, block: true, errMs: 0 });
      void d;
      m.commit();
    }
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(new Set(seen).size).toBeGreaterThan(1);
    expect(fields.size).toBe(seen.length);
  });

  it('super over: endless, 3 wickets, difficulty ramps each over, score = runs / level = revives + 1', () => {
    const m = new Match({ mode: 'super', batter, seed: 7 });
    expect(m.wicketsLeft).toBe(3);
    expect(m.ballsLeft).toBe(Infinity);
    const first = m.level.timing.goodMs;
    for (let i = 0; i < 60 && m.status === 'playing'; i++) {
      m.nextDelivery();
      m.playShot({ aimDeg: 0, loft: 0, block: true, errMs: 0 });
      m.commit();
    }
    expect(m.status === 'playing' || m.status === 'all_out').toBe(true);
    if (m.over >= 3) expect(m.level.timing.goodMs).toBeLessThan(first);
    expect(m.sdkScore()).toEqual({ score: m.runs, level: 1 });
    // 难度单调收紧，且有下限
    let prev = superOverLevel(0);
    for (let o = 1; o < 200; o++) {
      const cur = superOverLevel(o);
      expect(cur.timing.goodMs).toBeLessThanOrEqual(prev.timing.goodMs);
      expect(cur.timing.perfectMs).toBeGreaterThanOrEqual(20);
      expect(cur.fieldSkill).toBeGreaterThanOrEqual(prev.fieldSkill);
      expect(cur.bowlers).toHaveLength(1);
      prev = cur;
    }
    const sim = simulateInnings(undefined, batter, BOTS.mid, 11, { mode: 'super' });
    expect(sim.wicketsLost).toBe(3);
    expect(sim.runs).toBeGreaterThan(0);
  });

  it('bot never crashes on any level and plays legal shots', () => {
    for (let id = 1; id <= LEVEL_COUNT; id += 7) {
      const lv = { ...buildLevel(id), target: 40 };
      for (const bot of Object.values(BOTS)) {
        const r = simulateInnings(lv, batter, bot, id * 13);
        expect(r.balls).toBeLessThanOrEqual(lv.balls);
        expect(r.runs).toBeGreaterThanOrEqual(0);
      }
    }
    const d = mk('full', 'middle', 1);
    const shot = botShot(
      d,
      buildField('balanced', VENUES.maidan, 2, true),
      false,
      BOTS.pro,
      makeRng(1),
    );
    expect(shot).not.toBeNull();
    // 推荐打法：最合适的击球，方向落在该击球的扇区里并避开守场员
    const field = buildField('balanced', VENUES.maidan, 2, true);
    const rec = recommendShot(mk('bouncer', 'leg', 2), field);
    expect(rec.shot).toBe('pull');
    expect(shotFromAim(rec.aimDeg)).toBe('pull');
    const nearest = Math.min(
      ...field
        .filter((f) => f.role === 'field')
        .map((f) => Math.abs(normDeg(angleOf(f) - rec.aimDeg))),
    );
    expect(nearest).toBeGreaterThan(8);
  });
});
