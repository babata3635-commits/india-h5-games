const enc = new TextEncoder();

type HmacHash = 'SHA-256' | 'SHA-512';

async function hmacKey(secret: string, hash: HmacHash): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash }, false, [
    'sign',
  ]);
}

export async function hmac(
  secret: string,
  data: string,
  hash: HmacHash = 'SHA-256',
): Promise<Uint8Array> {
  return new Uint8Array(
    await crypto.subtle.sign('HMAC', await hmacKey(secret, hash), enc.encode(data)),
  );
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

export async function hmacHex(
  secret: string,
  data: string,
  hash: HmacHash = 'SHA-256',
): Promise<string> {
  return toHex(await hmac(secret, data, hash));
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
const KEY_LEN = 12; // 12 × 5 = 60 位随机；配合兑换限频，猜中的概率可以忽略

function formatKey(bytes: Uint8Array): string {
  let body = '';
  for (let i = 0; i < KEY_LEN; i++) body += ALPHABET[bytes[i]! & 31]; // 256 是 32 的整数倍，没有取模偏差
  return body.match(/.{4}/g)!.join('-');
}

/** 生成一个新 Key，形如 7K2M-9QXD-4T0H。 */
export function generateKeyCode(): string {
  return formatKey(crypto.getRandomValues(new Uint8Array(KEY_LEN)));
}

/**
 * 由密钥和种子确定地算出一个 Key：同样的种子永远得到同一个 Key。
 * 合作方接口用它做幂等（重试时返回同一个 Key），而数据库仍然只存哈希。
 */
export async function deriveKeyCode(secret: string, seed: string): Promise<string> {
  return formatKey(await hmac(secret, `derive-key|${seed}`));
}

/**
 * 把玩家输入的 Key 规范化：去掉空格和连字符、转大写。
 * 12 位的新 Key 再把看错的字符纠正回来（O→0，I/L→1）。
 * 格式明显不对返回 null。
 */
export function normalizeKeyCode(input: string): string | null {
  if (typeof input !== 'string' || input.length > 64) return null;
  const s = input.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (s.length < 8 || s.length > 40) return null;
  if (s.length === KEY_LEN) {
    const fixed = s.replace(/O/g, '0').replace(/[IL]/g, '1');
    if (/^[0-9A-HJKMNP-TV-Z]+$/.test(fixed)) return fixed;
  }
  return s;
}

export function hashKeyCode(pepper: string, normalized: string): Promise<string> {
  return hmacHex(pepper, `key|${normalized}`);
}

export function hashDevice(pepper: string, deviceId: string): Promise<string> {
  return hmacHex(pepper, `device|${deviceId}`);
}

// ---------- 注册账号的登录 token：v2.<userId>.<过期秒>.<sid>.<签名> ----------
// 和 v1 不同，v2 带登录会话 id，服务端可以吊销（登出、注销）。

export async function signAccountToken(
  secret: string,
  userId: string,
  expSec: number,
  sid: string,
): Promise<string> {
  const body = `v2.${userId}.${expSec}.${sid}`;
  return `${body}.${toB64Url(await hmac(secret, `auth2|${body}`))}`;
}

export type TokenInfo = { userId: string; sid: string | null };

/** 同时认 v1（游客）和 v2（注册账号）。只核对签名和过期，v2 是否被吊销由调用方查库。 */
export async function readToken(
  secret: string,
  token: string,
  nowSec: number,
): Promise<TokenInfo | null> {
  if (token.startsWith('v1.')) {
    const userId = await verifyToken(secret, token, nowSec);
    return userId ? { userId, sid: null } : null;
  }
  const parts = token.split('.');
  if (parts.length !== 5 || parts[0] !== 'v2') return null;
  const [, userId, exp, sid, sig] = parts as [string, string, string, string, string];
  const body = `v2.${userId}.${exp}.${sid}`;
  if (!(await safeEqual(sig, toB64Url(await hmac(secret, `auth2|${body}`))))) return null;
  const expSec = Number(exp);
  if (!Number.isInteger(expSec) || expSec < nowSec) return null;
  return { userId, sid };
}

/** 6 位数字验证码，无取模偏差。 */
export function generateOtp(): string {
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0]! < 4_294_000_000) return String(buf[0]! % 1_000_000).padStart(6, '0');
  }
}
