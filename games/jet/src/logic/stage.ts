/**
 * 第 1–100 关的生成：只看关卡号，同一关永远一样。
 *
 * 两章：第 1–50 关城市上空（烟花武器），第 51–100 关冲上太空（激光 / 闪电 / 无人机，新敌人）。
 * Boss：第 10、20、30、40、60、70、80、90 关小 Boss，第 50 关大 Boss（Dhuaan Samraat，4 阶段），
 * 第 100 关最终 Boss（Eclipse King，5 阶段）。其余关没有 Boss。
 * 每关中途掉一个大道具（打 Boss 的关在 Boss 进第 2 阶段时也掉），每 10 关升一档，共 10 档。
 *
 * 成长：power（玩家每发伤害的基数）按关卡指数涨，敌人血量同步涨，所以数字越打越大，
 * 手感只由“敌人血量 / 玩家秒伤”决定；这个比值再乘一个每 10 关循环一次的难度系数 tension
 * （第 10n 关 Boss 是峰值，过了回落），长期慢慢变紧。
 * 敌弹的速度、数量、开火频率也跟着关卡慢慢涨，但都有上限（手机上要躲得开）。
 * 花样：每关按种子从二十多种波次模板里抽，新敌人按 INTRO 的关卡依次登场，登场那关一定出现。
 * 系数用 bot 模拟调过（pnpm --filter @khelo/game-jet sim）。
 */
import { makeRng, mixSeed, type Rng } from '../../../_kit/src/td';
import {
  BOSS_ORDER,
  CH1_ONLY,
  CH2_ONLY,
  CH_WEAPONS,
  W,
  type BossDef,
  type EndlessGen,
  type Formation,
  type MobKind,
  type PickupKind,
  type StageDef,
  type TrapDef,
  type WaveDef,
} from './world';

export const MAX_STAGE = 100;
/** 第二章（太空）从这一关开始。 */
export const CH2_FROM = 51;
export const ENDLESS_FROM = 10;
/** 调数值用的全局倍数（sim 的命令行参数会改它）。 */
export const tune = { hp: 1, bullets: 1 };
/** 敌人血量、敌弹数量的总系数（bot 调出来的）。 */
const HP_K = 1.25;
const DENS_K = 1.25;

const ramp = (n: number, from: number, to: number) =>
  Math.max(0, Math.min(1, (n - from) / (to - from)));
const hpRamp = (n: number) => 1 + 0.18 * ramp(n, 15, 100);
const densRamp = (n: number) => 1 + 0.1 * ramp(n, 40, 100);

/** 每种敌人第几关登场。 */
export const INTRO: Record<MobKind, number> = {
  puff: 1,
  zig: 1,
  gunner: 3,
  diver: 6,
  spinner: 8,
  tank: 12,
  mine: 15,
  carrier: 20,
  kite: 18,
  // 第二章才有
  rock: 52,
  shard: Infinity,
  warp: 56,
  zapper: 60,
};
/** 小陷阱第几关登场：第一章高压电线，第二章激光门。 */
export const TRAP_FROM = { wire: 7, gate: 57 } as const;
export const BOSS_EVERY = 10;
/**
 * 前几关只用首包里的图：后面的小 Boss 和第 3 关以后才出的敌机在另一张图集 jet1b 里，进菜单后才在后台下载
 * （src/late.ts）。test/jet.test.ts 守着：这几关不出 Boss，也不出 jet1b 里的敌机。
 */
export const LATE_FREE_STAGES = 2;
/** 第 10/20/30/40 关、第 60/70/80/90 关的小 Boss。 */
const CH1_MINI = ['chimney', 'pankha', 'genset', 'tanker'] as const;
const CH2_MINI = ['satellite', 'comet', 'ufo', 'golem'] as const;

export const chapterOf = (n: number): 0 | 1 => (n >= CH2_FROM ? 1 : 0);
/** 第 n 关的大道具档位：每 10 关一档。 */
export const superTierAt = (n: number) => Math.min(9, Math.floor((Math.max(1, n) - 1) / 10));

