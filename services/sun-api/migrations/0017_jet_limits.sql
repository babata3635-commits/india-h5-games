-- Jugaad Jet（jet，竖版飞机射击）的分数/关卡上限，值来自 content/economy/prices.json 的 limits.gameLimits。
-- level 是关卡号（1–999）；无尽模式报玩家已通过的最高关。
-- score = 击落分（小怪 10–150，Boss 800/2000）+ 宝石每颗 25 + 过关奖励（每剩 1 颗心 100、无伤再加 300，最多 600）。
-- 机器人模拟：普通玩法 25–39 分/秒，理论极限（全歼且每架都掉宝石）约 89 分/秒，所以上限给 100/秒 + 基数 1000。
-- revive 一次比一次贵（第 1 次 4,000、第 2 次 8,000），level 由服务端按本局已复活次数来数（counted_items）。
-- 编号跳过 0016：留给同时在做的 Ludo 游戏。
INSERT OR IGNORE INTO game_limits (game_id, max_score_per_sec, max_score_base, max_level, counted_items, updated_at) VALUES
  ('jet', 100, 1000, 999, 'revive', 0);
