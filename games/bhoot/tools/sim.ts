/**
 * pnpm --filter @khelo/game-bhoot sim [每隔几关抽一关] [血量倍数] [啃墙倍数]：让 bot 打战役（工坊按收益升级），看难度曲线。
 * pnpm --filter @khelo/game-bhoot sim noup [到第几关]：不升级工坊打前几关。
 * pnpm --filter @khelo/game-bhoot sim stage 37 [次数]：单看某一关（标准工坊）。
 * pnpm --filter @khelo/game-bhoot sim endless [局数]：看无尽模式能撑多久、每秒拿多少分。
 */
import { botCampaign, botEndless, botPlay, type CampaignRow } from '../src/logic/bot';
import { parLoadout } from '../src/logic/karkhana';
import { SKILL_IDS } from '../src/logic/skills';
import { bossAt, tune } from '../src/logic/stage';

const arg = process.argv.slice(2);
const t0 = Date.now();
const pad = (v: string | number, n: number) => String(v).padStart(n);
const buildOf = (w: { lv: (id: (typeof SKILL_IDS)[number]) => number; build: { evo: object } }) =>
  SKILL_IDS.filter((id) => w.lv(id) > 0)
    .map((id) => `${id}${w.lv(id)}`)
    .concat(Object.keys(w.build.evo).map((e) => e.toUpperCase()))
    .join(' ');

function table(rows: CampaignRow[], bucket: number) {
  console.log(
    'stages    firstTry  avgTries  maxTries  avgStars  avgSecs  avgLv  score/s  maxScore/s  stuck',
  );
  for (let i = 0; i < rows.length; i += bucket) {
    const part = rows.slice(i, i + bucket);
    const avg = (f: (r: CampaignRow) => number) => part.reduce((s, r) => s + f(r), 0) / part.length;
    const rate = part.filter((r) => r.won).map((r) => r.score / r.secs);
    console.log(
      `${pad(part[0]!.stage, 3)}-${String(part[part.length - 1]!.stage).padEnd(4)} ${pad((avg((r) => +(r.attempts === 1)) * 100).toFixed(0), 7)}%  ${pad(avg((r) => r.attempts).toFixed(2), 7)}  ${pad(Math.max(...part.map((r) => r.attempts)), 8)}  ${pad(avg((r) => r.stars).toFixed(2), 8)} ${pad(avg((r) => r.secs).toFixed(1), 8)} ${pad(avg((r) => r.level).toFixed(1), 6)} ${pad((rate.reduce((s, v) => s + v, 0) / Math.max(1, rate.length)).toFixed(1), 8)} ${pad(Math.max(0, ...rate).toFixed(1), 11)}  ${part.filter((r) => !r.won).length}`,
    );
  }
  const all = rows.reduce((s, r) => s + r.attempts, 0) / rows.length;
  console.log(`overall avgTries ${all.toFixed(2)}`);
  // 按关卡类型拆开看：普通关 / 小 Boss / 大 Boss（按原型）
  const kinds = new Map<string, number[]>();
  for (const r of rows) {
    const b = bossAt(r.stage);
    const key = b ? `${b.mini ? 'mini' : 'big'} ${b.arche}` : 'normal';
    kinds.set(key, [...(kinds.get(key) ?? []), r.attempts]);
  }
  for (const [key, v] of [...kinds].sort())
    console.log(
      `  ${key.padEnd(14)} n=${pad(v.length, 4)}  avgTries ${(v.reduce((s, x) => s + x, 0) / v.length).toFixed(2)}  first ${((v.filter((x) => x === 1).length / v.length) * 100).toFixed(0)}%`,
    );
  const hard = rows.filter((r) => r.attempts >= 5).map((r) => `${r.stage}×${r.attempts}`);
  if (hard.length) console.log(`5+ tries: ${hard.join(' ')}`);
}

if (arg[0] === 'stage') {
  const n = Number(arg[1] ?? 1);
  const tries = Number(arg[2] ?? 10);
  console.log('try  won  secs   wall%  stars  score  lv  build');
  for (let a = 1; a <= tries; a++) {
    const r = botPlay(n, a, {}, parLoadout(n));
    const w = r.world;
    console.log(
      `${pad(a, 3)}  ${r.won ? ' yes' : '  no'} ${pad(r.secs.toFixed(1), 6)} ${pad(((w.wall / w.wallMax) * 100).toFixed(0), 6)} ${pad(w.stars(), 6)} ${pad(w.finalScore(), 6)} ${pad(w.level, 3)}  ${buildOf(w)}`,
    );
  }
} else if (arg[0] === 'endless') {
  const runs = Number(arg[1] ?? 10);
  console.log('seed  secs    segment  wave  lv  score   score/s  build');
  for (let s = 1; s <= runs; s++) {
    const r = botEndless(s);
    const w = r.world;
    console.log(
      `${pad(s, 4)} ${pad(r.secs.toFixed(0), 6)} ${pad(w.segment + 1, 8)} ${pad(w.wave, 5)} ${pad(w.level, 3)} ${pad(w.score, 7)} ${pad((w.score / r.secs).toFixed(1), 8)}  ${buildOf(w)}`,
    );
  }
} else if (arg[0] === 'noup') {
  const to = Number(arg[1] ?? 20);
  const rows = botCampaign(1, to, 1, 12, {}, false);
  console.log('不升级工坊：');
  for (const r of rows)
    console.log(
      `stage ${pad(r.stage, 3)}  tries ${r.attempts}  ${r.won ? 'won ' : 'STUCK'}  stars ${r.stars}  ${r.secs.toFixed(0)}s  lv ${r.level}`,
    );
  table(rows, 10);
} else {
  const every = Number(arg[0] ?? 7);
  tune.hp = Number(arg[1] ?? 1);
  tune.atk = Number(arg[2] ?? 1);
  const rows = botCampaign(1, 999, every);
  table(rows, Math.max(1, Math.round(100 / every)));
}
console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
