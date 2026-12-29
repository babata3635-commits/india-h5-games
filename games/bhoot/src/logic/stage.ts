/**
 * 战役 30 关（5 章 × 6 关）+ 无尽 / 好友对战的生成：只看关卡号（或种子），同一关永远一样。
 *
 * 结构：一关 = 十几波，波有类型——normal 普通、elite 精英（带 1–2 只必掉宝箱的精英鬼）、horde 鬼潮（一大群小的）、
 * rest 喘息（短、稀），按“普通 普通 普通 鬼潮 喘息”循环，再把几波普通换成精英；每章第 3 关末尾小 Boss、第 6 关大 Boss。
 * 时长：第 1 关约 2.5 分钟，第 2–3 关 3 分钟出头，之后 4 分钟起慢慢到 6 分多钟。全清能升 levelsAt(n) 级（8 → 16），
 * 加上合成卡、礼盒、工坊送的开局卡，一局选卡 15–20 次。
 * 成长：敌人血量 / 啃墙伤害 = “标准玩家的工坊倍率”（karkhana.ts 的 parLoadout）× 难度系数 tension；
 * 一关之内血量从第一波涨到最后一波的 depthAt(n) 倍（玩家在局内靠构筑和合成变强得更快）。
 * 每关有一个自己的特点 trait（影响出什么鬼、几次鬼潮、几只精英、移速），id 给渲染层显示。
 * 系数用 bot 模拟调过（pnpm --filter @khelo/game-bhoot sim）。
 */
import { makeRng, mixSeed, type Rng } from '../../../_kit/src/td';
import { STAGES, parLoadout } from './karkhana';
import {
  BOSS_ORDER,
  ELITE,
  KINDS,
  MINI,
  W,
  xpTotal,
  type BossArche,
  type BossDef,
  type EndlessGen,
  type Formation,
  type GroupDef,
  type MobKind,
  type StageDef,
  type WaveDef,
  type WaveKind,
} from './world';

export const MAX_STAGE = STAGES;
/** 通过第几关后开无尽。 */
export const ENDLESS_FROM = 3;
export const CHAPTER_LEN = 6;
export type ChapterId = 'gali' | 'imli' | 'talab' | 'haveli' | 'mela';
/** 章 id：背景帧 `bg_bhoot_<id>`、前景 `fg_<id>`，文案键 `bhoot.ch.<id>`。 */
export const CHAPTERS: readonly ChapterId[] = ['gali', 'imli', 'talab', 'haveli', 'mela'];
export const CHAPTER_DESC: Record<ChapterId, string> = {
  gali: '小巷黄昏',
  imli: '罗望子林月夜',
  talab: '雾中池塘',
  haveli: '废弃老宅',
  mela: '灯会夜',
};
/** 第 n 关在第几章（0–4）。 */
export const chapterIndex = (n: number) =>
  Math.max(0, Math.min(CHAPTERS.length - 1, Math.floor((n - 1) / CHAPTER_LEN)));
/** 第 n 关的章 id。 */
export const chapterOf = (n: number): ChapterId => CHAPTERS[chapterIndex(n)]!;
/** 第 n 关是这一章的第几关（1–6）。 */
export const chapterPos = (n: number) => ((Math.max(1, n) - 1) % CHAPTER_LEN) + 1;
/** 每章第 3 关小 Boss、第 6 关大 Boss。 */
export const MINI_BOSS_POS = 3;
export const BOSS_POS = 6;

/** 调数值用的全局倍数（sim 的命令行参数会改它）。 */
export const tune = { hp: 1, atk: 1, depthK: 0.75, depthP: 2.2, long: 1, dens: 0.35 };
/** 敌人血量、啃墙伤害的总系数（bot 调出来的）。 */
const HP_K = 1.05;
const ATK_K = 1.4;

/**
 * 服务端分数上限建议：finalScore ≤ base + perSec × 对局秒数（战役、无尽、好友对战通用）。
 * 分数只来自击杀（每种鬼固定分，精英 +100）、Boss（800 / 2000）、打掉泡泡（2）和过关奖励（≤ 600），
 * 都不跟数值倍率走。实测（tools/sim.ts 的 cap 模式）：bot 战役最高约 31 分/秒、无尽约 21、好友对战约 28；
 * “神仙玩家”（伤害 ×5000，出来就死，把波次压到最紧）战役最高约 42、无尽约 45、好友对战约 36。
 * 60 分/秒 + 3500 比这个天花板还高三成，正常玩不可能碰到。
 */
