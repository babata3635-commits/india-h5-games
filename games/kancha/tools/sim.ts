/** pnpm --filter @khelo/game-kancha sim [每隔几关抽一关] [血量倍数]：让 bot 打战役，看难度曲线。 */
import { botCampaign } from '../src/logic/bot';
import { tune } from '../src/logic/stage';

const every = Number(process.argv[2] ?? 7);
tune.hp = Number(process.argv[3] ?? 1);
const t0 = Date.now();
const rows = botCampaign(1, 999, every);
const bucket = Math.max(1, Math.round(100 / every));
console.log('stages    firstTry  avgTries  maxTries  avgStars  avgTurns  stuck');
for (let i = 0; i < rows.length; i += bucket) {
  const part = rows.slice(i, i + bucket);
  const avg = (f: (r: (typeof rows)[number]) => number) =>
    part.reduce((s, r) => s + f(r), 0) / part.length;
  console.log(
    `${String(part[0]!.stage).padStart(3)}-${String(part[part.length - 1]!.stage).padEnd(4)} ${(avg((r) => +(r.attempts === 1)) * 100).toFixed(0).padStart(7)}%  ${avg(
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
}
console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`);
