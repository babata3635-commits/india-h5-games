-- 游戏记录榜（改版第 5 批，docs/contracts/records.md）：取代阳光消耗榜。
-- 依赖 0026_economy_v2.sql 的 game_bests 表，必须在 0026 之后跑。

-- 记下「最好成绩是什么时候创下的」：同分时先达到的排前面。
-- 老数据没有这个时间，先用最后一次玩的时间。
ALTER TABLE game_bests ADD COLUMN score_at INTEGER;
ALTER TABLE game_bests ADD COLUMN level_at INTEGER;
UPDATE game_bests SET score_at = updated_at, level_at = updated_at;

-- 0026 只有按分数排的索引；按最高关排的游戏也要一个。
DROP INDEX IF EXISTS game_bests_rank;
CREATE INDEX game_bests_score_rank ON game_bests (game_id, best_score DESC, score_at);
CREATE INDEX game_bests_level_rank ON game_bests (game_id, best_level DESC, level_at);

-- 停掉消耗榜：跑这个迁移的当天（印度时间）结束时最后结算一次日榜和周榜（周榜只算到这天），之后不再结算。
-- 已经发出的奖励 Key 照常 30 天内可领。时间可以在后台「记录榜」页改。
INSERT INTO app_settings (key, value, updated_at)
VALUES (
  'records',
  json_object(
    'spendStopAt',
    ((CAST(strftime('%s', 'now') AS INTEGER) * 1000 + 19800000) / 86400000 + 1) * 86400000 - 19800000
  ),
  CAST(strftime('%s', 'now') AS INTEGER) * 1000
)
ON CONFLICT (key) DO NOTHING;
