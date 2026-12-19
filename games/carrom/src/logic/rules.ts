/**
 * Carrom Adda 规则引擎（纯逻辑、可序列化、完全确定）。1 人对 1 AI：
 * 玩家 0（人，白子）坐下方，玩家 1（AI，黑子）坐上方。
 *
 * 用法（UI 驱动）：
 *   const s = createMatch({ mode: 'classic', seed, level: 'normal' });
 *   每一杆（s.phase === 'aim'，s.turn 是出手方，母子已经摆在其底线上）：
 *     placeStriker(s, x)            拖动母子（返回实际落位的 x：夹进底线、自动避开子）
 *     shoot(s, {x, angle, power})   出手 → [shotStart]，phase 变 'moving'
 *     advance(s, 2)                 每帧调：推进 2 个物理步，返回这期间的 hit / cushion / pocket；
 *                                   停稳的那一次调用会把结算事件接在后面，phase 回到 'aim' 或 'over'
 *   不要动画时：playShot(s, shot) = shoot + 跑到停稳 + 结算，一次返回全部事件。
 *   结算事件的最后一条一定是 turn（下一杆谁打，extra=是否连杆）或 matchEnd。
 *   存档：整个 MatchState 就是纯 JSON，任何时刻（包括球还在滚）JSON 存取后都能原样继续。
 *
 * 规则（RULES / RULE_LINES 里有给 UI 展示的版本）：
 *  1. 自己的子进洞 → 得一子，连杆。
 *  2. 对方的子进洞 → 算对方的；这一杆如果没有同时打进自己的子，换人。
 *  3. 皇后（红子）：自己至少已有一子进洞（含同一杆打进的）才能拿皇后，否则皇后摆回中心、换人。
 *     拿到皇后后必须“盖后”（cover）：同一杆或紧接着的下一杆再打进一个自己的子，
 *     皇后就归自己；否则皇后摆回中心。只打进皇后的那一杆也算连杆（去打盖后那一杆）。
 *  4. 犯规 = 母子进洞：本杆打进的自己的子全部摆回，再罚回一个之前打进的子
 *     （一个都没有就记一个“欠子” due，以后打进的第一个子拿去还）；本杆打进的 / 待盖的皇后摆回；
 *     对方的子照样算对方的；换人。
 *  5. 摆回的子放在正中心，被占了就放最近的空位。
 *  6. 胜利：先把自己的子全部打进，且皇后已经被盖（不管是谁盖的）。
 *     皇后还没被盖就打进自己最后一子 → 犯规：这个子摆回，再罚回一子，换人。
 *     把对方最后一子打进去：皇后已盖 → 对方直接获胜；皇后没盖 → 这个子摆回中心，不另外罚。
 *  7. 计分（结果页）：胜方得分 = 对方留在台面上的子数（至少 1）+ 自己盖了皇后再加 3。单盘定胜负。
 *
 * 道具钩子（次数限制由场景自己管）：
 *  - undoShot(s)      “重打这一杆”：回到人类最近一次出手之前（phase 'aim'，可以重新摆、重新瞄）。
 *                     快照在人类 shoot 时保存，只能撤一次；人类再出下一杆时被新快照覆盖。
 *  - continueMatch(s) “复活”：人类刚输掉时调用，AI 最后打进的那个子摆回中心，
 *                     比赛继续，由人类出手（如果这一杆又没进，照常轮到 AI）。
 *  - 瞄准线：previewOf(s, shot, maxBounces) —— 免费线 maxBounces=0，付费加长线 1~3。
 */
import {
  type BoardState,
  type DiscKind,
  type Mode,
  type PhysEvent,
  type Shot,
  type ShotPreview,
  CENTER,
  COINS,
  QUEEN_ID,
  STRIKER_ID,
  cloneBoard,
  createBoard,
  freeStrikerX,
  launch,
  legalShot,
  previewShot,
  returnToCenter,
  setStriker,
  step,
} from './physics';

export type { Mode, Shot } from './physics';
export type AiLevel = 'easy' | 'normal' | 'hard' | 'ustad';
export type SeatKind = 'human' | 'ai';
export type Phase = 'aim' | 'moving' | 'over';
export type Color = 'white' | 'black';
export type QueenState = 'board' | 'pending' | 'covered';

