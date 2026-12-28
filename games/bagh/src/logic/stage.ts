/**
 * 关卡生成：第 1–100 关都由关卡号算出来（固定种子），不存关卡文件。
 * 每 10 关一段（band 0–9）：每段有自己的新害虫、掉落池、陷阱；第二章（51+）每关主题里至少一种第二章害虫。
 * 每关 3–5 波；第 10/20/…/90 关最后一波带小 Boss（30/40/80/90 是狂暴版），第 50 关大 Boss、
 * 第 100 关最终 Boss（这两关 Boss 身边的护卫更多）。
 */
import {
  MAX_STAGE,
  bandOf,
  chapterOf,
  makeRng,
  mixSeed,
  stageScale,
  type Rng,
} from '../../../_kit/src/td';
import {
  BAND_DROPS,
  BAND_TRAPS,
  BOSSES,
  PEST,
  PESTS,
  ROWS,
  bossAt,
  type BossId,
  type DropId,
  type PestId,
  type TrapKind,
} from './defs';

export interface Spawn {
  t: number;
  type: PestId;
  row: number;
  /** Boss 的狂暴版。 */
  enraged?: boolean;
}
export interface Wave {
  spawns: Spawn[];
  boss: boolean;
}
export interface StageDef {
  n: number;
  /** 血量单位：beetle 的血量。 */
  hpUnit: number;
  /** 啃咬伤害的倍率。 */
  biteUnit: number;
  waves: Wave[];
  boss: boolean;
  theme: PestId[];
  /** 第几章（1 = 晴天菜园，2 = 冬天傍晚的芥菜花田）。 */
  chapter: 1 | 2;
  /** 第几段（0–9）。 */
  band: number;
  /** Boss 关：最后一波的 Boss。 */
  bossId?: BossId;
  /** Boss 是狂暴版（第二次出场）。 */
  enraged?: boolean;
  /** 本段的掉落池。 */
  drops: DropId[];
  /** 本段会出的陷阱。 */
  traps: TrapKind[];
  /** 这一关第一次出现的新害虫（界面弹介绍）。 */
  fresh?: PestId;
}

/** 第 1 关 beetle 的血量。由 tools/sim.ts 调出来的。 */
export const HP0 = 30;
/**
 * 难度旋钮：界面在开了广告补给时把 hp 调高（第 11 关起 1.5）；tools 也用它。
 * from = 从第几关起才乘 hp（默认 1 = 全部关）；只有 tools/adkit.ts 用它来模拟“第 11 关起”。
 */
export const tune = { hp: 1, from: 1 };
export const BUDGET0 = 6;
export const WAVE_STEP = 0.5;
/** 第二章的害虫花样多、单只更难缠（钻地、飞、放小虫），同样的预算下整体血量/啃咬再乘这个数。tools/sim.ts 调出来的。 */
export const CH2_EASE = 0.9;
/** Boss 波里小兵占的预算比例：小 Boss / 大 Boss / 最终 Boss。 */
export const BOSS_ESCORT = { mini: 0.3, big: 0.9, final: 0.6 } as const;

const clampStage = (n: number) => Math.max(1, Math.min(MAX_STAGE, Math.floor(n) || 1));

export const isBossStage = (n: number) => n % 10 === 0;
export const waveCount = (n: number) => Math.min(5, 3 + Math.floor((n - 1) / 15));
/** 第 n 关所在段的掉落池 / 陷阱（无尽模式用基准关的）。 */
export const dropsOf = (n: number): DropId[] => [...BAND_DROPS[bandOf(clampStage(n))]!];
export const trapsOf = (n: number): TrapKind[] => [...BAND_TRAPS[bandOf(clampStage(n))]!];

/** 第 n 关能排进波次的害虫（不含 Boss 和 larva/mite）。 */
export const unlocked = (n: number): PestId[] =>
  PESTS.filter((p) => !PEST[p].boss && !PEST[p].minion && PEST[p].from <= n);
/** 这一关第一次出现的新害虫。 */
export const freshAt = (n: number): PestId | undefined =>
  PESTS.find((p) => !PEST[p].boss && !PEST[p].minion && PEST[p].from === n);

function pickTheme(n: number, rng: Rng) {
  const pool = unlocked(n);
  const want = Math.min(pool.length, n < 8 ? 2 : 3);
  const chosen: PestId[] = [];
  const left = [...pool];
  const take = (p: PestId) => {
    chosen.push(p);
    left.splice(left.indexOf(p), 1);
  };
  const fresh = freshAt(n);
  if (fresh) take(fresh);
  // 第二章：主题里至少一种第二章的新害虫，其余的抽签时第二章害虫的权重也高一倍
  const ch2 = chapterOf(n) === 2;
  if (ch2 && !chosen.some((p) => PEST[p].chapter === 2)) {
    const news = left.filter((p) => PEST[p].chapter === 2);
    if (news.length) take(news[rng.int(news.length)]!);
  }
  while (chosen.length < want && left.length)
    take(left[rng.weighted(left.map((p) => (ch2 && PEST[p].chapter === 2 ? 2 : 1)))]!);
  return { chosen, weights: chosen.map(() => rng.range(0.6, 1.6)) };
}

interface BossSlot {
  id: BossId;
  enraged: boolean;
  /** 小兵占预算的比例。 */
  escort: number;
}

