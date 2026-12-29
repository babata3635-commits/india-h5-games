import { expect, test, type Page } from '@playwright/test';
import { gameFrame } from './helpers';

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

async function mockPromo(
  page: Page,
  ads: Record<string, unknown>,
  banner?: Record<string, unknown>,
) {
  await page.route('**/v1/promo', (r) =>
    r.fulfill({
      headers: CORS,
      json: { bonus: { guestStart: 10000, register: 20000 }, ads, banner },
    }),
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
  await expect(page.getByTestId('coin-burst')).toContainText('10,000');
  await expect(page.getByTestId('header-balance')).toHaveAttribute('title', '10,000');
  expect(calls).toBe(1);
  await page.reload();
  await expect(page.getByTestId('game-frame')).toHaveCount(1);
  await page.waitForTimeout(1500);
  expect(calls).toBe(1); // 这台设备问过了，不再问
});

test('注册弹窗里直接写注册送多少 Sun（跟后台设置走）', async ({ page }) => {
  await mockPromo(page, { enabled: false });
  await page.goto('/');
  await page.getByRole('button', { name: 'Login / Sign Up' }).first().click();
  await expect(page.getByTestId('signup-bonus')).toContainText('20,000');
});

/** 当作这台设备已经玩完过一局（新玩家第一局前不弹广告） */
const playedOneRound = (page: Page) =>
  page.addInitScript(() => localStorage.setItem('k24_ad_rounds', '1'));

test('弹窗广告：新玩家第一局之前不弹，玩完一局后进游戏才弹', async ({ page }) => {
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
    code: '<b>AD</b>',
  });
  await page.goto('/game/sun-runner');
  await gameFrame(page);
  await page.waitForTimeout(2500);
  await expect(page.getByTestId('popup-ad')).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem('k24_ad_rounds', '1'));
  await page.reload();
  await gameFrame(page);
  await expect(page.getByTestId('popup-ad')).toBeVisible({ timeout: 10_000 });
});

test('弹窗广告：一局结束时，第一局不弹、第二局弹', async ({ page }) => {
  await mockPromo(page, {
    enabled: true,
    onEnterGame: false,
    onGameOver: true,
    showToRegistered: true,
    minIntervalSec: 600,
    maxPerDay: 5,
    closeAfterSec: 0,
    source: 'code',
    creatives: [],
    code: '<b>AD</b>',
  });
  await page.goto('/game/sun-runner');
  const frame = await gameFrame(page);
  // 直接替游戏发"一局结束"（协议见 docs/contracts/sdk-protocol.md）
  const over = () =>
    frame.evaluate(() =>
      window.parent.postMessage(
        { type: 'khelo24:gameOver', v: 1, payload: { level: 1, score: 10 } },
        '*',
      ),
    );
  const ad = page.getByTestId('popup-ad');
  await over();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('k24_ad_rounds'))).toBe('1');
  await page.waitForTimeout(2000);
  await expect(ad).toHaveCount(0);
  await over();
  await expect(ad).toBeVisible({ timeout: 10_000 });
});

test('弹窗广告：进游戏弹出，几秒后才能关，关掉后按间隔不再弹', async ({ page }) => {
  await playedOneRound(page);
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
  const ad = page.getByTestId('popup-ad');
  await expect(ad).toBeVisible({ timeout: 30_000 });
  // 点击先经过 sun-api 计数再跳商家链接（商家广告统计，见 lib/promo-stats.ts）
  await expect(ad.locator('a[href*="/v1/go?p=popup&c=a&"] img')).toBeVisible();
  await expect(page.getByTestId('popup-ad-close')).toBeDisabled();
  await expect(page.getByTestId('popup-ad-close')).toBeEnabled({ timeout: 5_000 });
  // 先按个没用的键：玩家没碰过的页面，浏览器的返回会跳过弹窗那一步、直接退出。不点关闭按钮，慢机器上它可能已经能点了
  await page.keyboard.press('a');
  await page.goBack(); // 能关了以后，手机返回键等于点关闭
  await expect(ad).toHaveCount(0);
  await expect(page).toHaveURL(/\/game\/sun-runner$/);
  await page.reload();
  await expect(page.getByTestId('game-frame')).toHaveCount(1);
  await page.waitForTimeout(2500);
  await expect(ad).toHaveCount(0);
});

