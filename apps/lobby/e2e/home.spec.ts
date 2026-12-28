import { expect, test } from '@playwright/test';
import { dismissHowTo } from './helpers';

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

test('revamp: no Key strip, play-reward bar or continue-playing on home; row arrows scroll', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByTestId('top5').locator('a[href^="/game/"]')).toHaveCount(5);
  await expect(page.getByTestId('sun-strip')).toHaveCount(0);
  await expect(page.getByText('Continue playing')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Redeem Key/ })).toHaveCount(0);
  // 横排：一开始在最左，左箭头隐藏；点右箭头往右翻
  const row = page.getByTestId('top5');
  const scroller = row.locator('.snap-x');
  await expect(row.getByTestId('row-prev')).toHaveCSS('opacity', '0');
  if (await scroller.evaluate((el) => el.scrollWidth > el.clientWidth + 4)) {
    await row.getByTestId('row-next').click();
    await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(50);
    await expect(row.getByTestId('row-prev')).toHaveCSS('opacity', '1');
  }
});

test('竞猜游戏第一次进：18+ 确认并在玩法说明里，点一次就行，下一款不再问', async ({ page }) => {
  await page.goto('/game/hilo');
  await expect(page.getByTestId('howto-gate')).toContainText('18+');
  await expect(page.getByTestId('howto-play')).toContainText('18+');
  await page.getByTestId('howto-play').click();
  const ok = () =>
    page.evaluate(() =>
      Object.keys(localStorage).some(
        (k) => k.endsWith(':khelo:wager-ok-lobby') && localStorage.getItem(k) === '18',
      ),
    );
  await expect.poll(ok).toBe(true);
  await page.goto('/game/mines');
  await expect(page.getByTestId('howto-play')).toBeVisible();
  await expect(page.getByTestId('howto-gate')).toHaveCount(0);
});

test('game page opens full screen on every device; leaving and coming back works', async ({
  page,
}, info) => {
  await page.goto('/game/bazaar');
  await dismissHowTo(page);
  const exit = page.getByTestId('exit-fullscreen');
  const filled = async () => {
    // 顶上一条窄的退出条，下面全是游戏，退出按钮不盖在游戏上
    const box = (await page.getByTestId('game-frame').boundingBox())!;
    const view = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    expect(Math.abs(box.width - view.w)).toBeLessThan(2);
    expect(Math.abs(box.y + box.height - view.h)).toBeLessThan(2);
    const e = (await exit.boundingBox())!;
    expect(e.y + e.height).toBeLessThanOrEqual(box.y + 1);
    expect(box.y).toBeLessThan(40);
  };
  await expect(exit).toBeVisible();
  await expect(page.getByTestId('fullscreen-tip')).toHaveCount(0);
  await filled();
  await exit.click();
  await expect(exit).toHaveCount(0);
  await expect(page.getByTestId('ad-banner')).toHaveCount(0); // 顶部小广告先不放
  if (info.project.name !== 'mobile') return;
  await expect(page.getByTestId('fullscreen-tip')).toBeVisible();
  await page.getByTestId('stage-fullscreen').click();
  await expect(page.getByTestId('fullscreen-tip')).toHaveCount(0);
  await expect(exit).toBeVisible();
  await filled();
  // 换一款游戏又是默认全屏
  await exit.click();
  await page.goto('/game/jet');
  await expect(exit).toBeVisible();
});