/** 给 UI 用的规则数据。 */
export const RULES = {
  coins: COINS,
  queenPoints: 3,
  /** 拿皇后之前至少要有几个自己的子进洞。 */
  queenNeedsCoins: 1,
  /** 母子进洞罚回几个子。 */
  foulPenalty: 1,
  /** 皇后未盖就打进最后一子：该子摆回 + 再罚几个。 */
  lastCoinPenalty: 1,
} as const;

/** 玩法说明（英文短句，按顺序展示；需要本地化时用 key）。 */
export const RULE_LINES: readonly { key: string; text: string }[] = [
  { key: 'goal', text: 'Pocket all your coins before your rival. You play white.' },
  { key: 'own', text: 'Pocket your own coin: you score it and shoot again.' },
  { key: 'opp', text: "Pocket a rival's coin: it counts for the rival and your turn ends." },
  {
    key: 'queen',
    text: 'The red Queen can be taken once you have pocketed a coin. Cover it by pocketing one of your coins on the same or the very next shot, or it goes back to the centre.',
  },
  {
    key: 'foul',
    text: 'Striker in a pocket is a foul: coins from that shot come back, you return one more coin and lose the turn.',
  },
  {
    key: 'last',
    text: 'Do not pocket your last coin while the Queen is uncovered: it comes back with a penalty coin.',
  },
  {
    key: 'win',
    text: 'Winner scores 1 point per rival coin left on the board, +3 for covering the Queen.',
  },
];

export interface SeatDef {
  kind: SeatKind;
  level?: AiLevel;
}

export interface MatchOpts {
  mode?: Mode;
  seed: number;
  /** AI 等级（玩家 1），默认 normal。传了 seats 时忽略。 */
  level?: AiLevel;
  /** 先手，默认 0。 */
  first?: 0 | 1;
  /** 自定义两个座位（模拟器让 AI 对打用）。 */
  seats?: [SeatDef, SeatDef];
}

export interface PlayerState {
  kind: SeatKind;
  level: AiLevel | null;
  color: Color;
  /** 已经进洞、算在自己名下的子 id，按进洞顺序（罚回 / 复活时从末尾拿）。 */
  bag: number[];
  /** 欠子：罚子时一个都没有，记账，之后打进的子先拿来还。 */
  due: number;
  fouls: number;
  shots: number;
  /** 皇后是不是自己盖的。 */
  queen: boolean;
}

export interface ShotState {
  player: number;
  shot: Shot;
  /** 本杆进洞的圆盘 id（含母子 0），按顺序。 */
  pocketed: number[];
}

export interface MatchState {
  v: 1;
  mode: Mode;
  /** 每方子数（9 或 5）。 */
  coins: number;
  seed: number;
  board: BoardState;
  players: [PlayerState, PlayerState];
  /** 当前（或刚打完这一杆的）出手方。 */
  turn: number;
  phase: Phase;
  queen: QueenState;
  /** pending / covered 时是谁拿的。 */
  queenBy: number | null;
  /** phase==='moving' 时这一杆的进行状态。 */
  shot: ShotState | null;
  /** 已出手的总杆数。 */
  shotNo: number;
  /** 换人次数。 */
  turnNo: number;
  winner: number | null;
  /** 胜方得分（规则 7）。 */
  points: number;
  /** 用过几次 continueMatch / undoShot（场景据此限次、计费）。 */
  revives: number;
  undos: number;
  /** 人类最近一次出手前的快照（JSON 字符串），没有为 null。 */
  undo: string | null;
}

export type FoulReason = 'striker' | 'lastCoin';
export type ReturnWhy = 'foul' | 'penalty' | 'due' | 'lastCoin' | 'oppLast' | 'revive';
export type QueenReturnWhy = 'noCoin' | 'uncovered' | 'foul';

export type GameEvent =
  | { t: 'shotStart'; player: number; x: number; angle: number; power: number }
  /** 物理事件（见 physics.ts）：hit / cushion / pocket，带 step 序号。 */
  | PhysEvent
  /** player 得到一个子（id）；by = 实际把它打进去的人。 */
  | { t: 'scored'; player: number; id: number; by: number; total: number }
  | { t: 'queenPocketed'; player: number }
  | { t: 'queenCovered'; player: number }
  | { t: 'queenReturned'; x: number; y: number; why: QueenReturnWhy }
  | { t: 'foul'; player: number; reason: FoulReason }
  /** 罚子时没子可罚，记一个欠子；count = 现在一共欠几个。 */
  | { t: 'due'; player: number; count: number }
  /** 一个子从 player 名下摆回台面。 */
  | { t: 'coinReturned'; id: number; player: number; x: number; y: number; why: ReturnWhy }
  /** 下一杆由 player 打；extra = 连杆。 */
  | { t: 'turn'; player: number; extra: boolean }
  | { t: 'matchEnd'; winner: number; points: number; queenBonus: number };

