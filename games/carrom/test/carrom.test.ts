import { describe, expect, it } from 'vitest';
import {
  type BoardState,
  type PhysEvent,
  BASE_X_MAX,
  BASE_X_MIN,
  BASE_Y,
  BOARD,
  CENTER,
  COIN_MASS,
  COIN_R,
  FRICTION,
  MAX_SPEED,
  MIN_ANGLE,
  MIN_POWER,
  POCKETS,
  POCKET_R,
  QUEEN_ID,
  REST_CUSHION,
  STRIKER_ID,
  STRIKER_MASS,
  STRIKER_R,
  clampAngle,
  cloneBoard,
  createBoard,
  freeStrikerX,
  launch,
  layout,
  previewShot,
  radiusOf,
  simulate,
  step,
  strikerFree,
} from '../src/logic/physics';
import {
  type GameEvent,
  type MatchState,
  type Shot,
  RULES,
  RULE_LINES,
  advance,
  canContinue,
  canUndo,
  coinsLeft,
  continueMatch,
  createMatch,
  fixShot,
  forfeit,
  mustCover,
  placeStriker,
  playShot,
  shoot,
  undoShot,
} from '../src/logic/rules';
import { AI_LEVELS, AI_PARAMS, aiPlay, chooseShot, hintShot, soloOpts } from '../src/logic/ai';
import {
  MAX_MATCH_SCORE,
  RANKS,
  applyResult,
  matchScore,
  newSave,
  rankLevel,
  rankOf,
  rankProgress,
  resultOf,
  rivalForRank,
  rivalFor,
  defaultDifficulty,
  trophyDelta,
} from '../src/logic/career';

// ---------- 小工具 ----------

/** 只留母子的空盘面。 */
function emptyBoard(): BoardState {
  const b = createBoard('classic');
  for (const d of b.discs) d.on = false;
  return b;
}

function put(b: BoardState, id: number, x: number, y: number): void {
  const d = b.discs[id]!;
  d.x = x;
  d.y = y;
  d.vx = 0;
  d.vy = 0;
  d.on = true;
}

const UP = -Math.PI / 2;

/**
 * 一条“必进”的直线球：母子从 (x0, 底线) 瞄准洞 pocket，子摆在这条线上离洞不远处。
 * 力度刚好让子进洞而母子停在半路。
 */
function pot(player: 0 | 1, pocket: number): { x: number; y: number; shot: Shot } {
  const x0 = pocket % 2 === 0 ? 440 : 560;
  const y0 = BASE_Y[player];
  const pk = POCKETS[pocket]!;
  const f = 0.78;
  return {
    x: x0 + (pk.x - x0) * f,
    y: y0 + (pk.y - y0) * f,
    shot: { x: x0, angle: Math.atan2(pk.y - y0, pk.x - x0), power: 0.5 },
  };
}

interface Setup {
  /** 留在台面上的白 / 黑子位置；其余的算已经进洞（进各自的 bag）。 */
  white?: [number, number][];
  black?: [number, number][];
  /** 皇后：位置，或者已经被谁盖了。 */
  queen?: [number, number] | { coveredBy: 0 | 1 };
  turn?: 0 | 1;
}

/** 按需要摆一个残局（classic）。默认：皇后在中心，黑白各留 2 子在不碍事的地方。 */
function scene(o: Setup = {}): MatchState {
  const s = createMatch({ mode: 'classic', seed: 7, level: 'normal' });
  const white = o.white ?? [
    [470, 300],
    [530, 700],
  ];
  const black = o.black ?? [
    [530, 300],
    [470, 700],
  ];
  const place = (kind: 'white' | 'black', pts: [number, number][], who: 0 | 1) => {
    const ids = s.board.discs.filter((d) => d.kind === kind).map((d) => d.id);
    ids.forEach((id, i) => {
      const p = pts[i];
      if (p) put(s.board, id, p[0], p[1]);
      else {
        s.board.discs[id]!.on = false;
        s.players[who].bag.push(id);
      }
    });
  };
  place('white', white, 0);
  place('black', black, 1);
  const q = o.queen ?? [CENTER, CENTER];
  if (Array.isArray(q)) put(s.board, QUEEN_ID, q[0], q[1]);
  else {
    s.board.discs[QUEEN_ID]!.on = false;
    s.queen = 'covered';
    s.queenBy = q.coveredBy;
    s.players[q.coveredBy].queen = true;
  }
  s.turn = o.turn ?? 0;
  placeStriker(s, CENTER);
  return s;
}

const types = (ev: GameEvent[]) => ev.map((e) => e.t);
const find = <T extends GameEvent['t']>(ev: GameEvent[], t: T) =>
  ev.find((e): e is Extract<GameEvent, { t: T }> => e.t === t);
const whiteIds = (s: MatchState) =>
  s.board.discs.filter((d) => d.kind === 'white' && d.on).map((d) => d.id);

// ---------- 物理 ----------

