-- Carrom Adda（carrom，克朗棋 1 对 1）的分数/关卡上限，值来自 content/economy/prices.json 的 limits.gameLimits。
-- level 是结算后的段位（1–12）。
-- score = 自己名下进洞每子 100 + 盖皇后 300 + 获胜 500 + 台面分每分 40，乘段位加成（每段 +5%），封顶 3000。
-- 一局一次性结算，所以上限给基数 3000 + 每秒 10。
-- revive 一次比一次贵（3,000、6,000），level 由服务端按本局次数数（counted_items）。
INSERT OR IGNORE INTO game_limits (game_id, max_score_per_sec, max_score_base, max_level, counted_items, updated_at) VALUES
  ('carrom', 10, 3000, 12, 'revive', 0);