export const SCORE_CAP = { perSec: 60, base: 3500 } as const;
export const scoreCap = (secs: number) => SCORE_CAP.base + SCORE_CAP.perSec * Math.max(0, secs);

/** 每种敌人第几关登场：每章两种左右，最后一章不再加新的（靠特点和精英变花样）。 */
export const INTRO: Record<MobKind, number> = {
  chhota: 1,
  chotli: 2,
  matka: 4,
  ullu: 7,
  lamboo: 10,
  gubbara: 13,
  thooki: 16,
  lalten: 19,
  jhaadu: 22,
};

export type TraitId =
  | 'shuruaat'
  | 'chotli_aayi'
  | 'mini_imli'
  | 'matka_aaya'
  | 'bheed'
  | 'boss_imli'
  | 'ullu_raat'
  | 'matka_qatar'
  | 'mini_nani'
  | 'lamboo_aaya'
  | 'do_elite'
  | 'boss_nani'
  | 'gubbara_mela'
  | 'tez_hawa'
  | 'mini_pehelwan'
  | 'thooki_taal'
  | 'gubbara_barish'
  | 'boss_pehelwan'
  | 'lalten_gali'
  | 'kavach_fauj'
  | 'mini_raja'
  | 'jhaadu_dal'
  | 'jhaadu_toofan'
  | 'boss_raja'
  | 'lamboo_baraat'
  | 'elite_mela'
  | 'mini_dhundh'
  | 'ullu_baadh'
  | 'sab_milke'
  | 'boss_dhundh'
  | 'endless'
  | 'party';
export interface TraitDef {
  id: TraitId;
  desc: string;
  /** 带某种鬼的模板出现的权重倍率。 */
  bias?: Partial<Record<MobKind, number>>;
  /** 只用这些鬼（精英也只从里面挑）。 */
  only?: MobKind[];
  /** 额外多几波鬼潮（把普通波换掉）。 */
  hordes?: number;
  /** 精英一共几只（不写按关卡号）。 */
  elites?: number;
  /** 精英成对出现。 */
  pair?: boolean;
  /** 移速 / 血量 / 数量的倍率。 */
  speed?: number;
  hp?: number;
  dens?: number;
}
/** 第 n 关的特点 = TRAITS[n - 1]。文案键 `bhoot.trait.<id>`。 */
export const TRAITS: readonly TraitDef[] = [
  // —— gali 小巷 ——
  { id: 'shuruaat', desc: '开张：只有小白布鬼' },
  { id: 'chotli_aayi', desc: '新敌：长辫小鬼，之字形冲下来', bias: { chotli: 1.6 } },
  { id: 'mini_imli', desc: '小 Boss：小罗望子树精' },
  { id: 'matka_aaya', desc: '新敌：顶陶罐的鬼，先把罐子敲碎', bias: { matka: 1.6 } },
  { id: 'bheed', desc: '鬼潮关：多两波鬼潮', hordes: 2, bias: { chotli: 1.5 } },
  { id: 'boss_imli', desc: '大 Boss：Imli Pret' },
  // —— imli 罗望子林 ——
  { id: 'ullu_raat', desc: '新敌：猫头鹰之夜，成群俯冲', bias: { ullu: 3 } },
  { id: 'matka_qatar', desc: '罐子阵：一排排陶罐压过来', bias: { matka: 5 } },
  { id: 'mini_nani', desc: '小 Boss：小鬼奶奶' },
  { id: 'lamboo_aaya', desc: '新敌：高个瘦鬼，血厚啃墙疼', bias: { lamboo: 1.6 } },
  { id: 'do_elite', desc: '双精英：精英成对出现', pair: true, elites: 6 },
  { id: 'boss_nani', desc: '大 Boss：Bhootni Nani' },
  // —— talab 池塘 ——
  { id: 'gubbara_mela', desc: '新敌：气球胖鬼，打爆了变三只', bias: { gubbara: 1.6 } },
  { id: 'tez_hawa', desc: '疾风：所有鬼都更快，但更脆', speed: 1.22, hp: 0.82 },
  { id: 'mini_pehelwan', desc: '小 Boss：小摔跤手' },
  { id: 'thooki_taal', desc: '新敌：吐泡泡鬼，躲在后面砸墙', bias: { thooki: 1.6 } },
  {
    id: 'gubbara_barish',
    desc: '气球雨：满天气球夹着猫头鹰',
    bias: { gubbara: 5, ullu: 2 },
    hp: 0.9,
  },
  { id: 'boss_pehelwan', desc: '大 Boss：Pehelwan Pishach' },
  // —— haveli 老宅 ——
  { id: 'lalten_gali', desc: '新敌：提灯鬼，给同伴套护盾', bias: { lalten: 1.6 } },
  {
    id: 'kavach_fauj',
    desc: '盾军：提灯鬼护着陶罐和高个',
    bias: { lalten: 2.5, matka: 2, lamboo: 2 },
  },
  { id: 'mini_raja', desc: '小 Boss：小鬼王' },
  { id: 'jhaadu_dal', desc: '新敌：骑扫帚的，一道道横扫下来', bias: { jhaadu: 1.6 } },
  {
    id: 'jhaadu_toofan',
    desc: '全是骑扫帚的',
    only: ['jhaadu', 'chotli', 'chhota'],
    bias: { jhaadu: 8 },
    hp: 0.9,
  },
  { id: 'boss_raja', desc: '大 Boss：Raja Bhoot' },
  // —— mela 灯会 ——
  { id: 'lamboo_baraat', desc: '高个游行：一队队高个瘦鬼', bias: { lamboo: 3.5 } },
  { id: 'elite_mela', desc: '精英庙会：精英特别多', elites: 7, dens: 0.85 },
  { id: 'mini_dhundh', desc: '小 Boss：小雾巨人' },
  { id: 'ullu_baadh', desc: '鬼潮不停：小鬼一波接一波', hordes: 3, bias: { ullu: 2, chotli: 2 } },
  { id: 'sab_milke', desc: '大杂烩：所有鬼一起上，更密', dens: 1.15 },
  { id: 'boss_dhundh', desc: '大 Boss：Dhundh Daitya' },
];
const T_ENDLESS: TraitDef = { id: 'endless', desc: '无尽' };
const T_PARTY: TraitDef = { id: 'party', desc: '好友对战：快节奏' };
export const traitOf = (n: number): TraitDef =>
  TRAITS[Math.max(1, Math.min(MAX_STAGE, Math.floor(n))) - 1]!;
