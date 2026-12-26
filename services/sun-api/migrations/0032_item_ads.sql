-- 看广告换道具（docs/contracts/item-ads.md）：每局免费的道具用完后，看一条视频拿一个道具。不动 Sun。
-- 开始看时记一行（要看几秒也在这时定下），看够 min_sec 秒才能领。claimed_at 不为空 = 已拿到道具。
CREATE TABLE item_ads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  game_id TEXT NOT NULL,
  item TEXT NOT NULL,
  level INTEGER,
  play_id TEXT,
  video_id TEXT NOT NULL,
  min_sec INTEGER NOT NULL,
  started_at INTEGER NOT NULL,
  claimed_at INTEGER,
  -- 1 = 视频放不出来，按兜底规则白送的（不占每天、每局的广告次数）
  fallback INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX item_ads_user ON item_ads (user_id, started_at);
CREATE INDEX item_ads_game ON item_ads (game_id, claimed_at);
