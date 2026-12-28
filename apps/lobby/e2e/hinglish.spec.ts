import { expect, test } from '@playwright/test';
import { gameFrame } from './helpers';

// 新访客：没选过语言
test.use({ storageState: { cookies: [], origins: [] } });

const DEVANAGARI = /[\u0900-\u097f]/;

test('new visitors get Hinglish, in the first HTML and in the game', async ({ page, request }) => {
  const html = await (await request.get('/')).text();
  expect(html).toContain('Abhi khelo');
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi-Latn');
  // 界面上除了"切到印地语"的选项，没有天城文
  const text = await page.locator('main').innerText();
  expect(text).not.toMatch(DEVANAGARI);

  await page.goto('/game/jet');
  await gameFrame(page);
  await expect(page.getByTestId('game-frame')).toHaveAttribute('src', /[?&]lang=hl(&|$)/);
  await expect(page.getByTestId('exit-fullscreen')).toBeVisible();
});

test('a language picked before is kept; /hi stays Hindi', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('k24_lang', 'en'));
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('main')).toContainText('Play now');
  await page.evaluate(() => localStorage.removeItem('k24_lang'));
  await page.goto('/hi');
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
});
