/**
 * 调参用：pnpm --filter @khelo/game-qila exec vite-node tools/probe.ts [每关几个种子=30] [血量倍数=1]
 * 用战役 bot 走到每一关时的工坊等级，每关换多个种子打，按段汇总一次通过率
 * （比 sim 的“每关只打一遍”稳得多）。同时列出懒 bot（不捡不点）在同样等级下的通过率，看道具和陷阱占多大分量。
 */
import { bossKind } from '../../_kit/src/td';
import { botCampaign, botFirstTry } from '../src/logic/bot';
import { tune } from '../src/logic/stage';

const tries = Number(process.argv[2]) || 30;
tune.hp = Number(process.argv[3]) || 1;
const { rows } = botCampaign(100, 40);
const pct = (v: number) => `${(v * 100).toFixed(0).padStart(3)}%`;
console.log('band     normal(bot/lazy/min)   boss(bot/lazy)   每关 bot 一次通过率');
for (let i = 0; i < rows.length; i += 10) {
  const part = rows.slice(i, i + 10);
  const cells: string[] = [];
  let sum = 0;
  let lazySum = 0;
  let min = 1;
  let cnt = 0;
  let boss = '';
  for (const r of part) {
    const rate = botFirstTry(r.stage, r.levels, tries);
    const lazy = botFirstTry(r.stage, r.levels, tries, { lazy: true });
    cells.push(String(Math.round(rate * 100)).padStart(3));
    if (bossKind(r.stage)) boss = `${pct(rate)}/${pct(lazy)}`;
    else {
      sum += rate;
      lazySum += lazy;
      min = Math.min(min, rate);
      cnt++;
    }
  }
  console.log(
    `${String(part[0]!.stage).padStart(3)}-${String(part[part.length - 1]!.stage).padEnd(3)}  ${pct(sum / cnt)}/${pct(lazySum / cnt)}/${pct(min)}        ${boss.padEnd(12)}  ${cells.join(' ')}`,
  );
}
