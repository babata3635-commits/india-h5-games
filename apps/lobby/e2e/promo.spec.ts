import { expect, test, type Page } from '@playwright/test';
import { dismissHowTo } from './helpers';

/**
 * 新人奖励动画和弹窗广告（后台「运营设置」）。只在服务端钱包模式下有（见 server-wallet.spec.ts 的启动方法）。
 * 奖励和广告配置用拦截请求模拟，不改共用的 sun-api 设置（其他 e2e 按余额从 0 开始写）；
 * 发奖励的规则（每账号一次、按 IP 限次）在 services/sun-api/test/bonus.test.ts。
 */
const API = process.env.SUN_API_E2E ?? '';
test.skip(!API, '需要 SUN_API_E2E 指向一个运行中的 sun-api');

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
  'base64',
);

async function mockPromo(page: Page, ads: Record<string, unknown>) {
  await page.route('**/v1/promo', (r) =>
    r.fulfill({ headers: CORS, json: { bonus: { guestStart: 10000, register: 20000 }, ads } }),
  );
}

test('游客第一次启动游戏：送的 Sun 动态加到余额上，只领一次', async ({ page }) => {
  let calls = 0;
  await mockPromo(page, { enabled: false });
  await page.route('**/v1/bonus/guest-start', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    calls++;
    return r.fulfill({ headers: CORS, json: { granted: true, amount: 10000, balance: 10000 } });
  });
  // 刷新余额时服务端会说 0（真实账号没有这笔），这里也模拟成 10000
  await page.route('**/v1/wallet', (r) =>
    r.request().method() === 'OPTIONS'
      ? r.fulfill({ status: 204, headers: CORS })
      : r.fulfill({ headers: CORS, json: { balance: 10000, stars: 0 } }),
  );
  await page.goto('/game/sun-runner');
  await dismissHowTo(page);
  await expect(page.getByTestId('coin-burst')).toContainText('10,000');
  await expect(page.getByTestId('header-balance')).toHaveText('10,000');
  expect(calls).toBe(1);
  await page.reload();
  await dismissHowTo(page);
  await expect(page.getByTestId('game-frame')).toHaveCount(1);
  await page.waitForTimeout(1500);
  expect(calls).toBe(1); // 这台设备问过了，不再问
});

test('弹窗广告：进游戏弹出，几秒后才能关，关掉后按间隔不再弹', async ({ page }) => {
  await page.route('https://ads.example.com/**', (r) =>
    r.fulfill({ contentType: 'image/png', body: PNG }),
  );
  await mockPromo(page, {
    enabled: true,
    onEnterGame: true,
    onGameOver: false,
    showToRegistered: false,
    minIntervalSec: 600,
    maxPerDay: 5,
    closeAfterSec: 2,
    source: 'images',
    creatives: [
      {
        id: 'a',
        image: 'https://ads.example.com/a.png',
        link: 'https://ads.example.com/go',
        weight: 1,
        enabled: true,
      },
    ],
    code: '',
  });
  await page.goto('/game/sun-runner');
  await dismissHowTo(page);
  const ad = page.getByTestId('popup-ad');
  await expect(ad).toBeVisible({ timeout: 30_000 });
  await expect(ad.locator('a[href="https://ads.example.com/go"] img')).toBeVisible();
  await expect(page.getByTestId('popup-ad-close')).toBeDisabled();
  await expect(page.getByTestId('popup-ad-close')).toBeEnabled({ timeout: 5_000 });
  await page.getByTestId('popup-ad-close').click();
  await expect(ad).toHaveCount(0);
  await page.reload();
  await dismissHowTo(page);
  await expect(page.getByTestId('game-frame')).toHaveCount(1);
  await page.waitForTimeout(2500);
  await expect(ad).toHaveCount(0);
});

test('第三方广告代码放在沙箱 iframe 里', async ({ page }) => {
  await mockPromo(page, {
    enabled: true,
    onEnterGame: true,
    onGameOver: false,
    showToRegistered: false,
    minIntervalSec: 0,
    maxPerDay: 0,
    closeAfterSec: 0,
    source: 'code',
    creatives: [],
    code: '<div id="ad">AD CODE</div><script>document.getElementById("ad").textContent = String(typeof parent.localStorage)</script>',
  });
  await page.goto('/game/sun-runner');
  await dismissHowTo(page);
  const frame = page.getByTestId('popup-ad').locator('iframe');
  await expect(frame).toHaveAttribute(
    'sandbox',
    'allow-scripts allow-popups allow-popups-to-escape-sandbox',
  );
  // 广告代码碰不到大厅：访问 parent.localStorage 会抛错，文字保持原样
  await expect(page.frameLocator('[data-testid=popup-ad] iframe').locator('#ad')).toHaveText(
    'AD CODE',
  );
});
