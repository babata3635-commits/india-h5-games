import { describe, expect, it } from 'vitest';
import {
  CENTER,
  HOME,
  HOME_COLS,
  SAFE,
  START_CELLS,
  TRACK,
  YARD,
  YARD_RECTS,
  absCell,
  cellOf,
  isSafe,
  stackOffsets,
} from '../src/logic/board';
import {
  type GameEvent,
  type MatchState,
  applyShield,
  createMatch,
  current,
  isForfeit,
  legalMoves,
  move,
  passTurn,
  placements,
  playerOf,
  revivable,
  revive,
  roll,
  setDie,
  stacks,
} from '../src/logic/rules';
import { AI_LEVELS, aiStep, captureRisk, chooseMove } from '../src/logic/ai';
import {
  MAX_MATCH_SCORE,
  RANKS,
  applyResult,
  matchScore,
  newSave,
  rankOf,
  resultOf,
  seatsForRank,
  trophyDelta,
} from '../src/logic/career';

const duo = (over: Partial<Parameters<typeof createMatch>[0]> = {}): MatchState =>
  createMatch({
    seats: [
      { color: 0, kind: 'human' },
      { color: 2, kind: 'ai', level: 'normal' },
    ],
    tokens: 4,
    seed: 1,
    ...over,
  });
const quad = (): MatchState =>
  createMatch({
    seats: [0, 1, 2, 3].map((color) => ({ color, kind: 'ai' as const })),
    tokens: 4,
    seed: 1,
  });
/** 摆子：place(s, {0: [5,-1,-1,-1], 2: [...]}) */
function place(s: MatchState, pos: Record<number, number[]>): MatchState {
  for (const [c, list] of Object.entries(pos)) playerOf(s, Number(c)).pos = [...list];
  return s;
}
const types = (ev: GameEvent[]) => ev.map((e) => e.t);
const last = (ev: GameEvent[]) => ev[ev.length - 1]!;

describe('board geometry', () => {
  it('has 52 unique track cells, each adjacent to the next, closing the loop', () => {
    expect(TRACK).toHaveLength(52);
    expect(new Set(TRACK.map((p) => `${p.x},${p.y}`)).size).toBe(52);
    for (let i = 0; i < 52; i++) {
      const a = TRACK[i]!;
      const b = TRACK[(i + 1) % 52]!;
      const dx = Math.abs(a.x - b.x);
      const dy = Math.abs(a.y - b.y);
      expect(Math.max(dx, dy)).toBe(1); // 相邻（拐角处是斜向一格）
      expect(a.x).toBeGreaterThan(0);
      expect(a.x).toBeLessThan(15);
      expect((a.x * 2) % 2).toBe(1); // 格中心
    }
  });
  it('puts starts and stars where a standard board has them', () => {
    expect(TRACK[0]).toEqual({ x: 6.5, y: 13.5 });
    expect(TRACK[13]).toEqual({ x: 1.5, y: 6.5 });
    expect(TRACK[26]).toEqual({ x: 8.5, y: 1.5 });
    expect(TRACK[39]).toEqual({ x: 13.5, y: 8.5 });
    expect(TRACK[8]).toEqual({ x: 2.5, y: 8.5 });
    expect(SAFE.size).toBe(8);
    for (const c of START_CELLS) expect(SAFE.has(c)).toBe(true);
    expect(isSafe(1, 8)).toBe(true);
    expect(isSafe(1, 9)).toBe(false);
    expect(isSafe(1, 53)).toBe(true);
  });
  it('home columns continue from progress 50 straight to the centre', () => {
    for (let c = 0; c < 4; c++) {
      const col = HOME_COLS[c]!;
      expect(col).toHaveLength(5);
      let prev = cellOf(c, 50);
      for (const p of col) {
        expect(Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y)).toBe(1);
        expect(TRACK.some((t) => t.x === p.x && t.y === p.y)).toBe(false);
        prev = p;
      }
      const end = col[4]!;
      expect(Math.abs(end.x - CENTER.x) + Math.abs(end.y - CENTER.y)).toBe(2);
      const home = cellOf(c, HOME, 1);
      expect(Math.hypot(home.x - CENTER.x, home.y - CENTER.y)).toBeLessThan(1.5);
    }
    expect(new Set(HOME_COLS.flat().map((p) => `${p.x},${p.y}`)).size).toBe(20);
  });
  it('yard spots sit inside the colour yard, distinct per token', () => {
    for (let c = 0; c < 4; c++) {
      const r = YARD_RECTS[c]!;
      const spots = [0, 1, 2, 3].map((t) => cellOf(c, YARD, t));
      expect(new Set(spots.map((p) => `${p.x},${p.y}`)).size).toBe(4);
      for (const p of spots) {
        expect(p.x).toBeGreaterThan(r.x + 1);
        expect(p.x).toBeLessThan(r.x + 5);
        expect(p.y).toBeGreaterThan(r.y + 1);
        expect(p.y).toBeLessThan(r.y + 5);
      }
    }
  });
  it('absCell maps relative progress onto the shared loop', () => {
    expect(absCell(0, 0)).toBe(0);
    expect(absCell(2, 0)).toBe(26);
    expect(absCell(3, 20)).toBe(7);
    expect(absCell(1, 50)).toBe(11);
    expect(absCell(1, 51)).toBeNull();
    expect(absCell(1, -1)).toBeNull();
    expect(cellOf(3, 20)).toEqual(TRACK[7]);
  });
  it('stackOffsets returns n distinct small offsets', () => {
    for (let n = 1; n <= 8; n++) {
      const o = stackOffsets(n);
      expect(o).toHaveLength(n);
      expect(new Set(o.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)).size).toBe(n);
      for (const p of o) expect(Math.hypot(p.x, p.y)).toBeLessThan(0.4);
    }
  });
});

