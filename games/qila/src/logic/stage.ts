/**
 * 关卡生成：第 1–100 关都由关卡号算出来（固定种子，所有玩家同一关的敌人一样），不存关卡文件。
 * 每 10 关一段（band 0–9），每段有自己的掉落池和陷阱；第二章（51+）每关主题至少带一种第二章的怪。
 * 每关 3–5 波；第 10/20/…/90 关最后一波是小 Boss，第 50 关大 Boss，第 100 关最终 Boss。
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
  ENEMIES,
  ENEMY,
  ENRAGE_HP,
  bossAt,
  type BossId,
  type DropId,
  type EnemyId,
  type TrapKind,
} from './defs';

export interface Spawn {
  /** 距这一波开始的秒数。 */
  t: number;
  type: EnemyId;
}
export interface Wave {
  spawns: Spawn[];
  boss: boolean;
  /** 这一波的 Boss 是哪个（boss 为 true 时才有）。 */
  bossId?: BossId;
  /** Boss 是狂暴版。 */
  enraged?: boolean;
}
export interface StageDef {
  n: number;
  /** 血量单位：grunt 的血量。 */
  hpUnit: number;
  waves: Wave[];
  boss: boolean;
  /** 这一关偏重的敌人（给界面做预告）。 */
  theme: EnemyId[];
  /** 第几章（1 = 白天沙漠城堡，2 = 雨夜山城）。 */
  chapter: 1 | 2;
  /** 第几段（0–9）。 */
  band: number;
  /** Boss 关：是哪个 Boss。 */
  bossId?: BossId;
  /** Boss 关：是狂暴版（第二次出场）。 */
  enraged?: boolean;
  /** 本段掉落池。 */
  drops: DropId[];
  /** 本段会出的陷阱。 */
  traps: TrapKind[];
  /** 本关首次出现的新怪（界面弹介绍）。 */
  fresh?: EnemyId;
  /** 生成这一关时的 tune.hp（已经乘进 hpUnit 里了；Battle 用它给 Boss 本体减掉一部分）。 */
  tuneHp?: number;
}

/** 第 1 关 grunt 的血量。由 tools/sim.ts 调出来的。 */
export const HP0 = 85;
/** 每段的血量修正（tools/sim.ts 调出来的，把各段 bot 的重打次数拉平）。 */
export const BAND_HP: readonly number[] = [1, 0.86, 1, 1, 1, 0.97, 1, 1, 1, 1];
/** 只给 tools/sim.ts 调参用（以及界面的广告难度）：临时整体放大血量。 */
export const tune = { hp: 1 };
/**
 * tune.hp 对 Boss 本体只生效一部分：Boss 血量 ×tune.hp^(1 - BOSS_TUNE_RELIEF)。
 * Boss 战是拼输出的硬仗，本来就调在“bot 一次通过 60% 上下”，再整体 ×1.5 就成了墙
 *（bot 实测第 50 关一次通过率掉到 3%），所以广告难度主要加在小怪身上。
 */
export const BOSS_TUNE_RELIEF = 0.75;
/** 一波敌人的基础预算。 */
export const BUDGET0 = 11;
/** 同一关里每波比上一波多的预算比例。 */
export const WAVE_STEP = 0.45;
/** Boss 波里护卫小怪占的预算比例：小 Boss / 大 Boss 和最终 Boss。 */
export const ESCORT = { mini: 0.5, big: 0.85, final: 0.85 } as const;

const clampStage = (n: number) => Math.max(1, Math.min(MAX_STAGE, Math.floor(n) || 1));

export const isBossStage = (n: number) => n % 10 === 0;
export const waveCount = (n: number) => Math.min(5, 3 + Math.floor((n - 1) / 15));

/** 第 n 关已经会出现的小怪（不含 Boss 和只能被召唤的）。chapter 给了就只要这一章及之前的。 */
export function unlocked(n: number, chapter: 1 | 2 = 2): EnemyId[] {
  return ENEMIES.filter((e) => {
    const d = ENEMY[e];
    return !d.boss && !d.summoned && d.from <= n && d.chapter <= chapter;
  });
}

/** 第 n 关首次出现的新怪。 */
export function freshAt(n: number): EnemyId | undefined {
  return ENEMIES.find((e) => !ENEMY[e].boss && !ENEMY[e].summoned && ENEMY[e].from === n);
}

/** 一关的主题：从已解锁的敌人里挑 2–3 种，权重随机；第二章至少带一种第二章的怪。 */
function pickTheme(n: number, rng: Rng) {
  const pool = unlocked(n);
  const want = Math.min(pool.length, n < 6 ? 2 : 3);
  const chosen: EnemyId[] = [];
  const left = [...pool];
  // 新解锁的敌人在解锁那一关必出，让玩家认识它
  const fresh = freshAt(n);
  if (fresh) {
    chosen.push(fresh);
    left.splice(left.indexOf(fresh), 1);
  }
  while (chosen.length < want && left.length) chosen.push(left.splice(rng.int(left.length), 1)[0]!);
  if (chapterOf(n) === 2 && !chosen.some((e) => ENEMY[e].chapter === 2)) {
    const ch2 = pool.filter((e) => ENEMY[e].chapter === 2);
    chosen[chosen.length - 1] = rng.pick(ch2);
  }
  const weights = chosen.map(() => rng.range(0.6, 1.6));
  return { chosen, weights, fresh };
}

