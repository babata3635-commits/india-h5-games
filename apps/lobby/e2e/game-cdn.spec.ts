import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { gameFrame } from './helpers';

/**
 * 游戏文件走 CDN（docs/integration/game-cdn.md）。用同一台测试服务器的另一个地址 127.0.0.1 冒充 CDN：
 * 对浏览器来说和 localhost 不同源，模块、图片的跨域规则都会生效。
 */
test.skip(!!process.env.SUN_API_E2E, '和后端无关，只在本地钱包的构建里跑一遍');

const CDN = 'http://127.0.0.1:4173';

/** 让 /games/jet/index.html 变成开了 CDN 的样子 */
async function useCdn(page: Page) {
  const { rewriteIndexForCdn } = await import('../../../scripts/game-cdn.mjs');
  await page.route('**/games/jet/index.html*', async (route) => {
    const res = await route.fetch();
    await route.fulfill({
      response: res,
      body: rewriteIndexForCdn(await res.text(), CDN, 'jet'),
    });
  });
}

test('every built game can be switched to the cdn', async () => {
  const { rewriteIndexForCdn } = await import('../../../scripts/game-cdn.mjs');
  const dir = path.join(__dirname, '../public/games');
  const slugs = readdirSync(dir).filter((s) => existsSync(path.join(dir, s, 'index.html')));
  expect(slugs.length).toBeGreaterThan(10);
  for (const slug of slugs) {
    const html = readFileSync(path.join(dir, slug, 'index.html'), 'utf8');
    expect(rewriteIndexForCdn(html, CDN, slug), slug).toContain(`${CDN}/games/${slug}/`);
  }
});

const jetFiles = (urls: string[], origin: string) =>
  urls.filter((u) => u.startsWith(`${origin}/games/`) && !u.includes('/index.html'));

test('jet loads its engine, code and art from the cdn', async ({ page, baseURL }) => {
  await useCdn(page);
  await page.route(`${CDN}/**`, async (route) => {
    const res = await route.fetch();
    await route.fulfill({
      response: res,
      headers: { ...res.headers(), 'access-control-allow-origin': '*' },
    });
  });
  const urls: string[] = [];
  page.on('request', (r) => urls.push(r.url()));
  await page.goto('/game/jet');
  const frame = await gameFrame(page);
  expect(new URL(frame.url()).origin).toBe(baseURL);
  const viaCdn = jetFiles(urls, CDN).join('\n');
  expect(viaCdn).toMatch(/\/_shared\/phaser-/);
  expect(viaCdn).toMatch(/\/jet\/assets\/index-/);
  expect(viaCdn).toMatch(/\/jet\/assets\/jet-[\w-]+\.webp/);
  expect(jetFiles(urls, baseURL!)).toEqual([]);
});

test('jet falls back to our own line when the cdn is down', async ({ page }) => {
  await useCdn(page);
  await page.route(`${CDN}/**`, (route) => route.abort());
  await page.goto('/game/jet');
  await expect
    .poll(() => page.frames().some((f) => f.url().includes('nocdn=1')), { timeout: 30_000 })
    .toBe(true);
  const frame = await gameFrame(page);
  expect(frame.url()).toContain('nocdn=1');
});
