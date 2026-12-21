/**
 * 好友房间的纯逻辑（不依赖 Durable Object，可直接单测）。
 * 房间对象（room.ts）负责 WebSocket 和存储，把“谁连上/断开/发了什么”交给这里，
 * 这里改状态并返回要发出去的消息。时间都由调用方传入。
 */
import { chooseMove } from '../../../../games/goti/src/logic/ai';
import {
  createMatch,
  current,
  isForfeit,
  legalMoves,
  move as ludoMove,
  passTurn,
  placements,
  roll as ludoRoll,
  type MatchState,
} from '../../../../games/goti/src/logic/rules';
import { PARTY_GAMES, type PartyGameDef, type PartyKind } from './games';
import type { PartyPlayer } from './ticket';

export const LIMITS = {
  /** 倒计时：开始后多久正式开打 */
  countdownMs: 3500,
  /** race 结束后还收多久的迟到消息（网络延迟） */
  graceMs: 2000,
  ludoRollMs: 15_000,
  ludoMoveMs: 12_000,
  /** 托管（掉线 / 连续超时）座位的出手间隔 */
  ludoBotMs: 1100,
  /** 连续超时几次转托管 */
  ludoStrikes: 2,
  /** 没人在线多久后房间作废 */
  idleMs: 30 * 60_000,
  /** 房间最长寿命 */
  maxAgeMs: 6 * 3600_000,
  emoteGapMs: 800,
  /** 客户端报分的比分游戏：两次报分至少隔这么久 */
  scoreGapMs: 250,
  /** turns（carrom）：每杆瞄准时间、托管出手前的停顿、转托管的连续超时次数 */
  turnAimMs: 25_000,
  turnBotMs: 1500,
  turnStrikes: 2,
  /** 瞄准同步（给对手看母子和瞄准线）至少隔这么久一条 */
  aimGapMs: 80,
};

export const EMOTES = 8;

export interface Member extends PartyPlayer {
  online: boolean;
  joinedAt: number;
}

export interface RaceSeat {
  moves: number[][];
  score: number;
  over: boolean;
  /** 客户端报分的游戏：上次收分的时间（限频） */
  at?: number;
}

export interface LudoSeat {
  color: number;
  pid: string;
  name: string;
  /** 托管中（掉线、离开、连续超时） */
  bot: boolean;
  strikes: number;
}

export interface TurnSeat {
  seat: number;
  pid: string;
  name: string;
  bot: boolean;
  strikes: number;
}

export interface Result {
  pid: string;
  name: string;
  score: number;
  place: number;
}

export interface RoomState {
  v: 1;
  code: string;
  gameId: string;
  kind: PartyKind;
  host: string;
  createdAt: number;
  /** 最后一次有人在线的时间（空房间按它过期） */
  aliveAt: number;
  status: 'lobby' | 'playing' | 'ended';
  members: Member[];
  opts: { duration: number; tokens: 2 | 4 };
  round: number;
  race: {
    seed: number;
    startAt: number;
    endAt: number;
    seats: Record<string, RaceSeat>;
  } | null;
  ludo: {
    s: MatchState;
    seats: LudoSeat[];
    seq: number;
    deadline: number;
  } | null;
  /** turns（carrom）：服务器上的对局；s 由该游戏的 TurnRules 定义 */
  turns?: {
    s: unknown;
    seats: TurnSeat[];
    seq: number;
    deadline: number;
    aimAt?: number;
  } | null;
  results: Result[] | null;
  emoteAt: Record<string, number>;
}

/** 发给谁：不写 to 就是所有在线的人 */
export interface Out {
  to?: string;
  m: Record<string, unknown>;
}

export class PartyError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export function gameDef(gameId: string): PartyGameDef {
  const d = PARTY_GAMES[gameId];
  if (!d) throw new PartyError('GAME_UNSUPPORTED');
  return d;
}

