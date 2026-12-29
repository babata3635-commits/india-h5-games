/**
 * 第 1–100 关的生成：只看关卡号，同一关永远一样。
 *
 * 结构：两章各 50 关（第 51 关起换画风、换道具、多一种小怪）。每 10 关一个小 Boss，
 * 第 50 关大 Boss，第 100 关最终 Boss。小怪、陷阱按固定的关卡号一种一种登场，
 * 登场那一关只放两三只、摆在开局就能看见的地方（introAt 告诉 UI 弹“新！”提示）。
 *
 * 成长：弹珠数从 8 颗涨到 40 颗，威力分 5 次各 +1；砖的血量按“弹珠数 × 威力”同步涨，
 * 再乘一个每 10 关循环一次的难度系数（Boss 前一关最紧，过了 Boss 回落）。
 * 小怪掉的道具每 10 关换一批（dropsAt），越往后越强。
 * HP_K、BOSS_K 用 bot 模拟调过（pnpm --filter @khelo/game-kancha sim 1）。
 */
import { makeRng, mixSeed, type Rng } from '../../../_kit/src/td';
import {
  COLS,
  ITEM_KINDS,
  type BossDef,
  type BossType,
  type Cell,
  type Kind,
  type MobType,
  type StageDef,
} from './field';

export const MAX_STAGE = 100;
/** 第二章从这一关开始。 */
export const CH2_FROM = 51;
/** 调难度用的旋钮：hp 砖血量、boss Boss 血量、feed Boss 关压下来的砖血量。 */
export const tune = { hp: 1, boss: 1, feed: 1 };
/** 一块普通砖的血量 ≈ 弹珠数 × 威力 × HP_K × 难度。 */
const HP_K = 0.68;
/** 个别关的图案对 bot 特别不友好（胜率掉到一半以下），单独把血量调低一点。 */
const EASE: Record<number, number> = {
  7: 0.75,
  8: 0.88,
  9: 0.75,
  15: 0.9,
  16: 0.9,
  35: 0.93,
  39: 0.88,
  47: 0.85,
  56: 0.92,
  57: 0.8,
  76: 0.92,
  78: 0.93,
  79: 0.93,
  87: 0.78,
};
/**
 * 道具改成“存着自己放”之后，第一章后半段（刚有火焰 / 冰冻 / 爆破的那几段）bot 几乎不会输，
 * 砖整体加厚一点补回来：[到第几关为止, 倍数]。
 */
const BAND_K: [number, number][] = [
  [20, 1],
  [30, 1.12],
  [40, 1.08],
  [50, 1.04],
];
const bandK = (n: number) => BAND_K.find(([to]) => n <= to)?.[1] ?? 1;
/** Boss 血量 ≈ 弹珠数 × 威力 × BOSS_K。 */
export const BOSS_K: Record<number, number> = {
  10: 20,
  20: 16,
  30: 16,
  40: 22,
  50: 36,
  60: 27,
  70: 28,
  80: 14,
  90: 21,
  100: 40,
};
/** Boss 关压下来的砖比同期普通关厚多少倍（Boss 关的压力主要靠它）。 */
export const FEED_K: Record<number, number> = {
  10: 3.3,
  20: 2.32,
  30: 2.49,
  40: 3.0,
  50: 2.2,
  60: 1.51,
  70: 2.23,
  80: 2.0,
  90: 2.03,
  100: 2.22,
};
/** Boss 打到第几回合发怒（墙每回合压两行）：小 Boss 10、大 Boss 13、最终 Boss 15。 */
export function rageAt(n: number) {
  return n === 100 ? 15 : n === 50 ? 13 : 10;
}

export function chapterOf(n: number): 1 | 2 {
  return n >= CH2_FROM ? 2 : 1;
}

export function bossAt(n: number): 'mini' | 'big' | 'final' | null {
  if (n < 1 || n > MAX_STAGE || n % 10 !== 0) return null;
  return n === 100 ? 'final' : n === 50 ? 'big' : 'mini';
}

const MINI: BossType[] = ['lattu', 'matka', 'dhaal', 'chuha'];
/** 这一关的 Boss 是谁（不是 Boss 关返回 null）。 */
export function bossTypeAt(n: number): BossType | null {
  const b = bossAt(n);
  if (!b) return null;
  if (b === 'final') return 'jaadugar';
  if (b === 'big') return 'raddi';
  return MINI[((n > 50 ? n - 50 : n) / 10 - 1) % 4]!;
}

