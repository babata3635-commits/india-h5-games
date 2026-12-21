/**
 * 第 1–999 关的生成：只看关卡号，同一关永远一样。
 *
 * 成长：敌人血量 / 啃墙伤害跟着“标准玩家的工坊倍率”（karkhana.ts 的 parLoadout）指数涨，
 * 再乘一个难度系数 tension：前 60 关是新手坡（不升级工坊也能打过前 20 关），之后每 10 关一个循环
 * （第 5 关小 Boss、第 10 关大 Boss 是峰，过了回落），长期慢慢变紧。
 * 结构：第 1 关 3 波约 60 秒，逐步到 8 波约 3 分钟；一波里从模板池按种子抽几拍，
 * 新敌人按 INTRO 的关卡依次登场，登场那关一定出现。每关的经验系数 xpK 让全清刚好升 levels 级（4–8）。
 * 系数用 bot 模拟调过（pnpm --filter @khelo/game-bhoot sim）。
 */
import { makeRng, mixSeed, type Rng } from '../../../_kit/src/td';
import { parLoadout } from './karkhana';
import {
  BOSS_ORDER,
  KINDS,
  MINI,
  W,
  xpTotal,
  type BossDef,
  type EndlessGen,
  type Formation,
  type GroupDef,
  type MobKind,
  type StageDef,
  type WaveDef,
} from './world';

export const MAX_STAGE = 999;
export const ENDLESS_FROM = 10;
export const MINI_BOSS_EVERY = 5;
export const BOSS_EVERY = 10;
/** 调数值用的全局倍数（sim 的命令行参数会改它）。 */
export const tune = { hp: 1, atk: 1 };
/** 敌人血量、啃墙伤害的总系数（bot 调出来的）。 */
const HP_K = 0.92;
const ATK_K = 1;

/**
 * 服务端分数上限建议：finalScore ≤ base + perSec × 对局秒数（战役和无尽通用）。
 * 分数只来自击杀（每种鬼固定分）、Boss（800 / 2000）、打掉泡泡（2）和过关奖励（≤ 600），
 * 都不跟数值倍率走。bot 实测战役约 20–25 分/秒（最高 38），无尽约 12–21 分/秒。
 */
export const SCORE_CAP = { perSec: 60, base: 3200 } as const;
export const scoreCap = (secs: number) => SCORE_CAP.base + SCORE_CAP.perSec * Math.max(0, secs);

/** 每种敌人第几关登场。 */
export const INTRO: Record<MobKind, number> = {
  chhota: 1,
  chotli: 2,
  matka: 4,
  ullu: 6,
  lamboo: 8,
  gubbara: 11,
  thooki: 14,
  lalten: 17,
  jhaadu: 21,
};

/** 一关几波：1–3 关 3 波，之后每 5 关多一波，到 8 波封顶。 */
export const waveCount = (n: number) => Math.min(8, 3 + Math.floor((n + 1) / 5));
/** 一波多少秒：17 → 21.5。 */
export const waveDur = (n: number) => 17 + Math.min(4.5, n * 0.15);
/** 这一关全清能升几级：4 → 8。 */
export const levelsAt = (n: number) => Math.min(8, 4 + Math.floor(n / 5));

/** 最后一波的血量是第一波的几倍：升的级越多，后面的波越厚。 */
export const depthAt = (n: number) => 1 + 0.2 * levelsAt(n);

/** 难度系数：新手坡 × 每 10 关的锯齿 × 长期缓慢上升。 */
export function tension(n: number) {
  const phase = (n - 1) % 10;
  const saw = phase === 9 ? 1.1 : phase === 4 ? 1.0 : 0.82 + phase * 0.03;
  const long = 1 + 0.08 * Math.min(1, n / 200);
  const intro = n < 60 ? 0.5 + 0.5 * ((n - 1) / 59) ** 1.5 : 1;
  return saw * long * intro;
}
/** 这一关的 Boss：第 5、15、25… 关小 Boss，第 10、20… 关大 Boss，5 个原型轮着来。 */
export function bossAt(n: number): BossDef | null {
  if (n % MINI_BOSS_EVERY !== 0) return null;
  const j = n / MINI_BOSS_EVERY - 1;
  const mini = n % BOSS_EVERY !== 0;
  return { arche: BOSS_ORDER[j % BOSS_ORDER.length]!, mini, hpSec: bossHpSec(n, mini) };
}
const bossHpSec = (n: number, mini: boolean) =>
  (mini ? 55 : 100) * (0.6 + 0.08 * levelsAt(n)) * (0.85 + Math.min(0.35, n / 300));

