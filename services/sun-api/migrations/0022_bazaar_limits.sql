-- Bazaar Jodi（bazaar，叠牌三消）的分数/关卡上限，值来自 content/economy/prices.json 的 limits.gameLimits。
-- level 是关卡号（1–999）；Mela Rush（无尽）报玩家已通过的最高关。
-- score：每消一组 30 分 × 连击倍率（1 + 0.1 × 连击，封顶 ×2，即一组最多 60 分）+ 每张金牌 50 分；
-- 无尽模式每清空第 w 波再加 100 × w。一关最多约 60 组 × 60 + 金牌 4 × 50 ≈ 3,800，所以 base 取 4,000；
-- 手快的玩家一秒最多点 3 张 ≈ 一组 60 分，加上无尽的波次奖励，perSec 取 120。
-- revive 一次比一次贵（第 1 次 4,000、第 2 次 8,000），level 由服务端按本局已复活次数来数（counted_items）。
INSERT OR IGNORE INTO game_limits (game_id, max_score_per_sec, max_score_base, max_level, counted_items, updated_at) VALUES
  ('bazaar', 120, 4000, 999, 'revive', 0);