const DROP_BANDS: [number, Kind[]][] = [
  [10, ['plus', 'rowz', 'colz']],
  [20, ['plus', 'rowz', 'colz', 'cross']],
  [30, ['plus', 'rowz', 'colz', 'cross', 'fire']],
  [40, ['plus', 'rowz', 'colz', 'cross', 'fire', 'freeze']],
  [50, ['plus', 'rowz', 'colz', 'cross', 'fire', 'freeze', 'blast']],
  [60, ['plus', 'cross', 'pierce']],
  [70, ['plus', 'cross', 'pierce', 'fire']],
  [80, ['plus', 'cross', 'pierce', 'fire', 'freeze']],
  [100, ['plus', 'cross', 'pierce', 'fire', 'freeze', 'blast']],
];
/** 第一章里这些道具正式登场的关（那一段的头一关如果让给了新小怪，道具晚一关出）。 */
const DROP_FROM: Partial<Record<Kind, number>> = { fire: 22, blast: 42 };
/**
 * 这一关小怪会掉哪些道具（关卡里摆的道具也从这里抽）：每 10 关换一批，越往后越强。
 * 1–10 +1/横竖闪电；11–20 加十字；21–30 加火焰；31–40 加冰冻；41–50 加爆破；
 * 51–60 换成 +1/十字/穿透；61–70 加火焰；71–80 加冰冻；81–100 加爆破。
 */
export function dropsAt(n: number): Kind[] {
  const band = DROP_BANDS.find(([to]) => n <= to) ?? DROP_BANDS[DROP_BANDS.length - 1]!;
  return band[1].filter((k) => n >= (n <= 50 ? (DROP_FROM[k] ?? 0) : 0));
}

/** 这一关掉落表里“存着用”的那几种（火焰 / 穿透 / 冰冻 / 爆破）。 */
export function itemsAt(n: number): Kind[] {
  return dropsAt(n).filter((k) => (ITEM_KINDS as readonly Kind[]).includes(k));
}
/** 有存着用的道具可掉的关，掉落时这么大概率直接从它们里抽（不然玩家攒不起来）。 */
const ITEM_BIAS = 0.5;
/** 从 table 里抽一个；这一关有存着用的道具时偏向它们。 */
function pickDrop(n: number, table: Kind[], rng: Rng): Kind {
  const items = itemsAt(n).filter((k) => table.includes(k));
  if (items.length && rng.next() < ITEM_BIAS) return rng.pick(items);
  return rng.pick(table);
}

/** 每种小怪从第几关开始出现。 */
export const MOB_FROM: Record<Exclude<MobType, 'splitlet'>, number> = {
  walker: 6,
  shield: 13,
  splitter: 21,
  healer: 27,
  hopper: 33,
  spawner: 41,
  ghost: 55,
};
/** 陷阱从第几关开始出现。 */
export const TRAP_FROM = { steel: 8, well: 16, alarm: 24 } as const;

const INTRO: Record<number, string> = {
  2: 'plus',
  4: 'rowz',
  6: 'walker',
  8: 'steel',
  11: 'cross',
  12: 'bomb',
  13: 'shield',
  16: 'well',
  21: 'splitter',
  22: 'fire',
  24: 'alarm',
  27: 'healer',
  31: 'freeze',
  33: 'hopper',
  41: 'spawner',
  42: 'blast',
  51: 'pierce',
  55: 'ghost',
};
/** 第 n 关第一次登场的东西（小怪 / 陷阱 / 道具的名字），没有返回 null。 */
export function introAt(n: number): string | null {
  return INTRO[n] ?? null;
}

export function ballsAt(n: number) {
  return Math.min(40, 8 + Math.floor(((n - 1) * 32) / 99));
}
const POWER_UPS = [15, 30, 51, 70, 85];
export function powerAt(n: number) {
  return 1 + POWER_UPS.filter((s) => n >= s).length;
}
/** 每 10 关一个循环（Boss 前一关最紧），长期慢慢变紧。 */
export function tension(n: number) {
  if (n <= 3) return 0.45 + n * 0.08;
  const phase = (n - 1) % 10;
  const long = 1 + Math.min(1, n / MAX_STAGE) * 0.25;
  // 头 10 关整体松一点；第 9 关是头一回“Boss 前一关”，别太狠
  const early = n <= 10 ? 0.9 : 1;
  return (
    (phase === 9 ? 0.85 : phase === 8 ? (n < 10 ? 0.98 : 1.1) : 0.8 + phase * 0.035) * long * early
  );
}