describe('rolling and leaving the yard', () => {
  it('only a 6 leaves the yard', () => {
    for (let d = 1; d <= 5; d++) {
      const s = duo();
      setDie(s, d);
      expect(legalMoves(s)).toEqual([]);
      expect(() => move(s, 0)).toThrow();
      expect(types(passTurn(s))).toEqual(['pass']);
      expect(current(s).color).toBe(2);
    }
    const s = duo();
    setDie(s, 6);
    expect(legalMoves(s)).toEqual([0, 1, 2, 3]);
    const ev = move(s, 2);
    expect(ev[0]).toEqual({
      t: 'move',
      color: 0,
      token: 2,
      from: -1,
      to: 0,
      path: [0],
      exit: true,
    });
    expect(last(ev)).toEqual({ t: 'extra', color: 0, why: 'six' });
    expect(s.players[0]!.pos).toEqual([-1, -1, 0, -1]);
    expect(s.phase).toBe('roll');
    expect(current(s).color).toBe(0);
  });
  it('roll gives 1..6, roughly uniform, and requires the right phase', () => {
    const s = duo({ mercySix: false });
    const n = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 6000; i++) {
      const d = roll(s);
      expect(s.die).toBe(d);
      n[d]!++;
      s.phase = 'roll';
    }
    for (let d = 1; d <= 6; d++) {
      expect(n[d]).toBeGreaterThan(850);
      expect(n[d]).toBeLessThan(1150);
    }
    const t = duo();
    expect(() => move(t, 0)).toThrow();
    expect(() => passTurn(t)).toThrow();
  });
  it('steps cell by cell in the move event', () => {
    const s = place(duo(), { 0: [10, -1, -1, -1] });
    setDie(s, 4);
    const ev = move(s, 0);
    expect(ev[0]).toMatchObject({
      t: 'move',
      from: 10,
      to: 14,
      path: [11, 12, 13, 14],
      exit: false,
    });
    expect(last(ev)).toEqual({ t: 'pass', color: 0, next: 2, why: 'moved' });
  });
  it('a 6 with no legal move still grants the extra roll', () => {
    const s = place(duo(), { 0: [54, 56, 56, 56] });
    setDie(s, 6);
    expect(legalMoves(s)).toEqual([]);
    expect(types(passTurn(s))).toEqual(['extra']);
    expect(current(s).color).toBe(0);
  });
  it('reroll replaces the value and does not count toward the six streak', () => {
    const s = place(duo(), { 0: [3, -1, -1, -1] });
    setDie(s, 6);
    move(s, 0);
    setDie(s, 6);
    move(s, 0);
    expect(s.streak).toBe(2);
    setDie(s, 6); // 第三个 6
    expect(isForfeit(s)).toBe(true);
    expect(legalMoves(s)).toEqual([]);
    setDie(s, 3); // 重掷成 3：照常走
    expect(isForfeit(s)).toBe(false);
    expect(legalMoves(s)).toEqual([0]);
    const before = s.rollNo;
    const t = duo();
    roll(t);
    roll(t);
    expect(t.rollNo).toBe(2);
    expect(t.phase).toBe('move');
    expect(before).toBe(0);
  });
});

