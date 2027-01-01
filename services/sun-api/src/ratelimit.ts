import type { Env } from './env';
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

/** wrangler.jsonc 里 BURST 限频器每分钟的总额度；两边要一致 */
export const BURST_UNITS = 3600;

/** 这类限频每次请求占多少额度：额度用完 = 这一分钟到上限了。超过 60 秒的窗口折成每分钟，并留一倍余量给短时间的集中访问 */
export function burstDelta(limit: number, windowSec: number) {
  const perMinute = windowSec <= 60 ? (limit * 60) / windowSec : ((limit * 60) / windowSec) * 2;
  return Math.max(1, Math.round(BURST_UNITS / Math.max(1, perMinute)));
}

/**
 * 防刷用的限频：量大、只为挡住刷接口的请求（上报、开局、列表这些），计数放在 Cloudflare 的限频器里，不写数据库。
 * 限频器按机房各自计数、数字是近似的，所以只用在"多放过几次也没关系"的地方；
 * 登录、验证码、兑换、转账、猜密码这些要算准的，仍用上面的 enforce（D1）。
 * 没有绑定限频器（单元测试）或限频器出错时放行。
 */
export async function burst(
  env: Pick<Env, 'BURST'>,
  bucket: string,
  limit: number,
  windowSec: number,
) {
  if (!env.BURST) return;
  let ok = true;
  try {
    ok = (await env.BURST.limit({ key: bucket, delta: burstDelta(limit, windowSec) })).success;
  } catch {
    // 限频器出错不能把正常请求挡掉
  }
  if (!ok) throw new ApiError('RATE_LIMITED', 'too many requests', { retryAfter: 60 });
}

export async function cleanup(db: D1Database, now: number) {
  await db
    .prepare('DELETE FROM rate_limits WHERE window < ?')
    .bind(Math.floor(now / 1000) - 2 * 86400)
    .run();
}