/** 第 n 关的特点 id（渲染层显示用）。 */
export const traitIdOf = (n: number): TraitId => traitOf(n).id;

/**
 * 这一关全清（工坊经验加成不算）能升几级：8、10、12，之后 15；第 14 关起 14（标准工坊的经验加成会补回来，
 * 实际还是 15–16 级）。加上合成卡、礼盒、开局卡，一局一共选 18–21 次。
 */
export const levelsAt = (n: number) => (n <= 3 ? 6 + 2 * n : n < 14 ? 15 : 14);
/** 波次部分的名义时长（秒，不含 Boss）。 */
export function stageSecs(n: number) {
  const b = bossAt(n);
  const base = n === 1 ? 140 : n === 2 ? 170 : n === 3 ? 190 : 258 + 3.8 * (n - 4);
  return base - (b ? (b.mini ? 25 : 45) : 0);
}
/** 普通波一波多少秒：20 → 23。 */
export const waveDur = (n: number) => 20 + Math.min(3, n * 0.1);
/** 精英一共几只（3–6，个别特点关更多；第 7 关起有 Boss 的关少一只）。 */
export const elitesAt = (n: number) =>
  traitOf(n).elites ?? (n <= 6 ? 3 : n <= 12 ? 4 : n <= 24 ? 5 : 6) - (bossAt(n) && n > 6 ? 1 : 0);
/** 最后一波的血量是第一波的几倍。 */
export const depthAt = (n: number) => 1 + tune.depthK * levelsAt(n);

/** 每章的难度底数（相对标准工坊）：bot 调出来的，让各章的重试次数平滑上升。 */
const CH_K = [1, 1.35, 1.2, 1.25, 1.62] as const;
/** 最后一关再拔高一点：通关那一下要有分量（bot 平均 2 次左右）。 */
const FINALE_K = 1.06;
/** 难度系数：新手坡 × 每章的起伏（小 Boss、大 Boss 是峰）× 每章的底数。 */
export function tension(n: number) {
  const saw = [0.9, 0.93, 0.98, 0.95, 1.0, 1.06][chapterPos(n) - 1]!;
  const intro = n < 10 ? 0.6 + 0.4 * ((n - 1) / 9) ** 1.2 : 1;
  const finale = n >= STAGES ? FINALE_K : 1;
  return saw * intro * CH_K[chapterIndex(n)]! * finale * tune.long;
}
/** 这一关的 Boss：每章第 3 关小 Boss、第 6 关大 Boss，原型按章走（imli nani pehelwan raja dhundh）。 */
export function bossAt(n: number): BossDef | null {
  const pos = chapterPos(n);
  if (pos !== MINI_BOSS_POS && pos !== BOSS_POS) return null;
  const mini = pos === MINI_BOSS_POS;
  return { arche: bossArcheOf(n), mini, hpSec: bossHpSec(n, mini) };
}
export const bossArcheOf = (n: number): BossArche =>
  BOSS_ORDER[chapterIndex(n) % BOSS_ORDER.length]!;
