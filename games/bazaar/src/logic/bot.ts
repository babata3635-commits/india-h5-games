/**
 * 求解器的出口 + 一个“普通玩家”机器人，用来调难度。
 *
 * 机器人只用玩家看得见的信息：拿得到的牌、没被盖住的正面牌；盖布下面和篮子里面是什么它不知道。
 * 每一步给每块拿得到的牌打分：能凑成三张的最优先，其次是马上续得上的；
 * 再看一步——拿走它会露出什么、货槽还剩多少余地；最后加一点随机，偶尔手滑乱点一块。
 * 花钱的道具一概不用；打怪掉的道具会用（像普通玩家一样：快满了才用吸铁石/移出，有假货、叶子就点灯笼，
 * Boss 关小怪多了就放笼子）。小怪：挡着想拿的牌就赶猴子，货槽紧了就赶老鼠，乌鸦看见就赶。
 * 道具冷却按秒算，机器人按“每步约 1.2 秒”换算成步数遵守。
 */
import { makeRng, type Rng } from '../../../_kit/src/td';
import { Bazaar, TRAY_CAP, type BagLoot, type Ev, type StageDef } from './board';
import { COOLDOWN_S } from './cooldown';
import { MAX_STAGE, makeStage, stageSeed } from './stage';

export { solve, type SolveResult } from './solver';

export interface BotSkill {
  /** 手滑（随便点一块）的概率。 */
  slip: number;
  /** 打分上加的随机量：越大越“凭感觉”。 */
  noise: number;
}
export const SKILL: BotSkill = { slip: 0.03, noise: 8 };

function remembers(id: number, seed: number) {
  return ((Math.imul(id + 3, 0x2c1b3c6d) ^ seed) >>> 0) % 10 < 6;
}

/** 拿得到的牌（含被猴子挡着的：机器人会先赶猴子）。 */
function reachable(g: Bazaar) {
  const out: number[] = [];
  for (const t of g.tiles) {
    if (!g.isFree(t.id) || t.lock > 0) continue;
    const f = g.sitter(t.id);
    if (f && f.kind !== 'bandar') continue;
    out.push(t.id);
  }
  return out;
}

/** 机器人这一步点哪块牌；没得点返回 -1。被猴子挡着的牌也可能选中（botAct 会先赶猴子）。 */
export function botMove(g: Bazaar, rng: Rng, skill: BotSkill = SKILL): number {
  const free = reachable(g);
  if (!free.length) return -1;
  if (rng.next() < skill.slip) return rng.pick(free);
  const K = g.kinds.length;
  // 机器人眼里这块牌是什么（看不见、或是假货 → -1）
  const kindOf = (id: number) => {
    const t = g.tile(id);
    if (g.known(id) || t.where !== 'board') return t.kind;
    // 被叶子盖住、天黑前看过的牌：普通玩家大约记得六成
    if (t.fake < 0 && !t.hidden && (t.leaf || g.dark > 0) && remembers(id, g.fseed)) return t.kind;
    return -1;
  };
  const tc = Array<number>(K).fill(0);
  for (const k of g.trayKinds()) tc[k] = tc[k]! + 1;
  const pk = Array<number>(K).fill(0);
  for (const id of free) {
    const k = kindOf(id);
    if (k >= 0) pk[k] = pk[k]! + 1;
  }
  // 看得见、但暂时拿不到的同类：只压着一块的算“快了”
  const near = Array<number>(K).fill(0);
  for (const t of g.tiles) {
    if (t.where !== 'board' || g.isFree(t.id) || !g.known(t.id)) continue;
    near[t.kind] = near[t.kind]! + (g.coverOf(t.id) === 1 ? 1 : 0.4);
  }
  const occ = g.trayUsed;
  const room = TRAY_CAP - occ;
  let best = -1;
  let bestS = -Infinity;
  for (const id of free) {
    const t = g.tile(id);
    const k = kindOf(id);
    if (k < 0) {
      // 不知道是什么：只在货槽很空的时候碰运气
      let s = (room >= 4 ? 6 : room >= 3 ? -10 : -400) - occ * 4;
      if (t.chain >= 0) s -= 20;
      s += rng.range(-skill.noise, skill.noise);
      if (s > bestS) {
        bestS = s;
        best = id;
      }
      continue;
    }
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
    if (g.sitter(id)) s -= 6;
    // 铁链：拽过来的那块多占一格
    if (t.chain >= 0) {
      const m = g.tile(t.chain);
      const mk = g.known(m.id) ? m.kind : -1;
      s += mk >= 0 && tc[mk]! === 2 ? 8 : room <= 3 ? -60 : -12;
    }
    if (t.fuse > 0 && t.fuse <= 2) s += 6;
    s += rng.range(-skill.noise, skill.noise);
    if (s > bestS) {
      bestS = s;
      best = id;
    }
  }
  return best;
}

