/**
 * 第 1–999 关 + 无尽的参数：只看关卡号（无尽看种子），同一关永远一样。
 *
 * 难度的来源：
 *  - 颜色数（2 → 5）、河（第 4 关起）、季风（第 6 关起）、节庆（第 8 关起）；
 *  - 每户人家每秒带来多少需求（rate0，随天数再涨 rateGrow）、倒计时长短、每天补多少路砖；
 *  - 人家离目的地多远（reach）、树林石头多不多；
 *  - 每 10 关一个小循环：越靠后越紧，第 10 关是“大关”，过了回落；长期也慢慢收紧。
 * 目标：奇数关“撑过 D 天”，偶数关“满足 T 个需求”。
 * 数值用 bot 模拟调过（pnpm --filter @khelo/game-gaon sim），保证不花 Sun 也过得去。
 */
import { Rng, mixSeed } from './rng';

export const MAX_STAGE = 999;
export const ENDLESS_FROM = 10;
/** 一天多少秒。 */
export const DAY_SECS = 40;
/** 调难度用的全局旋钮（sim 的命令行参数会改它）。 */
export const tune = { rate: 1, bricks: 1 };

/** 颜色下标：0 蓝=井 kuan，1 橙=集市 haat，2 红=神庙 mandir，3 绿=田 khet，4 紫=学校 pathshala。 */
export const COLORS = ['kuan', 'haat', 'mandir', 'khet', 'pathshala'] as const;

export type Goal =
  { kind: 'days'; days: number } | { kind: 'serve'; count: number } | { kind: 'endless' };

export interface PlanItem {
  day: number;
  kind: 'house' | 'site';
  color: number;
}

