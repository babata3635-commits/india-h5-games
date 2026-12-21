// 用户管理：禁用（到期自动解除）、拉黑（永久）、清除违规签名/昵称、运营后台的用户列表。
//
// 封禁的效果（见 app.ts 的 auth 中间件）：账号变成"只读"——还能登录、看余额和流水、看自己的封禁原因，
// 但兑换 Key、游戏消耗、竞猜、对局、改资料、好友互转等所有写操作都返回 403 ACCOUNT_BANNED。
// 钱包里的 SQL 也各自检查 status = 'active'，作为第二道保险。
import { isPlayerId, normalizePlayerId } from './player-id';
import { USERNAME } from './password';
import { ApiError, bad } from './errors';

export type BanKind = 'suspended' | 'blacklisted';
export interface BanInfo {
  kind: BanKind;
  /** 禁用到什么时候（毫秒）；拉黑为 null */
  until: number | null;
  reason: string | null;
  since: number | null;
}

export const BIO_MAX = 50;

interface BanRow {
  status: string;
  ban_until: number | null;
  ban_reason: string | null;
  banned_at: number | null;
}

function toBan(r: BanRow | null | undefined, now: number): BanInfo | null {
  if (!r || r.status !== 'banned') return null;
  if (r.ban_until !== null && r.ban_until <= now) return null;
  return {
    kind: r.ban_until === null ? 'blacklisted' : 'suspended',
    until: r.ban_until,
    reason: r.ban_reason,
    since: r.banned_at,
  };
}

/** 到期的禁用自动解除（单个用户）。返回当前是否仍被封禁。 */
export async function banState(
  db: D1Database,
  userId: string,
  now: number,
): Promise<BanInfo | null> {
  const r = await db
    .prepare('SELECT status, ban_until, ban_reason, banned_at FROM users WHERE id = ?')
    .bind(userId)
    .first<BanRow>();
  if (r?.status === 'banned' && r.ban_until !== null && r.ban_until <= now) {
    await expireBans(db, now, userId);
    return null;
  }
  return toBan(r, now);
}

/** 解除所有已到期的禁用（cron 每天跑一次；也在用户请求时按需跑）。 */
export async function expireBans(db: D1Database, now: number, userId?: string) {
  const where = `status = 'banned' AND ban_until IS NOT NULL AND ban_until <= ?1 AND (?2 IS NULL OR id = ?2)`;
  await db.batch([
    db
      .prepare(
        `INSERT INTO user_actions (user_id, action, until, reason, created_at)
         SELECT id, 'expire', ban_until, ban_reason, ?1 FROM users WHERE ${where}`,
      )
      .bind(now, userId ?? null),
    db
      .prepare(
        `UPDATE users SET status = 'active', ban_until = NULL, ban_reason = NULL, banned_at = NULL WHERE ${where}`,
      )
      .bind(now, userId ?? null),
  ]);
}

export function bannedError(ban: BanInfo) {
  return new ApiError(
    'ACCOUNT_BANNED',
    ban.kind === 'blacklisted' ? 'account is blacklisted' : 'account is suspended',
    { ban },
  );
}

async function mustExist(db: D1Database, userId: string) {
  const u = await db.prepare('SELECT id FROM users WHERE id = ?').bind(userId).first();
  if (!u) throw new ApiError('NOT_FOUND', 'user not found');
}

