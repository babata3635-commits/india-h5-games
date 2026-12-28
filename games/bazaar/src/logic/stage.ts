/**
 * 第 1–100 关的生成：只看关卡号，同一关永远一样；每一关都保证有解。
 *
 * 步骤：
 *  1. 定参数（stageParams）：牌数、种类数、层数、参考解的松紧、特殊牌。
 *  2. 摆位置（layout）：挑一个左右对称的图案模板，底层铺满图案，往上每层错开半格、逐层收小。
 *  3. 发牌（deal.ts）：模拟一条合法的拿牌顺序，沿着它分配种类，保证这条顺序玩下来货槽最多放 cap 张。
 *     这条顺序就是参考解（stage.order）。
 *
 * 难度的来源：种类数（6→14，后期大关 16）、牌数（24→160 左右）、层数（2→8）、
 * 交错程度（同一种的三张在参考解里隔多远）、盖布比例、篮子、锁和冰。
 * 节奏：前 5 关教学；之后每 10 关一个小循环（锯齿），第 10、20… 关是 Boss 关，过了回落；长期缓慢变难。
 * 小怪、陷阱、Boss 见 foes.ts。放好以后带着它们把参考解从头走一遍（refCheck），走不通就换一套摆法。
 * 具体数值用 bot 模拟调过（pnpm --filter @khelo/game-bazaar sim），见 tune。
 */
import { makeRng, mixSeed, type Rng } from '../../../_kit/src/td';
import { Bazaar, TRAY_CAP, buildLinks, type FoeDef, type StageDef, type TileDef } from './board';
import { CALIB } from './calib';
import { deal, type DealTile } from './deal';
import { MAX_STAGE, bossLoot, chapterOf, lootPool, scriptOf } from './foes';

export { MAX_STAGE };
/** 校准码 = (难度档 + CALIB_H) × CALIB_VARIANTS + 变体号。 */
export const CALIB_H = 5;
export const CALIB_VARIANTS = 8;
export const CALIB_ZERO = CALIB_H * CALIB_VARIANTS;
export const ENDLESS_FROM = 10;

/** 调难度用的系数（sim 会改它们来试）。 */
export const tune = {
  /** 交错程度（新开一种的概率）整体乘这个数。 */
  open: 1,
  /** 参考解货槽占用上限的整体偏移（-1 更松，+1 更紧）。 */
  cap: 0,
  /** 种类数整体乘这个数。 */
  kinds: 1,
  /** 牌数整体乘这个数。 */
  tiles: 1,
  /** 盖布比例整体乘这个数。 */
  hidden: 1,
  /** 难度档的整体偏移（+1 全部难一档，-1 全部松一档），叠加在每关校准好的档位上。 */
  ease: 0,
};

// ───────────────────────── 主题与种类 ─────────────────────────

/** 集市主题：每个主题 16 个种类，id 形如 spice_03。闯关每 10 关换一个（CAMPAIGN），无尽模式随机。 */
export const THEMES = [
  'spice',
  'sweets',
  'bangles',
  'toys',
  'flowers',
  'fruits',
  'festival',
  'textiles',
  'kitchen',
  'music',
  'pottery',
  'chai',
] as const;
export type Theme = (typeof THEMES)[number];
export const KINDS_PER_THEME = 16;

/** 每个种类画什么（给美术看的，顺序就是 _01 … _16）。 */
// prettier-ignore
export const THEME_ITEMS: Record<Theme, readonly string[]> = {
  spice: [
    'red chilli', 'turmeric root', 'star anise', 'cardamom pod', 'cinnamon sticks', 'clove',
    'cumin scoop', 'coriander seeds', 'black pepper', 'saffron box', 'bay leaf', 'garlic bulb',
    'ginger', 'mustard seeds', 'nutmeg', 'masala dabba',
  ],
  sweets: [
    'laddu', 'jalebi', 'gulab jamun', 'barfi', 'rasgulla', 'kaju katli', 'peda', 'soan papdi',
    'mysore pak', 'sandesh', 'modak', 'ghevar', 'kulfi', 'rasmalai', 'halwa bowl', 'mithai box',
  ],
  bangles: [
    'red bangle stack', 'green glass bangles', 'gold kada', 'jhumka earring', 'nose ring',
    'maang tikka', 'payal anklet', 'pearl necklace', 'ruby ring', 'bindi card', 'hair pin',
    'toe ring', 'emerald pendant', 'gold coin', 'jewel box', 'hand mirror',
  ],
  toys: [
    'spinning top', 'wooden horse', 'kite spool', 'clay whistle bird', 'rag doll', 'toy auto',
    'pinwheel', 'marbles pouch', 'yo-yo', 'toy drum', 'paper boat', 'stacking rings',
    'kathputli puppet', 'rattle', 'toy train', 'ball',
  ],
  flowers: [
    'marigold', 'lotus', 'jasmine string', 'rose', 'hibiscus', 'sunflower', 'tuberose',
    'champa', 'orchid', 'dahlia', 'lily', 'bougainvillea', 'chrysanthemum', 'neem sprig',
    'flower garland', 'flower basket',
  ],
  fruits: [
    'mango', 'banana bunch', 'guava', 'pomegranate', 'papaya', 'coconut', 'watermelon slice',
    'lychee', 'custard apple', 'jamun', 'orange', 'pineapple', 'grapes', 'chikoo', 'starfruit',
    'jackfruit',
  ],
  festival: [
    'diya', 'firecracker', 'rangoli plate', 'paper lantern', 'gulal heap', 'pichkari', 'rakhi',
    'kite', 'dandiya sticks', 'balloons', 'mehndi cone', 'sparkler', 'toran', 'gift box',
    'fairy lights', 'festive drum',
  ],
  textiles: [
    'silk saree roll', 'turban', 'bandhani dupatta', 'thread spool', 'embroidered cushion',
    'jutti shoes', 'cotton bale', 'block-print stamp', 'tassel', 'scissors', 'button card',
    'kurta', 'shawl', 'measuring tape', 'sewing needle', 'pattu border',
  ],
  kitchen: [
    'steel tiffin', 'tawa', 'rolling pin', 'pressure cooker', 'kadai', 'steel tumbler',
    'mortar and pestle', 'ladle', 'chai kettle', 'spice grinder', 'lota', 'thali plate',
    'sieve', 'idli stand', 'matka', 'gas lighter',
  ],
  music: [
    'tabla', 'sitar', 'bansuri flute', 'harmonium', 'dholak', 'shehnai', 'ghungroo bells',
    'veena', 'manjira cymbals', 'ektara', 'tambourine', 'mridangam', 'sarangi', 'khartal',
    'tanpura', 'brass bell',
  ],
  pottery: [
    'clay pot', 'painted vase', 'terracotta horse', 'clay lamp', 'piggy bank gullak', 'kulhad cup',
    'flower planter', 'blue pottery plate', 'water surahi', 'clay bell', 'tile coaster',
    'clay bowl', 'jar with lid', 'wind chime', 'incense holder', 'clay teapot',
  ],
  chai: [
    'chai glass', 'samosa', 'biscuit', 'kettle', 'pakora plate', 'bun maska', 'tea leaves tin',
    'sugar jar', 'milk can', 'rusk', 'vada pav', 'jaggery block', 'ginger grater', 'kulhad',
    'paper cone namkeen', 'thermos',
  ],
};

