import { getLimits, type Env } from './env';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

/** 运营看板：最近 N 天每日兑换量/消耗量、按游戏和道具的消耗分布、总览。 */
export async function getStats(env: Env, days: number, now: number) {
  const db = env.DB;
  const tz = getLimits(env).statsTzOffsetMin * 60_000;
  const today = Math.floor((now + tz) / 86_400_000);
  const since = (today - days + 1) * 86_400_000 - tz;
  const dayExpr = `CAST((created_at + ${tz}) / 86400000 AS INTEGER)`;

  const [daily, byGame, byItem, users, keys, activeUsers] = await db.batch<Row>([
    db
      .prepare(
        `SELECT ${dayExpr} AS day, type, COUNT(*) AS n, SUM(amount) AS total, COUNT(DISTINCT user_id) AS users
         FROM ledger WHERE created_at >= ? GROUP BY day, type`,
      )
      .bind(since),
    db
      .prepare(
        `SELECT game_id AS gameId, COUNT(*) AS n, -SUM(amount) AS total FROM ledger
         WHERE type = 'spend' AND created_at >= ? GROUP BY game_id ORDER BY total DESC`,
      )
      .bind(since),
    db
      .prepare(
        `SELECT item, COUNT(*) AS n, -SUM(amount) AS total FROM ledger
         WHERE type = 'spend' AND created_at >= ? GROUP BY item ORDER BY total DESC`,
      )
      .bind(since),
    db.prepare(`SELECT COUNT(*) AS users, COALESCE(SUM(balance), 0) AS outstanding FROM users`),
    db.prepare(
      `SELECT COUNT(*) AS issued, COALESCE(SUM(amount), 0) AS issuedAmount,
              COALESCE(SUM(redeemed_by IS NOT NULL), 0) AS redeemed,
              COALESCE(SUM(CASE WHEN redeemed_by IS NOT NULL THEN amount END), 0) AS redeemedAmount
       FROM keys`,
    ),
    db.prepare(`SELECT COUNT(*) AS n FROM users WHERE last_seen_at >= ?`).bind(since),
  ]);

  const rows = [];
  for (let d = today - days + 1; d <= today; d++) {
    const of = (type: string) => daily!.results.find((r) => r.day === d && r.type === type);
    const redeem = of('redeem');
    const spend = of('spend');
    const bet = of('bet');
    const win = of('win');
    rows.push({
      date: new Date(d * 86_400_000).toISOString().slice(0, 10),
      redeemCount: redeem?.n ?? 0,
      redeemAmount: redeem?.total ?? 0,
      redeemUsers: redeem?.users ?? 0,
      spendCount: spend?.n ?? 0,
      spendAmount: spend ? -spend.total : 0,
      spendUsers: spend?.users ?? 0,
      // 竞猜：押注总额、派奖总额（押注 − 派奖 = 回收的 Sun）
      betAmount: bet ? -bet.total : 0,
      betUsers: bet?.users ?? 0,
      winAmount: win?.total ?? 0,
    });
  }
  return {
    days,
    tzOffsetMin: tz / 60_000,
    daily: rows,
    byGame: byGame!.results,
    byItem: byItem!.results,
    totals: {
      users: users!.results[0]?.users ?? 0,
      activeUsers: activeUsers!.results[0]?.n ?? 0,
      outstandingBalance: users!.results[0]?.outstanding ?? 0,
      keysIssued: keys!.results[0]?.issued ?? 0,
      keysIssuedAmount: keys!.results[0]?.issuedAmount ?? 0,
      keysRedeemed: keys!.results[0]?.redeemed ?? 0,
      keysRedeemedAmount: keys!.results[0]?.redeemedAmount ?? 0,
    },
  };
}