const bossHpSec = (n: number, mini: boolean) => (mini ? 13 : 21) * depthAt(n);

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
  /** 全是小鬼：鬼潮 / 喘息波只用这些。 */
  small?: boolean;
  /** 返回这一拍占多少秒。 */
  run: (c: Ctx) => number;
}

const TPLS: Tpl[] = [
  {
    id: 'chhotaLine',
    small: true,
    need: ['chhota'],
    run: (c) => {
      c.add(0, 'chhota', 'line', c.cnt(3), { x: c.rx(), spread: 120 });
      return 3.4;
    },
  },
  {
    id: 'chhotaVee',
    small: true,
    need: ['chhota'],
    run: (c) => {
      c.add(0, 'chhota', 'vee', c.cnt(4), { x: c.rx(240, 480), spread: 100, gap: 0.5 });
      return 4.4;
    },
  },
  {
    id: 'chhotaCols',
    small: true,
    need: ['chhota'],
    run: (c) => {
      c.add(0, 'chhota', 'column', c.cnt(2), { x: c.rx(120, 300), gap: 1.2 });
      c.add(0.6, 'chhota', 'column', c.cnt(2), { x: c.rx(420, 600), gap: 1.2 });
      return 4.4;
    },
  },
  {
    id: 'chhotaScatter',
    small: true,
    need: ['chhota'],
    run: (c) => {
      c.add(0, 'chhota', 'scatter', c.cnt(5), { gap: 0.75 });
      return 4.8;
    },
  },
  {
    id: 'rush',
    small: true,
    need: ['chhota'],
    from: 3,
    run: (c) => {
      c.add(0, 'chhota', 'line', c.cnt(4), { x: c.rx(280, 440), spread: 130 });
      c.add(1.5, 'chhota', 'line', c.cnt(3), { x: c.rx(280, 440), spread: 130 });
      return 4.6;
    },
  },
  {
    id: 'chotliPair',
    small: true,
    need: ['chotli', 'chhota'],
    run: (c) => {
      c.add(0, 'chotli', 'line', 2, { x: W / 2, spread: c.rng.range(240, 360) });
      c.add(1.2, 'chhota', 'line', c.cnt(3), { x: c.rx(), spread: 110 });
      return 4.2;
    },
  },
  {
    id: 'chotliStream',
    small: true,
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
    from: 6,
    run: (c) => {
      c.add(0, 'matka', 'line', c.cnt(3), { x: W / 2, spread: 170 });
      c.add(2.5, 'chotli', 'column', c.cnt(3), { x: c.rx(200, 520), gap: 0.7 });
      return 6.6;
    },
  },
  {
    id: 'ulluFlock',
    small: true,
    need: ['ullu'],
    run: (c) => {
      c.add(0, 'ullu', 'scatter', c.cnt(7), { gap: 0.24 });
      return 3.8;
    },
  },
  {
    id: 'ulluTwin',
    small: true,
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
    from: 12,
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
    from: 15,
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
    from: 18,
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
    from: 20,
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
    from: 23,
    run: (c) => {
      c.add(0, 'jhaadu', 'line', 1, { x: 100 });
      c.add(1.4, 'jhaadu', 'line', 1, { x: W - 100 });
      c.add(2.2, 'chotli', 'column', c.cnt(4), { x: c.rx(200, 520), gap: 0.7 });
      return 7;
    },
  },
  {
    id: 'swarm',
    small: true,
    need: ['ullu', 'chotli'],
    from: 8,
    run: (c) => {
      c.add(0, 'ullu', 'scatter', c.cnt(6), { gap: 0.24 });
      c.add(1.2, 'chotli', 'line', 3, { x: W / 2, spread: 210 });
      return 4.6;
    },
  },
  {
    id: 'matkaGrid',
    heavy: true,
    need: ['matka'],
    from: 8,
    run: (c) => {
      c.add(0, 'matka', 'line', c.cnt(3), { x: W / 2, spread: 190 });
      c.add(2.2, 'matka', 'line', c.cnt(2), { x: W / 2, spread: 190 });
      return 6.4;
    },
  },
  {
    id: 'jhaaduWing',
    heavy: true,
    need: ['jhaadu'],
    from: 23,
    run: (c) => {
      c.add(0, 'jhaadu', 'line', 1, { x: 100 });
      c.add(0.9, 'jhaadu', 'line', 1, { x: W - 100 });
      c.add(1.8, 'jhaadu', 'line', 1, { x: 100 });
      return 5.6;
    },
  },
  {
    id: 'lambooMarch',
    heavy: true,
    need: ['lamboo'],
    from: 25,
    run: (c) => {
      c.add(0, 'lamboo', 'line', c.cnt(2), { x: W / 2, spread: 240 });
      c.add(2.6, 'lamboo', 'line', 1, { x: c.rx(200, 520) });
      return 7.4;
    },
  },
  {
    id: 'gubbaraRain',
    heavy: true,
    need: ['gubbara', 'ullu'],
    from: 17,
    run: (c) => {
      c.add(0, 'gubbara', 'scatter', c.cnt(3), { gap: 0.9 });
      c.add(1.2, 'ullu', 'scatter', c.cnt(6), { gap: 0.24 });
      return 6.6;
    },
  },
];
export const TEMPLATE_COUNT = TPLS.length;

