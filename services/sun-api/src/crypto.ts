const enc = new TextEncoder();

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
}

export async function hmac(secret: string, data: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(data)));
}

export function toHex(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += x.toString(16).padStart(2, '0');
  return s;
}

export function toB64Url(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function hmacHex(secret: string, data: string): Promise<string> {
  return toHex(await hmac(secret, data));
}

/** 固定时间比较：先各自做 HMAC 再比，长度不同也不泄露信息。 */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([hmac('cmp', a), hmac('cmp', b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

export function uuid(): string {
  return crypto.randomUUID();
}

// ---------- 登录 token：v1.<userId>.<过期秒>.<签名> ----------

export async function signToken(secret: string, userId: string, expSec: number): Promise<string> {
  const body = `v1.${userId}.${expSec}`;
  return `${body}.${toB64Url(await hmac(secret, `auth|${body}`))}`;
}

export async function verifyToken(
  secret: string,
  token: string,
  nowSec: number,
): Promise<string | null> {
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  const [, userId, exp, sig] = parts as [string, string, string, string];
  const body = `v1.${userId}.${exp}`;
  if (!(await safeEqual(sig, toB64Url(await hmac(secret, `auth|${body}`))))) return null;
  const expSec = Number(exp);
  if (!Number.isInteger(expSec) || expSec < nowSec) return null;
  return userId;
}

// ---------- 扣费 ticket：t1.<orderId>.<签名> ----------

export async function signTicket(secret: string, orderId: string, userId: string): Promise<string> {
  return `t1.${orderId}.${toB64Url(await hmac(secret, `ticket|${orderId}|${userId}`))}`;
}

/** 返回 orderId；签名不对返回 null。是否已用过由数据库判断。 */
export async function verifyTicket(
  secret: string,
  ticket: string,
  userId: string,
): Promise<string | null> {
  const parts = ticket.split('.');
  if (parts.length !== 3 || parts[0] !== 't1') return null;
  const [, orderId, sig] = parts as [string, string, string];
  const expect = toB64Url(await hmac(secret, `ticket|${orderId}|${userId}`));
  return (await safeEqual(sig, expect)) ? orderId : null;
}

// ---------- Key ----------

/** Crockford Base32：去掉了容易看错的 I L O U */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const KEY_PREFIX = 'SUN';
const KEY_BODY_LEN = 16; // 16 × 5 = 80 位随机

/** 生成一个新 Key，形如 SUN-7K2M-9QXD-4T0H-BZ3W。 */
export function generateKeyCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(KEY_BODY_LEN));
  let body = '';
  for (const b of bytes) body += ALPHABET[b & 31]; // 256 是 32 的整数倍，没有取模偏差
  return `${KEY_PREFIX}-${body.match(/.{4}/g)!.join('-')}`;
}

/**
 * 把玩家输入的 Key 规范化：去掉空格和连字符、转大写。
 * 新 Key（SUN 开头）再把看错的字符纠正回来（O→0，I/L→1）。
 * 格式明显不对返回 null。
 */
export function normalizeKeyCode(input: string): string | null {
  if (typeof input !== 'string' || input.length > 64) return null;
  const s = input.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (s.length < 8 || s.length > 40) return null;
  if (s.startsWith(KEY_PREFIX) && s.length === KEY_PREFIX.length + KEY_BODY_LEN) {
    const body = s.slice(KEY_PREFIX.length).replace(/O/g, '0').replace(/[IL]/g, '1');
    return /^[0-9A-HJKMNP-TV-Z]+$/.test(body) ? KEY_PREFIX + body : null;
  }
  return s;
}

export function hashKeyCode(pepper: string, normalized: string): Promise<string> {
  return hmacHex(pepper, `key|${normalized}`);
}

export function hashDevice(pepper: string, deviceId: string): Promise<string> {
  return hmacHex(pepper, `device|${deviceId}`);
}
