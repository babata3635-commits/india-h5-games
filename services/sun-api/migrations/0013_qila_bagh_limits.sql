-- Qila Guard（qila）和 Bagh Bachao（bagh）两款合成塔防的分数/关卡上限，
-- 值来自 content/economy/prices.json 的 limits.gameLimits。
-- level 是关卡号（1–999）；无尽模式报玩家已通过的最高关。score：闯关 = 星数 × 1000 + 剩余生命 × 100，无尽 = 撑过的波数 × 100 + 击杀零头。
-- revive 一次比一次贵（第 1 次 4,000、第 2 次 8,000），level 由服务端按本局已复活次数来数（counted_items）。
INSERT OR IGNORE INTO game_limits (game_id, max_score_per_sec, max_score_base, max_level, counted_items, updated_at) VALUES
  ('qila', 20, 4000, 999, 'revive', 0),
  ('bagh', 20, 4000, 999, 'revive', 0);
