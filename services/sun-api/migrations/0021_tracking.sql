-- 广告归因与埋点（见 src/tracking.ts、docs/integration/ad-tracking.md）。

-- 每个账号的首次来源（first touch）。游客打开大厅时就有账号，注册是游客升级，所以注册后还是同一行。
-- 只给 7 天内新建的账号记，老用户换设备登录不会被算到新广告上。
CREATE TABLE attribution (
  user_id TEXT PRIMARY KEY,
  source TEXT NOT NULL,          -- utm_source，没有时按点击 ID / 来源网站推断：facebook / google / tiktok / share / organic / direct
  medium TEXT NOT NULL DEFAULT '',
  campaign TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  term TEXT NOT NULL DEFAULT '',
  click_type TEXT NOT NULL DEFAULT '', -- fbclid / gclid / gbraid / wbraid / ttclid
  click_id TEXT NOT NULL DEFAULT '',
  fbp TEXT NOT NULL DEFAULT '',  -- Meta 浏览器 ID（_fbp cookie）
  fbc TEXT NOT NULL DEFAULT '',  -- Meta 点击 ID（_fbc cookie 或由 fbclid 生成）
  ga_cid TEXT NOT NULL DEFAULT '', -- GA4 client_id（_ga cookie）
  ttp TEXT NOT NULL DEFAULT '',  -- TikTok 浏览器 ID（_ttp cookie）
  referrer TEXT NOT NULL DEFAULT '',
  landing TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  first_seen INTEGER NOT NULL,   -- 浏览器第一次看到这个来源的时间
  created_at INTEGER NOT NULL,
  signed_up_at INTEGER
);
CREATE INDEX attribution_campaign ON attribution (source, campaign);
CREATE INDEX attribution_created ON attribution (created_at);

-- 埋点按天（印度时间）× 事件 × 来源 × 广告系列计数。value 是金额类事件的累计（例如兑换的 Sun）。
CREATE TABLE track_daily (
  day TEXT NOT NULL,
  event TEXT NOT NULL,
  source TEXT NOT NULL,
  campaign TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  value INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event, source, campaign)
);

-- 服务端回传（Meta CAPI / TikTok Events API / GA4）的结果，后台看是否回传成功。只留 14 天。
CREATE TABLE conversion_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  event TEXT NOT NULL,
  platform TEXT NOT NULL,
  ok INTEGER NOT NULL,
  status INTEGER NOT NULL,
  detail TEXT NOT NULL DEFAULT ''
);
CREATE INDEX conversion_log_at ON conversion_log (at);