/** 一关里波次刷出来的鬼全打掉能拿多少击杀分（不含 Boss、Boss 的小弟、泡泡、过关奖励）。 */
export function waveScore(def: StageDef) {
  let s = 0;
  for (const w of def.waves)
    for (const g of w.groups)
      s +=
        g.count *
        (KINDS[g.kind].score +
          (g.elite ? ELITE.score : 0) +
          (g.kind === 'gubbara' ? 3 * (g.elite ? 3 : MINI.score) : 0));
  return s;
}
/** 一关里有几只精英。 */
export const eliteCount = (def: StageDef) =>
  def.waves.reduce((s, w) => s + w.groups.reduce((c, g) => c + (g.elite ? g.count : 0), 0), 0);
/** 整关的名义时长（秒）：各波时长之和（不含 Boss 战）。 */
export const nominalSecs = (def: StageDef) => def.waves.reduce((s, w) => s + w.dur, 0);

interface Plan {
  /** 决定解锁哪些敌人、节奏、数量。 */
  n: number;
  seed: number;
  boss: BossDef | null;
  trait: TraitDef;
  chapter: ChapterId;
  /** 每一波的类型和时长。 */
  kinds: WaveKind[];
  dur: number;
  /** 精英一共几只。 */
  elites: number;
  hpScale: number;
  atkScale: number;
  /** 数量系数的额外倍率。 */
  dens: number;
  /** 最后一波的血量是第一波的几倍（玩家在局内也在变强）。 */
  depth: number;
  /** 全清能升几级；xpBudget 传了就用它（无尽模式）。 */
  levels: number;
  xpBudget?: number;
  dropK?: number;
}

const HORDE_DUR = 0.85;
const REST_DUR = 9;
const durOf = (k: WaveKind, dur: number) =>
  k === 'rest' ? REST_DUR : k === 'horde' ? Math.round(dur * HORDE_DUR * 10) / 10 : dur;

/** 排一关的波次类型：普通 ×3、鬼潮、喘息循环，直到排满 secs 秒；再按特点加鬼潮、把几波普通换成精英。 */
export function planWaves(
  secs: number,
  dur: number,
  elites: number,
  hordes: number,
  boss: boolean,
  pair = false,
) {
  const cycle: WaveKind[] = ['normal', 'normal', 'normal', 'horde', 'rest'];
  const kinds: WaveKind[] = [];
  let t = 0;
  for (let i = 0; t < secs - dur * 0.5; i++) {
    const k = cycle[i % cycle.length]!;
    kinds.push(k);
    t += durOf(k, dur);
  }
  // 结尾：有 Boss 的关 Boss 前先喘口气；没 Boss 的关最后一波是鬼潮
  while (kinds.length > 3 && kinds[kinds.length - 1] === 'rest') kinds.pop();
  if (boss) kinds.push('rest');
  else if (kinds[kinds.length - 1] !== 'horde') kinds[kinds.length - 1] = 'horde';
  // 前 from 波不动；之后的普通波里均匀挑
  const pickNormals = (want: number, from: number): number[] => {
    const idx = kinds.map((k, i) => (k === 'normal' && i >= from ? i : -1)).filter((i) => i >= 0);
    const n = Math.min(want, idx.length);
    const out: number[] = [];
    for (let j = 0; j < n; j++) out.push(idx[Math.floor(((j + 0.5) * idx.length) / n)]!);
    return out;
  };
  for (const i of pickNormals(hordes, 1)) kinds[i] = 'horde';
  // 精英不会太早来（长关要过了第一轮鬼潮）：先让玩家拿几张卡
  const slots = pickNormals(pair ? Math.ceil(elites / 2) : elites, kinds.length >= 10 ? 5 : 2);
  for (const i of slots) kinds[i] = 'elite';
  // 每个精英波几只：先各 1 只，多出来的从后往前加
  const per = kinds.map((k) => (k === 'elite' ? (pair ? 2 : 1) : 0));
  let left = elites - slots.length * (pair ? 2 : 1);
  for (
    let j = slots.length - 1;
    left > 0 && slots.length;
    j = (j - 1 + slots.length) % slots.length
  ) {
    per[slots[j]!]!++;
    left--;
  }
  return { kinds, per };
}

