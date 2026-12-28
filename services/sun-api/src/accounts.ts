import { signAccountToken, uuid, type TokenInfo } from './crypto';
import { getLimits, type Env } from './env';
import { ApiError, bad } from './errors';
import { banState, cleanBio } from './moderation';
import { ensurePlayerId } from './player-id';

export type IdentityKind = 'phone' | 'email' | 'google';

/** 头像只能从这组里选（大厅里的头像选择器用同一组）。 */
export const AVATARS = ['🏏', '🎮', '🦁', '🐯', '🚀', '👑', '⚡', '🎯', '🏎️', '🥷', '🦚', '🐘'];
export const LANGS = ['en', 'hi', 'hl'];
const SLUG = /^[a-z0-9][a-z0-9-]{0,79}$/;
const MAX_FAVORITES = 200;

interface ProfileRow {
  nickname: string | null;
  bio: string | null;
  avatar: string | null;
  lang: string | null;
  registered_at: number | null;
  deleted_at: number | null;
}

export function slug(v: unknown): string {
  if (typeof v !== 'string' || !SLUG.test(v)) throw bad('slug is invalid');
  return v;
}

async function profile(db: D1Database, userId: string) {
  return db
    .prepare(
      'SELECT nickname, bio, avatar, lang, registered_at, deleted_at FROM profiles WHERE user_id = ?',
    )
    .bind(userId)
    .first<ProfileRow>();
}

/**
 * 鉴权：核对 token 对应的账号还能用。
 * - v2（注册账号）：登录会话没被吊销、没过期。
 * - v1（游客）：这个游客没升级成注册账号、没注销、没并入别的账号（否则旧游客 token 作废）。
 */
export async function checkAuth(db: D1Database, t: TokenInfo, now: number): Promise<boolean> {
  if (t.sid) {
    const s = await db
      .prepare(
        'SELECT 1 AS ok FROM auth_sessions WHERE id = ? AND user_id = ? AND revoked_at IS NULL AND expires_at > ?',
      )
      .bind(t.sid, t.userId, now)
      .first<{ ok: number }>();
    return !!s;
  }
  const p = await db
    .prepare(
      'SELECT 1 AS dead FROM profiles WHERE user_id = ? AND (registered_at IS NOT NULL OR deleted_at IS NOT NULL)',
    )
    .bind(t.userId)
    .first<{ dead: number }>();
  return !p;
}

