import { hmac, safeEqual, toB64Url } from '../crypto';

/**
 * 好友房间的入场券：大厅（带登录 token）换一张短期票，交给 iframe 里的游戏，
 * 游戏用它建房、连 WebSocket（浏览器的 WebSocket 不能带 Authorization 头）。
 * 票里只有对外公开的玩家 ID 和昵称，不含内部 userId，泄露了也只能冒充 10 分钟的游戏座位。
 *
 * 格式：pt1.<base64url(JSON)>.<HMAC>
 */
export interface PartyPlayer {
  /** 8 位玩家 ID */
  pid: string;
  /** 显示名（昵称 / 用户名 / Player 1234） */
  name: string;
  /** 头像（profiles.avatar，可能为空） */
  av: string | null;
  /** VIP 等级（游客 null） */
  lv: number | null;
}

export const TICKET_TTL_SEC = 15 * 60;

const enc = (s: string) => toB64Url(new TextEncoder().encode(s));
const dec = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0)));
};

export async function signPartyTicket(
  secret: string,
  p: PartyPlayer,
  nowMs: number,
): Promise<{ ticket: string; expiresAt: number }> {
  const exp = Math.floor(nowMs / 1000) + TICKET_TTL_SEC;
  const body = `pt1.${enc(JSON.stringify({ ...p, e: exp }))}`;
  const sig = toB64Url(await hmac(secret, `party|${body}`));
  return { ticket: `${body}.${sig}`, expiresAt: exp * 1000 };
}

export async function readPartyTicket(
  secret: string,
  ticket: unknown,
  nowMs: number,
): Promise<PartyPlayer | null> {
  if (typeof ticket !== 'string' || ticket.length > 1200) return null;
  const parts = ticket.split('.');
  if (parts.length !== 3 || parts[0] !== 'pt1') return null;
  const body = `${parts[0]}.${parts[1]}`;
  const want = toB64Url(await hmac(secret, `party|${body}`));
  if (!(await safeEqual(want, parts[2]!))) return null;
  try {
    const j = JSON.parse(dec(parts[1]!)) as PartyPlayer & { e: number };
    if (typeof j.e !== 'number' || j.e * 1000 < nowMs) return null;
    if (typeof j.pid !== 'string' || !/^[1-9]\d{7}$/.test(j.pid)) return null;
    return {
      pid: j.pid,
      name: typeof j.name === 'string' ? j.name.slice(0, 24) : `Player ${j.pid.slice(-4)}`,
      av: typeof j.av === 'string' ? j.av.slice(0, 200) : null,
      lv: typeof j.lv === 'number' ? j.lv : null,
    };
  } catch {
    return null;
  }
}
