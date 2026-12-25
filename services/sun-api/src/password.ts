import { mergeGuest, newSession, callerState, markRegistered, type SignInResult } from './accounts';
import { hmacHex, safeEqual, toHex, uuid, type TokenInfo } from './crypto';
import type { Env } from './env';
import { ApiError, bad } from './errors';
import { enforce, hit, peek } from './ratelimit';
import { ipKey } from './bonus';
import { getSetting } from './settings';
import { ensurePlayerId, normalizePlayerId, userIdByPlayerId } from './player-id';

/** Workers 的 PBKDF2 最多 100000 次迭代。 */
const ITERATIONS = 100_000;
/**
 * 用户名：2–30 个字符，任何语言的文字（含印地语）、数字、符号都行；不能有空白、尖括号、控制字符。
 * ZWJ / ZWNJ（200d / 200c）是印地语拼写要用的，放行。
 */
export const USERNAME = /^(?:[^\s<>\p{C}]|[\u200c\u200d]){2,30}$/u;
const RESERVED =
  /^(admin|administrator|root|system|support|help|official|khelo|khelo24|sunqq|sun|staff|moderator|mod|test|null|undefined|guest)$/i;

/** 密码：6 位以上，内容不限（纯数字也可以，用户定的）。撞库靠登录失败次数限制来防。 */
export function checkPassword(v: unknown): string {
  if (typeof v !== 'string' || [...v].length < 6 || [...v].length > 64)
    throw bad('password must be 6-64 characters');
  return v;
}

const cleanUsername = (v: unknown) =>
  typeof v === 'string' ? v.normalize('NFC').replace(/\s/g, '') : '';

/** 用户名：见 USERNAME；不区分大小写唯一，空白去掉。长得像 8 位玩家 ID 的不收，否则登录时分不清。 */
export function checkUsername(v: unknown): string {
  const s = cleanUsername(v);
  if (!USERNAME.test(s)) throw bad('username must be 2-30 characters');
  if (normalizePlayerId(s)) throw bad('username cannot look like a player id');
  if (RESERVED.test(s)) throw new ApiError('USERNAME_TAKEN', 'this username is not available');
  return s;
}

/** 登录名：8 位玩家 ID 或用户名。返回规范后的值和查库用的 key。 */
export function checkLogin(v: unknown): { pid: string } | { username: string } {
  const pid = normalizePlayerId(v);
  if (pid) return { pid };
  const s = cleanUsername(v);
  if (USERNAME.test(s)) return { username: s };
  throw bad('enter your 8-digit id or username');
}

/** 昵称是公开的：像手机号或邮箱的用户名不拿来当默认昵称。 */
const publicName = (username: string) =>
  [...username].length <= 20 &&
  !username.includes('@') &&
  !/\d{7}/.test(username.replace(/\D/g, ''));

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

async function usernameTaken(db: D1Database, username: string) {
  return !!(await db
    .prepare('SELECT 1 AS x FROM password_logins WHERE lower(username) = lower(?)')
    .bind(username)
    .first());
}

/** 给用户建密码登录（登录名 = 玩家 ID，可选用户名）。返回玩家 ID。用户已经有了就报错。 */
async function createLogin(
  db: D1Database,
  userId: string,
  password: string,
  username: string | null,
  now: number,
) {
  if (await db.prepare('SELECT 1 AS x FROM password_logins WHERE user_id = ?').bind(userId).first())
    throw new ApiError('IDENTITY_TAKEN', 'this account already has a password');
  if (username && (await usernameTaken(db, username)))
    throw new ApiError('USERNAME_TAKEN', 'this username is taken');
  const pid = await ensurePlayerId(db, userId, now);
  const salt = uuid();
  const hash = await hashPassword(password, salt, ITERATIONS);
  try {
    await db
      .prepare(
        `INSERT INTO password_logins (login_id, user_id, pw_hash, salt, iterations, created_at, updated_at, username)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6, ?7)`,
      )
      .bind(pid, userId, hash, salt, ITERATIONS, now, username)
      .run();
  } catch (e) {
    // 并发：同一账号同时建两次，或用户名刚被别人抢走
    if (/UNIQUE/i.test((e as Error).message)) {
      if (username && (await usernameTaken(db, username)))
        throw new ApiError('USERNAME_TAKEN', 'this username is taken');
      throw new ApiError('IDENTITY_TAKEN', 'this account already has a password');
    }
    throw e;
  }
  // 还没起昵称的，昵称默认用用户名
  if (username && publicName(username))
    await db
      .prepare(
        `INSERT INTO profiles (user_id, nickname, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT (user_id) DO UPDATE SET nickname = ?2, updated_at = ?3 WHERE profiles.nickname IS NULL`,
      )
      .bind(userId, username, now)
      .run();
  return pid;
}

