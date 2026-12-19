/**
 * Goti Raja 规则引擎（纯逻辑、可序列化、给定 seed 完全确定）。
 *
 * 用法（UI 驱动）：
 *   const s = createMatch({ seats, tokens: 4, seed });
 *   每个回合：roll(s) → legalMoves(s)
 *     · 有可走的子：move(s, token) → GameEvent[]（按顺序播动画）
 *     · 没有：passTurn(s) → GameEvent[]
 *     · 付费重掷：在 move/passTurn 之前再调一次 roll(s)（或 reroll(s)），点数被替换
 *   事件里最后一条一定是 extra（同一人再掷）/ pass（换人）/ win（结束）。
 *   s.phase: 'roll' 等掷骰 | 'move' 已掷骰等走子 | 'over' 结束；s.players[s.turn] 是当前玩家。
 *
 * 规则取舍：
 *  - 掷 6 出营（放到 progress 0）；掷 6 / 吃子 / 到家 各给一次额外掷骰（不叠加）。
 *  - 连续第三个 6 作废：不能走子，passTurn 直接换人。streak 只在 move/passTurn 结算时累计，
 *    所以重掷只是替换点数：重掷掉的 6 不算进连 6，重掷出来的 6 照常算。
 *  - 掷 6 但无子可走：额外掷骰照给（第三个 6 除外）。
 *  - 必须正好的点数才能到家（progress 56）。
 *  - 吃子：落在非安全格上，把该格所有对手的子（没护盾的）送回营地。
 *  - jodi（同色两子以上同格）：jodiBlock=true 时对手不能落在该格（可以越过）、也就吃不了；
 *    只对非安全格生效（安全格本来就共存，否则会把别人堵死在营地里）。jodiBlock=false 时 jodi 会被一锅端。
 *  - 护盾：带盾的子不会被吃，对手可以落在同格共存；持续主人接下来的 3 个回合
 *    （轮到主人时 -1，额外掷骰不算新回合）。
 *  - 复活：被吃后、下一次掷骰之前可调 revive 放回原位，吃子方的额外掷骰保留；
 *    复活后可能与吃子方在非安全格共存，之后谁落上去照常吃。
 *  - mercySix：某玩家场上没子（全在营地/已到家）且连续 3 个回合没掷出 6，
 *    之后掷出 6 的概率提到 1/3，对所有玩家一视同仁。除此之外骰子完全公平。
 *  - 第一个全部到家的人获胜，比赛立刻结束；其余名次看 placements()。
 */
import { HOME, LAST_TRACK, SAFE, TRACK_LEN, YARD, absCell } from './board';

export type AiLevel = 'easy' | 'normal' | 'hard' | 'raja';
export type SeatKind = 'human' | 'ai';
export type Phase = 'roll' | 'move' | 'over';

export interface SeatDef {
  color: number;
  kind: SeatKind;
  level?: AiLevel;
}

export interface MatchOpts {
  seats: SeatDef[];
  tokens: 2 | 4;
  seed: number;
  /** jodi 是否挡路，默认 true。 */
  jodiBlock?: boolean;
  /** 营地保底 6，默认 true。 */
  mercySix?: boolean;
  /** 先手颜色，默认座位里颜色最小的。 */
  first?: number;
}

export interface PlayerState {
  color: number;
  kind: SeatKind;
  level: AiLevel | null;
  /** 每个子的 progress（-1..56）。 */
  pos: number[];
  /** 每个子的护盾剩余回合，0 = 没有。 */
  shield: number[];
  /** 场上没子时连续没掷出 6 的回合数（mercySix 用）。 */
  noSix: number;
  captures: number;
  /** 被吃次数。 */
  lost: number;
  rolls: number;
}

export interface CaptureInfo {
  /** 吃子方颜色 / 子。 */
  by: number;
  byToken: number;
  /** 被吃方颜色 / 子 / 被吃前的 progress。 */
  color: number;
  token: number;
  progress: number;
}