test('第三方广告代码放在沙箱 iframe 里', async ({ page }) => {
  await playedOneRound(page);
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

test('挂屏广告：退出全屏后电脑端左侧放自家游戏；顶部小横幅先不放；手机端不用滑动、有返回主页键', async ({
  page,
}, info) => {
  await mockPromo(page, { enabled: false }); // 不带 banner = 默认（开着、没配图）
  await page.goto('/game/sun-runner');
  const mobile = info.project.name === 'mobile';
  const slot = page.getByTestId('ad-side-left');
  await expect(slot).toHaveCount(0); // 默认全屏：没有广告
  await page.getByTestId('exit-fullscreen').click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByTestId('stage-home')).toBeVisible();
  await expect(page.getByTestId('ad-banner')).toHaveCount(0);
  if (mobile) {
    // 游戏框整个在第一屏里
    const box = (await page.getByTestId('game-frame').boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
    await expect(slot).toBeHidden();
  } else {
    await expect(slot).toBeVisible();
    await expect(slot.locator('a[data-game]').first()).toHaveAttribute('href', /^\/game\//);
    await expect(slot.locator('a[data-game="sun-runner"]')).toHaveCount(0); // 不推当前这款
    // 右边是 6 个其他游戏卡片
    const more = page.getByTestId('more-games-panel');
    await expect(more).toBeVisible();
    await expect(more.locator('a[data-game]')).toHaveCount(6);
    await expect(more.locator('a[data-game="sun-runner"]')).toHaveCount(0);
    // 全屏时只剩游戏，广告和卡片都不显示
    await page.evaluate(() => document.getElementById('k24-stage')!.requestFullscreen());
    await expect(more).toBeHidden();
    await expect(slot).toBeHidden();
    await page.evaluate(() => document.exitFullscreen());
    await expect(more).toBeVisible();
  }
});

test('挂屏广告：后台配的图轮播；手机端去掉搜索、Theater 和全屏，电脑端保留；竞猜页也放', async ({
  page,
}, info) => {
  await page.route('https://ads.example.com/**', (r) =>
    r.fulfill({ contentType: 'image/png', body: PNG }),
  );
  const img = (id: string) => ({
    id,
    image: `https://ads.example.com/${id}.png`,
    link: `https://ads.example.com/${id}`,
    weight: 1,
    enabled: true,
  });
  await mockPromo(
    page,
    { enabled: false },
    {
      enabled: true,
      showToRegistered: true,
      rotateSec: 2,
      creatives: [img('b1'), img('b2')],
      side: [img('s1'), img('s2')],
    },
  );
  await page.goto('/game/sun-runner');
  const mobile = info.project.name === 'mobile';
  await page.getByTestId('exit-fullscreen').click();
  const slot = page.getByTestId('ad-side-left');
  await expect(page.getByTestId('ad-banner')).toHaveCount(0); // 顶部横幅先不放，后台配了图也不放
  if (!mobile) {
    await expect(slot).toBeVisible();
    // 点击先经过 sun-api 计数再跳商家链接（商家广告统计，见 lib/promo-stats.ts）
    await expect(slot.locator('a[href*="/v1/go?p=side&c="]').first()).toBeAttached();
    await expect(slot).toHaveAttribute('data-index', /[01]/);
    const before = await slot.getAttribute('data-index');
    await expect(slot).not.toHaveAttribute('data-index', before!, { timeout: 6_000 }); // 2 秒换一张
    await expect(slot.locator('a[href*="/v1/go?p=side&c=s1&"]')).toHaveCount(1);
  }
  await expect(page.getByLabel('Search games').locator('visible=true')).toHaveCount(mobile ? 0 : 1);
  await expect(page.getByRole('button', { name: /Theater/ })).toBeVisible({ visible: !mobile });
  // 全屏：电脑端是文字按钮；手机端右上角是图标按钮（改版第 12 条，取代原来的 ? 玩法说明）
  await expect(
    page.getByRole('button', { name: /Full screen/ }).locator('visible=true'),
  ).toHaveCount(1);
  await expect(page.getByTestId('stage-fullscreen')).toBeVisible({ visible: mobile });
  // 换一款再看一次（原来是竞猜游戏页 hilo，12-29 竞猜游戏暂时下架）
  await page.goto('/game/qila');
  await expect(page.locator('#k24-stage')).toBeVisible();
  await page.getByTestId('exit-fullscreen').click();
  await expect(page.getByTestId('stage-home')).toBeVisible();
  await expect(slot).toBeVisible({ visible: !mobile });
  if (!mobile)
    await expect(page.getByTestId('more-games-panel').locator('a[data-game]')).toHaveCount(6);
});

for (const ios of [false, true]) {
  test(`退出全屏再进（电脑端点广告的 X、手机端点全屏按钮）：游戏占满屏幕，不重载游戏、不重复记开局${ios ? '（模拟 iPhone Safari：没有元素全屏）' : ''}`, async ({
    page,
  }, info) => {
    if (ios)
      await page.addInitScript(() => {
        Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false });
        // @ts-expect-error iPhone Safari 上普通元素没有 requestFullscreen
        delete Element.prototype.requestFullscreen;
      });
    await mockPromo(page, { enabled: false });
    await page.goto('/game/sun-runner');
    const mobile = info.project.name === 'mobile';
    const slot = page.getByTestId('ad-side-left');
    await expect(page.locator('#k24-stage')).toHaveCSS('position', 'fixed'); // 进来就是全屏
    const frame = page.frameLocator('[data-testid=game-frame]');
    await expect(frame.locator('canvas').first()).toBeAttached({ timeout: 30_000 });
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('k24_games_started')))
      .toBe('1');
    // 给游戏页面打个记号：关广告后记号还在 = iframe 没被重新加载
    const iframe = page.getByTestId('game-frame');
    await iframe.evaluate((f: HTMLIFrameElement) => {
      (f.contentWindow as unknown as { __mark: number }).__mark = 42;
    });

    await page.getByTestId('exit-fullscreen').click();
    if (!mobile) await expect(slot).toBeVisible();
    await page.getByTestId(mobile ? 'stage-fullscreen' : 'ad-side-left-close').click();
    await expect(slot).toHaveCount(0);
    const stage = page.locator('#k24-stage');
    if (ios) {
      await expect(stage).toHaveCSS('position', 'fixed');
    } else {
      await expect
        .poll(() => page.evaluate(() => document.fullscreenElement?.id))
        .toBe('k24-stage');
    }
    const vp = page.viewportSize()!;
    const box = (await iframe.boundingBox())!;
    expect(box.height).toBeGreaterThan(vp.height * (mobile ? 0.8 : 0.75));
    expect(
      await iframe.evaluate(
        (f: HTMLIFrameElement) => (f.contentWindow as unknown as { __mark?: number }).__mark,
      ),
    ).toBe(42);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => localStorage.getItem('k24_games_started'))).toBe('1');

    // 点顶上的退出按钮退出全屏：广告不再回来，游戏还在
    if (ios) {
      await page.getByTestId('exit-fullscreen').click();
    } else {
      await page.evaluate(() => document.exitFullscreen());
    }
    await expect(stage).not.toHaveCSS('position', 'fixed');
    await expect(page.getByTestId('ad-banner')).toHaveCount(0);
    await expect(page.getByTestId('ad-side-left').locator('visible=true')).toHaveCount(0);
    expect(
      await iframe.evaluate(
        (f: HTMLIFrameElement) => (f.contentWindow as unknown as { __mark?: number }).__mark,
      ),
    ).toBe(42);
  });
}