/** 精英从哪些鬼里挑（权重）：偏好有特色的大个子。 */
const ELITE_W: Record<MobKind, number> = {
  chhota: 1,
  chotli: 1,
  matka: 3,
  ullu: 0.4,
  lamboo: 1.8,
  gubbara: 2.5,
  thooki: 1.5,
  lalten: 2,
  jhaadu: 1,
};

function build(b: Plan, per: number[]): StageDef {
  const { n, trait } = b;
  const rng = makeRng(b.seed);
  const late = Math.min(1, n / MAX_STAGE);
  // 数量：前三关很稀，之后 1.0 → 1.35
  const k = (n <= 3 ? 0.94 + n * 0.04 : 1 + late * tune.dens) * b.dens * (trait.dens ?? 1);
  // 节奏：越往后一波里排得越紧
  const pace = n <= 3 ? 1.1 - n * 0.02 : 1.08 - late * 0.24;
  const kinds = Object.keys(INTRO) as MobKind[];
  const open = kinds.filter((m) => n >= INTRO[m] && (!trait.only || trait.only.includes(m)));
  const usable = TPLS.filter((t) => n >= (t.from ?? 1) && t.need.every((m) => open.includes(m)));
  const small = usable.filter((t) => t.small);
  // 新登场的敌人：登场那关必出，之后几关多出
  const fresh = kinds.filter((m) => n >= INTRO[m] && n - INTRO[m] <= 2 && INTRO[m] > 1);
  const intro = kinds.filter((m) => INTRO[m] === n && n > 1);
  const weightOf = (t: Tpl) => {
    let w = 1;
    for (const m of t.need) {
      if (fresh.includes(m)) w *= 2.2;
      if (m === 'chhota') w *= 1 - late * 0.3;
      w *= trait.bias?.[m] ?? 1;
    }
    if (t.heavy) w *= 0.5 + late * 0.6;
    return w;
  };

  const total = b.kinds.reduce((s, kd) => s + durOf(kd, b.dur), 0);
  const waves: WaveDef[] = [];
  let last = '';
  let rawXp = 0;
  let start = 0;
  let introLeft = 2;
  for (let wi = 0; wi < b.kinds.length; wi++) {
    const kind = b.kinds[wi]!;
    const dur = durOf(kind, b.dur);
    const groups: GroupDef[] = [];
    const frac = total > 0 ? (start / total) ** tune.depthP : 0;
    const depth = (1 + (b.depth - 1) * frac) * (kind === 'horde' ? 0.7 : kind === 'rest' ? 0.8 : 1);
    // 开头两波少一点：让玩家先拿几张卡
    const opening = wi === 0 ? 0.7 : wi === 1 ? 0.85 : 1;
    const kk =
      k *
      opening *
      (kind === 'horde'
        ? 1.2 + 0.5 * Math.min(1, (start / total) * 1.5)
        : kind === 'rest'
          ? 0.6
          : kind === 'elite'
            ? 0.8
            : 1);
    const wp = pace * (kind === 'horde' ? 0.72 : 1);
    let t = 0.4;
    let beat = 0;
    let lastHeavy = false;
    const push = (g: GroupDef) => {
      groups.push(g);
      const kd = KINDS[g.kind];
      rawXp +=
        g.count *
        (kd.xp * (g.elite ? ELITE.xp : 1) + (g.kind === 'gubbara' && !g.elite ? 3 * MINI.xp : 0));
    };
    // 精英：这一波开头（第二只晚几秒）
    for (let e = 0; e < (per[wi] ?? 0); e++) {
      const pool = open.filter((m) => !(n < 4 && m !== 'chhota' && m !== 'chotli'));
      const ek = pool[rng.weighted(pool.map((m) => ELITE_W[m] * (trait.bias?.[m] ?? 1)))]!;
      const pairGap = trait.pair ? 0.2 : 5;
      push({
        t: Math.round((1.5 + e * pairGap) * 100) / 100,
        kind: ek,
        form: 'line',
        count: 1,
        x: Math.round(trait.pair ? W / 2 + (e % 2 ? 150 : -150) : rng.range(170, W - 170)),
        gap: 0.5,
        spread: 100,
        elite: true,
      });
    }
    const fill = kind === 'rest' ? 3 : dur * (kind === 'horde' ? 0.9 : 0.85);
    while (t < fill) {
      let tpl: Tpl;
      // 新敌人：前两个普通 / 精英波的第 2 拍、最后一个非喘息波的第 1 拍一定是它
      const lastFight = wi === b.kinds.length - 1 - (b.boss ? 1 : 0);
      const wantIntro =
        intro.length > 0 &&
        ((kind !== 'rest' && kind !== 'horde' && introLeft > 0 && beat === 1) ||
          (lastFight && beat === 0));
      const forced = wantIntro ? usable.filter((u) => u.need.includes(intro[0]!)) : [];
      if (forced.length) {
        tpl = rng.pick(forced);
        if (beat === 1) introLeft--;
      } else {
        const base = kind === 'horde' || kind === 'rest' ? small : usable;
        const pool = base.filter((u) => u.id !== last && !(u.heavy && (wi === 0 || lastHeavy)));
        tpl = pool.length ? pool[rng.weighted(pool.map(weightOf))]! : (base[0] ?? usable[0]!);
      }
      last = tpl.id;
      lastHeavy = !!tpl.heavy;
      const ctx: Ctx = {
        rng,
        cnt: (base) => Math.max(1, Math.round(base * kk)),
        rx: (lo = 150, hi = W - 150) => Math.round(rng.range(lo, hi)),
        add: (dt, mk, form, count, o = {}) =>
          push({
            t: Math.round((t + dt * wp) * 100) / 100,
            kind: mk,
            form,
            count,
            x: o.x ?? W / 2,
            gap: o.gap ?? 0.5,
            spread: o.spread ?? 100,
          }),
      };
      t += tpl.run(ctx) * wp;
      beat++;
    }
    groups.sort((a, c) => a.t - c.t);
    waves.push({ dur, hpMul: Math.round(depth * (trait.hp ?? 1) * 100) / 100, groups, kind });
    start += dur;
  }
  const budget = b.xpBudget ?? xpTotal(b.levels) * 1.04;
  return {
    n,
    seed: b.seed,
    hpScale: b.hpScale,
    atkScale: b.atkScale,
    speed: Math.round((1 + late * 0.15) * (trait.speed ?? 1) * 1000) / 1000,
    xpK: rawXp > 0 ? budget / rawXp : 1,
    levels: b.levels,
    waves,
    boss: b.boss,
    chapter: b.chapter,
    trait: trait.id,
    dropK: b.dropK ?? 1,
  };
}