/** 玩家每发伤害的基数：第 1 关 10，第 50 关约 520，第 100 关约 8,500。 */
export function powerAt(n: number) {
  return Math.round(10 * Math.pow(1.045, n - 1) * (1 + (n - 1) / 10));
}
/**
 * 0.6–1.3：每 10 关一个循环（第 10n 关 Boss 是峰），长期慢慢变紧。
 * 进第二章的头两关松一点：换了武器和敌人，先让玩家摸一摸。
 */
export function tension(n: number) {
  if (n <= 3) return 0.52 + n * 0.08;
  const phase = (n - 1) % 10;
  const long = Math.min(1, n / 100);
  const saw = phase === 9 ? 1.08 : 0.8 + phase * 0.032;
  const ease = n === CH2_FROM ? 0.86 : n === CH2_FROM + 1 ? 0.93 : 1;
  return saw * (1 + long * 0.18) * ease;
}
/** 这一关的 Boss（没有就是 null）。 */
export function bossAt(n: number): BossDef | null {
  if (n % BOSS_EVERY !== 0) return null;
  const grow = 0.75 + Math.min(0.6, (n * 1.5) / 250);
  if (n === 50) return { arche: 'raavan', mini: false, phases: 4, hpSec: 36 * grow };
  if (n >= MAX_STAGE)
    return { arche: 'grahan', mini: false, final: true, phases: 5, hpSec: 36 * grow };
  const j = (n / BOSS_EVERY - 1) % 5;
  const arche = n < CH2_FROM ? CH1_MINI[j]! : CH2_MINI[(n / BOSS_EVERY - 6) % 4]!;
  return { arche, mini: true, hpSec: 36 * grow };
}

// ———————————————————— 波次模板 ————————————————————

interface Opt {
  x?: number;
  y?: number;
  side?: -1 | 1;
  gap?: number;
  spread?: number;
}
interface Ctx {
  rng: Rng;
  side: -1 | 1;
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
  /** 厚重的一拍：开局热身阶段不出，也不连着出两拍。 */
  heavy?: boolean;
  /** 返回这一拍占多少秒。 */
  run: (c: Ctx) => number;
}