test('商家像素：弹窗、竖幅每条广告的展示和点击只发到自己那个像素', async ({ page }, info) => {
  const hits: string[] = [];
  await page.context().route(/facebook\.com/, (r) => {
    const q = new URL(r.request().url()).searchParams;
    hits.push(`${q.get('id')} ${q.get('ev')}`);
    return r.fulfill({ status: 204 });
  });
  await page
    .context()
    .route('**/v1/go?*', (r) => r.fulfill({ contentType: 'text/html', body: 'ok' }));
  await page.route('https://ads.example.com/**', (r) =>
    r.fulfill({ contentType: 'image/png', body: PNG }),
  );
  const ad = (id: string, meta: string) => ({
    id,
    image: `https://ads.example.com/${id}.png`,
    link: `https://ads.example.com/${id}`,
    weight: 1,
    enabled: true,
    pixel: { meta, viewEvent: '', clickEvent: '', params: '', viewUrl: '', clickUrl: '' },
  });
  await playedOneRound(page);
  await mockPromo(
    page,
    {
      enabled: true,
      onEnterGame: true,
      onGameOver: false,
      showToRegistered: true,
      minIntervalSec: 600,
      maxPerDay: 5,
      closeAfterSec: 0,
      source: 'images',
      creatives: [ad('p1', '111111111111')],
      code: '',
    },
    {
      enabled: true,
      showToRegistered: true,
      rotateSec: 60,
      creatives: [],
      side: [ad('s1', '222222222222')],
    },
  );
  await page.goto('/game/sun-runner');
  const popup = page.getByTestId('popup-ad');
  await expect(popup).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => hits).toEqual(['111111111111 SunQQAdView']);
  await popup.locator('a').click();
  await expect.poll(() => hits.slice(1)).toEqual(['111111111111 SunQQAdClick']);
  if (info.project.name === 'mobile') return; // 竖幅只在电脑端放
  await page.bringToFront();
  await page.getByTestId('popup-ad-close').click();
  await page.getByTestId('exit-fullscreen').click();
  await expect.poll(() => hits.slice(2)).toEqual(['222222222222 SunQQAdView']);
  await page.getByTestId('ad-side-left').locator('a').click();
  await expect.poll(() => hits.slice(3)).toEqual(['222222222222 SunQQAdClick']);
});
