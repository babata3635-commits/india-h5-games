/**
 * 地图生成：按关卡参数和种子生成方格地图（纯逻辑，不依赖 Phaser）。
 *
 * 坐标：格子 (x, y)，x 向右、y 向下，下标 cell = y * w + x；格子中心是 (x + 0.5, y + 0.5)。
 * 整张图按最终大小一次生成，游戏里只开放中间的一块（phases 里的 rect），随天数一圈圈变大。
 * 人家 / 目的地（plots）连同“第几天出现”一起定好：还没出现的地基格也不能修路（画面可以插个木桩）。
 *
 * 可解性（生成时就验证，验证不过换种子重来）：
 *  - 每户人家出现那天，在当时开放的范围内，沿可修路的格子（过河靠桥）能走到一处已有的同色目的地；
 *  - 每处目的地出现那天，同样能连到一户已有的同色人家；
 *  - 需要过河时，开局 / 扩张当天发的桥够用（bridgeGrants）。
 */
import { MinHeap, Rng, mixSeed } from './rng';
import type { StageParams } from './stage';

export const GRASS = 0;
export const TREE = 1;
export const HILL = 2;
export const ROCK = 3;
export const POND = 4;
export const RIVER = 5;

/** 4 个方向：0 上(北) 1 右(东) 2 下(南) 3 左(西)。门朝向用它。 */
export const DX4 = [0, 1, 0, -1] as const;
export const DY4 = [-1, 0, 1, 0] as const;
/** 8 个方向，从上开始顺时针。 */
export const DX8 = [0, 1, 1, 1, 0, -1, -1, -1] as const;
export const DY8 = [-1, -1, 0, 1, 1, 1, 0, -1] as const;

/** 桥最多跨几格河。 */
export const BRIDGE_MAX = 3;

export interface Rect {
  x0: number;
  y0: number;
  /** 含。 */
  x1: number;
  y1: number;
}
export interface Phase {
  day: number;
  rect: Rect;
}
export interface Plot {
  kind: 'house' | 'site';
  color: number;
  cell: number;
  /** 门朝哪边（DX4 / DY4 的下标）；门口格 = cell 往那边一格。 */
  dir: number;
  day: number;
}
export interface GameMap {
  w: number;
  h: number;
  terrain: number[];
  plots: Plot[];
  phases: Phase[];
  /** 哪天发几座桥（第 1 天 = 开局）。 */
  bridgeGrants: { day: number; n: number }[];
  /** 季风会淹的格（河两侧一格的陆地）：1 = 会淹。 */
  flood: number[];
}

export const isLand = (t: number) => t === GRASS || t === HILL;
export const inRect = (r: Rect, x: number, y: number) =>
  x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;

export function doorOf(w: number, cell: number, dir: number) {
  return cell + DX4[dir]! + DY4[dir]! * w;
}

export function rectAt(phases: Phase[], day: number): Rect {
  let r = phases[0]!.rect;
  for (const p of phases) if (p.day <= day) r = p.rect;
  return r;
}

/**
 * 陆地连通块（8 向；斜着走时，两个正交邻格不能都堵着）。
 * open[cell] = 1 表示能修路。返回每格的块号（不通的是 -1）和块数。
 */
export function components(w: number, h: number, rect: Rect, open: Uint8Array | number[]) {
  const comp = new Int16Array(w * h).fill(-1);
  let count = 0;
  const stack: number[] = [];
  for (let y = rect.y0; y <= rect.y1; y++) {
    for (let x = rect.x0; x <= rect.x1; x++) {
      const start = y * w + x;
      if (!open[start] || comp[start] !== -1) continue;
      comp[start] = count;
      stack.push(start);
      while (stack.length) {
        const c = stack.pop()!;
        const cx = c % w;
        const cy = (c - cx) / w;
        for (let d = 0; d < 8; d++) {
          const nx = cx + DX8[d]!;
          const ny = cy + DY8[d]!;
          if (!inRect(rect, nx, ny)) continue;
          const nc = ny * w + nx;
          if (!open[nc] || comp[nc] !== -1) continue;
          if (d & 1 && !open[cy * w + nx] && !open[ny * w + cx]) continue;
          comp[nc] = count;
          stack.push(nc);
        }
      }
      count++;
    }
  }
  return { comp, count };
}

