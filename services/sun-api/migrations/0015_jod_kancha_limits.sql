-- Laddu Jod（jod，滑动合成）和 Kancha Blast（kancha，弹珠打砖）的分数/关卡上限，
-- 值来自 content/economy/prices.json 的 limits.gameLimits。
-- level 是关卡号（1–999）；无尽模式报玩家已通过的最高关。
-- score：jod 是合成得分（合成出 n 级加 2^n × 5）+ 过关时每剩一步 20 分，合成到高级时一步就能拿几万分，所以上限放宽；
-- kancha 是每碎一块砖 10 分 + 过关时按少用的回合数加分，无尽每回合再加 5 分。
-- revive 一次比一次贵（第 1 次 4,000、第 2 次 8,000），level 由服务端按本局已复活次数来数（counted_items）。
INSERT OR IGNORE INTO game_limits (game_id, max_score_per_sec, max_score_base, max_level, counted_items, updated_at) VALUES
  ('jod', 400, 20000, 999, 'revive', 0),
  ('kancha', 40, 4000, 999, 'revive', 0);