/** 每步大约几秒（把道具的秒数冷却换算成步数）。 */
export const SEC_PER_STEP = 1.2;

/** 机器人的一步：用掉落道具 / 赶小怪 / 拿牌。返回事件（没得动返回 null）。 */
export function botAct(
  g: Bazaar,
  rng: Rng,
  skill: BotSkill = SKILL,
  ready: (k: BagLoot) => boolean = () => true,
): Ev[] | null {
  const room = TRAY_CAP - g.trayUsed;
  const has = (k: BagLoot) => g.bag[k] > 0 && ready(k);
  const use = (k: BagLoot, run: () => Ev[]) => {
    const ev = run();
    if (ev.length) g.useBag(k);
    return ev.length ? ev : null;
  };
  // 掉落的道具
  if (has('lantern') && g.canLantern()) {
    const blind = g.tiles.filter(
      (t) => t.where === 'board' && g.isFree(t.id) && (t.fake >= 0 || t.leaf || !g.faceUp(t.id)),
    ).length;
    if (blind >= 3 || g.dark > 0) {
      const ev = use('lantern', () => g.lantern());
      if (ev) return ev;
    }
  }
  if (has('cage') && g.canCage() && (g.liveFoes().length >= 2 || (g.boss && g.boss.timer <= 2))) {
    const ev = use('cage', () => g.cage());
    if (ev) return ev;
  }
  if (room <= 2 && has('magnet') && g.canMagnet()) {
    const ev = use('magnet', () => g.magnet());
    if (ev) return ev;
  }
  if (room <= 1 && has('out') && g.canMoveOut()) {
    const ev = use('out', () => g.moveOut());
    if (ev) return ev;
  }
  // 小怪：老鼠占格、乌鸦扔叶子都烦，先赶
  for (const f of g.liveFoes()) {
    if (f.kind === 'chuha' && room <= 3 && g.canShoo(f.uid)) return g.shoo(f.uid);
    if (f.kind === 'kauwa' && g.canShoo(f.uid) && rng.next() < 0.7) return g.shoo(f.uid);
  }
  const id = botMove(g, rng, skill);
  if (id < 0) {
    const f = g.liveFoes().find((x) => g.canShoo(x.uid));
    return f ? g.shoo(f.uid) : null;
  }
  const sit = g.sitter(id);
  if (sit) return g.canShoo(sit.uid) ? g.shoo(sit.uid) : null;
  return g.take(id);
}

/** 让机器人打一局（不花 Sun，用掉落道具）。seed 决定它的“手气”。 */
export function botPlay(stage: StageDef, seed = 1, skill: BotSkill = SKILL): Bazaar {
  const g = new Bazaar(stage, { seed });
  const rng = makeRng(seed ^ 0xb07);
  const lastUse: Partial<Record<BagLoot, number>> = {};
  const ready = (k: BagLoot) =>
    lastUse[k] === undefined || (g.steps - lastUse[k]!) * SEC_PER_STEP >= COOLDOWN_S[k];
  for (let guard = stage.tiles.length * 5 + 40; g.state === 'play' && guard > 0; guard--) {
    const before = { ...g.bag };
    const ev = botAct(g, rng, skill, ready);
    if (!ev) break;
    for (const k of Object.keys(before) as BagLoot[])
      if (g.bag[k] < before[k]) lastUse[k] = g.steps;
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

/** 照着一串牌 id 拿（冰块自动多点一下，被拽走的跳过）。测试和提示用。 */
export function playPath(g: Bazaar, path: readonly number[]) {
  for (const id of path) {
    const w = g.tile(id).where;
    if (w === 'tray' || w === 'gone') continue;
    if (g.tile(id).ice) g.take(id);
    g.take(id);
  }
  return g;
}
