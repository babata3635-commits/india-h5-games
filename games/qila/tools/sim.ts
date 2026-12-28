/**
 * pnpm --filter @khelo/game-qila sim [到第几关=100] [血量倍数=1] [lazy] [每关几个种子=40]
 * 让 bot（会去工坊花钱的那个）打整个战役，看难度曲线：每 10 关一行。
 *   tries / maxTries = 战役里实际打了几次（每关只有一个样本，抖动大）；
 *   firstTry = 用 bot 走到这一关时的工坊等级，换多个种子打的一次通过率（稳定，调参看这个）；
 *   estTries = 1 / firstTry（按重打不升级算，偏保守）；worst = 这一段里一次通过率最低的那一关。
 * 之后单列每个 Boss 关。第三个参数写 lazy = 懒 bot（不捡道具、不点陷阱、不躲）。
 * 最后是新手期检验：懒 bot、工坊全 0、每 0.2 秒操作一次，打 1–20 关各 20 局。
 */
import { bossKind } from '../../_kit/src/td';
import { botCampaign, botFirstTry, botPlay } from '../src/logic/bot';
import { bossAt } from '../src/logic/defs';
import { tune } from '../src/logic/stage';

tune.hp = Number(process.argv[3] ?? 1) || 1;
const lazy = process.argv[4] === 'lazy';
const to = Number(process.argv[2] ?? 100) || 100;
const seeds = Number(process.argv[5]) || 40;
const t0 = Date.now();
const { rows, save } = botCampaign(to, 40, undefined, 1, { lazy });
const rate = rows.map((r) =>
  botFirstTry(r.stage, r.levels, bossKind(r.stage) ? seeds * 5 : seeds, { lazy }),
);
const pct = (v: number) => `${(v * 100).toFixed(0)}%`;

console.log(
  `bot: ${lazy ? 'lazy' : 'normal'}, hp x${tune.hp}, ${seeds} seeds / stage (Boss 关 ${seeds * 5})`,
);
console.log('普通关（不含 Boss 关）');
console.log('stages    tries  maxTries  firstTry  estTries  worst      avgTime');
const all = { tries: 0, first: 0, n: 0 };
for (let i = 0; i < rows.length; i += 10) {
  const idx = rows
    .slice(i, i + 10)
    .map((_, k) => i + k)
    .filter((k) => !bossKind(rows[k]!.stage));
  if (!idx.length) continue;
  const tries = idx.reduce((s, k) => s + rows[k]!.attempts, 0) / idx.length;
  const max = Math.max(...idx.map((k) => rows[k]!.attempts));
  const first = idx.reduce((s, k) => s + rate[k]!, 0) / idx.length;
  const est = idx.reduce((s, k) => s + 1 / Math.max(0.02, rate[k]!), 0) / idx.length;
  const worst = idx.reduce((m, k) => (rate[k]! < rate[m]! ? k : m), idx[0]!);
  const time = idx.reduce((s, k) => s + rows[k]!.time, 0) / idx.length;
  all.tries += tries * idx.length;
  all.first += first * idx.length;
  all.n += idx.length;
  const label = `${String(rows[i]!.stage).padStart(3)}-${String(rows[Math.min(rows.length, i + 10) - 1]!.stage).padEnd(3)}`;
  console.log(
    `${label}   ${tries.toFixed(2).padStart(5)}  ${String(max).padStart(8)}  ${pct(first).padStart(8)}  ${est.toFixed(2).padStart(8)}  ${`#${rows[worst]!.stage} ${pct(rate[worst]!)}`.padEnd(9)}  ${time.toFixed(0).padStart(6)}s`,
  );
}
console.log(
  `合计       ${(all.tries / all.n).toFixed(2).padStart(5)}            ${pct(all.first / all.n).padStart(8)}`,
);
console.log('\nBoss 关');
console.log('stage boss       kind   tries  firstTry  estTries');
rows.forEach((r, k) => {
  const kind = bossKind(r.stage);
  if (!kind) return;
  const b = bossAt(r.stage)!;
  console.log(
    `${String(r.stage).padStart(5)} ${(b.id + (b.enraged ? '*' : '')).padEnd(10)} ${kind.padEnd(5)} ${String(r.attempts).padStart(6)}  ${pct(rate[k]!).padStart(8)}  ${(1 / Math.max(0.02, rate[k]!)).toFixed(2).padStart(8)}`,
  );
});
const last = rows[rows.length - 1]!;
console.log(
  `\nreached ${last.stage}${last.hearts > 0 ? '' : ' (stuck)'}; levels ${save.levels.join(',')}; ${((Date.now() - t0) / 1000).toFixed(1)}s`,
);

// 新手期：不升级、不捡不点、手慢
const zero = [0, 0, 0, 0, 0, 0];
let wins = 0;
let total = 0;
const fails: string[] = [];
for (let n = 1; n <= Math.min(20, to); n++) {
  let w = 0;
  for (let a = 1; a <= 20; a++)
    if (botPlay(n, zero, a * 7919 + n, n, { lazy: true, step: 0.2 }).won) w++;
  wins += w;
  total += 20;
  if (w < 20) fails.push(`${n}:${w}/20`);
}
console.log(
  `新手期（懒 bot、工坊全 0、step 0.2）1–20 关：${wins}/${total}${fails.length ? `；没全过的 ${fails.join(' ')}` : ''}`,
);
