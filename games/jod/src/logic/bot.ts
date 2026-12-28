/**
 * 模拟一个“会玩但不完美”的玩家，用来调步数。
 * 每步看两手：把大块往一个角上靠、留空格、让相邻的块级数接近；
 * 知道要在小怪 / Boss 旁边合成、会去捡道具、会躲坑和拆辣椒；偶尔手滑随便走一步。
 */
import { makeRng } from '../../../_kit/src/td';
import {
  ANT,
  BOSS,
  CHILLI,
  DIRS,
  Jod,
  MOB,
  bossDamage,
  mobDamage,
  neighbours,
  slide,
  type Dir,
  type SlideEnv,
  type SlideResult,
} from './board';
import { MAX_STAGE, makeStage, stageSeed } from './stage';

/** 这一局里各种事值多少分（看目标定）。 */
interface Weights {
  mob: number;
  boss: number;
}

function evalBoard(cells: number[], size: number, w: Weights): number {
  const nb = neighbours(size);
  let empty = 0;
  let smooth = 0;
  let corner = 0;
  let setup = 0;
  let max = 0;
  let maxAt = 0;
  for (let i = 0; i < cells.length; i++) {
    const v = cells[i]!;
    if (v === 0) empty++;
    if (v > max) {
      max = v;
      maxAt = i;
    }
    if (v === MOB || v === ANT || v === BOSS) {
      // 目标旁边摆着一对能合的：下一步就能打到它
      const k = v === BOSS ? w.boss : w.mob;
      for (const a of nb[i]!) {
        const t = cells[a]!;
        if (t <= 0) continue;
        for (const b of nb[a]!)
          if (cells[b] === t) {
            setup += k * (v === BOSS ? bossDamage(t + 1) : mobDamage(t + 1)) * 0.35;
            break;
          }
      }
      continue;
    }
    if (v <= 0) continue;
    const r = Math.floor(i / size);
    const c = i % size;
    // 蛇形权重：左下角最重
    const snake = (size - 1 - r) % 2 === 0 ? c : size - 1 - c;
    corner += v * v * (r * size + (size - 1 - snake)) * 0.05;
    if (c + 1 < size && cells[i + 1]! > 0) smooth -= Math.abs(v - cells[i + 1]!);
    if (r + 1 < size && cells[i + size]! > 0) smooth -= Math.abs(v - cells[i + size]!);
  }
  const r = Math.floor(maxAt / size);
  const c = maxAt % size;
  const inCorner = (r === 0 || r === size - 1) && (c === 0 || c === size - 1) ? max * 4 : 0;
  return empty * 6 + smooth * 1.2 + corner * 0.02 + inCorner + setup;
}

/** 这一步本身值多少：得分、碎冰、打到小怪 / Boss、拆辣椒、捡道具、掉坑。 */
function gainOf(r: SlideResult, after: number[], size: number, w: Weights): number {
  const nb = neighbours(size);
  let v = r.gained * 0.02 + r.iceBroken.length * 8;
  for (const m of r.merges)
    for (const k of nb[m.at]!) {
      const c = after[k]!;
      if (c === MOB || c === ANT) v += w.mob * mobDamage(m.tier);
      else if (c === BOSS) v += w.boss * bossDamage(m.tier);
      else if (c === CHILLI) v += 8;
    }
  for (const p of r.pickups) {
    if (p.kind === 'clock') v += 14;
    else if (p.kind === 'star') v += 4;
    else {
      // 炸弹：看周围 3×3 有没有值得炸的
      v += 4;
      const r0 = Math.floor(p.at / size);
      const c0 = p.at % size;
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) {
          const rr = r0 + dr;
          const cc = c0 + dc;
          if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
          const c = after[rr * size + cc]!;
          if (c === MOB || c === ANT) v += w.mob * 2;
          else if (c === BOSS) v += w.boss * 1.5;
          else if (c < 0 && c !== -2) v += 3;
        }
    }
  }
  for (const p of r.pits) v -= 4 + p.tier * 3;
  return v;
}

export function botMove(g: Jod, slip: () => number, slipRate = 0.06): Dir | null {
  const env: SlideEnv = g.env();
  const goals = g.stage?.goals ?? [];
  const w: Weights = {
    mob: goals.some((x) => x.kind === 'mobs' && g.goalProgress(x).have < x.count) ? 14 : 3,
    boss: 3.5,
  };
  const ok: { d: Dir; v: number }[] = [];
  for (const d of DIRS) {
    const a = g.cells.slice();
    const r = slide(a, g.size, d, env);
    if (!r.moved) continue;
    let best = -Infinity;
    for (const d2 of DIRS) {
      const b = a.slice();
      const r2 = slide(b, g.size, d2, env);
      if (!r2.moved) continue;
      best = Math.max(best, evalBoard(b, g.size, w) + gainOf(r2, b, g.size, w) * 0.8);
    }
    if (best === -Infinity) best = evalBoard(a, g.size, w) - 50;
    ok.push({ d, v: best + gainOf(r, a, g.size, w) });
  }
  if (!ok.length) return null;
  if (slip() < slipRate) return ok[Math.floor(slip() * ok.length)]!.d;
  ok.sort((x, y) => y.v - x.v);
  return ok[0]!.d;
}

export function botPlay(n: number, attempt: number, moves?: number) {
  const st = makeStage(n);
  if (moves) st.moves = moves;
  const g = new Jod(st, stageSeed(n, attempt));
  const slip = makeRng(n * 31 + attempt).next;
  while (g.state === 'play') {
    const d = botMove(g, slip);
    if (d === null) break;
    g.move(d);
  }
  return g;
}

/** 第 n 关第 attempt 局，至少要给多少步 bot 才过得去（闹钟加的步数算在内）；卡死返回 Infinity。 */
export function botNeed(n: number, attempt: number): number {
  const BIG = 1e6;
  const st = makeStage(n);
  st.moves = BIG;
  const g = new Jod(st, stageSeed(n, attempt));
  const slip = makeRng(n * 31 + attempt).next;
  let low = BIG;
  while (g.state === 'play') {
    const d = botMove(g, slip);
    if (d === null) break;
    g.move(d);
    if (g.state === 'play') low = Math.min(low, g.movesLeft);
  }
  return g.state === 'won' ? BIG - low + 1 : Infinity;
}

/** 调步数用：bot 打 tries 局，“至少要给的步数”在各分位上的值（卡死的局排在最后）。 */
export function botPar(n: number, qs: readonly number[], tries: number): number[] {
  const needs: number[] = [];
  for (let a = 1; a <= tries; a++) needs.push(botNeed(n, a));
  needs.sort((x, y) => x - y);
  const finite = needs.filter((x) => Number.isFinite(x));
  const top = finite.length ? finite[finite.length - 1]! : 999;
  return qs.map((q) => {
    const v = needs[Math.min(needs.length - 1, Math.max(0, Math.ceil(q * needs.length) - 1))]!;
    return Number.isFinite(v) ? v : Math.ceil(top * 1.1);
  });
}

export function botCampaign(to = MAX_STAGE, maxTries = 40) {
  const rows: {
    stage: number;
    attempts: number;
    stars: number;
    moves: number;
    left: number;
    won: boolean;
  }[] = [];
  for (let n = 1; n <= to; n++) {
    let attempts = 0;
    let g: Jod;
    do {
      attempts++;
      g = botPlay(n, attempts);
    } while (g.state !== 'won' && attempts < maxTries);
    rows.push({
      stage: n,
      attempts,
      stars: g.stars(),
      moves: g.stage!.moves,
      left: g.movesLeft,
      won: g.state === 'won',
    });
  }
  return rows;
}
