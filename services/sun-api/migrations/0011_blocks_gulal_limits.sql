-- Rangoli Blocks（blocks，无尽方块拼放）和 Gulal Sort（gulal，30 关颜色排序）的分数/关卡上限，
-- 值来自 content/economy/prices.json 的 limits.gameLimits。
-- blocks 的 revive 一次比一次贵（第 1 次 3,000、第 2 次 6,000），level 由服务端按本局已复活次数来数（counted_items）。
INSERT OR IGNORE INTO game_limits (game_id, max_score_per_sec, max_score_base, max_level, counted_items, updated_at) VALUES
  ('blocks', 60, 3000, 3, 'revive', 0),
  ('gulal', 100, 5000, 30, '', 0);