const TPLS: Tpl[] = [
  {
    id: 'puffLine',
    need: ['puff'],
    run: (c) => {
      c.add(0, 'puff', 'line', c.cnt(4), { x: c.rx(), spread: 92 });
      return 3.6;
    },
  },
  {
    id: 'puffVee',
    need: ['puff'],
    run: (c) => {
      c.add(0, 'puff', 'vee', c.cnt(5), { x: c.rx(230, 490), spread: 84 });
      return 4.2;
    },
  },
  {
    id: 'twinColumns',
    need: ['puff'],
    run: (c) => {
      c.add(0, 'puff', 'column', c.cnt(4), { x: 170, gap: 0.38 });
      c.add(0.6, 'puff', 'column', c.cnt(4), { x: 550, gap: 0.38 });
      return 4.6;
    },
  },
  {
    id: 'zigSnake',
    need: ['zig'],
    run: (c) => {
      c.add(0, 'zig', 'snake', c.cnt(6), { x: c.rx(250, 470), gap: 0.34 });
      return 4.8;
    },
  },
  {
    id: 'arcs',
    need: ['puff'],
    from: 2,
    run: (c) => {
      c.add(0, 'puff', 'arc', c.cnt(5), { side: c.side, y: c.rng.range(140, 300), gap: 0.3 });
      c.add(2.4, 'puff', 'arc', c.cnt(5), {
        side: -c.side as -1 | 1,
        y: c.rng.range(140, 300),
        gap: 0.3,
      });
      return 5.6;
    },
  },
  {
    id: 'diagCross',
    need: ['puff'],
    from: 2,
    run: (c) => {
      c.add(0, 'puff', 'diag', c.cnt(4), { side: -1, gap: 0.4 });
      c.add(0.2, 'puff', 'diag', c.cnt(4), { side: 1, gap: 0.4 });
      return 4.6;
    },
  },
  {
    id: 'scatter',
    need: ['puff'],
    run: (c) => {
      c.add(0, 'puff', 'scatter', c.cnt(7), { gap: 0.42 });
      return 5;
    },
  },
  {
    id: 'zigTwin',
    need: ['zig'],
    from: 2,
    run: (c) => {
      c.add(0, 'zig', 'column', c.cnt(4), { x: 200, gap: 0.45 });
      c.add(0.3, 'zig', 'column', c.cnt(4), { x: 520, gap: 0.45 });
      return 5;
    },
  },
  {
    id: 'zigLine',
    need: ['zig', 'puff'],
    run: (c) => {
      c.add(0, 'zig', 'line', c.cnt(4), { x: W / 2, spread: 130 });
      c.add(1.6, 'puff', 'vee', c.cnt(3), { x: c.rx(), spread: 90 });
      return 4.6;
    },
  },
  {
    id: 'rush',
    need: ['puff'],
    from: 4,
    run: (c) => {
      c.add(0, 'puff', 'line', c.cnt(5), { x: c.rx(300, 420), spread: 110 });
      c.add(0.9, 'puff', 'line', c.cnt(4), { x: c.rx(300, 420), spread: 110 });
      c.add(1.8, 'puff', 'line', c.cnt(5), { x: c.rx(300, 420), spread: 110 });
      return 4.8;
    },
  },
  {
    id: 'gunnerPair',
    need: ['gunner', 'puff'],
    run: (c) => {
      c.add(0, 'gunner', 'line', 2, {
        x: W / 2,
        spread: c.rng.range(260, 380),
        y: c.rng.range(200, 300),
      });
      c.add(1.5, 'puff', 'line', c.cnt(3), { x: c.rx(), spread: 92 });
      return 6.5;
    },
  },
  {
    id: 'gunnerSide',
    need: ['gunner', 'puff'],
    run: (c) => {
      c.add(0, 'gunner', 'line', 1, { x: c.side < 0 ? 150 : 570, y: c.rng.range(200, 320) });
      c.add(0.8, 'puff', 'arc', c.cnt(5), { side: -c.side as -1 | 1, y: 220, gap: 0.3 });
      return 6;
    },
  },
  {
    id: 'gunnerTrio',
    need: ['gunner', 'zig'],
    from: 9,
    run: (c) => {
      c.add(0, 'gunner', 'line', 3, { x: W / 2, spread: 200, y: 230 });
      c.add(2.5, 'zig', 'snake', c.cnt(5), { x: c.rx(250, 470), gap: 0.34 });
      return 7.5;
    },
  },
  {
    id: 'diverRain',
    need: ['diver'],
    run: (c) => {
      c.add(0, 'diver', 'scatter', c.cnt(3), { gap: 0.55, y: 190 });
      return 4.8;
    },
  },
  {
    id: 'diverFlank',
    need: ['diver', 'puff'],
    run: (c) => {
      c.add(0, 'diver', 'line', 2, { x: W / 2, spread: 460, y: 170 });
      c.add(0.8, 'puff', 'vee', c.cnt(5), { x: W / 2, spread: 84 });
      return 5.2;
    },
  },
  {
    id: 'zigDivers',
    need: ['diver', 'zig'],
    run: (c) => {
      c.add(0, 'zig', 'snake', c.cnt(5), { x: c.rx(250, 470), gap: 0.34 });
      c.add(1.4, 'diver', 'line', 2, { x: W / 2, spread: 380, y: 200 });
      return 5.2;
    },
  },
  {
    id: 'spinnerSolo',
    need: ['spinner', 'zig'],
    run: (c) => {
      c.add(0, 'spinner', 'line', 1, { x: c.rx(260, 460), y: c.rng.range(230, 330) });
      c.add(1.8, 'zig', 'snake', c.cnt(5), { x: c.rx(250, 470), gap: 0.34 });
      return 8;
    },
  },
  {
    id: 'spinnerGuns',
    heavy: true,
    need: ['spinner', 'gunner'],
    from: 12,
    run: (c) => {
      c.add(0, 'spinner', 'line', 1, { x: W / 2, y: 250 });
      c.add(2, 'gunner', 'line', 2, { x: W / 2, spread: 440, y: 320 });
      return 9;
    },
  },
  {
    id: 'spinnerPair',
    heavy: true,
    need: ['spinner', 'puff'],
    from: 16,
    run: (c) => {
      c.add(0, 'spinner', 'line', 2, { x: W / 2, spread: 340, y: 260 });
      c.add(2.5, 'puff', 'scatter', c.cnt(5), { gap: 0.42 });
      return 9;
    },
  },
  {
    id: 'tankEscort',
    heavy: true,
    need: ['tank', 'puff'],
    run: (c) => {
      c.add(0, 'tank', 'line', 1, { x: c.rx(220, 500) });
      c.add(1.5, 'puff', 'arc', c.cnt(5), { side: c.side, y: 240, gap: 0.3 });
      c.add(4.5, 'puff', 'arc', c.cnt(5), { side: -c.side as -1 | 1, y: 240, gap: 0.3 });
      return 9.5;
    },
  },
  {
    id: 'tankDivers',
    heavy: true,
    need: ['tank', 'diver'],
    from: 14,
    run: (c) => {
      c.add(0, 'tank', 'line', 1, { x: c.rx(220, 500) });
      c.add(2.5, 'diver', 'scatter', c.cnt(3), { gap: 0.55, y: 190 });
      return 9;
    },
  },
  {
    id: 'tankPair',
    heavy: true,
    need: ['tank', 'zig'],
    from: 30,
    run: (c) => {
      c.add(0, 'tank', 'line', 2, { x: W / 2, spread: 340 });
      c.add(3, 'zig', 'snake', c.cnt(6), { x: W / 2, gap: 0.34 });
      return 11;
    },
  },
  {
    id: 'mineField',
    need: ['mine', 'puff'],
    run: (c) => {
      c.add(0, 'mine', 'scatter', c.cnt(5), { gap: 0.5 });
      c.add(1.2, 'puff', 'column', c.cnt(4), { x: c.rx(), gap: 0.38 });
      return 6;
    },
  },
  {
    id: 'mineWall',
    need: ['mine', 'diver'],
    from: 18,
    run: (c) => {
      c.add(0, 'mine', 'line', 4, { x: W / 2, spread: 170 });
      c.add(1.5, 'diver', 'line', 2, { x: W / 2, spread: 420, y: 180 });
      return 6;
    },
  },
  {
    id: 'carrierRun',
    heavy: true,
    need: ['carrier', 'gunner'],
    run: (c) => {
      c.add(0, 'carrier', 'line', 1, { x: W / 2, y: 210 });
      c.add(3, 'gunner', 'line', 2, { x: W / 2, spread: 440, y: 340 });
      return 11;
    },
  },
  {
    id: 'carrierZig',
    heavy: true,
    need: ['carrier', 'zig'],
    from: 24,
    run: (c) => {
      c.add(0, 'carrier', 'line', 1, { x: c.rx(260, 460), y: 210 });
      c.add(2, 'zig', 'snake', c.cnt(5), { x: 200, gap: 0.34 });
      c.add(6, 'zig', 'snake', c.cnt(5), { x: 520, gap: 0.34 });
      return 11;
    },
  },
  {
    id: 'kiteSweep',
    need: ['kite'],
    run: (c) => {
      c.add(0, 'kite', 'column', 2, { side: c.side, y: c.rx(170, 300), gap: 0.9 });
      c.add(2.2, 'kite', 'column', 1, { side: c.side < 0 ? 1 : -1, y: c.rx(240, 360) });
      return 6.5;
    },
  },
  {
    id: 'kitePuffs',
    need: ['kite', 'puff'],
    run: (c) => {
      c.add(0, 'puff', 'line', c.cnt(4), { x: c.rx(), spread: 92 });
      c.add(1.4, 'kite', 'column', 2, { side: c.side, y: 220, gap: 1.1 });
      return 6;
    },
  },
  {
    id: 'kiteGunner',
    heavy: true,
    need: ['kite', 'gunner'],
    from: 26,
    run: (c) => {
      c.add(0, 'gunner', 'line', 1, { x: c.rx(220, 500), y: 250 });
      c.add(1, 'kite', 'column', 2, { side: -1, y: 200, gap: 1.2 });
      c.add(2.6, 'kite', 'column', 2, { side: 1, y: 300, gap: 1.2 });
      return 8.5;
    },
  },
  // —— 第二章 ——
  {
    id: 'zapperPair',
    need: ['zapper'],
    run: (c) => {
      c.add(0, 'zapper', 'line', 2, { x: W / 2, spread: 380, y: 210 });
      return 7.5;
    },
  },
  {
    id: 'zapperRocks',
    heavy: true,
    need: ['zapper', 'rock'],
    from: 64,
    run: (c) => {
      c.add(0, 'zapper', 'line', 1, { x: c.rx(220, 500), y: 200 });
      c.add(1.4, 'rock', 'scatter', c.cnt(3), { gap: 0.8 });
      return 8;
    },
  },
  {
    id: 'zapperWarp',
    heavy: true,
    need: ['zapper', 'warp'],
    from: 72,
    run: (c) => {
      c.add(0, 'zapper', 'line', 2, { x: W / 2, spread: 420, y: 190 });
      c.add(2.2, 'warp', 'scatter', 2, { gap: 1, y: 300 });
      return 9;
    },
  },
  {
    id: 'meteorShower',
    need: ['rock', 'puff'],
    run: (c) => {
      c.add(0, 'rock', 'scatter', c.cnt(3), { gap: 0.7 });
      c.add(1.4, 'puff', 'line', c.cnt(4), { x: c.rx(), spread: 92 });
      return 6;
    },
  },
  {
    id: 'rockPair',
    need: ['rock', 'zig'],
    run: (c) => {
      c.add(0, 'rock', 'line', 2, { x: W / 2, spread: 380 });
      c.add(1.2, 'zig', 'snake', c.cnt(5), { x: W / 2, gap: 0.34 });
      return 6;
    },
  },
  {
    id: 'rockGunners',
    heavy: true,
    need: ['rock', 'gunner'],
    from: 58,
    run: (c) => {
      c.add(0, 'gunner', 'line', 2, { x: W / 2, spread: 400, y: 260 });
      c.add(1.2, 'rock', 'scatter', c.cnt(4), { gap: 0.8 });
      return 8;
    },
  },
  {
    id: 'warpTrio',
    need: ['warp'],
    run: (c) => {
      c.add(0, 'warp', 'scatter', c.cnt(3), { gap: 0.6, y: 260 });
      return 7;
    },
  },
  {
    id: 'warpRocks',
    heavy: true,
    need: ['warp', 'rock'],
    from: 62,
    run: (c) => {
      c.add(0, 'warp', 'scatter', 2, { gap: 0.8, y: 240 });
      c.add(1.5, 'rock', 'scatter', c.cnt(3), { gap: 0.7 });
      return 8;
    },
  },
  {
    id: 'warpTank',
    heavy: true,
    need: ['warp', 'tank'],
    from: 66,
    run: (c) => {
      c.add(0, 'tank', 'line', 1, { x: c.rx(220, 500) });
      c.add(2, 'warp', 'scatter', 2, { gap: 1, y: 300 });
      return 10;
    },
  },
];
export const TEMPLATE_COUNT = TPLS.length;

