-- 运营设置（后台可改）：新人奖励、弹窗广告等。value 是 JSON。没有的键用代码里的默认值。
CREATE TABLE app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
