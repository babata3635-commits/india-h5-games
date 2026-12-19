/**
 * Goti Raja AI 对手。纯函数、确定性：随机性从 state.rng 派生但不改动 state，
 * 所以同一局面多次调用结果一致，也不影响骰子序列。AI 不使用付费道具。
 *
 *  easy   大多随机，偶尔偏爱吃子 / 到家 —— 明显打得过
 *  normal 单步特征打分（吃子、出营、安全格、jodi、躲危险）+ 一点噪声
 *  hard   局面评估：按后方每个对手子（含营地出子）估算被吃概率，选走完后局面分最高的
 *  raja   同 hard，再对下一次掷骰（下家或自己的额外掷骰）求 1 层期望
 * 实测再往深看（2~3 层）并不更强（对手建模是贪心的，4 人局反而略差），所以最强档就停在 1 层。
 */
import { HOME, LAST_TRACK, SAFE, TRACK_LEN, YARD, absCell } from './board';
import {
  type AiLevel,
  type GameEvent,
  type MatchState,
  type PlayerState,
  cloneState,
  current,
  destOf,
  distinctMoves,
  legalMoves,
  move,
  passTurn,
  roll,
  setDie,
} from './rules';

export const AI_LEVELS: readonly AiLevel[] = ['easy', 'normal', 'hard', 'raja'];

