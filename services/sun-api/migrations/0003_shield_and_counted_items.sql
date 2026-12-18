-- 新道具 shield（跑酷开局护盾）的全局默认价。
INSERT OR IGNORE INTO prices (game_id, item, level, price, updated_at) VALUES ('*', 'shield', 0, 2000, 0);

-- counted_items：逗号分隔的道具名。这些道具的 level 不信客户端报的值，
-- 而是由服务端按「本局已经买了几次」来数（跑酷的复活一次比一次贵）。
ALTER TABLE game_limits ADD COLUMN counted_items TEXT NOT NULL DEFAULT '';

-- 玩法组 content/economy/prices.json 里 limits.gameLimits 的初始值。
INSERT OR IGNORE INTO game_limits (game_id, max_score_per_sec, max_score_base, max_level, counted_items, updated_at) VALUES
  ('runner', 90, 2000, 4, 'revive', 0),
  ('match3', 600, 3000, 30, '', 0),
  ('cricket', 4, 12, 20, '', 0);