/**
 * 从 from（陆地格）朝 dir 方向架桥：跨 1–3 格河，落在对岸的陆地格上。
 * 返回被桥占的河格和对岸落脚格；不成立返回 null。open 是“能当桥头的格”。
 */
export function bridgeSpan(
  w: number,
  h: number,
  terrain: number[],
  rect: Rect,
  from: number,
  dir: number,
): { cells: number[]; to: number } | null {
  const fx = from % w;
  const fy = (from - fx) / w;
  if (!inRect(rect, fx, fy) || terrain[from] === RIVER) return null;
  const cells: number[] = [];
  for (let k = 1; k <= BRIDGE_MAX + 1; k++) {
    const x = fx + DX4[dir]! * k;
    const y = fy + DY4[dir]! * k;
    if (x < 0 || y < 0 || x >= w || y >= h || !inRect(rect, x, y)) return null;
    const c = y * w + x;
    if (terrain[c] === RIVER) {
      if (cells.length >= BRIDGE_MAX) return null;
      cells.push(c);
    } else {
      return cells.length ? { cells, to: c } : null;
    }
  }
  return null;
}

function phaseList(p: StageParams): Phase[] {
  const out: Phase[] = [];
  const steps = p.expandDays.length;
  for (let k = 0; k <= steps; k++) {
    // 从开局大小均匀长到最终大小
    const t = steps === 0 ? 1 : k / steps;
    const pw =
      k === steps ? p.w : Math.min(p.w, p.startW + 2 * Math.round(((p.w - p.startW) / 2) * t));
    const ph = k === steps ? p.h : Math.min(p.h, p.startH + Math.round((p.h - p.startH) * t));
    const x0 = Math.floor((p.w - pw) / 2);
    const y0 = Math.floor((p.h - ph) / 2);
    out.push({
      day: k === 0 ? 1 : p.expandDays[k - 1]!,
      rect: { x0, y0, x1: x0 + pw - 1, y1: y0 + ph - 1 },
    });
  }
  return out;
}

/** 河：横着（或竖着）贯穿整张图，每一列（行）只占连续的一小段，所以任何一块矩形里最多分成两岸。 */
function carveRiver(rng: Rng, p: StageParams, terrain: number[], start: Rect) {
  const { w, h } = p;
  const horiz = rng.next() < 0.65;
  const len = horiz ? w : h;
  const lo = (horiz ? start.y0 : start.x0) + 3;
  const hi = (horiz ? start.y1 : start.x1) - 3;
  const min = horiz ? 2 : 2;
  const max = (horiz ? h : w) - 3;
  let at = lo + rng.int(Math.max(1, hi - lo + 1));
  let straight = 2;
  const put = (i: number, v: number) => {
    const c = horiz ? v * w + i : i * w + v;
    terrain[c] = RIVER;
  };
  for (let i = 0; i < len; i++) {
    put(i, at);
    let stepped = false;
    if (straight <= 0 && rng.next() < 0.4) {
      const d = rng.next() < 0.5 ? -1 : 1;
      const next = at + d;
      // 在开局范围那一段不要拐出可见区太远
      if (next >= min && next <= max && next >= lo - 2 && next <= hi + 2) {
        at = next;
        put(i, at);
        straight = 1 + rng.int(3);
        stepped = true;
      }
    }
    if (!stepped) {
      straight--;
      if (p.riverWide && rng.next() < 0.35 && at + 1 <= max) put(i, at + 1);
    }
  }
}

export function floodZone(w: number, h: number, terrain: number[]): number[] {
  const flood = new Array<number>(w * h).fill(0);
  for (let c = 0; c < w * h; c++) {
    if (terrain[c] !== RIVER) continue;
    const x = c % w;
    const y = (c - x) / w;
    for (let d = 0; d < 8; d++) {
      const nx = x + DX8[d]!;
      const ny = y + DY8[d]!;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nc = ny * w + nx;
      if (terrain[nc] !== RIVER) flood[nc] = 1;
    }
  }
  return flood;
}

