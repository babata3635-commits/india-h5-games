/**
 * 板球追分逻辑（纯逻辑，可单测）：投球生成、击球时机判定、得分/出局结果、一局的进度和星级。
 * 判定规则和内容组调参脚本（content/art/pipeline/cricket.py）的模型基本一致，改动见 docs/contracts/economy.md。
 */
export type DeliveryType = 'straight' | 'swing' | 'spin' | 'bouncer' | 'yorker';
export const DELIVERY_TYPES: DeliveryType[] = ['straight', 'swing', 'spin', 'bouncer', 'yorker'];

export interface CricketLevel {
  id: number;
  difficulty?: string;
  venue?: string;
  bowler: { name: string; style: 'pace' | 'spin'; speedKmh: [number, number] };
  balls: number;
  wickets: number;
  target: number;
  deliveries: Partial<Record<DeliveryType, number>>;
  timing: { perfectMs: number; goodMs: number };
  fielders: number;
  stars?: Record<string, { ballsLeft?: number; wicketsLost?: number }>;
  tutorial?: string;
}

export type Rng = () => number;

export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function weighted<T>(entries: Array<[T, number]>, rng: Rng): T {
  const total = entries.reduce((a, [, w]) => a + w, 0);
  let r = rng() * total;
  for (const [v, w] of entries) {
    r -= w;
    if (r <= 0) return v;
  }
  return entries[entries.length - 1]![0];
}

export interface Delivery {
  type: DeliveryType;
  kmh: number;
  /** 出手到最佳击球点的时间（毫秒） */
  flightMs: number;
  /** spin 球落地后是变快(+1)还是变慢(-1)；其他球型为 0 */
  turn: -1 | 0 | 1;
}

/** 球速 → 飞行时间：95 km/h ≈ 1.1 秒，148 km/h ≈ 0.71 秒。 */
export function flightMs(kmh: number) {
  return Math.round(105_000 / kmh);
}

export function pickDelivery(level: CricketLevel, rng: Rng): Delivery {
  const type = weighted(
    DELIVERY_TYPES.map((k) => [k, level.deliveries[k] ?? 0] as [DeliveryType, number]),
    rng,
  );
  const [lo, hi] = level.bowler.speedKmh;
  let kmh = lo + rng() * (hi - lo);
  if (type === 'spin') kmh *= 0.86;
  if (type === 'bouncer' || type === 'yorker') kmh = Math.min(hi * 1.04, kmh * 1.06);
  kmh = Math.round(kmh);
  return {
    type,
    kmh,
    flightMs: flightMs(kmh),
    turn: type === 'spin' ? (rng() < 0.5 ? -1 : 1) : 0,
  };
}

/**
 * 球的飞行轨迹（归一化）：u = 已飞时间比例 0..1（可以略大于 1，表示飞过了击球点）。
 * 返回 p = 水平进度（0 出手点 → 1 击球点）和 h = 离地高度（1 = 出手高度）。
 */
export function ballPath(d: Delivery, u: number): { p: number; h: number } {
  const shape: Record<DeliveryType, { bounce: number; contactH: number }> = {
    straight: { bounce: 0.62, contactH: 0.36 },
    swing: { bounce: 0.66, contactH: 0.42 },
    spin: { bounce: 0.55, contactH: 0.3 },
    bouncer: { bounce: 0.48, contactH: 0.78 },
    yorker: { bounce: 0.96, contactH: 0.08 },
  };
  const { bounce, contactH } = shape[d.type];
  let p = u;
  if (d.type === 'swing') p = u <= 1 ? Math.pow(u, 1.3) : 1 + (u - 1) * 1.3; // 前慢后快
  if (d.type === 'spin' && u <= 1) {
    // 落地后变速：总时间不变，落地点位置前后挪
    const pb = bounce + d.turn * 0.1;
    p = u < bounce ? (u / bounce) * pb : pb + ((u - bounce) / (1 - bounce)) * (1 - pb);
  }
  let h: number;
  if (u < bounce) {
    const s = u / bounce;
    h = 1 - s * s; // 从出手高度落到地面
    if (d.type === 'swing') h += 0.08 * Math.sin(s * Math.PI * 2);
  } else {
    const s = (u - bounce) / (1 - bounce);
    h = contactH * (2 * s - s * s); // 弹起，在击球点到最高
    if (s > 1) h = contactH * Math.max(0.2, 1 - (s - 1) * 0.6);
  }
  return { p, h: Math.max(0, h) };
}

export type Judgement = 'perfect' | 'good' | 'early' | 'late' | 'miss';

/** errMs = 点击时刻 − 最佳时刻（负数 = 点早了）；没点传 null。 */
export function judge(errMs: number | null, timing: CricketLevel['timing']): Judgement {
  if (errMs === null) return 'miss';
  const a = Math.abs(errMs);
  if (a <= timing.perfectMs) return 'perfect';
  if (a <= timing.goodMs) return 'good';
  return errMs < 0 ? 'early' : 'late';
}