describe('physics', () => {
  it('layout: 9+9+1 / 5+5+1, no overlaps, colours antisymmetric about the centre', () => {
    for (const mode of ['classic', 'quick'] as const) {
      const l = layout(mode);
      const n = mode === 'classic' ? 9 : 5;
      expect(l.filter((c) => c.kind === 'white')).toHaveLength(n);
      expect(l.filter((c) => c.kind === 'black')).toHaveLength(n);
      expect(l.filter((c) => c.kind === 'queen')).toHaveLength(1);
      for (let i = 0; i < l.length; i++)
        for (let j = i + 1; j < l.length; j++)
          expect(Math.hypot(l[i]!.x - l[j]!.x, l[i]!.y - l[j]!.y)).toBeGreaterThan(2 * COIN_R);
      for (const c of l) {
        if (c.kind === 'queen') continue;
        const m = l.find(
          (o) => Math.abs(o.x - (BOARD - c.x)) < 0.01 && Math.abs(o.y - (BOARD - c.y)) < 0.01,
        );
        expect(m && m.kind !== c.kind && m.kind !== 'queen').toBe(true);
      }
    }
    const b = createBoard('classic');
    expect(b.discs).toHaveLength(20);
    expect(b.discs[STRIKER_ID]!.kind).toBe('striker');
    expect(b.discs[QUEEN_ID]!.kind).toBe('queen');
    expect(b.discs.every((d, i) => d.id === i)).toBe(true);
  });

  it('head-on hit: coin leaves along the line of centres and momentum is conserved', () => {
    const b = emptyBoard();
    put(b, 2, 500, 500);
    launch(b, 0, { x: 500, angle: UP, power: 0.5 });
    const ev: PhysEvent[] = [];
    let before = 0;
    while (!ev.some((e) => e.t === 'hit')) {
      before = b.discs[0]!.vy * STRIKER_MASS;
      step(b, ev);
    }
    const s = b.discs[0]!;
    const c = b.discs[2]!;
    expect(Math.abs(c.vx)).toBeLessThan(1e-6);
    expect(c.vy).toBeLessThan(0);
    // 子比母子轻，跑得更快；母子继续往前
    expect(Math.abs(c.vy)).toBeGreaterThan(Math.abs(s.vy));
    expect(s.vy).toBeLessThan(0);
    const after = s.vy * STRIKER_MASS + c.vy * COIN_MASS;
    expect(Math.abs(after - before) / Math.abs(before)).toBeLessThan(0.02);
    const hit = ev.find((e) => e.t === 'hit')!;
    expect(hit).toMatchObject({ a: 0, b: 2 });
  });

  it('off-centre hit deflects the coin to the side it was struck from', () => {
    const b = emptyBoard();
    put(b, 2, 520, 500);
    const r = simulate(b, 0, { x: 500, angle: UP, power: 0.4 });
    expect(r.firstHit).toBe(2);
    expect(r.board.discs[2]!.x).toBeGreaterThan(520);
    expect(r.board.discs[0]!.x).toBeLessThan(500);
  });

  it('cushion bounce keeps the tangential speed and scales the normal speed by the restitution', () => {
    const b = emptyBoard();
    launch(b, 0, { x: 500, angle: UP + 0.3, power: 0.6 });
    const ev: PhysEvent[] = [];
    let vx = 0;
    let vy = 0;
    while (!ev.some((e) => e.t === 'cushion')) {
      vx = b.discs[0]!.vx;
      vy = b.discs[0]!.vy;
      step(b, ev);
    }
    const s = b.discs[0]!;
    expect(ev[0]).toMatchObject({ t: 'cushion', id: 0, side: 2 });
    expect(s.vy).toBeGreaterThan(0);
    // 同一步里还有一点摩擦，所以留 3% 的余量
    expect(s.vy / -vy).toBeGreaterThan(REST_CUSHION * 0.97);
    expect(s.vy / -vy).toBeLessThanOrEqual(REST_CUSHION);
    expect(s.vx / vx).toBeGreaterThan(0.97);
  });

  it('friction: a lone striker stops after v²/2a and the board settles', () => {
    const b = emptyBoard();
    const power = 0.3;
    const r = simulate(b, 0, { x: 500, angle: UP, power });
    const want = (power * MAX_SPEED) ** 2 / (2 * FRICTION);
    const went = BASE_Y[0] - r.board.discs[0]!.y;
    expect(Math.abs(went - want)).toBeLessThan(want * 0.03);
    expect(r.board.moving).toBe(false);
    expect(r.board.discs[0]!.vx).toBe(0);
    expect(r.board.discs[0]!.vy).toBe(0);
    // 匀减速：停下的时间 = v / a
    expect(r.steps).toBeLessThan(120 * ((power * MAX_SPEED) / FRICTION) + 10);
  });

  it('no tunnelling at max power: striker hits a coin right in front and nothing leaves the board', () => {
    const b = emptyBoard();
    // 贴着对面库边的一个子 + 紧挨着的一排
    put(b, 2, 500, COIN_R);
    put(b, 3, 500, 400);
    const r = simulate(b, 0, { x: 500, angle: UP, power: 1 });
    expect(r.firstHit).toBe(3);
    expect(r.events.some((e) => e.t === 'hit' && e.a === 2 && e.b === 3)).toBe(true);
    for (const d of r.board.discs) {
      if (!d.on) continue;
      const rad = radiusOf(d.id);
      expect(d.x).toBeGreaterThanOrEqual(rad - 1e-6);
      expect(d.x).toBeLessThanOrEqual(BOARD - rad + 1e-6);
      expect(d.y).toBeGreaterThanOrEqual(rad - 1e-6);
      expect(d.y).toBeLessThanOrEqual(BOARD - rad + 1e-6);
    }
  });

  it('full-power breaks: stable with 20 discs, settles, no overlaps or escapes', () => {
    for (let i = 0; i < 30; i++) {
      const b = createBoard('classic');
      const shot = { x: 220 + i * 19, angle: UP + (i - 15) * 0.035, power: 1 };
      const r = simulate(b, 0, shot);
      expect(r.board.moving).toBe(false);
      expect(r.steps).toBeLessThan(120 * 8);
      const on = r.board.discs.filter((d) => d.on);
      for (const d of on) {
        expect(Number.isFinite(d.x) && Number.isFinite(d.y)).toBe(true);
        const rad = radiusOf(d.id);
        expect(d.x >= rad - 1e-6 && d.x <= BOARD - rad + 1e-6).toBe(true);
        expect(d.y >= rad - 1e-6 && d.y <= BOARD - rad + 1e-6).toBe(true);
      }
      for (let a = 0; a < on.length; a++)
        for (let c = a + 1; c < on.length; c++) {
          const gap =
            Math.hypot(on[a]!.x - on[c]!.x, on[a]!.y - on[c]!.y) -
            radiusOf(on[a]!.id) -
            radiusOf(on[c]!.id);
          expect(gap).toBeGreaterThan(-0.5);
        }
      // 进洞的 + 台上的 = 全部
      expect(on.length + r.pocketed.length).toBe(20);
    }
  });

  it('pocket capture: a disc rolled into each corner is pocketed with the right index', () => {
    for (let k = 0; k < 4; k++) {
      const player = k < 2 ? 0 : 1;
      const b = emptyBoard();
      const y0 = BASE_Y[player];
      const angle = Math.atan2(POCKETS[k]!.y - y0, POCKETS[k]!.x - 500);
      const r = simulate(b, player, { x: 500, angle, power: 0.6 });
      expect(r.pocketed).toEqual([STRIKER_ID]);
      expect(r.strikerPocketed).toBe(true);
      expect(r.events.at(-1)).toMatchObject({ t: 'pocket', id: 0, kind: 'striker', pocket: k });
      expect(r.board.discs[0]!.on).toBe(false);
    }
    // 擦着洞口外沿过去的不算
    const b = emptyBoard();
    put(b, 2, POCKETS[0]!.x + POCKET_R + 30, POCKETS[0]!.y + POCKET_R + 30);
    expect(simulate(b, 0, { x: 800, angle: UP, power: 0.3 }).pocketed).toEqual([]);
  });

  it('determinism: same board + same shot gives identical results; step() equals simulate()', () => {
    const b = createBoard('classic');
    const shot = { x: 470, angle: UP + 0.04, power: 0.85 };
    const before = JSON.stringify(b);
    const r1 = simulate(b, 0, shot);
    const r2 = simulate(b, 0, shot);
    expect(JSON.stringify(b)).toBe(before);
    expect(r1.board).toEqual(r2.board);
    expect(r1.events).toEqual(r2.events);
    const c = cloneBoard(b);
    const ev: PhysEvent[] = [];
    launch(c, 0, shot);
    let n = 0;
    while (step(c, ev)) n++;
    expect(c.discs).toEqual(r1.board.discs);
    expect(ev).toEqual(r1.events);
    expect(n + 1).toBe(r1.steps);
    // 只记进洞的快速模式结果一样
    const r3 = simulate(b, 0, shot, { pocketsOnly: true });
    expect(r3.board.discs).toEqual(r1.board.discs);
    expect(r3.events.every((e) => e.t === 'pocket')).toBe(true);
  });

  it('striker placement: stays on the baseline segment and avoids coins; angles are clamped forward', () => {
    const b = emptyBoard();
    expect(freeStrikerX(b, 0, 50)).toBe(BASE_X_MIN);
    expect(freeStrikerX(b, 0, 5000)).toBe(BASE_X_MAX);
    put(b, 2, 500, BASE_Y[0] + 10);
    expect(strikerFree(b, 0, 500)).toBe(false);
    expect(strikerFree(b, 1, 500)).toBe(true);
    const x = freeStrikerX(b, 0, 500);
    expect(strikerFree(b, 0, x)).toBe(true);
    expect(Math.abs(x - 500)).toBeLessThanOrEqual(STRIKER_R + COIN_R + 1);
    expect(clampAngle(0, UP)).toBeCloseTo(UP);
    expect(clampAngle(0, 0.5)).toBeCloseTo(-MIN_ANGLE);
    expect(clampAngle(0, 2.5)).toBeCloseTo(-Math.PI + MIN_ANGLE);
    expect(clampAngle(1, -0.5)).toBeCloseTo(MIN_ANGLE);
    expect(clampAngle(1, Math.PI / 2)).toBeCloseTo(Math.PI / 2);
  });
});