export interface MatchState {
  v: 1;
  tokens: 2 | 4;
  jodiBlock: boolean;
  mercySix: boolean;
  /** 按颜色升序（= 顺时针出手顺序）。 */
  players: PlayerState[];
  /** players 的下标。 */
  turn: number;
  phase: Phase;
  /** 当前点数；phase==='roll' 时为 null。 */
  die: number | null;
  /** 本回合已结算的连续 6 个数。 */
  streak: number;
  /** mulberry32 状态。 */
  rng: number;
  winner: number | null;
  /** 已结束的回合数（换人次数）。 */
  turnNo: number;
  /** 掷骰总次数（含重掷）。 */
  rollNo: number;
  /** 最近一次 move 吃掉的子，下一次掷骰时清空（revive 用）。 */
  lastCaptures: CaptureInfo[];
}

export type ExtraWhy = 'six' | 'capture' | 'home';
export type PassWhy = 'moved' | 'noMove' | 'tripleSix';

export type GameEvent =
  /** 走子。path = 依次经过的每个 progress（含终点，不含起点）；出营时 from=-1, path=[0]。 */
  | {
      t: 'move';
      color: number;
      token: number;
      from: number;
      to: number;
      path: number[];
      exit: boolean;
    }
  /** 拐进回家直道（progress 51+）。 */
  | { t: 'enterColumn'; color: number; token: number }
  /** 吃子：victim 的 victimToken 从 progress 被送回营地。 */
  | {
      t: 'capture';
      color: number;
      token: number;
      victim: number;
      victimToken: number;
      progress: number;
    }
  /** 落点形成 jodi（同色 n 子同格）。 */
  | { t: 'jodi'; color: number; progress: number; count: number }
  | { t: 'home'; color: number; token: number; homeCount: number }
  | { t: 'tripleSix'; color: number }
  | { t: 'shieldEnd'; color: number; token: number }
  | { t: 'extra'; color: number; why: ExtraWhy }
  | { t: 'pass'; color: number; next: number; why: PassWhy }
  | { t: 'win'; color: number };

// ---------- 创建 / 查询 ----------

export function createMatch(opts: MatchOpts): MatchState {
  const seats = [...opts.seats].sort((a, b) => a.color - b.color);
  if (seats.length < 2 || seats.length > 4) throw new Error('goti: need 2..4 seats');
  const seen = new Set<number>();
  for (const s of seats) {
    if (!Number.isInteger(s.color) || s.color < 0 || s.color > 3 || seen.has(s.color))
      throw new Error('goti: bad seat color');
    seen.add(s.color);
  }
  const players: PlayerState[] = seats.map((s) => ({
    color: s.color,
    kind: s.kind,
    level: s.level ?? null,
    pos: Array.from({ length: opts.tokens }, () => YARD),
    shield: Array.from({ length: opts.tokens }, () => 0),
    noSix: 0,
    captures: 0,
    lost: 0,
    rolls: 0,
  }));
  const first = opts.first === undefined ? 0 : players.findIndex((p) => p.color === opts.first);
  if (first < 0) throw new Error('goti: first is not a seat');
  return {
    v: 1,
    tokens: opts.tokens,
    jodiBlock: opts.jodiBlock ?? true,
    mercySix: opts.mercySix ?? true,
    players,
    turn: first,
    phase: 'roll',
    die: null,
    streak: 0,
    rng: opts.seed | 0,
    winner: null,
    turnNo: 0,
    rollNo: 0,
    lastCaptures: [],
  };
}

/** 深拷贝（比 JSON 快，AI 前瞻用）。 */
export function cloneState(s: MatchState): MatchState {
  return {
    ...s,
    players: s.players.map((p) => ({ ...p, pos: [...p.pos], shield: [...p.shield] })),
    lastCaptures: s.lastCaptures.map((x) => ({ ...x })),
  };
}

export function current(s: MatchState): PlayerState {
  return s.players[s.turn]!;
}

export function playerOf(s: MatchState, color: number): PlayerState {
  const p = s.players.find((x) => x.color === color);
  if (!p) throw new Error(`goti: no seat with color ${color}`);
  return p;
}

