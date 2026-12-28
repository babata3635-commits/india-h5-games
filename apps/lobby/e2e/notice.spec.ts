import { expect, test, type Page } from '@playwright/test';
import { dismissHowTo, gameFrame } from './helpers';

/**
 * 首页通知条：系统通知和人气通知共用一排（lib/notice.ts、components/NoticeBar.tsx）。
 * 配置用拦截请求模拟，不改共用的 sun-api 设置；保存和校验在 services/sun-api/test/notice.test.ts。
 */
const API = process.env.SUN_API_E2E ?? '';
test.skip(!API, '需要 SUN_API_E2E 指向一个运行中的 sun-api');

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==',
  'base64',
);
const text = { cutIn: false, textHi: '', holdSec: 10, popup: null };
const popup = {
  titleEn: '',
  titleHi: '',
  bodyEn: '',
  bodyHi: '',
  imageEn: '',
  imageHi: '',
  link: '',
};
const A = { ...text, id: 'a', textEn: 'Notice A' };
const B = { ...text, id: 'b', textEn: 'Notice B' };

/** 一轮的起点：间隔 60 秒 + 停留 10 秒 = 70 秒，两条是 140 秒 */
const ROUND = 140_000 * 12_700_000;

async function open(
  page: Page,
  o: { hype: boolean; items?: object[]; at?: number; lang?: string; noticeStatus?: number },
) {
  await page.clock.install({ time: ROUND + (o.at ?? 0) });
  await page.addInitScript((l) => localStorage.setItem('k24_lang', l), o.lang ?? 'en');
  const hype = o.hype
    ? { enabled: true, onlineMin: 200, onlineMax: 500, perGame: true, ticker: true }
    : { enabled: true, onlineMin: 200, onlineMax: 500, perGame: true, ticker: false };
  await page.route('**/v1/promo', (r) =>
    r.fulfill({
      headers: CORS,
      json: { bonus: { guestStart: 0, register: 0 }, ads: { enabled: false }, hype },
    }),
  );
  await page.route('**/v1/notice', (r) =>
    r.fulfill({
      status: o.noticeStatus ?? 200,
      headers: CORS,
      json: {
        home: o.items ? { enabled: true, intervalSec: 60, items: o.items } : { enabled: false },
        site: { enabled: false },
      },
    }),
  );
  await page.goto('/');
  await expect(page.getByTestId('hype-online')).toContainText(/\d/);
}
const bar = (page: Page) => page.getByTestId('notice-bar');
const ticker = (page: Page) => page.getByTestId('hype-ticker');

test('both on: a notice cuts in after the interval, then the activity line returns', async ({
  page,
}) => {
  await open(page, { hype: true, items: [A, B], at: 20_000 });
  await expect(ticker(page)).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  const nav = page.locator('nav#games');
  const y = (await nav.boundingBox())!.y;
  await page.clock.runFor(43_000);
  await expect(bar(page)).toContainText('Notice A');
  await expect(ticker(page)).toBeHidden();
  expect((await nav.boundingBox())!.y).toBeCloseTo(y, 0); // 换来换去，下面的内容不动
  await page.clock.runFor(12_000);
  await expect(bar(page)).toHaveCount(0);
  await expect(ticker(page)).toBeVisible();
  await page.clock.runFor(60_000);
  await expect(bar(page)).toContainText('Notice B');
});

test('only system notices: one after another with no gap', async ({ page }) => {
  await open(page, { hype: false, items: [A, B] });
  await expect(ticker(page)).toHaveCount(0);
  const shown: string[] = [];
  for (let i = 0; i < 4; i++) {
    shown.push((await bar(page).innerText()).trim());
    await page.clock.runFor(10_000);
  }
  expect(new Set(shown)).toEqual(new Set(['Notice A', 'Notice B']));
  expect(shown[0]).toBe(shown[2]);
});

