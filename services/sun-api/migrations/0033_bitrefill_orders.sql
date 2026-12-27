-- 金蛋线上奖品用 Bitrefill 发放（docs/integration/bitrefill.md）。只新增表。
-- 一条领奖记录最多一笔 Bitrefill 订单：claim_id 是主键，先插行再去 Bitrefill 下单，防止后台连点重复花钱。
-- status：creating 正在下单 / unknown 下单时网络断了，不知道成没成（去 Bitrefill 后台核对）/
--         paid 已付款、等发货 / delivered 已到账 / failed 失败或退款
CREATE TABLE bitrefill_orders (
  claim_id TEXT PRIMARY KEY REFERENCES festival_claims (id),
  product_id TEXT NOT NULL,
  package TEXT NOT NULL,
  phone TEXT,
  invoice_id TEXT,
  order_ids TEXT,
  status TEXT NOT NULL,
  price TEXT,
  error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX bitrefill_orders_status ON bitrefill_orders (status, updated_at);
