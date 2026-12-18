import { expect, test, type Frame, type Page } from '@playwright/test';

/** 冒烟：兑换 Key、进游戏、死亡 → 花 Sun 复活（含余额不足 → 兑换 → 复活）。全程用模拟钱包。 */

interface GameWindow {
  __game: {
    canvas: HTMLCanvasElement;
    scale: { width: number; height: number };
    scene: {
      isActive(key: string): boolean;
      getScene(key: string): {
        state: string;
        revivesUsed: number;
        children: { list: Array<{ type: string; x: number; y: number }> };
      };
    };
  };
}

async function gameFrame(page: Page): Promise<Frame> {
  const el = await page.getByTestId('game-frame').elementHandle();
  await expect.poll(async () => (await el!.contentFrame())?.url() ?? '').toContain('/games/');
  const frame = (await el!.contentFrame())!;
  await frame.waitForFunction(
    () => (window as unknown as GameWindow).__game?.scene.isActive('Menu'),
    null,
    {
      timeout: 30_000,
    },
  );
  return frame;
}

/** 点击游戏画布上的设计坐标 (gx, gy)。 */
async function tapGame(page: Page, frame: Frame, at: { gx: number; gy: number } | 'center') {
  const p = await frame.evaluate((at) => {
    const g = (window as unknown as GameWindow).__game;
    const r = g.canvas.getBoundingClientRect();
    const gx = at === 'center' ? g.scale.width / 2 : at.gx;
    const gy = at === 'center' ? g.scale.height / 2 : at.gy;
    return {
      x: r.left + (gx / g.scale.width) * r.width,
      y: r.top + (gy / g.scale.height) * r.height,
    };
  }, at);
  const box = (await page.getByTestId('game-frame').boundingBox())!;
  await page.mouse.click(box.x + p.x, box.y + p.y);
}

async function playUntilRevivePanel(page: Page, frame: Frame) {
  // 点 Play（菜单里唯一的按钮容器）
  const play = await frame.evaluate(() => {
    const s = (window as unknown as GameWindow).__game.scene.getScene('Menu');
    const b = s.children.list.find((o) => o.type === 'Container')!;
    return { gx: b.x, gy: b.y };
  });
  await tapGame(page, frame, play);
  await frame.waitForFunction(() =>
    (window as unknown as GameWindow).__game.scene.isActive('Game'),
  );
  await page.waitForTimeout(600);
  await tapGame(page, frame, { gx: 100, gy: 600 }); // 第一次点击：开始跑
  // 不再操作，等主角撞上障碍
  await frame.waitForFunction(
    () => (window as unknown as GameWindow).__game.scene.getScene('Game').state === 'dead',
    null,
    {
      timeout: 45_000,
    },
  );
  await page.waitForTimeout(1600); // 复活面板弹出
}

async function tapRevive(page: Page, frame: Frame) {
  const pos = await frame.evaluate(() => {
    const g = (window as unknown as GameWindow).__game;
    return { gx: g.scale.width / 2, gy: g.scale.height / 2 + 100 };
  });
  await tapGame(page, frame, pos);
}

const balance = (page: Page) => page.getByTestId('balance-value');

test('redeem a key from the lobby', async ({ page }) => {
  await page.goto('/');
  await expect(balance(page)).toHaveText('100,000');

  await page.getByTestId('balance').click();
  await page.getByTestId('redeem-input').fill('WRONG-KEY');
  await page.getByTestId('redeem-submit').click();
  await expect(page.getByTestId('redeem-error')).toBeVisible();

  await page.getByTestId('redeem-input').fill('demo-100k');
  await page.getByTestId('redeem-submit').click();
  await expect(page.getByTestId('redeem-success')).toContainText('100,000');
  await page.getByTestId('redeem-done').click();
  await expect(balance(page)).toHaveText('200,000');

  // Key 只能用一次
  await page.getByTestId('balance').click();
  await page.getByTestId('redeem-input').fill('DEMO-100K');
  await page.getByTestId('redeem-submit').click();
  await expect(page.getByTestId('redeem-error')).toBeVisible();
});

test('die -> spend Sun to revive -> keep playing', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('game-sun-runner-demo').click();
  const frame = await gameFrame(page);
  await playUntilRevivePanel(page, frame);

  await tapRevive(page, frame);
  await expect(page.getByTestId('spend-modal')).toContainText('5,000');

  // 先取消：不扣费，游戏仍停在复活面板
  await page.getByTestId('spend-cancel').click();
  await expect(balance(page)).toHaveText('100,000');
  expect(
    await frame.evaluate(
      () => (window as unknown as GameWindow).__game.scene.getScene('Game').state,
    ),
  ).toBe('dead');

  await page.waitForTimeout(400);
  await tapRevive(page, frame);
  await page.getByTestId('spend-confirm').click();
  await expect(balance(page)).toHaveText('95,000');
  await frame.waitForFunction(() => {
    const s = (window as unknown as GameWindow).__game.scene.getScene('Game');
    return s.state === 'running' && s.revivesUsed === 1;
  });
});

test('not enough Sun -> redeem a key -> revive', async ({ page }) => {
  await page.goto('/');
  await expect(balance(page)).toHaveText('100,000');
  // 把模拟钱包的余额改成 0
  await page.evaluate(() => {
    const k = 'khelo:mock-wallet';
    const s = JSON.parse(localStorage.getItem(k)!);
    s.balance = 0;
    localStorage.setItem(k, JSON.stringify(s));
  });
  await page.goto('/play/sun-runner-demo/');
  await expect(balance(page)).toHaveText('0');
  const frame = await gameFrame(page);
  await playUntilRevivePanel(page, frame);

  await tapRevive(page, frame);
  await expect(page.getByTestId('redeem-need')).toBeVisible();
  await page.getByTestId('redeem-input').fill('DEMO-200K');
  await page.getByTestId('redeem-submit').click();
  await page.getByTestId('redeem-done').click();

  await expect(page.getByTestId('spend-modal')).toBeVisible();
  await page.getByTestId('spend-confirm').click();
  await expect(balance(page)).toHaveText('195,000');
  await frame.waitForFunction(
    () => (window as unknown as GameWindow).__game.scene.getScene('Game').state === 'running',
  );
});
