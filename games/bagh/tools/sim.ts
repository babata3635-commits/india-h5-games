/**
 * pnpm --filter @khelo/game-bagh sim [到第几关=100] [血量倍数=1] [打几遍战役=12] [Boss 关试几局=200]
 * 让 bot 打整个战役（每关的金币都花在工坊上），看难度曲线。每 10 关一行：
 *   普通关 / Boss 关各自的平均尝试次数和一次通过率（多遍战役平均，每遍换一批种子）。
 * 后面再打印：
 *   · 第 50、100 关（和每个 Boss 关）用第一遍战役打到那里时的工坊等级，连打 N 局的一次通过率；
 *   · 懒 bot（不捡道具、不点陷阱、不躲预警）打整个战役的每段平均次数（下限）；
 *   · 懒 bot、工坊全 0、每 0.2 秒操作一次，打 1–20 关的通过率（新手期不能变难）。
 */
import { MAX_STAGE, mixSeed } from '../../_kit/src/td';
import { botCampaign, botPlay, type CampaignRow } from '../src/logic/bot';
import { tune } from '../src/logic/stage';

const to = Math.min(MAX_STAGE, Number(process.argv[2] ?? MAX_STAGE));
tune.hp = Number(process.argv[3] ?? 1);
const laps = Number(process.argv[4] ?? 12);
const bossTries = Number(process.argv[5] ?? 200);

const t0 = Date.now();
const all: CampaignRow[][] = [];
let stuck = 0;
for (let salt = 0; salt < laps; salt++) {
  const { rows } = botCampaign(to, 40, undefined, 1, salt);
  if (rows[rows.length - 1]!.stage < to || rows[rows.length - 1]!.hearts <= 0) stuck++;
  all.push(rows);
}
const pct = (x: number) => `${(x * 100).toFixed(0)}%`.padStart(5);
const avg = (list: number[]) => (list.length ? list.reduce((s, x) => s + x, 0) / list.length : NaN);

console.log(`hp ${tune.hp}, ${laps} 遍战役`);
console.log(
  '关卡      普通关:一次过  平均次数  最多 |  Boss关:一次过  平均次数  最多 |  平均剩心  平均用时',
);
for (let from = 1; from <= to; from += 10) {
  const part = all.flatMap((rows) => rows.filter((r) => r.stage >= from && r.stage < from + 10));
  const normal = part.filter((r) => r.stage % 10 !== 0);
  const boss = part.filter((r) => r.stage % 10 === 0);
  const line = (rows: CampaignRow[]) =>
    rows.length
      ? `${pct(rows.filter((r) => r.attempts === 1).length / rows.length)}      ${avg(
          rows.map((r) => r.attempts),
        )
          .toFixed(2)
          .padStart(5)}    ${String(Math.max(...rows.map((r) => r.attempts))).padStart(3)}`
      : '    -          -      -';
  console.log(
    `${String(from).padStart(3)}-${String(Math.min(to, from + 9)).padEnd(4)}        ${line(normal)} |         ${line(boss)} |    ${avg(
      part.map((r) => r.hearts),
    ).toFixed(2)}    ${avg(part.map((r) => r.time)).toFixed(0)}s`,
  );
}
const first = all[0]!;
console.log(
  `${laps} 遍里卡住 ${stuck} 遍；第一遍打到 ${first[first.length - 1]!.stage}，最后的工坊等级 ${first[first.length - 1]!.levels.join(',')}`,
);

console.log(`\nBoss 关一次通过率（第一遍战役打到那里时的工坊等级，各 ${bossTries} 局）：`);
const out: string[] = [];
for (const r of first) {
  if (r.stage % 10 !== 0) continue;
  let wins = 0;
  for (let i = 0; i < bossTries; i++)
    if (botPlay(r.stage, r.levels, mixSeed(r.stage, 5000 + i)).won) wins++;
  out.push(`${r.stage}:${pct(wins / bossTries).trim()}`);
}
console.log(out.join('  '));

// 懒 bot（不捡不点不躲）打整个战役：下限
{
  const lazyLaps = Math.max(1, Math.round(laps / 2));
  const rows = [];
  let lazyStuck = 0;
  for (let salt = 0; salt < lazyLaps; salt++) {
    const got = botCampaign(to, 40, undefined, 1, salt, { lazy: true }).rows;
    if (got[got.length - 1]!.stage < to || got[got.length - 1]!.hearts <= 0) lazyStuck++;
    rows.push(...got);
  }
  const cells: string[] = [];
  for (let from = 1; from <= to; from += 10) {
    const part = rows.filter((r) => r.stage >= from && r.stage < from + 10);
    const normal = avg(part.filter((r) => r.stage % 10 !== 0).map((r) => r.attempts));
    const boss = avg(part.filter((r) => r.stage % 10 === 0).map((r) => r.attempts));
    cells.push(`${from}-${Math.min(to, from + 9)}: ${normal.toFixed(2)}/${boss.toFixed(2)}`);
  }
  console.log(
    `\n懒 bot 打整个战役（${lazyLaps} 遍，卡住 ${lazyStuck} 遍），每段平均次数 普通关/Boss关：`,
  );
  console.log(cells.join('  '));
}

const lazyTo = Math.min(20, to);
const lazyTries = 10;
const zero = [0, 0, 0, 0, 0, 0];
const lazy: string[] = [];
let lazyWins = 0;
for (let n = 1; n <= lazyTo; n++) {
  let wins = 0;
  for (let i = 0; i < lazyTries; i++)
    if (botPlay(n, zero, mixSeed(n, 9000 + i), n, { lazy: true, dt: 0.2 }).won) wins++;
  lazyWins += wins;
  lazy.push(`${n}:${wins}`);
}
console.log(
  `\n懒 bot、工坊全 0、0.2 秒一操作，1–${lazyTo} 关各 ${lazyTries} 局赢几局（合计 ${pct(lazyWins / (lazyTo * lazyTries)).trim()}）：`,
);
console.log(lazy.join(' '));
console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