/** 小怪血量相对普通砖的倍数：有本事的血薄一点。 */
const MOB_HP: Record<MobType, number> = {
  walker: 1,
  shield: 0.6,
  splitter: 1.2,
  healer: 0.7,
  spawner: 0.9,
  hopper: 0.6,
  ghost: 0.7,
  splitlet: 0.4,
};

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

function mobCell(
  mob: MobType,
  hp: number,
  n: number,
  rng: Rng,
  dropRate = itemsAt(n).length ? 0.55 : 0.45,
): NonNullable<Cell> {
  const cell: NonNullable<Cell> = {
    kind: 'mob',
    mob,
    hp: Math.max(1, Math.round(hp * MOB_HP[mob])),
  };
  if (mob === 'walker') cell.dir = rng.next() < 0.5 ? 1 : -1;
  if (mob === 'hopper' || mob === 'spawner') cell.timer = 2;
  if (mob === 'ghost' && rng.next() < 0.5) cell.phased = true;
  if (rng.next() < dropRate) cell.drop = pickDrop(n, dropsAt(n), rng);
  return cell;
}

/** 这一关能出哪些小怪，刚登场的那种多出一些。 */
function mobPool(n: number): { types: MobType[]; weights: number[] } {
  const types: MobType[] = [];
  const weights: number[] = [];
  for (const [t, from] of Object.entries(MOB_FROM) as [MobType, number][]) {
    if (n < from) continue;
    types.push(t);
    weights.push(n - from <= 5 ? 3 : 1);
  }
  return { types, weights };
}

const isItem = (k: Kind) => (ITEM_KINDS as readonly Kind[]).includes(k);
type Pos = [number, number];
function cellsOf(rows: Cell[][], ok: (x: Cell, i: number) => boolean): Pos[] {
  const out: Pos[] = [];
  rows.forEach((row, i) => row.forEach((x, c) => ok(x, i) && out.push([i, c])));
  return out;
}
function take(list: Pos[], rng: Rng, prefer?: (p: Pos) => boolean): Pos | null {
  if (!list.length) return null;
  const good = prefer ? list.filter(prefer) : [];
  const p = good.length ? rng.pick(good) : rng.pick(list);
  list.splice(list.indexOf(p), 1);
  return p;
}

