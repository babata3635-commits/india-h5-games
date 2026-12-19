import { vipStatus, type VipStatus } from '@khelo/sun-vip';

/**
 * VIP 只给注册账号（用户定：游客没有等级、不显示、不享受加赠）。
 * 一条查询同时拿「是否注册」和「累计消耗」：道具扣费 + 竞猜净输（规则见 packages/sun-vip）。
 * 累计消耗只扫这个用户自己的流水（ledger_user 索引）。
 */
const VIP_SQL = `SELECT
  EXISTS (SELECT 1 FROM profiles WHERE user_id = ?1 AND registered_at IS NOT NULL AND deleted_at IS NULL) AS registered,
  (SELECT COALESCE(-SUM(CASE WHEN type = 'spend' THEN amount END), 0)
        + MAX(0, -COALESCE(SUM(CASE WHEN type IN ('bet', 'win') THEN amount END), 0))
     FROM ledger WHERE user_id = ?1) AS spent`;

type Row = { registered: number; spent: number };
const toStatus = (r: Row | null | undefined): VipStatus | null =>
  r && r.registered ? vipStatus(Number(r.spent ?? 0)) : null;

/** 该用户的 VIP 状态；游客（未注册）返回 null。 */
export async function getVip(db: D1Database, userId: string): Promise<VipStatus | null> {
  return toStatus(await db.prepare(VIP_SQL).bind(userId).first<Row>());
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
    out[id] = toStatus(rows[i]?.results[0])?.level ?? null;
  });
  return out;
}