export function newRoom(code: string, gameId: string, host: PartyPlayer, now: number): RoomState {
  const def = gameDef(gameId);
  return {
    v: 1,
    code,
    gameId,
    kind: def.kind,
    host: host.pid,
    createdAt: now,
    aliveAt: now,
    status: 'lobby',
    members: [{ ...host, online: false, joinedAt: now }],
    opts: { duration: def.durations?.[0] ?? 120, tokens: 2 },
    round: 0,
    race: null,
    ludo: null,
    turns: null,
    results: null,
    emoteAt: {},
  };
}

const rand32 = () => crypto.getRandomValues(new Uint32Array(1))[0]!;

// ─────────────────────────── 视图

/** 房间概况（大厅分享卡、加入前预览用，不含对局细节） */
export function summary(st: RoomState) {
  const host = st.members.find((m) => m.pid === st.host);
  return {
    code: st.code,
    gameId: st.gameId,
    kind: st.kind,
    status: st.status,
    host: host?.name ?? null,
    players: st.members.length,
    max: gameDef(st.gameId).maxPlayers,
  };
}

export function roomView(st: RoomState) {
  const def = gameDef(st.gameId);
  return {
    t: 'room',
    code: st.code,
    gameId: st.gameId,
    kind: st.kind,
    host: st.host,
    status: st.status,
    round: st.round,
    opts: st.opts,
    durations: def.durations ?? null,
    min: def.minPlayers,
    max: def.maxPlayers,
    members: st.members.map((m) => ({
      pid: m.pid,
      name: m.name,
      av: m.av,
      lv: m.lv,
      online: m.online,
    })),
    results: st.results,
  };
}

/** 刚连上（或重连）的人需要的对局快照 */
function syncFor(st: RoomState, pid: string, now: number): Out[] {
  const out: Out[] = [];
  if (st.race && st.status === 'playing') {
    const me = st.race.seats[pid];
    out.push({
      to: pid,
      m: {
        t: 'race:start',
        seed: st.race.seed,
        startIn: st.race.startAt - now,
        endIn: st.race.endAt - now,
        round: st.round,
        moves: me?.moves ?? null,
        scores: raceScores(st),
      },
    });
  }
  if (st.ludo && st.status === 'playing') {
    const L = st.ludo;
    out.push({
      to: pid,
      m: {
        t: 'ludo:sync',
        round: st.round,
        seq: L.seq,
        seats: L.seats.map(({ color, pid: p, name, bot }) => ({ color, pid: p, name, bot })),
        state: { ...L.s, rng: 0 },
      },
    });
    out.push({ to: pid, m: turnMsg(st, now) });
  }
  if (st.turns && st.status === 'playing') {
    const T = st.turns;
    out.push({
      to: pid,
      m: {
        t: 'turn:sync',
        round: st.round,
        seq: T.seq,
        seats: T.seats.map(({ seat, pid: p, name, bot }) => ({ seat, pid: p, name, bot })),
        state: T.s,
      },
    });
    out.push({ to: pid, m: tTurnMsg(st, now) });
  }
  return out;
}

function raceScores(st: RoomState) {
  const r = st.race!;
  return Object.entries(r.seats).map(([pid, s]) => ({ pid, score: s.score, over: s.over }));
}

// ─────────────────────────── 成员

export function connect(st: RoomState, p: PartyPlayer, now: number): Out[] {
  const def = gameDef(st.gameId);
  let m = st.members.find((x) => x.pid === p.pid);
  if (!m) {
    if (st.status === 'playing') throw new PartyError('IN_PROGRESS');
    if (st.members.length >= def.maxPlayers) throw new PartyError('ROOM_FULL');
    m = { ...p, online: true, joinedAt: now };
    st.members.push(m);
  } else {
    m.name = p.name;
    m.av = p.av;
    m.lv = p.lv;
    m.online = true;
  }
  st.aliveAt = now;
  if (!st.members.some((x) => x.pid === st.host && x.online)) st.host = p.pid;
  const out: Out[] = [{ m: roomView(st) }];
  // 回来的人重新接管自己的座位（快照里带着新的回合时间，不用另发 ludo:turn）
  takeBack(st, p.pid, now, out, false);
  out.push(...syncFor(st, p.pid, now));
  return out;
}

