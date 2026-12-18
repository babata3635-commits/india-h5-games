#!/usr/bin/env node
// 冒烟测试：对着一个正在运行的 sun-api（默认本地 wrangler dev）跑通
// 游客登录 → 生成 Key → 兑换 → 查价 → 扣费 → 结算 → 查流水。
// 用法：ADMIN_TOKEN=... node scripts/smoke.mjs [http://127.0.0.1:8787]
const base = (process.argv[2] ?? 'http://127.0.0.1:8787').replace(/\/$/, '') + '/v1';
const admin = process.env.ADMIN_TOKEN ?? 'dev-admin-token-change-me-012345';

async function call(method, path, token, body) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json)}`);
  return json;
}
const step = (name, v) => console.log(`✓ ${name}:`, JSON.stringify(v));

const deviceId = `smoke-${crypto.randomUUID()}`;
const { token, userId } = await call('POST', '/auth/guest', null, { deviceId });
step('游客登录', { userId });

const batch = await call('POST', '/admin/keys/batch', admin, {
  count: 2,
  amount: 100000,
  source: 'smoke',
});
step('生成 Key', { batchId: batch.batchId, keys: batch.keys });

step('兑换 Key', await call('POST', '/keys/redeem', token, { code: batch.keys[0] }));

const prices = await call('GET', '/prices?gameId=sun-runner', token);
step('价格表', prices.items);

const { sessionId } = await call('POST', '/sessions/start', token, { gameId: 'sun-runner' });
const order = {
  gameId: 'sun-runner',
  item: 'revive',
  level: 1,
  clientOrderId: `smoke-${Date.now()}`,
};
const spent = await call('POST', '/spend', token, order);
step('扣费（复活）', spent);
const retry = await call('POST', '/spend', token, order);
if (retry.orderId !== spent.orderId || retry.balance !== spent.balance) throw new Error('幂等失败');
step('重试同一笔（没有重复扣）', { balance: retry.balance });

step(
  '结算',
  await call('POST', '/sessions/end', token, {
    sessionId,
    score: 120,
    level: 1,
    tickets: [spent.ticket],
  }),
);
step('余额', await call('GET', '/wallet', token));

const ledger = await call('GET', `/admin/ledger?userId=${userId}`, admin);
step(
  '流水',
  ledger.items.map((x) => `${x.type} ${x.amount} → ${x.balanceAfter}`),
);
if (ledger.items.length !== 2) throw new Error('流水条数不对');
console.log('\n全部通过');
