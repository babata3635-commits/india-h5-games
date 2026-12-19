/**
 * 关卡生成：第 1–999 关都由关卡号算出来（固定种子），不存关卡文件。
 * 每关 3–5 波，每 10 关最后一波带 Boss（大锹甲）；每关有自己的主题和重点进攻的行。
 */
import { makeRng, mixSeed, stageScale, type Rng } from '../../../_kit/src/td';
import { PEST, PESTS, ROWS, type PestId } from './defs';

export interface Spawn {
  t: number;
  type: PestId;
  row: number;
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
}

/** 第 1 关 beetle 的血量。由 tools/sim.ts 调出来的。 */
export const HP0 = 30;
/** 只给 tools/sim.ts 调参用。 */
export const tune = { hp: 1 };
export const BUDGET0 = 6;
export const WAVE_STEP = 0.5;

export const isBossStage = (n: number) => n % 10 === 0;
export const waveCount = (n: number) => Math.min(5, 3 + Math.floor((n - 1) / 15));

const unlocked = (n: number): PestId[] => PESTS.filter((p) => p !== 'stag' && PEST[p].from <= n);

function pickTheme(n: number, rng: Rng) {
  const pool = unlocked(n);
  const want = Math.min(pool.length, n < 8 ? 2 : 3);
  const chosen: PestId[] = [];
  const left = [...pool];
  const fresh = pool.find((p) => PEST[p].from === n);
  if (fresh) {
    chosen.push(fresh);
    left.splice(left.indexOf(fresh), 1);
  }
  while (chosen.length < want && left.length) chosen.push(left.splice(rng.int(left.length), 1)[0]!);
  return { chosen, weights: chosen.map(() => rng.range(0.6, 1.6)) };
}

/** 一组害虫走同一行或相邻两行；rowBias 让某些行更容易被盯上。 */
function buildWave(
  budget: number,
  chosen: PestId[],
  weights: number[],
  rowBias: number[],
  rng: Rng,
  boss: boolean,
): Wave {
  const spawns: Spawn[] = [];
  let t = 0;
  let left = budget;
  if (boss) {
    spawns.push({ t: 2, type: 'stag', row: 1 + rng.int(ROWS - 2) });
    left = budget * 0.5;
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
  return { spawns, boss };
}

export function makeStage(n: number): StageDef {
  const rng = makeRng(mixSeed(n, 104729));
  const { chosen, weights } = pickTheme(n, rng);
  const boss = isBossStage(n);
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
    waves.push(
      buildWave(
        BUDGET0 * intro * (1 + WAVE_STEP * w),
        chosen,
        weights,
        rowBias,
        rng,
        boss && w === count - 1,
      ),
    );
  }
  const scale = stageScale(n);
  return { n, hpUnit: HP0 * tune.hp * scale, biteUnit: scale, waves, boss, theme: chosen };
}

export const ENDLESS_HP_STEP = 1.1;
/** 通过这一关后开放无尽模式；基准强度也不低于它。 */
export const ENDLESS_FROM = 10;

/** 无尽模式的第 w 波（从 0 数）：以玩家最高关为基准，每波更多更硬，每 5 波一个 Boss。 */
export function endlessWave(
  anchor: number,
  w: number,
  seed: number,
): { wave: Wave; hpUnit: number; biteUnit: number } {
  const rng = makeRng(mixSeed(seed, w + 1));
  const n = Math.max(ENDLESS_FROM, anchor);
  const pool = unlocked(Math.max(n, 8 + w * 2));
  const chosen: PestId[] = [];
  const left = [...pool];
  while (chosen.length < Math.min(3, pool.length))
    chosen.push(left.splice(rng.int(left.length), 1)[0]!);
  const weights = chosen.map(() => rng.range(0.6, 1.6));
  const rowBias = new Array<number>(ROWS).fill(1);
  const step = ENDLESS_HP_STEP ** w;
  const scale = stageScale(n) * 0.85 * step;
  return {
    wave: buildWave(BUDGET0 * (1 + 0.18 * w), chosen, weights, rowBias, rng, w % 5 === 4),
    hpUnit: HP0 * scale,
    biteUnit: scale,
  };
}