// ———————————————————— 波次模板 ————————————————————

interface Opt {
  x?: number;
  gap?: number;
  spread?: number;
}
interface Ctx {
  rng: Rng;
  /** 按强度缩放数量。 */
  cnt: (base: number) => number;
  /** 随机的队形中心。 */
  rx: (lo?: number, hi?: number) => number;
  add: (dt: number, kind: MobKind, form: Formation, count: number, o?: Opt) => void;
}
interface Tpl {
  id: string;
  need: MobKind[];
  from?: number;
  /** 厚重的一拍：第一波不出，也不连着出两拍。 */
  heavy?: boolean;
  /** 返回这一拍占多少秒。 */
  run: (c: Ctx) => number;
}

const TPLS: Tpl[] = [
  {
    id: 'chhotaLine',
    need: ['chhota'],
    run: (c) => {
      c.add(0, 'chhota', 'line', c.cnt(3), { x: c.rx(), spread: 120 });
      return 3.4;
    },
  },
  {
    id: 'chhotaVee',
    need: ['chhota'],
    run: (c) => {
      c.add(0, 'chhota', 'vee', c.cnt(4), { x: c.rx(240, 480), spread: 100, gap: 0.5 });
      return 4.4;
    },
  },
  {
    id: 'chhotaCols',
    need: ['chhota'],
    run: (c) => {
      c.add(0, 'chhota', 'column', c.cnt(2), { x: c.rx(120, 300), gap: 1.2 });
      c.add(0.6, 'chhota', 'column', c.cnt(2), { x: c.rx(420, 600), gap: 1.2 });
      return 4.4;
    },
  },
  {
    id: 'chhotaScatter',
    need: ['chhota'],
    run: (c) => {
      c.add(0, 'chhota', 'scatter', c.cnt(5), { gap: 0.75 });
      return 4.8;
    },
  },
  {
    id: 'rush',
    need: ['chhota'],
    from: 6,
    run: (c) => {
      c.add(0, 'chhota', 'line', c.cnt(4), { x: c.rx(280, 440), spread: 130 });
      c.add(1.5, 'chhota', 'line', c.cnt(3), { x: c.rx(280, 440), spread: 130 });
      return 4.6;
    },
  },
  {
    id: 'chotliPair',
    need: ['chotli', 'chhota'],
    run: (c) => {
      c.add(0, 'chotli', 'line', 2, { x: W / 2, spread: c.rng.range(240, 360) });
      c.add(1.2, 'chhota', 'line', c.cnt(3), { x: c.rx(), spread: 110 });
      return 4.2;
    },
  },
  {
    id: 'chotliStream',
    need: ['chotli'],
    run: (c) => {
      c.add(0, 'chotli', 'column', c.cnt(4), { x: c.rx(200, 520), gap: 0.7 });
      return 3.8;
    },
  },
  {
    id: 'matkaPair',
    need: ['matka', 'chhota'],
    run: (c) => {
      c.add(0, 'matka', 'line', 2, { x: W / 2, spread: c.rng.range(200, 320) });
      c.add(1.5, 'chhota', 'scatter', c.cnt(3), { gap: 0.7 });
      return 5.6;
    },
  },
  {
    id: 'matkaWall',
    heavy: true,
    need: ['matka', 'chotli'],
    from: 9,
    run: (c) => {
      c.add(0, 'matka', 'line', c.cnt(3), { x: W / 2, spread: 170 });
      c.add(2.5, 'chotli', 'column', c.cnt(3), { x: c.rx(200, 520), gap: 0.7 });
      return 6.6;
    },
  },
  {
    id: 'ulluFlock',
    need: ['ullu'],
    run: (c) => {
      c.add(0, 'ullu', 'scatter', c.cnt(7), { gap: 0.24 });
      return 3.8;
    },
  },
  {
    id: 'ulluTwin',
    need: ['ullu', 'chhota'],
    run: (c) => {
      c.add(0, 'ullu', 'column', c.cnt(4), { x: c.rx(110, 280), gap: 0.22 });
      c.add(0.5, 'ullu', 'column', c.cnt(4), { x: c.rx(440, 610), gap: 0.22 });
      c.add(1.6, 'chhota', 'line', c.cnt(2), { x: W / 2, spread: 160 });
      return 4.4;
    },
  },
  {
    id: 'lambooSolo',
    heavy: true,
    need: ['lamboo', 'chhota'],
    run: (c) => {
      c.add(0, 'lamboo', 'line', 1, { x: c.rx(200, 520) });
      c.add(1.5, 'chhota', 'vee', c.cnt(4), { x: c.rx(240, 480), spread: 100, gap: 0.5 });
      return 6.6;
    },
  },
  {
    id: 'lambooPair',
    heavy: true,
    need: ['lamboo', 'ullu'],
    from: 16,
    run: (c) => {
      c.add(0, 'lamboo', 'line', 2, { x: W / 2, spread: c.rng.range(260, 380) });
      c.add(2.5, 'ullu', 'scatter', c.cnt(6), { gap: 0.24 });
      return 7.6;
    },
  },
  {
    id: 'gubbaraDrift',
    need: ['gubbara', 'chotli'],
    run: (c) => {
      c.add(0, 'gubbara', 'line', 2, { x: W / 2, spread: c.rng.range(220, 340) });
      c.add(2, 'chotli', 'column', c.cnt(3), { x: c.rx(200, 520), gap: 0.7 });
      return 6;
    },
  },
  {
    id: 'gubbaraTrio',
    heavy: true,
    need: ['gubbara', 'chhota'],
    from: 20,
    run: (c) => {
      c.add(0, 'gubbara', 'line', 3, { x: W / 2, spread: 200 });
      c.add(2.5, 'chhota', 'scatter', c.cnt(4), { gap: 0.7 });
      return 7.2;
    },
  },
  {
    id: 'thookiBack',
    need: ['thooki', 'chhota'],
    run: (c) => {
      c.add(0, 'thooki', 'line', 1, { x: c.rx(150, 570) });
      c.add(0.8, 'chhota', 'line', c.cnt(4), { x: c.rx(240, 480), spread: 110 });
      return 6.2;
    },
  },
  {
    id: 'thookiPair',
    heavy: true,
    need: ['thooki', 'ullu'],
    from: 22,
    run: (c) => {
      c.add(0, 'thooki', 'line', 2, { x: W / 2, spread: c.rng.range(300, 420) });
      c.add(1.5, 'ullu', 'scatter', c.cnt(7), { gap: 0.24 });
      return 7;
    },
  },
  {
    id: 'laltenEscort',
    need: ['lalten', 'chhota'],
    run: (c) => {
      const x = c.rx(220, 500);
      c.add(0, 'chhota', 'line', c.cnt(4), { x, spread: 85 });
      c.add(0.7, 'lalten', 'line', 1, { x });
      return 6;
    },
  },
  {
    id: 'laltenMatka',
    heavy: true,
    need: ['lalten', 'matka'],
    from: 24,
    run: (c) => {
      const x = c.rx(240, 480);
      c.add(0, 'matka', 'line', 3, { x, spread: 110 });
      c.add(0.9, 'lalten', 'line', 1, { x });
      c.add(3, 'chotli', 'column', c.cnt(3), { x: c.rx(200, 520), gap: 0.7 });
      return 7.4;
    },
  },
  {
    id: 'jhaaduSweep',
    need: ['jhaadu', 'chhota'],
    run: (c) => {
      c.add(0, 'jhaadu', 'line', 1, { x: c.rng.next() < 0.5 ? 100 : W - 100 });
      c.add(1, 'chhota', 'scatter', c.cnt(4), { gap: 0.7 });
      return 6;
    },
  },
  {
    id: 'jhaaduTwin',
    heavy: true,
    need: ['jhaadu', 'chotli'],
    from: 28,
    run: (c) => {
      c.add(0, 'jhaadu', 'line', 1, { x: 100 });
      c.add(1.4, 'jhaadu', 'line', 1, { x: W - 100 });
      c.add(2.2, 'chotli', 'column', c.cnt(4), { x: c.rx(200, 520), gap: 0.7 });
      return 7;
    },
  },
  {
    id: 'swarm',
    need: ['ullu', 'chotli'],
    from: 12,
    run: (c) => {
      c.add(0, 'ullu', 'scatter', c.cnt(6), { gap: 0.24 });
      c.add(1.2, 'chotli', 'line', 3, { x: W / 2, spread: 210 });
      return 4.6;
    },
  },
];
export const TEMPLATE_COUNT = TPLS.length;

