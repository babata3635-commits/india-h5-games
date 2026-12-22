-- Bhoot Bhagao（bhoot，守城射击）的分数/关卡上限，值来自 content/economy/prices.json 的 limits.gameLimits。
-- level 是关卡号（1–30）；无尽模式报玩家已通过的最高关。
-- score = 赶走小鬼的分（8–60，精英再加 100，Boss 800/2000）+ 过关奖励（墙血 + 星数，最多 600）。
-- 机器人模拟：闯关最高 33 分/秒，伤害 ×5000 的极限也只有 45 分/秒，所以给 60 分/秒 + 基数 3500。
-- revive（4,000 / 8,000）和 reroll 换技能卡（1,500 / 3,000 / 6,000）一次比一次贵，次数由服务端按本局来数（counted_items）。
INSERT OR IGNORE INTO game_limits (game_id, max_score_per_sec, max_score_base, max_level, counted_items, updated_at) VALUES
  ('bhoot', 60, 3500, 30, 'revive,reroll', 0);