test('"More games" in the game menu: opens the list, close goes back, a cover opens that game', async ({
  page,
}) => {
  await page.goto('/game/jet');
  const sheet = page.getByTestId('more-games-sheet');
  const f = await (await page.getByTestId('game-frame').elementHandle())!.contentFrame();
  await f!.waitForFunction(
    () =>
      (
        window as unknown as { __game?: { scene: { isActive(k: string): boolean } } }
      ).__game?.scene.isActive('Menu'),
    undefined,
    { timeout: 60_000 },
  );
  // 真的点左上角那颗按钮：中心在 720 宽设计稿的 (130, 58) 附近
  const box = (await page.getByTestId('game-frame').boundingBox())!;
  const w = Math.min(box.width, (box.height * 9) / 16);
  const k = w / 720;
  await page.waitForTimeout(600);
  await page.mouse.click(box.x + (box.width - w) / 2 + 130 * k, box.y + 58 * k);
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('a[data-game="jet"]')).toHaveCount(0);
  expect(await sheet.locator('a[data-game]').count()).toBeGreaterThan(8);
  await page.getByTestId('more-games-close').click();
  await expect(sheet).toHaveCount(0);
  await page.mouse.click(box.x + (box.width - w) / 2 + 130 * k, box.y + 58 * k);
  await sheet.locator('a[data-game="bazaar"]').click();
  await expect(page).toHaveURL(/\/game\/bazaar$/);
  await expect(sheet).toHaveCount(0);
});

test('mobile home: install cloud tucks on scroll, opens steps, stays closed after dismissal', async ({
  page,
}, info) => {
  await page.goto('/');
  const cloud = page.getByTestId('install-cloud');
  if (info.project.name !== 'mobile') {
    await expect(page.getByTestId('top5')).toBeVisible();
    await expect(cloud).toBeHidden();
    return;
  }
  await expect(cloud).toBeVisible();
  // 往下滑缩回去，往回滑再出来
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect(cloud).toHaveClass(/k24-cloud-away/);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(cloud).not.toHaveClass(/k24-cloud-away/);
  // 没有浏览器安装弹窗时给步骤
  await page.evaluate(
    () => ((window as unknown as { __sunqqInstall: null }).__sunqqInstall = null),
  );
  await page.getByTestId('install-cloud-go').click();
  const guide = page.getByTestId('install-guide');
  await expect(guide.locator('li')).toHaveCount(3);
  await guide.getByRole('button').click();
  await expect(guide).toHaveCount(0);
  // 有安装弹窗时直接弹
  await page.evaluate(() => {
    const e = Object.assign(new Event('beforeinstallprompt'), {
      prompt: async () => void document.body.setAttribute('data-prompted', '1'),
    });
    window.dispatchEvent(e);
  });
  await page.getByTestId('install-cloud-go').click();
  await expect(page.locator('body')).toHaveAttribute('data-prompted', '1');
  await expect(guide).toHaveCount(0);
  // 关掉后刷新也不再出现
  await page.getByTestId('install-cloud-close').click();
  await expect(cloud).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('top5')).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(cloud).toHaveCount(0);
});

test('language menu opens above the rest of the header and switches to Hindi', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Language').locator('visible=true').click();
  // 手机上菜单会伸到第二行（阳光桶、余额）上面，被盖住就点不到
  await page.getByRole('button', { name: 'हिन्दी (Hindi)' }).click({ timeout: 5_000 });
  await expect(page).toHaveURL(/\/hi\/?$/);
  // 按钮固定显示 EN，切到印地语也不变（12-23 用户要求）
  await expect(page.getByLabel('Language').locator('visible=true')).toContainText('EN');
});

test('christmas decorations follow the switch and never move the layout', async ({ page }) => {
  // 各区块在整页里的位置和大小
  const layout = () =>
    page.evaluate(() =>
      ['header', '.k24-hero', '#games', '[data-testid=top5]', '[data-testid=originals]'].map(
        (s) => {
          const r = document.querySelector(s)!.getBoundingClientRect();
          return [s, r.left, r.top + window.scrollY, r.width, r.height].map((v) =>
            typeof v === 'number' ? Math.round(v) : v,
          );
        },
      ),
    );
  await page.goto('/?xmas=0');
  await expect(page.getByTestId('top5')).toBeVisible();
  await expect(page.getByTestId('xmas-lights')).toBeHidden();
  await expect(page.getByTestId('xmas-snow')).toBeHidden();
  const plain = await layout();

  await page.goto('/?xmas=1');
  await expect(page.getByTestId('xmas-lights')).toBeVisible();
  await expect.poll(layout).toEqual(plain);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
});