// ---------- 创建 / 查询 ----------

export function createMatch(opts: MatchOpts): MatchState {
  const mode = opts.mode ?? 'classic';
  const seats: [SeatDef, SeatDef] = opts.seats ?? [
    { kind: 'human' },
    { kind: 'ai', level: opts.level ?? 'normal' },
  ];
  const mk = (seat: SeatDef, color: Color): PlayerState => ({
    kind: seat.kind,
    level: seat.kind === 'ai' ? (seat.level ?? 'normal') : null,
    color,
    bag: [],
    due: 0,
    fouls: 0,
    shots: 0,
    queen: false,
  });
  const s: MatchState = {
    v: 1,
    mode,
    coins: COINS[mode],
    seed: opts.seed >>> 0,
    board: createBoard(mode),
    players: [mk(seats[0], 'white'), mk(seats[1], 'black')],
    turn: opts.first ?? 0,
    phase: 'aim',
    queen: 'board',
    queenBy: null,
    shot: null,
    shotNo: 0,
    turnNo: 0,
    winner: null,
    points: 0,
    revives: 0,
    undos: 0,
    undo: null,
  };
  readyStriker(s);
  return s;
}

/** 深拷贝（不带撤销快照；AI 试算用）。 */
export function cloneState(s: MatchState): MatchState {
  const p = (x: PlayerState): PlayerState => ({ ...x, bag: x.bag.slice() });
  return {
    ...s,
    board: cloneBoard(s.board),
    players: [p(s.players[0]), p(s.players[1])],
    shot: s.shot
      ? { ...s.shot, shot: { ...s.shot.shot }, pocketed: s.shot.pocketed.slice() }
      : null,
    undo: null,
  };
}

export function current(s: MatchState): PlayerState {
  return s.players[s.turn as 0 | 1];
}

/** 某玩家已得几子 / 台面上还剩几子。 */
export function coinsPocketed(s: MatchState, player: number): number {
  return s.players[player as 0 | 1].bag.length;
}
export function coinsLeft(s: MatchState, player: number): number {
  return s.coins - s.players[player as 0 | 1].bag.length;
}

/** 该玩家现在能不能拿皇后（规则 3）。 */
export function queenEligible(s: MatchState, player: number): boolean {
  return s.queen === 'board' && coinsPocketed(s, player) >= RULES.queenNeedsCoins;
}

/** 该玩家下一杆是不是必须盖后。 */
export function mustCover(s: MatchState, player = s.turn): boolean {
  return s.queen === 'pending' && s.queenBy === player;
}

function colorOf(kind: DiscKind): Color | null {
  return kind === 'white' || kind === 'black' ? kind : null;
}

// 轮到 s.turn：把母子摆到其底线中点（被占就挪到最近的空位）
function readyStriker(s: MatchState): void {
  setStriker(s.board, s.turn, freeStrikerX(s.board, s.turn, CENTER));
}

// ---------- 出手 ----------

/** 瞄准阶段拖动母子；返回实际落位的 x。 */
export function placeStriker(s: MatchState, x: number): number {
  if (s.phase !== 'aim') return s.board.discs[STRIKER_ID]!.x;
  const fx = freeStrikerX(s.board, s.turn, x);
  setStriker(s.board, s.turn, fx);
  return fx;
}

/** 把一杆修成对当前出手方合法的（x 避开子、角度朝前、力度进范围）。 */
export function fixShot(s: MatchState, shot: Shot): Shot {
  // 母子自己不算障碍
  return legalShot(s.board, s.turn, shot);
}

/** 当前出手方的瞄准线预览（见 physics.previewShot）。 */
export function previewOf(s: MatchState, shot: Shot, maxBounces = 0): ShotPreview {
  return previewShot(s.board, s.turn, shot, maxBounces);
}

/**
 * 出手。shot 会先过 fixShot；返回 [shotStart]（phase 不是 'aim' 时返回空数组）。
 * snapshot=false 时不保存撤销快照（AI 试算用）。
 */
