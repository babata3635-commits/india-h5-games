/**
 * 求解器的出口 + 一个“普通玩家”机器人，用来调难度。
 *
 * 机器人只用玩家看得见的信息：拿得到的牌、没被盖住的正面牌；盖布下面和篮子里面是什么它不知道。
 * 每一步给每块拿得到的牌打分：能凑成三张的最优先，其次是马上续得上的；
 * 再看一步——拿走它会露出什么、货槽还剩多少余地；最后加一点随机，偶尔手滑乱点一块。不用任何道具。
 */
import { makeRng, type Rng } from '../../../_kit/src/td';
import { Bazaar, TRAY_CAP, type StageDef } from './board';
import { MAX_STAGE, makeStage, stageSeed } from './stage';

export { solve, type SolveResult } from './solver';

export interface BotSkill {
  /** 手滑（随便点一块）的概率。 */
  slip: number;
  /** 打分上加的随机量：越大越“凭感觉”。 */
  noise: number;
}
export const SKILL: BotSkill = { slip: 0.03, noise: 8 };

/** 机器人这一步点哪块牌；没得点返回 -1。 */
export function botMove(g: Bazaar, rng: Rng, skill: BotSkill = SKILL): number {
  const free = g.freeTiles();
  if (!free.length) return -1;
  if (rng.next() < skill.slip) return rng.pick(free);
  const K = g.kinds.length;
  const tc = Array<number>(K).fill(0);
  for (const k of g.trayKinds()) tc[k] = tc[k]! + 1;
  const pk = Array<number>(K).fill(0);
  for (const id of free) pk[g.tile(id).kind] = pk[g.tile(id).kind]! + 1;
  // 看得见、但暂时拿不到的同类：只压着一块的算“快了”
  const near = Array<number>(K).fill(0);
  for (const t of g.tiles) {
    if (t.where !== 'board' || g.isFree(t.id) || !g.seen(t.id)) continue;
    near[t.kind] = near[t.kind]! + (g.coverOf(t.id) === 1 ? 1 : 0.4);
  }
  const occ = g.tray.length;
  const room = TRAY_CAP - occ;
  let best = -1;
  let bestS = -Infinity;
  for (const id of free) {
    const t = g.tile(id);
    const k = t.kind;
    const c = tc[k]!;
    const p = pk[k]!;
    const n = near[k]!;
    let s: number;
    if (c === 2) s = 100;
    else if (room <= 1)
      s = -1000; // 再放一张不消就输
    else if (c === 1) s = p >= 2 ? 70 : 28 + Math.min(n, 2) * 5 - occ * 2;
    else if (p >= 3 && room >= 3) s = 55;
    else if (p === 2 || p >= 3) s = (room >= 3 ? 24 : -16) + Math.min(n, 2) * 6 - occ * 5;
    else s = 10 + Math.min(n, 3) * 4 - occ * 6;
    if (c < 2 && room === 2) s -= 30;
    // 看一步：拿走它会露出什么
    for (const f of g.wouldFree(id)) {
      s += 3;
      const u = g.tile(f);
      if (u.where === 'board' && !u.hidden && g.seen(f)) {
        const cc = tc[u.kind]! + (u.kind === k && c < 2 ? 1 : 0);
        if (cc >= 2) s += 9;
        else if (cc === 1) s += 4;
      }
    }
    if (t.ice) s -= 3;
    s += rng.range(-skill.noise, skill.noise);
    if (s > bestS) {
      bestS = s;
      best = id;
    }
  }
  return best;
}

/** 让机器人打一局（不用道具）。seed 决定它的“手气”。 */
export function botPlay(stage: StageDef, seed = 1, skill: BotSkill = SKILL): Bazaar {
  const g = new Bazaar(stage, { seed });
  const rng = makeRng(seed ^ 0xb07);
  for (let guard = stage.tiles.length * 3 + 20; g.state === 'play' && guard > 0; guard--) {
    const id = botMove(g, rng, skill);
    if (id < 0) break;
    g.take(id);
  }
  return g;
}

export interface CampaignRow {
  stage: number;
  attempts: number;
  won: boolean;
  tiles: number;
  kinds: number;
  layers: number;
  score: number;
}

/** 从第 1 关打到第 to 关（step>1 时只抽样打），每关失败就换个种子重试。 */
export function botCampaign(to = MAX_STAGE, maxTries = 40, step = 1, skill: BotSkill = SKILL) {
  const rows: CampaignRow[] = [];
  for (let n = 1; n <= to; n += step) {
    const stage = makeStage(n);
    let attempts = 0;
    let g: Bazaar;
    do {
      attempts++;
      g = botPlay(stage, stageSeed(n, attempts), skill);
    } while (g.state !== 'won' && attempts < maxTries);
    rows.push({
      stage: n,
      attempts,
      won: g.state === 'won',
      tiles: stage.tiles.length,
      kinds: stage.kinds.length,
      layers: stage.layers,
      score: g.score,
    });
  }
  return rows;
}

/** 照着一串牌 id 拿（冰块自动多点一下）。测试和提示用。 */
export function playPath(g: Bazaar, path: readonly number[]) {
  for (const id of path) {
    if (g.tile(id).ice) g.take(id);
    g.take(id);
  }
  return g;
}
