import { expect, test, type Frame, type Page } from '@playwright/test';

/** 冒烟：进自研游戏、死亡 → 花 Sun 复活 → 余额不足 → 兑换 Key → 再复活。 */

interface GameWindow {
  __game: {
    canvas: HTMLCanvasElement;
    scale: { width: number; height: number };
    scene: {
      isActive(key: string): boolean;
      getScene(key: string): {
        state: string;
        revivesUsed: number;
        children: {
          list: Array<{ type: string; x: number; y: number; depth: number; scale: number }>;
        };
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

/** 等主角撞上障碍、复活面板弹出并停稳（无显卡环境里游戏时间比真实时间慢，不能用固定等待）。 */
async function waitRevivePanel(frame: Frame) {
  await frame.waitForFunction(
    () => {
      const s = (window as unknown as GameWindow).__game.scene.getScene('Game');
      const panel = s.children.list.find((o) => o.depth === 501);
      return s.state === 'dead' && !!panel && panel.scale > 0.99;
    },
    null,
    { timeout: 60_000 },
  );
}

async function tapRevive(page: Page, frame: Frame) {
  const pos = await frame.evaluate(() => {
    const g = (window as unknown as GameWindow).__game;
    return { gx: g.scale.width / 2, gy: g.scale.height / 2 + 100 };
  });
  await tapGame(page, frame, pos);
}

/** 当前登录账户的 Sun 余额（现在还存在浏览器本地，见 lib/store.ts）。 */
const balance = (page: Page) =>
  page.evaluate(() => {
    const uid = localStorage.getItem('k24_session') || 'anon';
    return Number(JSON.parse(localStorage.getItem(`k24_${uid}_balance`) || '0'));
  });

const gameState = (frame: Frame) =>
  frame.evaluate(() => {
    const s = (window as unknown as GameWindow).__game.scene.getScene('Game');
    return { state: s.state, revives: s.revivesUsed };
  });

test('home lists the first-party game and no unlicensed ones', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('a[href="/game/sun-runner"]').first()).toBeVisible();
  for (const slug of ['cricket-3d', 'ludo-3d', 'sniper-arena']) {
    await expect(page.locator(`a[href="/game/${slug}"]`)).toHaveCount(0);
  }
});

test('die -> revive with Sun -> run out -> redeem a key -> revive again', async ({ page }) => {
  await page.goto('/game/sun-runner');
  const frame = await gameFrame(page);
  // 进游戏自动游客登录，新账号送 5,000 Sun，正好够复活一次
  await expect.poll(() => balance(page)).toBe(5000);
  await playUntilRevivePanel(page, frame);

  await tapRevive(page, frame);
  await expect(page.getByTestId('spend-modal')).toContainText('5,000');

  // 先取消：不扣费，游戏仍停在复活面板
  await page.getByTestId('spend-cancel').click();
  expect(await balance(page)).toBe(5000);
  expect((await gameState(frame)).state).toBe('dead');

  await page.waitForTimeout(400);
  await tapRevive(page, frame);
  await page.getByTestId('spend-confirm').click();
  await expect.poll(() => balance(page)).toBe(0);
  await expect.poll(() => gameState(frame)).toEqual({ state: 'running', revives: 1 });

  // 第二次死亡：余额不足 → 引导兑换 Key → 回到确认弹窗 → 复活
  await waitRevivePanel(frame);
  await tapRevive(page, frame);
  await expect(page.getByTestId('redeem-need')).toBeVisible();
  await page.getByTestId('redeem-input').fill('NOT-A-KEY');
  await page.getByTestId('redeem-submit').click();
  await expect(page.getByTestId('redeem-error')).toBeVisible();
  await page.getByTestId('redeem-input').fill('KH100-AAAG');
  await page.getByTestId('redeem-submit').click();
  await expect(page.getByTestId('redeem-ok')).toBeVisible();
  await page.getByTestId('redeem-close').click();

  await expect(page.getByTestId('spend-modal')).toBeVisible();
  await page.getByTestId('spend-confirm').click();
  await expect.poll(() => balance(page)).toBe(95_000);
  await expect.poll(() => gameState(frame)).toEqual({ state: 'running', revives: 2 });
});