/** 已设密码、还没有用户名的账号补一个用户名（设了就不能改）。 */
export async function setUsername(db: D1Database, userId: string, username: string, now: number) {
  const row = await db
    .prepare('SELECT username FROM password_logins WHERE user_id = ?')
    .bind(userId)
    .first<{ username: string | null }>();
  if (!row) throw new ApiError('NOT_FOUND', 'set a password first');
  if (row.username) throw new ApiError('IDENTITY_TAKEN', 'username is already set');
  if (await usernameTaken(db, username))
    throw new ApiError('USERNAME_TAKEN', 'this username is taken');
  try {
    await db
      .prepare(
        'UPDATE password_logins SET username = ?2, updated_at = ?3 WHERE user_id = ?1 AND username IS NULL',
      )
      .bind(userId, username, now)
      .run();
  } catch (e) {
    if (/UNIQUE/i.test((e as Error).message))
      throw new ApiError('USERNAME_TAKEN', 'this username is taken');
    throw e;
  }
  return { username };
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
  username: string | null,
  caller: TokenInfo | null,
  ip: string,
  now: number,
  /** 大厅算的设备摘要（lib/tasks.ts deviceDigest），用来限每台设备建号数；可空 */
  dev?: string,
): Promise<SignInResult & { loginId: string }> {
  const db = env.DB;
  await enforce(db, `pw-register:ip:${ip}`, 20, 3600, now);
  const st = await callerState(db, caller);
  if (st.registered) {
    const loginId = await createLogin(db, caller!.userId, password, username, now);
    return {
      userId: caller!.userId,
      isNew: false,
      upgraded: false,
      merged: 0,
      linked: true,
      loginId,
    };
  }
  // 先查用户名，免得新建了空账号才发现用户名被占
  if (username && (await usernameTaken(db, username)))
    throw new ApiError('USERNAME_TAKEN', 'this username is taken');
  // 用户名建号的上限（后台「新人奖励」里改，0 = 不限）。超了让玩家改用谷歌或邮箱注册。
  // - 同一台设备一共最多 pwSignupPerDevice 个（用户 12-23 定 2 个；手机、电脑各算一台）。
  //   设备 = 大厅发来的设备摘要；注册成功时在 user_marks 记一条 dev 标记（值加了 signup 前缀，和普通设备标记分开），
  //   数这台设备有几条就是建过几个号，不会过期。没带摘要（老页面、无痕）就不查设备。
  // - 同一个 IP（IPv6 按 /64）每天最多 pwSignupPerIp 个，默认 0 关（印度手机网络很多人共用 IP）。
  const lim = await getSetting(db, 'bonus');
  const devMark =
    lim.pwSignupPerDevice > 0 && dev ? await hmacHex(env.KEY_PEPPER, `signup-dev|${dev}`) : null;
  const ipBucket = lim.pwSignupPerIp > 0 ? `pw-signup:ip:${ipKey(ip)}` : null;
  const full = () =>
    new ApiError('SIGNUP_LIMIT', 'too many ID sign-ups here; use Google or email instead');
  if (devMark) {
    const n = await db
      .prepare(`SELECT COUNT(*) AS n FROM user_marks WHERE kind = 'dev' AND value = ?`)
      .bind(devMark)
      .first<{ n: number }>();
    if ((n?.n ?? 0) >= lim.pwSignupPerDevice) throw full();
  }
  if (ipBucket && (await peek(db, ipBucket, 86_400, now)) >= lim.pwSignupPerIp) throw full();
  const userId = st.guest ? caller!.userId : `u_${uuid()}`;
  if (!st.guest)
    await db
      .prepare(
        'INSERT INTO users (id, device_hash, created_at, last_seen_at) VALUES (?1, ?2, ?3, ?3)',
      )
      .bind(userId, `acct:${userId}`, now)
      .run();
  const loginId = await createLogin(db, userId, password, username, now);
  await markRegistered(db, userId, now);
  if (devMark)
    await db
      .prepare(
        `INSERT OR IGNORE INTO user_marks (user_id, kind, value, seen_at) VALUES (?1, 'dev', ?2, ?3)`,
      )
      .bind(userId, devMark, now)
      .run();
  if (ipBucket) await hit(db, ipBucket, 86_400, now);
  const s = await newSession(env, userId, 'password', now);
  return { ...s, userId, isNew: !st.guest, upgraded: st.guest, merged: 0, linked: false, loginId };
}

