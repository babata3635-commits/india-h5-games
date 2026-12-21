import type { PartyTicket } from '@khelo/sun-sdk';
import { SunSDK } from './sdk';

/**
 * 好友房间的客户端（所有游戏共用）：拿入场券、建房、连 WebSocket、断线自动重连。
 * 协议见 docs/contracts/party-protocol.md。房间里的规则（比分 / 轮流下棋）由服务端判定。
 *
 * 用法：
 *   const r = await createRoom('blocks');            // 或 joinRoom(code)
 *   if (r.ok) { r.party.on('room', ...); r.party.send({ t: 'start' }); }
 * 当前房间放在模块里（currentParty），场景之间切换时不断线。
 */
export type PartyMsg = { t: string } & Record<string, unknown>;

export interface Member {
  pid: string;
  name: string;
  av: string | null;
  lv: number | null;
  online: boolean;
}

export interface RoomView {
  code: string;
  gameId: string;
  kind: 'race' | 'ludo' | 'turns';
  host: string;
  status: 'lobby' | 'playing' | 'ended';
  round: number;
  opts: { duration: number; tokens: 2 | 4 };
  durations: number[] | null;
  min: number;
  max: number;
  members: Member[];
  results: Array<{
    pid: string;
    name: string;
    score: number;
    place: number;
    color?: number;
  }> | null;
}

export type PartyFail =
  | 'unsupported'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'IN_PROGRESS'
  | 'PARTY_UNAVAILABLE'
  | 'WRONG_GAME'
  | 'network';

type Cb = (m: PartyMsg) => void;

let ticket: PartyTicket | null = null;

async function getTicket(force = false): Promise<PartyTicket | PartyFail> {
  if (!force && ticket && ticket.expiresAt - Date.now() > 60_000) return ticket;
  const r = await SunSDK.partyTicket();
  if (r.ok) return (ticket = r.ticket);
  if (r.reason === 'unsupported') return 'unsupported';
  return r.message === 'PARTY_UNAVAILABLE' ? 'PARTY_UNAVAILABLE' : 'network';
}