describe('home', () => {
  it('needs the exact roll', () => {
    const s = place(duo(), { 0: [53, -1, -1, -1] });
    setDie(s, 4);
    expect(legalMoves(s)).toEqual([]);
    passTurn(s);
    setDie(s, 1);
    passTurn(s);
    setDie(s, 3);
    expect(legalMoves(s)).toEqual([0]);
    const ev = move(s, 0);
    expect(types(ev)).toEqual(['move', 'home', 'extra']);
    expect(ev[1]).toMatchObject({ homeCount: 1 });
    expect(last(ev)).toEqual({ t: 'extra', color: 0, why: 'home' });
    setDie(s, 2);
    expect(legalMoves(s)).toEqual([]); // 到家的子不能再动
  });
  it('emits enterColumn when turning off the loop', () => {
    const s = place(duo(), { 0: [49, -1, -1, -1] });
    setDie(s, 3);
    expect(types(move(s, 0))).toEqual(['move', 'enterColumn', 'pass']);
    expect(s.players[0]!.pos[0]).toBe(52);
  });
  it('the home column is private: opponents walk past its entrance and never capture there', () => {
    // 红方两子在直道里（其余已到家），黄方从 abs 49 一路走过红方入口 abs 50/51/0
    const s = place(duo({ first: 2 }), { 0: [52, 55, 56, 56], 2: [23, -1, -1, -1] });
    for (let i = 0; i < 4; i++) {
      setDie(s, 5);
      const ev = move(s, 0); // 黄
      expect(types(ev)).toEqual(['move', 'pass']);
      expect(absCell(2, playerOf(s, 2).pos[0]!)).toBe((49 + 5 * (i + 1)) % 52);
      setDie(s, 5); // 红：52+5、55+5 都超过 56
      expect(legalMoves(s)).toEqual([]);
      passTurn(s);
    }
    expect(playerOf(s, 0).pos).toEqual([52, 55, 56, 56]);
    expect(
      stacks(s)
        .map((g) => g.key)
        .sort(),
    ).toEqual(['h0_52', 'h0_55', 't17']);
    // 任何颜色的任何 progress：>50 就没有绝对格
    for (let c = 0; c < 4; c++) for (let p = 51; p <= 56; p++) expect(absCell(c, p)).toBeNull();
  });
  it('wins as soon as every token is home', () => {
    const s = place(duo(), { 0: [55, 56, 56, 56], 2: [30, 51, -1, -1] });
    setDie(s, 1);
    const ev = move(s, 0);
    expect(types(ev)).toEqual(['move', 'home', 'win']);
    expect(s.phase).toBe('over');
    expect(s.winner).toBe(0);
    expect(() => roll(s)).toThrow();
    const pl = placements(s);
    expect(pl.map((p) => [p.color, p.place])).toEqual([
      [0, 1],
      [2, 2],
    ]);
    expect(pl[1]!.progress).toBe(31 + 52);
  });
  it('ranks the rest by tokens home then progress', () => {
    const s = place(quad(), {
      0: [56, 56, 56, 56],
      1: [10, 10, -1, -1],
      2: [56, -1, -1, -1],
      3: [40, 40, 40, 40],
    });
    s.winner = 0;
    s.phase = 'over';
    expect(placements(s).map((p) => p.color)).toEqual([0, 2, 3, 1]);
  });
});

describe('triple six', () => {
  it('forfeits the third six and passes the turn', () => {
    const s = duo();
    setDie(s, 6);
    move(s, 0);
    setDie(s, 6);
    move(s, 0);
    const pos = [...s.players[0]!.pos];
    setDie(s, 6);
    expect(legalMoves(s)).toEqual([]);
    expect(() => move(s, 0)).toThrow();
    const ev = passTurn(s);
    expect(types(ev)).toEqual(['tripleSix', 'pass']);
    expect(last(ev)).toMatchObject({ why: 'tripleSix', next: 2 });
    expect(s.players[0]!.pos).toEqual(pos);
    expect(s.streak).toBe(0);
  });
  it('a non-six in between resets the streak', () => {
    const s = place(duo(), { 0: [0, 55, -1, -1] });
    setDie(s, 6);
    move(s, 0);
    setDie(s, 6);
    move(s, 0);
    setDie(s, 1);
    expect(types(move(s, 1))).toContain('home'); // 到家 → 额外掷骰，streak 清零
    expect(s.streak).toBe(0);
    setDie(s, 6);
    expect(legalMoves(s).length).toBeGreaterThan(0);
  });
});