/** 一关里波次刷出来的鬼全打掉能拿多少击杀分（不含 Boss、Boss 的小弟、泡泡、过关奖励）。 */
export function waveScore(def: StageDef) {
  let s = 0;
  for (const w of def.waves)
    for (const g of w.groups)
      s += g.count * (KINDS[g.kind].score + (g.kind === 'gubbara' ? 3 * MINI.score : 0));
  return s;
}

interface Build {
  /** 决定解锁哪些敌人、节奏、数量。 */
  n: number;
  seed: number;
  boss: BossDef | null;
  waves: number;
  dur: number;
  hpScale: number;
  atkScale: number;
  /** 数量系数的额外倍率。 */
  dens: number;
  /** 最后一波的血量是第一波的几倍（玩家在局内也在变强）。 */
  depth: number;
  /** 全清能升几级；xpBudget 传了就用它（无尽模式）。 */
  levels: number;
  xpBudget?: number;
}

function build(b: Build): StageDef {
  const { n } = b;
  const rng = makeRng(b.seed);
  const long = Math.min(1, n / 150);
  // 数量：前三关很稀，之后 1.0 → 1.4
  const k = (n <= 3 ? 0.66 + n * 0.1 : 1 + long * 0.4) * b.dens;
  // 节奏：越往后一波里排得越紧
  const pace = n <= 3 ? 1.3 - n * 0.06 : 1.08 - Math.min(0.26, n / 120);
  const usable = TPLS.filter((t) => n >= (t.from ?? 1) && t.need.every((m) => n >= INTRO[m]));
  // 新登场的敌人：登场那关必出，之后几关多出
  const kinds = Object.keys(INTRO) as MobKind[];
  const fresh = kinds.filter((m) => n >= INTRO[m] && n - INTRO[m] <= 3 && INTRO[m] > 1);
  const intro = kinds.filter((m) => INTRO[m] === n && n > 1);
  const weightOf = (t: Tpl) => {
    let w = 1;
    for (const m of t.need) {
      if (fresh.includes(m)) w *= 2.5;
      if (m === 'chhota') w *= 1 - long * 0.3;
    }
    if (t.heavy) w *= 0.5 + long * 0.6;
    return w;
  };

  const waves: WaveDef[] = [];
  let last = '';
  let rawXp = 0;
  for (let wi = 0; wi < b.waves; wi++) {
    const groups: GroupDef[] = [];
    const depth = 1 + (b.depth - 1) * (b.waves > 1 ? wi / (b.waves - 1) : 0);
    let t = 0.4;
    let beat = 0;
    let lastHeavy = false;
    const fill = b.dur * 0.72;
    while (t < fill) {
      let tpl: Tpl;
      // 新敌人：第 1 波的第 2 拍、最后一波的第 1 拍一定是它
      const forced =
        intro.length && ((wi === 0 && beat === 1) || (wi === b.waves - 1 && beat === 0))
          ? usable.filter((u) => u.need.includes(intro[0]!))
          : [];
      if (forced.length) tpl = rng.pick(forced);
      else {
        const pool = usable.filter((u) => u.id !== last && !(u.heavy && (wi === 0 || lastHeavy)));
        tpl = pool.length ? pool[rng.weighted(pool.map(weightOf))]! : usable[0]!;
      }
      last = tpl.id;
      lastHeavy = !!tpl.heavy;
      const ctx: Ctx = {
        rng,
        cnt: (base) => Math.max(1, Math.round(base * k)),
        rx: (lo = 150, hi = W - 150) => Math.round(rng.range(lo, hi)),
        add: (dt, kind, form, count, o = {}) => {
          groups.push({
            t: Math.round((t + dt * pace) * 100) / 100,
            kind,
            form,
            count,
            x: o.x ?? W / 2,
            gap: o.gap ?? 0.5,
            spread: o.spread ?? 100,
          });
          rawXp += count * (KINDS[kind].xp + (kind === 'gubbara' ? 3 * MINI.xp : 0));
        },
      };
      t += tpl.run(ctx) * pace;
      beat++;
    }
    groups.sort((a, c) => a.t - c.t);
    waves.push({ dur: b.dur, hpMul: Math.round(depth * 100) / 100, groups });
  }
  const budget = b.xpBudget ?? xpTotal(b.levels) * 1.04;
  return {
    n,
    seed: b.seed,
    hpScale: b.hpScale,
    atkScale: b.atkScale,
    speed: Math.round((1 + Math.min(0.2, n / 600)) * 1000) / 1000,
    xpK: rawXp > 0 ? budget / rawXp : 1,
    levels: b.levels,
    waves,
    boss: b.boss,
  };
}

