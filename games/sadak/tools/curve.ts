/**
 * pnpm --filter @khelo/game-sadak exec vite-node tools/curve.ts [每关局数=6] [rival] [boss] [traps] [enemies]
 * 100 关逐关跑两种水平的机器人（ref = 调难度用的熟手，novice = 新手），按章节打印胜率；Boss 关单独一列。
 * 期望次数 ≈ 1 / 胜率。
 */
import { Bot, type BotOpts } from '../src/logic/bot';
import { DT, Race } from '../src/logic/race';
import { MAX_STAGE, makeStage, thingTune, tune } from '../src/logic/stage';

const a = process.argv.slice(2).map(Number);
const N = a[0] || 6;
tune.rival = a[1] || 0;
tune.boss = a[2] || 0;
thingTune.traps = a[3] ?? 1;
thingTune.enemies = a[4] ?? 1;
const skills: Record<string, BotOpts> = {
  ref: {},
  novice: { react: 0.45, lapse: 0.1, noise: 0.5 },
};
const t0 = Date.now();
const win: Record<string, number[]> = { ref: [], novice: [] };
for (const [name, o] of Object.entries(skills))
  for (let n = 1; n <= MAX_STAGE; n++) {
    let w = 0;
    for (let k = 1; k <= N; k++) {
      const r = new Race(makeStage(n));
      const bot = new Bot(n * 977 + k * 13, o);
      for (let t = 0; t < 400 / DT && r.state !== 'finished'; t++) {
        r.step(bot.think(r));
        if (r.hopeless) break;
      }
      if (r.result?.cleared) w++;
    }
    win[name]!.push(w / N);
  }
const pct = (v: number) => `${String(Math.round(v * 100)).padStart(3)}%`;
console.log('chapter   ref(1-9) ref-boss   novice(1-9) novice-boss   novice-worst');
for (let c = 0; c < 10; c++) {
  const row = (s: string) => {
    const xs = win[s]!.slice(c * 10, c * 10 + 9);
    return [xs.reduce((x, y) => x + y, 0) / xs.length, win[s]![c * 10 + 9]!, Math.min(...xs)];
  };
  const r = row('ref');
  const v = row('novice');
  console.log(
    `${String(c * 10 + 1).padStart(3)}-${String(c * 10 + 10).padEnd(4)}  ${pct(r[0]!)}     ${pct(r[1]!)}        ${pct(v[0]!)}       ${pct(v[1]!)}         ${pct(v[2]!)}`,
  );
}
console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s`);