describe('previewShot', () => {
  it('predicts the first coin hit and its direction', () => {
    const b = emptyBoard();
    put(b, 2, 530, 400);
    put(b, 3, 500, 150);
    const shot = { x: 500, angle: UP, power: 0.5 };
    const p = previewShot(b, 0, shot, 0);
    expect(p.end).toBe('coin');
    expect(p.hit!.id).toBe(2);
    expect(p.path).toHaveLength(2);
    expect(p.path[0]).toEqual({ x: 500, y: BASE_Y[0] });
    // 接触时两圆心距 = 半径和
    const c = p.path[1]!;
    expect(Math.hypot(530 - c.x, 400 - c.y)).toBeCloseTo(STRIKER_R + COIN_R, 3);
    // 和真实模拟对一下：子的实际出射方向
    launch(b, 0, shot);
    const ev: PhysEvent[] = [];
    while (!ev.some((e) => e.t === 'hit')) step(b, ev);
    const d = b.discs[2]!;
    const sp = Math.hypot(d.vx, d.vy);
    expect(d.vx / sp).toBeCloseTo(p.hit!.dirX, 1);
    expect(d.vy / sp).toBeCloseTo(p.hit!.dirY, 1);
    expect(Math.abs(sp - p.hit!.speed) / sp).toBeLessThan(0.05);
  });

  it('follows cushions up to maxBounces, stops short when the power runs out, sees pockets', () => {
    const b = emptyBoard();
    const shot = { x: 300, angle: UP + 0.5, power: 0.9 };
    const p0 = previewShot(b, 0, shot, 0);
    expect(p0.end).toBe('bounces');
    expect(p0.path).toHaveLength(2);
    const p2 = previewShot(b, 0, shot, 2);
    expect(p2.path).toHaveLength(4);
    expect(p2.path[1]).toEqual(p0.path[1]);
    const weak = previewShot(b, 0, { x: 500, angle: UP, power: 0.2 }, 3);
    expect(weak.end).toBe('stop');
    expect(BASE_Y[0] - weak.path[1]!.y).toBeCloseTo((0.2 * MAX_SPEED) ** 2 / (2 * FRICTION), 3);
    const angle = Math.atan2(POCKETS[1]!.y - BASE_Y[0], POCKETS[1]!.x - 500);
    expect(previewShot(b, 0, { x: 500, angle, power: 0.8 }, 3).end).toBe('pocket');
    // 一库之后的落点和真实模拟差不多
    const one = previewShot(b, 0, { x: 300, angle: UP + 0.5, power: 0.45 }, 5);
    const sim = simulate(b, 0, { x: 300, angle: UP + 0.5, power: 0.45 });
    expect(one.end).toBe('stop');
    expect(
      Math.hypot(
        one.path.at(-1)!.x - sim.board.discs[0]!.x,
        one.path.at(-1)!.y - sim.board.discs[0]!.y,
      ),
    ).toBeLessThan(12);
  });
});

// ---------- 规则 ----------

