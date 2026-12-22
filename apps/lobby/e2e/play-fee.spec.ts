import { expect, test } from '@playwright/test';
import { gameFrame, type GameWindow } from './helpers';

/**
 * 开局费（economy v2）冒烟：真游戏（Laddu Jod）+ 真 sun-api。
 * 开一局 → 阳光桶少一笔开局费、游戏照常跑；Sun 不够 → 大厅弹提示、游戏回到菜单。
 */
const API = process.env.SUN_API_E2E ?? '';
const ADMIN = process.env.SUN_ADMIN_TOKEN ?? 'dev-admin-token-change-me-012345';
test.skip(!API, '需要 SUN_API_E2E 指向一个运行中的 sun-api');
test.describe.configure({ mode: 'serial' });

async function admin(method: string, path: string, body?: unknown) {
  const res = await fetch(`${API}/v1${path}`, {
    method,
    headers: { authorization: `Bearer ${ADMIN}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path} failed: ${res.status} ${await res.text()}`);
  return res.json();
}

let saved: Record<string, unknown> | null = null;
test.beforeAll(async () => {
  saved = (await admin('GET', '/admin/settings')).economy;
});
test.afterAll(async () => {
  if (saved) await admin('PUT', '/admin/settings/economy', saved);
});

test('starting a round takes the entry fee from the bucket; not enough Sun sends the game back to its menu', async ({
  page,
}) => {
  await admin('PUT', '/admin/settings/economy', { ...saved, freeRounds: 0, playFee: 5000 });
  await page.goto('/game/jod');
  const frame = await gameFrame(page);
  const token = await page.evaluate(() => localStorage.getItem('k24_sun_token'));
  const wallet = async () =>
    (await (
      await fetch(`${API}/v1/wallet`, { headers: { authorization: `Bearer ${token}` } })
    ).json()) as {
      balance: number;
      bucket: { amount: number; cap: number };
    };
  expect((await wallet()).bucket.amount).toBe(30_000);

  const start = () =>
    frame.evaluate(() => {
      const g = (window as unknown as GameWindow).__game;
      (g.scene as unknown as { start(k: string, d: unknown): void }).start('Game', { stage: 1 });
    });
  const running = () =>
    frame.evaluate(() => {
      const g = (window as unknown as GameWindow).__game;
      return g.scene.isActive('Game');
    });

  await start();
  // 扣费期间场景会停一下，扣完继续
  await expect.poll(async () => (await wallet()).bucket.amount).toBeLessThan(25_200);
  expect((await wallet()).bucket.amount).toBeGreaterThanOrEqual(25_000);
  await expect.poll(running).toBe(true);
  await expect(page.getByTestId('out-of-sun')).toBeHidden();

  // 开局费调到比桶上限还高、钱包是 0 → 开不了
  await admin('PUT', '/admin/settings/economy', { ...saved, freeRounds: 0, playFee: 40_000 });
  await start();
  await expect(page.getByTestId('out-of-sun')).toBeVisible();
  await expect
    .poll(() =>
      frame.evaluate(() => (window as unknown as GameWindow).__game.scene.isActive('Menu')),
    )
    .toBe(true);
  expect(await running()).toBe(false);
});
