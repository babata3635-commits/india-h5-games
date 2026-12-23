-- 记录榜支持「最快用时」（用户 2026-12-23 定，docs/contracts/records.md）：克朗棋比困难档获胜的最快用时，赛车比第 1 关赛道的最快用时。
-- 依赖 0026（game_bests）和 0028（score_at / level_at）。必须在新代码上线之前跑。
-- best_time 是毫秒，越小越好；没有成绩时为 NULL。以前的对局没有记用时，不补。
ALTER TABLE game_bests ADD COLUMN best_time INTEGER;
ALTER TABLE game_bests ADD COLUMN time_at INTEGER;
CREATE INDEX game_bests_time_rank ON game_bests (game_id, best_time, time_at) WHERE best_time IS NOT NULL;
