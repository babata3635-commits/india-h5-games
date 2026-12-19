/** pnpm --filter @khelo/game-goti sim [每组局数=300]：AI 互打，看各等级胜率、对局长度，并确认不会卡死。 */
import { aiStep } from '../src/logic/ai';
import { type AiLevel, type MatchState, createMatch, current } from '../src/logic/rules';

const N = Number(process.argv[2] ?? 300);
const TURN_CAP = 6000;

interface Out {
  winner: number;
  turns: number;
  rolls: number;
  captures: number;
}

function play(s: MatchState): Out {
  let guard = 0;
  while (s.phase !== 'over') {
    aiStep(s, current(s).level ?? 'normal');
    if (++guard > TURN_CAP * 4 || s.turnNo > TURN_CAP)
      throw new Error(`match hung: seed rng=${s.rng} turns=${s.turnNo}`);
  }
  return {
    winner: s.winner!,
    turns: s.turnNo,
    rolls: s.rollNo,
    captures: s.players.reduce((n, p) => n + p.captures, 0),
  };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const t0 = Date.now();
let total = 0;

// 1v1：a 坐红/黄各一半，先手也轮换
function duel(a: AiLevel, b: AiLevel, tokens: 2 | 4, n: number, jodiBlock = true): number {
  let win = 0;
  for (let i = 0; i < n; i++) {
    const ac = i % 2 === 0 ? 0 : 2;
    const s = createMatch({
      seats: [
        { color: ac, kind: 'ai', level: a },
        { color: 2 - ac, kind: 'ai', level: b },
      ],
      tokens,
      seed: 1000 + i * 7919,
      first: (i >> 1) % 2 === 0 ? 0 : 2,
      jodiBlock,
    });
    if (play(s).winner === ac) win++;
    total++;
  }
  return win / n;
}

console.log(`== 1v1 Classic (4 tokens), ${N} matches each: row beats column ==`);
const pairs: [AiLevel, AiLevel][] = [
  ['normal', 'easy'],
  ['hard', 'easy'],
  ['raja', 'easy'],
  ['hard', 'normal'],
  ['raja', 'normal'],
  ['raja', 'hard'],
];
let hardVsEasy = 0;
for (const [a, b] of pairs) {
  const w = duel(a, b, 4, N);
  if (a === 'hard' && b === 'easy') hardVsEasy = w;
  console.log(`${a.padEnd(7)} vs ${b.padEnd(7)} ${pct(w).padStart(6)}`);
}
console.log(`hard vs easy  Quick (2 tokens)  ${pct(duel('hard', 'easy', 2, N))}`);
console.log(`hard vs easy  jodiBlock=off     ${pct(duel('hard', 'easy', 4, N, false))}`);
if (hardVsEasy <= 0.65)
  throw new Error(`hard should beat easy >65% in 1v1, got ${pct(hardVsEasy)}`);

console.log(`\n== 4 seats Classic: one X vs three Y (fair share 25%) ==`);
for (const [a, b] of [
  ['normal', 'easy'],
  ['hard', 'easy'],
  ['hard', 'normal'],
  ['raja', 'hard'],
] as [AiLevel, AiLevel][]) {
  let win = 0;
  const n = Math.max(40, Math.floor(N / 2));
  for (let i = 0; i < n; i++) {
    const ac = i % 4;
    const s = createMatch({
      seats: [0, 1, 2, 3].map((color) => ({
        color,
        kind: 'ai' as const,
        level: color === ac ? a : b,
      })),
      tokens: 4,
      seed: 50_000 + i * 104729,
      first: (i >> 2) % 4,
    });
    if (play(s).winner === ac) win++;
    total++;
  }
  console.log(`${a.padEnd(7)} vs 3×${b.padEnd(7)} ${pct(win / n).padStart(6)}`);
}

console.log(`\n== match length (all normal) ==`);
console.log('mode     seats  avgTurns  avgRolls  maxTurns  avgCaptures  turns/seat');
for (const tokens of [4, 2] as const) {
  for (const seats of [2, 4]) {
    const n = Math.max(40, Math.floor(N / 2));
    let turns = 0;
    let rolls = 0;
    let caps = 0;
    let maxTurns = 0;
    for (let i = 0; i < n; i++) {
      const colors = seats === 2 ? [0, 2] : [0, 1, 2, 3];
      const s = createMatch({
        seats: colors.map((color) => ({ color, kind: 'ai' as const, level: 'normal' as const })),
        tokens,
        seed: 900_000 + i * 31337,
        first: colors[i % colors.length]!,
      });
      const o = play(s);
      turns += o.turns;
      rolls += o.rolls;
      caps += o.captures;
      maxTurns = Math.max(maxTurns, o.turns);
      total++;
    }
    console.log(
      `${(tokens === 4 ? 'Classic' : 'Quick').padEnd(8)} ${String(seats).padStart(5)}  ${(turns / n).toFixed(0).padStart(8)}  ${(
        rolls / n
      )
        .toFixed(0)
        .padStart(
          8,
        )}  ${String(maxTurns).padStart(8)}  ${(caps / n).toFixed(1).padStart(11)}  ${(turns / n / seats).toFixed(0).padStart(10)}`,
    );
  }
}
console.log(
  `\n${total} matches, none hung (cap ${TURN_CAP} turns). ${((Date.now() - t0) / 1000).toFixed(1)}s`,
);