export function kindIds(theme: string) {
  return Array.from(
    { length: KINDS_PER_THEME },
    (_, i) => `${theme}_${String(i + 1).padStart(2, '0')}`,
  );
}
/** 闯关每 10 关的主题：前 5 个白天集市，后 5 个夜晚庙会。 */
export const CAMPAIGN: readonly Theme[] = [
  'spice',
  'sweets',
  'fruits',
  'toys',
  'flowers',
  'festival',
  'bangles',
  'chai',
  'music',
  'pottery',
];
export function themeOf(n: number): Theme {
  return CAMPAIGN[Math.floor((Math.max(1, n) - 1) / 10) % CAMPAIGN.length]!;
}

// ───────────────────────── 图案模板 ─────────────────────────

/** 7×8 的图案，左右对称。# 是底层有牌的格子。 */
// prettier-ignore
export const TEMPLATES: readonly { name: string; rows: readonly string[] }[] = [
  { name: 'diamond', rows: ['...#...', '..###..', '.#####.', '#######', '#######', '.#####.', '..###..', '...#...'] },
  { name: 'heart', rows: ['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...', '.......'] },
  { name: 'flower', rows: ['..#.#..', '.##.##.', '###.###', '.#####.', '.#####.', '###.###', '.##.##.', '..#.#..'] },
  { name: 'rangoli', rows: ['#..#..#', '.#.#.#.', '..###..', '#######', '#######', '..###..', '.#.#.#.', '#..#..#'] },
  { name: 'kite', rows: ['...#...', '..###..', '.#####.', '#######', '.#####.', '..###..', '...#...', '..#.#..'] },
  { name: 'diya', rows: ['...#...', '..###..', '...#...', '#.....#', '##...##', '#######', '.#####.', '..###..'] },
  { name: 'pyramid', rows: ['.......', '...#...', '..###..', '..###..', '.#####.', '.#####.', '#######', '#######'] },
  { name: 'arch', rows: ['..###..', '.#####.', '##...##', '##...##', '##...##', '##...##', '##...##', '##...##'] },
  { name: 'towers', rows: ['##...##', '##...##', '##...##', '##.#.##', '##.#.##', '#######', '#######', '#######'] },
  { name: 'lotus', rows: ['...#...', '#..#..#', '##.#.##', '#######', '#######', '.#####.', '..###..', '.......'] },
  { name: 'star', rows: ['...#...', '...#...', '#######', '.#####.', '..###..', '.#####.', '##...##', '#.....#'] },
  { name: 'butterfly', rows: ['##...##', '###.###', '#######', '.#####.', '.#####.', '#######', '###.###', '##...##'] },
  { name: 'temple', rows: ['...#...', '..###..', '.#####.', '.#.#.#.', '.#.#.#.', '.#.#.#.', '#######', '#######'] },
  { name: 'khartal', rows: ['#######', '.#####.', '..###..', '...#...', '...#...', '..###..', '.#####.', '#######'] },
  { name: 'crown', rows: ['#..#..#', '#.###.#', '#######', '#######', '#######', '.#####.', '.......', '.......'] },
  { name: 'chhatri', rows: ['..###..', '.#####.', '#######', '#######', '...#...', '...#...', '...#...', '..###..'] },
  { name: 'ghanti', rows: ['...#...', '..###..', '..###..', '.#####.', '.#####.', '#######', '#######', '...#...'] },
  { name: 'matka', rows: ['..###..', '..###..', '.#####.', '#######', '#######', '#######', '.#####.', '..###..'] },
  { name: 'chowk', rows: ['..###..', '..###..', '#######', '#######', '#######', '#######', '..###..', '..###..'] },
  { name: 'bangle', rows: ['.#####.', '#######', '##...##', '##...##', '##...##', '##...##', '#######', '.#####.'] },
  { name: 'funnel', rows: ['#######', '#######', '.#####.', '.#####.', '..###..', '..###..', '...#...', '...#...'] },
  { name: 'toran', rows: ['#######', '#######', '#.#.#.#', '#.#.#.#', '#.....#', '#.....#', '#.....#', '#.....#'] },
  { name: 'peacock', rows: ['#.#.#.#', '#######', '#######', '.#####.', '.#####.', '..###..', '...#...', '...#...'] },
  { name: 'stitch', rows: ['##...##', '###.###', '.#####.', '..###..', '..###..', '.#####.', '###.###', '##...##'] },
  { name: 'mandi', rows: ['#######', '#######', '#######', '#######', '#######', '#######', '#######', '#######'] },
  { name: 'surya', rows: ['#..#..#', '.#####.', '.#####.', '#######', '.#####.', '.#####.', '#..#..#', '.......'] },
  { name: 'tree', rows: ['...#...', '..###..', '.#####.', '#######', '.#####.', '#######', '...#...', '..###..'] },
  // 小图案：前几关牌少，用它们才铺得满
  { name: 'gem', rows: ['.......', '..###..', '.#####.', '.#####.', '..###..', '...#...', '.......', '.......'] },
  { name: 'dil', rows: ['.......', '.##.##.', '.#####.', '.#####.', '..###..', '...#...', '.......', '.......'] },
  { name: 'laddu', rows: ['.......', '.......', '..###..', '.#####.', '.#####.', '..###..', '.......', '.......'] },
  { name: 'bow', rows: ['.......', '.......', '.#...#.', '.##.##.', '.#####.', '.##.##.', '.#...#.', '.......'] },
  { name: 'tara', rows: ['.......', '...#...', '..###..', '.#####.', '..###..', '...#...', '.......', '.......'] },
  { name: 'jharokha', rows: ['#######', '#.#.#.#', '#######', '#.#.#.#', '#######', '#.#.#.#', '#######', '.......'] },
];

