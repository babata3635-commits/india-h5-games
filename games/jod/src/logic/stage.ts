/**
 * 第 1–100 关的生成：只看关卡号，同一关永远一样。
 *
 * 结构：
 *  - 两章：1–50 老街甜品铺，51–100 雨夜夜市（CH2_FROM 起换美术，也换新的小怪 / 陷阱 / 掉落）。
 *  - 每 10 关一个小 Boss（10、20、30、40、60、70、80、90），第 50 关大 Boss，第 100 关最终 Boss。
 *  - 新东西一样一样出场（INTRO）：出场那关只放一个、目标也轻，之后才混着来。
 *  - 普通关三种玩法轮着来：只做甜点、做甜点 + 打小怪、专门打小怪（带增援）。
 * 步数：不靠公式猜，靠 bot 实测。tools/calibrate.ts 让 bot 每关打几十局，记下“至少要给多少步才过得去”
 *   的分位数，存进 par.ts；这里按这一关该有多紧挑一个分位数（越紧越靠近中位数）。
 *   改了棋盘规则、关卡生成或 bot 之后要重跑：pnpm --filter @khelo/game-jod exec vite-node tools/calibrate.ts（测试会检查表有没有过期）。
 *   par.ts 里没有的关（表还没生成时）退回到一个粗略的估算公式。
 */
import { makeRng, mixSeed } from '../../../_kit/src/td';
import { PAR, PAR_Q } from './par';
import {
  MAX_TIER,
  MOB_HP,
  WILD,
  unitsOf,
  type BossActKind,
  type BossDef,
  type BossType,
  type DropTable,
  type Goal,
  type MobType,
  type PickupKind,
  type StageDef,
} from './board';

export const MAX_STAGE = 100;
/** 第二章（雨夜夜市）从这关开始。 */
export const CH2_FROM = 51;
/** 调难度用：富余步数整体乘这个数。 */
export const tune = { pad: 1 };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function chapterOf(n: number): 1 | 2 {
  return n >= CH2_FROM ? 2 : 1;
}
export function bossAt(n: number): 'mini' | 'big' | 'final' | null {
  if (n === 100) return 'final';
  if (n === 50) return 'big';
  return n > 0 && n <= MAX_STAGE && n % 10 === 0 ? 'mini' : null;
}

/** 各种小怪从第几关开始出现。 */
export const MOB_FROM: Record<MobType, number> = {
  chuha: 6,
  makkhi: 12,
  chipkali: 18,
  kawwa: 25,
  cheenti: 33,
  makdi: 55,
};
/** 第几关第一次出现什么（小怪 / 陷阱 / 道具的 key）。 */
const INTRO: Record<number, string> = {
  6: 'chuha',
  7: 'clock',
  8: 'stone',
  12: 'makkhi',
  14: 'ice',
  16: 'honey',
  18: 'chipkali',
  21: 'star',
  23: 'wild',
  25: 'kawwa',
  28: 'chilli',
  33: 'cheenti',
  41: 'bomb',
  52: 'pit',
  55: 'makdi',
};
/** 这一关第一次出现的东西（给“新！”提示用），没有就是 null。 */
export function introAt(n: number): string | null {
  return INTRO[n] ?? null;
}

/** 这一关小怪掉什么：每 10–20 关换一档，越往后越好。第 6 关（老鼠第一次出场）不掉。 */
export function dropsAt(n: number): DropTable {
  const t = (kinds: PickupKind[], weights: number[], clock = 3, rate = 0.5): DropTable => ({
    kinds,
    weights,
    rate,
    clock,
  });
  if (n < 7) return t([], [], 3, 0);
  // 新道具出场那关：必掉、只掉它
  if (n === 7) return t(['clock'], [1], 3, 1);
  if (n === 21) return t(['star'], [1], 3, 1);
  if (n === 41) return t(['bomb'], [1], 3, 1);
  if (n <= 20) return t(['clock'], [1]);
  if (n <= 40) return t(['clock', 'star'], [3, 2]);
  if (n <= 50) return t(['clock', 'star', 'bomb'], [3, 2, 2]);
  if (n <= 70) return t(['star', 'bomb'], [3, 2], 3, 0.55);
  return t(['clock', 'star', 'bomb'], [2, 2, 2], 5, 0.6);
}