/** 第 n 关敌人血量的绝对倍率。 */
export function hpScaleAt(n: number) {
  const par = parLoadout(n);
  return par.dmg * par.rate * tension(n) * HP_K * tune.hp;
}
/** 第 n 关啃墙伤害的绝对倍率。 */
export function atkScaleAt(n: number) {
  return parLoadout(n).wall * tension(n) * ATK_K * tune.atk;
}

export function makeStage(n: number): StageDef {
  const boss = bossAt(n);
  // 有 Boss 的关少一两波，整关时长差不多
  const waves = Math.max(3, waveCount(n) - (boss ? (boss.mini ? 1 : 2) : 0));
  return build({
    n,
    seed: mixSeed(n, 0xb407),
    boss,
    waves,
    dur: waveDur(n),
    hpScale: hpScaleAt(n),
    atkScale: atkScaleAt(n),
    dens: 1,
    depth: depthAt(n),
    levels: levelsAt(n),
  });
}

/** 无尽模式每段的波数、时长。 */
export const ENDLESS_WAVES = 5;
export const ENDLESS_DUR = 19;
/** 无尽模式第 0 段从 E_BASE 涨到 E_BASE × E_DEPTH0（玩家从零开始构筑），之后每段再 ×E_GROW。 */
const E_BASE = 0.8;
const E_DEPTH0 = 2.4;
const E_GROW = 1.8;
/** 无尽模式第 i 段第一波的敌人血量倍率（不吃工坊加成，大家同一起跑线）。 */
export const endlessHp = (i: number) => (i === 0 ? E_BASE : E_BASE * E_DEPTH0 * E_GROW ** (i - 1));
export const endlessAtk = (i: number) => 0.8 * 1.25 ** i;

