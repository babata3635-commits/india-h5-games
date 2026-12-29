import { expect, test, type Page } from '@playwright/test';

/** 会自己弹出来的窗口（后台「运营设置 → 自动弹窗」）：默认全关，开了哪个弹哪个。 */
const API = process.env.SUN_API_E2E ?? '';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };

async function promo(page: Page, popups?: { howto: boolean; guestGate: boolean }) {
  await page.route('**/v1/promo', (r) =>
    r.fulfill({
      headers: CORS,
      json: { bonus: { guestStart: 0, register: 0 }, ads: { enabled: false }, popups },
    }),
  );
}
const seen = (page: Page) => page.evaluate(() => localStorage.getItem('k24_howto_seen') ?? '');
/** 和游戏里 SunSDK 发的消息一样：过了第 level 关 */
async function clear(page: Page, slug: string, level: number) {
  await page
    .frameLocator('[data-testid=game-frame]')
    .locator('canvas')
    .first()
    .waitFor({ timeout: 60_000 });
  const f = page.frames().find((x) => x.url().includes(`/games/${slug}/`))!;
  await f.evaluate(
    (n) =>
      window.parent.postMessage(
        { type: 'khelo24:gameOver', v: 1, payload: { level: n, score: 80, cleared: n } },
        '*',
      ),
    level,
  );
}

test('默认：第一次进游戏不弹玩法说明，过第 2 关不弹注册提示，自己点还能看说明', async ({
  page,
}, info) => {
  await page.goto('/game/jod');
  await expect.poll(() => seen(page)).toContain('jod'); // 漏斗从这里起算
  await clear(page, 'jod', 2);
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('howto-play')).toHaveCount(0);
  await expect(page.getByTestId('guest-gate')).toHaveCount(0);
  // 用道具要先注册这条不变，所以照样记下已经过了第 2 关
  expect(await page.evaluate(() => localStorage.getItem('k24_guest_gate:jod'))).toBe('1');
  if (info.project.name === 'mobile') return; // 手机端没有这个按钮
  await page.getByTestId('exit-fullscreen').click();
  await page.getByRole('button', { name: /How to play/i }).click();
  await expect(page.getByTestId('howto-play')).toBeVisible();
});

test.describe('后台开了', () => {
  test.skip(!API, '需要 SUN_API_E2E 指向一个运行中的 sun-api');

  test('玩法说明：第一次弹，返回键只关说明、游戏不重开，再进不弹；投流游戏不弹', async ({
    page,
  }) => {
    await promo(page, { howto: true, guestGate: false });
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
    await page.reload();
    await page.waitForTimeout(1500);
    await expect(howto).toHaveCount(0);
    await page.goto('/game/jet');
    await expect.poll(() => seen(page)).toContain('jet');
    await expect(howto).toHaveCount(0);
  });

  // 12-29 起竞猜游戏暂时下架（data/retired.json 的 paused），恢复后去掉 skip
  test.skip('竞猜游戏：18+ 确认并在玩法说明里，点一次就行，下一款不再问', async ({ page }) => {
    await promo(page, { howto: true, guestGate: false });
    await page.goto('/game/hilo');
    await expect(page.getByTestId('howto-gate')).toContainText('18+');
    await expect(page.getByTestId('howto-play')).toContainText('18+');
    await page.getByTestId('howto-play').click();
    await expect
      .poll(() =>
        page.evaluate(() =>
          Object.keys(localStorage).some(
            (k) => k.endsWith(':khelo:wager-ok-lobby') && localStorage.getItem(k) === '18',
          ),
        ),
      )
      .toBe(true);
    await page.goto('/game/mines');
    await expect(page.getByTestId('howto-play')).toBeVisible();
    await expect(page.getByTestId('howto-gate')).toHaveCount(0);
  });

  test('游客注册提示：过第 2 关弹', async ({ page }) => {
    await promo(page, { howto: false, guestGate: true });
    await page.goto('/game/jod');
    await clear(page, 'jod', 2);
    await expect(page.getByTestId('guest-gate')).toBeVisible();
  });
});
