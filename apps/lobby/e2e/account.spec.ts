import { expect, test, type Page } from '@playwright/test';

/**
 * 注册 / 个人中心冒烟：对着一个开了 OTP_TEST_MODE 的真 sun-api 跑（运行方式见 server-wallet.spec.ts）。
 * 测试模式下验证码会显示在登录窗口里，点一下就填好。同一号码要在 60 秒内登录两次，
 * 所以 sun-api 的 .dev.vars 里要加 LIMITS_JSON={"otpResendSec":0}。
 */
const API = process.env.SUN_API_E2E ?? '';
const ADMIN = process.env.SUN_ADMIN_TOKEN ?? 'dev-admin-token-change-me-012345';
const SHOTS = process.env.E2E_SHOTS ?? '';
test.skip(!API, '需要 SUN_API_E2E 指向一个运行中的 sun-api');

async function newKey(amount: number): Promise<string> {
  const res = await fetch(`${API}/v1/admin/keys/batch`, {
    method: 'POST',
    headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ count: 1, amount, source: 'account-e2e' }),
  });
  return ((await res.json()) as { keys: string[] }).keys[0]!;
}
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${test.info().project.name}-${name}.png` });
};
const balance = (page: Page) => page.getByTestId('profile-balance');

async function loginWith(page: Page, kind: 'phone' | 'email', value: string, shots = false) {
  const dialog = page.getByRole('dialog');
  if (kind === 'email')
    await dialog
      .getByRole('tab', { name: /Email/ })
      .click()
      .catch(() => {});
  await dialog.getByPlaceholder(kind === 'phone' ? /mobile/i : /@/).fill(value);
  if (shots) await shot(page, '2-login');
  await page.getByRole('button', { name: /^Send code( by SMS)?$/ }).click();
  await expect(page.getByText(/Test mode/)).toBeVisible();
  if (shots) await shot(page, '3-code');
  await page.getByText(/Test mode/).click(); // 填入测试验证码，6 位填满自动提交
  await expect(page.getByRole('dialog')).toBeHidden();
}

test('guest signs up with phone OTP, keeps Sun, logs out, logs back in, deletes account', async ({
  page,
}) => {
  const phone = `9${String(Date.now()).slice(-9)}`;
  await page.goto('/profile');
  await expect(page.getByTestId('guest-banner')).toBeVisible();
  await expect(page.getByTestId('account-badge')).toContainText('Guest');

  // 游客先兑换一个 Key
  await page.getByRole('button', { name: /Redeem a Key/ }).click();
  await page.getByTestId('redeem-input').fill(await newKey(50_000));
  await page.getByTestId('redeem-submit').click();
  await expect(page.getByTestId('redeem-ok')).toBeVisible();
  await page.getByTestId('redeem-close').click();
  await expect(balance(page)).toContainText('50,000');
  await shot(page, '1-guest');

  // 注册：游客账号升级，余额不变
  await page.getByTestId('guest-banner').getByRole('button').click();
  await loginWith(page, 'phone', phone, true);
  await expect(page.getByTestId('account-badge')).toContainText('Phone');
  await expect(page.getByTestId('guest-banner')).toBeHidden();
  await expect(balance(page)).toContainText('50,000');

  // 改昵称（服务端保存），Key 兑换记录
  await page.getByRole('button', { name: /Edit/ }).click();
  await page.getByLabel('Nickname').fill('Raju Bhai');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('profile-name')).toHaveText('Raju Bhai');
  await page.getByRole('tab', { name: /Key redeems/ }).click();
  await expect(page.getByTestId('ledger-redeem').locator('li')).toHaveCount(1);
  await shot(page, '4-profile');

  // 绑定邮箱（已登录账号 → 绑定，不换账号）
  const email = `p${phone}@example.com`;
  await page.getByTestId('login-methods').getByRole('button', { name: 'Link' }).nth(0).click();
  await loginWith(page, 'email', email);
  await expect(page.getByTestId('login-methods')).toContainText('@example.com');
  await page.getByTestId('login-methods').scrollIntoViewIfNeeded();
  await shot(page, '5-settings');

  // 登出：回到新游客，余额 0
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: /Log out/ }).click();
  await expect(page.getByTestId('guest-banner')).toBeVisible();
  await expect(balance(page)).toContainText('0');

  // 用绑定的邮箱再登录：同一个账号，余额、昵称都回来了
  await page.getByTestId('guest-banner').getByRole('button').click();
  await loginWith(page, 'email', email);
  await expect(page.getByTestId('profile-name')).toHaveText('Raju Bhai');
  await expect(balance(page)).toContainText('50,000');

  // 刷新页面仍是登录状态
  await page.reload();
  await expect(page.getByTestId('account-badge')).toContainText('Phone');

  // 注销账号
  await page.getByRole('button', { name: /Delete account/ }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('delete');
  await shot(page, '6-delete');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete account' }).click();
  await expect(page.getByTestId('guest-banner')).toBeVisible();
  await expect(balance(page)).toContainText('0');
});

test('guest creates an account with a username, changes the password, logs back in with username and ID', async ({
  page,
}) => {
  await page.goto('/profile');
  await expect(page.getByTestId('guest-banner')).toBeVisible();
  await page.getByRole('button', { name: /Redeem a Key/ }).click();
  await page.getByTestId('redeem-input').fill(await newKey(50_000));
  await page.getByTestId('redeem-submit').click();
  await expect(page.getByTestId('redeem-ok')).toBeVisible();
  await page.getByTestId('redeem-close').click();
  await expect(balance(page)).toContainText('50,000');

  // 建 ID：只设密码，服务端分配 8 位 ID
  await page.getByTestId('guest-banner').getByRole('button').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: /Username/ }).click();
  const username = `Raju_${String(Date.now()).slice(-6)}`;
  await dialog.locator('input[name=username]').fill(username);
  const pw = dialog.locator('input[name=new-password]');
  await pw.fill('12345');
  await dialog.getByRole('button', { name: 'Create account' }).click();
  await expect(dialog.getByRole('alert')).toContainText('at least 6');
  await pw.fill('482913');
  await shot(page, '7-create-id');
  await dialog.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByTestId('id-created')).toBeVisible();
  await expect(page.getByTestId('created-username')).toHaveText(`@${username}`);
  await expect(page.getByTestId('created-password')).toHaveText('482913');
  const loginId = (await page.getByTestId('created-id').innerText()).replace(/\D/g, '');
  expect(loginId).toMatch(/^[1-9]\d{7}$/);
  await shot(page, '8-id-created');
  await dialog.getByRole('button', { name: "I've saved it" }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByTestId('account-badge')).toContainText('Username & password');
  await expect(balance(page)).toContainText('50,000');
  await expect(page.getByTestId('login-id-row')).toContainText(loginId.slice(4));
  await expect(page.getByTestId('login-id-row')).toContainText(`@${username}`);
  // 个人中心显示的玩家 ID 就是登录 ID，好友页也是同一个
  await expect(page.getByTestId('player-id')).toContainText(
    `${loginId.slice(0, 4)} ${loginId.slice(4)}`,
  );
  await page.goto('/friends');
  await expect(page.getByTestId('my-friend-code')).toHaveText(
    `${loginId.slice(0, 4)} ${loginId.slice(4)}`,
  );
  await page.goto('/profile');

  // 改密码
  await page.getByTestId('login-id-row').getByRole('button', { name: 'Change password' }).click();
  await page.getByRole('dialog').getByLabel('Current password').fill('wrong-pass-1');
  await page.getByRole('dialog').getByLabel('New password').fill('chai-time-42');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
    'Current password is wrong',
  );
  await page.getByRole('dialog').getByLabel('Current password').fill('482913');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  // 改密码会吊销其他会话，本机仍登录
  await page.reload();
  await expect(page.getByTestId('account-badge')).toContainText('Username & password');

  // 登出，再用 ID + 新密码登录
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: /Log out/ }).click();
  await expect(page.getByTestId('guest-banner')).toBeVisible();
  await page.getByTestId('guest-banner').getByRole('button').click();
  await dialog.getByRole('tab', { name: /Username/ }).click();
  await dialog.getByTestId('pw-mode-login').click();
  await dialog.getByPlaceholder('Username or 8-digit ID').fill(username.toLowerCase());
  await dialog.getByPlaceholder('Password').fill('482913');
  await dialog.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('ID or password is wrong');
  await dialog.getByPlaceholder('Password').fill('chai-time-42');
  await shot(page, '9-id-login');
  await dialog.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(balance(page)).toContainText('50,000');
  await expect(page.getByTestId('account-badge')).toContainText('Username & password');

  // 也能用玩家 ID 登录
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: /Log out/ }).click();
  await page.getByTestId('guest-banner').getByRole('button').click();
  await dialog.getByRole('tab', { name: /Username/ }).click();
  await dialog.getByTestId('pw-mode-login').click();
  await dialog
    .getByPlaceholder('Username or 8-digit ID')
    .fill(`${loginId.slice(0, 4)} ${loginId.slice(4)}`);
  await dialog.getByPlaceholder('Password').fill('chai-time-42');
  await dialog.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(balance(page)).toContainText('50,000');
});

test('sign-up inputs never rewrite text while a phone keyboard is composing', async ({ page }) => {
  await page.goto('/profile');
  await page.getByTestId('guest-banner').getByRole('button').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('tab', { name: /Username/ }).click();
  const input = dialog.locator('input[name=username]');
  await input.click();
  await input.evaluate((el) => {
    el.addEventListener('compositionstart', () => {
      el.dataset.starts = String(Number(el.dataset.starts ?? 0) + 1);
    });
  });
  const cdp = await page.context().newCDPSession(page);
  // 联想输入一次性提交带空格、超长的文字：中途改写会让输入法重新开始组合（starts > 1）
  for (const text of ['r', 'ra', 'raj ', 'raj k', 'raj kumar sharma long'])
    await cdp.send('Input.imeSetComposition', {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
  await expect(input).toHaveValue('raj kumar sharma long');
  await expect(input).toHaveAttribute('data-starts', '1');
});

test('ad visitor signs up from the avatar button: sign-up is tracked once, ad source kept', async ({
  page,
}) => {
  // 假的像素 ID，不连外网：只看大厅往 fbq 队列里放了什么
  await page.route(/facebook\.net/, (r) => r.abort());
  await page.route('**/v1/promo*', async (r) => {
    const res = await r.fetch();
    const json = (await res.json()) as Record<string, unknown>;
    const tracking = {
      enabled: true,
      metaPixelId: '1234567890',
      ga4Id: '',
      googleAdsId: '',
      googleAdsSignupLabel: '',
      googleAdsRedeemLabel: '',
      googleAdsEngagedLabel: '',
      tiktokPixelId: '',
    };
    await r.fulfill({ response: res, json: { ...json, tracking } });
  });
  // 线上只开通了用户名登录
  await page.route('**/v1/auth/methods', async (r) => {
    const res = await r.fetch();
    await r.fulfill({
      response: res,
      json: { password: true, phone: false, whatsapp: false, email: false, googleClientId: null },
    });
  });
  const campaign = `e2e-${Date.now()}`;
  // 大厅打开约 2 秒后把来源报给服务端；真人填表比这慢，测试里要等一下
  const sourceSaved = page.waitForResponse((r) => r.url().endsWith('/v1/track') && r.ok());
  await page.goto(`/?utm_source=facebook&utm_medium=paid&utm_campaign=${campaign}&fbclid=abc123`);
  await page.waitForFunction(() => !!(window as unknown as { fbq?: unknown }).fbq);
  await sourceSaved;
  await page.getByRole('button', { name: 'Login / Sign Up' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('pw-mode-create')).toHaveAttribute('aria-selected', 'true');
  const username = `राजू${String(Date.now()).slice(-7)}`;
  await dialog.locator('input[name=username]').pressSequentially(username);
  await dialog.locator('input[name=new-password]').pressSequentially('123456');
  await shot(page, '10-signup-default');
  await dialog.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByTestId('created-username')).toHaveText(`@${username}`);
  const signups = () =>
    page.evaluate(() =>
      (window as unknown as { fbq: { queue: unknown[][] } }).fbq.queue.filter(
        (e) => e[1] === 'CompleteRegistration',
      ),
    );
  const sent = await signups();
  expect(sent).toHaveLength(1);
  expect(sent[0]![3]).toMatchObject({ eventID: expect.stringMatching(/^signup-u_/) });
  await dialog.getByRole('button', { name: "I've saved it" }).click();
  await page.reload(); // 刷新后也不能重复记
  await page.waitForFunction(() => !!(window as unknown as { fbq?: unknown }).fbq);
  expect(await signups()).toHaveLength(0);
  expect(await page.evaluate(() => localStorage.getItem('k24_attr'))).toContain(campaign);
  // 服务端：这次注册算在这个广告系列上，只有一条
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const report = await fetch(
    `${API}/v1/admin/tracking/report?by=campaign&from=${day(Date.now() - 864e5)}&to=${day(Date.now() + 864e5)}`,
    { headers: { authorization: `Bearer ${ADMIN}` } },
  );
  const { items } = (await report.json()) as {
    items: { campaign: string; events: Record<string, { count: number }> }[];
  };
  expect(items.find((i) => i.campaign === campaign)?.events.sign_up?.count).toBe(1);
});