export function homeCount(p: PlayerState): number {
  return p.pos.reduce((n, x) => n + (x === HOME ? 1 : 0), 0);
}

/** 进度分：每个子 progress+1 求和（营地 0，到家 57）。 */
export function progressSum(p: PlayerState): number {
  return p.pos.reduce((n, x) => n + x + 1, 0);
}

/** 本次掷出的是否是作废的第三个 6。 */
export function isForfeit(s: MatchState): boolean {
  return s.phase === 'move' && s.die === 6 && s.streak >= 2;
}

/** 某绝对格上 color 之外有 jodi 的对手吗。 */
function blockedFor(s: MatchState, color: number, abs: number): boolean {
  if (!s.jodiBlock || SAFE.has(abs)) return false;
  for (const o of s.players) {
    if (o.color === color) continue;
    let n = 0;
    for (const q of o.pos)
      if (q >= 0 && q <= LAST_TRACK && (o.color * 13 + q) % TRACK_LEN === abs) n++;
    if (n >= 2) return true;
  }
  return false;
}

/** 当前玩家的 token 用点数 die 走到哪；不能走返回 null。 */
export function destOf(s: MatchState, token: number, die: number): number | null {
  const me = current(s);
  const p = me.pos[token];
  if (p === undefined || p === HOME) return null;
  const to = p === YARD ? (die === 6 ? 0 : null) : p + die;
  if (to === null || to > HOME) return null;
  const abs = absCell(me.color, to);
  if (abs !== null && blockedFor(s, me.color, abs)) return null;
  return to;
}

/** 当前点数下能走的子（下标）。没掷骰、第三个 6、已结束时为空。 */
export function legalMoves(s: MatchState): number[] {
  if (s.phase !== 'move' || s.die === null || isForfeit(s)) return [];
  const me = current(s);
  const out: number[] = [];
  for (let t = 0; t < me.pos.length; t++) if (destOf(s, t, s.die) !== null) out.push(t);
  return out;
}

