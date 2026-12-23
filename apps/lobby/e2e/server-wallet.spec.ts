import { expect, test, type Page } from '@playwright/test';
// 顶栏余额显示缩写（K / L / Cr），完整数字在 title 里
import { gameFrame, gameState, playUntilRevivePanel, tapRevive } from './helpers';

/**
 * 服务端钱包冒烟：大厅用 NEXT_PUBLIC_SUN_API 构建，对着一个真的 sun-api 跑。
 *
 *   cd services/sun-api && pnpm db:migrate:local && pnpm dev        # ALLOWED_ORIGINS 里要有 http://localhost:4173
 *   NEXT_PUBLIC_SUN_API=http://127.0.0.1:8787 pnpm build            # 仓库根目录
 *   SUN_API_E2E=http://127.0.0.1:8787 pnpm --filter @khelo/lobby e2e
 */
const API = process.env.SUN_API_E2E ?? '';
const ADMIN = process.env.SUN_ADMIN_TOKEN ?? 'dev-admin-token-change-me-012345';
test.skip(!API, '需要 SUN_API_E2E 指向一个运行中的 sun-api');

async function newKey(amount = 100_000): Promise<string> {
  const res = await fetch(`${API}/v1/admin/keys/batch`, {
    method: 'POST',
    headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ count: 1, amount, source: 'lobby-e2e' }),
  });
  if (!res.ok) throw new Error(`admin keys/batch failed: ${res.status}`);
  return ((await res.json()) as { keys: string[] }).keys[0]!;
}

/** 页头显示的余额。 */
const shown = (page: Page) => page.getByTestId('header-balance');

test('server wallet: redeem, spend in game, and the browser cannot change the balance', async ({
  page,
}) => {
  const key = await newKey();

  await page.goto('/game/sun-runner');
  const frame = await gameFrame(page);
  await expect(shown(page)).toHaveAttribute('title', '0'); // CI 里把新人奖励设成了 0

  await playUntilRevivePanel(page, frame);
  await tapRevive(page, frame);

  // 游客余额不足 → 先挡住要求注册（lib/guest-gate.ts）；点"我有 Key" → 兑换窗口
  await expect(page.getByTestId('guest-gate')).toHaveAttribute('data-mode', 'sun');
  await page.getByTestId('guest-gate-redeem').click();
  await expect(page.getByTestId('redeem-need')).toBeVisible();
  await expect(page.getByTestId('redeem-input')).toHaveAttribute('placeholder', 'XXXX-XXXX-XXXX');

  // 旧格式的 Key 以前谁都能编出来，现在服务端不认
  await page.getByTestId('redeem-input').fill('KH100-AAAG');
  await page.getByTestId('redeem-submit').click();
  await expect(page.getByTestId('redeem-error')).toBeVisible();

  // 真 Key：小写、不带连字符也认
  await page.getByTestId('redeem-input').fill(key.replace(/-/g, '').toLowerCase());
  await page.getByTestId('redeem-submit').click();
  await expect(page.getByTestId('redeem-ok')).toContainText('1,00,000');
  await expect(shown(page)).toHaveAttribute('title', '1,00,000');

  // 同一个 Key 不能用第二次
  await page.getByTestId('redeem-input').fill(key);
  await page.getByTestId('redeem-submit').click();
  await expect(page.getByTestId('redeem-error')).toBeVisible();
  await page.getByTestId('redeem-close').click();

  // 回到扣费确认 → 复活
  await expect(page.getByTestId('spend-modal')).toContainText('5,000');
  await page.getByTestId('spend-confirm').click();
  await expect(shown(page)).toHaveAttribute('title', '95,000');
  await expect.poll(() => gameState(frame)).toEqual({ state: 'running', revives: 1 });

  // 在浏览器里改本地数据没有用：刷新后显示的还是服务端的余额
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage))
      if (/balance/.test(k)) localStorage.setItem(k, '99999999');
  });
  await page.goto('/profile');
  await expect(shown(page)).toHaveAttribute('title', '95,000');

  // 充值：走模拟支付渠道（测试模式），付款后由服务端回调入账，跳回大厅后显示到账
  await page.goto('/recharge');
  await expect(shown(page)).toHaveAttribute('title', '95,000');
  await expect(page.getByTestId('pay-test-mode')).toBeVisible();
  await page.getByTestId('recharge-tier').first().click(); // ₹50 首充：150,000 Sun
  await page.getByTestId('pay-method-test').click();
  await page.getByTestId('recharge-pay').click();
  await page.waitForURL(/\/v1\/pay\/mock\/checkout/);
  await page.getByTestId('mock-pay').click();
  await page.waitForURL(/\/recharge/);
  await expect(shown(page)).toHaveAttribute('title', '2,45,000');
  // 首充用过之后不能再买
  await expect(page.getByTestId('recharge-tier').first()).toBeDisabled();

  // 取消支付：不加余额
  await page.getByTestId('recharge-tier').nth(1).click();
  await page.getByTestId('pay-method-test').click();
  await page.getByTestId('recharge-pay').click();
  await page.waitForURL(/\/v1\/pay\/mock\/checkout/);
  await page.getByTestId('mock-cancel').click();
  await page.waitForURL(/\/recharge/);
  await page.reload();
  await expect(shown(page)).toHaveAttribute('title', '2,45,000');
});
