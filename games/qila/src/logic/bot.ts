/**
 * 一个中等水平的自动玩家：有钱就召唤，能合就合，卡死了拆最低级的。
 * 用来验证 1–999 关的难度曲线（tools/sim.ts、单测），也可以给界面做“托管演示”。
 * 它不会摆鼓的位置、不挑合成顺序，真人认真玩应该比它强。
 */
import {
  buyUpgrade,
  mixSeed,
  newSave,
  settleStage,
  upCost,
  type TdSave,
} from '../../../_kit/src/td';
import { Battle } from './battle';
import { SLOTS, UNLOCK, WEAPONS } from './defs';
import { makeStage } from './stage';

export function botAct(b: Battle) {
  let guard = 0;
  while (guard++ < 60) {
    if (mergeOnce(b)) continue;
    if (b.coins >= b.summonPrice) {
      if (b.emptySlots.length) {
        b.summon();
        continue;
      }
      // 满了又没得合：拆掉等级最低的一件
      let low = -1;
      for (let i = 0; i < SLOTS; i++) {
        const t = b.slots[i];
        if (t && (low < 0 || t.level < b.slots[low]!.level)) low = i;
      }
      if (low >= 0 && b.coins >= b.summonPrice * 1.5) {
        b.scrap(low);
        continue;
      }
    }
    break;
  }
}

function mergeOnce(b: Battle) {
  let best: [number, number] | null = null;
  let bestLevel = 99;
  for (let i = 0; i < SLOTS; i++) {
    const a = b.slots[i];
    if (!a) continue;
    for (let j = i + 1; j < SLOTS; j++) {
      if (b.canMerge(i, j) && a.level < bestLevel) {
        best = [i, j];
        bestLevel = a.level;
      }
    }
  }
  if (!best) return false;
  b.drag(best[0], best[1]);
  return true;
}

export interface BotRun {
  won: boolean;
  hearts: number;
  time: number;
  progress: number;
  stars: number;
}

/** 让 bot 打一关。 */
export function botPlay(
  stage: number,
  levels: readonly number[],
  seed: number,
  unlockStage = stage,
): BotRun {
  const b = new Battle(makeStage(stage), { levels, seed, unlockStage });
  let t = 0;
  while (b.state === 'play' && t < 600) {
    botAct(b);
    b.step(0.25);
    t += 0.25;
  }
  return {
    won: b.state === 'won',
    hearts: b.hearts,
    time: b.time,
    progress: b.progress,
    stars: b.stars,
  };
}

/** bot 把金币花在最便宜的已解锁升级上，花到不够为止。 */
export function botSpend(save: TdSave, reach: number) {
  let guard = 0;
  while (guard++ < 5000) {
    let pick = -1;
    for (let i = 0; i < WEAPONS.length; i++) {
      if (UNLOCK[WEAPONS[i]!] > reach) continue;
      if (pick < 0 || save.levels[i]! < save.levels[pick]!) pick = i;
    }
    if (pick < 0 || save.gold < upCost(save.levels[pick]!) || !buyUpgrade(save, pick)) break;
  }
}

export interface CampaignRow {
  stage: number;
  attempts: number;
  hearts: number;
  time: number;
}

/** bot 从第 from 关一路打到第 to 关，输了就重打（拿安慰奖再升级）。 */
export function botCampaign(
  to: number,
  maxAttempts = 40,
  save = newSave(),
  from = 1,
): { rows: CampaignRow[]; save: TdSave } {
  const rows: CampaignRow[] = [];
  for (let n = from; n <= to; n++) {
    let attempts = 0;
    let run: BotRun;
    do {
      attempts++;
      run = botPlay(n, save.levels, mixSeed(n, attempts));
      settleStage(save, n, run.won, run.stars, run.progress);
      botSpend(save, n + (run.won ? 1 : 0));
    } while (!run.won && attempts < maxAttempts);
    rows.push({ stage: n, attempts, hearts: run.hearts, time: run.time });
    if (!run.won) break;
  }
  return { rows, save };
}