/** 落点相同的可走子只留一个代表（UI 自动走子 / AI 去重用）。 */
export function distinctMoves(s: MatchState): number[] {
  const me = current(s);
  const seen = new Set<number>();
  return legalMoves(s).filter((t) => {
    const p = me.pos[t]!;
    const key = p * 8 + (me.shield[t]! > 0 ? 1 : 0);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ---------- 骰子 ----------

function nextRand(s: MatchState): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function noneOnBoard(p: PlayerState): boolean {
  return p.pos.every((x) => x === YARD || x === HOME);
}

/** 当前玩家这一掷是否吃到保底（6 的概率 1/3）。 */
export function mercyActive(s: MatchState): boolean {
  const me = current(s);
  return s.mercySix && me.noSix >= 3 && noneOnBoard(me);
}

/**
 * 掷骰。phase==='roll' 时是正常掷；phase==='move' 时再调 = 付费重掷（替换点数）。
 * 返回点数 1..6。之后看 legalMoves：有就 move，没有就 passTurn。
 */
export function roll(s: MatchState): number {
  if (s.phase === 'over') throw new Error('goti: match is over');
  if (s.phase === 'roll') s.lastCaptures = [];
  const r = nextRand(s);
  const die = mercyActive(s)
    ? r < 1 / 3
      ? 6
      : 1 + Math.floor(((r - 1 / 3) / (2 / 3)) * 5)
    : 1 + Math.floor(r * 6);
  s.die = Math.min(6, Math.max(1, die));
  s.phase = 'move';
  s.rollNo++;
  current(s).rolls++;
  return s.die;
}

/** 重掷（只能在已掷骰、未走子时）。 */
export function reroll(s: MatchState): number {
  if (s.phase !== 'move') throw new Error('goti: nothing to reroll');
  return roll(s);
}

/** 直接指定点数（AI 前瞻 / 测试 / 教学关用），不消耗随机数。 */
export function setDie(s: MatchState, die: number): void {
  if (s.phase === 'over') throw new Error('goti: match is over');
  if (!Number.isInteger(die) || die < 1 || die > 6) throw new Error('goti: bad die');
  if (s.phase === 'roll') s.lastCaptures = [];
  s.die = die;
  s.phase = 'move';
}

// ---------- 走子 / 换人 ----------

/** 结算本次点数对连 6、保底计数的影响。 */
function settleDie(s: MatchState, me: PlayerState, die: number, wasEmpty: boolean): void {
  s.streak = die === 6 ? s.streak + 1 : 0;
  me.noSix = wasEmpty && die !== 6 ? me.noSix + 1 : 0;
}

function endTurn(s: MatchState, why: PassWhy, ev: GameEvent[]): void {
  const me = current(s);
  s.turn = (s.turn + 1) % s.players.length;
  s.turnNo++;
  s.streak = 0;
  s.die = null;
  s.phase = 'roll';
  const nx = current(s);
  ev.push({ t: 'pass', color: me.color, next: nx.color, why });
  for (let t = 0; t < nx.shield.length; t++) {
    const left = nx.shield[t]!;
    if (left <= 0) continue;
    nx.shield[t] = left - 1;
    if (left === 1) ev.push({ t: 'shieldEnd', color: nx.color, token: t });
  }
}

function extraRoll(s: MatchState, why: ExtraWhy, ev: GameEvent[]): void {
  s.die = null;
  s.phase = 'roll';
  ev.push({ t: 'extra', color: current(s).color, why });
}

/** 走当前玩家的第 token 个子。非法会 throw（先用 legalMoves 判断）。 */
export function move(s: MatchState, token: number): GameEvent[] {
  if (s.phase !== 'move' || s.die === null) throw new Error('goti: roll first');
  if (isForfeit(s)) throw new Error('goti: third six is forfeited, call passTurn');
  const die = s.die;
  const to = destOf(s, token, die);
  if (to === null) throw new Error(`goti: illegal move token ${token} die ${die}`);
  const me = current(s);
  const from = me.pos[token]!;
  const wasEmpty = noneOnBoard(me);
  const ev: GameEvent[] = [];
  const path: number[] = [];
  if (from === YARD) path.push(0);
  else for (let p = from + 1; p <= to; p++) path.push(p);
  me.pos[token] = to;
  ev.push({ t: 'move', color: me.color, token, from, to, path, exit: from === YARD });
  if (from <= LAST_TRACK && to > LAST_TRACK) ev.push({ t: 'enterColumn', color: me.color, token });

  let captured = false;
  const abs = absCell(me.color, to);
  if (abs !== null && !SAFE.has(abs)) {
    for (const o of s.players) {
      if (o.color === me.color) continue;
      for (let k = 0; k < o.pos.length; k++) {
        const q = o.pos[k]!;
        if (q < 0 || q > LAST_TRACK || (o.color * 13 + q) % TRACK_LEN !== abs || o.shield[k]! > 0)
          continue;
        o.pos[k] = YARD;
        o.lost++;
        me.captures++;
        captured = true;
        s.lastCaptures.push({
          by: me.color,
          byToken: token,
          color: o.color,
          token: k,
          progress: q,
        });
        ev.push({
          t: 'capture',
          color: me.color,
          token,
          victim: o.color,
          victimToken: k,
          progress: q,
        });
      }
    }
  }
  if (to < HOME) {
    const count = me.pos.reduce((n, x) => n + (x === to ? 1 : 0), 0);
    if (count >= 2) ev.push({ t: 'jodi', color: me.color, progress: to, count });
  }
  const reached = to === HOME;
  if (reached) {
    me.shield[token] = 0;
    ev.push({ t: 'home', color: me.color, token, homeCount: homeCount(me) });
  }
  settleDie(s, me, die, wasEmpty);
  if (reached && homeCount(me) === me.pos.length) {
    s.winner = me.color;
    s.phase = 'over';
    s.die = null;
    ev.push({ t: 'win', color: me.color });
    return ev;
  }
  if (captured) extraRoll(s, 'capture', ev);
  else if (reached) extraRoll(s, 'home', ev);
  else if (die === 6) extraRoll(s, 'six', ev);
  else endTurn(s, 'moved', ev);
  return ev;
}

/** 无子可走（或第三个 6）时结束这次掷骰。还有子可走时会 throw。 */
export function passTurn(s: MatchState): GameEvent[] {
  if (s.phase !== 'move' || s.die === null) throw new Error('goti: roll first');
  const me = current(s);
  const ev: GameEvent[] = [];
  if (isForfeit(s)) {
    ev.push({ t: 'tripleSix', color: me.color });
    me.noSix = 0;
    endTurn(s, 'tripleSix', ev);
    return ev;
  }
  if (legalMoves(s).length > 0) throw new Error('goti: a move is available');
  const die = s.die;
  settleDie(s, me, die, noneOnBoard(me));
  if (die === 6) extraRoll(s, 'six', ev);
  else endTurn(s, 'noMove', ev);
  return ev;
}

// ---------- 付费道具 ----------

/** 给主环上的子加护盾（3 个己方回合）。营地/直道/到家的子不需要，返回 false。 */
export function applyShield(s: MatchState, color: number, token: number, turns = 3): boolean {
  if (s.phase === 'over') return false;
  const p = playerOf(s, color);
  const pos = p.pos[token];
  if (pos === undefined || pos < 0 || pos > LAST_TRACK) return false;
  p.shield[token] = turns;
  return true;
}

/** 当前可复活的子（最近一次 move 里被吃的，可按颜色过滤）。 */
export function revivable(s: MatchState, color?: number): CaptureInfo[] {
  if (s.phase === 'over') return [];
  return s.lastCaptures.filter((x) => color === undefined || x.color === color);
}

/**
 * 复活：把刚被吃的子放回原位。只在被吃之后、下一次掷骰之前有效。
 * progress 可省略；传了就必须和被吃时一致。成功返回 true。
 */
export function revive(s: MatchState, color: number, token: number, progress?: number): boolean {
  if (s.phase === 'over') return false;
  const i = s.lastCaptures.findIndex((x) => x.color === color && x.token === token);
  const info = s.lastCaptures[i];
  if (!info || (progress !== undefined && progress !== info.progress)) return false;
  const p = playerOf(s, color);
  if (p.pos[token] !== YARD) return false;
  p.pos[token] = info.progress;
  p.lost = Math.max(0, p.lost - 1);
  s.lastCaptures.splice(i, 1);
  return true;
}

// ---------- 结算 / UI 辅助 ----------

export interface Placement {
  color: number;
  place: number; // 1 起
  home: number;
  progress: number;
  captures: number;
}

/** 名次：赢家第一，其余按 到家数 → 进度分 → 吃子数 → 颜色。比赛中途也可调用。 */
export function placements(s: MatchState): Placement[] {
  const rows = s.players.map((p) => ({
    color: p.color,
    place: 0,
    home: homeCount(p),
    progress: progressSum(p),
    captures: p.captures,
  }));
  rows.sort(
    (a, b) =>
      +(b.color === s.winner) - +(a.color === s.winner) ||
      b.home - a.home ||
      b.progress - a.progress ||
      b.captures - a.captures ||
      a.color - b.color,
  );
  rows.forEach((r, i) => (r.place = i + 1));
  return rows;
}

export interface TokenRef {
  color: number;
  token: number;
}

/** 场上（主环 + 直道）共用同一格的棋子分组，UI 配合 stackOffsets 扇开。key 唯一标识格子。 */
export function stacks(s: MatchState): { key: string; tokens: TokenRef[] }[] {
  const m = new Map<string, TokenRef[]>();
  for (const p of s.players) {
    p.pos.forEach((q, token) => {
      if (q < 0 || q >= HOME) return;
      const a = absCell(p.color, q);
      const key = a !== null ? `t${a}` : `h${p.color}_${q}`;
      const list = m.get(key) ?? [];
      list.push({ color: p.color, token });
      m.set(key, list);
    });
  }
  return [...m].map(([key, tokens]) => ({ key, tokens }));
}
