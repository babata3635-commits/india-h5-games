/**
 * 一个中等水平的自动玩家：先放水罐，哪一行虫多就往哪一行补辣椒，同行同级就合成；
 * 会捡掉落的道具（反应 0.6–1 秒）、会点杂草和地洞、有预警的霜冻/冰雹会把作物拖开。
 * 用来验证 1–100 关的难度曲线（tools/sim.ts、单测）。真人会看预告、会移栽，应该比它强。
 * lazy = 懒 bot：不捡道具、不点陷阱、不躲，用来测下限。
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
  HEARTS,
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
  for (const c of cols)
    if (!b.grid[cellOf(row, c)] && !b.blocked(cellOf(row, c))) return cellOf(row, c);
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
        for (const r of CENTER_FIRST)
          if (!b.grid[cellOf(r, 0)] && !b.blocked(cellOf(r, 0))) return cellOf(r, 0);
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

/**
 * 鼹鼠会从本行最右边那棵作物的背后钻出来：有鼹鼠要来的行，在前面（第 5/6 列）放一棵当诱饵，
 * 让它钻出来的地方还在射手前面。返回要种的格子（不用种 = -1）。
 */
function decoy(b: Battle) {
  const rows = new Set<number>();
  for (const s of b.incoming(12)) if (s.type === 'mole') rows.add(s.row);
  for (const p of b.pests) if (p.type === 'mole' && p.under) rows.add(p.row);
  for (const r of rows) {
    let front = false;
    for (let c = 4; c < COLS; c++) if (b.grid[cellOf(r, c)]) front = true;
    if (front) continue;
    const cell = firstEmpty(b, r, [4, 5]);
    if (cell >= 0) return cell;
  }
  return -1;
}

