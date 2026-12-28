/**
 * pnpm --filter @khelo/game-jod sim [到第几关=100] [富余倍数=1]：让 bot 打整个战役，看难度曲线。
 * firstTry / avgTries / maxTries 是 bot 真打一遍战役的结果（每关只有一个样本，Boss 那几行尤其看运气）；
 * win% 是每关各打 PAR_TRIES 局的过关率，比单次的 firstTry 更准。
 */
import { botCampaign, botNeed } from '../src/logic/bot';
import { PAR_TRIES } from '../src/logic/par';
import { MAX_STAGE, bossAt, tune } from '../src/logic/stage';

tune.pad = Number(process.argv[3] ?? 1);
const to = Number(process.argv[2] ?? MAX_STAGE);
const t0 = Date.now();
const rows = botCampaign(to).map((r) => {
  let wins = 0;
  for (let a = 1; a <= PAR_TRIES; a++) if (botNeed(r.stage, a) <= r.moves) wins++;
  return { ...r, rate: wins / PAR_TRIES };
});
type Row = (typeof rows)[number];
const line = (name: string, part: Row[]) => {
  if (!part.length) return;
  const avg = (f: (r: Row) => number) => part.reduce((s, r) => s + f(r), 0) / part.length;
  console.log(
    `${name.padEnd(9)} ${(avg((r) => +(r.attempts === 1)) * 100).toFixed(0).padStart(6)}%  ${avg(
      (r) => r.attempts,
    )
      .toFixed(2)
      .padStart(7)}  ${String(Math.max(...part.map((r) => r.attempts))).padStart(8)}  ${avg(
      (r) => r.stars,
    )
      .toFixed(2)
      .padStart(8)}  ${avg((r) => r.moves)
      .toFixed(0)
      .padStart(
        8,
      )}  ${(avg((r) => r.rate) * 100).toFixed(0).padStart(4)}%  ${part.filter((r) => !r.won).length}`,
  );
};
console.log('stages    firstTry  avgTries  maxTries  avgStars  avgMoves   win%  unwon');
// 每 10 关一段（不含 Boss 关），再单列各种 Boss 和总计
for (let i = 0; i < rows.length; i += 10) {
  const part = rows.slice(i, i + 10).filter((r) => !bossAt(r.stage));
  if (part.length)
    line(
      `${String(i + 1).padStart(3, '0')}-${String(Math.min(to, i + 10) - 1).padStart(3, '0')}`,
      part,
    );
}
line(
  'normal',
  rows.filter((r) => !bossAt(r.stage)),
);
line(
  'mini boss',
  rows.filter((r) => bossAt(r.stage) === 'mini'),
);
line(
  'boss 50',
  rows.filter((r) => r.stage === 50),
);
line(
  'boss 100',
  rows.filter((r) => r.stage === 100),
);
line('all', rows);
console.log(
  'boss tries: ' +
    rows
      .filter((r) => bossAt(r.stage))
      .map((r) => `${r.stage}→${r.attempts} (${(r.rate * 100).toFixed(0)}%)`)
      .join('  '),
);
console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