interface Build {
  /** 决定解锁哪些敌人、难度系数、power。 */
  n: number;
  chapter: 0 | 1;
  /** 大道具档位，-1 = 不出。 */
  superTier: number;
  seed: number;
  boss: BossDef | null;
  /** 波次部分的时长（秒），不含 Boss。 */
  dur: number;
  tens: number;
}

/** 头三关的数量强度和波次间隔（越小越紧）。用 tools/newbie.ts 看冷场比例和新手剩几条命。 */
const EARLY_K = [0.9, 0.92, 0.9];
const EARLY_PACE = [1.06, 1.06, 1.1];

function build(b: Build): StageDef {
  const { n, tens, chapter } = b;
  const rng = makeRng(b.seed);
  const waves: WaveDef[] = [];
  // 100 关走完原来 150 关的难度曲线：弹速 / 弹量 / 节奏都按 d 算
  const d = n * 1.5;
  const long = Math.min(1, d / 150);
  const has = (m: MobKind) =>
    n >= INTRO[m] && (chapter === 1 ? !CH1_ONLY.has(m) : !CH2_ONLY.has(m));
  // 数量强度：前三关略稀（敌人不怎么开火，稀了只会冷场：原来 0.70 / 0.78 / 0.86 时
  // 头两关有四分之一的时间天上是空的），之后 0.9 → 1.25
  const k = n <= 3 ? EARLY_K[n - 1]! : (0.95 + long * 0.2) * (0.85 + tens * 0.15);
  // 节奏：越往后波次排得越紧
  const pace = n <= 3 ? EARLY_PACE[n - 1]! : 1.02 - long * 0.17 - (tens - 0.9) * 0.25;
  const usable = TPLS.filter((t) => n >= (t.from ?? 1) && t.need.every(has));
  // 新登场的敌人：登场那关必出两次，之后几关多出
  const fresh = (Object.keys(INTRO) as MobKind[]).filter(
    (m) => has(m) && n - INTRO[m] <= 3 && INTRO[m] > 1,
  );
  const intro = fresh.filter((m) => INTRO[m] === n);
  const weightOf = (t: Tpl) => {
    let w = 1;
    for (const m of t.need) {
      if (fresh.includes(m)) w *= 2.5;
      // 厚的、会打弹幕的随关卡变多
      if (m === 'tank' || m === 'carrier' || m === 'spinner') w *= 0.6 + long * 0.5;
    }
    return w;
  };

  let t = 1.5;
  let beat = 0;
  let last = '';
  let lastHeavy = false;
  let nextP = n <= 2 ? 6 : 8;
  const tokenAt = [b.dur * 0.3, b.dur * 0.68];
  const ws = CH_WEAPONS[chapter]!.map((x) => `w_${x}` as PickupKind);
  // 每章头三关先把三种武器挨个给玩家试一遍
  const k0 = chapter ? CH2_FROM - 1 : 0;
  const tokens: (PickupKind | null)[] =
    n === k0 + 1
      ? [null, null]
      : n === k0 + 2
        ? [ws[1]!, null]
        : n === k0 + 3
          ? [ws[2]!, null]
          : [rng.pick(ws), rng.pick(ws)];
  // 大道具挂在中段那一拍上（有 Boss 的关 Boss 进第 2 阶段时还会再掉一个）
  let superAt = b.superTier >= 0 ? b.dur * 0.48 : Infinity;
  const bombAt = n >= 6 && rng.next() < 0.15 ? b.dur * 0.5 : Infinity;
  let bombDone = false;
  while (t < b.dur) {
    let tpl: Tpl;
    const forced =
      intro.length && (beat === 2 || beat === 5)
        ? usable.filter((u) => u.need.includes(intro[0]!))
        : [];
    if (forced.length) tpl = rng.pick(forced);
    else {
      const warm = t < b.dur * 0.22;
      const pool = usable.filter((u) => u.id !== last && !(u.heavy && (warm || lastHeavy)));
      tpl = pool[rng.weighted(pool.map(weightOf))]!;
    }
    last = tpl.id;
    lastHeavy = !!tpl.heavy;
    const depth = 1 + 0.6 * (t / b.dur);
    const first = waves.length;
    const ctx: Ctx = {
      rng,
      side: rng.next() < 0.5 ? -1 : 1,
      cnt: (base) => Math.max(1, Math.round(base * k)),
      rx: (lo = 170, hi = W - 170) => Math.round(rng.range(lo, hi)),
      add: (dt, kind, form, count, o = {}) =>
        waves.push({
          t: Math.round((t + dt * pace) * 100) / 100,
          kind,
          form,
          count,
          x: o.x ?? W / 2,
          y: o.y ?? 240,
          side: o.side ?? 1,
          gap: o.gap ?? 0.4,
          spread: o.spread ?? 90,
          hpMul: Math.round(depth * rng.range(0.9, 1.1) * 100) / 100,
          drop: null,
        }),
    };
    const len = tpl.run(ctx);
    // 道具挂在这一拍的第一波上
    const w0 = waves[first]!;
    if (t >= superAt) {
      superAt = Infinity;
      w0.drop = 'super';
    } else if (tokenAt.length && t >= tokenAt[0]!) {
      tokenAt.shift();
      w0.drop = tokens.shift() ?? null;
    }
    if (!w0.drop && !bombDone && t >= bombAt) {
      bombDone = true;
      w0.drop = 'bomb';
    }
    if (!w0.drop && t >= nextP) {
      w0.drop = 'p';
      nextP = t + (n <= 3 ? 9 : 11);
    }
    t += len * pace;
    beat++;
  }
  waves.sort((a, c) => a.t - c.t);

  // 小陷阱：登场那关 1 道，之后每关 1–3 道，摆在波次中段，不和大道具挤在一起
  const traps: TrapDef[] = [];
  const tk = chapter ? 'gate' : 'wire';
  const from = TRAP_FROM[tk];
  if (n >= from) {
    const m = n - from;
    const count = m === 0 ? 1 : 1 + (m >= 12 ? 1 : 0) + (m >= 28 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const at = b.dur * (0.22 + (0.62 * (i + 0.5)) / count) + rng.range(-2, 2);
      // 缺口：开头宽，后面窄一点（第一章 230 → 170）
      const gw = Math.round(230 - 60 * ramp(n, from, 50));
      traps.push({
        t: Math.round(at * 100) / 100,
        kind: tk,
        gx: Math.round(rng.range(140, W - 140)),
        gw,
      });
    }
  }
  return {
    n,
    seed: b.seed,
    chapter,
    superTier: b.superTier,
    power: powerAt(n),
    // 有了大道具玩家火力猛很多：第 15 关起血量再慢慢加，到第 100 关多 18%
    hpK: Math.round(tens * HP_K * hpRamp(n) * tune.hp * 1000) / 1000,
    bulletSpeed: Math.min(1.5, (0.82 + Math.min(0.5, d / 200)) * (0.9 + tens * 0.1)),
    density: Math.max(
      0.6,
      Math.min(
        1.45,
        (0.7 + Math.min(0.42, d / 100)) * (0.4 + tens * 0.68) * DENS_K * densRamp(n) * tune.bullets,
      ),
    ),
    rate: Math.min(1.5, 0.82 + d / 300 + (tens - 0.9) * 0.5),
    pester: n < 8 ? 0 : Math.min(0.35, 0.05 + (d - 8) / 300),
    waves,
    traps,
    goldAt: hasGold(n) ? (n === 1 ? 3 : Math.round(b.dur * 0.3)) : null,
    boss: b.boss,
  };
}