describe('rules', () => {
  it('createMatch: human white at the bottom moves first, striker ready on the baseline', () => {
    const s = createMatch({ seed: 1 });
    expect(s.mode).toBe('classic');
    expect(s.coins).toBe(9);
    expect(s.players[0]).toMatchObject({ kind: 'human', color: 'white', level: null });
    expect(s.players[1]).toMatchObject({ kind: 'ai', color: 'black', level: 'normal' });
    expect(s.turn).toBe(0);
    expect(s.phase).toBe('aim');
    expect(s.board.discs[0]).toMatchObject({ on: true, x: CENTER, y: BASE_Y[0] });
    const q = createMatch({ seed: 1, mode: 'quick', first: 1, level: 'ustad' });
    expect(q.coins).toBe(5);
    expect(q.board.discs).toHaveLength(12);
    expect(q.turn).toBe(1);
    expect(q.board.discs[0]!.y).toBe(BASE_Y[1]);
    expect(RULES.coins).toEqual({ classic: 9, quick: 5 });
    expect(RULE_LINES.length).toBeGreaterThan(4);
  });

  it('pocketing your own coin scores it and keeps the turn', () => {
    const p = pot(0, 0);
    const s = scene({
      white: [
        [p.x, p.y],
        [530, 700],
      ],
    });
    const id = whiteIds(s)[0]!;
    const n = s.players[0].bag.length;
    const ev = playShot(s, p.shot);
    expect(ev[0]).toMatchObject({ t: 'shotStart', player: 0 });
    expect(find(ev, 'pocket')).toMatchObject({ id, kind: 'white', pocket: 0 });
    expect(find(ev, 'scored')).toMatchObject({ player: 0, id, by: 0, total: n + 1 });
    expect(ev.at(-1)).toEqual({ t: 'turn', player: 0, extra: true });
    expect(s.players[0].bag.at(-1)).toBe(id);
    expect(s.turn).toBe(0);
    expect(s.phase).toBe('aim');
    expect(s.board.discs[0]).toMatchObject({ on: true, y: BASE_Y[0] });
    expect(s.shotNo).toBe(1);
  });

  it("pocketing the opponent's coin counts for them and ends the turn", () => {
    const p = pot(0, 1);
    const s = scene({
      black: [
        [p.x, p.y],
        [530, 300],
      ],
    });
    const n = s.players[1].bag.length;
    const ev = playShot(s, p.shot);
    expect(find(ev, 'scored')).toMatchObject({ player: 1, by: 0, total: n + 1 });
    expect(ev.at(-1)).toEqual({ t: 'turn', player: 1, extra: false });
    expect(s.players[1].bag).toHaveLength(n + 1);
    expect(s.turn).toBe(1);
    expect(s.turnNo).toBe(1);
    expect(s.board.discs[0]!.y).toBe(BASE_Y[1]);
  });

  it('a miss passes the turn', () => {
    const s = scene();
    const ev = playShot(s, { x: 800, angle: UP, power: 0.2 });
    expect(types(ev)).toEqual(['shotStart', 'turn']);
    expect(s.turn).toBe(1);
    expect(s.players[0].shots).toBe(1);
  });

  it('queen before your first coin goes back to the centre', () => {
    const p = pot(0, 0);
    const s = scene({ queen: [p.x, p.y] });
    // 人类一个子都还没进
    for (const id of s.players[0].bag.splice(0)) s.board.discs[id]!.on = false;
    s.coins = 2;
    const ev = playShot(s, p.shot);
    expect(types(ev)).toContain('queenPocketed');
    expect(find(ev, 'queenReturned')).toEqual({
      t: 'queenReturned',
      x: CENTER,
      y: CENTER,
      why: 'noCoin',
    });
    expect(s.queen).toBe('board');
    expect(s.board.discs[QUEEN_ID]).toMatchObject({ on: true, x: CENTER, y: CENTER });
    expect(s.turn).toBe(1);
  });

  it('queen then cover on the next shot', () => {
    const p = pot(0, 0);
    const s = scene({ queen: [p.x, p.y] });
    let ev = playShot(s, p.shot);
    expect(find(ev, 'queenPocketed')).toMatchObject({ player: 0 });
    expect(ev.at(-1)).toEqual({ t: 'turn', player: 0, extra: true });
    expect(s.queen).toBe('pending');
    expect(mustCover(s)).toBe(true);
    // 下一杆打进自己的子 → 盖后
    const w = whiteIds(s)[0]!;
    put(s.board, w, p.x, p.y);
    ev = playShot(s, p.shot);
    expect(find(ev, 'queenCovered')).toEqual({ t: 'queenCovered', player: 0 });
    expect(s.queen).toBe('covered');
    expect(s.queenBy).toBe(0);
    expect(s.players[0].queen).toBe(true);
    expect(s.turn).toBe(0);
  });

  it('queen and own coin in the same shot is covered at once', () => {
    const p = pot(0, 0);
    const p1 = pot(0, 1);
    const s = scene({
      queen: [p.x, p.y],
      white: [
        [p.x - 30, p.y - 60],
        [p1.x, p1.y],
      ],
    });
    const ev = playShot(s, { ...p.shot, power: 0.62 });
    expect(types(ev)).toContain('queenPocketed');
    expect(types(ev)).toContain('queenCovered');
    expect(s.queen).toBe('covered');
  });

  it('uncovered queen returns to the centre and the turn passes', () => {
    const p = pot(0, 0);
    const s = scene({ queen: [p.x, p.y] });
    playShot(s, p.shot);
    expect(s.queen).toBe('pending');
    const ev = playShot(s, { x: 500, angle: UP + 0.6, power: 0.2 });
    expect(find(ev, 'queenReturned')).toMatchObject({ why: 'uncovered', x: CENTER, y: CENTER });
    expect(s.queen).toBe('board');
    expect(s.queenBy).toBe(null);
    expect(s.board.discs[QUEEN_ID]!.on).toBe(true);
    expect(s.turn).toBe(1);
  });

  it('striker foul: pocketed own coin comes back plus one penalty coin, turn ends', () => {
    const p = pot(0, 0);
    const s = scene({
      white: [
        [p.x, p.y],
        [530, 700],
      ],
    });
    const n = s.players[0].bag.length;
    const id = whiteIds(s)[0]!;
    // 大力：子和母子一起进洞
    const ev = playShot(s, { ...p.shot, power: 1 });
    expect(find(ev, 'foul')).toEqual({ t: 'foul', player: 0, reason: 'striker' });
    const back = ev.filter((e) => e.t === 'coinReturned');
    expect(back).toHaveLength(2);
    expect(back[0]).toMatchObject({ id, player: 0, why: 'foul' });
    expect(back[1]).toMatchObject({ player: 0, why: 'penalty' });
    expect(types(ev)).not.toContain('scored');
    expect(s.players[0].bag).toHaveLength(n - 1);
    expect(s.players[0].fouls).toBe(1);
    expect(coinsLeft(s, 0)).toBe(3);
    expect(s.turn).toBe(1);
    // 摆回的子互不重叠，其中一个在正中附近（皇后占着正中）
    const ds = s.board.discs.filter((d) => d.on && d.id !== 0);
    for (let a = 0; a < ds.length; a++)
      for (let c = a + 1; c < ds.length; c++)
        expect(Math.hypot(ds[a]!.x - ds[c]!.x, ds[a]!.y - ds[c]!.y)).toBeGreaterThan(2 * COIN_R);
    expect(Math.hypot(s.board.discs[id]!.x - CENTER, s.board.discs[id]!.y - CENTER)).toBeLessThan(
      4 * COIN_R,
    );
  });

  it('striker foul with nothing to return records a due, paid by the next coin', () => {
    const p = pot(0, 0);
    const s = scene({ white: [[530, 700]] });
    for (const id of s.players[0].bag.splice(0)) s.board.discs[id]!.on = false;
    s.coins = 1 + 3;
    // 另外再放 3 个白子在台上，保持“台上 + bag = coins”
    const spare = s.board.discs.filter((d) => d.kind === 'white' && !d.on).slice(0, 3);
    spare.forEach((d, i) => put(s.board, d.id, 450 + i * 60, 600));
    let ev = playShot(s, { x: p.shot.x, angle: p.shot.angle, power: 1 });
    expect(find(ev, 'foul')).toMatchObject({ reason: 'striker' });
    expect(find(ev, 'due')).toEqual({ t: 'due', player: 0, count: 1 });
    expect(s.players[0].due).toBe(1);
    expect(s.turn).toBe(1);
    // 轮回人类，打进一个子：拿去还欠子
    s.turn = 0;
    placeStriker(s, CENTER);
    const w = whiteIds(s)[0]!;
    put(s.board, w, p.x, p.y);
    ev = playShot(s, p.shot);
    expect(find(ev, 'scored')).toMatchObject({ player: 0, id: w });
    expect(find(ev, 'coinReturned')).toMatchObject({ id: w, why: 'due' });
    expect(s.players[0].due).toBe(0);
    expect(s.players[0].bag).toHaveLength(0);
    expect(s.board.discs[w]!.on).toBe(true);
    // 子是打进了的，所以仍然连杆
    expect(s.turn).toBe(0);
  });

  it('last coin while the queen is on the board is a foul: coin back + a penalty coin', () => {
    const p = pot(0, 0);
    const s = scene({ white: [[p.x, p.y]] });
    expect(s.players[0].bag).toHaveLength(8);
    const ev = playShot(s, p.shot);
    expect(find(ev, 'foul')).toEqual({ t: 'foul', player: 0, reason: 'lastCoin' });
    const back = ev.filter((e) => e.t === 'coinReturned');
    expect(back.map((e) => e.t === 'coinReturned' && e.why)).toEqual(['lastCoin', 'penalty']);
    expect(s.players[0].bag).toHaveLength(7);
    expect(s.winner).toBe(null);
    expect(s.turn).toBe(1);
    expect(ev.at(-1)).toEqual({ t: 'turn', player: 1, extra: false });
  });

  it('win: last coin with the queen covered ends the match with points', () => {
    const p = pot(0, 0);
    const s = scene({
      white: [[p.x, p.y]],
      black: [
        [530, 300],
        [470, 700],
        [600, 400],
      ],
      queen: { coveredBy: 0 },
    });
    const ev = playShot(s, p.shot);
    expect(ev.at(-1)).toEqual({ t: 'matchEnd', winner: 0, points: 3 + 3, queenBonus: 3 });
    expect(s.phase).toBe('over');
    expect(s.winner).toBe(0);
    expect(s.points).toBe(6);
    // 结束后不能再出手
    expect(shoot(s, p.shot)).toEqual([]);
    // 皇后是对手盖的：没有 +3
    const s2 = scene({ white: [[p.x, p.y]], queen: { coveredBy: 1 } });
    expect(playShot(s2, p.shot).at(-1)).toEqual({
      t: 'matchEnd',
      winner: 0,
      points: 2,
      queenBonus: 0,
    });
  });

  it("pocketing the opponent's last coin: they win if the queen is covered, else it returns", () => {
    const p = pot(0, 1);
    const s = scene({ black: [[p.x, p.y]], queen: { coveredBy: 0 } });
    const ev = playShot(s, p.shot);
    expect(ev.at(-1)).toMatchObject({ t: 'matchEnd', winner: 1, points: 2, queenBonus: 0 });
    const s2 = scene({ black: [[p.x, p.y]] });
    const ev2 = playShot(s2, p.shot);
    expect(find(ev2, 'coinReturned')).toMatchObject({ player: 1, why: 'oppLast' });
    expect(s2.winner).toBe(null);
    expect(s2.players[1].bag).toHaveLength(8);
    expect(s2.turn).toBe(1);
  });

  it('player 1 (top) mirrors the same rules', () => {
    const p = pot(1, 2);
    const s = scene({
      turn: 1,
      black: [
        [p.x, p.y],
        [470, 700],
      ],
    });
    const ev = playShot(s, p.shot);
    expect(find(ev, 'pocket')).toMatchObject({ kind: 'black', pocket: 2 });
    expect(ev.at(-1)).toEqual({ t: 'turn', player: 1, extra: true });
  });

  it('shots are legalised: x on the baseline and free, angle forward, power in range', () => {
    const s = scene({
      white: [
        [500, BASE_Y[0]],
        [530, 700],
      ],
    });
    const f = fixShot(s, { x: 500, angle: 1, power: 7 });
    expect(strikerFree(s.board, 0, f.x)).toBe(true);
    expect(f.angle).toBeCloseTo(-MIN_ANGLE);
    expect(f.power).toBe(1);
    expect(fixShot(s, { x: -100, angle: UP, power: 0 })).toEqual({
      x: BASE_X_MIN,
      angle: UP,
      power: MIN_POWER,
    });
    expect(placeStriker(s, 9999)).toBe(BASE_X_MAX);
    expect(s.board.discs[0]!.x).toBe(BASE_X_MAX);
    const ev = shoot(s, { x: 500, angle: 1, power: 7 });
    expect(ev[0]).toMatchObject({ t: 'shotStart', x: f.x, power: 1 });
    expect(s.phase).toBe('moving');
    // 球还在滚的时候不能再出手 / 摆母子
    expect(shoot(s, { x: 500, angle: UP, power: 0.5 })).toEqual([]);
  });

  it('advance() streams the same events as playShot and resolves on the settling frame', () => {
    const p = pot(0, 0);
    const mk = () =>
      scene({
        white: [
          [p.x, p.y],
          [530, 700],
        ],
      });
    const a = mk();
    const all = playShot(a, p.shot);
    const b = mk();
    const ev = shoot(b, p.shot);
    let frames = 0;
    while (b.phase === 'moving') {
      const more = advance(b, 2);
      if (b.phase === 'moving') expect(more.every((e) => 'step' in e)).toBe(true);
      ev.push(...more);
      frames++;
    }
    expect(ev).toEqual(all);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(frames).toBeGreaterThan(20);
    expect(advance(b)).toEqual([]);
  });
});

