/**
 * 一个中等水平的自动玩家：先放水罐，哪一行虫多就往哪一行补辣椒，同行同级就合成。
 * 用来验证 1–999 关的难度曲线（tools/sim.ts、单测）。真人会看预告、会移栽，应该比它强。
 */
import {
  buyUpgrade,
  mixSeed,
  newSave,
  settleStage,
  upCost,
  type TdSave,
} from '../../../_kit/src/td';
import { Battle, cellOf, colOf, rowOf } from './battle';
import {
  CELLS,
  COLS,
  COST,
  PEST,
  PLANTS,
  REROLL_COST,
  ROWS,
  TRAY,
  UNLOCK,
  type PlantId,
} from './defs';
import { makeStage } from './stage';

const CENTER_FIRST = [2, 1, 3, 0, 4];

function threat(b: Battle) {
  const t = new Array<number>(ROWS).fill(0);
  for (const p of b.pests) t[p.row]! += p.hp / p.hpUnit + 0.5;
  // 行尾预警里的也算上
  for (const s of b.incoming(18)) t[s.row]! += PEST[s.type].hp + 0.5;
  return t;
}

function count(b: Battle, type: PlantId, row = -1) {
  let n = 0;
  for (let c = 0; c < CELLS; c++) {
    const p = b.grid[c];
    if (p && p.type === type && (row < 0 || rowOf(c) === row)) n += 2 ** (p.level - 1);
  }
  return n;
}

function firstEmpty(b: Battle, row: number, cols: number[]) {
  for (const c of cols) if (!b.grid[cellOf(row, c)]) return cellOf(row, c);
  return -1;
}

/** 这一行里可以直接把种子种上去合成的 1 级同种作物。 */
function levelOne(b: Battle, type: PlantId, row: number) {
  for (let c = 0; c < COLS; c++) {
    const p = b.grid[cellOf(row, c)];
    if (p && p.type === type && p.level === 1) return cellOf(row, c);
  }
  return -1;
}

function choose(b: Battle, type: PlantId): number {
  const th = threat(b);
  const rowsBy = (score: (r: number) => number) =>
    [...CENTER_FIRST].sort((a, c) => score(c) - score(a));
  switch (type) {
    case 'matka': {
      if (count(b, 'matka') < 3) {
        for (const r of CENTER_FIRST) if (!b.grid[cellOf(r, 0)]) return cellOf(r, 0);
      }
      if (b.water >= 150)
        for (const r of CENTER_FIRST)
          if (levelOne(b, 'matka', r) >= 0) return levelOne(b, 'matka', r);
      return -1;
    }
    case 'mirchi': {
      const shooters = (r: number) => count(b, 'mirchi', r) + 2 * count(b, 'nariyal', r);
      for (const r of rowsBy((x) => (th[x]! + 0.3) / (1 + shooters(x)))) {
        // 没虫的行有一棵就够了
        if (!th[r] && shooters(r) >= 1) continue;
        const cell = firstEmpty(b, r, [1, 2, 3]);
        if (cell >= 0) return cell;
        const one = levelOne(b, 'mirchi', r);
        if (one >= 0) return one;
      }
      return -1;
    }
    case 'pudina': {
      for (const r of rowsBy((x) => th[x]!)) {
        if (!th[r] || count(b, 'pudina', r)) continue;
        const cell = firstEmpty(b, r, [3, 2, 1]);
        if (cell >= 0) return cell;
      }
      return -1;
    }
    case 'nariyal': {
      for (const r of rowsBy((x) => th[x]! + (x >= 1 && x <= 3 ? 0.5 : 0))) {
        if (count(b, 'nariyal', r) >= 2) continue;
        const cell = firstEmpty(b, r, [2, 1, 3]);
        if (cell >= 0) return cell;
        const one = levelOne(b, 'nariyal', r);
        if (one >= 0) return one;
      }
      return -1;
    }
    case 'haldi': {
      for (const r of [2, 1, 3]) {
        if (count(b, 'haldi', r)) continue;
        const cell = firstEmpty(b, r, [4, 3]);
        if (cell >= 0) return cell;
      }
      return -1;
    }
    case 'kaddu': {
      for (const r of rowsBy((x) => th[x]!)) {
        if (th[r]! < 1.5 || count(b, 'kaddu', r)) continue;
        const cell = firstEmpty(b, r, [5, 4]);
        if (cell >= 0) return cell;
      }
      return -1;
    }
  }
}

function mergeOnce(b: Battle) {
  for (let i = 0; i < CELLS; i++) {
    const a = b.grid[i];
    if (!a) continue;
    for (let j = i + 1; j < CELLS; j++) {
      if (!b.canMerge(i, j)) continue;
      // 射手只在同一行里合，免得把别的行抽空；水罐随便合
      if (a.type !== 'matka' && rowOf(i) !== rowOf(j)) continue;
      // 留下靠左（靠屋子）的那棵；南瓜留靠右的
      if (a.type === 'kaddu' && colOf(j) > colOf(i)) b.drag(i, j);
      else b.drag(j, i);
      return true;
    }
  }
  return false;
}

export function botAct(b: Battle) {
  let guard = 0;
  let rerolled = false;
  while (guard++ < 30) {
    if (mergeOnce(b)) continue;
    let did = false;
    let affordable = false;
    for (let i = 0; i < TRAY; i++) {
      const type = b.tray[i]!;
      if (b.water < COST[type]) continue;
      affordable = true;
      const cell = choose(b, type);
      if (cell >= 0 && b.plant(i, cell)) {
        did = true;
        break;
      }
    }
    if (did) continue;
    // 手里的种子都用不上，水又多：换一盘
    if (affordable && !rerolled && b.water >= 120 + REROLL_COST) {
      rerolled = true;
      b.reroll();
      continue;
    }
    break;
  }
}

export interface BotRun {
  won: boolean;
  hearts: number;
  time: number;
  progress: number;
  stars: number;
}

export function botPlay(
  stage: number,
  levels: readonly number[],
  seed: number,
  unlockStage = stage,
): BotRun {
  const b = new Battle(makeStage(stage), { levels, seed, unlockStage });
  let t = 0;
  while (b.state === 'play' && t < 900) {
    botAct(b);
    b.step(0.5);
    t += 0.5;
  }
  return {
    won: b.state === 'won',
    hearts: b.hearts,
    time: b.time,
    progress: b.progress,
    stars: b.stars,
  };
}

export function botSpend(save: TdSave, reach: number) {
  let guard = 0;
  while (guard++ < 5000) {
    let pick = -1;
    for (let i = 0; i < PLANTS.length; i++) {
      if (UNLOCK[PLANTS[i]!] > reach) continue;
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