export function shoot(s: MatchState, shot: Shot, snapshot = true): GameEvent[] {
  if (s.phase !== 'aim') return [];
  const me = current(s);
  if (snapshot && me.kind === 'human') {
    const snap: MatchState = { ...s, undo: null };
    s.undo = JSON.stringify(snap);
  }
  const f = fixShot(s, shot);
  launch(s.board, s.turn, f);
  s.phase = 'moving';
  s.shot = { player: s.turn, shot: f, pocketed: [] };
  s.shotNo++;
  me.shots++;
  return [{ t: 'shotStart', player: s.turn, x: f.x, angle: f.angle, power: f.power }];
}

/**
 * 推进 steps 个物理步（每步 1/120 秒）。返回这期间的物理事件；
 * 停稳时把结算事件接在后面。phase 不是 'moving' 时返回空数组。
 * quiet=true 时不产生 hit / cushion 事件（AI 试算用）。
 */
export function advance(s: MatchState, steps = 2, quiet = false): GameEvent[] {
  if (s.phase !== 'moving' || !s.shot) return [];
  const ev: GameEvent[] = [];
  const phys: PhysEvent[] = [];
  for (let i = 0; i < steps; i++) {
    if (!step(s.board, phys, !quiet)) break;
  }
  for (const e of phys) {
    if (e.t === 'pocket') s.shot.pocketed.push(e.id);
    ev.push(e);
  }
  if (!s.board.moving) resolve(s, ev);
  return ev;
}

/**
 * 出手并直接跑到结算，返回全部事件。
 * quiet=true 是试算模式：不产生 hit / cushion 事件，也不保存撤销快照。
 */
export function playShot(s: MatchState, shot: Shot, quiet = false): GameEvent[] {
  const ev = shoot(s, shot, !quiet);
  while (s.phase === 'moving') {
    const more = advance(s, 240, quiet);
    for (const e of more) ev.push(e);
  }
  return ev;
}

// ---------- 结算 ----------

function resolve(s: MatchState, ev: GameEvent[]): void {
  const sh = s.shot!;
  const P = sh.player as 0 | 1;
  const O = (1 - P) as 0 | 1;
  const me = s.players[P];
  const op = s.players[O];
  const b = s.board;
  const N = s.coins;

  const own: number[] = [];
  const opp: number[] = [];
  let queenNow = false;
  let foul = false;
  for (const id of sh.pocketed) {
    if (id === STRIKER_ID) foul = true;
    else if (id === QUEEN_ID) queenNow = true;
    else if (colorOf(b.discs[id]!.kind) === me.color) own.push(id);
    else opp.push(id);
  }
  // 母子先拿走，摆回的子才不会被它挡住
  const striker = b.discs[STRIKER_ID]!;
  striker.on = false;
  striker.vx = 0;
  striker.vy = 0;

  const giveBack = (who: 0 | 1, id: number, why: ReturnWhy) => {
    const p = returnToCenter(b, id);
    ev.push({ t: 'coinReturned', id, player: who, x: p.x, y: p.y, why });
  };
  const queenBack = (why: QueenReturnWhy) => {
    const p = returnToCenter(b, QUEEN_ID);
    s.queen = 'board';
    s.queenBy = null;
    ev.push({ t: 'queenReturned', x: p.x, y: p.y, why });
  };
  const cover = () => {
    s.queen = 'covered';
    s.queenBy = P;
    me.queen = true;
    ev.push({ t: 'queenCovered', player: P });
  };
  // 罚回一个已得的子；没有就记欠子
  const penalty = (who: 0 | 1) => {
    const pl = s.players[who];
    const id = pl.bag.pop();
    if (id !== undefined) giveBack(who, id, 'penalty');
    else {
      pl.due++;
      ev.push({ t: 'due', player: who, count: pl.due });
    }
  };
  const payDues = (who: 0 | 1) => {
    const pl = s.players[who];
    while (pl.due > 0 && pl.bag.length > 0) {
      pl.due--;
      giveBack(who, pl.bag.pop()!, 'due');
    }
  };

  // 对方的子：不管犯不犯规都算对方的
  for (const id of opp) {
    op.bag.push(id);
    ev.push({ t: 'scored', player: O, id, by: P, total: op.bag.length });
  }

  let keep = false;
  if (foul) {
    me.fouls++;
    ev.push({ t: 'foul', player: P, reason: 'striker' });
    // 皇后先回中心，再摆子
    if (queenNow || s.queen === 'pending') queenBack('foul');
    for (const id of own) giveBack(P, id, 'foul');
    penalty(P);
  } else {
    for (const id of own) {
      me.bag.push(id);
      ev.push({ t: 'scored', player: P, id, by: P, total: me.bag.length });
    }
    if (queenNow) {
      ev.push({ t: 'queenPocketed', player: P });
      if (me.bag.length < RULES.queenNeedsCoins) queenBack('noCoin');
      else if (own.length > 0) cover();
      else {
        s.queen = 'pending';
        s.queenBy = P;
        keep = true;
      }
    } else if (s.queen === 'pending') {
      if (own.length > 0) cover();
      else queenBack('uncovered');
    }
    if (own.length > 0) keep = true;
    payDues(P);
    // 皇后没盖就清台
    if (me.bag.length === N && s.queen !== 'covered') {
      me.fouls++;
      ev.push({ t: 'foul', player: P, reason: 'lastCoin' });
      giveBack(P, me.bag.pop()!, 'lastCoin');
      for (let i = 0; i < RULES.lastCoinPenalty; i++) penalty(P);
      keep = false;
    }
  }
  payDues(O);
  // 对方最后一子被打进，但皇后没盖：摆回
  if (op.bag.length === N && s.queen !== 'covered') giveBack(O, op.bag.pop()!, 'oppLast');

  s.shot = null;
  const winner = me.bag.length === N ? P : op.bag.length === N ? O : null;
  if (winner !== null) {
    finish(s, winner, ev);
    return;
  }
  if (!keep) {
    s.turn = O;
    s.turnNo++;
  }
  s.phase = 'aim';
  readyStriker(s);
  ev.push({ t: 'turn', player: s.turn, extra: keep });
}

