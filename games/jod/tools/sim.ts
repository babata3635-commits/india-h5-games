/** pnpm --filter @khelo/game-jod sim [到第几关] [富余倍数]：让 bot 打整个战役，看难度曲线。 */
import { botCampaign } from '../src/logic/bot';
import { tune } from '../src/logic/stage';

tune.pad = Number(process.argv[3] ?? 1);
const to = Number(process.argv[2] ?? 999);
const t0 = Date.now();
const rows = botCampaign(to);
const bucket = 50;
console.log('stages   firstTry  avgTries  maxTries  avgStars  avgMoves  stuck');
for (let i = 0; i < rows.length; i += bucket) {
  const part = rows.slice(i, i + bucket);
  const avg = (f: (r: (typeof rows)[number]) => number) =>
    part.reduce((s, r) => s + f(r), 0) / part.length;
  console.log(
    `${String(part[0]!.stage).padStart(3)}-${String(part[part.length - 1]!.stage).padEnd(4)} ${(avg((r) => +(r.attempts === 1)) * 100).toFixed(0).padStart(6)}%  ${avg(
      (r) => r.attempts,
    )
      .toFixed(2)
      .padStart(7)}  ${String(Math.max(...part.map((r) => r.attempts))).padStart(8)}  ${avg(
      (r) => r.stars,
    )
      .toFixed(2)
      .padStart(8)}  ${avg((r) => r.moves)
      .toFixed(0)
      .padStart(8)}  ${part.filter((r) => !r.won).length}`,
  );
}
console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