type Off = readonly [number, number];
/** 奇数层相对底层错开的方式（半格）。 */
const OFFSETS: readonly (readonly Off[])[] = [
  [[1, 1]],
  [[1, 1]],
  [[1, 0]],
  [[0, 1]],
  [
    [1, 1],
    [1, 0],
  ],
  [
    [1, 1],
    [0, 1],
  ],
];
/** 上面几层往哪儿收：圆、菱、方、横带、竖带、双塔。 */
const METRICS = ['round', 'diamond', 'square', 'wide', 'tall', 'twin'] as const;
type Metric = (typeof METRICS)[number];

interface Cand {
  x: number;
  y: number;
  /** 越小越先被选中。 */
  rank: number;
}

function maskOf(rows: readonly string[]) {
  return rows.map((r) => Array.from(r, (c) => c === '#'));
}

/** 第 k 层能放牌的位置。strict=false 时允许探出图案边缘半格。 */
function candidates(
  mask: boolean[][],
  k: number,
  offs: readonly Off[],
  metric: Metric,
  strict: boolean,
): Cand[] {
  const [ox, oy] = k % 2 === 0 ? [0, 0] : offs[((k - 1) >> 1) % offs.length]!;
  let sy = 0;
  let cnt = 0;
  mask.forEach((row, j) =>
    row.forEach((on) => {
      if (on) {
        sy += j * 2 + 1;
        cnt++;
      }
    }),
  );
  const cy = sy / cnt;
  const at = (i: number, j: number) => (mask[j]?.[i] ? 1 : 0);
  const out: Cand[] = [];
  for (let j = 0; j < 8 - oy; j++)
    for (let i = 0; i < 7 - ox; i++) {
      const full = (1 + ox) * (1 + oy);
      const sup =
        at(i, j) +
        (ox ? at(i + 1, j) : 0) +
        (oy ? at(i, j + 1) : 0) +
        (ox && oy ? at(i + 1, j + 1) : 0);
      const min = strict ? (full === 4 ? 3 : full) : Math.ceil(full / 2);
      if (sup < min) continue;
      const x = i * 2 + ox;
      const y = j * 2 + oy;
      const dx = Math.abs(x + 1 - 7);
      const dy = Math.abs(y + 1 - cy);
      let d: number;
      if (metric === 'round') d = Math.hypot(dx, dy);
      else if (metric === 'diamond') d = dx + dy;
      else if (metric === 'square') d = Math.max(dx, dy);
      else if (metric === 'wide') d = Math.hypot(dx * 0.6, dy * 1.6);
      else if (metric === 'tall') d = Math.hypot(dx * 1.6, dy * 0.6);
      else d = Math.hypot(Math.abs(dx - 3.5), dy);
      out.push({ x, y, rank: d + (full - sup) * 1.5 });
    }
  return out;
}

/** 从候选里挑 q 个，左右成对地挑（保持对称）。返回挑中的和没挑满的数量。 */
function choose(cands: Cand[], q: number, rng: Rng) {
  const orbits = new Map<string, Cand[]>();
  for (const c of cands) {
    const key = `${Math.min(c.x, 12 - c.x)},${c.y}`;
    const o = orbits.get(key);
    if (o) o.push(c);
    else orbits.set(key, [c]);
  }
  const list = [...orbits.values()]
    .map((o) => ({ o, r: o[0]!.rank + rng.next() * 0.3 }))
    .sort((a, b) => a.r - b.r);
  const picked: Cand[] = [];
  const rest: Cand[][] = [];
  let left = q;
  for (const { o } of list) {
    if (o.length <= left) {
      picked.push(...o);
      left -= o.length;
    } else rest.push(o);
  }
  return { picked, rest, short: left };
}

