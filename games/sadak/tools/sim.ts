/**
 * pnpm --filter @khelo/game-sadak sim [每隔几关抽一关] [对手极速加成] [车流密度倍数] [陷阱倍数] [小怪倍数]：让 bot 跑闯关，看难度曲线（每 10 关一行）。
 * pnpm --filter @khelo/game-sadak sim stage 37 [次数]：单看某一关。
 * pnpm --filter @khelo/game-sadak sim endless [局数]：看无尽模式能撑多久、每秒拿多少分。
 */
import { botCampaign, botEndless, botPlay } from '../src/logic/bot';
import { MAX_STAGE, makeStage, thingTune, tune } from '../src/logic/stage';

const arg = process.argv.slice(2);
const t0 = Date.now();
const pad = (v: string | number, n: number) => String(v).padStart(n);

if (arg[0] === 'stage') {
  const n = Number(arg[1] ?? 1);
  const tries = Number(arg[2] ?? 10);
  const st = makeStage(n);
  console.log(
    `stage ${n}: ${st.track.chunks[0]!.zone}, ${st.track.lanes} lanes, traffic ${st.traffic.density}/km, rivals ${st.rivals.map((r) => `${r.name} ${r.top}`).join(', ')}`,
  );
  console.log('try  rank  secs   crashes  near  nitro  score  score/s  avgKmh');
  for (let a = 1; a <= tries; a++) {
    const r = botPlay(n, a);
    const w = r.race;
    console.log(
      `${pad(a, 3)} ${pad(r.result ? r.result.rank : '-', 5)} ${pad(w.time.toFixed(1), 6)} ${pad(w.stats.crashes, 8)} ${pad(w.stats.nearMisses, 5)} ${pad(w.stats.nitroUses, 6)} ${pad(w.score, 6)} ${pad((w.score / w.time).toFixed(1), 8)} ${pad(((w.distance / w.time) * 3.6).toFixed(0), 7)}`,
    );
  }
} else if (arg[0] === 'endless') {
  const runs = Number(arg[1] ?? 10);
  console.log('seed  secs    km   checkpoints  crashes  score   score/s');
  for (let s = 1; s <= runs; s++) {
    const r = botEndless(s);
    const w = r.race;
    console.log(
      `${pad(s, 4)} ${pad(w.time.toFixed(0), 6)} ${pad((w.distance / 1000).toFixed(1), 5)} ${pad(w.checkpoint, 12)} ${pad(w.stats.crashes, 8)} ${pad(w.score, 7)} ${pad((w.score / w.time).toFixed(1), 8)}`,
    );
  }
} else {
  const every = Number(arg[0] ?? 7);
  tune.rival = Number(arg[1] ?? 0);
  tune.traffic = Number(arg[2] ?? 1);
  thingTune.traps = Number(arg[3] ?? 1);
  thingTune.enemies = Number(arg[4] ?? 1);
  const rows = botCampaign(1, MAX_STAGE, every);
  const bucket = Math.max(1, Math.round(10 / every));
  console.log(
    'stages    firstTry  avgTries  maxTries  avgStars  avgSecs  crashes  score/s  maxScore/s  stuck',
  );
  const line = (part: typeof rows) => {
    const avg = (f: (r: (typeof rows)[number]) => number) =>
      part.reduce((s, r) => s + f(r), 0) / part.length;
    const won = part.filter((r) => r.won);
    const rate = won.map((r) => r.score / r.secs);
    return `${pad(part[0]!.stage, 3)}-${String(part[part.length - 1]!.stage).padEnd(4)} ${pad((avg((r) => +(r.attempts === 1)) * 100).toFixed(0), 7)}%  ${pad(avg((r) => r.attempts).toFixed(2), 7)}  ${pad(Math.max(...part.map((r) => r.attempts)), 8)}  ${pad(avg((r) => r.stars).toFixed(2), 8)} ${pad(avg((r) => r.secs).toFixed(1), 8)} ${pad(avg((r) => r.crashes).toFixed(1), 8)} ${pad((rate.reduce((s, v) => s + v, 0) / Math.max(1, rate.length)).toFixed(1), 8)} ${pad(Math.max(0, ...rate).toFixed(1), 11)}  ${part.filter((r) => !r.won).length}`;
  };
  for (let i = 0; i < rows.length; i += bucket) console.log(line(rows.slice(i, i + bucket)));
  console.log(`all      ${line(rows).slice(8)}`);
  const hard = rows.filter((r) => r.attempts >= 5).map((r) => `${r.stage}×${r.attempts}`);
  if (hard.length) console.log(`5+ tries: ${hard.join(' ')}`);
}
console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
