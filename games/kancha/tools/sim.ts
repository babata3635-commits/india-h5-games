/**
 * pnpm --filter @khelo/game-kancha sim [每隔几关抽一关=1] [血量倍数=1] [Boss 血量倍数=1]
 * 让 bot 打战役，看难度曲线：先按 10 关一段汇总，再单列每个 Boss 关（各打 SIM_BOSS_RUNS=100 局）。
 */
import { botCampaign, botPlay } from '../src/logic/bot';
import { MAX_STAGE, bossAt, bossTypeAt, tune } from '../src/logic/stage';

const every = Number(process.argv[2] ?? 1);
tune.hp = Number(process.argv[3] ?? 1);
tune.boss = Number(process.argv[4] ?? 1);
const t0 = Date.now();
const rows = botCampaign(1, MAX_STAGE, every);
type Row = (typeof rows)[number];
const table = (part: Row[], name: string) => {
  const avg = (f: (r: Row) => number) => part.reduce((s, r) => s + f(r), 0) / part.length;
  console.log(
    `${name.padEnd(9)} ${(avg((r) => +(r.attempts === 1)) * 100).toFixed(0).padStart(7)}%  ${avg(
      (r) => r.attempts,
    )
      .toFixed(2)
      .padStart(7)}  ${String(Math.max(...part.map((r) => r.attempts))).padStart(8)}  ${avg(
      (r) => r.stars,
    )
      .toFixed(2)
      .padStart(8)}  ${avg((r) => r.turns)
      .toFixed(1)
      .padStart(8)}  ${part.filter((r) => !r.won).length}`,
  );
};
console.log('stages    firstTry  avgTries  maxTries  avgStars  avgTurns  stuck');
for (let lo = 1; lo <= MAX_STAGE; lo += 10) {
  const part = rows.filter((r) => r.stage >= lo && r.stage < lo + 10);
  if (part.length) table(part, `${String(lo).padStart(3)}-${String(lo + 9).padEnd(3)}`);
}
table(rows, 'all');
table(
  rows.filter((r) => !bossAt(r.stage)),
  'normal',
);

// Boss 关单独多打几局：一次过的比例、平均要打几次（1 / 胜率）、赢的那些局平均几回合
const runs = Number(process.env.SIM_BOSS_RUNS ?? 100);
console.log('\nboss      type      winRate  ~tries  avgTurns(win)  maxTurns');
for (let n = 10; n <= MAX_STAGE; n += 10) {
  let wins = 0;
  let turns = 0;
  let maxTurns = 0;
  for (let a = 1; a <= runs; a++) {
    const f = botPlay(n, 100 + a);
    maxTurns = Math.max(maxTurns, f.turn);
    if (f.state === 'won') {
      wins++;
      turns += f.turn;
    }
  }
  console.log(
    `${String(n).padStart(3)}       ${(bossTypeAt(n) ?? '').padEnd(9)} ${((wins / runs) * 100).toFixed(0).padStart(6)}%  ${(wins ? runs / wins : Infinity).toFixed(2).padStart(6)}  ${(wins ? turns / wins : 0).toFixed(1).padStart(13)}  ${String(maxTurns).padStart(8)}`,
  );
}
console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
