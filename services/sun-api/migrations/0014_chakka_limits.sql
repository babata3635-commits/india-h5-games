-- Chakka Champs（chakka，精品板球）的分数/关卡上限，值来自 content/economy/prices.json 的 limits.gameLimits。
-- 生涯 60 关（level = 关卡号）；Super Over 的 level = 已复活次数 + 1（1–3）。
-- revive 一次比一次贵（第 1 次 4,000、第 2 次 8,000），level 由服务端按本局已复活次数来数（counted_items）。
INSERT OR IGNORE INTO game_limits (game_id, max_score_per_sec, max_score_base, max_level, counted_items, updated_at) VALUES
  ('chakka', 2, 40, 60, 'revive', 0);
