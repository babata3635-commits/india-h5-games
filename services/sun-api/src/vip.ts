import { rankLevelFor, rankStatus, type RankStatus } from '@khelo/sun-vip';
import { getSetting } from './settings';

/**
 * 军衔（原 VIP，经营核心 v2）：按经验值 users.xp 定级，规则见 packages/sun-vip 的 RANKS。
 * 只给注册账号显示（游客也攒经验，注册后直接看到）。
 */
const VIP_SQL = `SELECT u.xp,
  EXISTS (SELECT 1 FROM profiles WHERE user_id = u.id AND registered_at IS NOT NULL AND deleted_at IS NULL) AS registered
  FROM users u WHERE u.id = ?1`;

type Row = { registered: number; xp: number };

/** 该用户的军衔；游客（未注册）返回 null。 */
export async function getVip(db: D1Database, userId: string): Promise<RankStatus | null> {
  const [r, s] = await Promise.all([
    db.prepare(VIP_SQL).bind(userId).first<Row>(),
    getSetting(db, 'economy'),
  ]);
  return r && r.registered ? rankStatus(Number(r.xp ?? 0), s.bucketCap) : null;
}

/** 一批用户的等级（好友列表等显示别人头像时用），最多 100 个；游客的值是 null。 */
export async function vipLevels(
  db: D1Database,
  userIds: string[],
): Promise<Record<string, number | null>> {
  const ids = [...new Set(userIds)].slice(0, 100);
  if (!ids.length) return {};
  const rows = await db.batch<Row>(ids.map((id) => db.prepare(VIP_SQL).bind(id)));
  const out: Record<string, number | null> = {};
  ids.forEach((id, i) => {
    const r = rows[i]?.results[0];
    out[id] = r && r.registered ? rankLevelFor(Number(r.xp ?? 0)) : null;
  });
  return out;
}