describe('capture and safe cells', () => {
  it('captures on a normal cell, sends the victim to the yard and grants an extra roll', () => {
    // 红 progress 30 = abs 30；黄 progress 4 = abs 30
    const s = place(duo(), { 0: [27, -1, -1, -1], 2: [4, -1, -1, -1] });
    setDie(s, 3);
    const ev = move(s, 0);
    expect(types(ev)).toEqual(['move', 'capture', 'extra']);
    expect(ev[1]).toEqual({
      t: 'capture',
      color: 0,
      token: 0,
      victim: 2,
      victimToken: 0,
      progress: 4,
    });
    expect(last(ev)).toEqual({ t: 'extra', color: 0, why: 'capture' });
    expect(playerOf(s, 2).pos[0]).toBe(YARD);
    expect(playerOf(s, 0).captures).toBe(1);
    expect(playerOf(s, 2).lost).toBe(1);
    expect(current(s).color).toBe(0);
  });
  it('does not capture on a star or a start cell', () => {
    // abs 34 = 黄星格（黄 progress 8）；红 progress 34
    const s = place(duo(), { 0: [31, 24, -1, -1], 2: [8, 0, -1, -1] });
    setDie(s, 3);
    expect(types(move(s, 0))).toEqual(['move', 'pass']);
    expect(playerOf(s, 2).pos).toEqual([8, 0, -1, -1]);
    setDie(s, 1);
    move(s, 0); // 黄随便走一步
    setDie(s, 2); // 红 24 → 26 = 黄起点
    expect(types(move(s, 1))).toEqual(['move', 'pass']);
    expect(playerOf(s, 2).pos[1]).toBe(0);
    expect(stacks(s).find((g) => g.key === 't26')!.tokens).toHaveLength(2);
  });
  it('passing over an opponent does nothing', () => {
    const s = place(duo(), { 0: [27, -1, -1, -1], 2: [4, -1, -1, -1] });
    setDie(s, 5);
    expect(types(move(s, 0))).toEqual(['move', 'pass']);
    expect(playerOf(s, 2).pos[0]).toBe(4);
  });
});

describe('jodi', () => {
  it('blocks landing but not passing, and reports the jodi when formed', () => {
    const s = place(duo(), { 0: [27, 20, -1, -1], 2: [4, 4, 1, -1] });
    setDie(s, 3);
    expect(legalMoves(s)).toEqual([1]); // 27+3 落在黄 jodi 上：非法
    expect(() => move(s, 0)).toThrow();
    setDie(s, 5);
    expect(legalMoves(s)).toEqual([0, 1]); // 越过可以
    move(s, 0);
    setDie(s, 3); // 黄 1 → 4：三子同格
    const ev = move(s, 2);
    expect(ev[1]).toEqual({ t: 'jodi', color: 2, progress: 4, count: 3 });
  });
  it('with jodiBlock off a stack is captured wholesale', () => {
    const s = place(duo({ jodiBlock: false }), { 0: [27, -1, -1, -1], 2: [4, 4, -1, -1] });
    setDie(s, 3);
    const ev = move(s, 0);
    expect(types(ev)).toEqual(['move', 'capture', 'capture', 'extra']);
    expect(playerOf(s, 2).pos).toEqual([-1, -1, -1, -1]);
    expect(playerOf(s, 0).captures).toBe(2);
  });
  it('a jodi on a safe cell does not block (nobody gets locked in their yard)', () => {
    // 黄两子停在红起点 abs 0 = 黄 progress 26
    const s = place(duo(), { 0: [-1, -1, -1, -1], 2: [26, 26, -1, -1] });
    setDie(s, 6);
    expect(legalMoves(s)).toEqual([0, 1, 2, 3]);
    expect(types(move(s, 0))).toEqual(['move', 'extra']);
    expect(playerOf(s, 2).pos).toEqual([26, 26, -1, -1]);
  });
});