/**
 * 玩家从托管手里拿回自己的座位：清掉超时次数；正轮到他时，把只剩托管那 1 秒多的回合时间
 * 补回正常长度，让他来得及自己点。
 */
function takeBack(st: RoomState, pid: string, now: number, out: Out[], announce = true) {
  if (st.turns) return tTakeBack(st, pid, now, out, announce);
  const L = st.ludo;
  const seat = L?.seats.find((s) => s.pid === pid);
  if (!L || !seat || st.status !== 'playing') return;
  const wasBot = seat.bot;
  seat.strikes = 0;
  if (!wasBot) return;
  seat.bot = false;
  out.push({ m: { t: 'ludo:seat', color: seat.color, bot: false } });
  if (current(L.s).color === seat.color && L.s.phase !== 'over') {
    const full = L.s.phase === 'roll' ? LIMITS.ludoRollMs : LIMITS.ludoMoveMs;
    if (L.deadline < now + full) {
      L.deadline = now + full;
      if (announce) out.push({ m: turnMsg(st, now) });
    }
  }
}

export function disconnect(st: RoomState, pid: string, now: number): Out[] {
  const m = st.members.find((x) => x.pid === pid);
  if (!m) return [];
  m.online = false;
  st.aliveAt = now;
  const out: Out[] = [];
  passHost(st);
  const ts = st.turns?.seats.find((s) => s.pid === pid);
  if (ts && st.status === 'playing' && !ts.bot) {
    ts.bot = true;
    out.push({ m: { t: 'turn:seat', seat: ts.seat, bot: true } });
    const T = st.turns!;
    if (turnRules(st).turn(T.s) === ts.seat)
      T.deadline = Math.min(T.deadline, now + LIMITS.turnBotMs);
  }
  const seat = st.ludo?.seats.find((s) => s.pid === pid);
  if (seat && st.status === 'playing' && !seat.bot) {
    seat.bot = true;
    out.push({ m: { t: 'ludo:seat', color: seat.color, bot: true } });
    // 正轮到他：马上交给托管
    if (current(st.ludo!.s).color === seat.color)
      st.ludo!.deadline = Math.min(st.ludo!.deadline, now + LIMITS.ludoBotMs);
  }
  out.unshift({ m: roomView(st) });
  return out;
}

/** 主动离开：对局外直接移出房间；对局中保留座位（托管）。 */
export function leave(st: RoomState, pid: string, now: number): Out[] {
  if (st.status === 'playing') return disconnect(st, pid, now);
  st.members = st.members.filter((x) => x.pid !== pid);
  passHost(st);
  return [{ m: roomView(st) }];
}

function passHost(st: RoomState) {
  if (st.members.some((x) => x.pid === st.host && x.online)) return;
  const next = st.members.find((x) => x.online) ?? st.members[0];
  if (next) st.host = next.pid;
}

// ─────────────────────────── 消息

