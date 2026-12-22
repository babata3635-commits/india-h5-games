/**
 * 生成第 31–90 关：pnpm --filter @khelo/game-match3 gen-levels
 * 前 30 关是内容组手调的（content/art/pipeline/m3.py），这里不动。
 * 做法：从一组棋盘形状 × 障碍图案里按固定种子挑组合，然后用游戏自己的 Board + 提示用的 bestMove 当机器人，
 * 每关模拟 RUNS 局，按目标胜率反推步数，按过关分数的分布定三星线。生成是确定性的。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Board, TILE_NAMES, makeRng, type Goal, type LevelData } from '../src/logic/board';

const ROWS = 8;
const COLS = 7;
const RUNS = 60;
const FIRST = 31;
const LAST = 90;

/** 棋盘形状：# = 空洞。都是左右对称的。 */
const SHAPES: string[][] = [
  ['.......', '.......', '.......', '.......', '.......', '.......', '.......', '.......'],
  ['#.....#', '.......', '.......', '.......', '.......', '.......', '.......', '#.....#'],
  ['##...##', '#.....#', '.......', '.......', '.......', '.......', '#.....#', '##...##'],
  ['.......', '.......', '...#...', '..###..', '..###..', '...#...', '.......', '.......'],
  ['...#...', '.......', '.......', '#.....#', '#.....#', '.......', '.......', '...#...'],
  ['.......', '.#...#.', '.......', '.......', '.......', '.......', '.#...#.', '.......'],
  ['#.....#', '#.....#', '.......', '.......', '.......', '.......', '.......', '.......'],
  ['.......', '.......', '.......', '#..#..#', '.......', '.......', '.......', '.......'],
  ['..###..', '.......', '.......', '.......', '.......', '.......', '.......', '.......'],
  ['.......', '.......', '#.....#', '##...##', '##...##', '#.....#', '.......', '.......'],
];

type Deco = (r: number, c: number) => 'j' | 'b' | 'B' | '.';
/** 障碍图案：返回每格放什么（果冻 / 1 血木箱 / 2 血木箱 / 空）。 */
const DECOS: Array<{ name: string; fn: Deco }> = [
  { name: 'jelly-bottom', fn: (r) => (r >= 5 ? 'j' : '.') },
  { name: 'jelly-top', fn: (r) => (r <= 2 ? 'j' : '.') },
  { name: 'jelly-frame', fn: (r, c) => (r === 0 || r === 7 || c === 0 || c === 6 ? 'j' : '.') },
  { name: 'jelly-checker', fn: (r, c) => (r >= 2 && (r + c) % 2 === 0 ? 'j' : '.') },
  { name: 'jelly-core', fn: (r, c) => (r >= 2 && r <= 6 && c >= 1 && c <= 5 ? 'j' : '.') },
  { name: 'jelly-all', fn: () => 'j' },
  { name: 'crate-row', fn: (r) => (r === 4 ? 'b' : '.') },
  { name: 'crate-rows2', fn: (r) => (r === 3 ? 'b' : r === 6 ? 'B' : '.') },
  { name: 'crate-cols', fn: (r, c) => ((c === 1 || c === 5) && r >= 2 ? 'b' : '.') },
  { name: 'crate-x', fn: (r, c) => (r >= 1 && (r - 1 === c || r - 1 === 6 - c) ? 'b' : '.') },
  { name: 'crate-bottom', fn: (r, c) => (r === 7 ? 'B' : r === 6 && c % 2 === 0 ? 'b' : '.') },
  {
    name: 'jelly-under-crates',
    fn: (r, c) => (r === 5 ? 'B' : r >= 6 ? 'j' : r === 2 && c % 3 === 0 ? 'b' : '.'),
  },
  { name: 'mix-sides', fn: (r, c) => (c === 0 || c === 6 ? 'j' : c === 3 && r >= 3 ? 'b' : '.') },
  {
    name: 'mix-diamond',
    fn: (r, c) => {
      const d = Math.abs(c - 3) + Math.abs(r - 3.5);
      return d < 2 ? 'B' : d < 3.6 ? 'j' : '.';
    },
  },
  { name: 'collect', fn: () => '.' },
  { name: 'collect-b', fn: () => '.' },
  { name: 'collect-c', fn: () => '.' },
  { name: 'score', fn: () => '.' },
];

function buildGrid(shape: string[], deco: Deco): string[] {
  return shape.map((row, r) => [...row].map((ch, c) => (ch === '#' ? '#' : deco(r, c))).join(''));
}

interface Sim {
  won: boolean;
  moves: number;
  score: number;
  collected: number[];
}

function play(level: LevelData, seed: number, finale: boolean): Sim {
  const b = new Board(level, makeRng(seed));
  let moves = 0;
  while (b.movesLeft > 0 && !b.isWon()) {
    const mv = b.bestMove();
    if (!mv) break;
    if (!b.swap(mv[0], mv[1])) break;
    moves += 1;
  }
  const won = b.isWon();
  if (won && finale) b.finale();
  return { won, moves, score: b.score, collected: [...b.collected] };
}