export async function newSession(env: Env, userId: string, method: string, now: number) {
  const sid = `as_${uuid()}`;
  const ttl = getLimits(env).tokenTtlSec;
  const expSec = Math.floor(now / 1000) + ttl;
  await env.DB.prepare(
    'INSERT INTO auth_sessions (id, user_id, method, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(sid, userId, method, now, expSec * 1000)
    .run();
  return {
    token: await signAccountToken(env.TOKEN_SECRET, userId, expSec, sid),
    expiresAt: expSec * 1000,
  };
}

/**
 * 游客的余额、收藏、最近玩过并入正式账号，游客账号作废。
 * 余额转移在一个事务里：两笔 adjust 流水（merge-out / merge-in），账本可对账。
 * 只并一次（ledger 的 UNIQUE(type, ref) 保证）。
 */
export async function mergeGuest(db: D1Database, guestId: string, targetId: string, now: number) {
  const g = await db
    .prepare('SELECT balance FROM users WHERE id = ?')
    .bind(guestId)
    .first<{ balance: number }>();
  const amt = g?.balance ?? 0;
  // 第 1 条写入 merge-out 流水是"闸门"：余额对不上或以前并过，后面三条都不生效
  const gate = `EXISTS (SELECT 1 FROM ledger WHERE type = 'adjust' AND ref = 'merge-out:' || ?1 AND note = ?2 AND created_at = ?4)`;
  const money =
    amt > 0
      ? [
          db
            .prepare(
              `INSERT OR IGNORE INTO ledger (user_id, type, amount, balance_after, ref, note, created_at)
               SELECT id, 'adjust', -?3, balance - ?3, 'merge-out:' || id, ?2, ?4 FROM users WHERE id = ?1 AND balance >= ?3`,
            )
            .bind(guestId, targetId, amt, now),
          db
            .prepare(`UPDATE users SET balance = balance - ?3 WHERE id = ?1 AND ${gate}`)
            .bind(guestId, targetId, amt, now),
          db
            .prepare(`UPDATE users SET balance = balance + ?3 WHERE id = ?2 AND ${gate}`)
            .bind(guestId, targetId, amt, now),
          db
            .prepare(
              `INSERT OR IGNORE INTO ledger (user_id, type, amount, balance_after, ref, note, created_at)
               SELECT ?2, 'adjust', ?3, (SELECT balance FROM users WHERE id = ?2), 'merge-in:' || ?1, 'guest ' || ?1, ?4
               WHERE ${gate}`,
            )
            .bind(guestId, targetId, amt, now),
        ]
      : [];
  await db.batch([
    ...money,
    db
      .prepare(
        `INSERT OR IGNORE INTO favorites (user_id, game_slug, created_at)
         SELECT ?2, game_slug, created_at FROM favorites WHERE user_id = ?1`,
      )
      .bind(guestId, targetId),
    db
      .prepare(
        `INSERT INTO play_history (user_id, game_slug, plays, last_played_at)
         SELECT ?2, game_slug, plays, last_played_at FROM play_history WHERE user_id = ?1 AND 1
         ON CONFLICT (user_id, game_slug) DO UPDATE SET plays = plays + excluded.plays,
           last_played_at = MAX(last_played_at, excluded.last_played_at)`,
      )
      .bind(guestId, targetId),
    // 游客砸金蛋中的实物、线上奖品跟着走，登录到已有账号后在「我的奖品」里还看得到
    db
      .prepare('UPDATE festival_claims SET user_id = ?2 WHERE user_id = ?1')
      .bind(guestId, targetId),
    db.prepare('DELETE FROM favorites WHERE user_id = ?').bind(guestId),
    db.prepare('DELETE FROM play_history WHERE user_id = ?').bind(guestId),
    db.prepare(`UPDATE users SET device_hash = 'merged:' || id WHERE id = ?`).bind(guestId),
    db
      .prepare(
        `INSERT INTO profiles (user_id, deleted_at, updated_at) VALUES (?1, ?2, ?2)
         ON CONFLICT (user_id) DO UPDATE SET deleted_at = ?2, updated_at = ?2`,
      )
      .bind(guestId, now),
  ]);
  const r = await db
    .prepare(`SELECT amount FROM ledger WHERE type = 'adjust' AND ref = ? AND created_at = ?`)
    .bind(`merge-in:${guestId}`, now)
    .first<{ amount: number }>();
  return r?.amount ?? 0;
}

export interface SignInResult {
  token?: string;
  expiresAt?: number;
  userId: string;
  isNew: boolean;
  /** 游客账号直接升级成了注册账号（余额原样保留） */
  upgraded: boolean;
  /** 游客余额并入了已有账号的数额 */
  merged: number;
  /** 已登录的注册账号绑定了新的手机号/邮箱/Google */
  linked: boolean;
}

/**
 * 用一个已验证的身份（手机号、邮箱、Google）登录或注册。
 * caller 是请求里带的 token（可以没有）：
 * - 注册账号带 token → 绑定这个身份到当前账号（换手机号/邮箱也走这里）
 * - 游客带 token、身份是新的 → 游客升级为注册账号，余额不变
 * - 游客带 token、身份已注册 → 登录那个账号，游客余额并过去
 * - 不带 token → 登录或新建账号
 */
/** 请求里带的 token 是游客、注册账号，还是都不是。 */
export async function callerState(db: D1Database, caller: TokenInfo | null) {
  const p = caller ? await profile(db, caller.userId) : null;
  return {
    registered: !!caller?.sid && !!p?.registered_at && !p.deleted_at,
    guest: !!caller && !caller.sid && !p?.registered_at && !p?.deleted_at,
  };
}

/** 标记为注册账号；设备不再指向它（登出后同一设备得到新的游客，而不是直接进这个账号）。 */
export async function markRegistered(db: D1Database, userId: string, now: number) {
  await db.batch([
    db
      .prepare(`UPDATE users SET device_hash = 'acct:' || id, last_seen_at = ?2 WHERE id = ?1`)
      .bind(userId, now),
    db
      .prepare(
        `INSERT INTO profiles (user_id, registered_at, updated_at) VALUES (?1, ?2, ?2)
         ON CONFLICT (user_id) DO UPDATE SET registered_at = ?2, updated_at = ?2`,
      )
      .bind(userId, now),
  ]);
}

export async function signInWithIdentity(
  env: Env,
  kind: IdentityKind,
  value: string,
  caller: TokenInfo | null,
  now: number,
): Promise<SignInResult> {
  const db = env.DB;
  const callerProfile = caller ? await profile(db, caller.userId) : null;
  const callerRegistered =
    !!caller?.sid && !!callerProfile?.registered_at && !callerProfile.deleted_at;
  const callerGuest =
    !!caller && !caller.sid && !callerProfile?.registered_at && !callerProfile?.deleted_at;
  const owner = () =>
    db
      .prepare('SELECT user_id FROM identities WHERE kind = ? AND value = ?')
      .bind(kind, value)
      .first<{ user_id: string }>();

  if (callerRegistered) {
    const ex = await owner();
    if (ex && ex.user_id !== caller!.userId)
      throw new ApiError('IDENTITY_TAKEN', `this ${kind} belongs to another account`);
    if (!ex) {
      // 换绑：同一种身份只留一个
      const [, ins] = await db.batch([
        db
          .prepare('DELETE FROM identities WHERE user_id = ? AND kind = ?')
          .bind(caller!.userId, kind),
        db
          .prepare(
            'INSERT OR IGNORE INTO identities (kind, value, user_id, created_at) VALUES (?, ?, ?, ?)',
          )
          .bind(kind, value, caller!.userId, now),
      ]);
      if (ins?.meta.changes !== 1)
        throw new ApiError('IDENTITY_TAKEN', `this ${kind} belongs to another account`);
    }
    return { userId: caller!.userId, isNew: false, upgraded: false, merged: 0, linked: true };
  }

  let ex = await owner();
  let userId: string;
  let isNew = false;
  let upgraded = false;
  let merged = 0;
  if (!ex) {
    userId = callerGuest ? caller!.userId : `u_${uuid()}`;
    if (!callerGuest) {
      await db
        .prepare(
          'INSERT INTO users (id, device_hash, created_at, last_seen_at) VALUES (?1, ?2, ?3, ?3)',
        )
        .bind(userId, `acct:${userId}`, now)
        .run();
    }
    const ins = await db
      .prepare(
        'INSERT OR IGNORE INTO identities (kind, value, user_id, created_at) VALUES (?, ?, ?, ?)',
      )
      .bind(kind, value, userId, now)
      .run();
    if (ins.meta.changes === 1) {
      await db.batch([
        // 设备不再指向这个账号：登出后同一设备会得到一个新的游客账号，而不是直接进注册账号
        db
          .prepare(`UPDATE users SET device_hash = 'acct:' || id, last_seen_at = ?2 WHERE id = ?1`)
          .bind(userId, now),
        db
          .prepare(
            `INSERT INTO profiles (user_id, registered_at, updated_at) VALUES (?1, ?2, ?2)
             ON CONFLICT (user_id) DO UPDATE SET registered_at = ?2, updated_at = ?2`,
          )
          .bind(userId, now),
      ]);
      isNew = !callerGuest;
      upgraded = callerGuest;
    } else {
      // 并发：同一身份刚被别的请求注册了，按已有账号处理（新建的空用户没有身份，不会被用到）
      ex = await owner();
      if (!ex) throw new ApiError('INTERNAL');
    }
  }
  if (ex) {
    userId = ex.user_id;
    if (callerGuest && caller!.userId !== userId)
      merged = await mergeGuest(db, caller!.userId, userId, now);
  }
  const s = await newSession(env, userId!, kind, now);
  return { ...s, userId: userId!, isNew, upgraded, merged, linked: false };
}

const mask = (kind: string, v: string) => {
  if (kind === 'phone') return `${v.slice(0, 3)} ${v.slice(3, 5)}•••••${v.slice(-3)}`;
  if (kind === 'email') {
    const [name, domain] = v.split('@') as [string, string];
    return `${name.slice(0, Math.min(2, name.length - 1) || 1)}•••@${domain}`;
  }
  return 'Google';
};

export async function getMe(db: D1Database, userId: string) {
  const [u, p, ids, ban] = await Promise.all([
    db
      .prepare('SELECT id, balance, stars, status, created_at FROM users WHERE id = ?')
      .bind(userId)
      .first<{
        id: string;
        balance: number;
        stars: number;
        status: string;
        created_at: number;
      }>(),
    profile(db, userId),
    db
      .prepare('SELECT kind, value FROM identities WHERE user_id = ?')
      .bind(userId)
      .all<{ kind: IdentityKind; value: string }>(),
    banState(db, userId, Date.now()),
  ]);
  const pw = await db
    .prepare('SELECT username FROM password_logins WHERE user_id = ?')
    .bind(userId)
    .first<{ username: string | null }>();
  if (!u) throw new ApiError('UNAUTHORIZED', 'unknown user');
  if (p?.deleted_at) throw new ApiError('ACCOUNT_DELETED', 'account was deleted');
  const idOf = (k: IdentityKind) => ids.results.find((i) => i.kind === k);
  const phone = idOf('phone');
  const email = idOf('email');
  const playerId = await ensurePlayerId(db, u.id, Date.now());
  return {
    userId: u.id,
    /** 8 位数字玩家 ID：对外识别、加好友、转阳光、登录都用它（旧字段名 shortId 保留） */
    shortId: playerId,
    playerId,
    registered: !!p?.registered_at,
    registeredAt: p?.registered_at ?? null,
    createdAt: u.created_at,
    nickname: p?.nickname ?? null,
    bio: p?.bio ?? null,
    avatar: p?.avatar ?? null,
    lang: p?.lang ?? null,
    phone: phone ? mask('phone', phone.value) : null,
    email: email ? mask('email', email.value) : null,
    google: !!idOf('google'),
    /** 设了密码时 = playerId（可用 ID + 密码登录）；没设过密码为 null */
    loginId: pw ? playerId : null,
    /** 自定义用户名（也能用来登录），没设为 null */
    username: pw?.username ?? null,
    balance: u.balance,
    stars: u.stars,
    status: ban ? 'banned' : 'active',
    /** 被禁用/拉黑时：类型、到期时间（拉黑为 null）、原因；正常为 null */
    ban,
  };
}

export async function updateProfile(
  db: D1Database,
  userId: string,
  b: Record<string, unknown>,
  now: number,
) {
  const set: { nickname?: string; avatar?: string; lang?: string; bio?: string } = {};
  if (b.bio !== undefined) set.bio = cleanBio(b.bio);
  if (b.nickname !== undefined) {
    if (typeof b.nickname !== 'string') throw bad('nickname is invalid');
    const n = b.nickname
      .normalize('NFC')
      .replace(/[\p{Cc}<>]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
    if ([...n].length < 2 || [...n].length > 20) throw bad('nickname must be 2-20 characters');
    set.nickname = n;
  }
  if (b.avatar !== undefined) {
    if (typeof b.avatar !== 'string' || !AVATARS.includes(b.avatar)) throw bad('avatar is invalid');
    set.avatar = b.avatar;
  }
  if (b.lang !== undefined) {
    if (typeof b.lang !== 'string' || !LANGS.includes(b.lang))
      throw bad('lang must be en, hi or hl');
    set.lang = b.lang;
  }
  if (!Object.keys(set).length) throw bad('nothing to update');
  await db
    .prepare(
      `INSERT INTO profiles (user_id, nickname, avatar, lang, bio, updated_at) VALUES (?1, ?2, ?3, ?4, NULLIF(?6, ''), ?5)
       ON CONFLICT (user_id) DO UPDATE SET nickname = COALESCE(?2, nickname), avatar = COALESCE(?3, avatar),
         lang = COALESCE(?4, lang), bio = CASE WHEN ?6 IS NULL THEN bio ELSE NULLIF(?6, '') END,
         updated_at = ?5`,
    )
    .bind(userId, set.nickname ?? null, set.avatar ?? null, set.lang ?? null, now, set.bio ?? null)
    .run();
}

export async function logout(db: D1Database, t: TokenInfo, now: number) {
  if (!t.sid) return;
  await db
    .prepare('UPDATE auth_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
    .bind(now, t.sid)
    .run();
}

/**
 * 注销账号：解绑所有身份（手机号/邮箱可以重新注册）、清空资料和收藏、吊销所有登录。
 * 账本（ledger）是财务记录，只增不删，保留；剩余 Sun 作废，不能找回。
 */
export async function deleteAccount(db: D1Database, userId: string, now: number) {
  await db.batch([
    db.prepare('DELETE FROM identities WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM password_logins WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM favorites WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM play_history WHERE user_id = ?').bind(userId),
    db
      .prepare('UPDATE auth_sessions SET revoked_at = ?2 WHERE user_id = ?1 AND revoked_at IS NULL')
      .bind(userId, now),
    db.prepare(`UPDATE users SET device_hash = 'deleted:' || id WHERE id = ?`).bind(userId),
    // 节日活动实物奖的收货信息是个人信息，注销时清空（中奖记录本身留着对账）
    db
      .prepare(
        `UPDATE festival_claims SET name = NULL, phone = NULL, line1 = NULL, line2 = NULL, city = NULL,
                state = NULL, pin = NULL, updated_at = ?2,
                status = CASE WHEN status IN ('pending', 'submitted') THEN 'rejected' ELSE status END,
                note = CASE WHEN status IN ('pending', 'submitted') THEN 'account deleted' ELSE note END
         WHERE user_id = ?1`,
      )
      .bind(userId, now),
    db
      .prepare(
        `INSERT INTO profiles (user_id, deleted_at, updated_at) VALUES (?1, ?2, ?2)
         ON CONFLICT (user_id) DO UPDATE SET deleted_at = ?2, nickname = NULL, avatar = NULL, bio = NULL, updated_at = ?2`,
      )
      .bind(userId, now),
  ]);
}

export async function listFavorites(db: D1Database, userId: string) {
  const { results } = await db
    .prepare(
      'SELECT game_slug AS slug, created_at AS at FROM favorites WHERE user_id = ? ORDER BY created_at DESC',
    )
    .bind(userId)
    .all<{ slug: string; at: number }>();
  return results;
}

export async function setFavorite(
  db: D1Database,
  userId: string,
  s: string,
  on: boolean,
  now: number,
) {
  if (!on) {
    await db
      .prepare('DELETE FROM favorites WHERE user_id = ? AND game_slug = ?')
      .bind(userId, s)
      .run();
    return;
  }
  const r = await db
    .prepare(
      `INSERT OR IGNORE INTO favorites (user_id, game_slug, created_at)
       SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM favorites WHERE user_id = ?1) < ?4`,
    )
    .bind(userId, s, now, MAX_FAVORITES)
    .run();
  if (r.meta.changes === 0) {
    const has = await db
      .prepare('SELECT 1 FROM favorites WHERE user_id = ? AND game_slug = ?')
      .bind(userId, s)
      .first();
    if (!has) throw bad(`at most ${MAX_FAVORITES} favorites`);
  }
}

export async function listHistory(db: D1Database, userId: string, limit: number) {
  const { results } = await db
    .prepare(
      `SELECT game_slug AS slug, plays, last_played_at AS at FROM play_history
       WHERE user_id = ? ORDER BY last_played_at DESC LIMIT ?`,
    )
    .bind(userId, limit)
    .all<{ slug: string; plays: number; at: number }>();
  return results;
}

export async function recordPlay(db: D1Database, userId: string, s: string, now: number) {
  await db
    .prepare(
      `INSERT INTO play_history (user_id, game_slug, plays, last_played_at) VALUES (?1, ?2, 1, ?3)
       ON CONFLICT (user_id, game_slug) DO UPDATE SET plays = plays + 1, last_played_at = ?3`,
    )
    .bind(userId, s, now)
    .run();
}
