import { expect, test, type Browser } from '@playwright/test';

/**
 * 好友 + 互转 Sun，对着真的 sun-api 跑（和 server-wallet.spec.ts 一样需要 SUN_API_E2E）。
 * 两个浏览器上下文 = 两个游客。为了不等 24 小时，测试期间把「新好友/新账号等待期」调成 0，结束后恢复。
 */
const API = process.env.SUN_API_E2E ?? '';
const ADMIN = process.env.SUN_ADMIN_TOKEN ?? 'dev-admin-token-change-me-012345';
test.skip(!API, '需要 SUN_API_E2E 指向一个运行中的 sun-api');
test.describe.configure({ mode: 'serial' });

const admin = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(`${API}/v1${path}`, {
    method,
    headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path} failed: ${res.status}`);
  return res.json();
};

let saved: Record<string, number> | null = null;
test.beforeAll(async () => {
  saved = (await admin('GET', '/admin/transfer-settings')).settings;
  await admin('PUT', '/admin/transfer-settings', {
    friendMinHours: 0,
    accountMinHours: 0,
    senderMinHours: 0,
    senderMinPlays: 0,
    enabled: 1,
  });
});
test.afterAll(async () => {
  if (saved) await admin('PUT', '/admin/transfer-settings', saved);
});

async function guestPage(browser: Browser) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 860 } });
  const page = await ctx.newPage();
  await page.goto('/friends');
  const code = page.getByTestId('my-friend-code');
  await expect(code).toHaveText(/^[1-9]\d{3} \d{4}$/);
  return { page, code: (await code.textContent())! };
}

test('add a friend by code, accept, and gift Sun', async ({ browser }) => {
  const a = await guestPage(browser);
  const b = await guestPage(browser);

  // A 先兑一个 Key 拿到 Sun
  const { keys } = await admin('POST', '/admin/keys/batch', {
    count: 1,
    amount: 100_000,
    source: 'friends-e2e',
  });
  const token = await a.page.evaluate(() => localStorage.getItem('k24_sun_token'));
  const r = await fetch(`${API}/v1/keys/redeem`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ code: keys[0] }),
  });
  expect(r.ok).toBe(true);

  // A 按 B 的玩家 ID 搜索 → 资料卡（显示阳光余额）→ 点「+好友」
  await a.page.getByTestId('friend-add-input').fill(b.code.replace(' ', ''));
  await a.page.getByTestId('friend-add-submit').click();
  await expect(a.page.getByTestId('player-card')).toContainText(b.code);
  await expect(a.page.getByTestId('player-card-balance')).toHaveText('0');
  await a.page.getByTestId('player-card-add').click();
  await expect(a.page.getByTestId('player-card')).toContainText('Request sent');
  await a.page.getByTestId('player-card').getByRole('button', { name: 'Close' }).click();
  await expect(a.page.getByTestId('friend-outgoing')).toContainText(b.code);

  // B 看到申请并同意
  await b.page.reload();
  await expect(b.page.getByTestId('friend-incoming')).toContainText(a.code);
  await b.page.getByTestId('friend-incoming').getByRole('button', { name: 'Accept' }).click();
  await expect(b.page.getByTestId('friend-row')).toContainText(a.code);

  // A 在好友列表点 🎁 给 B 送 5,000
  await a.page.reload();
  await a.page.getByTestId('friend-row').getByTestId('friend-gift').click();
  await a.page.getByTestId('gift-amount').fill('5000');
  await a.page.getByTestId('gift-submit').click();
  await expect(a.page.getByTestId('gift-modal')).toBeHidden();
  await expect(a.page.getByTestId('header-balance')).toHaveAttribute('title', '95,000');

  await b.page.reload();
  await expect(b.page.getByTestId('header-balance')).toHaveAttribute('title', '5,000');
  await expect(b.page.getByText('+5,000')).toBeVisible();
});

test('player card from a friend row shows 🎁 and gifts directly', async ({ browser }) => {
  const a = await guestPage(browser);
  const b = await guestPage(browser);
  const { keys } = await admin('POST', '/admin/keys/batch', {
    count: 1,
    amount: 50_000,
    source: 'friends-e2e',
  });
  const token = await a.page.evaluate(() => localStorage.getItem('k24_sun_token'));
  const tokenB = await b.page.evaluate(() => localStorage.getItem('k24_sun_token'));
  const call = (tok: string | null, path: string, body: unknown) =>
    fetch(`${API}/v1${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tok}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  await call(token, '/keys/redeem', { code: keys[0] });
  await call(token, '/friends/request', { code: b.code.replace(' ', '') });
  await call(tokenB, '/friends/respond', { code: a.code.replace(' ', ''), accept: true });

  await a.page.reload();
  await a.page.getByTestId('friend-open').click();
  await expect(a.page.getByTestId('player-card')).toContainText(b.code);
  await a.page.getByTestId('player-card-gift').click();
  await a.page.getByTestId('gift-amount').fill('2000');
  await a.page.getByTestId('gift-submit').click();
  await expect(a.page.getByTestId('gift-modal')).toBeHidden();
  await expect(a.page.getByTestId('player-card-balance')).toHaveText('2,000');
  await expect(a.page.getByTestId('header-balance')).toHaveAttribute('title', '48,000');

  // 后台关了好友互转：列表和资料卡都没有赠送入口，好友本身照常（只改这一页看到的设置，不动共用的后台开关）
  await a.page.route('**/v1/friends', async (route) => {
    const res = await route.fetch();
    const data = await res.json();
    data.transfer.enabled = false;
    await route.fulfill({ response: res, json: data });
  });
  await a.page.reload();
  await expect(a.page.getByTestId('friend-row')).toContainText(b.code);
  await expect(a.page.getByTestId('friend-gift')).toHaveCount(0);
  const again = a.page.waitForResponse((r) => r.url().endsWith('/v1/friends'));
  await a.page.getByTestId('friend-open').click();
  await again;
  await expect(a.page.getByTestId('player-card')).toContainText('Friends');
  await expect(a.page.getByTestId('player-card-gift')).toHaveCount(0);
});
