/**
 * 关卡生成：第 1–999 关都由关卡号算出来（固定种子，所有玩家同一关的敌人一样），不存关卡文件。
 * 每关 3–6 波；每 10 关最后一波是 Boss；每关有自己的“主题”（偏重哪两三种敌人），保证多样性。
 */
import { makeRng, mixSeed, stageScale, type Rng } from '../../../_kit/src/td';
import { ENEMIES, ENEMY, type EnemyId } from './defs';

export interface Spawn {
  /** 距这一波开始的秒数。 */
  t: number;
  type: EnemyId;
}
export interface Wave {
  spawns: Spawn[];
  boss: boolean;
}
export interface StageDef {
  n: number;
  /** 血量单位：grunt 的血量。 */
  hpUnit: number;
  waves: Wave[];
  boss: boolean;
  /** 这一关偏重的敌人（给界面做预告）。 */
  theme: EnemyId[];
}

/** 第 1 关 grunt 的血量。由 tools/sim.ts 调出来的。 */
export const HP0 = 85;
/** 只给 tools/sim.ts 调参用：临时整体放大血量。 */
export const tune = { hp: 1 };
/** 一波敌人的基础预算。 */
export const BUDGET0 = 11;
/** 同一关里每波比上一波多的预算比例。 */
export const WAVE_STEP = 0.45;

export const isBossStage = (n: number) => n % 10 === 0;
export const waveCount = (n: number) => Math.min(5, 3 + Math.floor((n - 1) / 15));

function unlocked(n: number): EnemyId[] {
  return ENEMIES.filter((e) => e !== 'boss' && ENEMY[e].from <= n);
}

/** 一关的主题：从已解锁的敌人里挑 2–3 种，权重随机；grunt 总是可能出现。 */
function pickTheme(n: number, rng: Rng) {
  const pool = unlocked(n);
  const want = Math.min(pool.length, n < 6 ? 2 : 3);
  const chosen: EnemyId[] = [];
  const left = [...pool];
  // 新解锁的敌人在解锁那一关必出，让玩家认识它
  const fresh = pool.find((e) => ENEMY[e].from === n);
  if (fresh) {
    chosen.push(fresh);
    left.splice(left.indexOf(fresh), 1);
  }
  while (chosen.length < want && left.length) chosen.push(left.splice(rng.int(left.length), 1)[0]!);
  const weights = chosen.map(() => rng.range(0.6, 1.6));
  return { chosen, weights };
}

/** 用预算拼一波：一组一组地出（同种敌人排成一串），组与组之间留空隙。 */
function buildWave(
  budget: number,
  chosen: EnemyId[],
  weights: number[],
  rng: Rng,
  boss: boolean,
): Wave {
  const spawns: Spawn[] = [];
  let t = 0;
  let left = budget;
  if (boss) {
    spawns.push({ t: 2, type: 'boss' });
    left = budget * 0.5;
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
  return { spawns, boss };
}

export function makeStage(n: number): StageDef {
  const rng = makeRng(mixSeed(n, 7919));
  const { chosen, weights } = pickTheme(n, rng);
  const boss = isBossStage(n);
  const count = waveCount(n);
  const waves: Wave[] = [];
  for (let w = 0; w < count; w++) {
    const budget = BUDGET0 * (1 + WAVE_STEP * w);
    waves.push(buildWave(budget, chosen, weights, rng, boss && w === count - 1));
  }
  return { n, hpUnit: HP0 * tune.hp * stageScale(n), waves, boss, theme: chosen };
}

/** 无尽模式里每波比上一波硬多少。 */
export const ENDLESS_HP_STEP = 1.1;
/** 通过这一关后开放无尽模式；基准强度也不低于它。 */
export const ENDLESS_FROM = 10;

/**
 * 无尽模式的第 w 波（从 0 数）。强度以玩家已通过的最高关为基准，每波预算和血量都涨，
 * 每 5 波一个 Boss，直到守不住为止，比的是撑了多少波。
 */
export function endlessWave(
  anchor: number,
  w: number,
  seed: number,
): { wave: Wave; hpUnit: number } {
  const rng = makeRng(mixSeed(seed, w + 1));
  const n = Math.max(ENDLESS_FROM, anchor);
  const pool = unlocked(Math.max(n, 6 + w * 2));
  const chosen: EnemyId[] = [];
  const left = [...pool];
  while (chosen.length < Math.min(3, pool.length))
    chosen.push(left.splice(rng.int(left.length), 1)[0]!);
  const weights = chosen.map(() => rng.range(0.6, 1.6));
  const budget = BUDGET0 * (1 + 0.16 * w);
  const boss = w % 5 === 4;
  return {
    wave: buildWave(budget, chosen, weights, rng, boss),
    hpUnit: HP0 * stageScale(n) * 0.85 * ENDLESS_HP_STEP ** w,
  };
}
