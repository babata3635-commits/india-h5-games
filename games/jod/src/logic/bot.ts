/**
 * 模拟一个“会玩但不完美”的玩家，用来调步数。
 * 每步看两手：把大块往一个角上靠、留空格、让相邻的块级数接近；偶尔手滑随便走一步。
 */
import { makeRng } from '../../../_kit/src/td';
import { DIRS, Jod, slide, type Dir } from './board';
import { MAX_STAGE, makeStage, stageSeed } from './stage';

function evalBoard(cells: number[], size: number): number {
  let empty = 0;
  let smooth = 0;
  let corner = 0;
  let max = 0;
  let maxAt = 0;
  for (let i = 0; i < cells.length; i++) {
    const v = cells[i]!;
    if (v === 0) empty++;
    if (v > max) {
      max = v;
      maxAt = i;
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
  return empty * 6 + smooth * 1.2 + corner * 0.02 + inCorner;
}

export function botMove(g: Jod, slip: () => number, slipRate = 0.06): Dir | null {
  const ok: { d: Dir; v: number }[] = [];
  for (const d of DIRS) {
    const a = g.cells.slice();
    const r = slide(a, g.size, d);
    if (!r.moved) continue;
    let best = -Infinity;
    for (const d2 of DIRS) {
      const b = a.slice();
      const r2 = slide(b, g.size, d2);
      if (!r2.moved) continue;
      best = Math.max(best, evalBoard(b, g.size) + r2.gained * 0.02 + r2.iceBroken.length * 8);
    }
    if (best === -Infinity) best = evalBoard(a, g.size) - 50;
    ok.push({ d, v: best + r.gained * 0.02 + r.iceBroken.length * 8 });
  }
  if (!ok.length) return null;
  if (slip() < slipRate) return ok[Math.floor(slip() * ok.length)]!.d;
  ok.sort((x, y) => y.v - x.v);
  return ok[0]!.d;
}

export function botPlay(n: number, attempt: number) {
  const g = new Jod(makeStage(n), stageSeed(n, attempt));
  const slip = makeRng(n * 31 + attempt).next;
  while (g.state === 'play') {
    const d = botMove(g, slip);
    if (d === null) break;
    g.move(d);
  }
  return g;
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
