-- 新游戏 Diya Glow（gameId diya，益智）的分数/关卡上限，值来自 content/economy/prices.json 的 limits.gameLimits。
-- 分数 = 星数 × 1000 + 剩余步数 × 100，单关最高不到 8000；按“基础 8000 + 每秒 200”放宽。
INSERT OR IGNORE INTO game_limits (game_id, max_score_per_sec, max_score_base, max_level, counted_items, updated_at) VALUES
  ('diya', 200, 8000, 30, '', 0);