describe('shield', () => {
  it('protects from capture; the attacker lands without an extra roll', () => {
    const s = place(duo(), { 0: [27, -1, -1, -1], 2: [4, -1, -1, -1] });
    expect(applyShield(s, 2, 0)).toBe(true);
    expect(applyShield(s, 2, 1)).toBe(false); // 营地里的不需要
    setDie(s, 3);
    expect(types(move(s, 0))).toEqual(['move', 'pass']);
    expect(playerOf(s, 2).pos[0]).toBe(4);
    expect(playerOf(s, 0).pos[0]).toBe(30);
  });
  it("lasts for the owner's next 3 turns", () => {
    const s = place(duo(), { 0: [10, -1, -1, -1], 2: [10, -1, -1, -1] });
    applyShield(s, 0, 0);
    const seen: number[] = [];
    let ended = false;
    for (let i = 0; i < 6; i++) {
      setDie(s, 1);
      const ev = move(s, 0);
      if (ev.some((e) => e.t === 'shieldEnd' && e.color === 0)) ended = true;
      if (current(s).color === 0) seen.push(playerOf(s, 0).shield[0]!);
    }
    expect(seen).toEqual([2, 1, 0]);
    expect(ended).toBe(true);
  });
  it('an extra roll does not burn shield time', () => {
    const s = place(duo(), { 0: [10, -1, -1, -1] });
    applyShield(s, 0, 0);
    setDie(s, 6);
    move(s, 0);
    expect(playerOf(s, 0).shield[0]).toBe(3);
  });
});

describe('revive', () => {
  it('puts the captured token back; the capturer keeps the extra roll', () => {
    const s = place(duo({ first: 2 }), { 0: [30, -1, -1, -1], 2: [1, -1, -1, -1] });
    setDie(s, 3);
    const ev = move(s, 0);
    const cap = ev.find((e) => e.t === 'capture')!;
    expect(cap).toMatchObject({ victim: 0, victimToken: 0, progress: 30 });
    expect(revivable(s, 0)).toEqual([{ by: 2, byToken: 0, color: 0, token: 0, progress: 30 }]);
    expect(revive(s, 0, 0, 29)).toBe(false); // progress 对不上
    expect(revive(s, 0, 1)).toBe(false); // 这个子没被吃
    expect(revive(s, 0, 0, 30)).toBe(true);
    expect(playerOf(s, 0).pos[0]).toBe(30);
    expect(playerOf(s, 0).lost).toBe(0);
    expect(revive(s, 0, 0, 30)).toBe(false); // 只能一次
    expect(current(s).color).toBe(2);
    expect(s.phase).toBe('roll');
    expect(stacks(s).find((g) => g.key === 't30')!.tokens).toHaveLength(2);
  });
  it('expires once the next roll happens', () => {
    const s = place(duo({ first: 2 }), { 0: [30, -1, -1, -1], 2: [1, -1, -1, -1] });
    setDie(s, 3);
    move(s, 0);
    roll(s);
    expect(revivable(s)).toEqual([]);
    expect(revive(s, 0, 0)).toBe(false);
    expect(playerOf(s, 0).pos[0]).toBe(YARD);
  });
});

describe('turn order', () => {
  const order = (s: MatchState, n: number): number[] => {
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      out.push(current(s).color);
      setDie(s, 1);
      passTurn(s);
    }
    return out;
  };
  it('alternates for 2 seats', () => {
    expect(order(duo(), 5)).toEqual([0, 2, 0, 2, 0]);
    expect(order(duo({ first: 2 }), 3)).toEqual([2, 0, 2]);
  });
  it('goes clockwise for 4 seats and for 3 seats', () => {
    expect(order(quad(), 6)).toEqual([0, 1, 2, 3, 0, 1]);
    const s = createMatch({
      seats: [
        { color: 3, kind: 'ai' },
        { color: 0, kind: 'human' },
        { color: 1, kind: 'ai' },
      ],
      tokens: 2,
      seed: 5,
      first: 3,
    });
    expect(order(s, 4)).toEqual([3, 0, 1, 3]);
    expect(s.turnNo).toBe(4);
  });
  it('rejects bad seat lists', () => {
    expect(() =>
      createMatch({ seats: [{ color: 0, kind: 'human' }], tokens: 4, seed: 1 }),
    ).toThrow();
    expect(() =>
      createMatch({
        seats: [
          { color: 0, kind: 'human' },
          { color: 0, kind: 'ai' },
        ],
        tokens: 4,
        seed: 1,
      }),
    ).toThrow();
  });
});