/** 0..1：这一关在它的 10 关小循环里有多紧。 */
export function tension(n: number) {
  if (n <= 3) return 0;
  const phase = (n - 1) % 10;
  const long = Math.min(1, n / 100);
  const saw = phase === 9 ? 1 : phase / 12;
  return Math.min(1, saw * 0.75 + long * 0.25);
}

/** 这一关希望 bot（≈ 认真玩的普通玩家）一次过的概率。 */
export function passRate(n: number) {
  const b = bossAt(n);
  if (b === 'final') return 0.5;
  if (b === 'big') return 0.4;
  if (b === 'mini') return 0.58;
  if (n <= 9) return 1;
  return lerp(0.86, 0.64, tension(n));
}

/** 表里第 q 分位的步数（q 在 PAR_Q 的两档之间时线性插值）。 */
function parAt(row: readonly number[], q: number) {
  if (q <= PAR_Q[0]!) return row[0]!;
  for (let i = 1; i < PAR_Q.length; i++)
    if (q <= PAR_Q[i]!) {
      const t = (q - PAR_Q[i - 1]!) / (PAR_Q[i]! - PAR_Q[i - 1]!);
      return lerp(row[i - 1]!, row[i]!, t);
    }
  return row[row.length - 1]!;
}

/**
 * 这一关给几步 = 紧的那头（三成局数够用的步数）+ 富余 × tune.pad。
 * tune.pad = 1 时正好是 passRate(n) 分位；开头 9 关再多给一截，保证新手也过。
 */
function budget(n: number, est: number) {
  const row = PAR[n];
  if (!row) return Math.ceil(est * (0.8 + 0.2 * tune.pad));
  const base = parAt(row, PAR_Q[0]!);
  let target = parAt(row, passRate(n));
  if (n <= 9) target = Math.max(target + 2, parAt(row, 0.9) * 1.15 + 3);
  return Math.max(4, Math.ceil(base + (target - base) * tune.pad));
}

// ───────────────────────── Boss 关

interface BossRow {
  type: BossType;
  hp: number;
  script: BossActKind[];
  every: number[];
  power: number[];
  phases: number[];
  summon: MobType[];
  /** 表里没有这关时的估算步数。 */
  est: number;
}
const BOSSES: Record<number, BossRow> = {
  10: {
    type: 'billi',
    hp: 38,
    script: ['eat'],
    every: [4],
    power: [2],
    phases: [],
    summon: [],
    est: 70,
  },
  20: {
    type: 'chuharaja',
    hp: 32,
    script: ['summon'],
    every: [4],
    power: [1],
    phases: [],
    summon: ['chuha'],
    est: 75,
  },
  30: {
    type: 'makdirani',
    hp: 54,
    script: ['web'],
    every: [4],
    power: [2],
    phases: [],
    summon: [],
    est: 80,
  },
  40: {
    type: 'kawwakaptaan',
    hp: 56,
    script: ['rubble'],
    every: [4],
    power: [2],
    phases: [],
    summon: [],
    est: 85,
  },
  50: {
    type: 'daku',
    hp: 58,
    script: ['eat', 'summon', 'rubble'],
    every: [4, 3],
    power: [2, 2],
    phases: [0.5],
    summon: ['chuha', 'kawwa'],
    est: 130,
  },
  60: {
    type: 'billi',
    hp: 56,
    script: ['eat', 'rubble'],
    every: [3],
    power: [2],
    phases: [],
    summon: [],
    est: 92,
  },
  70: {
    type: 'chuharaja',
    hp: 34,
    script: ['summon', 'eat'],
    every: [3],
    power: [2],
    phases: [],
    summon: ['chuha', 'makkhi'],
    est: 97,
  },
  80: {
    type: 'makdirani',
    hp: 64,
    script: ['web', 'summon'],
    every: [3],
    power: [2],
    phases: [],
    summon: ['makdi'],
    est: 102,
  },
  90: {
    type: 'kawwakaptaan',
    hp: 74,
    script: ['rubble', 'bolt'],
    every: [3],
    power: [2],
    phases: [],
    summon: [],
    est: 107,
  },
  100: {
    type: 'toofan',
    hp: 135,
    script: ['rain', 'wind', 'bolt', 'summon'],
    every: [4, 3, 3],
    power: [2, 2, 3],
    phases: [0.66, 0.33],
    summon: ['makkhi', 'kawwa'],
    est: 185,
  },
};

