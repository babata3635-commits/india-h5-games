-- Gaon Raste（gaon，画路轻策略）的分数/关卡上限，值来自 content/economy/prices.json 的 limits.gameLimits。
-- level 是关卡号（1–999）；无尽模式报玩家已通过的最高关。
-- score = 满足的需求数（节庆期间每个 2 分）。机器人模拟：整局平均最高约 2 分/秒，最好的一分钟约 4 分/秒，
-- 所以上限给 6/秒 + 基数 200。
-- revive（请村长调解）一次比一次贵（3,000、6,000），level 由服务端按本局次数数（counted_items）。
INSERT OR IGNORE INTO game_limits (game_id, max_score_per_sec, max_score_base, max_level, counted_items, updated_at) VALUES
  ('gaon', 6, 200, 999, 'revive', 0);
