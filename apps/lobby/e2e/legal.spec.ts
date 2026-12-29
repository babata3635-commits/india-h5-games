import { expect, test } from '@playwright/test';

// 服务条款 / 隐私政策页面能打开、能切印地语，页脚和登录弹窗里有入口
test('terms and privacy pages render in English and Hindi', async ({ page }) => {
  await page.goto('/terms');
  await expect(page.getByRole('heading', { level: 1, name: 'Terms of Service' })).toBeVisible();
  await expect(page.locator('#refunds')).toBeVisible();
  await expect(page.locator('#responsible')).toContainText('Sun cannot be turned back into money');

  await page.evaluate(() => localStorage.setItem('k24_lang', 'hi'));
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { level: 1, name: 'गोपनीयता नीति' })).toBeVisible();
  await expect(page.locator('#rights')).toBeVisible();
});

test('footer links to the legal pages', async ({ page }) => {
  await page.goto('/');
  const footer = page.locator('[data-site-footer]');
  await expect(footer.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute(
    'href',
    '/terms',
  );
  await expect(footer.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute(
    'href',
    '/privacy',
  );
  await footer.getByRole('link', { name: 'Privacy Policy' }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeVisible();
});