/** 一组害虫走同一行或相邻两行；rowBias 让某些行更容易被盯上。 */
function buildWave(
  budget: number,
  chosen: PestId[],
  weights: number[],
  rowBias: number[],
  rng: Rng,
  boss: BossSlot | null,
): Wave {
  const spawns: Spawn[] = [];
  let t = 0;
  let left = budget;
  if (boss) {
    const s: Spawn = { t: 2, type: boss.id, row: 1 + rng.int(ROWS - 2) };
    if (boss.enraged) s.enraged = true;
    spawns.push(s);
    left = budget * boss.escort;
  }
  let guard = 0;
  while (left > 0.3 && guard++ < 40) {
    const type = chosen[rng.weighted(weights)]!;
    const def = PEST[type];
    const groupBudget = Math.min(left, budget * rng.range(0.25, 0.5));
    // 同一行一口气最多来 7 只，多出来的预算换一行再来
    const count = Math.min(7, Math.max(1, Math.round(groupBudget / def.cost)));
    const row = rng.weighted(rowBias);
    const spread = rng.next() < 0.4;
    for (let i = 0; i < count; i++) {
      let r = row;
      if (spread && i % 2 === 1) {
        const side = Math.max(0, Math.min(ROWS - 1, row + (rng.next() < 0.5 ? -1 : 1)));
        if (rowBias[side]! > 0) r = side;
      }
      spawns.push({ t, type, row: r });
      t += def.gap * rng.range(0.85, 1.15);
    }
    left -= count * def.cost;
    t += rng.range(0.6, 1.6);
  }
  spawns.sort((a, b) => a.t - b.t);
  return { spawns, boss: !!boss };
}

/** 第 n 关（超出 1–100 的按边界算：老存档里的 300 关 = 第 100 关）。 */
export function makeStage(stage: number): StageDef {
  const n = clampStage(stage);
  const rng = makeRng(mixSeed(n, 104729));
  const { chosen, weights } = pickTheme(n, rng);
  const at = bossAt(n);
  const count = waveCount(n);
  // 前几关只开中间三行，让新手不用一下子守五行
  const open = n <= 4 ? 3 : n <= 10 ? 4 : ROWS;
  const first = Math.floor((ROWS - open) / 2);
  const rowBias: number[] = [];
  for (let r = 0; r < ROWS; r++)
    rowBias.push(r >= first && r < first + open ? rng.range(0.5, 1.5) : 0);
  const waves: Wave[] = [];
  // 新手期（前 40 关）每波的害虫少一些
  const intro = n < 40 ? 0.6 + 0.4 * ((n - 1) / 39) : 1;
  for (let w = 0; w < count; w++) {
    const slot: BossSlot | null =
      at && w === count - 1 ? { ...at, escort: BOSS_ESCORT[BOSSES[at.id].kind] } : null;
    waves.push(
      buildWave(BUDGET0 * intro * (1 + WAVE_STEP * w), chosen, weights, rowBias, rng, slot),
    );
  }
  const chapter = chapterOf(n);
  const scale = stageScale(n) * (chapter === 2 ? CH2_EASE : 1);
  const def: StageDef = {
    n,
    hpUnit: HP0 * (n >= tune.from ? tune.hp : 1) * scale,
    biteUnit: scale,
    waves,
    boss: !!at,
    theme: chosen,
    chapter,
    band: bandOf(n),
    drops: dropsOf(n),
    traps: trapsOf(n),
  };
  if (at) {
    def.bossId = at.id;
    if (at.enraged) def.enraged = true;
  }
  const fresh = freshAt(n);
  if (fresh) def.fresh = fresh;
  return def;
}

export const ENDLESS_HP_STEP = 1.1;
/** 通过这一关后开放无尽模式；基准强度也不低于它。 */
export const ENDLESS_FROM = 10;
/** 无尽模式每 5 波的 Boss：按基准关所在的章，在该章的小 Boss 里轮换；轮完一遍后是狂暴版。 */
export const ENDLESS_BOSSES: Record<1 | 2, readonly BossId[]> = {
  1: ['stag', 'ghonga'],
  2: ['surang', 'pala'],
};
/** 无尽模式的基准关（不低于 ENDLESS_FROM，不高于 100）。 */
export const endlessBase = (anchor: number) => clampStage(Math.max(ENDLESS_FROM, anchor));

/** 无尽模式的第 w 波（从 0 数）：以玩家最高关为基准，每波更多更硬，每 5 波一个 Boss。 */
export function endlessWave(
  anchor: number,
  w: number,
  seed: number,
): { wave: Wave; hpUnit: number; biteUnit: number } {
  const rng = makeRng(mixSeed(seed, w + 1));
  const n = endlessBase(anchor);
  const chapter = chapterOf(n);
  // 波数高了会混进后面的害虫，但第一章的基准关不会刷出第二章的
  const reach = Math.max(n, 8 + w * 2);
  const pool = unlocked(chapter === 1 ? Math.min(reach, 50) : Math.min(reach, MAX_STAGE));
  const chosen: PestId[] = [];
  const left = [...pool];
  while (chosen.length < Math.min(3, pool.length))
    chosen.push(left.splice(rng.int(left.length), 1)[0]!);
  const weights = chosen.map(() => rng.range(0.6, 1.6));
  const rowBias = new Array<number>(ROWS).fill(1);
  const step = ENDLESS_HP_STEP ** w;
  const scale = stageScale(n) * 0.85 * step * (chapter === 2 ? CH2_EASE : 1);
  let slot: BossSlot | null = null;
  if (w % 5 === 4) {
    const list = ENDLESS_BOSSES[chapter];
    const turn = Math.floor(w / 5);
    slot = { id: list[turn % list.length]!, enraged: turn >= list.length, escort: 0.5 };
  }
  return {
    wave: buildWave(BUDGET0 * (1 + 0.18 * w), chosen, weights, rowBias, rng, slot),
    hpUnit: HP0 * scale,
    biteUnit: scale,
  };
}
