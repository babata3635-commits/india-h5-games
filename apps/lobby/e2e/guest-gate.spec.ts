import { expect, test, type Page } from '@playwright/test';

// 游客注册提示（lib/guest-gate.ts）：可以一键注册，也可以继续以游客身份玩。
// 本地钱包模式：没登录 = 游客；服务端钱包模式（SUN_API_E2E）：没有注册账号 token = 游客。
const API = process.env.SUN_API_E2E ?? '';

const seed = () => (e: Record<string, string>) => {
  if (sessionStorage.getItem('seeded')) return;
  for (const [k, v] of Object.entries(e)) localStorage.setItem(k, v);
  sessionStorage.setItem('seeded', '1');
};

/** 按关卡的提示默认不弹（后台「自动弹窗」）：这里模拟后台开了。没有服务端的构建拿不到配置，只能关着 */
const openGate = (page: Page) =>
  page.route('**/v1/promo', (r) =>
    r.fulfill({
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      json: {
        bonus: { guestStart: 0, register: 0 },
        ads: { enabled: false },
        popups: { howto: false, guestGate: true },
      },
    }),
  );

test('没关卡的自研游戏不限时间：Sun 不够时挡住，可以用 Key 继续', async ({ page }) => {
  await page.addInitScript(seed(), { 'k24_guest_time:sun-runner': '999' });
  await page.goto('/game/sun-runner');
  const frame = page.frameLocator('[data-testid=game-frame]');
  await frame.locator('canvas').first().waitFor({ timeout: 60_000 });
  await expect(page.getByTestId('guest-gate')).toHaveCount(0);
  await expect(page.getByTestId('guest-timer')).toHaveCount(0);
  // 竞猜游戏 Sun 不够时会让大厅打开兑换窗口：游客改成挡住要求注册
  const f = page.frames().find((x) => x.url().includes('/games/'))!;
  await f.evaluate(() => window.parent.postMessage({ type: 'khelo24:openRedeem', v: 1 }, '*'));
  await expect(page.getByTestId('guest-gate')).toBeVisible();
  await expect(page.getByTestId('guest-gate')).toHaveAttribute('data-mode', 'sun');
  await expect(page.getByTestId('game-frame')).toHaveCount(1);
  await page.getByTestId('guest-gate-redeem').click();
  await expect(page.getByTestId('guest-gate')).toHaveCount(0);
  await expect(page.getByTestId('redeem-input')).toBeVisible();
});

test('Sun 不够时可以不注册接着玩，下次不够还会提示', async ({ page }) => {
  await page.goto('/game/sun-runner');
  await page
    .frameLocator('[data-testid=game-frame]')
    .locator('canvas')
    .first()
    .waitFor({ timeout: 60_000 });
  const f = page.frames().find((x) => x.url().includes('/games/'))!;
  for (let i = 0; i < 2; i++) {
    await f.evaluate(() => window.parent.postMessage({ type: 'khelo24:openRedeem', v: 1 }, '*'));
    await expect(page.getByTestId('guest-gate')).toBeVisible();
    await page.getByTestId('guest-gate-skip').click();
    await expect(page.getByTestId('guest-gate')).toHaveCount(0);
  }
});

test('之前提示过的游客再打开有关卡的游戏：不挡', async ({ page }) => {
  await page.addInitScript(seed(), { 'k24_guest_gate:match3': '1' });
  await page.goto('/game/match3');
  await expect(page.getByTestId('game-frame')).toHaveCount(1);
  await expect(page.getByTestId('guest-gate')).toHaveCount(0);
});

