/**
 * 一个中等水平的自动玩家：有钱就召唤，能合就合，卡死了拆最低级的。
 * 会用道具、点陷阱、躲有预警的雷和沙暴（lazy 选项关掉这些）。
 * 用来验证 1–100 关的难度曲线（tools/sim.ts、单测），也可以给界面做“托管演示”。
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
import { SLOTS, UNLOCK, WEAPONS, type DropId } from './defs';
import { makeStage } from './stage';

export interface BotOptions {
  /** 懒 bot：不用道具、不点陷阱、不躲预警（测下限）。 */
  lazy?: boolean;
}

/** 看到陷阱 / 预警后过这么久才动手。 */
const TRAP_REACT = 0.5;
/** 道具现在用值不值：打人的等敌人多一点或 Boss 在场，别的能用就用。 */
function worth(b: Battle, type: DropId) {
  const boss = b.enemies.some((e) => e.type === 'boss' && !e.under);
  const lead = b.enemies.reduce((m, e) => Math.max(m, e.pos), 0);
  switch (type) {
    case 'chill':
    case 'patakha':
    case 'bijli':
    case 'josh':
      return boss || b.enemies.length >= 3 || lead > 0.55;
    case 'bori':
      return lead > 0.6;
    case 'magnet':
      return b.enemies.length >= 4;
    default:
      return true;
  }
}

/** 用道具、点陷阱、躲预警。道具不特意去点，等它自己飞进包里。 */
function botReact(b: Battle) {
  for (const type of b.bag.seen) if (b.itemState(type) === 'ok' && worth(b, type)) b.useItem(type);
  // 要躲的格子：预警中的雷击 / 沙暴 + Boss 标出来的雷
  const danger = new Set<number>();
  const flee = new Set<number>();
  for (const t of [...b.traps]) {
    const seen = b.time - t.born >= TRAP_REACT;
    if (t.state === 'on' && (t.kind === 'net' || t.kind === 'rock')) {
      if (seen) b.tapTrap(t.id);
    } else if (t.kind === 'bolt') {
      danger.add(t.slot!);
      if (seen) flee.add(t.slot!);
    } else if (t.kind === 'storm') {
      for (const s of t.slots!) {
        danger.add(s);
        if (seen) flee.add(s);
      }
    }
  }
  for (const s of b.strikes) {
    for (const slot of s.slots) {
      danger.add(slot);
      // Boss 的预警只有 1.2 秒，反应要快一点
      if (s.at - b.time <= 0.8) flee.add(slot);
    }
  }
  if (!flee.size) return;
  const safe = b.emptySlots.filter((s) => !danger.has(s));
  // 先救等级高的
  const order = [...flee]
    .filter((s) => b.slots[s])
    .sort((x, y) => b.slots[y]!.level - b.slots[x]!.level || x - y);
  for (const from of order) {
    const to = safe.shift();
    if (to === undefined) break;
    b.drag(from, to);
  }
}

export function botAct(b: Battle, opts: BotOptions = {}) {
  if (!opts.lazy) botReact(b);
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
        if (t && !b.isNetted(i) && (low < 0 || t.level < b.slots[low]!.level)) low = i;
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

export interface PlayOptions extends BotOptions {
  /** 每隔几秒操作一次（默认 0.25）。 */
  step?: number;
}

/** 让 bot 打一关。 */
export function botPlay(
  stage: number,
  levels: readonly number[],
  seed: number,
  unlockStage = stage,
  opts: PlayOptions = {},
): BotRun {
  const b = new Battle(makeStage(stage), { levels, seed, unlockStage });
  const dt = opts.step ?? 0.25;
  let t = 0;
  while (b.state === 'play' && t < 900) {
    botAct(b, opts);
    b.step(dt);
    t += dt;
  }
  return {
    won: b.state === 'won',
    hearts: b.hearts,
    time: b.time,
    progress: b.progress,
    stars: b.stars,
  };
}

/** 同一份工坊等级下，这一关 bot 第一次就过的比例（换 tries 个种子打）。 */
export function botFirstTry(
  stage: number,
  levels: readonly number[],
  tries = 40,
  opts: PlayOptions = {},
) {
  let wins = 0;
  for (let a = 1; a <= tries; a++)
    if (botPlay(stage, levels, mixSeed(stage, 1000 + a), stage, opts).won) wins++;
  return wins / tries;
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
  /** 第一次打这一关时的工坊等级。 */
  levels: number[];
}

/** bot 从第 from 关一路打到第 to 关，输了就重打（拿安慰奖再升级）。 */
export function botCampaign(
  to: number,
  maxAttempts = 40,
  save = newSave(),
  from = 1,
  opts: PlayOptions = {},
): { rows: CampaignRow[]; save: TdSave } {
  const rows: CampaignRow[] = [];
  for (let n = from; n <= to; n++) {
    let attempts = 0;
    let run: BotRun;
    const levels = [...save.levels];
    do {
      attempts++;
      run = botPlay(n, save.levels, mixSeed(n, attempts), n, opts);
      settleStage(save, n, run.won, run.stars, run.progress);
      botSpend(save, n + (run.won ? 1 : 0));
    } while (!run.won && attempts < maxAttempts);
    rows.push({ stage: n, attempts, hearts: run.hearts, time: run.time, levels });
    if (!run.won) break;
  }
  return { rows, save };
}