describe('mercy six', () => {
  const sixRate = (mercySix: boolean): number => {
    const s = duo({ mercySix, seed: 99 });
    playerOf(s, 0).noSix = 3;
    let six = 0;
    for (let i = 0; i < 3000; i++) {
      if (roll(s) === 6) six++;
      s.phase = 'roll';
    }
    return six / 3000;
  };
  it('boosts the six chance to about 1/3 after 3 dry turns with nothing on board', () => {
    expect(sixRate(true)).toBeGreaterThan(0.29);
    expect(sixRate(true)).toBeLessThan(0.38);
    expect(sixRate(false)).toBeLessThan(0.2);
  });
  it('counts dry turns only while nothing is on the board, for every player alike', () => {
    const s = duo();
    for (let i = 0; i < 3; i++) {
      setDie(s, 2);
      passTurn(s);
      setDie(s, 3);
      passTurn(s);
    }
    expect(s.players.map((p) => p.noSix)).toEqual([3, 3]);
    setDie(s, 6);
    move(s, 0);
    expect(s.players[0]!.noSix).toBe(0);
    setDie(s, 2);
    move(s, 0);
    expect(s.players[0]!.noSix).toBe(0);
  });
});

describe('determinism and serialization', () => {
  const run = (s: MatchState, steps: number): string[] => {
    const log: string[] = [];
    for (let i = 0; i < steps && s.phase !== 'over'; i++) {
      const r = aiStep(s, 'normal');
      log.push(`${r.color}:${r.die}:${r.token}`);
    }
    return log;
  };
  it('same seed → same match; different seed → different match', () => {
    const a = run(quad(), 400);
    const b = run(quad(), 400);
    expect(a).toEqual(b);
    const c = run(
      createMatch({
        seats: [0, 1, 2, 3].map((color) => ({ color, kind: 'ai' as const })),
        tokens: 4,
        seed: 2,
      }),
      400,
    );
    expect(c).not.toEqual(a);
  });
  it('a JSON round-trip mid-match continues identically', () => {
    const a = quad();
    run(a, 150);
    const b = JSON.parse(JSON.stringify(a)) as MatchState;
    expect(b).toEqual(a);
    expect(run(b, 2000)).toEqual(run(a, 2000));
    expect(b).toEqual(a);
    expect(a.phase).toBe('over');
  });
  it('round-trips in the middle of a turn (after the roll)', () => {
    const a = quad();
    run(a, 40);
    roll(a);
    const b = JSON.parse(JSON.stringify(a)) as MatchState;
    expect(legalMoves(b)).toEqual(legalMoves(a));
    expect(run(b, 100)).toEqual(run(a, 100));
  });
});

describe('ai', () => {
  it('every level finishes matches with legal moves only (2 and 4 seats, both modes)', () => {
    for (const level of AI_LEVELS) {
      for (const tokens of [2, 4] as const) {
        for (const colors of [
          [0, 2],
          [0, 1, 2, 3],
        ]) {
          const s = createMatch({
            seats: colors.map((color) => ({ color, kind: 'ai' as const, level })),
            tokens,
            seed: 7 + tokens,
            jodiBlock: tokens === 4,
          });
          let guard = 0;
          while (s.phase !== 'over') {
            aiStep(s);
            for (const p of s.players) for (const q of p.pos) expect(q >= -1 && q <= 56).toBe(true);
            expect(++guard).toBeLessThan(20000);
          }
          expect(playerOf(s, s.winner!).pos.every((q) => q === HOME)).toBe(true);
        }
      }
    }
  });
  it('chooseMove is pure: same answer twice, state untouched', () => {
    const s = place(quad(), {
      0: [5, 20, 33, -1],
      1: [3, 9, -1, -1],
      2: [40, 2, -1, -1],
      3: [11, -1, -1, -1],
    });
    setDie(s, 4);
    const snap = JSON.stringify(s);
    for (const level of AI_LEVELS) {
      const a = chooseMove(s, level);
      expect(chooseMove(s, level)).toBe(a);
      expect(legalMoves(s)).toContain(a);
      expect(JSON.stringify(s)).toBe(snap);
    }
  });
  it('hard takes an obvious capture and runs from danger', () => {
    const s = place(duo(), { 0: [27, 10, -1, -1], 2: [4, -1, -1, -1] });
    setDie(s, 3);
    expect(chooseMove(s, 'hard')).toBe(0);
    expect(chooseMove(s, 'raja')).toBe(0);
    // 红 30 被黄(abs 28)盯着，走 4 步能进星格 abs 34；另一子在安全的起点
    const t = place(duo(), { 0: [30, 0, -1, -1], 2: [2, -1, -1, -1] });
    setDie(t, 4);
    expect(chooseMove(t, 'hard')).toBe(0);
  });
  it('captureRisk sees threats behind, yard exits, and safe cells', () => {
    const s = place(duo(), { 0: [30, 34, 27, 50], 2: [2, -1, -1, -1] });
    const me = playerOf(s, 0);
    expect(captureRisk(s, me, 0)).toBeCloseTo(1 / 6 + 1 / 36, 5); // 黄在后方 2 格 + 营地出子再走 4
    expect(captureRisk(s, me, 1)).toBe(0); // 星格
    expect(captureRisk(s, me, 2)).toBeCloseTo(1 / 36, 5); // 黄起点后 1 格：出营再走 1
    expect(captureRisk(s, me, 3)).toBe(0);
    applyShield(s, 0, 0);
    expect(captureRisk(s, me, 0)).toBe(0);
  });
});

