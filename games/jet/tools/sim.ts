/**
 * pnpm --filter @khelo/game-jet sim [每隔几关抽一关] [血量倍数] [弹量倍数]：让 bot 打战役，看难度曲线。
 * pnpm --filter @khelo/game-jet sim stage 37 [次数]：单看某一关。
 * pnpm --filter @khelo/game-jet sim endless [局数]：看无尽模式能撑多久、每秒拿多少分。
 */
import { botCampaign, botEndless, botPlay } from '../src/logic/bot';
import { tune } from '../src/logic/stage';
import { type ShipId } from '../src/logic/world';

/** SHIP=titli / garuda 换飞机（默认 truck）。 */
const ship = (process.env.SHIP ?? 'truck') as ShipId;

const arg = process.argv.slice(2);
const t0 = Date.now();
const pad = (v: string | number, n: number) => String(v).padStart(n);

if (arg[0] === 'stage') {
  const n = Number(arg[1] ?? 1);
  const tries = Number(arg[2] ?? 10);
  console.log('try  won  secs   hits  stars  score  weapon');
  for (let a = 1; a <= tries; a++) {
    const r = botPlay(n, a, {}, 300, ship);
    const w = r.world;
    console.log(
      `${pad(a, 3)}  ${r.won ? ' yes' : '  no'} ${pad(r.secs.toFixed(1), 6)} ${pad(w.hits, 5)} ${pad(w.stars(), 6)} ${pad(w.finalScore(), 6)}  ${w.weapon.type} ${w.weapon.level}`,
    );
  }
} else if (arg[0] === 'endless') {
  const runs = Number(arg[1] ?? 10);
  console.log('seed  secs    segment  score   score/s');
  for (let s = 1; s <= runs; s++) {
    const r = botEndless(s, {}, 1200, ship);
    console.log(
      `${pad(s, 4)} ${pad(r.secs.toFixed(0), 6)} ${pad(r.world.segment + 1, 8)} ${pad(r.world.score, 7)} ${pad((r.world.score / r.secs).toFixed(1), 8)}`,
    );
  }
} else {
  const every = Number(arg[0] ?? 7);
  tune.hp = Number(arg[1] ?? 1);
  tune.bullets = Number(arg[2] ?? 1);
  const rows = botCampaign(1, 100, every, 12, {}, ship);
  const bucket = Math.max(1, Math.round(10 / every));
  console.log(
    'stages    firstTry  avgTries  maxTries  avgStars  avgSecs  score/s  maxScore/s  stuck',
  );
  for (let i = 0; i < rows.length; i += bucket) {
    const part = rows.slice(i, i + bucket);
    const avg = (f: (r: (typeof rows)[number]) => number) =>
      part.reduce((s, r) => s + f(r), 0) / part.length;
    const won = part.filter((r) => r.won);
    const rate = won.map((r) => r.score / r.secs);
    console.log(
      `${pad(part[0]!.stage, 3)}-${String(part[part.length - 1]!.stage).padEnd(4)} ${pad((avg((r) => +(r.attempts === 1)) * 100).toFixed(0), 7)}%  ${pad(avg((r) => r.attempts).toFixed(2), 7)}  ${pad(Math.max(...part.map((r) => r.attempts)), 8)}  ${pad(avg((r) => r.stars).toFixed(2), 8)} ${pad(avg((r) => r.secs).toFixed(1), 8)} ${pad((rate.reduce((s, v) => s + v, 0) / Math.max(1, rate.length)).toFixed(1), 8)} ${pad(Math.max(0, ...rate).toFixed(1), 11)}  ${part.filter((r) => !r.won).length}`,
    );
  }
  const hard = rows.filter((r) => r.attempts >= 5).map((r) => `${r.stage}×${r.attempts}`);
  if (hard.length) console.log(`5+ tries: ${hard.join(' ')}`);
}
console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