export function makeStage(n: number): StageDef {
  if (bossAt(n)) return makeBossStage(n);
  const rng = makeRng(mixSeed(n, 0xba11));
  const phase = (n - 1) % 10;
  const balls = ballsAt(n);
  const power = powerAt(n);
  const tight = tension(n);
  const ch2 = chapterOf(n) === 2;
  const intro = introAt(n);
  const total =
    n <= 2 ? 3 : n <= 5 ? 4 : Math.min(12, 6 + Math.floor(n / 20) + Math.floor(phase / 3));
  const visible = Math.min(total, n <= 5 ? 3 : 5);
  // 有新东西登场的关放松一点，让玩家先认识它
  const unit = balls * power * HP_K * tune.hp * (intro ? 0.85 : 1) * (EASE[n] ?? 1) * bandK(n);
  const special = dropsAt(n).filter((k) => k !== 'plus');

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
      const bomb = n >= 12 && rng.next() < 0.06;
      row[c] = { kind: bomb ? 'bomb' : 'brick', hp };
    }
    // 整行堵死的话留个缝；整行空着的话补一块
    if (row.every((x) => x)) row[rng.int(COLS)] = null;
    if (!row.some((x) => x !== null)) {
      const one: Cell = { kind: 'brick', hp: Math.max(1, Math.round(unit * tight * depth)) };
      row[rng.int(COLS)] = one;
    }
    // 空格里放道具
    const free = row.map((x, c) => (x ? -1 : c)).filter((c) => c >= 0);
    if (free.length > 1 && n >= 2 && (i % 2 === 0 || rng.next() < 0.25)) {
      const at = free.splice(rng.int(free.length), 1)[0]!;
      row[at] = { kind: 'plus', hp: 1 };
    }
    if (free.length > 1 && n >= 4 && rng.next() < 0.22) {
      const at = free.splice(rng.int(free.length), 1)[0]!;
      row[at] = { kind: pickDrop(n, special, rng), hp: 1 };
    }
    rows.push(row);
  }
  // Boss 前一关：最后压下来的两行里各有一块特别厚的
  if (phase === 8) {
    for (const row of rows.slice(-2)) {
      const bricks = row.map((x, c) => (x && x.kind === 'brick' ? c : -1)).filter((c) => c >= 0);
      if (bricks.length) row[rng.pick(bricks)]!.hp *= 2;
    }
  }

  const bricks = cellsOf(rows, (x) => x?.kind === 'brick');
  const seen = (p: Pos) => p[0] >= 1 && p[0] < visible;

  // 小怪：把一部分砖换成小怪
  const pool = mobPool(n);
  if (pool.types.length) {
    const dens = ch2 ? 0.5 + ((n - 50) / 50) * 0.2 : 0.25 + (n / 50) * 0.15;
    let count = Math.max(2, Math.round(total * dens));
    const picks: MobType[] = [];
    const isNew = (Object.entries(MOB_FROM) as [MobType, number][]).find(([, f]) => f === n)?.[0];
    if (isNew) {
      // 登场关：两只新的，最多再带一只老的
      picks.push(isNew, isNew);
      const old = pool.types.filter((t) => t !== isNew);
      if (old.length && count > 2) picks.push(rng.pick(old));
      count = picks.length;
    }
    while (picks.length < count) picks.push(pool.types[rng.weighted(pool.weights)]!);
    picks.forEach((mob, k) => {
      const p = take(bricks, rng, isNew && k < 2 ? seen : undefined);
      if (!p) return;
      const base = rows[p[0]]![p[1]]!.hp;
      rows[p[0]]![p[1]] = mobCell(mob, base, n, rng);
    });
  }

  // 陷阱：钢砖（每行最多一块）
  if (n >= TRAP_FROM.steel) {
    const count = n === TRAP_FROM.steel ? 2 : rng.next() < 0.5 ? 0 : 1 + rng.int(2) + (ch2 ? 1 : 0);
    const used = new Set<number>();
    for (let k = 0; k < count; k++) {
      const p = take(
        bricks.filter((q) => !used.has(q[0]) && q[0] >= 1),
        rng,
        n === TRAP_FROM.steel ? seen : undefined,
      );
      if (!p) break;
      bricks.splice(
        bricks.findIndex((q) => q[0] === p[0] && q[1] === p[1]),
        1,
      );
      used.add(p[0]);
      rows[p[0]]![p[1]] = { kind: 'steel', hp: 1 };
    }
  }
  // 陷阱：闹钟砖
  if (n >= TRAP_FROM.alarm) {
    const count =
      n === TRAP_FROM.alarm ? 1 : rng.next() < (ch2 ? 0.6 : 0.4) ? 1 + (ch2 ? rng.int(2) : 0) : 0;
    for (let k = 0; k < count; k++) {
      const p = take(bricks, rng, n === TRAP_FROM.alarm ? seen : (q) => q[0] >= 2);
      if (!p) break;
      const base = rows[p[0]]![p[1]]!.hp;
      rows[p[0]]![p[1]] = { kind: 'alarm', hp: Math.max(1, Math.round(base * 0.8)), timer: 3 };
    }
  }
  // 陷阱：井（放在空格里）
  const empty = cellsOf(rows, (x, i) => !x && i >= 1);
  if (n >= TRAP_FROM.well) {
    const count = n === TRAP_FROM.well ? 2 : rng.next() < 0.45 ? 1 + rng.int(2) : 0;
    for (let k = 0; k < count; k++) {
      const p = take(empty, rng, n === TRAP_FROM.well ? seen : undefined);
      if (!p) break;
      rows[p[0]]![p[1]] = { kind: 'well', hp: Math.max(2, Math.round(balls * 0.15)) };
    }
  }
  // 新道具 / 炸药登场：保证开局就能看到
  if (intro && (dropsAt(n).includes(intro as Kind) || intro === 'bomb')) {
    if (intro === 'bomb') {
      const p = take(bricks, rng, seen);
      if (p) rows[p[0]]![p[1]]!.kind = 'bomb';
    } else {
      const want: Kind[] = intro === 'rowz' ? ['rowz', 'colz'] : [intro as Kind, intro as Kind];
      for (const kind of want) {
        const p = take(empty, rng, seen);
        if (p) rows[p[0]]![p[1]] = { kind, hp: 1 };
      }
    }
  }

  // 有存着用的道具的关，至少保证能拿到一个：一个都没摆的话，在空格里补一个（优先开局看得见的地方）
  const items = itemsAt(n);
  if (items.length && !rows.some((row) => row.some((x) => x && isItem(x.drop ?? x.kind)))) {
    const p = take(empty, rng, seen);
    if (p) rows[p[0]]![p[1]] = { kind: rng.pick(items), hp: 1 };
  }

  const par = total - visible + 3 + (phase === 8 ? 1 : 0);
  return {
    n,
    balls,
    power,
    rows,
    visible,
    par,
    chapter: chapterOf(n),
    drops: dropsAt(n),
    unit: Math.max(1, Math.round(unit * tight)),
    intro,
    // 头两关墙隔一回合才压一行：广告进来的新手还不会瞄，乱打也不该在这里输
    ...(n <= 2 ? { dropEvery: 2 } : {}),
  };
}