test('only activity, or both off', async ({ page }) => {
  await open(page, { hype: true });
  await expect(ticker(page)).toBeVisible();
  await page.clock.runFor(150_000);
  await expect(ticker(page)).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  await page.unroute('**/v1/promo');
  await page.route('**/v1/promo', (r) =>
    r.fulfill({
      headers: CORS,
      json: {
        bonus: { guestStart: 0, register: 0 },
        ads: { enabled: false },
        hype: { enabled: false },
      },
    }),
  );
  await page.reload();
  await expect(page.getByTestId('hype-online')).toContainText('Live');
  await expect(ticker(page)).toHaveCount(0);
  await expect(bar(page)).toHaveCount(0);
});

test('cut-in notice shows right away, once per visit', async ({ page }) => {
  await open(page, { hype: true, items: [{ ...A, cutIn: true }], at: 5_000 });
  await expect(bar(page)).toContainText('Notice A');
  await page.clock.runFor(13_000);
  await expect(bar(page)).toHaveCount(0);
  await page.reload();
  await expect(ticker(page)).toBeVisible();
  await page.clock.runFor(3_000);
  await expect(bar(page)).toHaveCount(0);
});

test('popup: text and link, stays open while the bar moves on, back button closes it', async ({
  page,
}) => {
  const rich = {
    ...A,
    popup: { ...popup, titleEn: 'Big news', bodyEn: 'Line 1\nLine 2', link: 'https://sunqq.app/' },
  };
  await open(page, { hype: true, items: [rich], at: 62_000 });
  await bar(page).click();
  const modal = page.getByTestId('notice-modal');
  await expect(modal).toContainText('Big news');
  await expect(modal).toContainText('Line 2');
  await expect(page.getByTestId('notice-link')).toHaveAttribute('href', 'https://sunqq.app/');
  await page.clock.runFor(15_000);
  await expect(bar(page)).toHaveCount(0);
  await expect(modal).toBeVisible();
  await page.goBack();
  await expect(modal).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);
});

test('popup image; a broken image falls back to the notice text', async ({ page }) => {
  await page.route('https://img.test/ok.png', (r) =>
    r.fulfill({ contentType: 'image/png', body: PNG }),
  );
  await page.route('https://img.test/bad.png', (r) => r.fulfill({ status: 404 }));
  const img = (f: string) => ({ ...popup, imageEn: `https://img.test/${f}.png` });
  await open(page, {
    hype: false,
    items: [
      { ...A, holdSec: 70, popup: img('ok') },
      { ...B, holdSec: 70, popup: img('bad') },
    ],
  });
  await expect(bar(page)).toContainText('Notice A');
  await bar(page).click();
  await expect(page.getByTestId('notice-image')).toBeVisible();
  await page.getByTestId('notice-close').click();
  await expect(page.getByTestId('notice-modal')).toHaveCount(0);
  await page.clock.runFor(71_000);
  await expect(bar(page)).toContainText('Notice B');
  await bar(page).click();
  await expect(page.getByTestId('notice-modal')).toContainText('Notice B');
  await expect(page.getByTestId('notice-image')).toHaveCount(0);
});