function makeBossStage(n: number): StageDef {
  const rng = makeRng(mixSeed(n, 0xb055));
  const row = BOSSES[n]!;
  const big = bossAt(n) !== 'mini';
  const size = big ? 6 : 5;
  const w = big ? 3 : 2;
  const evolved = n > 50 && !big;
  // Boss 贴着上边，左右留一两列；进化版往下挪一行，四面都能打到
  const at = (evolved ? size : 0) + 1 + rng.int(size - w - 1);
  const def: BossDef = {
    type: row.type,
    at,
    w,
    hp: row.hp,
    script: row.script,
    every: row.every,
    power: row.power,
    phases: row.phases,
    summon: row.summon,
    evolved,
  };
  const taken = new Set<number>();
  const r0 = Math.floor(at / size);
  const c0 = at % size;
  for (let r = r0; r < r0 + w; r++) for (let c = c0; c < c0 + w; c++) taken.add(r * size + c);
  const place = (count: number) => {
    const out: number[] = [];
    for (let guard = 0; out.length < count && guard < 400; guard++) {
      const k = rng.int(size * size);
      if (taken.has(k)) continue;
      taken.add(k);
      out.push(k);
    }
    return out;
  };
  // 第二章的 Boss 关地上也有陷阱
  const honey = n >= 60 ? place(n === 100 ? 2 : 1) : [];
  const pits = n >= 80 ? place(n === 100 ? 2 : 1) : [];
  const start = place(3).map((k) => ({ at: k, tier: rng.next() < 0.6 ? 1 : 2 }));
  return {
    n,
    size,
    stones: [],
    ice: [],
    start,
    spawn: [6, 3, 1],
    wild: n >= 23 ? 0.02 : 0,
    goals: [{ kind: 'boss' }],
    moves: budget(n, row.est),
    mobs: [],
    queue: [],
    honey,
    pits,
    chilli: n === 100 ? 0.04 : 0,
    chillis: [],
    boss: def,
    drops: dropsAt(n),
  };
}

// ───────────────────────── 普通关

