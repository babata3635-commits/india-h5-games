import { vipStatus, type VipStatus } from '@khelo/sun-vip';

/**
 * 累计消耗的 SQL 表达式（对 ledger 的某个用户）：道具扣费 + 竞猜净输。
 * 规则说明见 packages/sun-vip。走 ledger_user 索引，只扫这个用户自己的流水。
 */
const SPENT_SQL = `SELECT
    COALESCE(-SUM(CASE WHEN type = 'spend' THEN amount END), 0)
  + MAX(0, -COALESCE(SUM(CASE WHEN type IN ('bet', 'win') THEN amount END), 0)) AS spent
  FROM ledger WHERE user_id = ?`;

export async function vipSpent(db: D1Database, userId: string): Promise<number> {
  const row = await db.prepare(SPENT_SQL).bind(userId).first<{ spent: number }>();
  return Number(row?.spent ?? 0);
}

export async function getVip(db: D1Database, userId: string): Promise<VipStatus> {
  return vipStatus(await vipSpent(db, userId));
}

/** 一批用户的等级（好友列表、排行榜等显示别人头像时用）。最多 100 个。 */
export async function vipLevels(db: D1Database, userIds: string[]): Promise<Record<string, number>> {
  const ids = [...new Set(userIds)].slice(0, 100);
  if (!ids.length) return {};
  const rows = await db.batch<{ spent: number }>(ids.map((id) => db.prepare(SPENT_SQL).bind(id)));
  const out: Record<string, number> = {};
  ids.forEach((id, i) => { out[id] = vipStatus(Number(rows[i]?.results[0]?.spent ?? 0)).level; });
  return out;
}
