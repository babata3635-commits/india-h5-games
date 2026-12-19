/**
 * 关卡生成器（只在 tools/gen-levels.ts 和测试里用，不进游戏包）。
 * 先在棋盘上长一棵从灯座出发的生成树当作解，再把各组随机转乱。
 */
import { describe, formatRows, key, litFrom, rotate, type LevelData } from './grid';

export function makeRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface GenSpec {
  id: number;
  rows: number;
  cols: number;
  /** 0 = 长走廊，1 = 分叉很多（油灯更多） */
  branchy: number;
  /** 钉死的格子数 */
  locked?: number;
  /** 连体砖组数（每组 2 格） */
  links?: number;
  /** 被转乱的组的比例 */
  scramble?: number;
  /** 空格：'#' 的位置没有砖 */
  holes?: string[];
  /** 步数余量 = ceil(par × slack[0]) + slack[1] */
  slack: [number, number];
  tutorial?: string;
}

const DR = [-1, 0, 1, 0];
const DC = [0, 1, 0, -1];

function attempt(spec: GenSpec, seed: number): LevelData | null {
  const rnd = makeRng(seed);
  const pick = <T>(list: T[]) => list[Math.floor(rnd() * list.length)]!;
  const { rows, cols } = spec;
  const open = (r: number, c: number) =>
    r >= 0 && c >= 0 && r < rows && c < cols && spec.holes?.[r]?.[c] !== '#';
  const all: Array<[number, number]> = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (open(r, c)) all.push([r, c]);

  // 灯座尽量靠中间
  const mid = all
    .map(([r, c]) => ({ r, c, d: Math.abs(r - (rows - 1) / 2) + Math.abs(c - (cols - 1) / 2) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 4);
  const src = pick(mid);

  // 生成树（growing tree）
  const sol = Array.from({ length: rows }, () => Array<number>(cols).fill(0));
  const seen = new Set<number>([key(src.r, src.c)]);
  const active: Array<[number, number]> = [[src.r, src.c]];
  while (active.length) {
    const i = rnd() < spec.branchy ? Math.floor(rnd() * active.length) : active.length - 1;
    const [r, c] = active[i]!;
    const dirs = [0, 1, 2, 3].filter((d) => {
      const nr = r + DR[d]!;
      const nc = c + DC[d]!;
      return open(nr, nc) && !seen.has(key(nr, nc));
    });
    if (!dirs.length) {
      active.splice(i, 1);
      continue;
    }
    const d = pick(dirs);
    const nr = r + DR[d]!;
    const nc = c + DC[d]!;
    sol[r]![c]! |= 1 << d;
    sol[nr]![nc]! |= 1 << ((d + 2) & 3);
    seen.add(key(nr, nc));
    active.push([nr, nc]);
  }
  if (seen.size !== all.length) return null; // 空格把棋盘分成了两块

  const kinds = all.map(([r, c]) => describe(sol[r]![c]!)!.kind);
  const leaves = kinds.filter((k) => k === 'end').length;
  const crosses = kinds.filter((k) => k === 'cross').length;
  if (crosses > 1) return null;
  if (leaves < Math.max(3, Math.round(all.length * 0.22))) return null;
  if (leaves > Math.round(all.length * 0.42)) return null;
  if (describe(sol[src.r]![src.c]!)!.kind === 'end') return null;

  const isSrc = (r: number, c: number) => r === src.r && c === src.c;
  const pool = all.filter(([r, c]) => !isSrc(r, c) && describe(sol[r]![c]!)!.kind !== 'cross');
  const take = () => pool.splice(Math.floor(rnd() * pool.length), 1)[0];

  // 连体砖：两格不相邻，离得不要太远
  const links: Array<Array<[number, number]>> = [];
  for (let i = 0; i < (spec.links ?? 0); i++) {
    const a = take();
    if (!a) return null;
    const cands = pool.filter(([r, c]) => {
      const d = Math.abs(r - a[0]) + Math.abs(c - a[1]);
      return d >= 2 && d <= 4;
    });
    if (!cands.length) return null;
    const b = pick(cands);
    pool.splice(pool.indexOf(b), 1);
    links.push([a, b]);
  }
  // 钉死的砖：偏向三通和弯头，信息量大
  const locked: Array<[number, number]> = [];
  for (let i = 0; i < (spec.locked ?? 0); i++) {
    const strong = pool.filter(([r, c]) => describe(sol[r]![c]!)!.kind !== 'end');
    const p = strong.length && rnd() < 0.8 ? pick(strong) : pick(pool);
    if (!p) return null;
    pool.splice(pool.indexOf(p), 1);
    locked.push(p);
  }

  // 转乱
  const start = sol.map((row) => [...row]);
  const groups: Array<Array<[number, number]>> = [
    ...links,
    ...pool.map((p) => [p]),
    [[src.r, src.c] as [number, number]],
  ];
  let par = 0;
  for (const g of groups) {
    if (rnd() > (spec.scramble ?? 1)) continue;
    const n = 1 + Math.floor(rnd() * 3);
    for (const [r, c] of g) start[r]![c] = rotate(start[r]![c]!, n);
    // 要转回去的最少次数（直线转两次等于没转）
    let need = 0;
    while (need < 4 && !g.every(([r, c]) => rotate(start[r]![c]!, need) === sol[r]![c])) need++;
    par += need;
  }
  const minPar = Math.round(all.length * (spec.scramble ?? 1) * 0.9);
  if (par < Math.max(2, minPar)) return null;
  // 开局不能已经亮了一大片
  if (litFrom(start, src).size > Math.max(2, all.length * 0.35)) return null;
  // 连体砖必须真的要转，不然等于没有
  for (const g of links) if (g.every(([r, c]) => start[r]![c] === sol[r]![c])) return null;

  const slack = Math.ceil(par * spec.slack[0]) + spec.slack[1];
  const sortPos = (list: Array<[number, number]>) =>
    [...list].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return {
    id: spec.id,
    rows,
    cols,
    start: formatRows(start),
    solution: formatRows(sol),
    source: [src.r, src.c],
    locked: sortPos(locked),
    links: links.map(sortPos),
    taps: par + slack,
    par,
    stars: [par + Math.floor(slack * 0.25), par + Math.floor(slack * 0.6)],
    ...(spec.tutorial ? { tutorial: spec.tutorial } : {}),
  };
}

export function generate(spec: GenSpec, baseSeed = 2026): LevelData {
  for (let i = 0; i < 5000; i++) {
    const lv = attempt(spec, baseSeed * 1000 + spec.id * 7919 + i);
    if (lv) return lv;
  }
  throw new Error(`level ${spec.id}: no layout satisfies the spec`);
}
