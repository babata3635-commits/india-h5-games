import { Bot, botPlay } from '/home/user/india-h5-games/games/sadak/src/logic/bot';
import { Race, DT } from '/home/user/india-h5-games/games/sadak/src/logic/race';
import { makeStage, tune } from '/home/user/india-h5-games/games/sadak/src/logic/stage';
const items = process.argv[2] !== 'noitems';
tune.rival = Number(process.argv[3] ?? 0);
const stages = (process.argv[4] ?? '5,10,15,20,30,40,50,55,60,70,80,90,95,100').split(',').map(Number);
for (const n of stages) {
  let wins = 0, crashes = 0, traps = 0, rank = 0, beaten = 0; const N = 8;
  const evc: Record<string, number> = {};
  for (let a = 1; a <= N; a++) {
    const r = new Race(makeStage(n)); const bot = new Bot(n * 131 + a, { items });
    for (let t = 0; t < 400 / DT && r.state !== 'finished'; t++) {
      for (const e of r.step(bot.think(r))) { const k = e.t === 'boss' ? 'boss:' + e.move : e.t; if (['boss','use','pickup','knock','trap','zap','smash','blind'].includes(e.t)) evc[k] = (evc[k] ?? 0) + 1; }
      if (r.hopeless) break;
    }
    if (r.result?.cleared) wins++;
    if (r.result?.bossBeaten) beaten++;
    crashes += r.stats.crashes; rank += r.result?.rank ?? 6;
  }
  console.log(n, `win ${wins}/${N}`, `beat ${beaten}`, `crash ${(crashes/N).toFixed(1)}`, `rank ${(rank/N).toFixed(1)}`, JSON.stringify(Object.fromEntries(Object.entries(evc).map(([k,v])=>[k,+(v/N).toFixed(1)]))));
}
