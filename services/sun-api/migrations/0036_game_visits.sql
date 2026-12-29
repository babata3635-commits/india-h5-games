-- 每次打开游戏页记一行：多久加载好、多久能玩、多久点开始、停留多久（src/visits.ts、docs/integration/ad-tracking.md）。
-- 时间都是毫秒，从打开网页算起（landing = 0 是站内跳转，从进入游戏页算起）；NULL = 没走到这一步。只留 90 天。
CREATE TABLE game_visits (
  id TEXT PRIMARY KEY,               -- 大厅随机生成
  day TEXT NOT NULL,                 -- 印度时间
  at INTEGER NOT NULL,
  user_id TEXT,
  game TEXT NOT NULL,
  source TEXT NOT NULL,
  campaign TEXT NOT NULL DEFAULT '',
  ad_id TEXT NOT NULL DEFAULT '',    -- 网址里的 utm_id：Meta 投放时自动带上，审核抓取没有
  landing INTEGER NOT NULL DEFAULT 0,
  load_ms INTEGER,                   -- 游戏页面加载好（和 game_start、Meta 的 ViewContent 同一时刻）
  ready_ms INTEGER,                  -- 游戏菜单出来，能玩了
  play_ms INTEGER,                   -- 第一次点开始
  stay_ms INTEGER NOT NULL DEFAULT 0 -- 页面在前台的时间
);
CREATE INDEX game_visits_day ON game_visits (day);
