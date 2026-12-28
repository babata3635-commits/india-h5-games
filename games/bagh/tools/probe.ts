/**
 * 调参用：pnpm --filter @khelo/game-bagh exec vite-node tools/probe.ts [从=1] [到=100] [打几遍战役=10] [血量倍数=1]
 * 多遍战役里每关的平均尝试次数 + 主题，只打印偏难的（平均 ≥ 1.4 次）和 Boss 关，用来找断崖。
 */
import { botCampaign } from '../src/logic/bot';
import { makeStage, tune } from '../src/logic/stage';

const from = Number(process.argv[2] ?? 1);
const to = Number(process.argv[3] ?? 100);
const laps = Number(process.argv[4] ?? 10);
tune.hp = Number(process.argv[5] ?? 1);
const sum = new Array<number>(to + 1).fill(0);
const max = new Array<number>(to + 1).fill(0);
for (let salt = 0; salt < laps; salt++)
  for (const r of botCampaign(to, 40, undefined, 1, salt + 100).rows) {
    sum[r.stage]! += r.attempts;
    max[r.stage] = Math.max(max[r.stage]!, r.attempts);
  }
for (let n = from; n <= to; n++) {
  const s = makeStage(n);
  const a = sum[n]! / laps;
  if (a < 1.4 && !s.boss) continue;
  console.log(
    `${String(n).padStart(3)} 平均 ${a.toFixed(2)} 最多 ${String(max[n]).padStart(2)}  ${s.theme.join('+')} ${s.bossId ?? ''}${s.enraged ? '(狂暴)' : ''}`,
  );
}
