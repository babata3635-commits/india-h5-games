import { expect, test, type Page } from '@playwright/test';
import { dismissHowTo } from './helpers';

// 过关面板上的注册好礼按钮（components/SignupBadge.tsx，后台「运营设置」）。配置用拦截请求模拟。
const API = process.env.SUN_API_E2E ?? '';
test.skip(!API, '需要 SUN_API_E2E 指向一个运行中的 sun-api');

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const BADGE = {
  enabled: true,
  every: 2,
  look: 'rotate',
  textHl: 'Gift pao!',
  textEn: 'Get a gift!',
  textHi: 'गिफ्ट पाएं!',
};

async function openJod(page: Page, o: { badge?: object; register?: number } = {}) {
  await page.route('**/v1/promo', (r) =>
    r.fulfill({
      headers: CORS,
      json: {
        bonus: { guestStart: 0, register: o.register ?? 50000 },
        ads: { enabled: false },
        hype: { enabled: false },
        signupBadge: o.badge ?? BADGE,
      },
    }),
  );
  const promo = page.waitForResponse('**/v1/promo');
  await page.goto('/game/jod');
  await promo;
  await dismissHowTo(page);
  await page
    .frameLocator('[data-testid=game-frame]')
    .locator('canvas')
    .first()
    .waitFor({ timeout: 60_000 });
  const f = page.frames().find((x) => x.url().includes('/games/jod/'))!;
  const send = (type: string, payload: object) =>
    f.evaluate((m) => window.parent.postMessage(m, '*'), {
      type: `khelo24:${type}`,
      v: 1,
      payload,
    });
  /** 打完一关：报结果，面板出来报位置 */
  const finish = async (level: number, won = true) => {
    await send('corner', {});
    await send('gameOver', { level, score: 10, cleared: won ? level : level - 1, won });
    await send('corner', { x: 0.82, y: 0.3, size: 0.12, under: { x: 0.5, y: 0.7 } });
  };
  return { finish, send };
}

test('游客过第 2、4 关时出现，第 1、3 关和失败时不出现，不再弹整屏注册提示', async ({ page }) => {
  const { finish, send } = await openJod(page);
  const badge = page.getByTestId('signup-badge');
  await finish(1);
  await expect(page.getByTestId('game-frame')).toHaveCount(1);
  await expect(badge).toHaveCount(0);
  await finish(2, false);
  await expect(badge).toHaveCount(0);

  await finish(2);
  await expect(badge).toBeVisible();
  await expect(badge).toHaveAttribute('data-look', 'gift');
  await expect(badge).toContainText('Get a gift!');
  await expect(badge).toContainText('+50,000 Sun');
  await expect(page.getByTestId('guest-gate')).toHaveCount(0);
  const frame = (await page.getByTestId('game-frame').boundingBox())!;
  await expect
    .poll(async () => {
      const b = (await badge.boundingBox())!;
      return Math.abs((b.y + b.height / 2 - frame.y) / frame.height - 0.7) < 0.01;
    })
    .toBe(true);

  // 面板关了就收起；第 3 关没有；第 4 关换下一种样式
  await send('corner', {});
  await expect(badge).toHaveCount(0);
  await finish(3);
  await expect(badge).toHaveCount(0);
  await finish(4);
  await expect(badge).toHaveAttribute('data-look', 'neon');

  // 点了先出注册说明（有金额和一键注册），不直接建号；关掉回到面板，按钮还在
  await badge.click({ force: true }); // 按钮一直在动，不等它停
  await expect(page.getByTestId('guest-gate')).toContainText('50,000');
  await expect(page.getByTestId('guest-gate-quick')).toBeVisible();
  await expect(badge).toHaveCount(0);
  await page.getByTestId('guest-gate-skip').click();
  await expect(badge).toBeVisible();
});

test('后台关着：没有按钮，过第 2 关照旧弹整屏注册提示', async ({ page }) => {
  const { finish } = await openJod(page, { badge: { enabled: false } });
  await finish(2);
  await expect(page.getByTestId('guest-gate')).toBeVisible();
  await expect(page.getByTestId('signup-badge')).toHaveCount(0);
});

test('注册奖励是 0：不说"有好礼"，照旧弹整屏注册提示', async ({ page }) => {
  const { finish } = await openJod(page, { register: 0 });
  await finish(2);
  await expect(page.getByTestId('guest-gate')).toBeVisible();
  await expect(page.getByTestId('signup-badge')).toHaveCount(0);
});
