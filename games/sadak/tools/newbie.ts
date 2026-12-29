/**
 * pnpm --filter @khelo/game-sadak exec vite-node tools/newbie.ts [到第几关=4] [每关几局=40]
 * 比 curve.ts 的 novice 更差的两种新手打头几关：过关率（前三名）、平均名次、用时。
 */
import { Bot, type BotOpts } from '../src/logic/bot';
import { DT, Race } from '../src/logic/race';
import { makeStage } from '../src/logic/stage';

const upTo = Number(process.argv[2] ?? 4);
const N = Number(process.argv[3] ?? 40);
const MODELS: Record<string, BotOpts> = {
  novice: { react: 0.45, lapse: 0.1, noise: 0.5 },
  clumsy: { react: 0.7, lapse: 0.3, noise: 0.9, items: false },
  lost: { react: 1.0, lapse: 0.5, noise: 1.4, items: false },
};
for (const [name, o] of Object.entries(MODELS))
  for (let n = 1; n <= upTo; n++) {
    let win = 0;
    let rank = 0;
    let time = 0;
    for (let k = 1; k <= N; k++) {
      const r = new Race(makeStage(n));
      const bot = new Bot(n * 977 + k * 13, o);
      for (let t = 0; t < 400 / DT && r.state !== 'finished'; t++) r.step(bot.think(r));
      if (r.result?.cleared) win++;
      rank += r.result?.rank ?? 6;
      time += r.result?.time ?? 400;
    }
    console.log(
      name.padEnd(7),
      `stage ${n}`,
      `win ${((win / N) * 100).toFixed(0)}%`.padStart(9),
      `rank ${(rank / N).toFixed(1)}`.padStart(9),
      `secs ${(time / N).toFixed(0)}`.padStart(9),
    );
  }
