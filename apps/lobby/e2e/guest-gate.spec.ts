import { expect, test } from '@playwright/test';
import { dismissHowTo } from './helpers';

// 游客试玩限制（lib/guest-gate.ts）：额度用完时挡住游戏，登录后放行。
// 这里的大厅是本地钱包模式：没登录 = 游客。

const seed = () => (e: Record<string, string>) => {
  if (sessionStorage.getItem('seeded')) return;
  for (const [k, v] of Object.entries(e)) localStorage.setItem(k, v);
  sessionStorage.setItem('seeded', '1');
};

test('按时长的游戏：试玩时间用完后挡住，自研游戏只暂停', async ({ page }) => {
  await page.addInitScript(seed(), { 'k24_guest_time:sun-runner': '285' });
  await page.goto('/game/sun-runner');
  await dismissHowTo(page);
  await expect(page.getByTestId('guest-timer')).toBeVisible();
  await expect(page.getByTestId('guest-gate')).toBeVisible({ timeout: 40_000 });
  await expect(page.getByTestId('game-frame')).toHaveCount(1);
  await expect(page.getByTestId('guest-timer')).toHaveCount(0);
  await page.getByTestId('guest-gate-signup').click();
  await expect(
    page
      .getByRole('dialog')
      .filter({ hasNot: page.getByTestId('guest-gate') })
      .first(),
  ).toBeVisible();
});

test('额度已经用完时打开游戏：直接挡住，不加载游戏', async ({ page }) => {
  await page.addInitScript(seed(), { 'k24_guest_time:sun-runner': '300' });
  await page.goto('/game/sun-runner');
  await expect(page.getByTestId('guest-gate')).toBeVisible();
  await expect(page.getByTestId('game-frame')).toHaveCount(0);
});

test('有关卡的游戏：通关第 2 关后挡住', async ({ page }) => {
  await page.addInitScript(seed(), { 'k24_guest_gate:match3': '1' });
  await page.goto('/game/match3');
  await expect(page.getByTestId('guest-gate')).toBeVisible();
  await expect(page.getByTestId('guest-gate')).toContainText('2 levels');
});

test('登录的玩家不受限制', async ({ page }) => {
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
  await page.addInitScript(seed(), {
    'k24_guest_time:sun-runner': '999',
    'k24_guest_gate:match3': '1',
    k24_users: JSON.stringify({ [user.uid]: user }),
    k24_session: user.uid,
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
