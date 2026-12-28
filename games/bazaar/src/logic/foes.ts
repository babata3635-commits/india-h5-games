/**
 * 100 关的“剧本”：哪一关出哪些小怪、陷阱，Boss 是谁、会什么招，打怪掉什么。
 *
 * 节奏（每样新东西第一次出现时有教学卡）：
 *   7 猴子 · 10 小 Boss 猴子头领 · 14 乌鸦 · 20 乌鸦女王 · 23 假货 · 27 老鼠 · 30 街头魔术师
 *   33 山羊 · 36 铁链 · 40 贪心财主 · 44 鞭炮 · 50 大 Boss 集市恶霸（两阶段）
 *   51 起第二章「夜晚庙会」：60 鞭炮大叔 · 70 木偶王 · 80 猫头鹰巫师（天黑）· 90 鼠王 · 100 最终 Boss（三阶段）
 * 掉落随关卡变：前段掉撤回、洗牌；中段加吸铁石、移出；第二章加灯笼和笼子，越往后越强。
 */
import type { Rng } from '../../../_kit/src/td';
import type { BossDef, BossId, FoeKind, Loot } from './geo';

export const MAX_STAGE = 100;
/** 第二章（夜晚庙会）从这一关开始。 */
export const CH2_FROM = 51;
/** 第二章素材提前多少关开始在后台下载。 */
export const CH2_PREFETCH = 44;

export function chapterOf(n: number): 1 | 2 {
  return n >= CH2_FROM ? 2 : 1;
}
export function isBossStage(n: number) {
  return n % 10 === 0;
}

/** 新东西第一次出现的关。 */
export const UNLOCK = {
  bandar: 7,
  kauwa: 14,
  nakli: 23,
  chuha: 27,
  bakri: 33,
  chain: 36,
  fuse: 44,
} as const;
export type Feature = keyof typeof UNLOCK;
const FEATURES = Object.keys(UNLOCK) as Feature[];

// prettier-ignore
export const BOSSES: Record<number, BossDef> = {
  10: { id: 'sardar', every: 7, power: 1, phases: [['bandar', 'bandar']], drops: [] },
  20: { id: 'rani', every: 6, power: 2, phases: [['leaves', 'kauwa', 'leaves']], drops: [] },
  30: { id: 'jadugar', every: 6, power: 2, phases: [['nakli', 'leaves', 'nakli']], drops: [] },
  40: { id: 'seth', every: 6, power: 2, phases: [['lock', 'chuha', 'lock']], drops: [] },
  50: {
    id: 'thug', every: 6, power: 2,
    phases: [['bakri', 'lock', 'bandar'], ['fuse', 'leaves', 'chuha']],
    drops: [['magnet', 'shuffle']],
  },
  60: { id: 'chakri', every: 6, power: 3, phases: [['fuse', 'leaves', 'fuse']], drops: [] },
  70: { id: 'kathputli', every: 6, power: 2, phases: [['chain', 'bandar', 'chain']], drops: [] },
  80: { id: 'ullu', every: 8, power: 2, phases: [['dark', 'kauwa', 'nakli']], drops: [] },
  90: { id: 'mushak', every: 6, power: 3, phases: [['chuha', 'nakli', 'chuha']], drops: [] },
  100: {
    id: 'maha', every: 6, power: 3,
    phases: [['bandar', 'lock', 'nakli'], ['chain', 'fuse', 'chuha'], ['dark', 'leaves', 'bakri']],
    drops: [['magnet', 'lantern'], ['cage', 'out']],
  },
};

export const BOSS_IDS: readonly BossId[] = [
  'sardar',
  'rani',
  'jadugar',
  'seth',
  'thug',
  'chakri',
  'kathputli',
  'ullu',
  'mushak',
  'maha',
];

/** 第二章的 Boss（美术在第二章图集里）。 */
export const CH2_BOSSES: ReadonlySet<BossId> = new Set([
  'chakri',
  'kathputli',
  'ullu',
  'mushak',
  'maha',
]);

/** 打掉一个小怪可能掉什么（按关卡段变）。 */
export function lootPool(n: number): Loot[] {
  if (n <= 20) return ['undo', 'shuffle', 'undo'];
  if (n <= 50) return ['undo', 'shuffle', 'magnet', 'out'];
  if (n <= 80) return ['magnet', 'out', 'lantern', 'shuffle'];
  return ['magnet', 'lantern', 'cage', 'out'];
}

/** 打掉 Boss 一个阶段之外，Boss 关开打前送的“见面礼”（第一阶段打完以前就能用）。 */
export function bossLoot(n: number): Loot[] {
  if (n === 100) return ['lantern', 'cage'];
  if (n === 50) return ['magnet'];
  if (n >= 60) return [n % 20 === 0 ? 'lantern' : 'cage'];
  return [];
}

export interface Script {
  /** 这一关的普通小怪（Boss 关为空：小怪由 Boss 叫）。 */
  foes: { kind: FoeKind; count: number }[];
  nakli: number;
  chains: number;
  fuses: number;
  villain?: BossDef;
}

/** 第 n 关出什么。rng 只用来在已解锁的里面挑“这一关的主打”。 */
export function scriptOf(n: number, rng: Rng): Script {
  const sc: Script = { foes: [], nakli: 0, chains: 0, fuses: 0 };
  if (isBossStage(n)) {
    sc.villain = BOSSES[n];
    // 第二章 Boss 关垫一点陷阱
    if (n >= 60) sc.nakli = 2;
    return sc;
  }
  const open = FEATURES.filter((f) => n >= UNLOCK[f]);
  if (!open.length) return sc;
  // 刚解锁的那样东西连着主打 3 关（第一关就是教学关），之后随机挑 1–3 样
  const fresh = open.filter((f) => n - UNLOCK[f] < 3);
  const want =
    n >= 51 ? 2 + (rng.next() < 0.45 ? 1 : 0) : n >= 30 ? 1 + (rng.next() < 0.5 ? 1 : 0) : 1;
  const picks = new Set<Feature>(fresh.slice(0, want));
  const rest = open.filter((f) => !picks.has(f));
  while (picks.size < Math.min(want, open.length) && rest.length) {
    picks.add(rest.splice(rng.int(rest.length), 1)[0]!);
  }
  const late = n >= 51 ? 1 : 0;
  for (const f of picks) {
    if (f === 'bandar')
      sc.foes.push({ kind: 'bandar', count: 1 + (n >= 40 ? rng.int(2) : 0) + late });
    else if (f === 'kauwa') sc.foes.push({ kind: 'kauwa', count: 1 });
    else if (f === 'chuha') sc.foes.push({ kind: 'chuha', count: 1 + (n >= 75 ? rng.int(2) : 0) });
    else if (f === 'bakri') sc.foes.push({ kind: 'bakri', count: 1 });
    else if (f === 'nakli') sc.nakli = 2 + rng.int(2) + late;
    else if (f === 'chain') sc.chains = 1 + rng.int(2) + late;
    else sc.fuses = 1 + rng.int(2) + late;
  }
  return sc;
}

/** 这一关第一次出现（要放教学卡）的东西。 */
export function introAt(n: number): Feature | null {
  return FEATURES.find((f) => UNLOCK[f] === n) ?? null;
}