const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]!;
};
const round = (n: number, step: number) => Math.max(step, Math.round(n / step) * step);

const here = path.dirname(fileURLToPath(import.meta.url));
const indexFile = path.join(here, '../levels/index.json');
const index = (
  JSON.parse(readFileSync(indexFile, 'utf8')) as Array<{
    id: number;
    file: string;
    difficulty: string;
  }>
).filter((e) => e.id < FIRST);

const rng = makeRng(20261222);
const pick = <T>(xs: T[]) => xs[Math.floor(rng() * xs.length)]!;
let lastDeco = '';
for (let id = FIRST; id <= LAST; id++) {
  // 节奏：每 5 关一个小高峰，每 10 关一个大高峰，高峰后一关放松
  const k = id % 10;
  const difficulty =
    k === 0 ? 'super_hard' : k === 5 ? 'hard' : k === 1 || k === 6 ? 'easy' : 'normal';
  const targetWin = { easy: 0.92, normal: 0.8, hard: 0.65, super_hard: 0.52 }[difficulty];
  const colors = difficulty === 'easy' ? 5 : difficulty === 'normal' ? (id > 60 ? 6 : 5) : 6;

  let level: LevelData | null = null;
  let stats = { win: 0, median: 0 };
  for (let attempt = 0; attempt < 40 && !level; attempt++) {
    const shape = pick(SHAPES);
    let deco = pick(DECOS);
    while (deco.name.slice(0, 7) === lastDeco.slice(0, 7)) deco = pick(DECOS);
    const grid = buildGrid(shape, deco.fn);
    const flat = grid.join('');
    const goals: Goal[] = [];
    if (flat.includes('j')) goals.push({ type: 'jelly' });
    if (/[bB]/.test(flat)) goals.push({ type: 'crate' });
    const probe: LevelData = {
      id,
      board: { rows: ROWS, cols: COLS, grid },
      colors,
      moves: 70,
      goals: goals.length ? goals : [{ type: 'score', target: 1e9 }],
      stars: [1, 2, 3],
    };
    const isCollect = deco.name.startsWith('collect');
    if (isCollect || deco.name === 'score') {
      // 先不设目标跑 24 步，看机器人能收多少 / 拿多少分，再定目标
      const base = { ...probe, moves: 24 };
      const runs = Array.from({ length: RUNS }, (_, i) => play(base, id * 1000 + i, false));
      if (deco.name === 'score') {
        probe.goals = [
          {
            type: 'score',
            target: round(
              pct(
                runs.map((r) => r.score),
                0.5,
              ),
              100,
            ),
          },
        ];
      } else {
        const a = Math.floor(rng() * colors);
        let b2 = Math.floor(rng() * colors);
        if (b2 === a) b2 = (a + 1) % colors;
        const two = difficulty !== 'easy';
        probe.goals = [a, ...(two ? [b2] : [])].map((ci) => ({
          type: 'collect' as const,
          tile: TILE_NAMES[ci]!,
          count: round(
            pct(
              runs.map((r) => r.collected[ci]!),
              0.5,
            ) * (two ? 0.8 : 1),
            1,
          ),
        }));
      }
    }
    const runs = Array.from({ length: RUNS }, (_, i) => play(probe, id * 7919 + i, false));
    const need = runs.map((r) => (r.won ? r.moves : 99));
    const moves = pct(need, targetWin);
    if (moves < 12 || moves > 40) continue; // 太短没意思，太长太磨
    const final: LevelData = { ...probe, moves };
    const res = Array.from({ length: RUNS }, (_, i) => play(final, id * 104729 + i, true));
    const wins = res.filter((r) => r.won);
    if (wins.length < RUNS * 0.3) continue;
    const scores = wins.map((r) => r.score);
    final.stars = [
      round(pct(scores, 0.1) * 0.8, 100),
      round(pct(scores, 0.45), 100),
      round(pct(scores, 0.8), 100),
    ];
    if (final.stars[1] <= final.stars[0]) final.stars[1] = final.stars[0] + 200;
    if (final.stars[2] <= final.stars[1]) final.stars[2] = final.stars[1] + 200;
    level = final;
    lastDeco = deco.name;
    stats = { win: wins.length / RUNS, median: pct(need, 0.5) };
  }
  if (!level) throw new Error(`level ${id}: no layout fits`);
  const file = `level-${String(id).padStart(3, '0')}.json`;
  writeFileSync(
    path.join(here, '../levels', file),
    JSON.stringify(
      {
        $schema: './level.schema.json',
        id,
        version: 2,
        difficulty,
        board: level.board,
        colors: level.colors,
        moves: level.moves,
        goals: level.goals,
        stars: level.stars,
        sim: { bot: 'best-move', runs: RUNS, botWinRate: stats.win, botMedianMoves: stats.median },
      },
      null,
      2,
    ) + '\n',
  );
  index.push({ id, file, difficulty });
  console.log(
    id,
    difficulty,
    level.goals.map((g) => g.type).join('+'),
    level.moves,
    stats.win.toFixed(2),
  );
}
writeFileSync(indexFile, JSON.stringify(index, null, 2) + '\n');
