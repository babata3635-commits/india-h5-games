import type { Context, Hono } from 'hono';
import type { Ctx } from '../app';
import { originAllowed } from '../app';
import type { Env } from '../env';
import { ApiError, bad } from '../errors';
import { ensurePlayerId } from '../player-id';
import { enforce } from '../ratelimit';
import { vipLevels } from '../vip';
import { PARTY_GAMES } from './games';
import { readPartyTicket, signPartyTicket, type PartyPlayer } from './ticket';

/**
 * 好友房间接口：
 *   POST /v1/party/ticket            （登录 token）换入场券，给 iframe 里的游戏用
 *   POST /v1/party/rooms             { ticket, gameId } 建房，返回房间码
 *   GET  /v1/party/rooms/:code       房间概况（公开：分享页、加入前预览）
 *   GET  /v1/party/rooms/:code/ws?ticket=…   WebSocket（在 index.ts 里直接转给房间对象，不经过 Hono）
 * 协议见 docs/contracts/party-protocol.md。
 */

/** 房间码：6 位，去掉容易看错的 0/O、1/I/L */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE = /^[A-HJKMNP-Z2-9]{6}$/;

export function newRoomCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(6));
  return [...b].map((x) => CODE_ALPHABET[x % CODE_ALPHABET.length]).join('');
}

export function normalizeRoomCode(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toUpperCase();
  return ROOM_CODE.test(s) ? s : null;
}

function ns(env: Env): DurableObjectNamespace {
  if (!env.PARTY) throw new ApiError('PARTY_UNAVAILABLE', 'friend rooms are not enabled');
  return env.PARTY;
}

const stubFor = (env: Env, code: string) => ns(env).get(ns(env).idFromName(code));

async function playerInfo(env: Env, userId: string, now: number): Promise<PartyPlayer> {
  const db = env.DB;
  const [pid, row, levels] = await Promise.all([
    ensurePlayerId(db, userId, now),
    db
      .prepare(
        `SELECT p.nickname, p.avatar, l.username FROM users u
         LEFT JOIN profiles p ON p.user_id = u.id
         LEFT JOIN password_logins l ON l.user_id = u.id
         WHERE u.id = ?`,
      )
      .bind(userId)
      .first<{ nickname: string | null; avatar: string | null; username: string | null }>()
      .catch(() => null),
    vipLevels(db, [userId]).catch(() => ({}) as Record<string, number | null>),
  ]);
  const name = (row?.nickname || row?.username || `Player ${pid.slice(-4)}`).slice(0, 24);
  return { pid, name, av: row?.avatar ?? null, lv: levels[userId] ?? null };
}

export function partyRoutes(
  app: Hono<Ctx>,
  h: {
    body: (c: Context<Ctx>) => Promise<Record<string, unknown>>;
    ip: (c: Context<Ctx>) => string;
  },
) {
  app.post('/v1/party/ticket', async (c) => {
    const now = Date.now();
    ns(c.env);
    await enforce(c.env.DB, `party-ticket:user:${c.get('userId')}`, 30, 600, now);
    const p = await playerInfo(c.env, c.get('userId'), now);
    const t = await signPartyTicket(c.env.TOKEN_SECRET, p, now);
    return c.json({ ...t, playerId: p.pid, name: p.name });
  });

  app.post('/v1/party/rooms', async (c) => {
    const now = Date.now();
    const b = await h.body(c);
    const p = await readPartyTicket(c.env.TOKEN_SECRET, b.ticket, now);
    if (!p) throw new ApiError('PARTY_TICKET', 'ticket expired or invalid');
    const gameId = b.gameId;
    if (typeof gameId !== 'string' || !PARTY_GAMES[gameId])
      throw bad('this game has no friend rooms');
    await enforce(c.env.DB, `party-room:pid:${p.pid}`, 20, 600, now);
    await enforce(c.env.DB, `party-room:ip:${h.ip(c)}`, 60, 600, now);
    for (let i = 0; i < 5; i++) {
      const code = newRoomCode();
      const res = await stubFor(c.env, code).fetch('https://room/init', {
        method: 'POST',
        body: JSON.stringify({ code, gameId, host: p }),
      });
      if (res.status === 409) continue; // 房间码撞了
      if (!res.ok) throw new Error(`party init failed: ${res.status}`);
      return c.json(await res.json());
    }
    throw new Error('could not allocate a room code');
  });

  app.get('/v1/party/rooms/:code', async (c) => {
    const code = normalizeRoomCode(c.req.param('code'));
    if (!code) throw new ApiError('ROOM_NOT_FOUND', 'no such room');
    const res = await stubFor(c.env, code).fetch('https://room/info');
    if (res.status === 404) throw new ApiError('ROOM_NOT_FOUND', 'room expired or not found');
    return c.json(await res.json());
  });
}

const WS_PATH = /^\/v1\/party\/rooms\/([^/]+)\/ws$/;

/**
 * WebSocket 握手直接在这里处理：Hono 的中间件会重新包装响应，101 响应带的 webSocket 会丢。
 * 不是这个路径返回 null，交给 Hono。
 */
export async function partySocket(req: Request, env: Env): Promise<Response | null> {
  const url = new URL(req.url);
  const m = WS_PATH.exec(url.pathname);
  if (!m) return null;
  const err = (error: string, status: number) =>
    new Response(JSON.stringify({ error }), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  if (!env.PARTY) return err('PARTY_UNAVAILABLE', 503);
  if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket')
    return err('UPGRADE_REQUIRED', 426);
  // 浏览器会带 Origin：只接受大厅自己的页面（游戏 iframe 和大厅同源）
  const origin = req.headers.get('origin');
  if (origin && !originAllowed(env.ALLOWED_ORIGINS, origin)) return err('FORBIDDEN', 403);
  const code = normalizeRoomCode(decodeURIComponent(m[1]!));
  if (!code) return err('ROOM_NOT_FOUND', 404);
  const p = await readPartyTicket(env.TOKEN_SECRET, url.searchParams.get('ticket'), Date.now());
  if (!p) return err('PARTY_TICKET', 403);
  const headers = new Headers(req.headers);
  headers.set('x-party-player', JSON.stringify(p));
  return stubFor(env, code).fetch('https://room/ws', { headers });
}
