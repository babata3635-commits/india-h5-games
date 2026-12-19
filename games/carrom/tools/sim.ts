/**
 * pnpm --filter @khelo/game-carrom sim [每组局数=60]
 * AI 互打：各等级之间的胜率、每局杆数、思考时间、犯规率；再用一个“手更抖的普通玩家”
 * （human-like bot）去打每个等级，估计休闲玩家的体验。顺带确认不会卡死。
 */
import { AI_LEVELS, type AiParams, chooseShot } from '../src/logic/ai';
import { type AiLevel, type Mode, createMatch, placeStriker, playShot } from '../src/logic/rules';

const N = Number(process.argv[2] ?? 60);
const SHOT_CAP = 600;

/** 休闲玩家：会看线路（normal 的眼光，试算少一点），但手比 easy 稳不了多少。 */
const HUMAN: Partial<AiParams> = {
  maxSims: 16,
  angleNoise: 0.028,
  powerNoise: 0.15,
  xNoise: 4,
  blunder: 0.2,
};

type Who = AiLevel | 'human';
interface Stat {
  shots: number;
  fouls: number;
  ms: number;
  maxMs: number;
  sims: number;
}
const stats = new Map<Who, Stat>();
const statOf = (w: Who): Stat => {
  let s = stats.get(w);
  if (!s) stats.set(w, (s = { shots: 0, fouls: 0, ms: 0, maxMs: 0, sims: 0 }));
  return s;
};

interface Out {
  winner: number;
  shots: number;
  points: number;
}

function play(a: Who, b: Who, mode: Mode, seed: number, first: 0 | 1): Out {
  const lv = (w: Who): AiLevel => (w === 'human' ? 'normal' : w);
  const who: [Who, Who] = [a, b];
  const s = createMatch({
    mode,
    seed,
    first,
    seats: [
      { kind: 'ai', level: lv(a) },
      { kind: 'ai', level: lv(b) },
    ],
  });
  while (s.phase !== 'over') {
    const w = who[s.turn as 0 | 1];
    const st = statOf(w);
    const t0 = performance.now();
    const c = chooseShot(s, lv(w), w === 'human' ? { params: HUMAN } : {});
    const dt = performance.now() - t0;
    st.ms += dt;
    st.maxMs = Math.max(st.maxMs, dt);
    st.sims += c.sims;
    st.shots++;
    placeStriker(s, c.shot.x);
    const f0 = s.players[s.turn as 0 | 1].fouls;
    const p = s.turn as 0 | 1;
    playShot(s, c.shot, true);
    st.fouls += s.players[p].fouls - f0;
    if (s.shotNo > SHOT_CAP) throw new Error(`match hung: seed=${seed} mode=${mode} ${a} vs ${b}`);
  }
  return { winner: s.winner!, shots: s.shotNo, points: s.points };
}

const pct = (x: number) => `${(x * 100).toFixed(0)}%`.padStart(4);

function duel(a: Who, b: Who, mode: Mode, n: number) {
  let win = 0;
  let shots = 0;
  let minShots = Infinity;
  let maxShots = 0;
  let points = 0;
  for (let i = 0; i < n; i++) {
    // a 轮流坐两边，先手也轮换
    const swap = i % 2 === 1;
    const first = ((i >> 1) % 2) as 0 | 1;
    const o = swap
      ? play(b, a, mode, 7000 + i * 7919, first)
      : play(a, b, mode, 7000 + i * 7919, first);
    if ((o.winner === 0) !== swap) win++;
    shots += o.shots;
    points += o.points;
    minShots = Math.min(minShots, o.shots);
    maxShots = Math.max(maxShots, o.shots);
  }
  console.log(
    `  ${a.padEnd(6)} vs ${b.padEnd(6)} ${pct(win / n)}   shots/match ${(shots / n).toFixed(1)} (${minShots}-${maxShots})   avg points ${(points / n).toFixed(1)}`,
  );
}

const t0 = Date.now();
const MODES = (process.argv[3] ? [process.argv[3]] : ['classic', 'quick']) as Mode[];
for (const mode of MODES) {
  console.log(`\n== ${mode}: ${N} matches each, left side's win rate ==`);
  for (let i = 0; i < AI_LEVELS.length; i++) duel(AI_LEVELS[i]!, AI_LEVELS[i]!, mode, N);
  for (let i = 1; i < AI_LEVELS.length; i++) duel(AI_LEVELS[i]!, AI_LEVELS[i - 1]!, mode, N);
  duel('hard', 'easy', mode, N);
  duel('ustad', 'normal', mode, N);
  console.log(`  -- human-like bot (noisy normal) --`);
  for (const l of AI_LEVELS) duel('human', l, mode, N);
}

console.log(`\n== per-shot stats ==`);
for (const [w, s] of stats)
  console.log(
    `  ${w.padEnd(6)} think avg ${(s.ms / s.shots).toFixed(2)} ms, max ${s.maxMs.toFixed(1)} ms, sims/shot ${(s.sims / s.shots).toFixed(1)}, foul rate ${pct(s.fouls / s.shots)} of shots`,
  );
console.log(`\ndone in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