export function makeStage(n: number): StageDef {
  if (bossAt(n)) return makeBossStage(n);
  const rng = makeRng(mixSeed(n, 0x10d));
  const phase = (n - 1) % 10;
  const depth = Math.min(1, n / 100);
  const intro = INTRO[n];

  // 小怪：出场那关只放一只新的；之后从已经出场的里面挑，新来的更常见
  const pool = (Object.keys(MOB_FROM) as MobType[]).filter((t) => MOB_FROM[t] <= n);
  const pickType = (have: MobType[]): MobType => {
    const ok = pool.filter((t) => !((t === 'chipkali' || t === 'makdi') && have.includes(t)));
    return ok[rng.weighted(ok.map((_, i) => (i >= ok.length - 2 ? 3 : 1)))]!;
  };
  const types: MobType[] = [];
  if (intro && intro in MOB_FROM) types.push(intro as MobType);
  else if (intro === 'clock' || intro === 'star' || intro === 'bomb') {
    types.push(pickType(types), pickType(types));
  } else if (n > 6 && !intro) {
    const count = rng.weighted(n < 20 ? [3, 7] : n < 45 ? [2, 5, 4] : [2, 4, 5, 3]);
    for (let i = 0; i < count; i++) types.push(pickType(types));
  }
  const statics = types.filter((t) => t !== 'cheenti').length;

  const size = n > 10 && (types.length >= 2 || rng.next() < 0.2 + depth * 0.4) ? 5 : 4;
  const cellsN = size * size;

  // 新甜点的级数分布：有的关“大块多”，目标也跟着高
  const rich = n > 30 && rng.next() < 0.3;
  const spawn = n <= 5 ? [1] : rich ? [6, 3, 1] : [9, 1];
  const total = spawn.reduce((s, w) => s + w, 0);
  const perMove = spawn.reduce((s, w, i) => s + (w / total) * unitsOf(i + 1), 0);
  const wild = n < 23 ? 0 : intro === 'wild' ? 0.04 : rng.pick([0, 0.01, 0.02, 0.03]);

  // 占格子的东西
  const taken = new Set<number>();
  const blocked = new Set<number>(); // 石臼和不会动的小怪
  const inner = (at: number) => {
    const r = Math.floor(at / size);
    const c = at % size;
    return r > 0 && c > 0 && r < size - 1 && c < size - 1;
  };
  const corner = (at: number) => {
    const r = Math.floor(at / size);
    const c = at % size;
    return (r === 0 || r === size - 1) && (c === 0 || c === size - 1);
  };
  const openSides = (at: number) => {
    const r = Math.floor(at / size);
    const c = at % size;
    let open = 0;
    if (c > 0 && !blocked.has(at - 1)) open++;
    if (c < size - 1 && !blocked.has(at + 1)) open++;
    if (r > 0 && !blocked.has(at - size)) open++;
    if (r < size - 1 && !blocked.has(at + size)) open++;
    return open;
  };
  const place = (count: number, ok: (at: number) => boolean = () => true) => {
    const out: number[] = [];
    for (let guard = 0; out.length < count && guard < 400; guard++) {
      const at = rng.int(cellsN);
      if (taken.has(at) || !ok(at)) continue;
      taken.add(at);
      out.push(at);
    }
    return out;
  };
  let stoneN =
    n < 8 ? 0 : intro === 'stone' ? 1 : size === 5 ? rng.int(3) + (n >= 30 ? 1 : 0) : rng.int(2);
  if (size === 4) stoneN = Math.min(stoneN, Math.max(0, 2 - statics));
  if (size === 5) stoneN = Math.min(stoneN, Math.max(0, 4 - statics));
  const planned = statics + stoneN;
  /** 放一个挡路的：4×4 上只有它一个时才能放中间；小怪不进角、三面要通；谁也不能被围死。 */
  const placeBlock = (isMob: boolean): number | null => {
    const got = place(1, (at) => {
      if (size === 4 && inner(at) && planned > 1) return false;
      if (isMob && (corner(at) || openSides(at) < 3)) return false;
      blocked.add(at);
      const fine = [...blocked].every((b) => openSides(b) >= 2);
      blocked.delete(at);
      return fine;
    });
    if (!got.length) return null;
    blocked.add(got[0]!);
    return got[0]!;
  };

  const mobs: NonNullable<StageDef['mobs']> = [];
  const hpOf = (t: MobType) => MOB_HP[t] + (n >= 45 && t !== 'makkhi' ? 1 : 0) + (n >= 75 ? 1 : 0);
  for (const t of types) {
    if (t === 'cheenti') continue;
    const at = placeBlock(true);
    if (at !== null) mobs.push({ type: t, at, hp: intro === t ? MOB_HP[t] : hpOf(t) });
  }
  const stones: number[] = [];
  for (let i = 0; i < stoneN; i++) {
    const at = placeBlock(false);
    if (at !== null) stones.push(at);
  }
  const innerBlocks = [...blocked].filter(inner).length;

  // 陷阱：一关最多两三样，出场那关只放那一样
  const gimmicks: string[] = [];
  if (intro === 'ice' || intro === 'honey' || intro === 'chilli' || intro === 'pit')
    gimmicks.push(intro);
  else if (!intro) {
    const cands: string[] = [];
    if (n > 14 && rng.next() < 0.3) cands.push('ice');
    if (n > 16 && rng.next() < 0.35) cands.push('honey');
    if (n > 28 && rng.next() < 0.35) cands.push('chilli');
    if (n > 52 && rng.next() < 0.4) cands.push('pit');
    const max = n < 60 ? 2 : 3;
    while (cands.length > max) cands.splice(rng.int(cands.length), 1);
    gimmicks.push(...cands);
  }
  const ice = gimmicks.includes('ice') ? place(size === 5 ? 3 + rng.int(3) : 2 + rng.int(2)) : [];
  const honey = gimmicks.includes('honey')
    ? place(intro === 'honey' ? 2 : 1 + rng.int(size === 5 ? 3 : 2))
    : [];
  const pits = gimmicks.includes('pit') ? place(intro === 'pit' ? 1 : 1 + rng.int(2)) : [];
  const chilli = gimmicks.includes('chilli') ? 0.05 + depth * 0.04 : 0;

  // 蚂蚁、开局的辣椒和甜点
  for (const t of types)
    if (t === 'cheenti') {
      const [at] = place(1);
      if (at !== undefined) mobs.push({ type: t, at, hp: intro === t ? MOB_HP[t] : hpOf(t) });
    }
  const chillis = intro === 'chilli' ? place(1) : [];
  const start = place(n <= 3 ? 2 : 2 + rng.int(2)).map((at) => ({
    at,
    tier: rng.next() < 0.75 ? 1 : 2,
  }));
  if (intro === 'wild') start.push({ at: place(1)[0]!, tier: WILD });

  // 玩法：0 只做甜点（小怪只是捣乱）；1 做甜点 + 打跑场上的小怪；2 专门打小怪，带增援
  const mode = !mobs.length ? 0 : intro ? 1 : rng.weighted([2, 5, 3]);
  const queue: NonNullable<StageDef['queue']> = [];
  if (mode === 2) {
    const extra = 1 + (mobs.length === 1 ? 1 : 0) + rng.int(2 + Math.min(2, Math.floor(n / 25)));
    const have = mobs.map((m) => m.type);
    for (let i = 0; i < extra; i++) {
      // 增援不来壁虎和蜘蛛（落点随机，容易把棋盘粘死）
      let t = pickType(have);
      if (t === 'chipkali' || t === 'makdi') t = 'chuha';
      queue.push({ type: t, hp: hpOf(t) });
    }
  }

  // 目标：先定这关打算让玩家走多少步，再换算成要做出的级数
  const want = lerp(22, 95, depth) + phase * 3 + (size === 5 ? 18 : 0);
  let top = Math.round(Math.log2(Math.max(8, want * perMove))) + 1;
  const blocks = blocked.size;
  const cap = size === 5 ? (blocks >= 4 ? 9 : 10) : blocks >= 2 || innerBlocks ? 7 : blocks ? 8 : 9;
  top = Math.max(n <= 2 ? 4 : 5, Math.min(cap, top, MAX_TIER - 1));
  if (n <= 5) top = Math.min(top, 3 + Math.ceil(n / 2));
  if (mode === 1) top = Math.max(5, top - 1);

  const goals: Goal[] = [];
  if (mode !== 2) {
    const style =
      n <= 6 || intro ? 0 : mode === 1 ? rng.weighted([4, 3, 0]) : rng.weighted([4, 3, 2]);
    if (style === 0) {
      goals.push({ kind: 'make', tier: top, count: 1 });
    } else if (style === 1) {
      // 做 k 块低一两级的：总量和“1 块 top”差不多，但不用把它们并到一起
      const down = 1 + rng.int(2);
      goals.push({ kind: 'make', tier: top - down, count: 2 ** down - rng.int(2) });
    } else {
      goals.push({ kind: 'make', tier: top, count: 1 });
      const down = 2 + rng.int(2);
      goals.push({
        kind: 'make',
        tier: Math.max(2, top - down),
        count: 2 ** down + 1 + rng.int(2 ** (down - 1)),
      });
    }
  }
  if (mode >= 1) goals.push({ kind: 'mobs', count: mobs.length + queue.length });
  if (ice.length) goals.push({ kind: 'ice' });

  // 步数（估算公式只在 par.ts 里没有这关时用）
  let need = 0;
  for (const g of goals) if (g.kind === 'make') need = Math.max(need, g.count * unitsOf(g.tier));
  const have = start.reduce((s, t) => s + (t.tier > 0 ? unitsOf(t.tier) : 0), 0);
  const free = cellsN - blocks - ice.length;
  const crowd =
    (size === 5 ? 0.85 + innerBlocks * 0.12 : 1 + innerBlocks * 0.25) * (16 / free) ** 0.5;
  const make = need ? Math.max(1, (need - have) / perMove) * 1.1 + (10 + top * 1.6) * crowd : 0;
  let hunt = 0;
  if (mode >= 1) for (const m of [...mobs, ...queue]) hunt += 4 + (m.hp ?? MOB_HP[m.type]) * 2.5;
  const est = Math.max(make, hunt) + Math.min(make, hunt) * 0.25 + ice.length * 3 + 6;
  const moves = budget(n, est);

  return {
    n,
    size,
    stones,
    ice,
    start,
    spawn,
    wild,
    goals,
    moves,
    mobs,
    queue,
    honey,
    pits,
    chilli,
    chillis,
    boss: null,
    drops: dropsAt(n),
  };
}

/** 第 attempt 次打第 n 关时，新甜点用哪个种子（每次重试不一样，但可复现）。 */
export function stageSeed(n: number, attempt: number) {
  return mixSeed(n * 7919 + 13, attempt);
}

export const ENDLESS_FROM = 10;
export const ENDLESS_SIZE = 5;