export function handle(st: RoomState, pid: string, msg: unknown, now: number): Out[] {
  if (!msg || typeof msg !== 'object') throw new PartyError('BAD_MESSAGE');
  const m = msg as Record<string, unknown>;
  if (!st.members.some((x) => x.pid === pid)) throw new PartyError('NOT_MEMBER');
  switch (m.t) {
    case 'ping':
      return [{ to: pid, m: { t: 'pong', now } }];
    case 'opts':
      return setOpts(st, pid, m);
    case 'start':
      return start(st, pid, now);
    case 'leave':
      return leave(st, pid, now);
    case 'emote': {
      const e = m.e;
      if (!Number.isInteger(e) || (e as number) < 0 || (e as number) >= EMOTES) return [];
      if (now - (st.emoteAt[pid] ?? 0) < LIMITS.emoteGapMs) return [];
      st.emoteAt[pid] = now;
      return [{ m: { t: 'emote', pid, e } }];
    }
    case 'place':
      return racePlace(st, pid, m, now);
    case 'score':
      return raceScore(st, pid, m, now);
    case 'roll':
    case 'move':
      return ludoIntent(st, pid, m, now);
    case 'turn':
      return turnIntent(st, pid, m, now);
    case 'aim':
      return turnAim(st, pid, m, now);
    case 'back': {
      // 托管中的玩家点了屏幕：把座位还给他
      if (st.status !== 'playing' || (!st.ludo && !st.turns)) return [];
      const out: Out[] = [];
      takeBack(st, pid, now, out);
      return out;
    }
    default:
      throw new PartyError('BAD_MESSAGE');
  }
}

function setOpts(st: RoomState, pid: string, m: Record<string, unknown>): Out[] {
  if (pid !== st.host) throw new PartyError('NOT_HOST');
  if (st.status === 'playing') throw new PartyError('IN_PROGRESS');
  const def = gameDef(st.gameId);
  if (typeof m.duration === 'number' && def.durations?.includes(m.duration))
    st.opts.duration = m.duration;
  if (m.tokens === 2 || m.tokens === 4) st.opts.tokens = m.tokens;
  return [{ m: roomView(st) }];
}

function start(st: RoomState, pid: string, now: number): Out[] {
  if (pid !== st.host) throw new PartyError('NOT_HOST');
  if (st.status === 'playing') throw new PartyError('IN_PROGRESS');
  const def = gameDef(st.gameId);
  // 只带在线的人开局；不在线的从房间里移走
  st.members = st.members.filter((x) => x.online);
  if (st.members.length < def.minPlayers) throw new PartyError('NEED_PLAYERS');
  st.status = 'playing';
  st.round++;
  st.results = null;
  const out: Out[] = [{ m: roomView(st) }];
  if (st.kind === 'race') {
    const seed = rand32();
    const startAt = now + LIMITS.countdownMs;
    st.race = {
      seed,
      startAt,
      endAt: startAt + st.opts.duration * 1000,
      seats: Object.fromEntries(
        st.members.map((x) => [x.pid, { moves: [], score: 0, over: false }]),
      ),
    };
    st.ludo = null;
    st.turns = null;
    for (const x of st.members) out.push(...syncFor(st, x.pid, now));
  } else if (st.kind === 'turns') {
    const rules = turnRules(st);
    const seats: TurnSeat[] = st.members.map((x, i) => ({
      seat: i,
      pid: x.pid,
      name: x.name,
      bot: false,
      strikes: 0,
    }));
    const s = rules.create(rand32() | 0, { tokens: st.opts.tokens, first: rand32() % 2 });
    st.turns = { s, seats, seq: 0, deadline: now + LIMITS.countdownMs + LIMITS.turnAimMs };
    st.race = null;
    st.ludo = null;
    for (const x of st.members) out.push(...syncFor(st, x.pid, now));
  } else {
    const n = st.members.length;
    const colors = n === 2 ? [0, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3];
    const seats: LudoSeat[] = st.members.map((x, i) => ({
      color: colors[i]!,
      pid: x.pid,
      name: x.name,
      bot: false,
      strikes: 0,
    }));
    const first = colors[rand32() % n]!;
    const s = createMatch({
      seats: seats.map((x) => ({ color: x.color, kind: 'human' as const })),
      tokens: st.opts.tokens,
      seed: rand32() | 0,
      first,
    });
    st.ludo = { s, seats, seq: 0, deadline: now + LIMITS.countdownMs + LIMITS.ludoRollMs };
    st.race = null;
    st.turns = null;
    for (const x of st.members) out.push(...syncFor(st, x.pid, now));
  }
  return out;
}

// ─────────────────────────── race：同种子比分

