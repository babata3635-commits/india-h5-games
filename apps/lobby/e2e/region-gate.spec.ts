import { expect, test, type Page } from '@playwright/test';

/**
 * 按国家限制访问的提示页（components/RegionGate.tsx）。真正的限制在 sun-api（test/access.test.ts），
 * 这里用拦截请求模拟“名单外国家的访客”，不改共用的 sun-api 设置。
 */
const API = process.env.SUN_API_E2E ?? '';
test.skip(!API, '需要 SUN_API_E2E 指向一个运行中的 sun-api');

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };

async function open(page: Page, path: string, access: object | number, lang = 'en') {
  await page.addInitScript((l) => localStorage.setItem('k24_lang', l), lang);
  await page.route('**/v1/access', (route) =>
    typeof access === 'number'
      ? route.fulfill({ status: access, headers: CORS, json: { error: 'INTERNAL' } })
      : route.fulfill({ headers: CORS, json: access }),
  );
  await page.goto(path);
}
const blocked = { allowed: false, reason: 'blocked', country: 'JP', ip: '198.51.100.9' };

test('名单外国家的访客看到“本地区不可用”，并能看到自己的 IP', async ({ page }) => {
  await open(page, '/', blocked);
  const gate = page.getByTestId('region-gate');
  await expect(gate).toBeVisible();
  await expect(gate).toContainText('Not available in your region');
  await expect(page.getByTestId('region-gate-ip')).toHaveText('IP 198.51.100.9 · JP');
  // 盖住整页，下面的内容点不到
  const box = await gate.boundingBox();
  const vp = page.viewportSize()!;
  expect(box!.width).toBeGreaterThanOrEqual(vp.width);
  expect(box!.height).toBeGreaterThanOrEqual(vp.height);
});

test('印地语界面显示印地语', async ({ page }) => {
  await open(page, '/', blocked, 'hi');
  await expect(page.getByTestId('region-gate')).toContainText('आपके क्षेत्र में उपलब्ध नहीं');
});

test('放行的访客、查询失败时都不挡', async ({ page }) => {
  await open(page, '/', { allowed: true, reason: 'country', country: 'IN', ip: '203.0.113.7' });
  await page.waitForResponse('**/v1/access');
  await expect(page.getByTestId('region-gate')).toHaveCount(0);
  await page.unroute('**/v1/access');
  await open(page, '/', 500);
  await page.waitForResponse('**/v1/access');
  await expect(page.getByTestId('region-gate')).toHaveCount(0);
});

test('条款和隐私政策页不挡', async ({ page }) => {
  await open(page, '/terms', blocked);
  await page.waitForResponse('**/v1/access');
  await expect(page.getByTestId('region-gate')).toHaveCount(0);
});

test('搜索引擎抓取看到的是正常页面', async ({ browser }) => {
  const ctx = await browser.newContext({
    userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  });
  const page = await ctx.newPage();
  await open(page, '/', blocked);
  await expect(page.locator('h1, h2').first()).toBeVisible();
  await expect(page.getByTestId('region-gate')).toHaveCount(0);
  await ctx.close();
});