export type Dismissal = 'caught' | 'bowled';
export interface BallOutcome {
  judgement: Judgement;
  runs: 0 | 1 | 2 | 4 | 6;
  out: Dismissal | null;
}

/** 没打到球时被击中三柱门的概率 */
export const BOWLED_CHANCE: Record<DeliveryType, number> = {
  straight: 0.12,
  swing: 0.15,
  spin: 0.13,
  bouncer: 0.05,
  yorker: 0.22,
};

/**
 * 击球结果：
 * - perfect：越准越远（6 / 4 / 2），不会出局；
 * - good：点早了球会飞起来，能打出 4，但守场员越多越容易被接杀；点晚了是贴地球，安全但只有 1–2 分；
 * - 没打到：可能被投中三柱门（约克球最危险）。
 */
export function resolveBall(
  errMs: number | null,
  d: Delivery,
  level: Pick<CricketLevel, 'timing' | 'fielders'>,
  rng: Rng,
): BallOutcome {
  const judgement = judge(errMs, level.timing);
  if (judgement === 'perfect') {
    const q = Math.abs(errMs!) / level.timing.perfectMs;
    return { judgement, runs: q <= 0.45 ? 6 : q <= 0.85 ? 4 : 2, out: null };
  }
  if (judgement === 'good') {
    if (errMs! < 0) {
      if (rng() < 0.03 + 0.012 * level.fielders) return { judgement, runs: 0, out: 'caught' };
      return {
        judgement,
        runs: weighted(
          [
            [1, 0.2],
            [2, 0.3],
            [4, 0.5],
          ],
          rng,
        ) as 1 | 2 | 4,
        out: null,
      };
    }
    return {
      judgement,
      runs: weighted(
        [
          [1, 0.5],
          [2, 0.4],
          [4, 0.1],
        ],
        rng,
      ) as 1 | 2 | 4,
      out: null,
    };
  }
  if (rng() < BOWLED_CHANCE[d.type]) return { judgement, runs: 0, out: 'bowled' };
  return { judgement, runs: 0, out: null };
}

export type InningsStatus = 'playing' | 'won' | 'all_out' | 'out_of_balls';

interface Snapshot {
  runs: number;
  ballsLeft: number;
  wicketsLeft: number;
  wicketsLost: number;
}

export class Innings {
  runs = 0;
  ballsLeft: number;
  wicketsLeft: number;
  wicketsLost = 0;
  revived = false;
  /** 最近的球：数字是得分，'W' 是出局 */
  history: Array<number | 'W'> = [];
  private before: Snapshot | null = null;

  constructor(readonly level: CricketLevel) {
    this.ballsLeft = level.balls;
    this.wicketsLeft = level.wickets;
  }

  get need() {
    return Math.max(0, this.level.target - this.runs);
  }

  get status(): InningsStatus {
    if (this.runs >= this.level.target) return 'won';
    if (this.wicketsLeft <= 0) return 'all_out';
    if (this.ballsLeft <= 0) return 'out_of_balls';
    return 'playing';
  }

  apply(o: BallOutcome) {
    this.before = {
      runs: this.runs,
      ballsLeft: this.ballsLeft,
      wicketsLeft: this.wicketsLeft,
      wicketsLost: this.wicketsLost,
    };
    this.ballsLeft -= 1;
    if (o.out) {
      this.wicketsLeft -= 1;
      this.wicketsLost += 1;
      this.history.push('W');
    } else {
      this.runs += o.runs;
      this.history.push(o.runs);
    }
  }

  /** “重打本球”（reroll）：撤销上一球，只能撤销一次。 */
  canReplay() {
    return this.before !== null;
  }
  replayLast() {
    if (!this.before) return false;
    Object.assign(this, this.before);
    this.history.pop();
    this.before = null;
    return true;
  }

  /** 全部出局后复活：拿回 1 个门继续。每局只能一次。 */
  canRevive() {
    return !this.revived && this.status === 'all_out' && this.ballsLeft > 0;
  }
  revive() {
    if (!this.canRevive()) return false;
    this.revived = true;
    this.wicketsLeft = 1;
    this.before = null;
    return true;
  }

  /** 星级：赢 = 1 星；2/3 星看剩余球数和丢门数。没赢返回 0。 */
  stars(): number {
    if (this.status !== 'won') return 0;
    const rule = this.level.stars ?? {};
    const ok = (k: string) => {
      const r = rule[k];
      if (!r) return false;
      return (
        this.ballsLeft >= (r.ballsLeft ?? 0) &&
        (r.wicketsLost === undefined || this.wicketsLost <= r.wicketsLost)
      );
    };
    return ok('3') ? 3 : ok('2') ? 2 : 1;
  }
}