const raceGames = new WeakMap<RaceSeat, { n: number; g: unknown }>();

function raceGame(st: RoomState, seat: RaceSeat) {
  const rules = gameDef(st.gameId).race!;
  let c = raceGames.get(seat);
  if (!c || c.n !== seat.moves.length) {
    // 房间对象休眠后内存没了：按种子重放一遍
    const g = rules.create(st.race!.seed);
    for (const mv of seat.moves) rules.apply(g, mv);
    c = { n: seat.moves.length, g };
    raceGames.set(seat, c);
  }
  return { rules, c };
}

function racePlace(st: RoomState, pid: string, m: Record<string, unknown>, now: number): Out[] {
  const r = st.race;
  if (st.status !== 'playing' || !r) throw new PartyError('NOT_PLAYING');
  const seat = r.seats[pid];
  if (!seat) throw new PartyError('NOT_PLAYING');
  if (now < r.startAt - 500 || now > r.endAt + LIMITS.graceMs) throw new PartyError('TIME_UP');
  const n = m.n;
  const mv = m.mv;
  if (!Number.isInteger(n) || !Array.isArray(mv) || mv.length > 8)
    throw new PartyError('BAD_MESSAGE');
  if ((n as number) < seat.moves.length) return []; // 重发的旧步，忽略
  const { rules, c } = raceGame(st, seat);
  if (n !== seat.moves.length || seat.over || seat.moves.length >= rules.maxMoves) {
    return [{ to: pid, m: { t: 'race:reject', n: seat.moves.length, moves: seat.moves } }];
  }
  if (!rules.apply(c.g, mv as number[])) {
    return [{ to: pid, m: { t: 'race:reject', n: seat.moves.length, moves: seat.moves } }];
  }
  seat.moves.push((mv as number[]).slice());
  c.n = seat.moves.length;
  seat.score = rules.score(c.g);
  seat.over = rules.over(c.g);
  const out: Out[] = [{ m: { t: 'race:score', pid, score: seat.score, over: seat.over } }];
  if (Object.values(r.seats).every((s) => s.over)) out.push(...finishRace(st));
  return out;
}

/** 动作类游戏：客户端报分。只增不减、不超过上限、限频；over 之后不再收。 */
function raceScore(st: RoomState, pid: string, m: Record<string, unknown>, now: number): Out[] {
  const r = st.race;
  if (st.status !== 'playing' || !r) throw new PartyError('NOT_PLAYING');
  const cap = gameDef(st.gameId).scoreCap;
  if (!cap) throw new PartyError('BAD_MESSAGE');
  const seat = r.seats[pid];
  if (!seat) throw new PartyError('NOT_PLAYING');
  if (now < r.startAt - 500 || now > r.endAt + LIMITS.graceMs) throw new PartyError('TIME_UP');
  const score = m.score;
  if (!Number.isInteger(score) || (score as number) < 0) throw new PartyError('BAD_MESSAGE');
  if (seat.over) return [];
  const over = m.over === true;
  if (!over && seat.at !== undefined && now - seat.at < LIMITS.scoreGapMs) return [];
  seat.at = now;
  const limit = cap.base + Math.ceil((cap.perSec * Math.max(0, now - r.startAt)) / 1000);
  const next = Math.min(Math.max(seat.score, score as number), limit);
  if (next === seat.score && !over) return [];
  seat.score = next;
  seat.over = over;
  const out: Out[] = [{ m: { t: 'race:score', pid, score: seat.score, over: seat.over } }];
  if (Object.values(r.seats).every((s) => s.over)) out.push(...finishRace(st));
  return out;
}