/** 从一批起点出发的“修路距离”：陆地 1 格算 1（斜着 1.4），河 1 格算 2（只能直着过）。 */
function landDist(
  w: number,
  h: number,
  terrain: number[],
  rect: Rect,
  taken: Uint8Array,
  from: number[],
): Float64Array {
  const dist = new Float64Array(w * h).fill(Infinity);
  const heap = new MinHeap();
  for (const c of from) {
    dist[c] = 0;
    heap.push(0, c);
  }
  while (heap.size) {
    const c = heap.pop();
    const dc = heap.topKey;
    if (dc > dist[c]!) continue;
    const cx = c % w;
    const cy = (c - cx) / w;
    const onRiver = terrain[c] === RIVER;
    for (let d = 0; d < 8; d++) {
      const nx = cx + DX8[d]!;
      const ny = cy + DY8[d]!;
      if (!inRect(rect, nx, ny)) continue;
      const nc = ny * w + nx;
      const t = terrain[nc]!;
      const river = t === RIVER;
      if (!river && (!isLand(t) || taken[nc])) continue;
      if ((river || onRiver) && d & 1) continue;
      const nd = dc + (river ? 2 : d & 1 ? 1.4 : 1);
      if (nd < dist[nc]!) {
        dist[nc] = nd;
        heap.push(nd, nc);
      }
    }
  }
  return dist;
}

interface Check {
  ok: boolean;
  /** 每个阶段需要几座桥。 */
  bridges: number[];
}

/** 验证可解，并算出每个阶段要几座桥。 */
export function checkMap(map: Pick<GameMap, 'w' | 'h' | 'terrain' | 'plots' | 'phases'>): Check {
  const { w, h, terrain, plots, phases } = map;
  const open = new Uint8Array(w * h);
  for (let c = 0; c < w * h; c++) open[c] = isLand(terrain[c]!) ? 1 : 0;
  for (const p of plots) open[p.cell] = 0;
  const bridges: number[] = [];
  for (let pi = 0; pi < phases.length; pi++) {
    const ph = phases[pi]!;
    const until = pi + 1 < phases.length ? phases[pi + 1]!.day : Infinity;
    const { comp, count } = components(w, h, ph.rect, open);
    // 块与块之间能架桥的地方
    const adj: Set<number>[] = Array.from({ length: count }, () => new Set<number>());
    for (let y = ph.rect.y0; y <= ph.rect.y1; y++) {
      for (let x = ph.rect.x0; x <= ph.rect.x1; x++) {
        const c = y * w + x;
        if (comp[c]! < 0) continue;
        for (const dir of [1, 2]) {
          const span = bridgeSpan(w, h, terrain, ph.rect, c, dir);
          if (!span || comp[span.to]! < 0 || comp[span.to] === comp[c]) continue;
          adj[comp[c]!]!.add(comp[span.to]!);
          adj[comp[span.to]!]!.add(comp[c]!);
        }
      }
    }
    const used = new Set<string>();
    for (const p of plots) {
      if (p.day >= until) continue;
      if (p.day < ph.day && pi > 0) continue;
      const door = doorOf(w, p.cell, p.dir);
      const dx = door % w;
      const dy = (door - dx) / w;
      if (!inRect(ph.rect, dx, dy) || comp[door]! < 0) return { ok: false, bridges };
      const px = p.cell % w;
      if (!inRect(ph.rect, px, (p.cell - px) / w)) return { ok: false, bridges };
      const want = p.kind === 'house' ? 'site' : 'house';
      const goals = new Set<number>();
      for (const q of plots) {
        if (q.kind !== want || q.color !== p.color || q.day > p.day) continue;
        const qd = doorOf(w, q.cell, q.dir);
        if (comp[qd]! >= 0) goals.add(comp[qd]!);
      }
      // 在“块图”上找最少过几次河
      const startComp = comp[door]!;
      const prev = new Map<number, number>([[startComp, -1]]);
      const queue = [startComp];
      let hit = -1;
      while (queue.length) {
        const u = queue.shift()!;
        if (goals.has(u)) {
          hit = u;
          break;
        }
        for (const v of adj[u]!) {
          if (prev.has(v)) continue;
          prev.set(v, u);
          queue.push(v);
        }
      }
      if (hit < 0) return { ok: false, bridges };
      for (let u = hit; prev.get(u)! >= 0; u = prev.get(u)!) {
        const v = prev.get(u)!;
        used.add(u < v ? `${u}:${v}` : `${v}:${u}`);
      }
    }
    bridges.push(used.size);
  }
  return { ok: true, bridges };
}

