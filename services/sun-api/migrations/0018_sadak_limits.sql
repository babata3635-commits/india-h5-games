-- Sadak Rush（sadak，伪 3D 摩托竞速）的分数/关卡上限，值来自 content/economy/prices.json 的 limits.gameLimits。
-- level 是关卡号（1–999）；无尽模式报玩家已通过的最高关。
-- score = 骑行距离分 + 擦身而过 / 超车 / 吸尾流加分 + 完赛名次奖励。
-- 机器人模拟：普通玩法约 20–30 分/秒，最高约 35 分/秒，所以上限给 40/秒 + 基数 2000（名次奖励）。
-- revive 只在无尽模式（时间用完加 20 秒），一次比一次贵（4,000、8,000），level 由服务端按本局次数数（counted_items）。
INSERT OR IGNORE INTO game_limits (game_id, max_score_per_sec, max_score_base, max_level, counted_items, updated_at) VALUES
  ('sadak', 40, 2000, 999, 'revive', 0);
