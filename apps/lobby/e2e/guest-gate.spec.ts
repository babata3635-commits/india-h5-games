import { expect, test, type Page } from '@playwright/test';
import { dismissHowTo } from './helpers';

// 游客试玩限制（lib/guest-gate.ts）：额度用完时挡住游戏，登录后放行。
// 本地钱包模式：没登录 = 游客；服务端钱包模式（SUN_API_E2E）：没有注册账号 token = 游客。
const API = process.env.SUN_API_E2E ?? '';

const seed = () => (e: Record<string, string>) => {
  if (sessionStorage.getItem('seeded')) return;
  for (const [k, v] of Object.entries(e)) localStorage.setItem(k, v);
  sessionStorage.setItem('seeded', '1');
};

// 外部游戏（GameMonetize）：测试里不连外网，换成一个空页面
const EXT = 'gm-96088';
async function stubExternal(page: Page) {
  await page.route('https://html5.gamemonetize.co/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<html><body>external game</body></html>' }),
  );
}

test('外部游戏按时长：试玩时间用完后卸掉游戏、要求注册', async ({ page }) => {
  await stubExternal(page);
  await page.addInitScript(seed(), { [`k24_guest_time:${EXT}`]: '285' });
  await page.goto(`/game/${EXT}`);
  await expect(page.getByTestId('guest-timer')).toBeVisible();
  await expect(page.getByTestId('guest-gate')).toBeVisible({ timeout: 40_000 });
  await expect(page.getByTestId('guest-gate')).toHaveAttribute('data-mode', 'time');
  await expect(page.getByTestId('guest-timer')).toHaveCount(0);
  await page.getByTestId('guest-gate-signup').click();
  await expect(
    page
      .getByRole('dialog')
      .filter({ hasNot: page.getByTestId('guest-gate') })
      .first(),
  ).toBeVisible();
});

test('外部游戏额度已经用完时打开：直接挡住，不加载游戏', async ({ page }) => {
  await stubExternal(page);
  await page.addInitScript(seed(), { [`k24_guest_time:${EXT}`]: '300' });
  await page.goto(`/game/${EXT}`);
  await expect(page.getByTestId('guest-gate')).toBeVisible();
  await expect(page.locator('iframe[title]')).toHaveCount(0);
});

test('没关卡的自研游戏不限时间：Sun 不够时挡住，可以用 Key 继续', async ({ page }) => {
  await page.addInitScript(seed(), { 'k24_guest_time:sun-runner': '999' });
  await page.goto('/game/sun-runner');
  await dismissHowTo(page);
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

test('有关卡的游戏：通关第 2 关后挡住', async ({ page }) => {
  await page.addInitScript(seed(), { 'k24_guest_gate:match3': '1' });
  await page.goto('/game/match3');
  await expect(page.getByTestId('guest-gate')).toBeVisible();
  await expect(page.getByTestId('guest-gate')).toContainText('2 levels');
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

test('有关卡的游戏：游戏报"已通关 2 关"时当场挡住并暂停', async ({ page }) => {
  await page.goto('/game/jod');
  await dismissHowTo(page);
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
});

// 全屏时浏览器只显示全屏元素里的内容：窗口挂错地方会"打开了但看不见"，点输入框会超时
for (const target of ['signup', 'redeem'] as const) {
  test(`游戏真全屏时打开${target === 'signup' ? '注册' : '兑换'}窗口：看得见、能打字`, async ({
    page,
  }, info) => {
    await page.goto('/game/sun-runner');
    await dismissHowTo(page);
    const frame = page.frameLocator('[data-testid=game-frame]');
    await frame.locator('canvas').first().waitFor({ timeout: 60_000 });
    const ad = info.project.name === 'mobile' ? 'ad-banner' : 'ad-side-left';
    await page.getByTestId(`${ad}-close`).click(); // 点广告的 X 后游戏全屏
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
    await input.click({ timeout: 5000 });
    await page.keyboard.type('12345');
    await expect(input).toHaveValue('12345');
    expect(await full()).toBe(target === 'redeem' ? 'k24-stage' : '');
  });
}
