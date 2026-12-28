/**
 * 模拟一个“会玩但不完美”的玩家，用来调步数。
 * 每步看两手：把大块往一个角上靠、留空格、让相邻的块级数接近；
 * 知道要在小怪 / Boss 旁边合成、会躲坑和拆辣椒；偶尔手滑随便走一步。
 * 攒着的道具也会用：步数快没了按闹钟，星星点在小怪 / Boss 旁边的甜点上，炸弹扔在小怪 / Boss / 石臼最多的地方。
 * 界面上道具有冷却（闹钟 6 秒、星星 12 秒、炸弹 20 秒），这里折成步数：闹钟 2 步、星星 4 步、炸弹 7 步。
 */
import { makeRng } from '../../../_kit/src/td';
import {
  ANT,
  BOSS,
  CHILLI,
  DIRS,
  ICE,
  Jod,
  MAX_TIER,
  MOB,
  STONE,
  bossDamage,
  mobDamage,
  neighbours,
  slide,
  type Dir,
  type PickupKind,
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
  const w = weightsOf(g);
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

/** 道具冷却折成的步数（界面上是 6 / 12 / 20 秒）。 */
export const BOT_COOLDOWN: Record<PickupKind, number> = { clock: 2, star: 4, bomb: 7 };
/** 各道具还要等几步才能再用。 */
export type Cooldowns = Record<PickupKind, number>;
export const newCooldowns = (): Cooldowns => ({ clock: 0, star: 0, bomb: 0 });

/** 这一局里小怪 / Boss 值多少（和 botMove 用的是同一套）。 */
function weightsOf(g: Jod): Weights {
  const goals = g.stage?.goals ?? [];
  return {
    mob: goals.some((x) => x.kind === 'mobs' && g.goalProgress(x).have < x.count) ? 14 : 3,
    boss: 3.5,
  };
}

/** 星星点在哪块甜点上最值；没有值得点的返回 -1。 */
function bestStar(g: Jod, w: Weights): number {
  const nb = neighbours(g.size);
  const goals = g.stage?.goals ?? [];
  const iceGoal = goals.some((x) => x.kind === 'ice');
  const targets = g.mobs.length > 0 || (g.boss !== null && g.boss.hp > 0);
  let best = -1;
  let bestV = 0;
  for (let i = 0; i < g.cells.length; i++) {
    const t = g.cells[i]!;
    if (t <= 0 || t >= MAX_TIER) continue;
    let v = 0;
    let pair = false;
    for (const k of nb[i]!) {
      const c = g.cells[k]!;
      if (c === MOB || c === ANT) v += w.mob * mobDamage(t + 1);
      else if (c === BOSS) v += w.boss * bossDamage(t + 1);
      else if (c === ICE) v += iceGoal ? 10 : 2;
      else if (c === CHILLI) v += 6;
      else if (c === t + 1) pair = true;
    }
    for (const x of goals)
      if (x.kind === 'make' && x.tier === t + 1 && g.goalProgress(x).have < x.count) v += 40;
    // 没有小怪 / Boss 可打的关：升完能和旁边凑成一对也值得（越高级越值）
    if (pair && (v > 0 || !targets)) v += 3 + t;
    if (g.held[i]) v += 2;
    if (v > bestV) {
      bestV = v;
      best = i;
    }
  }
  // 只为凑对 / 敲普通冰的话门槛高一点，别把星星浪费在 1 级上
  return bestV >= 6 ? best : -1;
}

/** 炸弹扔在哪格最值；没有值得炸的返回 -1。 */
function bestBomb(g: Jod, w: Weights): number {
  const goals = g.stage?.goals ?? [];
  const iceGoal = goals.some((x) => x.kind === 'ice');
  let best = -1;
  let bestV = 0;
  for (let i = 0; i < g.cells.length; i++) {
    const hit = g.bombTargets(i);
    if (!hit.length) continue;
    let v = 0;
    let boss = false;
    let big = false;
    for (const k of hit) {
      const c = g.cells[k]!;
      if (c === MOB || c === ANT) {
        v += w.mob * Math.min(2, g.mobAt(k)?.hp ?? 2) + 4;
        big = true;
      } else if (c === BOSS) boss = true;
      else if (c === STONE) v += 5;
      else if (c === ICE) v += iceGoal ? 8 : 3;
      else if (c === CHILLI) v += 5;
      else v += 3; // 网
    }
    if (boss) {
      v += w.boss * 5;
      big = true;
    }
    // 没炸到小怪 / Boss 的话，至少要清掉两样东西才扔
    if (!big && v < 10) continue;
    if (v > bestV) {
      bestV = v;
      best = i;
    }
  }
  return best;
}

/**
 * 走下一步之前先看看要不要用道具（可能连用几样）。cd 是各道具还要等几步。
 * eager：闹钟一冷却好就用（量步数时用：步数给得无限多，“快没了”永远不会发生；
 * 结果和“留到快没步数再用”是一样的，因为 bot 怎么滑不看剩几步）。
 */
export function botItems(g: Jod, cd: Cooldowns, eager = false) {
  if (!g.stage) return;
  if (g.state === 'out') {
    // 步数用完了：玩家会等冷却好再按闹钟，所以这里不看冷却
    if (g.useClock()) cd.clock = BOT_COOLDOWN.clock;
    return;
  }
  if (g.state !== 'play') return;
  if (g.stock.clock > 0 && cd.clock <= 0 && (eager || g.movesLeft <= 2)) {
    g.useClock();
    cd.clock = BOT_COOLDOWN.clock;
  }
  const w = weightsOf(g);
  if (g.stock.bomb > 0 && cd.bomb <= 0) {
    const at = bestBomb(g, w);
    if (at >= 0 && g.useBomb(at)) cd.bomb = BOT_COOLDOWN.bomb;
  }
  if (g.state === 'play' && g.stock.star > 0 && cd.star <= 0) {
    const at = bestStar(g, w);
    if (at >= 0 && g.useStar(at)) cd.star = BOT_COOLDOWN.star;
  }
}

/** bot 的一整步：先用道具，再滑。返回滑的方向；没得滑（或用道具就过关了）返回 null。 */
export function botTurn(
  g: Jod,
  slip: () => number,
  cd: Cooldowns,
  eager = false,
  slipRate = 0.06,
): Dir | null {
  botItems(g, cd, eager);
  if (g.state !== 'play') return null;
  const d = botMove(g, slip, slipRate);
  if (d === null) return null;
  g.move(d);
  for (const k of ['clock', 'star', 'bomb'] as const) if (cd[k] > 0) cd[k]--;
  // 最后一步走完步数没了：手里有闹钟就接着玩
  if ((g.state as string) === 'out') botItems(g, cd, eager);
  return d;
}

export function botPlay(n: number, attempt: number, moves?: number) {
  const st = makeStage(n);
  if (moves) st.moves = moves;
  const g = new Jod(st, stageSeed(n, attempt));
  const slip = makeRng(n * 31 + attempt).next;
  const cd = newCooldowns();
  while (g.state === 'play') if (botTurn(g, slip, cd) === null) break;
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
  const cd = newCooldowns();
  while (g.state === 'play') {
    if (botTurn(g, slip, cd, true) === null) break;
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