/** 用预算拼一波：一组一组地出（同种敌人排成一串），组与组之间留空隙。 */
function buildWave(
  budget: number,
  chosen: EnemyId[],
  weights: number[],
  rng: Rng,
  boss: { id: BossId; enraged: boolean } | null,
): Wave {
  const spawns: Spawn[] = [];
  let t = 0;
  let left = budget;
  if (boss) {
    spawns.push({ t: 2, type: 'boss' });
    left = budget * ESCORT[BOSSES[boss.id].kind];
    t = 0;
  }
  let guard = 0;
  while (left > 0.25 && guard++ < 40) {
    const type = chosen[rng.weighted(weights)]!;
    const def = ENEMY[type];
    const groupBudget = Math.min(left, budget * rng.range(0.22, 0.45));
    const count = Math.max(1, Math.round(groupBudget / def.cost));
    for (let i = 0; i < count; i++) {
      spawns.push({ t, type });
      t += def.gap * rng.range(0.85, 1.15);
    }
    left -= count * def.cost;
    t += rng.range(0.5, 1.2);
  }
  spawns.sort((a, b) => a.t - b.t);
  return boss
    ? { spawns, boss: true, bossId: boss.id, enraged: boss.enraged }
    : { spawns, boss: false };
}

/** 第 n 关（超出 1–100 的按边界算，老存档的 300 关 = 第 100 关）。 */
export function makeStage(stageNo: number): StageDef {
  const n = clampStage(stageNo);
  const rng = makeRng(mixSeed(n, 7919));
  const { chosen, weights, fresh } = pickTheme(n, rng);
  const boss = bossAt(n);
  const count = waveCount(n);
  const waves: Wave[] = [];
  for (let w = 0; w < count; w++) {
    const budget = BUDGET0 * (1 + WAVE_STEP * w);
    waves.push(buildWave(budget, chosen, weights, rng, w === count - 1 ? boss : null));
  }
  const band = bandOf(n);
  const def: StageDef = {
    n,
    hpUnit: HP0 * tune.hp * BAND_HP[band]! * stageScale(n),
    waves,
    boss: !!boss,
    theme: chosen,
    chapter: chapterOf(n),
    band,
    drops: [...BAND_DROPS[band]!],
    traps: [...BAND_TRAPS[band]!],
    tuneHp: tune.hp,
  };
  if (boss) {
    def.bossId = boss.id;
    def.enraged = boss.enraged;
  }
  if (fresh) def.fresh = fresh;
  return def;
}

/** Boss 的血量（× hpUnit）。 */
export const bossHp = (id: BossId, enraged: boolean) =>
  ENEMY.boss.hp * BOSSES[id].hp * (enraged ? ENRAGE_HP : 1);

/** 无尽模式里每波比上一波硬多少。 */
export const ENDLESS_HP_STEP = 1.1;
/** 通过这一关后开放无尽模式；基准强度也不低于它。 */
export const ENDLESS_FROM = 10;

/** 无尽模式轮换的 Boss：基准关所在章的两个小 Boss，轮完一遍后出狂暴版。 */
export const ENDLESS_BOSSES: Record<1 | 2, readonly BossId[]> = {
  1: ['ret', 'pathar'],
  2: ['kohra', 'garaj'],
};

/**
 * 无尽模式的第 w 波（从 0 数）。强度以玩家已通过的最高关为基准，每波预算和血量都涨，
 * 每 5 波一个 Boss（基准关所在章的小 Boss 轮换），直到守不住为止，比的是撑了多少波。
 * 只出基准关所在章及之前的怪；掉落和陷阱用基准关那一段的（Battle 从 stage 里读）。
 */
export function endlessWave(
  anchor: number,
  w: number,
  seed: number,
): { wave: Wave; hpUnit: number } {
  const rng = makeRng(mixSeed(seed, w + 1));
  const n = clampStage(Math.max(ENDLESS_FROM, anchor));
  const chapter = chapterOf(n);
  const pool = unlocked(Math.min(MAX_STAGE, Math.max(n, 6 + w * 2)), chapter);
  const chosen: EnemyId[] = [];
  const left = [...pool];
  while (chosen.length < Math.min(3, pool.length))
    chosen.push(left.splice(rng.int(left.length), 1)[0]!);
  const weights = chosen.map(() => rng.range(0.6, 1.6));
  const budget = BUDGET0 * (1 + 0.16 * w);
  let boss: { id: BossId; enraged: boolean } | null = null;
  if (w % 5 === 4) {
    const k = Math.floor(w / 5);
    const list = ENDLESS_BOSSES[chapter];
    boss = { id: list[k % list.length]!, enraged: k >= list.length };
  }
  return {
    wave: buildWave(budget, chosen, weights, rng, boss),
    hpUnit: HP0 * BAND_HP[bandOf(n)]! * stageScale(n) * 0.85 * ENDLESS_HP_STEP ** w,
  };
}