/**
 * 无尽模式：一段 = 5 波（约 100 秒）+ 一个 Boss（小、大交替）。不带工坊加成（好友对战公平）。
 * 第 i 段的敌人种类相当于战役第 10 + 12i 关；血量每段 ×1.8、啃墙 ×1.25，构筑满了之后迟早守不住。
 * 第 0 段的经验够升 8 级，之后每段的经验预算再多 25%。
 */
export function makeEndless(seed: number): EndlessGen {
  return (i: number) => {
    const n = Math.min(MAX_STAGE, ENDLESS_FROM + i * 12);
    const mini = i % 2 === 0;
    return build({
      n,
      seed: mixSeed(seed, i + 1),
      boss: {
        arche: BOSS_ORDER[i % BOSS_ORDER.length]!,
        mini,
        hpSec: (mini ? 70 : 110) * (i === 0 ? 1 : 0.7),
      },
      waves: ENDLESS_WAVES,
      dur: ENDLESS_DUR,
      hpScale: endlessHp(i) * tune.hp,
      atkScale: endlessAtk(i) * tune.atk,
      dens: Math.min(1.5, 1 + i * 0.06),
      depth: i === 0 ? E_DEPTH0 : E_GROW,
      levels: 8,
      xpBudget: xpTotal(8) * (1 + 0.25 * i),
    });
  };
}