describe('items: undo / continue / forfeit', () => {
  it('undoShot restores the state before the human shot, once', () => {
    const s = scene();
    placeStriker(s, 380);
    const before = JSON.stringify({ ...s, undo: null });
    expect(canUndo(s)).toBe(false);
    shoot(s, { x: 380, angle: UP + 0.2, power: 0.9 });
    expect(canUndo(s)).toBe(false); // 还在滚
    while (s.phase === 'moving') advance(s, 8);
    expect(s.turn).toBe(1);
    // AI 也打了一杆之后仍然能撤回到人类出手前
    aiPlay(s);
    expect(canUndo(s)).toBe(true);
    expect(undoShot(s)).toBe(true);
    expect(JSON.stringify({ ...s, undo: null, undos: 0 })).toBe(before);
    expect(s.undos).toBe(1);
    expect(s.turn).toBe(0);
    expect(s.phase).toBe('aim');
    expect(undoShot(s)).toBe(false);
  });

  it('AI shots do not create undo snapshots', () => {
    const s = scene({ turn: 1 });
    aiPlay(s);
    expect(s.undo).toBe(null);
    expect(canUndo(s)).toBe(false);
  });

  it('continueMatch after a loss returns the AI last coin and gives the human the turn', () => {
    const p = pot(1, 2);
    const s = scene({ turn: 1, black: [[p.x, p.y]], queen: { coveredBy: 1 } });
    expect(canContinue(s)).toBe(false);
    const end = playShot(s, p.shot);
    expect(end.at(-1)).toMatchObject({ t: 'matchEnd', winner: 1, points: 2 + 3 });
    const last = s.players[1].bag.at(-1)!;
    expect(canContinue(s)).toBe(true);
    const ev = continueMatch(s);
    expect(ev).toEqual([
      { t: 'coinReturned', id: last, player: 1, x: CENTER, y: CENTER, why: 'revive' },
      { t: 'turn', player: 0, extra: true },
    ]);
    expect(s.phase).toBe('aim');
    expect(s.winner).toBe(null);
    expect(s.turn).toBe(0);
    expect(s.revives).toBe(1);
    expect(s.players[1].bag).toHaveLength(8);
    expect(s.board.discs[last]!.on).toBe(true);
    expect(s.board.discs[0]).toMatchObject({ on: true, y: BASE_Y[0] });
    expect(continueMatch(s)).toEqual([]);
    // 人类赢了的时候不能“复活”
    const w = pot(0, 0);
    const s2 = scene({ white: [[w.x, w.y]], queen: { coveredBy: 0 } });
    playShot(s2, w.shot);
    expect(canContinue(s2)).toBe(false);
  });

  it('forfeit ends the match for the opponent', () => {
    const s = scene();
    const ev = forfeit(s);
    expect(ev).toEqual([{ t: 'matchEnd', winner: 1, points: 2, queenBonus: 0 }]);
    expect(resultOf(s).won).toBe(false);
    expect(forfeit(s)).toEqual([]);
  });
});

