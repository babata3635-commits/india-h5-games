/**
 * vite-node tools/probe.ts boss [关卡号,关卡号…] [每关几局=40]   —— Boss 关胜率（环境变量 K=Boss 血倍数 FEED=压下来的砖血倍数）
 * vite-node tools/probe.ts hard [几次以上算难=4]                 —— 列出 bot 打得最吃力的普通关
 * vite-node tools/probe.ts items [每关几局=3]                    —— 每 10 关一段：平均每局捡到 / 用掉多少个存着用的道具
 * vite-node tools/probe.ts rates [每关几局=20] [低于多少列出来=0.7] —— 普通关每关的胜率，列出偏难的
 */
import { makeRng } from '../../_kit/src/td';
import { botAngle, botCampaign, botItem, botPlay, newCooldowns } from '../src/logic/bot';
import { Field, ITEM_KINDS } from '../src/logic/field';
import { MAX_STAGE, bossTypeAt, makeStage, tune } from '../src/logic/stage';

const mode = process.argv[2] ?? 'hard';
if (mode === 'boss') {
  tune.boss = Number(process.env.K ?? 1);
  tune.feed = Number(process.env.FEED ?? 1);
  const list = (process.argv[3] ?? '10,20,30,40,50,60,70,80,90,100').split(',').map(Number);
  const runs = Number(process.argv[4] ?? 40);
  for (const n of list) {
    let wins = 0;
    let turns = 0;
    let lostTurns = 0;
    let maxTurns = 0;
    for (let a = 1; a <= runs; a++) {
      const f = botPlay(n, 100 + a);
      maxTurns = Math.max(maxTurns, f.turn);
      if (f.state === 'won') {
        wins++;
        turns += f.turn;
      } else lostTurns += f.turn;
    }
    console.log(
      n,
      bossTypeAt(n),
      `win ${((wins / runs) * 100).toFixed(0)}%`,
      `turns(win) ${(wins ? turns / wins : 0).toFixed(1)}`,
      `turns(lost) ${(runs - wins ? lostTurns / (runs - wins) : 0).toFixed(1)}`,
      `max ${maxTurns}`,
    );
  }
} else if (mode === 'rates') {
  const runs = Number(process.argv[3] ?? 20);
  const under = Number(process.argv[4] ?? 0.7);
  let sum = 0;
  let tries = 0;
  let count = 0;
  let min = 1;
  const low: string[] = [];
  for (let n = 1; n <= MAX_STAGE; n++) {
    if (bossTypeAt(n)) continue;
    let wins = 0;
    for (let a = 1; a <= runs; a++) if (botPlay(n, 200 + a).state === 'won') wins++;
    const rate = wins / runs;
    sum += rate;
    tries += 1 / Math.max(rate, 1 / (2 * runs));
    count++;
    min = Math.min(min, rate);
    if (rate < under || (n < 10 && rate < 0.9)) low.push(`${n}:${rate.toFixed(2)}`);
  }
  console.log(
    'avg win',
    (sum / count).toFixed(3),
    'avg tries',
    (tries / count).toFixed(2),
    'min',
    min.toFixed(2),
  );
  console.log('low', low.join(' '));
} else if (mode === 'items') {
  const runs = Number(process.argv[3] ?? 3);
  console.log(
    'stages    got: fire pierce freeze blast | used: fire pierce freeze blast | left  noItemStages',
  );
  for (let lo = 1; lo <= MAX_STAGE; lo += 10) {
    const got = { fire: 0, pierce: 0, freeze: 0, blast: 0 };
    const used = { fire: 0, pierce: 0, freeze: 0, blast: 0 };
    let left = 0;
    let games = 0;
    let none = 0;
    for (let n = lo; n < lo + 10; n++) {
      let any = false;
      for (let a = 1; a <= runs; a++) {
        const f = new Field(makeStage(n));
        const noise = makeRng(n * 131 + a).next;
        const cd = newCooldowns();
        while (f.state === 'aim' && f.turn < 80) {
          const k = botItem(f, cd);
          if (k) used[k]++;
          const before = { ...f.stock };
          if (f.state === 'aim') f.runTurn(botAngle(f, noise));
          for (const kind of ITEM_KINDS) {
            got[kind] += f.stock[kind] - before[kind];
            if (f.stock[kind] > before[kind]) any = true;
            if (cd[kind] > 0) cd[kind]--;
          }
        }
        left += ITEM_KINDS.reduce((s, kind) => s + f.stock[kind], 0);
        games++;
      }
      if (!any) none++;
    }
    const cols = (o: Record<string, number>) =>
      ITEM_KINDS.map((k) => (o[k]! / games).toFixed(2).padStart(6)).join(' ');
    console.log(
      `${String(lo).padStart(3)}-${String(lo + 9).padEnd(3)}      ${cols(got)}   |     ${cols(used)}   | ${(left / games).toFixed(2)}  ${none}`,
    );
  }
} else {
  const limit = Number(process.argv[3] ?? 4);
  const rows = botCampaign(1, MAX_STAGE, 1);
  const hard = rows.filter((r) => r.attempts >= limit);
  for (const r of hard) {
    const s = makeStage(r.stage);
    console.log(r.stage, r.attempts, r.won, `rows${s.rows.length} balls${s.balls} pow${s.power}`);
    if (!r.won)
      console.log(
        s.rows
          .map((row) =>
            row
              .map((x) =>
                x
                  ? x.kind === 'brick'
                    ? String(Math.round((x.hp / (s.balls * s.power)) * 10)).padStart(2)
                    : (x.mob ?? x.kind).slice(0, 2)
                  : ' .',
              )
              .join(' '),
          )
          .join('\n'),
      );
  }
  const avg = rows.reduce((s, r) => s + r.attempts, 0) / rows.length;
  const stars = rows.reduce((s, r) => s + r.stars, 0) / rows.length;
  console.log('avg tries', avg.toFixed(2), 'stars', stars.toFixed(2), 'hard', hard.length);
}
