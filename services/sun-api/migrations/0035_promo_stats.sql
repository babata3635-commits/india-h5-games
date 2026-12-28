-- 商家广告统计（src/promo-stats.ts、docs/contracts/promo-stats.md）：弹窗广告、游戏页挂屏横幅/竖幅、
-- 任务大厅和换道具的视频，每条广告每天的展示、点击、看完次数，给投放广告的商家报数。
-- placement：popup / bar / side / video。creative_id 是后台那条广告的 id。
-- advertiser 是后台给这条广告填的商家名（按最近一次计数时的设置）。
CREATE TABLE promo_stats_daily (
  day TEXT NOT NULL,             -- 印度时间
  placement TEXT NOT NULL,
  creative_id TEXT NOT NULL,
  advertiser TEXT NOT NULL DEFAULT '',
  views INTEGER NOT NULL DEFAULT 0,     -- 展示次数（同一个人同一条一天最多算 VIEW_CAP 次，防刷）
  viewers INTEGER NOT NULL DEFAULT 0,   -- 看到的人数（去重）
  clicks INTEGER NOT NULL DEFAULT 0,    -- 点击次数（同一个人同一条一天最多算 CLICK_CAP 次）
  clickers INTEGER NOT NULL DEFAULT 0,  -- 点击的人数（去重）
  completes INTEGER NOT NULL DEFAULT 0, -- 视频看完（服务端确认看够秒数）
  PRIMARY KEY (day, placement, creative_id)
);
CREATE INDEX promo_stats_adv ON promo_stats_daily (advertiser, day);

-- 去重用：某人某天对某条广告的展示/点击记了几次。只留 40 天（定时任务清理）。
-- viewer 是大厅本机随机生成的统计 ID（不是登录凭据），视频按账号 ID。
CREATE TABLE promo_seen (
  day TEXT NOT NULL,
  placement TEXT NOT NULL,
  creative_id TEXT NOT NULL,
  viewer TEXT NOT NULL,
  kind TEXT NOT NULL,            -- view / click
  n INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day, placement, creative_id, viewer, kind)
) WITHOUT ROWID;

-- 每次点击一行：点击 ID（跳转时带在商家链接上的 sqclid）。以后商家按点击 ID 回传注册时用（converted_at），
-- 现在只记录不回传。只留 180 天。
CREATE TABLE promo_clicks (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  day TEXT NOT NULL,
  placement TEXT NOT NULL,
  creative_id TEXT NOT NULL,
  advertiser TEXT NOT NULL DEFAULT '',
  viewer TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  converted_at INTEGER,
  conversion TEXT NOT NULL DEFAULT ''
);
CREATE INDEX promo_clicks_at ON promo_clicks (at);
CREATE INDEX promo_clicks_adv ON promo_clicks (advertiser, day);