// 不改 state 的局部随机数
function localRng(s: MatchState): () => number {
  let a = (s.rng ^ Math.imul(s.rollNo + 1, 0x9e3779b1) ^ Math.imul(s.turnNo + 7, 0x85ebca6b)) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- 局面评估 ----------

/** 单子价值：出营本身值 14，越靠近家越值钱。 */
function tokenValue(color: number, p: number): number {
  if (p < 0) return 0;
  if (p <= LAST_TRACK) return 14 + p + (SAFE.has((color * 13 + p) % TRACK_LEN) ? 2 : 0);
  if (p < HOME) return 22 + p;
  return 90;
}

/**
 * 估算 me 的第 token 个子在自己下次出手前被吃的概率。
 * 每个对手：后方 1..6 格内的子 1/6（同距离不重复算），7..12 格 1/36（先 6 再走），
 * 营地里有子且我在其起点后 1..6 格 1/36；会拐进直道够不着的不算。
 */
export function captureRisk(s: MatchState, me: PlayerState, token: number): number {
  const p = me.pos[token]!;
  if (p < 0 || p > LAST_TRACK || me.shield[token]! > 0) return 0;
  const abs = (me.color * 13 + p) % TRACK_LEN;
  if (SAFE.has(abs)) return 0;
  if (s.jodiBlock) {
    let n = 0;
    for (const q of me.pos) if (q === p) n++;
    if (n >= 2) return 0;
  }
  let safe = 1;
  for (const o of s.players) {
    if (o.color === me.color) continue;
    let pr = 0;
    let mask = 0;
    let yard = false;
    for (const q of o.pos) {
      if (q === HOME || q > LAST_TRACK) continue;
      if (q === YARD) {
        const d = (abs - o.color * 13 + TRACK_LEN) % TRACK_LEN;
        if (!yard && d >= 1 && d <= 6) {
          yard = true;
          pr += 1 / 36;
        }
        continue;
      }
      const d = (abs - ((o.color * 13 + q) % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
      if (d < 1 || d > 12 || q + d > LAST_TRACK) continue;
      if (d <= 6) {
        if (!(mask & (1 << d))) pr += 1 / 6;
        mask |= 1 << d;
      } else pr += 1 / 36;
    }
    safe *= 1 - Math.min(pr, 0.95);
  }
  return 1 - safe;
}

const TEMPO = 5; // 被吃还送对手一次额外掷骰

function evalFor(s: MatchState, p: PlayerState): number {
  let v = 0;
  for (let t = 0; t < p.pos.length; t++) {
    const val = tokenValue(p.color, p.pos[t]!);
    v += val;
    if (val > 0) {
      const r = captureRisk(s, p, t);
      if (r > 0) v -= r * (val + TEMPO);
    }
  }
  return v;
}

/** 从 color 视角的局面分：自己 − 对手平均。 */
function score(s: MatchState, color: number): number {
  if (s.winner !== null) return s.winner === color ? 1000 : -1000;
  let mine = 0;
  let others = 0;
  for (const p of s.players) {
    if (p.color === color) mine = evalFor(s, p);
    else others += evalFor(s, p);
  }
  return mine - (others / (s.players.length - 1)) * 0.9;
}

/** 下一位掷骰者按自己的静态分贪心应对，对骰子 1..6 求期望，递归 depth 层。 */
function expect(s: MatchState, color: number, depth: number): number {
  if (depth <= 0 || s.phase === 'over') return score(s, color);
  let total = 0;
  for (let d = 1; d <= 6; d++) {
    const c = cloneState(s);
    setDie(c, d);
    const mover = current(c).color;
    const lm = distinctMoves(c);
    if (lm.length === 0) {
      passTurn(c);
      total += expect(c, color, depth - 1);
      continue;
    }
    let best: MatchState | null = null;
    let bestV = -Infinity;
    for (const m of lm) {
      const c2 = lm.length === 1 ? c : cloneState(c);
      move(c2, m);
      const v = score(c2, mover);
      if (v > bestV) {
        bestV = v;
        best = c2;
      }
    }
    total += expect(best!, color, depth - 1);
  }
  return total / 6;
}

/** 前瞻 depth 层期望后取最优（depth 0 = 纯静态评估）。 */
export function chooseDeep(s: MatchState, depth: number): number {
  const me = current(s).color;
  const lm = distinctMoves(s);
  let best = lm[0]!;
  let bestV = -Infinity;
  for (const m of lm) {
    const c = cloneState(s);
    move(c, m);
    const v = expect(c, me, depth) + m * 1e-6;
    if (v > bestV) {
      bestV = v;
      best = m;
    }
  }
  return best;
}

// ---------- easy / normal ----------

/** 对手子在后方 1..6 格内（粗略危险判断）。 */
function inDanger(s: MatchState, me: PlayerState, p: number): boolean {
  if (p < 0 || p > LAST_TRACK) return false;
  const abs = (me.color * 13 + p) % TRACK_LEN;
  if (SAFE.has(abs)) return false;
  for (const o of s.players) {
    if (o.color === me.color) continue;
    for (const q of o.pos) {
      if (q < 0 || q > LAST_TRACK) continue;
      const d = (abs - ((o.color * 13 + q) % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
      if (d >= 1 && d <= 6 && q + d <= LAST_TRACK) return true;
    }
  }
  return false;
}

/** 走这步会吃到的对手子价值总和（0 = 不吃子）。 */
function captureGain(s: MatchState, me: PlayerState, to: number): number {
  const abs = absCell(me.color, to);
  if (abs === null || SAFE.has(abs)) return 0;
  let g = 0;
  for (const o of s.players) {
    if (o.color === me.color) continue;
    o.pos.forEach((q, k) => {
      if (q >= 0 && q <= LAST_TRACK && (o.color * 13 + q) % TRACK_LEN === abs && o.shield[k]! === 0)
        g += 30 + q;
    });
  }
  return g;
}

function chooseNormal(s: MatchState, rnd: () => number): number {
  const me = current(s);
  const die = s.die!;
  let best = -1;
  let bestV = -Infinity;
  for (const t of distinctMoves(s)) {
    const from = me.pos[t]!;
    const to = destOf(s, t, die)!;
    let v = (to - from) * 0.5 + from * 0.1;
    v += captureGain(s, me, to);
    if (from === YARD) v += 22;
    if (to === HOME) v += 35;
    else if (to > LAST_TRACK) v += from <= LAST_TRACK ? 14 : 2;
    else {
      const abs = (me.color * 13 + to) % TRACK_LEN;
      if (SAFE.has(abs)) v += 10;
      else if (me.pos.some((q, k) => k !== t && q === to)) v += s.jodiBlock ? 9 : -6;
      else if (inDanger(s, me, to)) v -= 12 + to * 0.15;
    }
    if (inDanger(s, me, from) && me.shield[t]! === 0) v += 10 + from * 0.15;
    v += rnd() * 18;
    if (v > bestV) {
      bestV = v;
      best = t;
    }
  }
  return best;
}

function chooseEasy(s: MatchState, rnd: () => number): number {
  const me = current(s);
  const lm = legalMoves(s);
  if (rnd() < 0.35) {
    const die = s.die!;
    const good = lm.filter((t) => {
      const to = destOf(s, t, die)!;
      return to === HOME || captureGain(s, me, to) > 0;
    });
    if (good.length > 0) return good[Math.floor(rnd() * good.length)]!;
  }
  return lm[Math.floor(rnd() * lm.length)]!;
}

// ---------- 对外 ----------

/** 为当前玩家选一个要走的子。必须已掷骰且有子可走。 */
export function chooseMove(s: MatchState, level: AiLevel = current(s).level ?? 'normal'): number {
  const lm = legalMoves(s);
  if (lm.length === 0) throw new Error('goti: no legal move');
  if (lm.length === 1) return lm[0]!;
  switch (level) {
    case 'easy':
      return chooseEasy(s, localRng(s));
    case 'normal':
      return chooseNormal(s, localRng(s));
    case 'hard':
      return chooseDeep(s, 0);
    case 'raja':
      return chooseDeep(s, 1);
  }
}

/** 给人类玩家的提示（= raja 的选择）。 */
export function hintMove(s: MatchState): number {
  return chooseMove(s, 'raja');
}

export interface AiStep {
  color: number;
  die: number;
  /** 走的子；无子可走为 null。 */
  token: number | null;
  events: GameEvent[];
}

/** 让当前玩家用 AI 完成一次 掷骰 + 走子/跳过（模拟器和 UI 的 AI 回合都可用）。 */
export function aiStep(s: MatchState, level?: AiLevel): AiStep {
  const color = current(s).color;
  const die = s.phase === 'move' && s.die !== null ? s.die : roll(s);
  if (legalMoves(s).length === 0) return { color, die, token: null, events: passTurn(s) };
  const token = chooseMove(s, level ?? current(s).level ?? 'normal');
  return { color, die, token, events: move(s, token) };
}