function mergeOnce(b: Battle) {
  for (let i = 0; i < CELLS; i++) {
    const a = b.grid[i];
    if (!a) continue;
    for (let j = i + 1; j < CELLS; j++) {
      if (!b.canMerge(i, j) || away(b, i) || away(b, j)) continue;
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

export interface BotOptions {
  /** 懒 bot：不捡道具、不点陷阱、不躲预警。 */
  lazy?: boolean;
}

/** 冰雹来之前搬到别的行避一避的作物：砸完搬回去。 */
const sheltered = new WeakMap<Battle, { home: number; now: number; trap: number }[]>();

/** 道具现在用值不值；不值就先留着，快消失了再捡。 */
function worth(b: Battle, type: string) {
  const boss = b.pests.some((p) => p.boss && !p.under);
  switch (type) {
    case 'spray':
    case 'scare': {
      const row = b.busiestRow();
      return boss || (row >= 0 && b.pests.filter((p) => p.row === row && !p.under).length >= 3);
    }
    case 'thanda':
      return boss || b.pests.length >= 4;
    case 'khaad':
      return b.pests.length >= 3 || b.grid.some((p) => p && p.hp < p.maxHp * 0.6);
    case 'rain':
      return b.water < 150 || b.grid.some((p) => p && p.hp < p.maxHp * 0.7);
    case 'dawa':
      return b.hearts < HEARTS;
    default:
      return true;
  }
}

/** 把 cell 的作物拖到同一行里不在 avoid 里的空格（离得最近的）。 */
function sidestep(b: Battle, cell: number, avoid: readonly number[]) {
  const row = rowOf(cell);
  let best = -1;
  for (let c = 0; c < COLS - 1; c++) {
    const to = cellOf(row, c);
    if (b.grid[to] || b.blocked(to) || avoid.includes(to)) continue;
    if (best < 0 || Math.abs(c - colOf(cell)) < Math.abs(colOf(best) - colOf(cell))) best = to;
  }
  return best >= 0 && b.drag(cell, best) === 'move';
}

/** 捡道具、点陷阱、躲预警。手速有限：一次（半秒）最多拖 2 棵。 */
function react(b: Battle) {
  for (const d of [...b.drops]) {
    if (b.time - d.born < 0.6 + (d.id % 5) * 0.1) continue;
    if (worth(b, d.type) || d.until - b.time <= 1.05) b.collect(d.id);
  }
  let moves = 2;
  const dodge = (cells: readonly number[]) => {
    const mine = cells
      .filter((c) => b.grid[c] && b.grid[c]!.type !== 'kaddu')
      .sort((x, y) => b.grid[y]!.level - b.grid[x]!.level);
    for (const c of mine) if (moves > 0 && sidestep(b, c, cells)) moves--;
  };
  for (const w of b.frostWarnings) dodge(w.cells);
  const moved = sheltered.get(b) ?? [];
  sheltered.set(b, moved);
  for (const t of [...b.traps]) {
    if (t.state === 'on') {
      // 地洞上的作物先拖开（拖不开就点）；杂草一下一下点
      if (t.kind === 'hole' && b.grid[t.cell] && moves > 0 && sidestep(b, t.cell, [t.cell]))
        moves--;
      else if (t.taps > 0 && (t.kind === 'weed' || b.grid[t.cell])) b.tapTrap(t.id);
    } else if (t.kind === 'frost') dodge(t.cells);
    else if (t.kind === 'hail') {
      // 冰雹砸一整行：把这一行最值钱的两棵搬到邻行同一列，砸完搬回来
      const mine: number[] = [];
      for (let c = 0; c < COLS; c++) {
        const p = b.grid[cellOf(t.row, c)];
        if (p && p.level >= 2 && p.type !== 'kaddu') mine.push(cellOf(t.row, c));
      }
      mine.sort((x, y) => b.grid[y]!.level - b.grid[x]!.level);
      for (const cell of mine) {
        if (moves <= 0 || moved.filter((m) => m.trap === t.id).length >= 2) break;
        for (const r of [t.row - 1, t.row + 1]) {
          if (r < 0 || r >= ROWS) continue;
          const to = cellOf(r, colOf(cell));
          if (b.grid[to] || b.blocked(to)) continue;
          if (b.drag(cell, to) === 'move') {
            moves--;
            moved.push({ home: cell, now: to, trap: t.id });
            break;
          }
        }
      }
    }
  }
  for (let i = moved.length - 1; i >= 0; i--) {
    const m = moved[i]!;
    if (b.traps.some((t) => t.id === m.trap)) continue;
    moved.splice(i, 1);
    if (b.grid[m.now] && !b.grid[m.home] && !b.blocked(m.home)) b.drag(m.now, m.home);
  }
}

/** 冰雹避难中的作物先别拿去合成（不然搬不回去）。 */
function away(b: Battle, cell: number) {
  return sheltered.get(b)?.some((m) => m.now === cell) ?? false;
}

export function botAct(b: Battle, opts: BotOptions = {}) {
  if (!opts.lazy) react(b);
  if (b.trayLocked) {
    while (mergeOnce(b));
    return;
  }
  let guard = 0;
  let rerolled = false;
  while (guard++ < 30) {
    if (mergeOnce(b)) continue;
    let did = false;
    let affordable = false;
    const bait = decoy(b);
    if (bait >= 0) {
      // 诱饵用最便宜的、不是水罐的种子
      let pick = -1;
      for (let i = 0; i < TRAY; i++) {
        const type = b.tray[i]!;
        if (type === 'matka' || b.water < COST[type]) continue;
        if (pick < 0 || COST[type] < COST[b.tray[pick]!] || type === 'kaddu') pick = i;
      }
      if (pick >= 0 && b.plant(pick, bait)) continue;
    }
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
  opts: BotOptions & { /** 每隔几秒操作一次（默认 0.5）。 */ dt?: number } = {},
): BotRun {
  const b = new Battle(makeStage(stage), { levels, seed, unlockStage });
  const dt = opts.dt ?? 0.5;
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
  /** 第一次打这一关时的工坊等级。 */
  levels: number[];
}

export function botCampaign(
  to: number,
  maxAttempts = 40,
  save = newSave(),
  from = 1,
  /** 换一批种子（同一个 salt 结果完全一样）。 */
  salt = 0,
  opts: BotOptions = {},
): { rows: CampaignRow[]; save: TdSave } {
  const rows: CampaignRow[] = [];
  for (let n = from; n <= to; n++) {
    let attempts = 0;
    let run: BotRun;
    const levels = [...save.levels];
    do {
      attempts++;
      run = botPlay(n, save.levels, mixSeed(n, attempts + salt * 1000), n, opts);
      settleStage(save, n, run.won, run.stars, run.progress);
      botSpend(save, n + (run.won ? 1 : 0));
    } while (!run.won && attempts < maxAttempts);
    rows.push({ stage: n, attempts, hearts: run.hearts, time: run.time, levels });
    if (!run.won) break;
  }
  return { rows, save };
}
