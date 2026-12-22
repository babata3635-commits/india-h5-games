import { PARTY_GAMES } from '../src/party/games';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Game } from '../../../games/blocks/src/logic/blocks';
import { raceBotMove } from '../../../games/shaadi/src/logic/bot';
import { RaceGame as ShaadiRace } from '../../../games/shaadi/src/logic/race';
import { legalMoves, current } from '../../../games/goti/src/logic/rules';
import { chooseShot } from '../../../games/carrom/src/logic/ai';
import type { MatchState as CarromState } from '../../../games/carrom/src/logic/rules';
import {
  LIMITS,
  PartyError,
  connect,
  disconnect,
  handle,
  newRoom,
  nextWake,
  tick,
  type Out,
  type RoomState,
} from '../src/party/core';
import { PartyRoom } from '../src/party/room';
import { normalizeRoomCode, newRoomCode } from '../src/party/routes';
import { readPartyTicket, signPartyTicket, type PartyPlayer } from '../src/party/ticket';
import { setup, type T } from './helpers';

const P = (pid: string, name = `P${pid.slice(-2)}`): PartyPlayer => ({
  pid,
  name,
  av: null,
  lv: null,
});
const A = P('11111111', 'Asha');
const B = P('22222222', 'Bilal');
const C = P('33333333', 'Chitra');

const msgs = (out: Out[], t: string) => out.filter((o) => o.m.t === t).map((o) => o.m);
const err = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof PartyError ? e.code : String(e);
  }
  return null;
};

/** 找一步合法的 Rangoli 放法 */
function firstPlace(g: Game): number[] | null {
  for (let slot = 0; slot < 3; slot++) {
    const p = g.tray[slot];
    if (!p) continue;
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++) if (g.canPlace(p.shape, r, c)) return [slot, r, c];
  }
  return null;
}

