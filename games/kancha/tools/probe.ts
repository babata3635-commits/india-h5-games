/**
 * vite-node tools/probe.ts boss [关卡号,关卡号…] [每关几局=40]   —— Boss 关胜率（环境变量 K=Boss 血倍数 FEED=压下来的砖血倍数）
 * vite-node tools/probe.ts hard [几次以上算难=4]                 —— 列出 bot 打得最吃力的普通关
 */
import { botCampaign, botPlay } from '../src/logic/bot';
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
