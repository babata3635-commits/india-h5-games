/**
 * 塔防类游戏共用的纯逻辑（不依赖 Phaser）：可复现随机数、大数显示、
 * 100 关的成长数值（工坊升级的价格/倍率、过关奖励、怪物强度曲线）、Boss 节点和章节。
 *
 * 100 关的结构（用户 12-28 定）：每 10 关一段（band 0–9），每段有自己的新怪、掉落道具、陷阱；
 * 第 10/20/30/40/60/70/80/90 关小 Boss，第 50 关大 Boss，第 100 关最终 Boss；第 51 关起换第二章画风。
 * 老存档里打过 100 关以上的，读档时记成 100（全通关）。
 *
 * 数值设计的核心：玩家的长期成长只来自“工坊升级”，每升一级该单位的威力 ×UP_MULT，
 * 升级价格 ×UP_COST。第 n 关的首通奖励刚好约等于“平均升到 n/UNITS 级时升一级的价格”，
 * 所以正常玩下来每关大约能升一次级；怪物强度按同一条指数曲线走，再乘一个锯齿形的难度系数
 * （每 10 关一个 Boss，Boss 关后回落一点）。这样 1–999 关的局内体验是自相似的：
 * 数字越来越大，但只要把奖励花在升级上就一直打得过，卡关时重玩旧关也能攒金币。
 */

/** mulberry32：同一个种子永远得到同一串数。 */
export function makeRng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n: number) => Math.floor(next() * n),
    range: (lo: number, hi: number) => lo + next() * (hi - lo),
    pick: <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)]!,
    /** 按权重抽一个下标。 */
    weighted: (weights: readonly number[]) => {
      let total = 0;
      for (const w of weights) total += w;
      let r = next() * total;
      for (let i = 0; i < weights.length; i++) {
        r -= weights[i]!;
        if (r < 0) return i;
      }
      return weights.length - 1;
    },
  };
}
export type Rng = ReturnType<typeof makeRng>;