/** 哪些关掉黄金战机试驾道具：第 1 关，然后第 11 关，再往后每 5 关一次（含 Boss 关）。 */
export function hasGold(n: number) {
  return n === 1 || n === 11 || (n > 11 && n % 5 === 0);
}

export function makeStage(n: number): StageDef {
  n = Math.max(1, Math.min(MAX_STAGE, Math.floor(n)));
  const boss = bossAt(n);
  const base = n === 1 ? 44 : n === 2 ? 47 : n === 3 ? 50 : Math.min(82, 50 + n * 0.6);
  // 有 Boss 的关前面的波次短一些，整关时长差不多
  const dur = boss ? base * (boss.mini ? 0.72 : 0.5) : base;
  return build({
    n,
    chapter: chapterOf(n),
    superTier: superTierAt(n),
    seed: mixSeed(n, 0x1e7),
    boss,
    dur,
    tens: tension(n),
  });
}

/**
 * 无尽模式：一段 = 约 70 秒波次 + 一个 Boss（小、大交替），大约每 2 分钟一个 Boss。
 * 第 i 段的敌人种类 / 弹幕相当于战役第 10 + 15i 关，血量和弹量系数每段再涨 6%（封顶 1.8）。
 */
export function makeEndless(seed: number): EndlessGen {
  return (i: number) => {
    // 无尽模式在城市上空打（第一章的敌人和武器），大道具按段数慢慢升档
    const n = Math.min(CH2_FROM - 1, ENDLESS_FROM + i * 10);
    const mini = i % 2 === 0;
    const grow = 0.75 + Math.min(0.6, (n * 1.5) / 250);
    return build({
      n,
      chapter: 0,
      superTier: Math.min(4, Math.floor(i / 2)),
      seed: mixSeed(seed, i + 1),
      boss: { arche: BOSS_ORDER[i % BOSS_ORDER.length]!, mini, hpSec: (mini ? 13 : 20) * grow },
      dur: 70,
      tens: Math.min(1.8, 1 + i * 0.06),
    });
  };
}
