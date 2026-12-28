import { Bot } from '../src/logic/bot';
import { DT, Race } from '../src/logic/race';
import { makeStage } from '../src/logic/stage';
for (const n of process.argv[2]!.split(',').map(Number)) {
  const c: Record<string, number> = {}; let w = 0; let rank = 0; const N = 8;
  for (let k = 1; k <= N; k++) {
    const r = new Race(makeStage(n)); const bot = new Bot(n * 977 + k * 13, { react: 0.45, lapse: 0.1, noise: 0.5 });
    for (let t = 0; t < 400 / DT && r.state !== 'finished'; t++) {
      for (const e of r.step(bot.think(r))) if ((e.t === 'crash' || e.t === 'trap') && e.rider === 0) { const key = e.t + ':' + ('what' in e ? e.what : e.kind); c[key] = (c[key] ?? 0) + 1 / N; }
      if (r.hopeless) break;
    }
    if (r.result?.cleared) w++; rank += r.result?.rank ?? 6;
  }
  console.log(n, w + '/' + N, 'rank', (rank / N).toFixed(1), Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '));
}
