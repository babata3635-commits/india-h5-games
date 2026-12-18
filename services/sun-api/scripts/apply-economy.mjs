#!/usr/bin/env node
// 把玩法组的 content/economy/prices.json 写进一个正在运行的 sun-api：
// 全局默认价、每个游戏的价格表、每个游戏的分数上限。可以重复执行。
// 用法：ADMIN_TOKEN=... node scripts/apply-economy.mjs <sun-api 地址> [prices.json 路径]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const base = process.argv[2]?.replace(/\/$/, '');
const file =
  process.argv[3] ??
  fileURLToPath(new URL('../../../content/economy/prices.json', import.meta.url));
const admin = process.env.ADMIN_TOKEN;
if (!base || !admin) {
  console.error(
    '用法：ADMIN_TOKEN=... node scripts/apply-economy.mjs <sun-api 地址> [prices.json 路径]',
  );
  process.exit(1);
}
const eco = JSON.parse(readFileSync(file, 'utf8'));

async function put(path, body) {
  const res = await fetch(`${base}/v1${path}`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${admin}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`PUT ${path} → ${res.status} ${await res.text()}`);
}

await put('/admin/prices', { gameId: '*', items: eco.global.items });
console.log(`✓ 全局默认价：${eco.global.items.length} 条`);
for (const [id, g] of Object.entries(eco.games ?? {})) {
  await put('/admin/prices', { gameId: id, items: g.items });
  console.log(`✓ ${id}：${g.items.length} 条价格`);
}
for (const gl of eco.limits?.gameLimits ?? []) {
  await put('/admin/game-limits', gl);
  console.log(`✓ ${gl.gameId}：分数上限`);
}
if (eco.limits?.dailySpendCapSun)
  console.log(
    `提示：每日消耗上限 ${eco.limits.dailySpendCapSun} 不在这里设置，需要的话用环境变量 LIMITS_JSON={"dailySpendCap":${eco.limits.dailySpendCapSun}}`,
  );