test('登录的玩家不受限制', async ({ page }) => {
  let login: Record<string, string>;
  if (API) {
    // 服务端钱包：真注册一个账号，把 token 放进浏览器
    const r = await fetch(`${API}/v1/auth/password/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'gate-test-pass' }),
    });
    login = { k24_sun_token: ((await r.json()) as { token: string }).token };
  } else {
    const user = {
      uid: '12345678',
      method: 'phone',
      contact: '+919876543210',
      nickname: 'Tester',
      avatar: '🏏',
      createdAt: Date.now(),
      reviveCards: 0,
      totalRechargeInr: 0,
    };
    login = { k24_users: JSON.stringify({ [user.uid]: user }), k24_session: user.uid };
  }
  await page.addInitScript(seed(), {
    'k24_guest_time:sun-runner': '999',
    'k24_guest_gate:match3': '1',
    ...login,
  });
  await page.goto('/game/sun-runner');
  await expect(page.getByTestId('game-frame')).toHaveCount(1);
  await expect(page.getByTestId('guest-gate')).toHaveCount(0);
  await page.goto('/game/match3');
  await expect(page.getByTestId('game-frame')).toHaveCount(1);
  await expect(page.getByTestId('guest-gate')).toHaveCount(0);
});

test('有关卡的游戏：通关第 2 关时提示，可以接着玩，用道具要注册', async ({ page }) => {
  test.skip(!API, '后台开关要有 sun-api');
  await openGate(page);
  await page.goto('/game/jod');
  await expect(page.getByTestId('guest-gate')).toHaveCount(0);
  const frame = page.frameLocator('[data-testid=game-frame]');
  await frame.locator('canvas').first().waitFor({ timeout: 60_000 });
  const f = page.frames().find((x) => x.url().includes('/games/jod/'))!;
  // 和游戏里 SunSDK.reportProgress 发的消息一样（从游戏 iframe 发出）
  await f.evaluate(() =>
    window.parent.postMessage(
      { type: 'khelo24:progress', v: 1, payload: { level: 1, score: 50, cleared: 1 } },
      '*',
    ),
  );
  await page.waitForTimeout(500);
  await expect(page.getByTestId('guest-gate')).toHaveCount(0);
  await f.evaluate(() =>
    window.parent.postMessage(
      { type: 'khelo24:gameOver', v: 1, payload: { level: 2, score: 80, cleared: 2 } },
      '*',
    ),
  );
  await expect(page.getByTestId('guest-gate')).toBeVisible();
  await expect(page.getByTestId('game-frame')).toHaveCount(1);
  expect(await page.evaluate(() => localStorage.getItem('k24_guest_gate:jod'))).toBe('1');
  await expect(page.getByTestId('guest-gate')).toContainText('without signing up');
  await page.getByTestId('guest-gate-skip').click();
  await expect(page.getByTestId('guest-gate')).toHaveCount(0);
  const send = (type: string, payload: object, id?: string) =>
    f.evaluate((m) => window.parent.postMessage(m, '*'), {
      type: `khelo24:${type}`,
      v: 1,
      payload,
      id,
    });
  await send('gameOver', { level: 3, score: 90, cleared: 3 });
  await page.waitForTimeout(500); // 这次进游戏不再按关卡提示
  await expect(page.getByTestId('guest-gate')).toHaveCount(0);
  // 用道具：先提示注册；不注册就取消，不弹扣费确认
  await f.evaluate(() => {
    const w = window as unknown as { __res?: unknown };
    window.addEventListener('message', (e) => {
      if (e.data?.id === 'gate-spend-1') w.__res = e.data.payload;
    });
  });
  await send(
    'spend',
    { item: 'extra_moves', level: 3, clientOrderId: 'gate-order-0001' },
    'gate-spend-1',
  );
  const gate = page.getByTestId('guest-gate');
  await expect(gate).toBeVisible();
  expect(['items', 'sun']).toContain(await gate.getAttribute('data-mode'));
  await page.getByTestId('guest-gate-skip').click();
  await expect
    .poll(() => f.evaluate(() => (window as unknown as { __res?: { ok: boolean } }).__res?.ok))
    .toBe(false);
  await expect(page.getByTestId('spend-modal')).toHaveCount(0);
});

// 全屏时浏览器只显示全屏元素里的内容：窗口挂错地方会"打开了但看不见"，点输入框会超时
for (const target of ['signup', 'redeem'] as const) {
  test(`游戏真全屏时打开${target === 'signup' ? '注册' : '兑换'}窗口：看得见、能打字`, async ({
    page,
  }, info) => {
    await page.goto('/game/sun-runner');
    const frame = page.frameLocator('[data-testid=game-frame]');
    await frame.locator('canvas').first().waitFor({ timeout: 60_000 });
    await page.getByTestId('exit-fullscreen').click(); // 默认的全屏是页面内铺满，先退出再进真全屏
    const mobile = info.project.name === 'mobile';
    // 手机端点全屏按钮；电脑端点左侧广告的 X
    await page.getByTestId(mobile ? 'stage-fullscreen' : 'ad-side-left-close').click();
    const full = () => page.evaluate(() => document.fullscreenElement?.id ?? '');
    await expect.poll(full).toBe('k24-stage');
    const f = page.frames().find((x) => x.url().includes('/games/'))!;
    await f.evaluate(() => window.parent.postMessage({ type: 'khelo24:openRedeem', v: 1 }, '*'));
    await page.getByTestId(`guest-gate-${target}`).click();
    const input =
      target === 'redeem'
        ? page.getByTestId('redeem-input')
        : page
            .getByRole('dialog')
            .filter({ hasNot: page.getByTestId('guest-gate-signup') })
            .locator('input')
            .first();
    // 窗口被全屏盖住时点多久都点不到；留 20 秒是因为 CI 没有显卡，游戏在后面画着，点一下就可能超过 5 秒
    await input.click({ timeout: 20_000 });
    await page.keyboard.type('12345');
    await expect(input).toHaveValue('12345');
    expect(await full()).toBe(target === 'redeem' ? 'k24-stage' : '');
  });
}

test('一键注册：自动建号，显示 ID 和密码，关掉后游戏接着玩', async ({ page }) => {
  test.skip(!API, '要有 sun-api 才能建号');
  await openGate(page);
  await page.goto('/game/jod');
  await page
    .frameLocator('[data-testid=game-frame]')
    .locator('canvas')
    .first()
    .waitFor({ timeout: 60_000 });
  const f = page.frames().find((x) => x.url().includes('/games/jod/'))!;
  await f.evaluate(() =>
    window.parent.postMessage(
      { type: 'khelo24:gameOver', v: 1, payload: { level: 2, score: 80, cleared: 2 } },
      '*',
    ),
  );
  await page.getByTestId('guest-gate-quick').click();
  await expect(page.getByTestId('created-id')).toHaveText(/^\d{4} \d{4}$/);
  const id = (await page.getByTestId('created-id').innerText()).replace(/\s/g, '');
  const password = await page.getByTestId('created-password').innerText();
  expect(password).toMatch(/^[a-z2-9]{8}$/);
  await page.getByTestId('id-created').getByRole('button').last().click();
  await expect(page.getByTestId('id-created')).toHaveCount(0);
  await expect(page.getByTestId('guest-gate')).toHaveCount(0);
  await expect(page.getByTestId('game-frame')).toHaveCount(1);
  // 显示的 ID 和密码真的能登录
  const r = await fetch(`${API}/v1/auth/password/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ login: id, password }),
  });
  expect(r.status).toBe(200);

  // 自动密码本机记着：个人中心看得到；退出前再提醒一遍；回登录页自动填好，一点就能登回去
  await page.goto('/profile');
  await expect(page.getByTestId('saved-password')).toContainText(password);
  let warned = '';
  page.once('dialog', (d) => {
    warned = d.message();
    void d.accept();
  });
  await page.getByRole('button', { name: /Log out/ }).click();
  await expect.poll(() => warned).toContain(password);
  await expect(page.getByTestId('login-methods')).toHaveCount(0);
  await page
    .getByRole('button', { name: /Log in|Sign up/ })
    .first()
    .click();
  await expect(page.getByTestId('last-account-hint')).toBeVisible();
  await expect(page.locator('input[name=password]')).toHaveValue(password);
  await page.locator('form').getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByTestId('login-methods')).toBeVisible();
});