/** 玩家 ID 或用户名 + 密码登录。游客带 token 时游客余额并入。错密码按登录名和 IP 限次数。 */
export async function loginWithPassword(
  env: Env,
  login: { pid: string } | { username: string },
  password: string,
  caller: TokenInfo | null,
  ip: string,
  now: number,
): Promise<SignInResult> {
  const db = env.DB;
  const key = 'pid' in login ? login.pid : `@${login.username.toLowerCase()}`;
  const failId = `pw-fail:id:${key}`;
  const failIp = `pw-fail:ip:${ip}`;
  await enforce(db, `pw-login:ip:${ip}`, 60, 600, now);
  if ((await peek(db, failId, 3600, now)) >= 10 || (await peek(db, failIp, 3600, now)) >= 50)
    throw new ApiError('RATE_LIMITED', 'too many wrong passwords, try again later', {
      retryAfter: 3600,
    });
  type Row = { user_id: string; pw_hash: string; salt: string; iterations: number };
  const cols = 'SELECT user_id, pw_hash, salt, iterations FROM password_logins';
  let row: Row | null = null;
  if ('pid' in login) {
    const uid = await userIdByPlayerId(db, login.pid);
    if (uid) row = await db.prepare(`${cols} WHERE user_id = ?`).bind(uid).first<Row>();
  } else {
    row = await db
      .prepare(`${cols} WHERE lower(username) = lower(?)`)
      .bind(login.username)
      .first<Row>();
  }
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
    .prepare('SELECT pw_hash, salt, iterations FROM password_logins WHERE user_id = ?')
    .bind(userId)
    .first<{ pw_hash: string; salt: string; iterations: number }>();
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
  return { loginId: await ensurePlayerId(db, userId, now) };
}

/** 后台重置密码用的随机密码：8 位小写字母和数字，去掉容易看错的 0 o 1 l i（和大厅一键注册一样）。 */
function randomPassword(): string {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint32Array(8)), (n) => abc[n % abc.length]).join(
    '',
  );
}

/**
 * 后台帮玩家重置密码（玩家忘了密码、又没绑邮箱/谷歌，只能找客服）。
 * 生成新的随机密码，旧登录全部下线。新密码只在这次返回里出现，不进审计日志。
 */
export async function adminResetPassword(db: D1Database, userId: string, now: number) {
  const row = await db
    .prepare('SELECT login_id AS loginId FROM password_logins WHERE user_id = ?')
    .bind(userId)
    .first<{ loginId: string }>();
  if (!row) throw new ApiError('NOT_FOUND', 'this account has no id + password login');
  const password = randomPassword();
  const salt = uuid();
  await db.batch([
    db
      .prepare(
        'UPDATE password_logins SET pw_hash = ?, salt = ?, iterations = ?, updated_at = ? WHERE user_id = ?',
      )
      .bind(await hashPassword(password, salt, ITERATIONS), salt, ITERATIONS, now, userId),
    db
      .prepare('UPDATE auth_sessions SET revoked_at = ?1 WHERE user_id = ?2 AND revoked_at IS NULL')
      .bind(now, userId),
  ]);
  return { loginId: row.loginId, password };
}