/** days 为空 = 拉黑（永久）；否则禁用 days 天。重复操作会覆盖之前的期限和原因。 */
export async function banUser(
  db: D1Database,
  userId: string,
  input: { days: number | null; reason: string },
  now: number,
) {
  await mustExist(db, userId);
  const until = input.days === null ? null : now + input.days * 86_400_000;
  const action = until === null ? 'blacklist' : 'suspend';
  await db.batch([
    db
      .prepare(
        `UPDATE users SET status = 'banned', ban_until = ?2, ban_reason = ?3, banned_at = ?4 WHERE id = ?1`,
      )
      .bind(userId, until, input.reason, now),
    db
      .prepare(
        'INSERT INTO user_actions (user_id, action, until, reason, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .bind(userId, action, until, input.reason, now),
  ]);
  return banState(db, userId, now);
}

export async function unbanUser(
  db: D1Database,
  userId: string,
  reason: string | null,
  now: number,
) {
  await mustExist(db, userId);
  await db.batch([
    db
      .prepare(
        `INSERT INTO user_actions (user_id, action, reason, created_at)
         SELECT id, 'unban', ?2, ?3 FROM users WHERE id = ?1 AND status = 'banned'`,
      )
      .bind(userId, reason, now),
    db
      .prepare(
        `UPDATE users SET status = 'active', ban_until = NULL, ban_reason = NULL, banned_at = NULL WHERE id = ?`,
      )
      .bind(userId),
  ]);
}

/** 清除违规的签名或昵称（昵称清掉后大厅显示默认的 PlayerXXXX）。原内容记进处理记录。 */
export async function clearProfileField(
  db: D1Database,
  userId: string,
  field: 'bio' | 'nickname',
  reason: string,
  now: number,
) {
  await mustExist(db, userId);
  const old = await db
    .prepare(`SELECT ${field} AS v FROM profiles WHERE user_id = ?`)
    .bind(userId)
    .first<{ v: string | null }>();
  if (!old?.v) return { cleared: false };
  await db.batch([
    db
      .prepare(`UPDATE profiles SET ${field} = NULL, updated_at = ?2 WHERE user_id = ?1`)
      .bind(userId, now),
    db
      .prepare(
        'INSERT INTO user_actions (user_id, action, reason, detail, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .bind(userId, field === 'bio' ? 'clear_bio' : 'clear_nickname', reason, old.v, now),
  ]);
  return { cleared: true };
}

/** 签名：去掉控制字符和尖括号，合并空白，最多 50 个字符。空字符串 = 删除签名。 */
export function cleanBio(v: unknown): string {
  if (typeof v !== 'string') throw bad('bio is invalid');
  const s = v
    .normalize('NFC')
    .replace(/[\p{Cc}<>]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if ([...s].length > BIO_MAX) throw bad(`bio must be at most ${BIO_MAX} characters`);
  return s;
}

// ---------- 运营后台：用户列表和详情 ----------

export type UserFilter = 'all' | 'active' | 'suspended' | 'blacklisted' | 'bio';

interface ListRow extends BanRow {
  rid: number;
  id: string;
  balance: number;
  stars: number;
  created_at: number;
  last_seen_at: number;
  nickname: string | null;
  bio: string | null;
  registered_at: number | null;
  deleted_at: number | null;
  ids: string | null;
  pid: string | null;
}

const shortId = (id: string) =>
  id
    .replace(/[^0-9a-f]/g, '')
    .slice(0, 8)
    .toUpperCase();

function toUser(r: ListRow, now: number) {
  const ids = (r.ids ?? '').split('\n').filter(Boolean);
  const pick = (k: string) => ids.find((x) => x.startsWith(`${k}:`))?.slice(k.length + 1) ?? null;
  return {
    userId: r.id,
    // 玩家 ID（8 位数字）；还没分配的老账号显示旧短号
    shortId: r.pid && isPlayerId(r.pid) ? r.pid : shortId(r.id),
    playerId: r.pid && isPlayerId(r.pid) ? r.pid : null,
    nickname: r.nickname,
    bio: r.bio,
    registered: !!r.registered_at,
    deleted: !!r.deleted_at,
    phone: pick('phone'),
    email: pick('email'),
    google: !!pick('google'),
    balance: r.balance,
    stars: r.stars,
    ban: toBan(r, now),
    createdAt: r.created_at,
    lastSeenAt: r.last_seen_at,
  };
}

const SELECT_USER = `
  SELECT u.rowid AS rid, u.id, u.balance, u.stars, u.status, u.ban_until, u.ban_reason, u.banned_at,
         u.created_at, u.last_seen_at, p.nickname, p.bio, p.registered_at, p.deleted_at,
         (SELECT group_concat(kind || ':' || value, char(10)) FROM identities i WHERE i.user_id = u.id) AS ids,
         (SELECT code FROM friend_codes f WHERE f.user_id = u.id) AS pid
  FROM users u LEFT JOIN profiles p ON p.user_id = u.id`;

/**
 * 搜索：用户 ID（u_…）、8 位玩家 ID、旧 8 位短号、用户名、手机号（10 位或 +91…）、邮箱、昵称/签名里的文字。
 * 按注册时间倒序分页，cursor 是上一页最后一行的 rowid。
 */
export async function listUsers(
  db: D1Database,
  opts: { q?: string; filter: UserFilter; limit: number; cursor?: string },
  now: number,
) {
  const where: string[] = ['u.rowid < ?1'];
  const args: unknown[] = [
    opts.cursor && /^\d+$/.test(opts.cursor) ? Number(opts.cursor) : Number.MAX_SAFE_INTEGER,
  ];
  const arg = (v: unknown) => {
    args.push(v);
    return `?${args.length}`;
  };
  const nowArg = arg(now);
  switch (opts.filter) {
    case 'active':
      where.push(`(u.status = 'active' OR u.ban_until <= ${nowArg})`);
      break;
    case 'suspended':
      where.push(`u.status = 'banned' AND u.ban_until > ${nowArg}`);
      break;
    case 'blacklisted':
      where.push(`u.status = 'banned' AND u.ban_until IS NULL`);
      break;
    case 'bio':
      where.push(`p.bio IS NOT NULL AND p.bio != ''`);
      break;
  }
  const q = opts.q?.trim();
  if (q) {
    const or: string[] = [`u.id = ${arg(q)}`];
    if (/^[0-9a-f]{8}$/i.test(q))
      or.push(`u.id LIKE ${arg(`u\\_${q.toLowerCase()}%`)} ESCAPE '\\'`);
    const pid = normalizePlayerId(q);
    if (pid)
      or.push(
        `EXISTS (SELECT 1 FROM friend_codes f WHERE f.user_id = u.id AND f.code = ${arg(pid)})`,
      );
    if (USERNAME.test(q))
      or.push(
        `EXISTS (SELECT 1 FROM password_logins pl WHERE pl.user_id = u.id AND lower(pl.username) = ${arg(q.toLowerCase())})`,
      );
    const digits = q.replace(/[\s-]/g, '');
    if (/^\+?\d{8,15}$/.test(digits)) {
      const e164 = digits.startsWith('+')
        ? digits
        : digits.length === 10
          ? `+91${digits}`
          : `+${digits}`;
      or.push(
        `EXISTS (SELECT 1 FROM identities i WHERE i.user_id = u.id AND i.kind = 'phone' AND i.value = ${arg(e164)})`,
      );
    }
    if (q.includes('@'))
      or.push(
        `EXISTS (SELECT 1 FROM identities i WHERE i.user_id = u.id AND i.kind = 'email' AND i.value = ${arg(q.toLowerCase())})`,
      );
    const like = arg(`%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
    or.push(`p.nickname LIKE ${like} ESCAPE '\\'`, `p.bio LIKE ${like} ESCAPE '\\'`);
    where.push(`(${or.join(' OR ')})`);
  }
  const limitArg = arg(opts.limit + 1);
  const { results } = await db
    .prepare(`${SELECT_USER} WHERE ${where.join(' AND ')} ORDER BY u.rowid DESC LIMIT ${limitArg}`)
    .bind(...args)
    .all<ListRow>();
  const rows = results.slice(0, opts.limit);
  return {
    items: rows.map((r) => toUser(r, now)),
    nextCursor: results.length > opts.limit ? String(rows[rows.length - 1]!.rid) : null,
  };
}

export async function userDetail(db: D1Database, userId: string, now: number) {
  await banState(db, userId, now); // 顺手解除已到期的禁用
  const [row, actions] = await Promise.all([
    db.prepare(`${SELECT_USER} WHERE u.id = ?`).bind(userId).first<ListRow>(),
    db
      .prepare(
        `SELECT id, action, until, reason, detail, created_at AS createdAt
         FROM user_actions WHERE user_id = ? ORDER BY id DESC LIMIT 50`,
      )
      .bind(userId)
      .all(),
  ]);
  if (!row) throw new ApiError('NOT_FOUND', 'user not found');
  return { ...toUser(row, now), actions: actions.results };
}