describe('serialization', () => {
  it('JSON round-trip mid-match and mid-shot continues identically', () => {
    const a = createMatch({ seed: 99, mode: 'quick', level: 'hard' });
    const shot = { x: 520, angle: UP - 0.03, power: 0.8 };
    shoot(a, shot);
    advance(a, 30);
    expect(a.phase).toBe('moving');
    const b = JSON.parse(JSON.stringify(a)) as MatchState;
    const run = (s: MatchState) => {
      const ev: GameEvent[] = [];
      while (s.phase === 'moving') ev.push(...advance(s, 2));
      // 再接着各打几杆（AI 用局面种子，所以也一样）
      for (let i = 0; i < 6 && s.phase !== 'over'; i++) ev.push(...aiPlay(s).events);
      return ev;
    };
    const ea = run(a);
    const eb = run(b);
    expect(eb).toEqual(ea);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });
});

// ---------- AI ----------

describe('ai', () => {
  it('returns legal shots at every level and does not touch the state', () => {
    for (const mode of ['classic', 'quick'] as const)
      for (const level of AI_LEVELS)
        for (const turn of [0, 1] as const) {
          const s = createMatch({ seed: 5, mode, first: turn, level });
          const before = JSON.stringify(s);
          const c = chooseShot(s, level);
          expect(JSON.stringify(s)).toBe(before);
          expect(c.shot.x).toBeGreaterThanOrEqual(BASE_X_MIN);
          expect(c.shot.x).toBeLessThanOrEqual(BASE_X_MAX);
          expect(strikerFree(s.board, turn, c.shot.x)).toBe(true);
          expect(c.shot.power).toBeGreaterThanOrEqual(MIN_POWER);
          expect(c.shot.power).toBeLessThanOrEqual(1);
          expect(clampAngle(turn, c.shot.angle)).toBeCloseTo(c.shot.angle, 10);
          expect(Math.sin(c.shot.angle) * (turn === 0 ? -1 : 1)).toBeGreaterThan(0);
          expect(fixShot(s, c.shot)).toEqual(c.shot);
          expect(c.sims).toBeGreaterThan(0);
        }
  });

  it('is deterministic per seed and respects the simulation budget', () => {
    const mk = (seed: number) => {
      const s = createMatch({ seed, level: 'hard', first: 1 });
      playShot(s, { x: 500, angle: Math.PI / 2, power: 0.9 }, true);
      s.turn = 1;
      placeStriker(s, CENTER);
      return s;
    };
    for (const level of AI_LEVELS) {
      expect(chooseShot(mk(3), level)).toEqual(chooseShot(mk(3), level));
    }
    const a = chooseShot(mk(3), 'normal');
    const b = chooseShot(mk(4), 'normal');
    const c = chooseShot(mk(3), 'normal', { seed: 12345 });
    // 同一局面、不同种子：瞄的可能是同一杆，但手抖不一样
    expect(a.shot).not.toEqual(b.shot);
    expect(a.shot).not.toEqual(c.shot);
    expect(
      chooseShot(mk(3), 'ustad', { maxSims: 5, params: { robust: 0 } }).sims,
    ).toBeLessThanOrEqual(5);
    expect(chooseShot(mk(3), 'ustad', { maxMs: 0 }).sims).toBe(1);
  });

  it('takes an open pot and avoids the last-coin trap', () => {
    const p = pot(1, 2);
    const s = scene({
      turn: 1,
      black: [
        [p.x, p.y],
        [470, 700],
      ],
      queen: { coveredBy: 0 },
    });
    const c = chooseShot(s, 'ustad', { noise: false });
    expect(c.value).toBeGreaterThan(5);
    const n = s.players[1].bag.length;
    playShot(s, c.shot);
    expect(s.players[1].bag.length).toBeGreaterThan(n);
    // 只剩最后一子、皇后还在台上：应该去打皇后，而不是把最后一子打进去犯规
    const t = scene({ turn: 1, black: [[p.x, p.y]], queen: [500, 500] });
    const h = chooseShot(t, 'ustad', { noise: false });
    expect(h.target).toBe(QUEEN_ID);
    playShot(t, h.shot);
    expect(t.players[1].fouls).toBe(0);
  });

  it('hintShot gives the human a noiseless suggestion', () => {
    const p = pot(0, 0);
    const s = scene({
      white: [
        [p.x, p.y],
        [530, 700],
      ],
    });
    const h = hintShot(s);
    expect(h.shot).toEqual(h.ideal);
    expect(h.blundered).toBe(false);
    playShot(s, h.shot);
    expect(s.turn).toBe(0);
  });

  it('AI vs AI matches finish, coins are conserved, stronger level wins more', () => {
    let strong = 0;
    const n = 12;
    for (let i = 0; i < n; i++) {
      const swap = i % 2 === 1;
      const s = createMatch({
        mode: 'quick',
        seed: 500 + i * 31,
        first: ((i >> 1) % 2) as 0 | 1,
        seats: [
          { kind: 'ai', level: swap ? 'easy' : 'ustad' },
          { kind: 'ai', level: swap ? 'ustad' : 'easy' },
        ],
      });
      while (s.phase !== 'over') {
        const c = aiPlay(s).choice;
        expect(c.sims).toBeLessThanOrEqual(140);
        expect(s.shotNo).toBeLessThan(400);
        for (const pl of [0, 1] as const) {
          const on = s.board.discs.filter((d) => d.on && d.kind === s.players[pl].color).length;
          expect(on + s.players[pl].bag.length).toBe(s.coins);
        }
        const q = s.board.discs[QUEEN_ID]!.on;
        expect(q).toBe(s.queen === 'board');
      }
      expect(s.queen).toBe('covered');
      expect(s.points).toBeGreaterThanOrEqual(1);
      expect(s.points).toBeLessThanOrEqual(5 + 3);
      if ((s.winner === 0) !== swap) strong++;
    }
    expect(strong).toBeGreaterThanOrEqual(9);
  });
});

