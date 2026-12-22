/**
 * 好友房间的 Durable Object：每个房间码一个实例，管 WebSocket 连接、存储和定时器。
 * 规则全在 core.ts。用 WebSocket Hibernation：没人说话时实例可以休眠，不计时长费用。
 *
 * 只能经 sun-api 的 Worker 访问（入场券在 Worker 里验过，玩家信息放在 x-party-player 头里传进来）。
 */
import {
  PartyError,
  connect,
  disconnect,
  expired,
  handle,
  newRoom,
  nextWake,
  summary,
  tick,
  type Out,
  type RoomState,
} from './core';
import type { PartyPlayer } from './ticket';

interface Attachment {
  pid: string;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

export class PartyRoom {
  private st: RoomState | null | undefined;

  constructor(
    private ctx: DurableObjectState,
    _env: unknown,
  ) {}

  private async load(): Promise<RoomState | null> {
    if (this.st === undefined) this.st = (await this.ctx.storage.get<RoomState>('st')) ?? null;
    return this.st;
  }

  private async save() {
    if (!this.st) return;
    await this.ctx.storage.put('st', this.st);
    await this.ctx.storage.setAlarm(nextWake(this.st));
  }

  private sockets(pid?: string): WebSocket[] {
    const all = this.ctx.getWebSockets();
    if (!pid) return all;
    return all.filter((ws) => (ws.deserializeAttachment() as Attachment | null)?.pid === pid);
  }

  private send(out: Out[]) {
    for (const o of out) {
      const data = JSON.stringify(o.m);
      for (const ws of this.sockets(o.to)) {
        try {
          ws.send(data);
        } catch {
          /* 已断开 */
        }
      }
    }
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const now = Date.now();
    if (url.pathname === '/init' && req.method === 'POST') {
      if (await this.load()) return json({ error: 'EXISTS' }, 409);
      const b = (await req.json()) as { code: string; gameId: string; host: PartyPlayer };
      this.st = newRoom(b.code, b.gameId, b.host, now);
      await this.save();
      return json(summary(this.st));
    }
    const st = await this.load();
    if (!st || expired(st, now)) return json({ error: 'ROOM_NOT_FOUND' }, 404);
    if (url.pathname === '/info') return json(summary(st));
    // 开局接口核对「这个人是不是在这个房间里」（好友对战不收开局费，见 economy.ts）
    if (url.pathname === '/member') {
      const pid = url.searchParams.get('pid');
      return json({ gameId: st.gameId, member: st.members.some((m) => m.pid === pid) });
    }
    if (url.pathname === '/ws') {
      if (req.headers.get('upgrade') !== 'websocket') return json({ error: 'UPGRADE' }, 426);
      const p = JSON.parse(req.headers.get('x-party-player') ?? 'null') as PartyPlayer | null;
      if (!p) return json({ error: 'UNAUTHORIZED' }, 401);
      let out: Out[];
      try {
        out = connect(st, p, now);
      } catch (e) {
        if (e instanceof PartyError) return json({ error: e.code }, 409);
        throw e;
      }
      // 同一个人开了第二个窗口：旧连接让位
      for (const old of this.sockets(p.pid)) old.close(4001, 'replaced');
      const pair = new WebSocketPair();
      const [client, server] = [pair[0], pair[1]];
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ pid: p.pid } satisfies Attachment);
      await this.save();
      this.send(out);
      return new Response(null, { status: 101, webSocket: client });
    }
    return json({ error: 'NOT_FOUND' }, 404);
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const st = await this.load();
    const a = ws.deserializeAttachment() as Attachment | null;
    if (!st || !a) return ws.close(4004, 'gone');
    if (typeof raw !== 'string' || raw.length > 4000) return;
    let msg: unknown;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    try {
      const out = handle(st, a.pid, msg, Date.now());
      await this.save();
      this.send(out);
      if ((msg as { t?: string }).t === 'leave') ws.close(1000, 'left');
    } catch (e) {
      if (!(e instanceof PartyError)) throw e;
      try {
        ws.send(JSON.stringify({ t: 'error', code: e.code }));
      } catch {
        /* 已断开 */
      }
    }
  }

  async webSocketClose(ws: WebSocket) {
    await this.onGone(ws);
  }

  async webSocketError(ws: WebSocket) {
    await this.onGone(ws);
  }

  private async onGone(ws: WebSocket) {
    const st = await this.load();
    const a = ws.deserializeAttachment() as Attachment | null;
    if (!st || !a) return;
    // 这个人还有别的连接（换了窗口）就不算掉线
    if (this.sockets(a.pid).some((x) => x !== ws && x.readyState === WebSocket.OPEN)) return;
    const out = disconnect(st, a.pid, Date.now());
    await this.save();
    this.send(out);
  }

  async alarm() {
    const st = await this.load();
    if (!st) return;
    const now = Date.now();
    if (expired(st, now)) {
      for (const ws of this.sockets()) ws.close(4004, 'expired');
      await this.ctx.storage.deleteAll();
      this.st = null;
      return;
    }
    const out = tick(st, now);
    await this.save();
    this.send(out);
  }
}
