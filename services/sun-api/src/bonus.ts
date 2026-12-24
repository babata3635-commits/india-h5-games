// 新人奖励：游客第一次启动游戏送一笔，注册（游客升级或新注册）再送一笔。金额在后台「运营设置」里改。
// - 每个账号每种奖励最多一次：账本 ledger 的 UNIQUE(type, ref) 保证（ref = guest-start:<userId> / register:<userId>）。
// - 同一个 IP 每天最多发 perIpPerDay 次（防止清缓存反复领游客奖励、批量注册）。
// - 被封禁的账号不发。
import { getSetting } from './settings';
import { hit, peek } from './ratelimit';

/**
 * 限次用的 IP 键。IPv6 手机网络（Jio 等）每台设备分到一整段 /64，系统还会隔一会儿换后半段的"临时地址"，
 * 按完整地址算的话换个地址就又能领（12-23 线上看到同一段 /64 一小时内注册了 7 个号）。所以 IPv6 只取前 4 组。
 */
export function ipKey(ip: string): string {
  if (!ip.includes(':') || ip.includes('.')) return ip; // IPv4（含 ::ffff:1.2.3.4 这种写法）按完整地址
  const [head, tail] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail === undefined ? [] : tail ? tail.split(':') : [];
  const groups =
    tail === undefined
      ? left
      : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return (
    groups
      .slice(0, 4)
      .map((g) => g.replace(/^0+(?=.)/, '') || '0')
      .join(':') + '::/64'
  );
}

export type BonusKind = 'guest-start' | 'register';
export type BonusResult =
  | { granted: true; amount: number; balance: number }
  | { granted: false; reason: 'already' | 'ip_limit' | 'disabled' | 'not_guest' };

export async function grantBonus(
  db: D1Database,
  userId: string,
  kind: BonusKind,
  ip: string,
  now: number,
): Promise<BonusResult> {
  const s = await getSetting(db, 'bonus');
  const amount = kind === 'guest-start' ? s.guestStart : s.register;
  if (amount <= 0) return { granted: false, reason: 'disabled' };
  const ref = `${kind}:${userId}`;
  const had = await db
    .prepare(`SELECT 1 FROM ledger WHERE type = 'bonus' AND ref = ?`)
    .bind(ref)
    .first();
  if (had) return { granted: false, reason: 'already' };
  const bucket = `bonus:${kind}:ip:${ipKey(ip)}`;
  if ((await peek(db, bucket, 86_400, now)) >= s.perIpPerDay)
    return { granted: false, reason: 'ip_limit' };

  // 第 1 条写流水是闸门：已经领过（并发重复请求）或账号被封时什么都不改
  const [ins, upd] = await db.batch<{ balance: number }>([
    // changes() = 1：上一条（写流水）真的插入了才加余额
    db
      .prepare(
        `INSERT OR IGNORE INTO ledger (user_id, type, amount, balance_after, ref, note, created_at)
         SELECT id, 'bonus', ?2, balance + ?2, ?3, ?4, ?5 FROM users WHERE id = ?1 AND status = 'active'`,
      )
      .bind(userId, amount, ref, kind, now),
    db
      .prepare(
        `UPDATE users SET balance = balance + ?2
         WHERE id = ?1 AND changes() = 1
         RETURNING balance`,
      )
      .bind(userId, amount),
  ]);
  const balance = upd?.results[0]?.balance;
  if (!ins?.meta.changes || balance === undefined) return { granted: false, reason: 'already' };
  await hit(db, bucket, 86_400, now);
  return { granted: true, amount, balance };
}