// ---------- 生涯 ----------

describe('difficulty picker', () => {
  it('defaults follow the rank ladder and low/mid/high map to rival levels', () => {
    for (let r = 0; r < RANKS.length; r++)
      expect(rivalFor(r)).toBe(rivalForRank(r) === 'hard' ? 'ustad' : rivalForRank(r));
    expect(rivalFor(0, 'low')).toBe('easy');
    expect(rivalFor(11, 'low')).toBe('easy');
    expect(rivalFor(0, 'mid')).toBe('normal');
    expect(rivalFor(0, 'high')).toBe('ustad');
    expect(rivalFor(11, 'high')).toBe('ustad');
    expect(defaultDifficulty(0)).toBe('low');
    expect(defaultDifficulty(4)).toBe('mid');
    expect(defaultDifficulty(8)).toBe('high');
  });
});

describe('solo options', () => {
  it('hard rival never eases off when ahead; low and mid still adapt', () => {
    expect(soloOpts('ustad', 5).lead).toBeUndefined();
    expect(soloOpts('easy', 5).lead).toBe(5);
    expect(soloOpts('normal', -2).lead).toBe(-2);
    expect(soloOpts('ustad', 0).params!.angleNoise!).toBeLessThan(AI_PARAMS.ustad.angleNoise);
  });
  it('friends-battle bot params (AI_PARAMS.normal) are untouched', () => {
    expect(AI_PARAMS.normal).toMatchObject({
      maxSims: 24,
      angleNoise: 0.024,
      powerNoise: 0.12,
      xNoise: 3,
      blunder: 0.15,
    });
  });
});

describe('ai lead (score-aware aim)', () => {
  it('lead 0 aims exactly like no lead; a lead changes only the noise', () => {
    const s = createMatch({ mode: 'quick', seed: 4242, level: 'easy', first: 1 });
    const a = chooseShot(s, 'easy', { seed: 3 });
    const b = chooseShot(s, 'easy', { seed: 3, lead: 0 });
    expect(b.shot).toEqual(a.shot);
    const ahead = chooseShot(s, 'easy', { seed: 3, lead: 4 });
    expect(ahead.ideal).toEqual(a.ideal);
    expect(ahead.shot).not.toEqual(a.shot);
  });

  it('a rival that is ahead misses more than one that is behind', () => {
    let errAhead = 0;
    let errBehind = 0;
    for (let i = 0; i < 40; i++) {
      const s = createMatch({ mode: 'quick', seed: 900 + i, level: 'normal', first: 1 });
      const up = chooseShot(s, 'normal', { seed: i, lead: 4 });
      const down = chooseShot(s, 'normal', { seed: i, lead: -4 });
      errAhead += Math.abs(up.shot.angle - up.ideal.angle);
      errBehind += Math.abs(down.shot.angle - down.ideal.angle);
    }
    expect(errAhead).toBeGreaterThan(errBehind);
  });
});

