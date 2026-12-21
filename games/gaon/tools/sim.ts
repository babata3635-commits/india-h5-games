/**
 * pnpm --filter @khelo/game-gaon sim [到第几关=60] [每关打几次=6] [需求倍率=1] [路砖倍率=1]
 * 让 bot 不花 Sun 打每一关，看通过率 / 天数 / 分数 / 每秒得分；最后再打几局无尽。
 */
import { botEndless, botRun, botStage } from '../src/logic/bot';
import { raceParams, stageParams, tune } from '../src/logic/stage';

const to = Number(process.argv[2] ?? 60);
const tries = Number(process.argv[3] ?? 6);
tune.rate = Number(process.argv[4] ?? 1);
tune.bricks = Number(process.argv[5] ?? 1);
const t0 = Date.now();
const pad = (v: string | number, n: number) => String(v).padStart(n);

// 前 40 关逐关，之后抽样
const list: number[] = [];
for (let n = 1; n <= Math.min(to, 40); n++) list.push(n);
for (let n = 43; n <= to; n += n < 100 ? 3 : n < 300 ? 13 : 37) list.push(n);
if (to > 40 && list[list.length - 1] !== to) list.push(to);

interface Row {
  n: number;
  pass: number;
  days: number;
  score: number;
  perSec: number;
  peak: number;
}
const rows: Row[] = [];
console.log('stage  goal       col rv ms ml   pass  avgDays  avgScore  score/s  peak/s');
for (const n of list) {
  const p = stageParams(n);
  let pass = 0;
  let days = 0;
  let score = 0;
  let perSec = 0;
  let peak = 0;
  for (let a = 1; a <= tries; a++) {
    const r = botStage(n, a);
    if (r.won) pass++;
    days += r.days;
    score += r.score;
    perSec += r.perSec;
    peak = Math.max(peak, r.peakPerSec);
  }
  const row = {
    n,
    pass: pass / tries,
    days: days / tries,
    score: score / tries,
    perSec: perSec / tries,
    peak,
  };
  rows.push(row);
  const goal =
    p.goal.kind === 'days'
      ? `days ${p.goal.days}`
      : p.goal.kind === 'serve'
        ? `serve ${p.goal.count}`
        : '';
  console.log(
    `${pad(n, 5)}  ${goal.padEnd(10)} ${pad(p.palette.length, 3)} ${pad(p.river ? 'y' : '-', 2)} ${pad(p.monsoonFirst || '-', 2)} ${pad(p.melaFirst || '-', 2)}  ${pad((row.pass * 100).toFixed(0), 4)}%  ${pad(row.days.toFixed(1), 7)}  ${pad(row.score.toFixed(0), 8)}  ${pad(row.perSec.toFixed(2), 7)}  ${pad(row.peak.toFixed(2), 6)}`,
  );
}

console.log('\nrange      pass  avgDays  score/s  peak/s');
const bands: [number, number][] = [
  [1, 10],
  [11, 30],
  [31, 60],
  [61, 150],
  [151, 400],
  [401, 999],
];
for (const [lo, hi] of bands) {
  const part = rows.filter((r) => r.n >= lo && r.n <= hi);
  if (!part.length) continue;
  const avg = (f: (r: Row) => number) => part.reduce((s, r) => s + f(r), 0) / part.length;
  console.log(
    `${pad(lo, 3)}-${String(hi).padEnd(4)}  ${pad((avg((r) => r.pass) * 100).toFixed(0), 4)}%  ${pad(avg((r) => r.days).toFixed(1), 7)}  ${pad(avg((r) => r.perSec).toFixed(2), 7)}  ${pad(Math.max(...part.map((r) => r.peak)).toFixed(2), 6)}`,
  );
}

console.log('\nendless    days   score  score/s  peak/s   2min  3min');
let endPeak = 0;
for (let seed = 1; seed <= 8; seed++) {
  const r = botEndless(seed * 7919, 60);
  const two = botEndless(seed * 7919, 3).score;
  const three = botEndless(seed * 7919, 4.5).score;
  endPeak = Math.max(endPeak, r.peakPerSec);
  console.log(
    `seed ${pad(seed, 2)}  ${pad(r.days.toFixed(1), 6)}  ${pad(r.score, 6)}  ${pad(r.perSec.toFixed(2), 7)}  ${pad(r.peakPerSec.toFixed(2), 6)}  ${pad(two, 5)} ${pad(three, 5)}`,
  );
}
console.log('\nrace (friends battle)   2min   3min  peak/s  angry');
let racePeak = 0;
for (let seed = 1; seed <= 8; seed++) {
  const two = botRun(raceParams(seed * 131), seed, { maxDays: 3 });
  const three = botRun(raceParams(seed * 131), seed, { maxDays: 4.5 });
  racePeak = Math.max(racePeak, three.peakPerSec);
  console.log(
    `seed ${pad(seed, 2)}               ${pad(two.score, 6)} ${pad(three.score, 6)}  ${pad(three.peakPerSec.toFixed(2), 6)}  ${pad(three.angry, 5)}`,
  );
}
const stagePeak = Math.max(...rows.map((r) => r.peak));
console.log(
  `\nmax score/s: stages ${stagePeak.toFixed(2)}, endless ${endPeak.toFixed(2)}, race ${racePeak.toFixed(2)}   (${((Date.now() - t0) / 1000).toFixed(1)}s)`,
);