function finish(s: MatchState, winner: 0 | 1, ev: GameEvent[]): void {
  const loser = s.players[(1 - winner) as 0 | 1];
  const queenBonus = s.queenBy === winner && s.queen === 'covered' ? RULES.queenPoints : 0;
  s.winner = winner;
  s.points = Math.max(1, s.coins - loser.bag.length) + queenBonus;
  s.phase = 'over';
  ev.push({ t: 'matchEnd', winner, points: s.points, queenBonus });
}

// ---------- 道具钩子 ----------

export function canUndo(s: MatchState): boolean {
  return s.undo !== null && s.phase !== 'moving';
}

/**
 * 撤销人类最近一杆：盘面、比分、轮次全部回到那一杆出手之前（包括其后 AI 已经打的杆）。
 * 成功返回 true。撤销后快照清空，undos 计数 +1（revives 计数保持）。
 */
export function undoShot(s: MatchState): boolean {
  if (!canUndo(s)) return false;
  const snap = JSON.parse(s.undo!) as MatchState;
  const undos = s.undos + 1;
  const revives = s.revives;
  Object.assign(s, snap);
  s.undo = null;
  s.undos = undos;
  s.revives = revives;
  return true;
}

export function canContinue(s: MatchState, player = 0): boolean {
  return s.phase === 'over' && s.winner !== null && s.winner !== player;
}

/**
 * 复活：player（默认人类 0）刚输掉时，把胜方最后得到的那个子摆回中心，比赛继续，
 * 由 player 出手。返回 [coinReturned, turn]；不满足条件返回空数组。revives 计数 +1。
 */
export function continueMatch(s: MatchState, player = 0): GameEvent[] {
  if (!canContinue(s, player)) return [];
  const ev: GameEvent[] = [];
  const w = s.winner as 0 | 1;
  const id = s.players[w].bag.pop()!;
  const p = returnToCenter(s.board, id);
  ev.push({ t: 'coinReturned', id, player: w, x: p.x, y: p.y, why: 'revive' });
  s.winner = null;
  s.points = 0;
  s.phase = 'aim';
  s.undo = null;
  s.revives++;
  if (s.turn !== player) {
    s.turn = player;
    s.turnNo++;
  }
  readyStriker(s);
  ev.push({ t: 'turn', player, extra: true });
  return ev;
}

/** 认输 / 中途退出时的结果：player 判负，对手按当前台面计分。 */
export function forfeit(s: MatchState, player = 0): GameEvent[] {
  if (s.phase === 'over') return [];
  const ev: GameEvent[] = [];
  s.shot = null;
  for (const d of s.board.discs) {
    d.vx = 0;
    d.vy = 0;
  }
  s.board.moving = false;
  finish(s, (1 - player) as 0 | 1, ev);
  return ev;
}
