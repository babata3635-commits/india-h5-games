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
  await expect(code).toHaveText(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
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

  // A 输入 B 的好友码（小写、不带横线也认）
  await a.page.getByTestId('friend-add-input').fill(b.code.replace('-', '').toLowerCase());
  await a.page.getByTestId('friend-add-submit').click();
  await expect(a.page.getByTestId('friend-add-ok')).toBeVisible();
  await expect(a.page.getByTestId('friend-outgoing')).toContainText(b.code);

  // B 看到申请并同意
  await b.page.reload();
  await expect(b.page.getByTestId('friend-incoming')).toContainText(a.code);
  await b.page.getByTestId('friend-incoming').getByRole('button').first().click();
  await expect(b.page.getByTestId('friend-row')).toContainText(a.code);

  // A 给 B 送 5,000
  await a.page.reload();
  await a.page.getByTestId('friend-row').getByTestId('friend-gift').click();
  await a.page.getByTestId('gift-amount').fill('5000');
  await a.page.getByTestId('gift-submit').click();
  await expect(a.page.getByTestId('gift-modal')).toBeHidden();
  await expect(a.page.getByTestId('header-balance')).toHaveText('95,000');

  await b.page.reload();
  await expect(b.page.getByTestId('header-balance')).toHaveText('5,000');
  await expect(b.page.getByText('+☀5,000')).toBeVisible();
});