describe('career', () => {
  it('has 12 ranks with rising thresholds and sane seat setups', () => {
    expect(RANKS).toHaveLength(12);
    expect(RANKS[0]!.name).toBe('Naya Khiladi');
    expect(RANKS[11]!.name).toBe('Goti Raja');
    for (let i = 1; i < RANKS.length; i++)
      expect(RANKS[i]!.trophies).toBeGreaterThan(RANKS[i - 1]!.trophies);
    for (const r of RANKS) {
      expect(r.rivals).toHaveLength(r.seats - 1);
      const seats = seatsForRank(r.id, 1);
      expect(seats).toHaveLength(r.seats);
      expect(seats[0]).toEqual({ color: 1, kind: 'human' });
      expect(() => createMatch({ seats, tokens: 4, seed: 1 })).not.toThrow();
    }
    expect(seatsForRank(0, 0).map((s) => s.color)).toEqual([0, 2]);
    expect(rankOf(0).id).toBe(0);
    expect(rankOf(99).id).toBe(1);
    expect(rankOf(1e6).id).toBe(11);
  });
  it('scores a match and never exceeds the cap', () => {
    expect(matchScore({ won: true, tokensHome: 4, captures: 3 }, 0)).toBe(1020);
    expect(matchScore({ won: false, tokensHome: 1, captures: 0 }, 0)).toBe(100);
    expect(matchScore({ won: true, tokensHome: 4, captures: 3 }, 10)).toBe(1530);
    expect(matchScore({ won: true, tokensHome: 4, captures: 999 }, 11)).toBe(MAX_MATCH_SCORE);
  });
  it('awards trophies by placement, with no loss for beginners', () => {
    expect(trophyDelta(5, 1, 4)).toBeGreaterThan(trophyDelta(5, 2, 4));
    expect(trophyDelta(5, 4, 4)).toBeLessThan(trophyDelta(5, 3, 4));
    expect(trophyDelta(0, 2, 2)).toBe(0);
    expect(trophyDelta(11, 4, 4)).toBeLessThan(trophyDelta(5, 4, 4));
    expect(trophyDelta(3, 2, 2)).toBeLessThan(0);
  });
  it('applies a result to the save without mutating it', () => {
    const s = place(duo(), { 0: [55, 56, 56, 56], 2: [30, 51, -1, -1] });
    playerOf(s, 0).captures = 2;
    setDie(s, 1);
    move(s, 0);
    const r = resultOf(s, 0);
    expect(r).toEqual({ won: true, place: 1, seats: 2, tokensHome: 4, captures: 2 });
    expect(resultOf(s, 2)).toMatchObject({ won: false, place: 2, tokensHome: 0 });
    const save = { ...newSave(), trophies: 30 };
    const out = applyResult(save, r);
    expect(save.trophies).toBe(30);
    expect(out.score).toBe(980);
    expect(out.save).toMatchObject({
      trophies: 54,
      wins: 1,
      matches: 1,
      bestScore: 980,
      winStreak: 1,
      captures: 2,
    });
    expect(out.promoted).toBe(true);
    expect(out.rankAfter.id).toBe(1);
    const lost = applyResult(out.save, { ...r, won: false, place: 2, tokensHome: 1 });
    expect(lost.save.winStreak).toBe(0);
    expect(lost.save.bestStreak).toBe(1);
    expect(lost.save.trophies).toBe(54);
  });
});