/** 把两个整数混成一个种子（关卡号 + 第几次尝试）。 */
export function mixSeed(a: number, b: number) {
  let h = (a * 0x9e3779b1) ^ (b * 0x85ebca6b) ^ 0x1b873593;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * 道具包：捡到的道具可以攒着（同种显示数量），点一下用一个，用完这一种进入冷却。
 * 威力越大冷却越长，最长 ITEM_CD_MAX 秒（用户 12-28 定）。时间一律用战斗里的秒数，暂停不走。
 */
export const ITEM_CD_MAX = 20;
export class ItemBag<T extends string> {
  private readonly n = new Map<T, number>();
  private readonly cds = new Map<T, { from: number; until: number }>();
  /** 捡到过的种类，按先后（界面按这个顺序排按钮，用光了也留着位置）。 */
  readonly seen: T[] = [];

  count(type: T) {
    return this.n.get(type) ?? 0;
  }
  add(type: T) {
    if (!this.seen.includes(type)) this.seen.push(type);
    const c = this.count(type) + 1;
    this.n.set(type, c);
    return c;
  }
  /** 还要冷却几秒（0 = 可以用）。 */
  left(type: T, time: number) {
    return Math.max(0, (this.cds.get(type)?.until ?? 0) - time);
  }
  /** 冷却剩下的比例 1 → 0（给按钮画遮罩）。 */
  share(type: T, time: number) {
    const c = this.cds.get(type);
    return c && c.until > time ? (c.until - time) / (c.until - c.from) : 0;
  }
  /** 用掉一个并开始冷却。没有或还在冷却返回 false。 */
  spend(type: T, time: number, cd: number) {
    if (!this.count(type) || this.left(type, time) > 0) return false;
    this.n.set(type, this.count(type) - 1);
    this.cds.set(type, { from: time, until: time + Math.min(ITEM_CD_MAX, cd) });
    return true;
  }
}

const SUFFIX = ['', 'K', 'M', 'B', 'T', 'aa', 'ab', 'ac', 'ad', 'ae', 'af', 'ag', 'ah'];

/** 1234 → 1,234；12345 → 12.3K；1.2e9 → 1.20B …… 后面用 aa、ab 接着排。 */
export function fmtBig(v: number): string {
  if (!Number.isFinite(v)) return '∞';
  const n = Math.max(0, v);
  if (n < 10000) return Math.round(n).toLocaleString('en-US');
  const tier = Math.min(SUFFIX.length - 1, Math.floor(Math.log10(n) / 3));
  const scaled = n / 10 ** (tier * 3);
  const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  return scaled.toFixed(digits) + SUFFIX[tier];
}

export const MAX_STAGE = 100;
/** 第二章（换画风、换一批怪）从这一关开始。 */
export const CH2_FROM = 51;
export const chapterOf = (n: number): 1 | 2 => (n >= CH2_FROM ? 2 : 1);
/** 第几段（每 10 关一段，0–9）。 */
export const bandOf = (n: number) => Math.max(0, Math.min(9, Math.floor((n - 1) / 10)));
export type BossKind = 'mini' | 'big' | 'final';
/** 这一关的 Boss 类型；不是 Boss 关返回 null。 */
export function bossKind(n: number): BossKind | null {
  if (n === MAX_STAGE) return 'final';
  if (n === 50) return 'big';
  return n % 10 === 0 ? 'mini' : null;
}

/**
 * 打怪掉道具：基础概率 rate，连续没掉时每只 +15%（保底感），掉了清零。
 * 逻辑层用自己的 rng 调 roll，所以同一个种子结果一样。
 */
export class DropMeter {
  private miss = 0;
  constructor(private readonly rate: number) {}
  roll(r: number, weight = 1) {
    const p = this.rate * weight * (1 + this.miss * 0.15);
    if (r < p) {
      this.miss = 0;
      return true;
    }
    this.miss++;
    return false;
  }
}
/** 每款游戏的单位种类数（两款塔防都是 6 种）。 */
export const UNITS = 6;
/** 工坊每升一级，该单位威力的倍率。 */
export const UP_MULT = 1.1;
/** 工坊每升一级，下一级价格的倍率。 */
export const UP_COST = 1.15;
export const UP_BASE = 40;
/** 工坊等级上限（999 关时代定的，老存档可能已经很高，不降）。 */
export const UP_MAX = 220;

/** 工坊等级 u 的威力倍率。 */
export const upMult = (u: number) => UP_MULT ** u;
/** 从 u 级升到 u+1 级的价格（金币）。 */
export const upCost = (u: number) => Math.round(UP_BASE * UP_COST ** u);

/** 第 n 关首通奖励的金币。重玩已通过的关给 REPLAY_SHARE，失败按进度给 FAIL_SHARE。 */
export const stageGold = (n: number) => Math.round(UP_BASE * 1.25 * UP_COST ** ((n - 1) / UNITS));
export const REPLAY_SHARE = 0.3;
export const FAIL_SHARE = 0.15;

/**
 * 按正常节奏玩到第 n 关时，玩家单位威力的大致倍率（“标准威力”）。
 * 每关约升 1 次级，平摊到 UNITS 种单位上。
 */
export const parPower = (n: number) => UP_MULT ** ((n - 1) / UNITS);

/**
 * 第 n 关的难度系数（相对标准威力）。10 关一个小周期：周期内逐关变难，Boss 关最高，
 * 过了 Boss 回落；另外整体随关卡缓慢上升，到第 100 关比开头高约四成，逼着后期把合成和站位玩好。
 */
export function stageTension(n: number) {
  const inCycle = ((n - 1) % 10) / 9; // 0..1
  const long = 1 + 0.4 * Math.min(1, (n - 1) / (MAX_STAGE - 1));
  // 前 30 关是新手期：从 0.42 慢慢涨到 1，不去工坊升级、还在熟悉合成的玩家也能过
  const intro = n < 30 ? 0.42 + 0.58 * ((n - 1) / 29) ** 1.4 : 1;
  return (0.86 + 0.2 * inCycle) * long * intro;
}

/** 第 n 关怪物血量/攻击的总倍率。 */
export const stageScale = (n: number) => parPower(n) * stageTension(n);

/** 过关星数：按剩余生命。 */
export function starsFor(heartsLeft: number, heartsMax: number) {
  if (heartsLeft >= heartsMax) return 3;
  return heartsLeft >= Math.ceil(heartsMax / 2) ? 2 : 1;
}

/** 工坊存档：每种单位的等级 + 金币 + 关卡进度。 */
export interface TdSave {
  gold: number;
  levels: number[];
  /** 已通过的最高关。 */
  cleared: number;
  /** 每关最好星数，下标 = 关卡号 - 1。 */
  stars: number[];
  /** 无尽模式最好成绩（波数）。 */
  bestWave: number;
}

export const newSave = (): TdSave => ({
  gold: 0,
  levels: new Array(UNITS).fill(0),
  cleared: 0,
  stars: [],
  bestWave: 0,
});

/** 买一次升级，成功返回 true。 */
export function buyUpgrade(save: TdSave, unit: number) {
  const u = save.levels[unit] ?? 0;
  const cost = upCost(u);
  if (u >= UP_MAX || save.gold < cost) return false;
  save.gold -= cost;
  save.levels[unit] = u + 1;
  return true;
}

/** 结算一局：返回这次拿到的金币，并更新存档。 */
export function settleStage(
  save: TdSave,
  stage: number,
  won: boolean,
  stars: number,
  progress: number,
) {
  const first = stage > save.cleared;
  let gold: number;
  if (won) {
    gold = Math.round(stageGold(stage) * (first ? 1 : REPLAY_SHARE));
    save.cleared = Math.max(save.cleared, stage);
    save.stars[stage - 1] = Math.max(save.stars[stage - 1] ?? 0, stars);
  } else {
    gold = Math.round(stageGold(stage) * FAIL_SHARE * Math.max(0, Math.min(1, progress)));
  }
  save.gold += gold;
  return gold;
}
