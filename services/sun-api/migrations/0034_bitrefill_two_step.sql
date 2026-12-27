-- Bitrefill 改成两步（先建未付款订单报价，确认后只付一次），按 DramaPX 项目 12-27 实测改（docs/integration/bitrefill.md）。
-- 只给 0033 的表加列。status 改用：quoted / paying / pending / delivered / failed（旧的 order_ids 列不再用）。
-- refused：付款请求的回答，-1 Bitrefill 收下了，1 明确拒绝，0 没收到回答。paid_at：发出付款的时间。
ALTER TABLE bitrefill_orders ADD COLUMN refused INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bitrefill_orders ADD COLUMN paid_at INTEGER;