function finishRace(st: RoomState): Out[] {
  const r = st.race!;
  const rows = Object.entries(r.seats).map(([pid, s]) => ({
    pid,
    name: st.members.find((x) => x.pid === pid)?.name ?? `Player ${pid.slice(-4)}`,
    score: s.score,
    place: 0,
  }));
  rows.sort((a, b) => b.score - a.score);
  rows.forEach(
    (x, i) => (x.place = i > 0 && rows[i - 1]!.score === x.score ? rows[i - 1]!.place : i + 1),
  );
  st.results = rows;
  st.status = 'ended';
  return [{ m: { t: 'race:end', round: st.round, results: rows } }, { m: roomView(st) }];
}

// ─────────────────────────── ludo：Goti Raja 好友对战

function seatOf(st: RoomState, color: number) {
  return st.ludo!.seats.find((x) => x.color === color)!;
}

function turnMsg(st: RoomState, now: number) {
  const L = st.ludo!;
  return {
    t: 'ludo:turn',
    seq: L.seq,
    color: current(L.s).color,
    phase: L.s.phase,
    left: Math.max(0, L.deadline - now),
  };
}

function act(st: RoomState, a: Record<string, unknown>): Out {
  const L = st.ludo!;
  L.seq++;
  return { m: { t: 'ludo:act', seq: L.seq, ...a } };
}

function doRoll(st: RoomState): Out {
  const L = st.ludo!;
  const color = current(L.s).color;
  const die = ludoRoll(L.s);
  return act(st, { a: 'roll', color, die });
}

function doMove(st: RoomState, token: number): Out {
  const L = st.ludo!;
  const color = current(L.s).color;
  ludoMove(L.s, token);
  return act(st, { a: 'move', color, token });
}

/** 走完一步后：自动跳过没法走的情况，设好下一个出手的截止时间，或结束。 */
function ludoAdvance(st: RoomState, now: number, out: Out[], moveMs: number = LIMITS.ludoMoveMs) {
  const L = st.ludo!;
  for (let guard = 0; guard < 8; guard++) {
    if (L.s.phase === 'over') {
      out.push(...finishLudo(st));
      return;
    }
    if (L.s.phase === 'move' && (isForfeit(L.s) || legalMoves(L.s).length === 0)) {
      const color = current(L.s).color;
      passTurn(L.s);
      out.push(act(st, { a: 'pass', color }));
      continue;
    }
    break;
  }
  const seat = seatOf(st, current(L.s).color);
  const online = st.members.find((x) => x.pid === seat.pid)?.online ?? false;
  L.deadline =
    now +
    (seat.bot || !online ? LIMITS.ludoBotMs : L.s.phase === 'roll' ? LIMITS.ludoRollMs : moveMs);
  out.push({ m: turnMsg(st, now) });
}

function ludoIntent(st: RoomState, pid: string, m: Record<string, unknown>, now: number): Out[] {
  const L = st.ludo;
  if (st.status !== 'playing' || !L) throw new PartyError('NOT_PLAYING');
  const cur = current(L.s);
  const seat = seatOf(st, cur.color);
  if (seat.pid !== pid) throw new PartyError('NOT_YOUR_TURN');
  // 倒计时还没完
  if (L.s.rollNo === 0 && now < L.deadline - LIMITS.ludoRollMs) throw new PartyError('NOT_YET');
  const out: Out[] = [];
  if (m.t === 'roll') {
    if (L.s.phase !== 'roll') throw new PartyError('NOT_YOUR_TURN');
    out.push(doRoll(st));
  } else {
    const token = m.token;
    if (
      L.s.phase !== 'move' ||
      !Number.isInteger(token) ||
      !legalMoves(L.s).includes(token as number)
    )
      throw new PartyError('ILLEGAL_MOVE');
    out.push(doMove(st, token as number));
  }
  if (seat.bot || seat.strikes) {
    seat.strikes = 0;
    if (seat.bot) {
      seat.bot = false;
      out.push({ m: { t: 'ludo:seat', color: seat.color, bot: false } });
    }
  }
  ludoAdvance(st, now, out);
  return out;
}

