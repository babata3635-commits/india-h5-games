/**
 * pnpm --filter @khelo/game-bhoot exec vite-node tools/newbie.ts [到第几关=3] [每关几局=40]
 * 新手模型（手慢、常走神、乱选卡、不用道具）打头几关：过关率、结束时墙血、时长，以及场上有几只鬼（越接近 0 越冷清）。
 */
import { Bot } from '../src/logic/bot';
import { makeStage } from '../src/logic/stage';
import { DT, World } from '../src/logic/world';
import { mixSeed } from '../../_kit/src/td';

const upTo = Number(process.argv[2] ?? 3);
const N = Number(process.argv[3] ?? 40);
const MODELS = {
  newbie: { speed: 220, lapse: 0.5, skill: 0, bombAt: 0, merge: false },
  idle: { speed: 0, lapse: 1, skill: 0, bombAt: 0, merge: false }, // 完全不动
};
for (const [name, opts] of Object.entries(MODELS))
  for (let n = 1; n <= upTo; n++) {
    let won = 0;
    let wall = 0;
    let secs = 0;
    let empty = 0;
    let ticks = 0;
    let first10 = 0;
    for (let a = 1; a <= N; a++) {
      const w = new World(makeStage(n), { loadout: {}, cardSeed: mixSeed(n, a) });
      const bot = new Bot(n * 131 + a, opts);
      let g = 0;
      while (g++ < 720 / DT) {
        if (w.state === 'pick') bot.pick(w);
        else if (w.state === 'play') {
          w.step(bot.think(w));
          ticks++;
          if (w.ghosts.length === 0) empty++;
          if (w.time < 10) first10 += w.ghosts.length * DT;
        } else break;
      }
      if (w.state === 'won') won++;
      wall += w.wall / w.wallMax;
      secs += w.time;
    }
    console.log(
      name.padEnd(7),
      `stage ${n}`,
      `win ${((won / N) * 100).toFixed(0)}%`.padStart(9),
      `wall ${((wall / N) * 100).toFixed(0)}%`.padStart(10),
      `secs ${(secs / N).toFixed(0)}`.padStart(9),
      `empty ${((empty / ticks) * 100).toFixed(0)}%`.padStart(10),
      `ghosts in first 10s ${(first10 / N / 10).toFixed(1)}`,
    );
  }