async function api<T>(t: PartyTicket, method: string, path: string, body?: unknown) {
  const res = await fetch(`${t.api}/v1${path}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  return { status: res.status, data };
}

/** 大厅地址上的 ?room=XXXXXX（点邀请链接进来） */
export function roomFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const v = new URLSearchParams(window.location.search).get('room');
  return v && /^[A-HJKMNP-Z2-9]{6}$/i.test(v) ? v.toUpperCase() : null;
}

/** 从输入里取出房间码：可以直接输 6 位码，也可以粘贴整条邀请消息或链接 */
export function parseRoomCode(v: string): string | null {
  const m = /[?&]room=([A-Za-z0-9]{6})(?![A-Za-z0-9])/.exec(v);
  const s = (m ? m[1]! : v.replace(/[^A-Za-z0-9]/g, '')).toUpperCase();
  return /^[A-HJKMNP-Z2-9]{6}$/.test(s) ? s : null;
}

/** 进过房间后，从地址上去掉 room，刷新页面不会又进去（游戏和大厅同源时才能改到大厅地址） */
export function clearRoomFromUrl() {
  try {
    const u = new URL(window.location.href);
    u.searchParams.delete('room');
    window.history.replaceState(null, '', u.toString());
    const top = window.parent?.location;
    if (top && top.origin === window.location.origin) {
      const p = new URL(top.href);
      if (p.searchParams.has('room')) {
        p.searchParams.delete('room');
        window.parent.history.replaceState(null, '', p.toString());
      }
    }
  } catch {
    /* 跨域时改不了大厅地址，没关系 */
  }
}

let currentParty: Party | null = null;
export const getParty = () => currentParty;

/** 对局消息（对局场景用 follow 收）：race:* / ludo:* / turn:* */
const isGameMsg = (t: string) =>
  t.startsWith('race:') || t.startsWith('ludo:') || t.startsWith('turn:');

export async function createRoom(
  gameId: string,
): Promise<{ ok: true; party: Party } | { ok: false; reason: PartyFail }> {
  const t = await getTicket();
  if (typeof t === 'string') return { ok: false, reason: t };
  try {
    let r = await api<{ code: string }>(t, 'POST', '/party/rooms', { ticket: t.ticket, gameId });
    if (r.status === 403) {
      const t2 = await getTicket(true);
      if (typeof t2 === 'string') return { ok: false, reason: t2 };
      r = await api<{ code: string }>(t2, 'POST', '/party/rooms', { ticket: t2.ticket, gameId });
    }
    if (r.status === 503) return { ok: false, reason: 'PARTY_UNAVAILABLE' };
    if (r.status !== 200 || !r.data.code) return { ok: false, reason: 'network' };
    return { ok: true, party: openParty(r.data.code) };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

export async function joinRoom(
  code: string,
  /** 只加入这款游戏的房间（手动输入房间码时防止进错游戏） */
  gameId?: string,
): Promise<{ ok: true; party: Party } | { ok: false; reason: PartyFail }> {
  const t = await getTicket();
  if (typeof t === 'string') return { ok: false, reason: t };
  try {
    const r = await api<{ gameId?: string; status: string; players: number; max: number }>(
      t,
      'GET',
      `/party/rooms/${code}`,
    );
    if (r.status === 404) return { ok: false, reason: 'ROOM_NOT_FOUND' };
    if (r.status === 503) return { ok: false, reason: 'PARTY_UNAVAILABLE' };
    if (r.status !== 200) return { ok: false, reason: 'network' };
    if (gameId && r.data.gameId && r.data.gameId !== gameId)
      return { ok: false, reason: 'WRONG_GAME' };
  } catch {
    return { ok: false, reason: 'network' };
  }
  return { ok: true, party: openParty(code) };
}

function openParty(code: string) {
  currentParty?.close();
  currentParty = new Party(code);
  currentParty.connect();
  return currentParty;
}

export class Party {
  me = ticket?.playerId ?? '';
  myName = ticket?.name ?? '';
  room: RoomView | null = null;
  /** 连上 / 断开（界面显示“重连中…”） */
  online = false;
  private ws: WebSocket | null = null;
  private cbs = new Map<string, Set<Cb>>();
  private closed = false;
  private tries = 0;
  private opened = false;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  /** 服务器时间 - 本机时间（倒计时用） */
  skew = 0;
  /** 本局的对局消息（从 race:start / ludo:sync 开始）。对局场景创建时先重放它，再接新消息，一条不漏 */
  private gameLog: PartyMsg[] = [];

  constructor(readonly code: string) {}

  on(t: string, cb: Cb): () => void {
    let s = this.cbs.get(t);
    if (!s) this.cbs.set(t, (s = new Set()));
    s.add(cb);
    return () => s!.delete(cb);
  }

  private emit(m: PartyMsg) {
    this.cbs.get(m.t)?.forEach((cb) => cb(m));
    this.cbs.get('*')?.forEach((cb) => cb(m));
  }

  /** 对局场景用：先把本局已收到的对局消息按顺序交给 cb，之后的新消息也交给它 */
  /** 本局比分的种子（还没开局 / 不是比分游戏时为 null） */
  get raceSeed(): number | null {
    const m = this.gameLog[0];
    return m?.t === 'race:start' ? (m.seed as number) : null;
  }

  follow(cb: Cb): () => void {
    for (const m of this.gameLog) cb(m);
    return this.on('*', (m) => {
      if (isGameMsg(m.t)) cb(m);
    });
  }

  get isHost() {
    return !!this.room && this.room.host === this.me;
  }

  send(m: PartyMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(m));
      return true;
    }
    return false;
  }

  async connect() {
    if (this.closed) return;
    const t = await getTicket(this.tries > 0 && !this.opened);
    if (this.closed) return;
    if (typeof t === 'string') return this.fail(t === 'unsupported' ? 'unsupported' : 'network');
    this.me = t.playerId;
    this.myName = t.name;
    const url = `${t.api.replace(/^http/, 'ws')}/v1/party/rooms/${this.code}/ws?ticket=${encodeURIComponent(t.ticket)}`;
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      return this.retry();
    }
    this.ws = ws;
    ws.onopen = () => {
      this.tries = 0;
      this.opened = true;
      this.online = true;
      this.emit({ t: 'online' });
      this.pingTimer = setInterval(() => this.send({ t: 'ping' }), 25_000);
    };
    ws.onmessage = (e) => {
      let m: PartyMsg;
      try {
        m = JSON.parse(String(e.data)) as PartyMsg;
      } catch {
        return;
      }
      if (m.t === 'room') this.room = m as unknown as RoomView;
      if (m.t === 'race:start' || m.t === 'ludo:sync' || m.t === 'turn:sync') this.gameLog = [m];
      else if (isGameMsg(m.t) && m.t !== 'turn:aim') this.gameLog.push(m);
      if (m.t === 'pong' && typeof m.now === 'number') this.skew = m.now - Date.now();
      this.emit(m);
    };
    ws.onclose = (e) => {
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = null;
      const was = this.online;
      this.online = false;
      this.ws = null;
      if (this.closed) return;
      if (e.code === 4001) return this.fail('replaced');
      if (e.code === 4004) return this.fail('ROOM_NOT_FOUND');
      if (was) this.emit({ t: 'offline' });
      this.retry();
    };
  }

  private async retry() {
    this.tries++;
    if (!this.opened && this.tries >= 3) {
      // 一次都没连上：查一下房间，告诉玩家原因
      const t = ticket;
      if (t) {
        try {
          const r = await api<{ gameId?: string; status: string; players: number; max: number }>(
            t,
            'GET',
            `/party/rooms/${this.code}`,
          );
          if (r.status === 404) return this.fail('ROOM_NOT_FOUND');
          if (r.data.status === 'playing') return this.fail('IN_PROGRESS');
          if (r.data.players >= r.data.max) return this.fail('ROOM_FULL');
        } catch {
          /* 网络问题，继续重试 */
        }
      }
      if (this.tries >= 6) return this.fail('network');
    }
    const wait = Math.min(8000, 500 * 2 ** Math.min(this.tries, 4));
    setTimeout(() => void this.connect(), wait);
  }

  /** 连不上的原因（场景创建前就失败了也能看到） */
  failed: PartyFail | 'replaced' | null = null;

  private fail(reason: PartyFail | 'replaced') {
    this.closed = true;
    this.failed = reason;
    this.emit({ t: 'fail', reason });
  }

  /** 离开房间（对局中离开 = 托管） */
  leave() {
    this.send({ t: 'leave' });
    this.close();
  }

  close() {
    this.closed = true;
    if (this.pingTimer) clearInterval(this.pingTimer);
    try {
      this.ws?.close(1000);
    } catch {
      /* ignore */
    }
    this.ws = null;
    this.cbs.clear();
    if (currentParty === this) currentParty = null;
  }
}
