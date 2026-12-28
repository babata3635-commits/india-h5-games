import { expect, test, type Page } from '@playwright/test';
import { gameFrame, gameState, playUntilRevivePanel, tapRevive, waitRevivePanel } from './helpers';

/**
 * 冒烟（本地钱包，没有配置 NEXT_PUBLIC_SUN_API 的构建）：
 * 进自研游戏、死亡 → 花 Sun 复活 → 余额不足 → 兑换 Key → 再复活。
 */
test.skip(!!process.env.SUN_API_E2E, '这组测试针对本地钱包的构建');

/** 当前登录账户的 Sun 余额（现在还存在浏览器本地，见 lib/store.ts）。 */
const balance = (page: Page) =>
  page.evaluate(() => {
    const uid = localStorage.getItem('k24_session') || 'anon';
    return Number(JSON.parse(localStorage.getItem(`k24_${uid}_balance`) || '0'));
  });

test('home lists the first-party game and no unlicensed ones', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('a[href="/game/sun-runner"]').first()).toBeVisible();
  for (const slug of ['cricket-3d', 'ludo-3d', 'sniper-arena']) {
    await expect(page.locator(`a[href="/game/${slug}"]`)).toHaveCount(0);
  }
});

test('first visit shows the How to play guide once', async ({ page }) => {
  await page.goto('/game/sun-runner');
  await expect(page.getByRole('dialog', { name: /Sun Runner/ })).toBeVisible();
  await page.getByTestId('howto-play').click();
  await expect(page.getByTestId('howto-play')).toHaveCount(0);
  await page.reload();
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('howto-play')).toHaveCount(0);
});

test('die -> revive with Sun -> run out -> redeem a key -> revive again', async ({ page }) => {
  await page.goto('/game/sun-runner');
  const frame = await gameFrame(page);
  // 进游戏自动游客登录，新账号送 5,000 Sun，正好够复活一次
  await expect.poll(() => balance(page)).toBe(5000);
  await playUntilRevivePanel(page, frame);

  await tapRevive(page, frame);
  await expect(page.getByTestId('spend-modal')).toContainText('5,000');

  // 先取消：不扣费，游戏仍停在复活面板
  await page.getByTestId('spend-cancel').click();
  expect(await balance(page)).toBe(5000);
  expect((await gameState(frame)).state).toBe('dead');

  await page.waitForTimeout(400);
  await tapRevive(page, frame);
  await page.getByTestId('spend-confirm').click();
  await expect.poll(() => balance(page)).toBe(0);
  await expect.poll(() => gameState(frame)).toEqual({ state: 'running', revives: 1 });

  // 第二次死亡：余额不足 → 游客先被挡住要求注册（lib/guest-gate.ts）→ 点"我有 Key"
  // → 引导兑换 Key → 回到确认弹窗 → 复活
  await waitRevivePanel(frame);
  await tapRevive(page, frame);
  await expect(page.getByTestId('guest-gate')).toHaveAttribute('data-mode', 'sun');
  await page.getByTestId('guest-gate-redeem').click();
  await expect(page.getByTestId('redeem-need')).toBeVisible();
  await page.getByTestId('redeem-input').fill('NOT-A-KEY');
  await page.getByTestId('redeem-submit').click();
  await expect(page.getByTestId('redeem-error')).toBeVisible();
  await page.getByTestId('redeem-input').fill('KH100-AAAG');
  await page.getByTestId('redeem-submit').click();
  await expect(page.getByTestId('redeem-ok')).toBeVisible();
  await page.getByTestId('redeem-close').click();

  await expect(page.getByTestId('spend-modal')).toBeVisible();
  await page.getByTestId('spend-confirm').click();
  await expect.poll(() => balance(page)).toBe(95_000);
  await expect.poll(() => gameState(frame)).toEqual({ state: 'running', revives: 2 });
});

test('lobby music starts after first tap, follows mute, stops on game page', async ({ page }) => {
  const has = await page.request.get('/audio/lobby.mp3');
  test.skip(!has.ok(), 'lobby music not in this build (content/art/music missing)');
  const playing = () =>
    page.evaluate(() =>
      (window as unknown as { __lobbyMusicPlaying: () => boolean }).__lobbyMusicPlaying(),
    );
  await page.goto('/');
  await page.waitForFunction(() => '__lobbyMusicPlaying' in window);
  expect(await playing()).toBe(false);
  await page.getByTestId('mute-toggle').locator('visible=true').click(); // 第一次点击：解锁并关掉音乐
  expect(await playing()).toBe(false);
  await page.getByTestId('mute-toggle').locator('visible=true').click();
  await expect.poll(playing).toBe(true);
  await page.getByTestId('mute-toggle').locator('visible=true').click();
  await expect.poll(playing).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem('khelo:music-off'))).toBe('true');
  await page.getByTestId('mute-toggle').locator('visible=true').click();
  await expect.poll(playing).toBe(true);
  await page.locator('a[href="/game/sun-runner"]').first().click();
  await page.waitForURL('**/game/sun-runner');
  await expect.poll(playing).toBe(false);
});

test('first-party game page lists Sun items with prices', async ({ page }, info) => {
  await page.goto('/game/sun-runner');
  const strip = page.getByTestId('sun-items');
  // 手机上游戏下面的内容不显示，但仍在页面里
  if (info.project.name === 'mobile') await expect(strip).toBeHidden();
  else await expect(strip).toBeVisible();
  await expect(strip).toContainText('Revive');
  await expect(strip).toContainText('5,000');
});

test('top-ups are closed by default: no recharge entry, only Game Key redemption', async ({
  page,
}) => {
  await page.goto('/recharge');
  await expect(page.locator('#redeem')).toBeVisible();
  await expect(page.getByTestId('recharge-tier')).toHaveCount(0);
  await expect(page.locator('a[href="/recharge"]')).toHaveCount(0);
});

test('profile page has a back bar on top (phones and the installed app have no browser back button)', async ({
  page,
}) => {
  await page.goto('/');
  await page.goto('/profile');
  await expect(page.getByTestId('page-close')).toBeVisible();
  await page.getByTestId('page-back').click();
  await expect(page).toHaveURL(/\/$/);
});
