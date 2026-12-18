import { ApiError } from './errors';

/**
 * 固定窗口限频，计数存在 D1 里（一条 upsert，原子）。
 * 返回这次命中之后窗口内的次数。
 */
export async function hit(db: D1Database, bucket: string, windowSec: number, now: number) {
  const window = Math.floor(now / 1000 / windowSec) * windowSec;
  const row = await db
    .prepare(
      `INSERT INTO rate_limits (bucket, window, count) VALUES (?, ?, 1)
       ON CONFLICT (bucket, window) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(bucket, window)
    .first<{ count: number }>();
  return row?.count ?? 1;
}

export async function peek(db: D1Database, bucket: string, windowSec: number, now: number) {
  const window = Math.floor(now / 1000 / windowSec) * windowSec;
  const row = await db
    .prepare('SELECT count FROM rate_limits WHERE bucket = ? AND window = ?')
    .bind(bucket, window)
    .first<{ count: number }>();
  return row?.count ?? 0;
}

/** 命中并检查；超过上限抛 RATE_LIMITED。 */
export async function enforce(
  db: D1Database,
  bucket: string,
  limit: number,
  windowSec: number,
  now: number,
) {
  if ((await hit(db, bucket, windowSec, now)) > limit) {
    const retryAfter = windowSec - (Math.floor(now / 1000) % windowSec);
    throw new ApiError('RATE_LIMITED', 'too many requests', { retryAfter });
  }
}

export async function cleanup(db: D1Database, now: number) {
  await db
    .prepare('DELETE FROM rate_limits WHERE window < ?')
    .bind(Math.floor(now / 1000) - 2 * 86400)
    .run();
}
