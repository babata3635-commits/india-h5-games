import { mergeGuest, newSession, callerState, markRegistered, type SignInResult } from './accounts';
import { safeEqual, toHex, uuid, type TokenInfo } from './crypto';
import type { Env } from './env';
import { ApiError, bad } from './errors';
import { enforce, hit, peek } from './ratelimit';

/** Workers 的 PBKDF2 最多 100000 次迭代。 */
const ITERATIONS = 100_000;
const LOGIN_ID = /^[1-9]\d{7}$/;

export function checkPassword(v: unknown): string {
  if (typeof v !== 'string' || [...v].length < 8 || [...v].length > 64)
    throw bad('password must be 8-64 characters');
  if (/^\d+$/.test(v) || /^(.)\1+$/.test(v)) throw bad('password is too simple');
  return v;
}

export function checkLoginId(v: unknown): string {
  const s = typeof v === 'string' ? v.replace(/[\s-]/g, '') : '';
  if (!LOGIN_ID.test(s)) throw bad('id must be 8 digits');
  return s;
}

async function hashPassword(password: string, salt: string, iterations: number) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations },
    key,
    256,
  );
  return toHex(new Uint8Array(bits));
}

function randomLoginId(): string {
  const b = crypto.getRandomValues(new Uint32Array(1))[0]!;
  return String(10_000_000 + (b % 90_000_000));
}

/** 给用户建一个 ID + 密码登录。返回生成的 ID。用户已经有了就报错。 */
async function createLogin(db: D1Database, userId: string, password: string, now: number) {
  const salt = uuid();
  const hash = await hashPassword(password, salt, ITERATIONS);
  for (let i = 0; i < 8; i++) {
    const id = randomLoginId();
    const r = await db
      .prepare(
        `INSERT OR IGNORE INTO password_logins (login_id, user_id, pw_hash, salt, iterations, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)`,
      )
      .bind(id, userId, hash, salt, ITERATIONS, now)
      .run();
    if (r.meta.changes === 1) return id;
    const own = await db
      .prepare('SELECT 1 AS x FROM password_logins WHERE user_id = ?')
      .bind(userId)
      .first();
    if (own) throw new ApiError('IDENTITY_TAKEN', 'this account already has an ID');
  }
  throw new ApiError('INTERNAL', 'could not allocate an id');
}

/**
 * 用密码注册，系统分配 8 位 ID。
 * - 游客带 token：游客账号升级为注册账号，余额不变
 * - 注册账号带 token（手机号/邮箱注册的）：给它加一个 ID + 密码登录方式
 * - 不带 token：新建账号
 */
export async function registerWithPassword(
  env: Env,
  password: string,
  caller: TokenInfo | null,
  ip: string,
  now: number,
): Promise<SignInResult & { loginId: string }> {
  const db = env.DB;
  await enforce(db, `pw-register:ip:${ip}`, 20, 3600, now);
  const st = await callerState(db, caller);
  if (st.registered) {
    const loginId = await createLogin(db, caller!.userId, password, now);
    return {
      userId: caller!.userId,
      isNew: false,
      upgraded: false,
      merged: 0,
      linked: true,
      loginId,
    };
  }
  const userId = st.guest ? caller!.userId : `u_${uuid()}`;
  if (!st.guest)
    await db
      .prepare(
        'INSERT INTO users (id, device_hash, created_at, last_seen_at) VALUES (?1, ?2, ?3, ?3)',
      )
      .bind(userId, `acct:${userId}`, now)
      .run();
  const loginId = await createLogin(db, userId, password, now);
  await markRegistered(db, userId, now);
  const s = await newSession(env, userId, 'password', now);
  return { ...s, userId, isNew: !st.guest, upgraded: st.guest, merged: 0, linked: false, loginId };
}

/** ID + 密码登录。游客带 token 时游客余额并入。错密码按 ID 和 IP 限次数。 */
export async function loginWithPassword(
  env: Env,
  loginId: string,
  password: string,
  caller: TokenInfo | null,
  ip: string,
  now: number,
): Promise<SignInResult> {
  const db = env.DB;
  const failId = `pw-fail:id:${loginId}`;
  const failIp = `pw-fail:ip:${ip}`;
  await enforce(db, `pw-login:ip:${ip}`, 60, 600, now);
  if ((await peek(db, failId, 3600, now)) >= 10 || (await peek(db, failIp, 3600, now)) >= 50)
    throw new ApiError('RATE_LIMITED', 'too many wrong passwords, try again later', {
      retryAfter: 3600,
    });
  const row = await db
    .prepare('SELECT user_id, pw_hash, salt, iterations FROM password_logins WHERE login_id = ?')
    .bind(loginId)
    .first<{ user_id: string; pw_hash: string; salt: string; iterations: number }>();
  // ID 不存在也照样算一次哈希，响应时间不泄露 ID 是否存在
  const hash = await hashPassword(
    password,
    row?.salt ?? 'no-such-id',
    row?.iterations ?? ITERATIONS,
  );
  if (!row || !(await safeEqual(hash, row.pw_hash))) {
    await hit(db, failId, 3600, now);
    await hit(db, failIp, 3600, now);
    throw new ApiError('PASSWORD_WRONG', 'id or password is wrong');
  }
  const st = await callerState(db, caller);
  let merged = 0;
  if (st.guest && caller!.userId !== row.user_id)
    merged = await mergeGuest(db, caller!.userId, row.user_id, now);
  const s = await newSession(env, row.user_id, 'password', now);
  return { ...s, userId: row.user_id, isNew: false, upgraded: false, merged, linked: false };
}

/** 改密码（要旧密码）。手机号/邮箱注册、还没有 ID 的账号用 registerWithPassword 加一个。 */
export async function changePassword(
  env: Env,
  userId: string,
  oldPassword: string,
  newPassword: string,
  now: number,
  keepSid: string | null = null,
) {
  const db = env.DB;
  await enforce(db, `pw-change:user:${userId}`, 10, 3600, now);
  const row = await db
    .prepare('SELECT login_id, pw_hash, salt, iterations FROM password_logins WHERE user_id = ?')
    .bind(userId)
    .first<{ login_id: string; pw_hash: string; salt: string; iterations: number }>();
  if (!row) throw new ApiError('NOT_FOUND', 'this account has no id yet');
  if (!(await safeEqual(await hashPassword(oldPassword, row.salt, row.iterations), row.pw_hash)))
    throw new ApiError('PASSWORD_WRONG', 'old password is wrong');
  const salt = uuid();
  await db
    .prepare(
      'UPDATE password_logins SET pw_hash = ?, salt = ?, iterations = ?, updated_at = ? WHERE user_id = ?',
    )
    .bind(await hashPassword(newPassword, salt, ITERATIONS), salt, ITERATIONS, now, userId)
    .run();
  // 改密码后其他设备全部下线（本机会话保留）
  await db
    .prepare(
      'UPDATE auth_sessions SET revoked_at = ?1 WHERE user_id = ?2 AND revoked_at IS NULL AND id IS NOT ?3',
    )
    .bind(now, userId, keepSid)
    .run();
  return { loginId: row.login_id };
}