test('Hindi text, and a long notice keeps the page within the screen', async ({
  page,
  isMobile,
}) => {
  await open(page, {
    hype: false,
    lang: 'hi',
    items: [{ ...A, textHi: 'सर्वर रखरखाव की सूचना '.repeat(8).trim() }],
  });
  await expect(bar(page)).toContainText('सर्वर रखरखाव');
  // 手机上一排放不下，来回滚动；电脑上放得下就不动
  await expect(page.locator('.notice-slide')).toHaveCount(isMobile ? 1 : 0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
});

test('notice service down: the home page and the activity line still work', async ({ page }) => {
  await open(page, { hype: true, items: [A], at: 62_000, noticeStatus: 500 });
  await expect(ticker(page)).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  await expect(page.getByTestId('top5')).toBeVisible();
});

/** 全站通知：只开它，间隔 0 = 不停地放 */
async function siteOnly(page: Page, items: object[], intervalSec = 0) {
  await page.addInitScript(() => localStorage.setItem('k24_lang', 'en'));
  await page.route('**/v1/notice', (r) =>
    r.fulfill({
      headers: CORS,
      json: { home: { enabled: false }, site: { enabled: true, intervalSec, items } },
    }),
  );
}
const site = (page: Page) => page.getByTestId('site-notice');
const S = { ...text, id: 's', textEn: 'Site notice', holdSec: 20 };

test('site notice moves right to left under the header on normal pages and cannot be tapped', async ({
  page,
}) => {
  await siteOnly(page, [S]);
  await page.goto('/terms');
  await expect(site(page)).toHaveCount(1);
  const x = () => page.locator('.site-notice-text').evaluate((e) => e.getBoundingClientRect().x);
  const x1 = await x();
  await page.waitForTimeout(600);
  expect(await x()).toBeLessThan(x1);
  const h = (await page.locator('header').first().boundingBox())!;
  const bar = (await site(page).boundingBox())!;
  expect(bar.y).toBeGreaterThanOrEqual(h.y + h.height - 1);
  const hit = await page.evaluate(
    ([px, py]) => !!document.elementFromPoint(px!, py!)?.closest('[data-testid="site-notice"]'),
    [bar.x + bar.width / 2, bar.y + bar.height / 2],
  );
  expect(hit).toBe(false);
});

test('site notice in a game: does not resize the game or take taps; in full screen it moves to the exit bar', async ({
  page,
}) => {
  await siteOnly(page, [S]);
  await page.goto('/game/sun-runner');
  await dismissHowTo(page);
  await gameFrame(page);
  const frame = page.getByTestId('game-frame');
  await page.getByTestId('exit-fullscreen').click(); // 进来默认全屏
  await page.evaluate(() => window.scrollTo(0, 0)); // 点掉指引时页面可能滚下去了
  await expect(site(page)).toHaveCount(1);
  const f = (await frame.boundingBox())!;
  const s = (await site(page).boundingBox())!;
  expect(Math.abs(s.y - f.y)).toBeLessThanOrEqual(1);
  // 点通知所在的位置，点到的是游戏
  expect(
    await page.evaluate(
      ([px, py]) => document.elementFromPoint(px!, py!)?.tagName,
      [s.x + s.width / 2, s.y + 10],
    ),
  ).toBe('IFRAME');
  await page.evaluate(() => {
    // 用页面内铺满（和 iPhone 一样），两种视口都能测
    Object.defineProperty(document, 'fullscreenEnabled', { value: false });
  });
  await page
    .getByTestId('stage-fullscreen')
    .or(page.getByTestId('ad-side-left-close'))
    .locator('visible=true')
    .first()
    .click();
  const exit = page.getByTestId('exit-fullscreen');
  await expect(exit).toBeVisible();
  await expect(site(page)).toHaveCount(1);
  const s2 = (await site(page).boundingBox())!;
  const f2 = (await frame.boundingBox())!;
  const e = (await exit.boundingBox())!;
  expect(s2.y + s2.height).toBeLessThanOrEqual(f2.y + 0.5); // 不盖住游戏
  expect(s2.x + s2.width).toBeLessThanOrEqual(e.x + 0.5); // 不碰退出按钮
  await exit.click();
  await expect(exit).toHaveCount(0);
});

test('site notice waits for its interval', async ({ page }) => {
  await page.clock.install({ time: 320_000 * 5_000_000 });
  await siteOnly(page, [S], 300);
  await page.goto('/terms');
  await page.clock.runFor(5_000);
  await expect(site(page)).toHaveCount(0);
  await page.clock.runFor(296_000);
  await expect(site(page)).toHaveCount(1);
  await page.clock.runFor(21_000);
  await expect(site(page)).toHaveCount(0);
});