/** 摆 N 块牌：L 层，底层尽量铺满图案。返回位置和实在放不下的数量。 */
function layout(
  mask: boolean[][],
  N: number,
  L: number,
  offs: readonly Off[],
  metric: Metric,
  rng: Rng,
) {
  const MAX_L = 11;
  let strict = true;
  let layers: Cand[][] = [];
  const capOf = (to: number) => layers.slice(0, to).reduce((s, c) => s + c.length, 0);
  const fill = () => {
    layers = [];
    for (let k = 0; k < MAX_L; k++) layers.push(candidates(mask, k, offs, metric, strict));
  };
  fill();
  if (capOf(L) < N) {
    strict = false;
    fill();
  }
  let used = L;
  while (used < MAX_L && capOf(used) < N) used++;

  // 每层的名额：下大上小
  const caps = layers.slice(0, used).map((c) => c.length);
  const w = caps.map((_, k) => (used > 1 ? 1 - (0.62 * k) / (used - 1) : 1));
  const quota = caps.map(() => 0);
  const wsum = w.reduce((s, v) => s + v, 0);
  quota[0] = N >= caps[0]! * 1.4 ? caps[0]! : Math.min(caps[0]!, Math.round((N * w[0]!) / wsum));
  let rest = N - quota[0];
  const w1 = wsum - w[0]!;
  for (let k = 1; k < used; k++) {
    quota[k] = Math.min(caps[k]!, Math.floor(((N - quota[0]) * w[k]!) / w1));
    rest -= quota[k]!;
  }
  for (let guard = 0; rest > 0 && guard < 400; guard++) {
    const k = 1 + (guard % Math.max(1, used - 1));
    if (k < used && quota[k]! < caps[k]!) {
      quota[k] = quota[k]! + 1;
      rest--;
    } else if (guard > used * 30 && quota[0] < caps[0]!) {
      quota[0]++;
      rest--;
    }
  }

  const out: { x: number; y: number; z: number }[] = [];
  const spare: { k: number; o: Cand[] }[] = [];
  let carry = 0;
  for (let k = 0; k < used; k++) {
    const want = Math.min(caps[k]!, quota[k]! + carry);
    const { picked, rest: unused, short } = choose(layers[k]!, want, rng);
    carry = quota[k]! + carry - want + short;
    for (const c of picked) out.push({ x: c.x, y: c.y, z: k });
    for (const o of unused) spare.push({ k, o });
  }
  // 只差 1 块、又没有中轴上的空位：拿掉一块中轴上的牌，换成一对（保持左右对称）
  if (carry === 1 && !spare.some((s) => s.o.length === 1)) {
    const pair = spare.find((s) => s.o.length === 2);
    let single = -1;
    for (let i = out.length - 1; i >= 0 && single < 0; i--)
      if (out[i]!.x === 6 && out[i]!.z > 0) single = i;
    for (let i = out.length - 1; i >= 0 && single < 0; i--) if (out[i]!.x === 6) single = i;
    if (pair && single >= 0) {
      out.splice(single, 1);
      for (const c of pair.o.splice(0)) out.push({ x: c.x, y: c.y, z: pair.k });
      carry = 0;
    }
  }
  // 还差的：先补整对，再补单块（宁可稍微不对称，也要凑够数）
  for (const pass of [0, 1]) {
    for (const s of spare) {
      if (carry <= 0) break;
      if (pass === 0 && s.o.length > carry) continue;
      while (s.o.length && carry > 0) {
        const c = s.o.pop()!;
        out.push({ x: c.x, y: c.y, z: s.k });
        carry--;
      }
    }
  }
  return { tiles: out, spill: rest + carry };
}

// ───────────────────────── 参数 ─────────────────────────