function tryGenerate(p: StageParams, attempt: number): GameMap | null {
  const rng = new Rng(mixSeed(p.seed, attempt));
  const { w, h } = p;
  const size = w * h;
  const terrain = new Array<number>(size).fill(GRASS);
  const phases = phaseList(p);
  const start = phases[0]!.rect;
  const full: Rect = { x0: 0, y0: 0, x1: w - 1, y1: h - 1 };
  const rects = [...phases.map((ph) => ph.rect), full];

  if (p.river) carveRiver(rng, p, terrain, start);

  const open = new Uint8Array(size);
  const refreshOpen = () => {
    for (let c = 0; c < size; c++) open[c] = isLand(terrain[c]!) ? 1 : 0;
  };
  refreshOpen();
  const counts = () => rects.map((r) => components(w, h, r, open).count);
  let base = counts();
  const noWorse = () => {
    const now = counts();
    return now.every((n, i) => n <= base[i]!);
  };

  // 障碍：一片一片放，放了会把陆地隔断的那片不要。后几次重试少放一些。
  const thin = attempt < 12 ? 1 : attempt < 24 ? 0.5 : 0;
  const scale = (size / (9 * 13)) * thin;
  const blob = (kind: number, n: number) => {
    const cells: number[] = [];
    let c = rng.int(size);
    for (let i = 0; i < n * 3 && cells.length < n; i++) {
      if (terrain[c] === GRASS && !cells.includes(c)) cells.push(c);
      const d = rng.int(4);
      const x = (c % w) + DX4[d]!;
      const y = Math.floor(c / w) + DY4[d]!;
      if (x >= 0 && y >= 0 && x < w && y < h) c = y * w + x;
    }
    if (!cells.length) return;
    for (const k of cells) terrain[k] = kind;
    if (kind === HILL) return;
    for (const k of cells) open[k] = 0;
    if (!noWorse()) {
      for (const k of cells) {
        terrain[k] = GRASS;
        open[k] = 1;
      }
    }
  };
  for (let i = 0; i < Math.round(p.hills * scale); i++) blob(HILL, 3 + rng.int(6));
  for (let i = 0; i < Math.round(p.trees * scale); i++) blob(TREE, 2 + rng.int(5));
  for (let i = 0; i < Math.round(p.rocks * scale); i++) {
    blob(rng.next() < 0.5 ? ROCK : POND, 1 + rng.int(3));
  }
  refreshOpen();
  base = counts();

  const flood = p.river ? floodZone(w, h, terrain) : new Array<number>(size).fill(0);
  const avoidFlood = p.monsoonFirst > 0;

  // 人家和目的地
  const plots: Plot[] = [];
  const taken = new Uint8Array(size); // 建筑占的格
  const doors = new Uint8Array(size); // 门口格（不能再盖建筑）
  const cheb = (a: number, b: number) =>
    Math.max(Math.abs((a % w) - (b % w)), Math.abs(Math.floor(a / w) - Math.floor(b / w)));

  for (const item of p.plan) {
    const rect = rectAt(phases, item.day);
    const prev = rectAt(phases, item.day - 1);
    const pi = phases.findIndex((ph) => ph.rect === rect);
    const same = plots.filter((q) => q.kind === 'site' && q.color === item.color);
    const dist =
      same.length > 0
        ? landDist(
            w,
            h,
            terrain,
            rect,
            taken,
            same.map((q) => doorOf(w, q.cell, q.dir)),
          )
        : null;
    // 同色第二处目的地：别离同色人家太远
    const mine = plots.filter((q) => q.kind === 'house' && q.color === item.color);
    const fromHouses =
      item.kind === 'site' && mine.length > 0
        ? landDist(
            w,
            h,
            terrain,
            rect,
            taken,
            mine.map((q) => doorOf(w, q.cell, q.dir)),
          )
        : null;
    // 候选格，分三档：最合适 / 凑合 / 能放就行
    const tiers: { cell: number; dirs: number[] }[][] = [[], [], []];
    for (let y = rect.y0; y <= rect.y1; y++) {
      for (let x = rect.x0; x <= rect.x1; x++) {
        const c = y * w + x;
        if (terrain[c] !== GRASS || taken[c] || doors[c]) continue;
        if (avoidFlood && flood[c]) continue;
        const dirs: number[] = [];
        for (let d = 0; d < 4; d++) {
          const nx = x + DX4[d]!;
          const ny = y + DY4[d]!;
          if (!inRect(rect, nx, ny)) continue;
          const nc = ny * w + nx;
          if (!isLand(terrain[nc]!) || taken[nc]) continue;
          if (avoidFlood && flood[nc]) continue;
          dirs.push(d);
        }
        if (!dirs.length) continue;
        let near = Infinity;
        for (const q of plots) near = Math.min(near, cheb(c, q.cell));
        const fresh = !inRect(prev, x, y);
        let tier = 2;
        if (item.kind === 'site') {
          const far = same.reduce((m, q) => Math.min(m, cheb(c, q.cell)), Infinity);
          const hd = fromHouses ? Math.min(...dirs.map((k) => fromHouses[doorOf(w, c, k)]!)) : 0;
          if (!Number.isFinite(hd)) continue;
          if (near >= 3 && far >= 5 && hd <= p.reach + 2) tier = 0;
          else if (near >= 2 && far >= 3 && hd <= p.reach + 6) tier = 1;
        } else {
          const d = Math.min(...dirs.map((k) => dist![doorOf(w, c, k)]!));
          if (!Number.isFinite(d)) continue;
          if (d >= 3 && d <= p.reach && near >= 2) tier = 0;
          else if (d >= 2 && d <= p.reach + 4) tier = 1;
        }
        tiers[tier]!.push({ cell: c, dirs });
        // 刚开放的新区域多给一些机会
        if (fresh && tier === 0) tiers[0]!.push({ cell: c, dirs }, { cell: c, dirs });
      }
    }
    let placed = false;
    for (const tier of tiers) {
      rng.shuffle(tier);
      let tries = 0;
      for (const cand of tier) {
        if (taken[cand.cell]) continue;
        if (++tries > 40) break;
        // 门尽量朝着同色目的地那边
        let dir = rng.pick(cand.dirs);
        if (dist && rng.next() < 0.7) {
          for (const k of cand.dirs) {
            if (dist[doorOf(w, cand.cell, k)]! < dist[doorOf(w, cand.cell, dir)]!) dir = k;
          }
        }
        open[cand.cell] = 0;
        let ok = true;
        for (let i = pi; i < rects.length && ok; i++) {
          if (components(w, h, rects[i]!, open).count > base[i]!) ok = false;
        }
        if (!ok) {
          open[cand.cell] = 1;
          continue;
        }
        taken[cand.cell] = 1;
        doors[doorOf(w, cand.cell, dir)] = 1;
        plots.push({ kind: item.kind, color: item.color, cell: cand.cell, dir, day: item.day });
        placed = true;
        break;
      }
      if (placed) break;
    }
    if (!placed) {
      // 图满了：开局那几样必须放下，后面的放不下就算了
      if (item.day <= 1 || !plots.some((q) => q.color === item.color && q.kind === item.kind)) {
        return null;
      }
    }
  }

  const check = checkMap({ w, h, terrain, plots, phases });
  if (!check.ok) return null;

  // 桥：够用 + 有河的关每个阶段多给一座（只有一座桥全村绕路太憋屈）
  const bridgeGrants: { day: number; n: number }[] = [];
  if (p.river) {
    let given = 0;
    let need = 0;
    for (let i = 0; i < phases.length; i++) {
      need = Math.max(need, check.bridges[i] ?? 0);
      const r = phases[i]!.rect;
      let riverHere = false;
      for (let y = r.y0; y <= r.y1 && !riverHere; y++) {
        for (let x = r.x0; x <= r.x1; x++) {
          if (terrain[y * w + x] === RIVER) {
            riverHere = true;
            break;
          }
        }
      }
      const want = need + (riverHere ? i + 1 : 0);
      if (want > given) {
        bridgeGrants.push({ day: phases[i]!.day, n: want - given });
        given = want;
      }
    }
  }
  return { w, h, terrain, plots, phases, bridgeGrants, flood };
}

/** 生成这一关的地图。同样的参数永远得到同一张图。 */
export function generateMap(p: StageParams): GameMap {
  for (let attempt = 0; attempt < 60; attempt++) {
    const map = tryGenerate(p, attempt);
    if (map) return map;
  }
  // 实在不行：去掉河和障碍再来（正常参数走不到这里）
  const plain: StageParams = { ...p, river: false, trees: 0, rocks: 0, hills: 0, monsoonFirst: 0 };
  for (let attempt = 60; attempt < 200; attempt++) {
    const map = tryGenerate(plain, attempt);
    if (map) return map;
  }
  throw new Error(`gaon: cannot generate map for stage ${p.n}`);
}
