/** 调参用：按“关卡号 % 10”统计 bot 的首次通过率。 */
import { botCampaign } from '../src/logic/bot';
import { tune } from '../src/logic/stage';

tune.hp = Number(process.argv[3] ?? 1);
const { rows } = botCampaign(Number(process.argv[2] ?? 999), 60);
const by: number[][] = Array.from({ length: 10 }, () => []);
for (const r of rows) by[r.stage % 10]!.push(r.attempts);
console.log(
  by
    .map(
      (a, i) =>
        `${i}:${(a.reduce((s, x) => s + x, 0) / Math.max(1, a.length)).toFixed(2)}/${Math.max(0, ...a)}`,
    )
    .join('  '),
);
console.log(
  'reached',
  rows[rows.length - 1]!.stage,
  'avg time',
  (rows.reduce((s, r) => s + r.time, 0) / rows.length).toFixed(0),
);