function finishLudo(st: RoomState): Out[] {
  const L = st.ludo!;
  const rows = placements(L.s).map((p) => {
    const seat = seatOf(st, p.color);
    return { pid: seat.pid, name: seat.name, score: p.home, place: p.place, color: p.color };
  });
  st.results = rows;
  st.status = 'ended';
  return [{ m: { t: 'ludo:end', round: st.round, results: rows } }, { m: roomView(st) }];
}

// ─────────────────────────── 定时

/** 下一次需要叫醒房间的时间；null = 不用 */
export function nextWake(st: RoomState): number {
  const expire = Math.min(
    st.createdAt + LIMITS.maxAgeMs,
    st.members.some((m) => m.online) ? Infinity : st.aliveAt + LIMITS.idleMs,
  );
  let t = expire;
  if (st.status === 'playing' && st.race) t = Math.min(t, st.race.endAt + LIMITS.graceMs);
  if (st.status === 'playing' && st.ludo) t = Math.min(t, st.ludo.deadline);
  if (st.status === 'playing' && st.turns) t = Math.min(t, st.turns.deadline);
  return t;
}

export function expired(st: RoomState, now: number) {
  return (
    now >= st.createdAt + LIMITS.maxAgeMs ||
    (!st.members.some((m) => m.online) && now >= st.aliveAt + LIMITS.idleMs)
  );
}

export function tick(st: RoomState, now: number): Out[] {
  const out: Out[] = [];
  if (st.status === 'playing' && st.race && now >= st.race.endAt + LIMITS.graceMs)
    out.push(...finishRace(st));
  if (st.status === 'playing' && st.ludo && now >= st.ludo.deadline) {
    const L = st.ludo;
    const seat = seatOf(st, current(L.s).color);
    const online = st.members.find((x) => x.pid === seat.pid)?.online ?? false;
    if (!seat.bot && online) {
      seat.strikes++;
      if (seat.strikes >= LIMITS.ludoStrikes) {
        seat.bot = true;
        out.push({ m: { t: 'ludo:seat', color: seat.color, bot: true } });
      }
    }
    if (L.s.phase === 'roll') out.push(doRoll(st));
    else if (L.s.phase === 'move') {
      const legal = legalMoves(L.s);
      const pick = legal.length ? chooseMove(L.s, 'normal') : -1;
      if (legal.length) out.push(doMove(st, legal.includes(pick) ? pick : legal[0]!));
    }
    // 人在线、只是掷骰超时：替他掷完后给短一点的时间自己选子
    ludoAdvance(st, now, out, 5000);
  }
  if (st.status === 'playing' && st.turns && now >= st.turns.deadline) {
    const T = st.turns;
    const rules = turnRules(st);
    const seat = T.seats[rules.turn(T.s)]!;
    const online = st.members.find((x) => x.pid === seat.pid)?.online ?? false;
    if (!seat.bot && online) {
      seat.strikes++;
      if (seat.strikes >= LIMITS.turnStrikes) {
        seat.bot = true;
        out.push({ m: { t: 'turn:seat', seat: seat.seat, bot: true } });
      }
    }
    tPlay(st, rules.bot(T.s), now, out);
  }
  return out;
}

// ─────────────────────────── turns：两人轮流出手（Carrom Adda）

function turnRules(st: RoomState) {
  const r = gameDef(st.gameId).turns;
  if (!r) throw new PartyError('GAME_UNSUPPORTED');
  return r;
}

function tTurnMsg(st: RoomState, now: number) {
  const T = st.turns!;
  return {
    t: 'turn:turn',
    seq: T.seq,
    seat: turnRules(st).turn(T.s),
    left: Math.max(0, T.deadline - now),
  };
}

