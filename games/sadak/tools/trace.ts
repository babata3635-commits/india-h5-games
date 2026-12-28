import { Bot } from '../src/logic/bot';
import { Race, DT } from '../src/logic/race';
import { makeStage } from '../src/logic/stage';
const n = Number(process.argv[2] ?? 10);
const st = makeStage(n);
console.log(st.rivals.map((r) => `${r.name}${r.boss ? '*' : ''} ${r.top}`).join(', '));
const r = new Race(st); const bot = new Bot(n * 131 + 1);
const b = r.riders.find((x) => x.boss)!;
for (let t = 0; t < 400 / DT && r.state !== 'finished'; t++) {
  const ev = r.step(bot.think(r));
  for (const e of ev) if (e.t === 'boss' || e.t === 'crash' || e.t === 'trap') console.log(r.time.toFixed(1), JSON.stringify(e));
  if (t % 300 === 0) console.log(r.time.toFixed(1), 'player', r.player.z.toFixed(0), (r.player.speed*3.6).toFixed(0), 'boss', b.z.toFixed(0), (b.speed*3.6).toFixed(0), 'rank', r.rank);
}
console.log(JSON.stringify(r.result));
