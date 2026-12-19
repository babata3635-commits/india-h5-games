/**
 * 第 1–999 关的生成：只看关卡号，同一关永远一样。
 *
 * 成长：弹珠数从 8 颗涨到 40 颗，每颗的威力每 15 关 +1；砖的血量按“弹珠数 × 威力”同步涨，
 * 再乘一个每 10 关循环一次的难度系数（第 10 关是大关，有几块特别厚的砖，过了回落）。
 * 所以数字越打越大，但手感上每关都是“几回合内要把压下来的墙清掉”。
 * 花样：每关从几种砖墙图案里抽（对称、棋盘、立柱、斜线、厚墙留缝），
 * 掺炸药砖、横竖闪电和 +1 弹珠。HP_K 用 bot 模拟调过（pnpm --filter @khelo/game-kancha sim）。
 */
import { makeRng, mixSeed, type Rng } from '../../../_kit/src/td';
import { COLS, type Cell, type StageDef } from './field';

export const MAX_STAGE = 999;
export const tune = { hp: 1 };
/** 一块普通砖的血量 ≈ 弹珠数 × 威力 × HP_K × 难度。 */
const HP_K = 0.62;

export function ballsAt(n: number) {
  return Math.min(40, 8 + Math.floor(n / 4));
}
export function powerAt(n: number) {
  return 1 + Math.floor(n / 15);
}
/** 0.7–1.4：每 10 关一个循环，长期慢慢变紧。 */
export function tension(n: number) {
  if (n <= 3) return 0.45 + n * 0.08;
  const phase = (n - 1) % 10;
  const long = Math.min(1, n / 600);
  return (phase === 9 ? 1.15 : 0.8 + phase * 0.035) * (1 + long * 0.2);
}

type Pattern = (r: number, c: number, rng: Rng) => boolean;
const PATTERNS: Pattern[] = [
  // 随机但左右对称
  (_r, _c, rng) => rng.next() < 0.6,
  // 棋盘
  (r, c) => (r + c) % 2 === 0,
  // 立柱
  (_r, c) => c % 2 === 0,
  // 斜线
  (r, c) => (r + c) % 3 !== 0,
  // 厚墙，每行留一个缝
  (r, c) => c !== (r * 2) % COLS && c !== COLS - 1 - ((r * 2) % COLS),
  // 山形
  (r, c) => Math.abs(c - 3) <= r % 4,
  // 两侧
  (r, c) => c < 2 || c > 4 || r % 3 === 0,
];

export function makeStage(n: number): StageDef {
  const rng = makeRng(mixSeed(n, 0xba11));
  const phase = (n - 1) % 10;
  const boss = phase === 9;
  const balls = ballsAt(n);
  const power = powerAt(n);
  const tight = tension(n);
  const total =
    n <= 2
      ? 3
      : n <= 5
        ? 4
        : Math.min(16, 6 + Math.floor(Math.min(n, 360) / 45) + Math.floor(phase / 3));
  const visible = Math.min(total, n <= 5 ? 3 : 5);
  const unit = balls * power * HP_K * tune.hp;

  // 一关用一两种图案：前半一种，后半另一种
  const patA = n <= 3 ? PATTERNS[0]! : rng.pick(PATTERNS);
  const patB = rng.pick(PATTERNS);
  const mirror = rng.next() < 0.7;
  const rows: Cell[][] = [];
  for (let i = 0; i < total; i++) {
    const pat = i < total / 2 ? patA : patB;
    const row: Cell[] = new Array<Cell>(COLS).fill(null);
    const depth = 1 + (i / total) * 0.5; // 后压下来的更厚
    for (let c = 0; c < COLS; c++) {
      const src = mirror && c > 3 ? COLS - 1 - c : c;
      let on: boolean;
      if (mirror && c > 3) on = row[src] !== null;
      else on = pat(i, c, rng);
      if (!on) continue;
      const hp = Math.max(1, Math.round(unit * tight * depth * rng.range(0.55, 1.45)));
      const bomb = n >= 10 && rng.next() < 0.06;
      row[c] = { kind: bomb ? 'bomb' : 'brick', hp };
    }
    // 整行堵死的话留个缝
    if (row.every((x) => x)) row[rng.int(COLS)] = null;
    // 空格里放道具
    const free = row.map((x, c) => (x ? -1 : c)).filter((c) => c >= 0);
    if (free.length && n >= 2 && (i % 2 === 0 || rng.next() < 0.25)) {
      const at = free.splice(rng.int(free.length), 1)[0]!;
      row[at] = { kind: 'plus', hp: 1 };
    }
    if (free.length && n >= 6 && rng.next() < 0.22) {
      const at = free.splice(rng.int(free.length), 1)[0]!;
      row[at] = { kind: rng.next() < 0.5 ? 'rowz' : 'colz', hp: 1 };
    }
    rows.push(row);
  }
  // 大关：最后压下来的两行里各有一块特别厚的
  if (boss) {
    for (const row of rows.slice(-2)) {
      const bricks = row.map((x, c) => (x && x.kind === 'brick' ? c : -1)).filter((c) => c >= 0);
      if (bricks.length) row[rng.pick(bricks)]!.hp *= 3;
    }
  }
  const par = total - visible + 3 + (boss ? 1 : 0);
  return { n, balls, power, rows, visible, par };
}

/** 无尽模式：第 turn 回合压下来的一行。血量跟回合数走，每行必有一个 +1。 */
export function makeEndless(seed: number) {
  const rng = makeRng(seed);
  return (turn: number): Cell[] => {
    const row: Cell[] = new Array<Cell>(COLS).fill(null);
    const plusAt = rng.int(COLS);
    for (let c = 0; c < COLS; c++) {
      if (c === plusAt) {
        row[c] = { kind: 'plus', hp: 1 };
        continue;
      }
      const roll = rng.next();
      if (roll < 0.5)
        row[c] = {
          kind: turn > 8 && rng.next() < 0.05 ? 'bomb' : 'brick',
          hp: rng.next() < 0.2 ? turn * 2 : turn,
        };
      else if (roll < 0.55 && turn > 5)
        row[c] = { kind: rng.next() < 0.5 ? 'rowz' : 'colz', hp: 1 };
    }
    return row;
  };
}

export const ENDLESS_FROM = 10;