/** Boss 关：Boss 蹲在最上面，旁边不停地压下来稀疏的砖和小怪（队列循环），打死 Boss 才算过关。 */
function makeBossStage(n: number): StageDef {
  const rng = makeRng(mixSeed(n, 0xb055));
  const type = bossTypeAt(n)!;
  const balls = ballsAt(n);
  const power = powerAt(n);
  const tight = tension(n);
  const unit = balls * power * HP_K * tune.hp;
  const evolved = n > 50 && bossAt(n) === 'mini';
  const boss: BossDef = {
    type,
    hp: Math.max(1, Math.round(balls * power * (BOSS_K[n] ?? 20) * tune.hp * tune.boss)),
    rageAt: rageAt(n),
  };
  if (evolved) boss.evolved = true;
  const pool = mobPool(n);
  const special = dropsAt(n).filter((k) => k !== 'plus');
  const feed = (FEED_K[n] ?? 2) * tune.feed;
  const total = 20;
  const visible = 4;
  const rows: Cell[][] = [];
  for (let i = 0; i < total; i++) {
    const row: Cell[] = new Array<Cell>(COLS).fill(null);
    const free = Array.from({ length: COLS }, (_, c) => c);
    const pull = (): number => free.splice(rng.int(free.length), 1)[0]!;
    const count = 4 + (rng.next() < 0.5 ? 1 : 0);
    for (let k = 0; k < count; k++) {
      const hp = Math.max(1, Math.round(unit * tight * feed * rng.range(0.6, 1.2)));
      row[pull()] =
        pool.types.length && rng.next() < 0.22
          ? mobCell(pool.types[rng.weighted(pool.weights)]!, hp, n, rng, 0.6)
          : { kind: 'brick', hp };
    }
    if (i % 2 === 0) row[pull()] = { kind: 'plus', hp: 1 };
    if (rng.next() < 0.35) row[pull()] = { kind: pickDrop(n, special, rng), hp: 1 };
    rows.push(row);
  }
  return {
    n,
    balls,
    power,
    rows,
    visible,
    par: bossAt(n) === 'mini' ? 13 : 17,
    chapter: chapterOf(n),
    boss,
    loop: true,
    drops: dropsAt(n),
    unit: Math.max(1, Math.round(unit * tight)),
    intro: null,
  };
}

/** 无尽模式：第 turn 回合压下来的一行。血量跟回合数走，每行必有一个 +1；打久了会混进第一章的小怪。 */
export function makeEndless(seed: number) {
  const rng = makeRng(seed);
  const mobs: MobType[] = ['walker', 'hopper', 'splitter', 'shield'];
  const drops: Kind[] = ['plus', 'rowz', 'colz', 'cross'];
  return (turn: number): Cell[] => {
    const row: Cell[] = new Array<Cell>(COLS).fill(null);
    const plusAt = rng.int(COLS);
    for (let c = 0; c < COLS; c++) {
      if (c === plusAt) {
        row[c] = { kind: 'plus', hp: 1 };
        continue;
      }
      const roll = rng.next();
      if (roll < 0.5) {
        if (turn > 10 && rng.next() < 0.1) {
          const mob = rng.pick(mobs);
          const cell: NonNullable<Cell> = { kind: 'mob', mob, hp: turn };
          if (mob === 'walker') cell.dir = rng.next() < 0.5 ? 1 : -1;
          if (rng.next() < 0.4) cell.drop = rng.pick(drops);
          row[c] = cell;
        } else
          row[c] = {
            kind: turn > 8 && rng.next() < 0.05 ? 'bomb' : 'brick',
            hp: rng.next() < 0.2 ? turn * 2 : turn,
          };
      } else if (roll < 0.55 && turn > 5)
        row[c] = { kind: rng.next() < 0.5 ? 'rowz' : 'colz', hp: 1 };
    }
    return row;
  };
}

export const ENDLESS_FROM = 10;
