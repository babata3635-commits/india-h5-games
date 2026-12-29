/**
 * pnpm --filter @khelo/game-jet exec vite-node tools/newbie.ts [到第几关=4] [每关几局=60]
 * 新手模型（手慢、常走神、一半敌弹看不见）和「把飞机放着不动」打头几关：
 * 过关率、剩几条命、场上没有敌人的时间占比（越高越冷清）、打掉几架、头 10 秒打掉几架。
 */
import { Bot, type BotOpts } from '../src/logic/bot';
import { makeStage } from '../src/logic/stage';
import { DT, World } from '../src/logic/world';

const upTo = Number(process.argv[2] ?? 4);
const N = Number(process.argv[3] ?? 60);
const MODELS: Record<string, BotOpts | null> = {
  newbie: { speed: 260, lapse: 0.45, margin: 0, blind: 0.5, react: 0.6 },
  still: null, // 手指不动
};
for (const [name, opts] of Object.entries(MODELS))
  for (let n = 1; n <= upTo; n++) {
    let won = 0;
    let hp = 0;
    let empty = 0;
    let ticks = 0;
    let kills = 0;
    let kills10 = 0;
    let secs = 0;
    for (let a = 1; a <= N; a++) {
      const w = new World(makeStage(n), null, 'truck');
      const bot = opts ? new Bot(n * 131 + a, opts) : null;
      let k10 = -1;
      let g = 0;
      while (w.state === 'play' && g++ < 300 / DT) {
        w.step(bot ? bot.think(w) : null);
        ticks++;
        if (w.enemies.length === 0) empty++;
        if (k10 < 0 && w.time >= 10) k10 = w.kills;
      }
      if (w.state === 'won') won++;
      hp += Math.max(0, w.player.hp);
      kills += w.kills;
      kills10 += Math.max(0, k10);
      secs += w.time;
    }
    console.log(
      name.padEnd(7),
      `stage ${n}`,
      `win ${((won / N) * 100).toFixed(0)}%`.padStart(9),
      `hp ${(hp / N).toFixed(1)}`.padStart(7),
      `secs ${(secs / N).toFixed(0)}`.padStart(8),
      `empty ${((empty / ticks) * 100).toFixed(0)}%`.padStart(10),
      `kills ${(kills / N).toFixed(0)}`.padStart(9),
      `in first 10s ${(kills10 / N).toFixed(1)}`,
    );
  }