export interface StageParams {
  /** 总牌数（3 的倍数）。 */
  tiles: number;
  kinds: number;
  layers: number;
  /** 参考解货槽占用上限（3–6）。 */
  cap: number;
  /** 交错程度 0..1。 */
  open: number;
  /** 被压着的牌里盖布的比例。 */
  hidden: number;
  baskets: number;
  /** 每个篮子几张。 */
  basketSize: number;
  ice: number;
  locks: number;
  gold: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round3 = (v: number) => Math.max(3, Math.round(v / 3) * 3);

/** 0..1：长期难度（100 关走到原先 999 关版本的第 450 关左右，后面靠小怪和 Boss 加难）。 */
export function longOf(n: number) {
  return 0.78 * Math.min(1, (n - 1) / (MAX_STAGE - 1)) ** 0.85;
}

/** 0..1：这一关有多难（长期慢慢涨 + 10 关一个锯齿，Boss 关到顶）。 */
export function tension(n: number) {
  if (n <= 5) return 0;
  const phase = (n - 1) % 10;
  const long = longOf(n);
  const saw = phase === 9 ? 1 : phase / 14;
  return Math.min(1, 0.1 + saw * 0.5 + long * 0.3);
}

const TEACH = [
  { tiles: 24, kinds: 6, layers: 2 },
  { tiles: 27, kinds: 6, layers: 2 },
  { tiles: 30, kinds: 7, layers: 3 },
  { tiles: 36, kinds: 7, layers: 3 },
  { tiles: 42, kinds: 8, layers: 3 },
];

/**
 * 第 n 关的参数。h 是“难度档”（-5..5，0 是公式原值）：同样的公式，不同的关摆出来难度会差很多，
 * 所以每一关再用 bot 校准一个档位（见 calib.ts / tools/calibrate.ts），把通过率拉到目标附近。
 */
export function stageParams(
  n: number,
  rng: Rng = makeRng(mixSeed(n, 0xba2)),
  h = 0,
  slack = 0,
): StageParams {
  if (n <= TEACH.length) {
    return {
      ...TEACH[n - 1]!,
      cap: 3,
      open: 0.15,
      hidden: 0,
      baskets: 0,
      basketSize: 0,
      ice: 0,
      locks: 0,
      gold: 0,
    };
  }
  h += tune.ease;
  const phase = (n - 1) % 10;
  const boss = phase === 9;
  const long = longOf(n);
  const d = tension(n);
  const tiles = round3(lerp(45, 138, long) * (0.82 + (boss ? 0.36 : phase * 0.022)) * tune.tiles);
  let kinds = Math.round(lerp(8, 13.5, d) * tune.kinds + h * 0.5);
  kinds = clamp(kinds, 5, Math.min(KINDS_PER_THEME, tiles / 3));
  const layers = clamp(Math.round(lerp(3, 8, d * 0.6 + long * 0.4) + rng.range(-0.6, 0.6)), 3, 8);
  const capShift = (h >= 2 ? 1 : 0) + (h >= 4 ? 1 : 0) - (h <= -2 ? 1 : 0) - (h <= -4 ? 1 : 0);
  // slack：有小怪/Boss 的关参考解给货槽多留一格余地（它们会占格、挡牌、逼你先拿别的）
  const cap = clamp(3 + (d > 0.2 ? 1 : 0) + (d > 0.6 ? 1 : 0) + capShift + tune.cap - slack, 3, 6);
  const open = clamp((lerp(0.3, 0.6, d) + h * 0.11) * tune.open, 0.04, 0.92);
  const hidden = n < 6 ? 0 : clamp(lerp(0.12, 0.42, d) * (1 + h * 0.15) * tune.hidden, 0, 0.8);
  let baskets = 0;
  if (n >= 12) baskets = boss ? 2 : rng.weighted([5, 3, 3]);
  const basketSize = baskets ? 3 + rng.int(Math.min(6, 2 + Math.floor(tiles / 30))) : 0;
  const ice = n < 18 ? 0 : rng.next() < (boss ? 0.8 : 0.4) ? 2 + rng.int(2 + Math.floor(d * 6)) : 0;
  const locks =
    n < 25 ? 0 : rng.next() < (boss ? 0.8 : 0.35) ? 1 + rng.int(1 + Math.floor(d * 4)) : 0;
  const gold = n < 8 ? 0 : 1 + rng.int(n < 40 ? 2 : 3);
  return { tiles, kinds, layers, cap, open, hidden, baskets, basketSize, ice, locks, gold };
}

/**
 * bot 的目标通过率：前 9 关几乎一次过；之后普通关 0.88 → 0.62（一个 10 关循环里越来越难，长期再降一点），
 * 小 Boss 0.65 → 0.42，第 50 关 0.4，第 100 关 0.33（平均 3 次过）。
 */
export function targetWin(n: number) {
  if (n <= 9) return 0.95;
  const long = Math.min(1, n / MAX_STAGE);
  const phase = (n - 1) % 10;
  if (phase === 9) {
    if (n === 100) return 0.33;
    if (n === 50) return 0.4;
    return n === 10 ? 0.7 : n === 20 ? 0.6 : 0.52 - 0.1 * long;
  }
  return 0.88 - 0.02 * phase - 0.08 * long;
}

// ───────────────────────── 生成 ─────────────────────────

interface Built {
  tiles: TileDef[];
  order: number[];
  maxTray: number;
  template: string;
  layers: number;
  baskets: number;
  kinds: number;
}

/** 按参数造一局：位置 → 特殊牌 → 发牌。种类是 0..kinds-1。 */
export function build(p: StageParams, rng: Rng, teach = false): Built {
  let baskets = p.baskets;
  let inBaskets = baskets * p.basketSize;
  let onBoard = p.tiles - inBaskets;
  if (onBoard < 18) {
    baskets = 0;
    inBaskets = 0;
    onBoard = p.tiles;
  }
  const offs = teach ? OFFSETS[0]! : rng.pick(OFFSETS);
  const metric: Metric = teach ? 'round' : rng.pick(METRICS);

  // 挑模板：L 层放得下，而且底层能铺满的优先
  const fit = TEMPLATES.map((t) => {
    const mask = maskOf(t.rows);
    let cap = 0;
    for (let k = 0; k < p.layers; k++) cap += candidates(mask, k, offs, metric, true).length;
    const base = candidates(mask, 0, offs, metric, true).length;
    return { t, mask, cap, base };
  });
  let pool = fit.filter((f) => f.cap >= onBoard * 1.2 && f.base * 1.4 <= onBoard);
  if (!pool.length) pool = fit.filter((f) => f.cap >= onBoard);
  if (!pool.length) {
    // 都放不下：挑最能装的几个（layout 会自己加层、放宽边缘）
    pool = fit
      .slice()
      .sort((a, b) => b.cap - a.cap)
      .slice(0, 4);
  } else if (pool.length > 8 && pool.some((f) => f.base * 1.4 > onBoard)) {
    // 底层铺不满的情况下，挑底层小的（图案更完整）
    pool = pool.sort((a, b) => a.base - b.base).slice(0, 8);
  }
  const tpl = rng.pick(pool);
  const lay = layout(tpl.mask, onBoard, p.layers, offs, metric, rng);
  let pos = lay.tiles;
  // 棋盘实在放不下的进篮子；没有篮子就去掉零头
  let spill = lay.spill;
  if (spill > 0 && baskets === 0) {
    const drop = ((pos.length % 3) + 3) % 3;
    pos.sort((a, b) => a.z - b.z);
    pos = pos.slice(0, pos.length - drop);
    spill = 0;
  }
  pos.sort((a, b) => a.z - b.z || a.y - b.y || a.x - b.x);
  // 压紧层号（中间可能有空层）
  const zs = [...new Set(pos.map((q) => q.z))].sort((a, b) => a - b);
  for (const q of pos) q.z = zs.indexOf(q.z);

  const tiles: TileDef[] = pos.map((q, id) => ({
    id,
    kind: 0,
    x: q.x,
    y: q.y,
    z: q.z,
    basket: -1,
  }));
  let total = tiles.length + inBaskets + spill;
  total -= total % 3;
  const stackN = total - tiles.length;
  if (baskets > 0) {
    for (let i = 0; i < stackN; i++) {
      const b = i % baskets;
      tiles.push({ id: tiles.length, kind: 0, x: 0, y: 0, z: Math.floor(i / baskets), basket: b });
    }
  }

  // 特殊牌
  const board = tiles.filter((t) => t.basket < 0);
  const { above } = buildLinks(tiles, (i) => tiles[i]!.basket >= 0);
  for (const t of board) if (above[t.id]!.length > 0 && rng.next() < p.hidden) t.hidden = true;
  const free = board.slice();
  const take = (count: number, ok: (t: TileDef) => boolean) => {
    const got: TileDef[] = [];
    for (let guard = 0; got.length < count && guard < 400 && free.length; guard++) {
      const at = rng.int(free.length);
      if (!ok(free[at]!)) continue;
      got.push(free.splice(at, 1)[0]!);
    }
    return got;
  };
  for (const t of take(p.ice, () => true)) t.ice = true;
  for (const t of take(p.locks, (u) => above[u.id]!.length > 0)) t.lock = 1 + rng.int(3);

  // 发牌
  const G = tiles.length / 3;
  const K = Math.min(p.kinds, G);
  const need = Array.from({ length: K }, (_, k) => 3 * (Math.floor(G / K) + (k < G % K ? 1 : 0)));
  const input: DealTile[] = tiles.map((t) => ({
    id: t.id,
    x: t.x,
    y: t.y,
    z: t.z,
    basket: t.basket,
    lock: t.lock ?? 0,
    fixed: -1,
  }));
  const res = deal(input, { need, cap: p.cap, open: p.open, rng, fixLocks: true });
  if (!res) throw new Error('bazaar: deal failed');
  for (const t of tiles) t.kind = res.kind.get(t.id)!;
  for (const [id, lock] of res.locks) {
    if (lock > 0) tiles[id]!.lock = lock;
    else delete tiles[id]!.lock;
  }
  // 金牌
  for (let i = 0; i < p.gold; i++) tiles[rng.int(tiles.length)]!.gold = true;

  return {
    tiles,
    order: res.order,
    maxTray: res.peak,
    template: tpl.t.name,
    layers: zs.length,
    baskets,
    kinds: K,
  };
}

/** 第 n 关校准好的 [难度档, 变体号]。 */
export function calibOf(n: number): [h: number, variant: number] {
  const c = CALIB[n - 1] ?? CALIB_ZERO;
  return [Math.floor(c / CALIB_VARIANTS) - CALIB_H, c % CALIB_VARIANTS];
}

/** 第 n 关。只看 n（和 tune）。code 给校准工具试别的档位用，平时不传。 */
export function makeStage(n: number, code?: number): StageDef {
  const c = code ?? CALIB[n - 1] ?? CALIB_ZERO;
  const h = Math.floor(c / CALIB_VARIANTS) - CALIB_H;
  const rng = makeRng(mixSeed(n, 0xba2 + (c % CALIB_VARIANTS) * 7919));
  const sc = scriptOf(n, makeRng(mixSeed(n, 0x5c12)));
  // 会占格、挡牌的东西（猴子、老鼠、山羊、铁链、Boss）才给余地；乌鸦、假货、鞭炮只是看不见
  const busy =
    sc.foes.filter((f) => f.kind !== 'kauwa').length + (sc.villain ? 1 : 0) + (sc.chains ? 1 : 0);
  const p = stageParams(n, rng, h, n <= 5 ? 0 : busy >= 3 ? 2 : busy > 0 ? 1 : 0);
  const b = build(p, rng, n <= TEACH.length);
  const theme = themeOf(n);
  // 这一关用主题 16 种里的哪几种：按关卡号轮着来，画面不会老是那几张
  const all = kindIds(theme);
  const pickRng = makeRng(mixSeed(n, 0x71d));
  for (let i = all.length - 1; i > 0; i--) {
    const j = pickRng.int(i + 1);
    [all[i], all[j]] = [all[j]!, all[i]!];
  }
  const base: StageDef = {
    n,
    boss: n % 10 === 0,
    theme,
    kinds: all.slice(0, b.kinds),
    template: b.template,
    layers: b.layers,
    baskets: b.baskets,
    tiles: b.tiles,
    order: b.order,
    maxTray: b.maxTray,
    chapter: chapterOf(n),
  };
  // 放小怪、陷阱、Boss；带着它们把参考解走一遍，走不通就换一套摆法（最后退回不放）
  for (let salt = 0; salt < SCRIPT_TRIES * 2; salt++) {
    // 前一半照剧本放，后一半减量（每种小怪最多一只、陷阱减半）
    const lite = salt >= SCRIPT_TRIES;
    const rr = makeRng(mixSeed(n * 31 + salt, 0x5c41 + (c % CALIB_VARIANTS)));
    const st = decorate(base, rr, salt, lite);
    if (refCheck(st)) return st;
  }
  return { ...base, tiles: base.tiles.map((t) => ({ ...t })), fseed: mixSeed(n, 0xf0e5) };
}

const SCRIPT_TRIES = 12;

/** 照着 foes.ts 的剧本给一关加小怪、陷阱、Boss。不改原来的牌（复制一份）。 */
export function decorate(base: StageDef, rng: Rng, salt = 0, lite = false): StageDef {
  const n = base.n;
  const sc = scriptOf(n, makeRng(mixSeed(n, 0x5c12)));
  if (lite) {
    for (const f of sc.foes) f.count = Math.min(1, f.count);
    sc.nakli >>= 1;
    sc.chains >>= 1;
    sc.fuses >>= 1;
  }
  const tiles = base.tiles.map((t) => ({ ...t }));
  const st: StageDef = { ...base, tiles, fseed: mixSeed(n * 131 + salt, 0xf0e5) };
  if (n <= 5) return st;
  const order = base.order;
  const rank = new Map<number, number>();
  order.forEach((id, i) => rank.set(id, i));
  const board = tiles.filter((t) => t.basket < 0);
  const { above } = buildLinks(tiles, (i) => tiles[i]!.basket >= 0);
  const plain = (t: TileDef) => !t.ice && !t.lock && t.fake === undefined && !t.chain && !t.fuse;
  const freeAtStart = board.filter((t) => above[t.id]!.length === 0);
  const K = base.kinds.length;
  const pool = lootPool(n);
  const drop = () => (rng.next() < 0.75 ? rng.pick(pool) : null);

  // 假货：冒充另一种
  const fakes = board.filter(plain);
  for (let i = 0; i < sc.nakli && fakes.length; i++) {
    const t = fakes.splice(rng.int(fakes.length), 1)[0]!;
    t.fake = (t.kind + 1 + rng.int(K - 1)) % K;
  }
  // 铁链：参考解里挨着拿的两块拴在一起（拿一块另一块跟来，和参考解完全一样）
  for (let i = 0, tries = 0; i < sc.chains && tries < 60; tries++) {
    const at = rng.int(Math.max(1, order.length - 1));
    const a = tiles[order[at]!]!;
    const b = tiles[order[at + 1] ?? -1];
    if (!b || a.basket >= 0 || b.basket >= 0 || !plain(a) || !plain(b) || a.kind === b.kind)
      continue;
    a.chain = b.id;
    b.chain = a.id;
    i++;
  }
  // 鞭炮
  const fusable = board.filter((t) => plain(t) && above[t.id]!.length > 0);
  for (let i = 0; i < sc.fuses && fusable.length; i++) {
    const t = fusable.splice(rng.int(fusable.length), 1)[0]!;
    t.fuse = base.chapter === 2 ? 6 : 7;
  }
  // 小怪
  const foes: FoeDef[] = [];
  const taken = new Set<number>();
  const late = (t: TileDef) => rank.get(t.id) ?? 0;
  let goats = 0;
  for (const { kind, count } of sc.foes) {
    for (let k = 0; k < count; k++) {
      if (kind === 'bandar') {
        const c = freeAtStart.filter((t) => !taken.has(t.id));
        if (!c.length) break;
        const t = rng.pick(c);
        taken.add(t.id);
        foes.push({ kind, on: t.id, life: 3, drop: drop() });
      } else if (kind === 'kauwa') {
        foes.push({ kind, every: base.chapter === 2 ? 6 : 7, life: 3 + rng.int(2), drop: drop() });
      } else if (kind === 'chuha') {
        foes.push({
          kind,
          every: (base.chapter === 2 ? 8 : 10) + k * 3,
          stay: 6,
          life: 3,
          drop: drop(),
        });
      } else goats++;
    }
  }
  if (foes.length) st.foes = foes;
  if (sc.villain) {
    st.villain = sc.villain;
    const gift = bossLoot(n);
    if (gift.length) st.gift = gift;
  }
  // 山羊最后放：挨个试“参考解里拿得晚的”两块挨着的牌，挑第一处放了以后参考解还走得通的
  for (let k = 0; k < goats; k++) {
    const pairs: [TileDef, TileDef][] = [];
    for (const a of freeAtStart)
      for (const b of freeAtStart)
        if (
          a.id < b.id &&
          !taken.has(a.id) &&
          !taken.has(b.id) &&
          a.z === b.z &&
          Math.abs(a.y - b.y) <= 1 &&
          Math.abs(a.x - b.x) === 2
        )
          pairs.push([a, b]);
    pairs.sort((p, q) => Math.min(late(q[0]), late(q[1])) - Math.min(late(p[0]), late(p[1])));
    const life = 2 + (n >= 60 ? 1 : 0);
    const d = drop();
    for (const [a, b] of pairs.slice(0, 8)) {
      const goat: FoeDef = { kind: 'bakri', on: a.id, on2: b.id, life, drop: d };
      const trial = { ...st, foes: [...(st.foes ?? []), goat] };
      if (!refCheck(trial)) continue;
      st.foes = trial.foes;
      taken.add(a.id);
      taken.add(b.id);
      break;
    }
  }
  return st;
}

/**
 * 带着小怪和 Boss 把参考解走一遍：该赶的猴子赶走、货槽快满时先赶老鼠、冰块多点一下。
 * 下一块被锁着或被山羊趴着时，允许先拿参考解里往后最多 LOOKAHEAD 块中能拿的那块。
 * 走完清空就说明这一关（从开局起）一定有解。
 */
export function refCheck(st: StageDef): boolean {
  const g = new Bazaar(st);
  const queue = st.order.slice();
  for (let guard = st.tiles.length * 4 + 40; g.state === 'play' && guard > 0; guard--) {
    while (queue.length && !['board', 'tokri', 'thela'].includes(g.tile(queue[0]!).where))
      queue.shift();
    if (!queue.length) break;
    const mouse = g.foes.find((f) => f.kind === 'chuha' && f.state === 'here');
    if (mouse && g.trayUsed >= TRAY_CAP - 2) {
      g.shoo(mouse.uid);
      continue;
    }
    const head = queue[0]!;
    const sit = g.sitter(head);
    if (sit && g.canShoo(sit.uid)) {
      g.shoo(sit.uid);
      continue;
    }
    let pick = -1;
    for (let j = 0; j < Math.min(queue.length, LOOKAHEAD + 1); j++) {
      const id = queue[j]!;
      if (['board', 'tokri', 'thela'].includes(g.tile(id).where) && g.canTake(id)) {
        pick = j;
        break;
      }
    }
    if (pick < 0) {
      // 前面几块都拿不了：有能赶的小怪就赶一只（等锁和山羊），没有就拿参考解里更后面的
      const any = g.foes.find((f) => g.canShoo(f.uid));
      if (any) {
        g.shoo(any.uid);
        continue;
      }
      pick = queue.findIndex((id) => g.canTake(id));
      if (pick < 0) return false;
    }
    const id = queue[pick]!;
    g.take(id);
  }
  return g.state === 'won';
}
const LOOKAHEAD = 6;

/** 第 attempt 次打第 n 关时的随机种子（洗牌道具用；每次重试不一样，但可复现）。 */
export function stageSeed(n: number, attempt: number) {
  return mixSeed(n * 7919 + 13, attempt);
}

// ───────────────────────── 无尽模式：Mela Rush ─────────────────────────

/** 第 wave 波的参数：一波比一波大、种类多、交错紧。 */
export function waveParams(wave: number, rng: Rng): StageParams {
  const d = Math.min(1, wave / 12);
  const tiles = round3(lerp(27, 84, Math.min(1, wave / 10)));
  return {
    tiles,
    kinds: clamp(Math.round(lerp(6, 15, d)), 5, tiles / 3),
    layers: clamp(Math.round(lerp(2.6, 7, d)), 2, 8),
    cap: clamp(3 + (wave >= 2 ? 1 : 0) + (wave >= 6 ? 1 : 0), 3, 5),
    open: lerp(0.2, 0.7, d),
    hidden: wave < 1 ? 0 : lerp(0.1, 0.4, d),
    baskets: wave >= 3 ? rng.int(3) : 0,
    basketSize: 3 + rng.int(3),
    ice: wave >= 4 ? rng.int(4) : 0,
    locks: wave >= 5 ? rng.int(3) : 0,
    gold: 1 + rng.int(3),
  };
}

/**
 * 无尽模式的第 wave 波（wave 从 0 起）。同一个 seed 的每一波都固定——好友对战两边拿到的牌完全一样。
 * kinds 始终是整套主题的 16 种（tile.kind 直接是 0..15），这样补波时牌面 id 不变。
 */
export function refill(seed: number, wave: number): StageDef {
  const rng = makeRng(mixSeed(seed, 0xe9d1e55 + wave));
  const theme = THEMES[mixSeed(seed, 0x7e3e) % THEMES.length]!;
  const p = waveParams(wave, rng);
  const b = build(p, rng);
  // 每局固定一个“种类顺序”，前几波只用其中前几种
  const perm = Array.from({ length: KINDS_PER_THEME }, (_, i) => i);
  const permRng = makeRng(mixSeed(seed, 0x9e2f));
  for (let i = perm.length - 1; i > 0; i--) {
    const j = permRng.int(i + 1);
    [perm[i], perm[j]] = [perm[j]!, perm[i]!];
  }
  for (const t of b.tiles) t.kind = perm[t.kind]!;
  return {
    n: 0,
    boss: false,
    theme,
    kinds: kindIds(theme),
    template: b.template,
    layers: b.layers,
    baskets: b.baskets,
    tiles: b.tiles,
    order: b.order,
    maxTray: b.maxTray,
    endless: { seed, wave },
  };
}

/** 无尽模式的开局（第 0 波）。 */
export function makeEndless(seed: number): StageDef {
  return refill(seed, 0);
}

/** 开一局 Mela Rush：清空一波自动补下一波，货槽满了结束。 */
export function startEndless(seed: number): Bazaar {
  return new Bazaar(makeEndless(seed), { seed, refill: (wave) => refill(seed, wave) });
}
