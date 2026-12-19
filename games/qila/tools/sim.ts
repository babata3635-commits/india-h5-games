/** pnpm --filter @khelo/game-qila sim [到第几关]：让 bot 打整个战役，看难度曲线。 */
import { botCampaign } from '../src/logic/bot';
import { tune } from '../src/logic/stage';

tune.hp = Number(process.argv[3] ?? 1);

const to = Number(process.argv[2] ?? 999);
const t0 = Date.now();
const { rows, save } = botCampaign(to);
const bucket = 50;
console.log('stages   firstTry  avgTries  maxTries  avgHearts  avgTime');
for (let i = 0; i < rows.length; i += bucket) {
  const part = rows.slice(i, i + bucket);
  const first = part.filter((r) => r.attempts === 1).length / part.length;
  const avg = part.reduce((s, r) => s + r.attempts, 0) / part.length;
  const max = Math.max(...part.map((r) => r.attempts));
  const hearts = part.reduce((s, r) => s + r.hearts, 0) / part.length;
  const time = part.reduce((s, r) => s + r.time, 0) / part.length;
  console.log(
    `${String(part[0]!.stage).padStart(3)}-${String(part[part.length - 1]!.stage).padEnd(4)} ${(first * 100).toFixed(0).padStart(6)}%  ${avg.toFixed(2).padStart(7)}  ${String(max).padStart(8)}  ${hearts.toFixed(2).padStart(9)}  ${time.toFixed(0).padStart(6)}s`,
  );
}
const last = rows[rows.length - 1]!;
console.log(
  `reached ${last.stage}${last.hearts > 0 ? '' : ' (stuck)'}; levels ${save.levels.join(',')}; ${((Date.now() - t0) / 1000).toFixed(1)}s`,
);
