import { bad } from './errors';

/**
 * 玩家 ID：每个用户一个 8 位数字（首位非 0），对外公开，用于识别玩家、加好友、转阳光、ID + 密码登录。
 * 存在 friend_codes.code（表名沿用好友系统的）。不露内部 userId。
 */
export const PLAYER_ID = /^[1-9]\d{7}$/;
const PID_GLOB = '[1-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]';

export const isPlayerId = (v: unknown): v is string => typeof v === 'string' && PLAYER_ID.test(v);

/** 用户输入 → 规范的玩家 ID（去掉空格和横线）。不合法返回 null。 */
export function normalizePlayerId(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const s = input.replace(/[\s-]/g, '');
  return PLAYER_ID.test(s) ? s : null;
}

export function checkPlayerId(input: unknown): string {
  const s = normalizePlayerId(input);
  if (!s) throw bad('player id must be 8 digits');
  return s;
}

function randomPlayerId(): string {
  const b = crypto.getRandomValues(new Uint32Array(1))[0]!;
  // 999xxxxx 以前是消耗榜虚拟玩家用的号段（12-22 随消耗榜取消），仍不分给真实玩家
  return String(10_000_000 + (b % 89_900_000));
}

/** 拿到用户的玩家 ID；还没有（或还是旧的字母好友码）就分配一个。分配后永不改变。 */
export async function ensurePlayerId(db: D1Database, userId: string, now: number): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const row = await db
      .prepare(
        `INSERT INTO friend_codes (user_id, code, created_at) VALUES (?1, ?2, ?3)
         ON CONFLICT (user_id) DO UPDATE SET code = excluded.code
           WHERE friend_codes.code NOT GLOB '${PID_GLOB}'
         RETURNING code`,
      )
      .bind(userId, randomPlayerId(), now)
      .first<{ code: string }>()
      .catch((e: Error) => {
        if (/UNIQUE/i.test(e.message)) return undefined; // ID 撞了，换一个
        throw e;
      });
    if (row) return row.code;
    if (row === null) {
      // 已经有数字 ID（DO UPDATE 的条件不成立，没有返回行）
      const cur = await db
        .prepare('SELECT code FROM friend_codes WHERE user_id = ?')
        .bind(userId)
        .first<{ code: string }>();
      if (cur && PLAYER_ID.test(cur.code)) return cur.code;
    }
  }
  throw new Error('could not allocate a player id');
}

/** 玩家 ID → userId（不检查账号状态）。 */
export async function userIdByPlayerId(db: D1Database, pid: string): Promise<string | null> {
  const r = await db
    .prepare('SELECT user_id FROM friend_codes WHERE code = ?')
    .bind(pid)
    .first<{ user_id: string }>();
  return r?.user_id ?? null;
}

/** 列表里有的人还是旧好友码：顺手换成数字 ID，保证对外显示统一。 */
export async function fixPlayerIds<T extends { code: string | null }>(
  db: D1Database,
  rows: T[],
  idOf: (r: T) => string,
  now: number,
): Promise<T[]> {
  for (const r of rows) if (!isPlayerId(r.code)) r.code = await ensurePlayerId(db, idOf(r), now);
  return rows;
}
