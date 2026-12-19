import { ApiError } from './errors';

/**
 * 校验 Google Identity Services 返回的 ID token（RS256 JWT）。
 * 公钥从 Google 的 JWKS 取，缓存在 Worker 实例内存里一小时。
 */
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
type Jwk = JsonWebKey & { kid: string };
let cache: { at: number; keys: Jwk[] } | null = null;
let fetchJwks = async (): Promise<Jwk[]> => {
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error(`jwks ${res.status}`);
  return ((await res.json()) as { keys: Jwk[] }).keys;
};

/** 测试用：替换取公钥的函数。 */
export function setJwksSource(fn: () => Promise<Jwk[]>) {
  fetchJwks = fn;
  cache = null;
}

function b64urlDecode(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function keys(now: number, force = false) {
  if (!cache || force || now - cache.at > 3_600_000) cache = { at: now, keys: await fetchJwks() };
  return cache.keys;
}

export interface GoogleClaims {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

export async function verifyGoogleIdToken(
  idToken: string,
  clientId: string,
  now: number,
): Promise<GoogleClaims> {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new ApiError('GOOGLE_INVALID', 'invalid id token');
  let header: { alg?: string; kid?: string };
  let claims: GoogleClaims & { aud?: string; iss?: string; exp?: number };
  try {
    header = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0]!)));
    claims = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1]!)));
  } catch {
    throw new ApiError('GOOGLE_INVALID', 'invalid id token');
  }
  if (header.alg !== 'RS256' || !header.kid)
    throw new ApiError('GOOGLE_INVALID', 'invalid id token');
  let list: Jwk[];
  try {
    list = await keys(now);
    if (!list.some((k) => k.kid === header.kid)) list = await keys(now, true); // Google 换钥了
  } catch (e) {
    console.error('google jwks', e);
    throw new ApiError('GOOGLE_UNAVAILABLE', 'google sign-in is temporarily unavailable');
  }
  const jwk = list.find((k) => k.kid === header.kid);
  if (!jwk) throw new ApiError('GOOGLE_INVALID', 'invalid id token');
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const ok = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    b64urlDecode(parts[2]!),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!ok) throw new ApiError('GOOGLE_INVALID', 'invalid id token');
  if (claims.aud !== clientId) throw new ApiError('GOOGLE_INVALID', 'token is for another app');
  if (claims.iss !== 'https://accounts.google.com' && claims.iss !== 'accounts.google.com')
    throw new ApiError('GOOGLE_INVALID', 'invalid issuer');
  if (typeof claims.exp !== 'number' || claims.exp * 1000 < now)
    throw new ApiError('GOOGLE_INVALID', 'token expired');
  if (typeof claims.sub !== 'string' || !claims.sub)
    throw new ApiError('GOOGLE_INVALID', 'invalid id token');
  return claims;
}