function tTakeBack(st: RoomState, pid: string, now: number, out: Out[], announce: boolean) {
  const T = st.turns!;
  const seat = T.seats.find((s) => s.pid === pid);
  if (!seat || st.status !== 'playing') return;
  seat.strikes = 0;
  if (!seat.bot) return;
  seat.bot = false;
  out.push({ m: { t: 'turn:seat', seat: seat.seat, bot: false } });
  // 正轮到他：托管那 1.5 秒不够自己瞄，补回正常的瞄准时间（动画还没播完的部分照算）
  if (turnRules(st).turn(T.s) === seat.seat && T.deadline < now + LIMITS.turnAimMs) {
    T.deadline = Math.max(T.deadline, now) + LIMITS.turnAimMs - LIMITS.turnBotMs;
    if (announce) out.push({ m: tTurnMsg(st, now) });
  }
}

/** 下一杆：在服务器上打完，广播这一杆和打完后的局面，排好下一位的截止时间或结束 */
function tPlay(st: RoomState, mv: unknown, now: number, out: Out[]): boolean {
  const T = st.turns!;
  const rules = turnRules(st);
  const seat = rules.turn(T.s);
  const r = rules.play(T.s, mv);
  if (!r) return false;
  T.seq++;
  out.push({ m: { t: 'turn:move', seq: T.seq, seat, mv: r.mv, state: T.s } });
  if (rules.over(T.s)) {
    out.push(...finishTurns(st));
    return true;
  }
  const next = T.seats[rules.turn(T.s)]!;
  const online = st.members.find((x) => x.pid === next.pid)?.online ?? false;
  T.deadline = now + r.ms + (next.bot || !online ? LIMITS.turnBotMs : LIMITS.turnAimMs);
  out.push({ m: tTurnMsg(st, now) });
  return true;
}

function turnIntent(st: RoomState, pid: string, m: Record<string, unknown>, now: number): Out[] {
  const T = st.turns;
  if (st.status !== 'playing' || !T) throw new PartyError('NOT_PLAYING');
  const rules = turnRules(st);
  const seat = T.seats[rules.turn(T.s)]!;
  if (seat.pid !== pid) throw new PartyError('NOT_YOUR_TURN');
  if (m.seq !== T.seq) throw new PartyError('NOT_YOUR_TURN');
  // 上一杆的动画还没播完 / 开局倒计时还没完
  if (now < T.deadline - LIMITS.turnAimMs - 300 && !seat.bot) throw new PartyError('NOT_YET');
  const out: Out[] = [];
  if (seat.bot || seat.strikes) {
    seat.strikes = 0;
    if (seat.bot) {
      seat.bot = false;
      out.push({ m: { t: 'turn:seat', seat: seat.seat, bot: false } });
    }
  }
  if (!tPlay(st, m.mv, now, out)) throw new PartyError('ILLEGAL_MOVE');
  return out;
}

/** 瞄准同步：只转给别人，不改局面 */
function turnAim(st: RoomState, pid: string, m: Record<string, unknown>, now: number): Out[] {
  const T = st.turns;
  if (st.status !== 'playing' || !T) return [];
  const seat = T.seats[turnRules(st).turn(T.s)]!;
  if (seat.pid !== pid || m.seq !== T.seq) return [];
  if (T.aimAt !== undefined && now - T.aimAt < LIMITS.aimGapMs) return [];
  const a = m.a;
  if (
    !Array.isArray(a) ||
    a.length > 4 ||
    !a.every((v) => typeof v === 'number' && Number.isFinite(v))
  )
    return [];
  T.aimAt = now;
  return st.members
    .filter((x) => x.pid !== pid && x.online)
    .map((x) => ({ to: x.pid, m: { t: 'turn:aim', seat: seat.seat, a } }));
}

function finishTurns(st: RoomState): Out[] {
  const T = st.turns!;
  const rows = turnRules(st)
    .results(T.s)
    .map((p) => {
      const seat = T.seats[p.seat]!;
      return { pid: seat.pid, name: seat.name, score: p.score, place: p.place, seat: p.seat };
    })
    .sort((a, b) => a.place - b.place);
  st.results = rows;
  st.status = 'ended';
  return [{ m: { t: 'turn:end', round: st.round, results: rows } }, { m: roomView(st) }];
}
