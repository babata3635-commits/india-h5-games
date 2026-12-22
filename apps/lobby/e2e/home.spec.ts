import { expect, test } from '@playwright/test';

/** 首页布局：轮播、自研精品、Top 5、分类。 */
test.skip(!!process.env.SUN_API_E2E, '首页布局与钱包模式无关，只在本地钱包构建上跑一次');

test('home shows first-party games with real artwork in hero, originals and top 5', async ({
  page,
}) => {
  await page.goto('/');
  const hero = page.locator('.k24-hero');
  await expect(hero.locator('[data-slide="bazaar"] a[href="/game/bazaar"]')).toBeAttached();
  // 12-22 用户定：轮播去掉 Goti Raja、Qila Guard、Bagh Bachao、Chakka Champs、Sun Runner（网格里还在）
  for (const slug of ['goti', 'qila', 'bagh', 'chakka', 'sun-runner'])
    await expect(hero.locator(`[data-slide="${slug}"]`)).toHaveCount(0);
  // 第一张横幅立即加载；后面的滑到才加载
  const banner = hero.locator('[data-slide] img').first();
  await expect
    .poll(() => banner.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);

  const cover = page.getByTestId('originals').locator('a[href="/game/sun-runner"] img');
  await expect(cover).toBeVisible();
  await expect
    .poll(() => cover.evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);

  await expect(page.getByTestId('top5').locator('a[href^="/game/"]')).toHaveCount(5);
  // 主推前三（用户 12-21 定）：Carrom Adda、Jugaad Jet、Laddu Jod
  const firstThree = await page
    .getByTestId('top5')
    .locator('a[href^="/game/"]')
    .evaluateAll((els) => els.slice(0, 3).map((a) => a.getAttribute('href')));
  expect(firstThree).toEqual(['/game/carrom', '/game/jet', '/game/jod']);
  await expect(hero.locator('[data-slide]').first()).toHaveAttribute('data-slide', 'carrom');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
});

test('category chips filter the catalog and search hides the hero', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Categories' })
    .getByRole('button', { name: 'Racing' })
    .click();
  await expect(page.getByTestId('originals')).toHaveCount(0);
  await expect(page.locator('main .game-card a[href="/game/sun-runner"]')).toHaveCount(0);
  await expect(page.locator('main .game-card').first()).toBeVisible();

  await page.goto('/?q=sun%20runner');
  await expect(page.locator('.k24-hero')).toHaveCount(0);
  await expect(page.locator('main a[href="/game/sun-runner"]').first()).toBeVisible();
});

test('the catalogue is originals only: no third-party games, retired games are gone', async ({
  page,
}) => {
  await page.goto('/');
  const top = page.getByTestId('top5').locator('a[href^="/game/"]');
  await expect(top).toHaveCount(5);
  for (const href of await top.evaluateAll((els) => els.map((e) => e.getAttribute('href')))) {
    expect(href).not.toMatch(/\/game\/gm-/);
  }
  await expect(page.getByTestId('originals').locator('a[href^="/game/gm-"]')).toHaveCount(0);
  await expect(page.getByTestId('external')).toHaveCount(0);
  await expect(page.locator('a[href^="/game/gm-"]')).toHaveCount(0);
  for (const slug of ['runner', 'cricket'])
    await expect(page.locator(`a[href="/game/${slug}"]`)).toHaveCount(0);
  // 旧网址跳回首页
  for (const slug of ['gm-96088', 'runner', 'cricket']) {
    await page.goto(`/game/${slug}`);
    await expect(page).toHaveURL(/\/$/);
  }
});