/** 头三关鬼多了（见 build 里的 k），血相应薄一点：场面热闹、一打就散，新手守墙的压力不变。 */
const EARLY_HP: Record<number, number> = { 1: 0.72, 2: 0.8, 3: 0.9 };
/** 第 n 关敌人血量的绝对倍率。 */
export function hpScaleAt(n: number) {
  const par = parLoadout(n);
  return par.dmg * par.rate * tension(n) * HP_K * tune.hp * (EARLY_HP[n] ?? 1);
}
/** 第 n 关啃墙伤害的绝对倍率。 */
export function atkScaleAt(n: number) {
  return parLoadout(n).wall * tension(n) * ATK_K * tune.atk;
}

export function makeStage(n: number): StageDef {
  n = Math.max(1, Math.min(MAX_STAGE, Math.floor(n)));
  const boss = bossAt(n);
  const trait = traitOf(n);
  const dur = waveDur(n);
  const { kinds, per } = planWaves(
    stageSecs(n),
    dur,
    elitesAt(n),
    trait.hordes ?? 0,
    !!boss,
    !!trait.pair,
  );
  return build(
    {
      n,
      seed: mixSeed(n, 0xb407),
      boss,
      trait,
      chapter: chapterOf(n),
      kinds,
      dur,
      elites: elitesAt(n),
      hpScale: hpScaleAt(n),
      atkScale: atkScaleAt(n),
      dens: 1,
      depth: depthAt(n),
      levels: levelsAt(n),
    },
    per,
  );
}

