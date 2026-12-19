-- Goti Raja（goti，Ludo 类棋盘）的分数/段位上限，值来自 content/economy/prices.json 的 limits.gameLimits。
-- level 是结算后的段位（1–12）；score 是单局得分：到家每子 100 + 吃子每次 40 + 获胜 500，再乘 (1 + 0.05×段位)，封顶 3000。
-- revive 一次比一次贵（第 1 次 3,000、第 2 次 6,000），level 由服务端按本局已复活次数来数（counted_items）。
INSERT OR IGNORE INTO game_limits (game_id, max_score_per_sec, max_score_base, max_level, counted_items, updated_at) VALUES
  ('goti', 10, 3000, 12, 'revive', 0);
