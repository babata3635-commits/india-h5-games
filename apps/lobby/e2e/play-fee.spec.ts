import { expect, test } from '@playwright/test';
import { gameFrame, type GameWindow } from './helpers';

/**
 * 开局费（economy v2）冒烟：真游戏（Laddu Jod）+ 真 sun-api。
 * 开一局 → 服务端记一局（先用免费局，再扣阳光桶）、游戏照常跑；Sun 不够 → 大厅弹提示、游戏回到菜单。
 * 不改后台设置：两个项目（mobile / desktop）并行跑，改全局设置会互相打架。
 */
const API = process.env.SUN_API_E2E ?? '';
test.skip(!API, '需要 SUN_API_E2E 指向一个运行中的 sun-api');

interface Wallet {
  balance: number;
  bucket: { amount: number; cap: number };
  play: { fee: number; freeLeft: number };
}

test('starting a round uses a free round, then the bucket; not enough Sun sends the game back to its menu', async ({
  page,
}) => {
  await page.goto('/game/jod');
  const frame = await gameFrame(page);
  const token = await page.evaluate(() => localStorage.getItem('k24_sun_token'));
  const auth = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const wallet = async () =>
    (await (await fetch(`${API}/v1/wallet`, { headers: auth })).json()) as Wallet;
  const before = await wallet();
  expect(before.balance).toBe(0); // CI 里把新人奖励设成了 0
  expect(before.bucket.amount).toBe(before.bucket.cap);
  test.skip(before.play.fee <= 0, '这个 sun-api 没开开局费');

  const start = () =>
    frame.evaluate(() => {
      const g = (window as unknown as GameWindow).__game;
      (g.scene as unknown as { start(k: string, d: unknown): void }).start('Game', { stage: 1 });
    });
  const active = (key: string) =>
    frame.evaluate((k) => (window as unknown as GameWindow).__game.scene.isActive(k), key);

  // 第一局：扣费期间场景停一下，服务端记上这一局后继续
  await start();
  if (before.play.freeLeft > 0)
    await expect.poll(async () => (await wallet()).play.freeLeft).toBe(before.play.freeLeft - 1);
  else
    await expect
      .poll(async () => (await wallet()).bucket.amount)
      .toBeLessThan(before.bucket.cap - before.play.fee + 500);
  await expect.poll(() => active('Game')).toBe(true);
  await expect(page.getByTestId('out-of-sun')).toBeHidden();

  // 直接调接口把免费局和阳光桶用光（钱包是 0）
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${API}/v1/play/start`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ clientPlayId: `e2e-drain-${Date.now()}-${i}`, gameId: 'jod' }),
    });
    if (!res.ok) break;
  }
  const drained = await wallet();
  expect(drained.play.freeLeft).toBe(0);
  expect(drained.bucket.amount).toBeLessThan(drained.play.fee);

  // 再开一局 → 开不了：大厅弹提示，游戏回菜单
  await start();
  await expect(page.getByTestId('out-of-sun')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('out-of-sun').getByRole('button').first().click();
  await expect.poll(() => active('Menu')).toBe(true);
  expect(await active('Game')).toBe(false);
});