export interface StageParams {
  /** 关卡号；无尽是 0。 */
  n: number;
  /** 地图种子。 */
  seed: number;
  goal: Goal;
  /** 用到的颜色（按出场顺序）。 */
  palette: number[];
  /** 地图最终大小（格）和开局可见大小。 */
  w: number;
  h: number;
  startW: number;
  startH: number;
  /** 第几天地图变大（每次变大一圈）。 */
  expandDays: number[];
  river: boolean;
  /** 河有没有两格宽的河段（桥要跨 2–3 格）。 */
  riverWide: boolean;
  /** 季风：第一次在第几天（0 = 没有）、之后每几天一次。 */
  monsoonFirst: number;
  monsoonEvery: number;
  /** 节庆：第一次在第几天（0 = 没有）、之后每几天一次。 */
  melaFirst: number;
  melaEvery: number;
  startBricks: number;
  dailyBricks: number;
  /** 第 1 天每户人家每秒带来多少需求；之后每天再多 rateGrow 倍。 */
  rate0: number;
  rateGrow: number;
  /** 需求满格后倒计时多少秒。 */
  countdown: number;
  /** 新人家离同色目的地大约最多多少格。 */
  reach: number;
  /** 树林 / 石头池塘 / 山坡各放几片。 */
  trees: number;
  rocks: number;
  hills: number;
  /** 哪天出现哪种人家 / 目的地。 */
  plan: PlanItem[];
  /** 对战用：倒计时走完不算失败，那处的需求清空、扣 RAGE_PENALTY 分，接着玩。 */
  lenient?: boolean;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 0..1：这一关有多紧。前三关是新手关；每 10 关一个循环（第 10 关是峰）；长期慢慢涨。 */
export function tension(n: number) {
  if (n <= 3) return 0;
  const phase = (n - 1) % 10;
  const long = Math.min(1, n / 200);
  const saw = phase === 9 ? 1 : phase / 12;
  return Math.min(1, saw * 0.6 + long * 0.4);
}

/** 开局 9×13，每次变大一圈，最大 15×22。 */
const W_STEPS = [9, 11, 13, 15, 15] as const;
const H_STEPS = [13, 15, 17, 20, 22] as const;
export const MAX_W = 15;
export const MAX_H = 22;
export const MAX_HOUSES = 36;
export const MAX_SITES = 12;

interface PlanCfg {
  palette: number[];
  /** 排到第几天。 */
  planDays: number;
  /** 平均每天来几户。 */
  perDay: number;
  /** 每处目的地最多带几户，超过就再开一处。 */
  ratio: number;
  /** 第 3 种颜色起，每隔几天来一种。 */
  introGap: number;
  /** 开局每种颜色几户。 */
  startHouses: number;
}

function buildPlan(rng: Rng, c: PlanCfg): PlanItem[] {
  const plan: PlanItem[] = [];
  const houses = new Map<number, number>();
  const sites = new Map<number, number>();
  let nHouses = 0;
  let nSites = 0;
  const add = (day: number, kind: 'house' | 'site', color: number) => {
    plan.push({ day, kind, color });
    if (kind === 'house') {
      houses.set(color, (houses.get(color) ?? 0) + 1);
      nHouses++;
    } else {
      sites.set(color, (sites.get(color) ?? 0) + 1);
      nSites++;
    }
  };
  const intro = (day: number, color: number, n: number) => {
    add(day, 'site', color);
    for (let i = 0; i < n; i++) add(day, 'house', color);
  };
  intro(1, c.palette[0]!, c.startHouses);
  intro(1, c.palette[1]!, c.startHouses);
  let acc = 0;
  for (let day = 2; day <= c.planDays; day++) {
    let introduced = false;
    for (let k = 2; k < c.palette.length; k++) {
      if (day === 2 + (k - 2) * c.introGap) {
        intro(day, c.palette[k]!, 1);
        introduced = true;
      }
    }
    acc += introduced ? Math.max(0, c.perDay - 1) : c.perDay;
    while (acc >= 1 && nHouses < MAX_HOUSES) {
      acc -= 1;
      // 给户数最少的颜色
      let best: number[] = [];
      let low = Infinity;
      for (const col of houses.keys()) {
        const per = houses.get(col)! / sites.get(col)!;
        if (per < low - 1e-9) {
          low = per;
          best = [col];
        } else if (Math.abs(per - low) < 1e-9) best.push(col);
      }
      add(day, 'house', rng.pick(best));
    }
    if (nSites < MAX_SITES) {
      for (const col of houses.keys()) {
        if (houses.get(col)! > sites.get(col)! * c.ratio) {
          add(day, 'site', col);
          break;
        }
      }
    }
  }
  return plan;
}

/** 按计划估计：到第 days 天结束，一共会冒出多少个需求。 */
export function expectedDemand(p: Pick<StageParams, 'plan' | 'rate0' | 'rateGrow'>, days: number) {
  let total = 0;
  for (let d = 1; d <= days; d++) {
    const houses = p.plan.filter((it) => it.kind === 'house' && it.day <= d).length;
    total += houses * rateAt(p, d) * DAY_SECS;
  }
  return total;
}

/** 第 day 天每户人家每秒带来多少需求。 */
export function rateAt(p: Pick<StageParams, 'rate0' | 'rateGrow'>, day: number) {
  return p.rate0 * (1 + p.rateGrow * (day - 1));
}

function sizeFor(expands: number) {
  const e = Math.max(0, Math.min(4, expands));
  return { w: W_STEPS[e]!, h: H_STEPS[e]! };
}

export function stageParams(n: number): StageParams {
  n = Math.max(1, Math.min(MAX_STAGE, Math.floor(n)));
  const rng = new Rng(mixSeed(n, 0x6a0));
  const boss = n % 10 === 0;
  const tens = tension(n);
  const depth = Math.min(1, n / 300);

  const days = n <= 2 ? 3 : n <= 5 ? 4 : Math.min(10, 5 + Math.floor(n / 25) + (boss ? 1 : 0));
  const serveGoal = n % 2 === 0;

  const nColors = n <= 4 ? 2 : n < 12 ? 3 : n < 25 ? 4 : boss || rng.next() < 0.7 ? 5 : 4;
  // 紫色（学校）只在 5 色关出现；其余从前 4 种里抽
  const base = rng.shuffle([0, 1, 2, 3]);
  const palette = n <= 3 ? [0, 1] : nColors === 5 ? [...base, 4] : base.slice(0, nColors);

  const river = n >= 4 && (n <= 6 || boss || rng.next() < 0.75);
  const riverWide = river && n >= 20 && rng.next() < 0.4;
  const monsoon = river && n >= 6 && (n === 6 || boss || rng.next() < 0.7);
  const mela = n >= 8 && (n === 8 || boss || rng.next() < 0.6);

  const monsoonFirst = monsoon ? Math.max(2, Math.round(days * 0.5)) : 0;
  let melaFirst = mela ? Math.max(2, days - 1) : 0;
  if (mela && melaFirst === monsoonFirst) melaFirst = Math.min(days, monsoonFirst + 1);
  if (mela && melaFirst === monsoonFirst) melaFirst = monsoonFirst - 1;

  const expands = n === 1 ? 0 : Math.min(4, Math.floor((days - 1) / 2));
  const { w, h } = sizeFor(expands);
  const gap = Math.max(2, Math.floor(days / (expands + 1)));
  const expandDays = Array.from({ length: expands }, (_, i) => 1 + gap * (i + 1));

  const rate0 = lerp(0.07, 0.105, tens) * (n <= 3 ? 0.85 : 1) * tune.rate;
  const rateGrow = lerp(0.03, 0.06, depth);
  const planDays = days + 6;
  const plan = buildPlan(rng, {
    palette,
    planDays,
    perDay: n <= 3 ? 0.75 : lerp(1, 1.5, tens),
    ratio: n < 20 ? 4 : 3 + (rng.next() < 0.5 ? 1 : 0),
    introGap: Math.max(1, Math.floor((days - 2) / Math.max(1, palette.length - 2))),
    startHouses: n <= 1 ? 1 : 2,
  });

  const p: StageParams = {
    n,
    seed: mixSeed(n, 0x9a0),
    goal: { kind: 'days', days },
    palette,
    w,
    h,
    startW: W_STEPS[0],
    startH: H_STEPS[0],
    expandDays,
    river,
    riverWide,
    monsoonFirst,
    monsoonEvery: 6,
    melaFirst,
    melaEvery: 7,
    startBricks: Math.round((n <= 3 ? 30 : lerp(26, 20, tens)) * tune.bricks),
    dailyBricks: Math.round(lerp(12, 8, tens) * tune.bricks),
    rate0,
    rateGrow,
    countdown: Math.round(lerp(25, 18, tens)),
    reach: Math.round(lerp(5, 8, tens)),
    trees: Math.round(lerp(3, 9, depth) + rng.int(3)),
    rocks: 1 + rng.int(2 + Math.round(depth * 3)),
    hills: n < 7 ? 0 : rng.int(4),
    plan,
  };
  if (serveGoal) {
    p.goal = { kind: 'serve', count: Math.max(6, Math.round(expectedDemand(p, days) * 0.8)) };
  }
  return p;
}

/** 无尽：一张图一直撑下去，直到有一处倒计时走完。好友对战也用它（同种子）。 */
export function endlessParams(seed: number): StageParams {
  const rng = new Rng(mixSeed(seed, 0xe9d));
  const palette = [...rng.shuffle([0, 1, 2, 3]), 4];
  const plan = buildPlan(rng, {
    palette,
    planDays: 40,
    perDay: 1.25,
    ratio: 4,
    introGap: 3,
    startHouses: 2,
  });
  return {
    n: 0,
    seed: mixSeed(seed, 0x51e),
    goal: { kind: 'endless' },
    palette,
    w: MAX_W,
    h: MAX_H,
    startW: W_STEPS[0],
    startH: H_STEPS[0],
    expandDays: [3, 5, 7, 9],
    river: true,
    riverWide: rng.next() < 0.3,
    monsoonFirst: 5,
    monsoonEvery: 6,
    melaFirst: 7,
    melaEvery: 7,
    startBricks: Math.round(26 * tune.bricks),
    dailyBricks: Math.round(10 * tune.bricks),
    rate0: 0.08 * tune.rate,
    rateGrow: 0.06,
    countdown: 20,
    reach: 7,
    trees: 8 + rng.int(4),
    rocks: 2 + rng.int(3),
    hills: 2 + rng.int(3),
    plan,
  };
}

/**
 * 好友对战（同种子比 2–3 分钟内满足的需求数）：比无尽热得多——开局人家多、需求涨得快，
 * 路修得好不好直接拉开分数。倒计时走完不结束，只扣分（lenient），两边都能打满时间。
 */
export function raceParams(seed: number): StageParams {
  const base = endlessParams(seed);
  const rng = new Rng(mixSeed(seed, 0x4ace));
  return {
    ...base,
    startBricks: Math.round(46 * tune.bricks),
    dailyBricks: Math.round(14 * tune.bricks),
    rate0: RACE.rate0 * tune.rate,
    rateGrow: RACE.rateGrow,
    countdown: 26,
    reach: 6,
    expandDays: [2, 3, 4, 5],
    monsoonFirst: 0,
    melaFirst: 3,
    lenient: true,
    plan: buildPlan(rng, {
      palette: base.palette,
      planDays: 12,
      perDay: 2.5,
      ratio: 4,
      introGap: 1,
      startHouses: 3,
    }),
  };
}
export const RACE = { rate0: 0.13, rateGrow: 0.2 };

/** 第 attempt 次打第 n 关时，需求抖动 / 奖励卡用哪个种子（地图不变）。 */
export function stageSeed(n: number, attempt: number) {
  return mixSeed(n * 7919 + 17, attempt);
}

/** 星级：没用复活 3 星；用了 1 次 2 星；其他通关 1 星（跳关由外层记 1 星）。 */
export function starsFor(revives: number): 1 | 2 | 3 {
  return revives <= 0 ? 3 : revives === 1 ? 2 : 1;
}