// ———————————————————— 无尽 / 好友对战 ————————————————————

export type EndlessMode = 'endless' | 'party';
/**
 * 无尽模式的参数。endless：一段约 1.5 分钟 + Boss；party（好友对战 1 / 2 / 3 分钟）：波更短更密、
 * 经验给得快（60 秒内能选 8 次左右，保证 ≥ 5 次）、道具掉率 ×2.5、Boss 小而脆。都不带工坊加成（公平）。
 */
export const ENDLESS: Record<
  EndlessMode,
  {
    kinds: WaveKind[];
    dur: number;
    dens: number;
    /** 第 0 段全清升几级 / 之后每段再多升几级。 */
    levels0: number;
    levelsMore: number;
    dropK: number;
    elites: number;
    /** 第 0 段第一波的血量倍率 / 第 0 段内涨几倍 / 之后每段再 × 几。 */
    hp0: number;
    depth0: number;
    grow: number;
    atk0: number;
    atkGrow: number;
    bossSec: [mini: number, big: number];
  }
> = {
  endless: {
    kinds: ['normal', 'elite', 'normal', 'horde', 'rest'],
    dur: 20,
    dens: 1,
    levels0: 13,
    levelsMore: 5,
    dropK: 1,
    elites: 1,
    hp0: 0.8,
    depth0: 5,
    grow: 2.2,
    atk0: 0.8,
    atkGrow: 1.3,
    bossSec: [26, 44],
  },
  party: {
    kinds: ['normal', 'horde', 'elite', 'horde', 'rest'],
    dur: 15,
    dens: 1.2,
    levels0: 9,
    levelsMore: 7,
    dropK: 2.5,
    elites: 2,
    hp0: 0.7,
    depth0: 4.5,
    grow: 2.4,
    atk0: 0.8,
    atkGrow: 1.35,
    bossSec: [14, 14],
  },
};
/** 无尽第 i 段第一波的敌人血量倍率（不吃工坊加成，大家同一起跑线）。 */
export function endlessHp(i: number, mode: EndlessMode = 'endless') {
  const e = ENDLESS[mode];
  return i === 0 ? e.hp0 : e.hp0 * e.depth0 * e.grow ** (i - 1);
}
export const endlessAtk = (i: number, mode: EndlessMode = 'endless') =>
  ENDLESS[mode].atk0 * ENDLESS[mode].atkGrow ** i;

/**
 * 无尽 / 好友对战：一段 = 5 波 + 一个 Boss（endless 小、大交替；party 都是小的）。
 * 第 i 段的敌人种类相当于战役第 4 + 5i 关，章（背景）按段轮换；血量每段 ×grow，构筑满了之后迟早守不住。
 * 好友对战双方传同一个 seed：关卡完全一样（出卡用各自的 cardSeed 也可以传成一样的）。
 */
export function makeEndless(seed: number, mode: EndlessMode = 'endless'): EndlessGen {
  const e = ENDLESS[mode];
  return (i: number) => {
    const n = Math.min(MAX_STAGE, 4 + i * 5);
    const mini = mode === 'party' || i % 2 === 0;
    const lv = (j: number) => xpTotal(e.levels0 + e.levelsMore * j);
    const per = e.kinds.map((k) => (k === 'elite' ? e.elites : 0));
    const def = build(
      {
        n,
        seed: mixSeed(seed, i + 1),
        boss: {
          arche: BOSS_ORDER[i % BOSS_ORDER.length]!,
          mini,
          hpSec: (mini ? e.bossSec[0] : e.bossSec[1]) * (i === 0 ? e.depth0 : e.grow),
        },
        trait: mode === 'party' ? T_PARTY : T_ENDLESS,
        chapter: CHAPTERS[i % CHAPTERS.length]!,
        kinds: e.kinds,
        dur: e.dur,
        elites: e.elites,
        hpScale: endlessHp(i, mode) * tune.hp,
        atkScale: endlessAtk(i, mode) * tune.atk,
        dens: Math.min(1.5, e.dens * (1 + i * 0.06)),
        depth: i === 0 ? e.depth0 : e.grow,
        levels: i === 0 ? e.levels0 : e.levelsMore,
        xpBudget: (i === 0 ? lv(0) : lv(i) - lv(i - 1)) * 1.04,
        dropK: e.dropK,
      },
      per,
    );
    return def;
  };
}