describe('career', () => {
  it('12 ranks with increasing thresholds and rivals that never get easier', () => {
    expect(RANKS).toHaveLength(12);
    expect(RANKS[0]).toMatchObject({ id: 0, trophies: 0, rival: 'easy' });
    expect(RANKS[11]).toMatchObject({ name: 'Carrom Ustad', rival: 'ustad' });
    for (let i = 1; i < RANKS.length; i++) {
      expect(RANKS[i]!.id).toBe(i);
      expect(RANKS[i]!.trophies).toBeGreaterThan(RANKS[i - 1]!.trophies);
      expect(AI_LEVELS.indexOf(RANKS[i]!.rival)).toBeGreaterThanOrEqual(
        AI_LEVELS.indexOf(RANKS[i - 1]!.rival),
      );
    }
    expect(new Set(RANKS.map((r) => r.name)).size).toBe(12);
    expect(rankOf(0).id).toBe(0);
    expect(rankOf(99).id).toBe(1);
    expect(rankOf(100).id).toBe(2);
    expect(rankOf(1e9).id).toBe(11);
    expect(rankLevel(0)).toBe(1);
    expect(rankLevel(5000)).toBe(12);
    expect(rivalForRank(-3)).toBe('easy');
    expect(rivalForRank(99)).toBe('ustad');
    expect(rankProgress(70)).toMatchObject({ t: 0.5 });
    expect(rankProgress(99999)).toMatchObject({ next: null, t: 1 });
  });

  it('trophies: rank up on wins, down on losses, no loss in the first two ranks', () => {
    expect(trophyDelta(0, true, 'easy')).toBe(20);
    expect(trophyDelta(9, true, 'ustad')).toBe(32);
    expect(trophyDelta(0, false, 'easy')).toBe(0);
    expect(trophyDelta(1, false, 'easy')).toBe(0);
    expect(trophyDelta(2, false, 'easy')).toBe(-14);
    expect(trophyDelta(11, false, 'ustad')).toBeLessThan(trophyDelta(6, false, 'ustad'));
    expect(trophyDelta(3, true, 'normal', 'quick')).toBeLessThan(trophyDelta(3, true, 'normal'));
    const win = {
      won: true,
      mode: 'classic',
      rival: 'easy',
      coins: 9,
      queen: true,
      points: 7,
      fouls: 0,
      shots: 20,
    } as const;
    const lose = { ...win, won: false, coins: 3, queen: false, points: 0 };
    let save = newSave();
    const r1 = applyResult(save, win);
    expect(r1.trophyDelta).toBe(20);
    expect(r1.promoted).toBe(false);
    const r2 = applyResult(r1.save, win);
    expect(r2.save.trophies).toBe(40);
    expect(r2.promoted).toBe(true);
    expect(r2.rankAfter.id).toBe(1);
    expect(r2.save).toMatchObject({ matches: 2, wins: 2, winStreak: 2, coins: 18, queens: 2 });
    save = { ...newSave(), trophies: 105, bestTrophies: 105, winStreak: 3, bestStreak: 3 };
    const r3 = applyResult(save, lose);
    expect(r3.trophyDelta).toBe(-14);
    expect(r3.demoted).toBe(true);
    expect(r3.rankAfter.id).toBe(1);
    expect(r3.save).toMatchObject({ trophies: 91, bestTrophies: 105, winStreak: 0, bestStreak: 3 });
    expect(applyResult(save, lose, false).trophyDelta).toBe(0);
    expect(
      applyResult({ ...newSave(), trophies: 5 }, { ...lose, rival: 'ustad' }).save.trophies,
    ).toBe(5);
    // 入参不被修改
    expect(save.trophies).toBe(105);
  });

  it('match score follows the formula and is bounded by 3000', () => {
    expect(matchScore({ won: false, coins: 0, queen: false, points: 0 })).toBe(0);
    expect(matchScore({ won: false, coins: 4, queen: true, points: 0 })).toBe(700);
    expect(matchScore({ won: true, coins: 9, queen: true, points: 12 }, 0)).toBe(2180);
    expect(matchScore({ won: true, coins: 9, queen: true, points: 12 }, 11)).toBe(MAX_MATCH_SCORE);
    expect(matchScore({ won: true, coins: 5, queen: true, points: 8 }, 11)).toBe(2511);
    expect(matchScore({ won: true, coins: 999, queen: true, points: 1e9 }, 999)).toBe(3000);
    expect(matchScore({ won: true, coins: -5, queen: false, points: -1 }, -4)).toBe(500);
    for (let rank = 0; rank < 12; rank++)
      for (let coins = 0; coins <= 9; coins++)
        for (const won of [true, false]) {
          const v = matchScore({ won, coins, queen: won, points: won ? 12 : 0 }, rank);
          expect(Number.isInteger(v) && v >= 0 && v <= MAX_MATCH_SCORE).toBe(true);
        }
  });

  it('resultOf reads a finished match', () => {
    const p = pot(0, 0);
    const s = scene({ white: [[p.x, p.y]], queen: { coveredBy: 0 } });
    s.players[1].level = 'hard';
    playShot(s, p.shot);
    const r = resultOf(s);
    expect(r).toMatchObject({
      won: true,
      mode: 'classic',
      rival: 'hard',
      coins: 9,
      queen: true,
      points: 5,
      shots: 1,
    });
    expect(resultOf(s, 1)).toMatchObject({ won: false, points: 0, queen: false });
    expect(applyResult(newSave(), r).score).toBe(matchScore(r, 0));
    expect(matchScore(r, 0)).toBe(900 + 300 + 500 + 200);
  });
});
