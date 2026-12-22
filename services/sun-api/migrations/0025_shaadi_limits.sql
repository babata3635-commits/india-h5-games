-- Shaadi Sajao（shaadi，合成筹备婚礼）的分数/关卡上限，值来自 content/economy/prices.json 的 limits.gameLimits。
-- level 是当前章节号（第二季起接着往后编，不封顶，所以给 9999）。
-- score 是存档里累计拿到的星星（只增不减、跨多次打开累计），所以基数放到 200 万，每秒 20 只是兜底。
-- 没有复活，不需要 counted_items。
INSERT OR IGNORE INTO game_limits (game_id, max_score_per_sec, max_score_base, max_level, counted_items, updated_at) VALUES
  ('shaadi', 20, 2000000, 9999, '', 0);
