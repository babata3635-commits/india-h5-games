import { expect, test, type Page } from '@playwright/test';

/** 手机返回键：有弹窗时只关最上面一层，没有弹窗时照旧退回上一页（lib/back-close.ts）。两种钱包的构建都能跑。 */
const login = (page: Page) => page.getByRole('button', { name: /Login \/ Sign Up/ }).first();
const authDialog = (page: Page) => page.getByRole('dialog').filter({ has: page.locator('input') });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('k24_lang', 'en'));
});

test('back closes the popup and stays on the page; the next back leaves', async ({ page }) => {
  await page.goto('/terms');
  await page.goto('/profile');
  await login(page).click();
  await expect(authDialog(page)).toBeVisible();
  await page.goBack();
  await expect(authDialog(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/profile$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/terms$/);
});

test('after closing with the × button, one back still leaves the page', async ({ page }) => {
  await page.goto('/terms');
  await page.goto('/profile');
  for (let i = 0; i < 3; i++) {
    await login(page).click();
    await expect(authDialog(page)).toBeVisible();
    await authDialog(page).getByRole('button', { name: 'Close' }).click();
    await expect(authDialog(page)).toHaveCount(0);
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/terms$/);
});

test('a link inside a popup still navigates, and back returns to the page without the popup', async ({
  page,
}) => {
  await page.goto('/profile');
  await login(page).click();
  await authDialog(page).getByRole('link', { name: 'Terms of Service' }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(authDialog(page)).toHaveCount(0);
});

test('on a game page back closes How to play and keeps the same game running', async ({ page }) => {
  await page.goto('/terms');
  await page.goto('/game/diya');
  const howto = page.getByTestId('howto-play');
  await expect(howto).toBeVisible();
  const frame = page.locator('iframe[src*="/games/diya/"]');
  await frame.evaluate((el) => el.setAttribute('data-same', '1'));
  await page.goBack();
  await expect(howto).toHaveCount(0);
  await expect(page).toHaveURL(/\/game\/diya$/);
  await expect(page.locator('iframe[data-same="1"]')).toHaveCount(1);
  await page.goBack();
  await expect(page).toHaveURL(/\/terms$/);
});