describe('入场券', () => {
  const secret = 'test-secret-0123456789abcdef-0123456789';
  it('签名对、没过期才认；篡改、过期、换密钥都不认', async () => {
    const now = Date.now();
    const { ticket } = await signPartyTicket(secret, A, now);
    expect(await readPartyTicket(secret, ticket, now)).toEqual(A);
    expect(await readPartyTicket('other-secret-0123456789abcdef-0123', ticket, now)).toBeNull();
    expect(await readPartyTicket(secret, ticket, now + 16 * 60_000)).toBeNull();
    const [h, body, sig] = ticket.split('.');
    const forged = btoa(JSON.stringify({ ...A, pid: '99999999', e: 9e9 })).replace(/=+$/, '');
    expect(await readPartyTicket(secret, `${h}.${forged}.${sig}`, now)).toBeNull();
    expect(await readPartyTicket(secret, `${h}.${body}`, now)).toBeNull();
    expect(await readPartyTicket(secret, 42, now)).toBeNull();
  });
  it('房间码 6 位，不含容易看错的字符', () => {
    for (let i = 0; i < 200; i++) expect(newRoomCode()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    expect(normalizeRoomCode(' abc234 ')).toBe('ABC234');
    expect(normalizeRoomCode('ABC10O')).toBeNull();
  });
});

describe('房间成员', () => {
  it('房主开局；满员、对局中不能再进；断线换房主', () => {
    const now = 1_000_000;
    const st = newRoom('ABCDEF', 'goti', A, now);
    connect(st, A, now);
    connect(st, B, now);
    connect(st, C, now);
    connect(st, P('44444444'), now);
    expect(err(() => connect(st, P('55555555'), now))).toBe('ROOM_FULL');
    expect(err(() => handle(st, B.pid, { t: 'start' }, now))).toBe('NOT_HOST');
    disconnect(st, A.pid, now);
    expect(st.host).toBe(B.pid);
    // 只带在线的人开局：A 掉线了被移出
    handle(st, B.pid, { t: 'start' }, now);
    expect(st.members.map((m) => m.pid)).toEqual([B.pid, C.pid, '44444444']);
    expect(err(() => connect(st, P('55555555'), now))).toBe('IN_PROGRESS');
    expect(err(() => handle(st, '99999999', { t: 'ping' }, now))).toBe('NOT_MEMBER');
  });

  it('一个人不能开局；离开房间；表情限频', () => {
    const now = 5_000;
    const st = newRoom('ABCDEF', 'blocks', A, now);
    connect(st, A, now);
    expect(err(() => handle(st, A.pid, { t: 'start' }, now))).toBe('NEED_PLAYERS');
    connect(st, B, now);
    expect(msgs(handle(st, B.pid, { t: 'emote', e: 3 }, now), 'emote')).toHaveLength(1);
    expect(handle(st, B.pid, { t: 'emote', e: 3 }, now + 100)).toEqual([]);
    expect(handle(st, B.pid, { t: 'emote', e: 99 }, now + 5000)).toEqual([]);
    handle(st, B.pid, { t: 'leave' }, now);
    expect(st.members).toHaveLength(1);
  });

  it('空房间 30 分钟后作废', () => {
    const st = newRoom('ABCDEF', 'blocks', A, 0);
    connect(st, A, 0);
    expect(nextWake(st)).toBe(LIMITS.maxAgeMs);
    disconnect(st, A.pid, 1000);
    expect(nextWake(st)).toBe(1000 + LIMITS.idleMs);
  });
});

describe('Rangoli Blocks 限时比分', () => {
  function race(now = 10_000): RoomState {
    const st = newRoom('ABCDEF', 'blocks', A, now);
    connect(st, A, now);
    connect(st, B, now);
    handle(st, A.pid, { t: 'opts', duration: 60 }, now);
    const out = handle(st, A.pid, { t: 'start' }, now);
    expect(msgs(out, 'race:start')).toHaveLength(2);
    // 固定种子：服务端每局随机种子，约 3% 的种子用 firstPlace 贪心放不满 12 步，测试会时好时坏。
    // 种子 2 能连放 13 步。没有落子前换种子不影响服务端（它在第一步时才按种子建棋盘）。
    st.race!.seed = 2;
    return st;
  }

  it('两人同一个种子；服务端按种子重放算分，和客户端算的一致', () => {
    const st = race();
    const t0 = st.race!.startAt;
    expect(st.race!.endAt - t0).toBe(60_000);
    const local = new Game(st.race!.seed);
    for (let n = 0; n < 12; n++) {
      const mv = firstPlace(local)!;
      local.place(mv[0]!, mv[1]!, mv[2]!);
      const out = handle(st, A.pid, { t: 'place', n, mv }, t0 + n * 1000);
      expect(msgs(out, 'race:score')[0]).toMatchObject({ pid: A.pid, score: local.score });
    }
    expect(st.race!.seats[A.pid]!.score).toBe(local.score);
    // 重发旧步：忽略
    expect(handle(st, A.pid, { t: 'place', n: 3, mv: [0, 0, 0] }, t0 + 13_000)).toEqual([]);
    // 不合法的步（格子被占 / 越界）：拒绝并把服务端的步数发回去对齐
    const bad = handle(st, A.pid, { t: 'place', n: 12, mv: [0, 9, 9] }, t0 + 14_000);
    expect(msgs(bad, 'race:reject')[0]).toMatchObject({ n: 12 });
    // 跳步也拒绝
    expect(
      msgs(handle(st, A.pid, { t: 'place', n: 20, mv: [0, 0, 0] }, t0), 'race:reject'),
    ).toHaveLength(1);
  });

  it('房间对象休眠后（内存清空）照样能接着校验', () => {
    const st = race();
    const t0 = st.race!.startAt;
    const local = new Game(st.race!.seed);
    for (let n = 0; n < 5; n++) {
      const mv = firstPlace(local)!;
      local.place(mv[0]!, mv[1]!, mv[2]!);
      handle(st, B.pid, { t: 'place', n, mv }, t0);
    }
    const copy: RoomState = JSON.parse(JSON.stringify(st));
    const mv = firstPlace(local)!;
    local.place(mv[0]!, mv[1]!, mv[2]!);
    const out = handle(copy, B.pid, { t: 'place', n: 5, mv }, t0);
    expect(msgs(out, 'race:score')[0]).toMatchObject({ score: local.score });
  });

  it('时间到才结算；开始前和结束后的步不收；分高者第一', () => {
    const st = race();
    const { startAt, endAt } = st.race!;
    expect(err(() => handle(st, A.pid, { t: 'place', n: 0, mv: [0, 0, 0] }, startAt - 2000))).toBe(
      'TIME_UP',
    );
    const g = new Game(st.race!.seed);
    const mv = firstPlace(g)!;
    handle(st, B.pid, { t: 'place', n: 0, mv }, startAt + 10);
    expect(err(() => handle(st, A.pid, { t: 'place', n: 0, mv }, endAt + LIMITS.graceMs + 1))).toBe(
      'TIME_UP',
    );
    expect(tick(st, endAt)).toEqual([]);
    const out = tick(st, endAt + LIMITS.graceMs);
    const end = msgs(out, 'race:end')[0] as { results: Array<{ pid: string; place: number }> };
    expect(end.results[0]).toMatchObject({ pid: B.pid, place: 1 });
    expect(end.results[1]).toMatchObject({ pid: A.pid, place: 2 });
    expect(st.status).toBe('ended');
    // 房主可以直接再来一局（新种子）
    const again = handle(st, A.pid, { t: 'start' }, endAt + 10_000);
    expect(st.round).toBe(2);
    expect(msgs(again, 'race:start')).toHaveLength(2);
  });

  it('重连时拿到种子和自己已走的步，可以还原棋盘', () => {
    const st = race();
    const g = new Game(st.race!.seed);
    const mv = firstPlace(g)!;
    handle(st, A.pid, { t: 'place', n: 0, mv }, st.race!.startAt);
    disconnect(st, A.pid, st.race!.startAt + 5);
    const out = connect(st, A, st.race!.startAt + 3000);
    const sync = out.find((o) => o.m.t === 'race:start' && o.to === A.pid)!.m;
    expect(sync.moves).toEqual([mv]);
    expect(sync.seed).toBe(st.race!.seed);
  });
});

describe('动作类游戏：客户端报分', () => {
  it('分数只增不减、不超过上限、限频；都结束就结算', () => {
    const st = newRoom('ABCDEF', 'kancha', A, 0);
    connect(st, A, 0);
    connect(st, B, 0);
    handle(st, A.pid, { t: 'start' }, 0);
    const { startAt } = st.race!;
    expect(err(() => handle(st, A.pid, { t: 'score', score: 5 }, 0))).toBe('TIME_UP');
    const cap = PARTY_GAMES.kancha!.scoreCap!;
    let out = handle(st, A.pid, { t: 'score', score: 500 }, startAt + 1000);
    expect(msgs(out, 'race:score')[0]).toMatchObject({ pid: A.pid, score: 500, over: false });
    // 太快：忽略
    expect(handle(st, A.pid, { t: 'score', score: 600 }, startAt + 1100)).toEqual([]);
    // 变小：不收
    expect(handle(st, A.pid, { t: 'score', score: 100 }, startAt + 2000)).toEqual([]);
    // 超过上限：按上限算
    out = handle(st, A.pid, { t: 'score', score: 10_000_000 }, startAt + 3000);
    expect(msgs(out, 'race:score')[0]!.score).toBe(cap.base + cap.perSec * 3);
    expect(err(() => handle(st, A.pid, { t: 'score', score: -1 }, startAt + 4000))).toBe(
      'BAD_MESSAGE',
    );
    // 结束后不再收；两人都结束 → 结算
    handle(st, A.pid, { t: 'score', score: 0, over: true }, startAt + 5000);
    expect(handle(st, A.pid, { t: 'score', score: 99_999 }, startAt + 6000)).toEqual([]);
    out = handle(st, B.pid, { t: 'score', score: 20, over: true }, startAt + 6000);
    const end = msgs(out, 'race:end')[0] as { results: Array<{ pid: string; place: number }> };
    expect(end.results[0]).toMatchObject({ pid: A.pid, place: 1 });
    // 按种子重放的游戏不收 score
    const bl = newRoom('ABCDEG', 'blocks', A, 0);
    connect(bl, A, 0);
    connect(bl, B, 0);
    handle(bl, A.pid, { t: 'start' }, 0);
    expect(err(() => handle(bl, A.pid, { t: 'score', score: 1 }, bl.race!.startAt))).toBe(
      'BAD_MESSAGE',
    );
  });
});

describe('Goti Raja 好友对战', () => {
  function ludo(players: PartyPlayer[], tokens: 2 | 4 = 2): RoomState {
    const now = 0;
    const st = newRoom('ABCDEF', 'goti', players[0]!, now);
    for (const p of players) connect(st, p, now);
    handle(st, players[0]!.pid, { t: 'opts', tokens }, now);
    handle(st, players[0]!.pid, { t: 'start' }, now);
    return st;
  }
  const curPid = (st: RoomState) =>
    st.ludo!.seats.find((s) => s.color === current(st.ludo!.s).color)!.pid;

  it('2 人坐对角；只有轮到的人能掷骰；骰子由服务端出', () => {
    const st = ludo([A, B]);
    expect(st.ludo!.seats.map((s) => s.color)).toEqual([0, 2]);
    const t = LIMITS.countdownMs;
    const who = curPid(st);
    const other = who === A.pid ? B.pid : A.pid;
    expect(err(() => handle(st, who, { t: 'roll' }, 100))).toBe('NOT_YET');
    expect(err(() => handle(st, other, { t: 'roll' }, t))).toBe('NOT_YOUR_TURN');
    const out = handle(st, who, { t: 'roll' }, t);
    const roll = msgs(out, 'ludo:act')[0]!;
    expect(roll).toMatchObject({ a: 'roll', seq: 1 });
    expect(roll.die).toBeGreaterThanOrEqual(1);
    // 没子可走（没掷到 6）时服务端直接替他跳过
    if (roll.die !== 6) expect(msgs(out, 'ludo:act')[1]).toMatchObject({ a: 'pass' });
    // 快照里不带随机数状态（防止预测骰子）
    const sync = connect(st, A, t).find((o) => o.m.t === 'ludo:sync')!.m as {
      state: { rng: number };
    };
    expect(sync.state.rng).toBe(0);
  });

  it('不合法的走子被拒绝；一直玩到有人赢，名次按规则', () => {
    const st = ludo([A, B, C]);
    expect(st.ludo!.seats.map((s) => s.color)).toEqual([0, 1, 2]);
    let now = LIMITS.countdownMs;
    let guard = 0;
    while (st.status === 'playing' && guard++ < 5000) {
      const pid = curPid(st);
      if (st.ludo!.s.phase === 'roll') handle(st, pid, { t: 'roll' }, now);
      else {
        const legal = legalMoves(st.ludo!.s);
        expect(err(() => handle(st, pid, { t: 'move', token: 7 }, now))).toBe('ILLEGAL_MOVE');
        handle(st, pid, { t: 'move', token: legal[legal.length - 1] }, now);
      }
      now += 10;
    }
    expect(st.status).toBe('ended');
    expect(st.results!.map((r) => r.place)).toEqual([1, 2, 3]);
  });

  it('超时由服务端代走；连续超时转托管；回来就接回', () => {
    const st = ludo([A, B]);
    const who = curPid(st);
    const seat = st.ludo!.seats.find((s) => s.pid === who)!;
    let now = st.ludo!.deadline;
    tick(st, now); // 第 1 次超时：替他掷骰
    expect(seat.strikes).toBe(1);
    expect(seat.bot).toBe(false);
    // 轮回到他时再超时一次 → 托管
    let guard = 0;
    while (!seat.bot && guard++ < 200) {
      now = st.ludo!.deadline;
      tick(st, now);
    }
    expect(seat.bot).toBe(true);
    // 托管后出手很快
    guard = 0;
    while (curPid(st) !== who && guard++ < 200) {
      now = st.ludo!.deadline;
      tick(st, now);
    }
    expect(st.ludo!.deadline - now).toBeLessThanOrEqual(LIMITS.ludoBotMs);
    // 他自己出手 → 不再托管
    const out = handle(
      st,
      who,
      st.ludo!.s.phase === 'roll' ? { t: 'roll' } : { t: 'move', token: legalMoves(st.ludo!.s)[0] },
      now,
    );
    expect(msgs(out, 'ludo:seat')[0]).toMatchObject({ bot: false });
  });

  it('托管中点屏幕（back）就拿回座位；正轮到他时回合时间补回正常长度', () => {
    const st = ludo([A, B]);
    const who = curPid(st);
    const seat = st.ludo!.seats.find((s) => s.pid === who)!;
    let now = 0;
    let guard = 0;
    while (!seat.bot && guard++ < 200) {
      now = st.ludo!.deadline;
      tick(st, now);
    }
    guard = 0;
    while (!(curPid(st) === who && st.ludo!.s.phase === 'roll') && guard++ < 400) {
      now = st.ludo!.deadline;
      tick(st, now);
    }
    expect(seat.bot).toBe(true);
    expect(st.ludo!.deadline - now).toBeLessThanOrEqual(LIMITS.ludoBotMs);
    const out = handle(st, who, { t: 'back' }, now + 100);
    expect(seat.bot).toBe(false);
    expect(seat.strikes).toBe(0);
    expect(msgs(out, 'ludo:seat')[0]).toMatchObject({ bot: false });
    expect(msgs(out, 'ludo:turn')[0]).toMatchObject({ left: LIMITS.ludoRollMs });
    expect(st.ludo!.deadline).toBe(now + 100 + LIMITS.ludoRollMs);
    // 没在托管时 back 什么都不发
    expect(handle(st, who, { t: 'back' }, now + 200)).toEqual([]);
  });

  it('掉线的人马上托管，对局继续；重连拿到完整快照', () => {
    const st = ludo([A, B]);
    const out = disconnect(st, B.pid, 10);
    expect(msgs(out, 'ludo:seat')[0]).toMatchObject({ bot: true });
    const back = connect(st, B, 20);
    expect(back.map((o) => o.m.t)).toEqual(
      expect.arrayContaining(['room', 'ludo:seat', 'ludo:sync', 'ludo:turn']),
    );
  });
});

describe('Carrom Adda 好友对战（轮流出杆，服务器跑物理）', () => {
  function carrom(tokens: 2 | 4 = 2): RoomState {
    const st = newRoom('CARROM', 'carrom', A, 0);
    connect(st, A, 0);
    connect(st, B, 0);
    handle(st, A.pid, { t: 'opts', tokens }, 0);
    handle(st, A.pid, { t: 'start' }, 0);
    return st;
  }
  const cs = (st: RoomState) => st.turns!.s as CarromState;
  const curPid = (st: RoomState) => st.turns!.seats[cs(st).turn]!.pid;

  it('只能 2 人；开局发快照；只有轮到的人、对的 seq 才能出杆', () => {
    const st = carrom();
    expect(err(() => connect(st, C, 1))).toBe('IN_PROGRESS');
    expect(cs(st).coins).toBe(5);
    const t = LIMITS.countdownMs;
    const who = curPid(st);
    const other = who === A.pid ? B.pid : A.pid;
    const shot = chooseShot(cs(st), 'normal').shot;
    expect(err(() => handle(st, other, { t: 'turn', seq: 0, mv: shot }, t))).toBe('NOT_YOUR_TURN');
    expect(err(() => handle(st, who, { t: 'turn', seq: 5, mv: shot }, t))).toBe('NOT_YOUR_TURN');
    // 倒计时没完不收
    expect(err(() => handle(st, who, { t: 'turn', seq: 0, mv: shot }, 10))).toBe('NOT_YET');
    expect(err(() => handle(st, who, { t: 'turn', seq: 0, mv: { x: 'a' } }, t))).toBe(
      'ILLEGAL_MOVE',
    );
    const out = handle(st, who, { t: 'turn', seq: 0, mv: shot }, t);
    const mv = msgs(out, 'turn:move')[0]!;
    expect(mv).toMatchObject({ seq: 1 });
    expect((mv.state as CarromState).shotNo).toBe(1);
    expect(msgs(out, 'turn:turn')[0]).toMatchObject({ seq: 1 });
    // 下一杆要等这一杆的动画放完
    const next = curPid(st);
    const s2 = chooseShot(cs(st), 'normal').shot;
    expect(err(() => handle(st, next, { t: 'turn', seq: 1, mv: s2 }, t + 50))).toBe('NOT_YET');
  });

  it('瞄准同步只转给对手、限频；一直打到有人赢', () => {
    const st = carrom();
    let now = LIMITS.countdownMs;
    const who = curPid(st);
    const aim = handle(st, who, { t: 'aim', seq: 0, a: [400, -1.2, 0.5] }, now);
    expect(aim).toHaveLength(1);
    expect(aim[0]!.to).not.toBe(who);
    expect(handle(st, who, { t: 'aim', seq: 0, a: [400, -1.2, 0.6] }, now + 10)).toEqual([]);
    let end: Out[] = [];
    for (let i = 0; i < 400 && st.status === 'playing'; i++) {
      now = st.turns!.deadline - LIMITS.turnAimMs + 1;
      const out = handle(
        st,
        curPid(st),
        { t: 'turn', seq: st.turns!.seq, mv: chooseShot(cs(st), 'hard').shot },
        now,
      );
      if (msgs(out, 'turn:end').length) end = out;
    }
    expect(st.status).toBe('ended');
    const res = msgs(end, 'turn:end')[0]!.results as Array<{
      pid: string;
      place: number;
      score: number;
    }>;
    expect(res.map((r) => r.place)).toEqual([1, 2]);
    expect(res[0]!.score).toBe(5);
  });

  it('超时服务器代打；连续超时转托管；托管中点屏幕拿回座位并补回瞄准时间', () => {
    const st = carrom();
    const who = curPid(st);
    const out = tick(st, st.turns!.deadline);
    expect(msgs(out, 'turn:move')).toHaveLength(1);
    // 换人或连杆都行：找到他下一次出手再超时一次
    for (let i = 0; i < 20 && curPid(st) !== who; i++) tick(st, st.turns!.deadline);
    const out2 = tick(st, st.turns!.deadline);
    expect(msgs(out2, 'turn:seat')[0]).toMatchObject({ bot: true });
    const seat = st.turns!.seats.find((x) => x.pid === who)!;
    expect(seat.bot).toBe(true);
    for (let i = 0; i < 20 && curPid(st) !== who; i++) tick(st, st.turns!.deadline);
    if (curPid(st) === who && st.status === 'playing') {
      const now = st.turns!.deadline - LIMITS.turnBotMs + 10;
      const back = handle(st, who, { t: 'back' }, now);
      expect(msgs(back, 'turn:seat')[0]).toMatchObject({ bot: false });
      expect(st.turns!.deadline - now).toBeGreaterThan(LIMITS.turnAimMs - LIMITS.turnBotMs);
    }
  });

  it('掉线马上托管；重连拿到完整快照', () => {
    const st = carrom();
    const out = disconnect(st, B.pid, 10);
    expect(msgs(out, 'turn:seat')[0]).toMatchObject({ bot: true });
    expect(nextWake(st)).toBeLessThanOrEqual(st.turns!.deadline);
    const back = connect(st, B, 20);
    expect(back.map((o) => o.m.t)).toEqual(
      expect.arrayContaining(['room', 'turn:seat', 'turn:sync', 'turn:turn']),
    );
    // 存档往返（房间对象休眠）后照样能接着打
    const copy: RoomState = JSON.parse(JSON.stringify(st));
    const t = copy.turns!.deadline;
    expect(msgs(tick(copy, t), 'turn:move')).toHaveLength(1);
  });
});

// ─────────────────────────── 接口（假的 Durable Object 命名空间，房间对象在进程内跑）

function fakeNamespace(): DurableObjectNamespace {
  const rooms = new Map<string, PartyRoom>();
  const mk = (name: string) => {
    const mem = new Map<string, unknown>();
    const ctx = {
      storage: {
        get: async (k: string) => mem.get(k),
        put: async (k: string, v: unknown) => void mem.set(k, structuredClone(v)),
        setAlarm: async () => undefined,
        deleteAll: async () => mem.clear(),
      },
      getWebSockets: () => [],
    } as unknown as DurableObjectState;
    const room = new PartyRoom(ctx, {});
    rooms.set(name, room);
    return room;
  };
  return {
    idFromName: (name: string) => ({ name }) as unknown as DurableObjectId,
    get: (id: DurableObjectId) => {
      const name = (id as unknown as { name: string }).name;
      const room = rooms.get(name) ?? mk(name);
      return { fetch: (url: string, init?: RequestInit) => room.fetch(new Request(url, init)) };
    },
  } as unknown as DurableObjectNamespace;
}

describe('好友房间接口', () => {
  let t: T;
  beforeAll(async () => {
    t = await setup({ PARTY: fakeNamespace() });
  });
  afterAll(() => t.dispose());

  it('没登录不能拿票；拿票 → 建房 → 查房间', async () => {
    expect((await t.call('POST', '/party/ticket')).status).toBe(401);
    const { token } = await t.guest();
    const r = await t.call('POST', '/party/ticket', { token, body: {} });
    expect(r.status).toBe(200);
    expect(r.json.playerId).toMatch(/^[1-9]\d{7}$/);
    expect(r.json.name).toBe(`Player ${r.json.playerId.slice(-4)}`);
    expect(r.json.ticket).toMatch(/^pt1\./);
    expect(r.json).not.toHaveProperty('userId');

    const bad = await t.call('POST', '/party/rooms', {
      body: { ticket: 'nope', gameId: 'blocks' },
    });
    expect(bad.status).toBe(403);
    expect(bad.json.error).toBe('PARTY_TICKET');
    const wager = await t.call('POST', '/party/rooms', {
      body: { ticket: r.json.ticket, gameId: 'hilo' },
    });
    expect(wager.status).toBe(400);

    const room = await t.call('POST', '/party/rooms', {
      body: { ticket: r.json.ticket, gameId: 'blocks' },
    });
    expect(room.status).toBe(200);
    expect(room.json).toMatchObject({
      gameId: 'blocks',
      kind: 'race',
      status: 'lobby',
      players: 1,
      max: 6,
    });
    expect(room.json.code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);

    const info = await t.call('GET', `/party/rooms/${room.json.code.toLowerCase()}`);
    expect(info.json).toMatchObject({ code: room.json.code, host: r.json.name });
    expect((await t.call('GET', '/party/rooms/ZZZZZZ')).status).toBe(404);
    expect((await t.call('GET', '/party/rooms/bad')).status).toBe(404);
  });

  it('没绑定房间对象时返回 PARTY_UNAVAILABLE', async () => {
    const { token } = await t.guest();
    const r = await t.call('POST', '/party/ticket', { token, body: {}, env: { PARTY: undefined } });
    expect(r.status).toBe(503);
    expect(r.json.error).toBe('PARTY_UNAVAILABLE');
  });
});

describe('Shaadi Sajao 限时比分（服务端重放）', () => {
  it('服务端按种子重放每一步，分数和客户端一致；非法步拒绝', () => {
    const now = 10_000;
    const st = newRoom('ABCDEH', 'shaadi', A, now);
    connect(st, A, now);
    connect(st, B, now);
    expect(msgs(handle(st, A.pid, { t: 'start' }, now), 'race:start')).toHaveLength(2);
    const t0 = st.race!.startAt;
    const local = new ShaadiRace(st.race!.seed);
    let n = 0;
    for (; n < 300; n++) {
      const mv = raceBotMove(local)!;
      expect(local.apply(mv)).toBe(true);
      const out = handle(st, A.pid, { t: 'place', n, mv }, t0 + n * 100);
      expect(msgs(out, 'race:score')[0]).toMatchObject({ pid: A.pid, score: local.score });
    }
    expect(local.score).toBeGreaterThan(0);
    expect(st.race!.seats[A.pid]!.score).toBe(local.score);
    // 没凑齐的订单 / 越界的格子：拒绝，服务端步数不变
    for (const mv of [
      [2, 9],
      [0, 0, 999],
      [1, -1],
    ]) {
      const bad = handle(st, A.pid, { t: 'place', n, mv }, t0 + 40_000);
      expect(msgs(bad, 'race:reject')[0]).toMatchObject({ n });
    }
    // 休眠后（内存清空）照样能接着校验
    const copy: RoomState = JSON.parse(JSON.stringify(st));
    const mv = raceBotMove(local)!;
    local.apply(mv);
    const out = handle(copy, A.pid, { t: 'place', n, mv }, t0 + 41_000);
    expect(msgs(out, 'race:score')[0]).toMatchObject({ score: local.score });
  });
});
