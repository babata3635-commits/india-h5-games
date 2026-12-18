-- 合作方（短剧站）按需发 Key 的记录。(partner, request_id) 唯一：同一个请求重试不会多发。

CREATE TABLE partner_issues (
  partner TEXT NOT NULL,
  request_id TEXT NOT NULL,
  key_id TEXT NOT NULL REFERENCES keys (id),
  amount INTEGER NOT NULL,
  user_ref TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (partner, request_id)
);
CREATE INDEX partner_issues_time ON partner_issues (partner, created_at);
