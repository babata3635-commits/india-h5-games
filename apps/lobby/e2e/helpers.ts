import { expect, type Frame, type Page } from '@playwright/test';

/** 冒烟测试共用的小工具：驱动 iframe 里的游戏。 */

export interface GameWindow {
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

/** 首次打开游戏会弹出 "How to play" 指引，盖住游戏；点 "Let's play!" 关掉。 */
export async function dismissHowTo(page: Page) {
  await page
    .getByTestId('howto-play')
    .click({ timeout: 15_000 })
    .catch(() => {});
}

export async function gameFrame(page: Page): Promise<Frame> {
  await dismissHowTo(page);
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
export async function tapGame(page: Page, frame: Frame, at: { gx: number; gy: number } | 'center') {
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

export async function playUntilRevivePanel(page: Page, frame: Frame) {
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
  // 第一次点击：开始跑。慢机器上场景还没接好输入，这一下会落空，主角就一直站着，所以点到跑起来为止
  await expect(async () => {
    await page.waitForTimeout(600);
    if ((await gameState(frame)).state === 'ready')
      await tapGame(page, frame, { gx: 100, gy: 600 });
    await page.waitForTimeout(300);
    expect((await gameState(frame)).state).not.toBe('ready');
  }).toPass({ timeout: 30_000 });
  // 不再操作，等主角撞上障碍。没有显卡的 CI 机器上游戏时间比真实时间慢，给足时间
  await frame.waitForFunction(
    () => (window as unknown as GameWindow).__game.scene.getScene('Game').state === 'dead',
    null,
    {
      timeout: 100_000,
    },
  );
  await waitRevivePanel(frame); // 固定等 1.6 秒在慢机器上不够，点早了会落空
}

/** 等主角撞上障碍、复活面板弹出并停稳（无显卡环境里游戏时间比真实时间慢，不能用固定等待）。 */
export async function waitRevivePanel(frame: Frame) {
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

export async function tapRevive(page: Page, frame: Frame) {
  const pos = await frame.evaluate(() => {
    const g = (window as unknown as GameWindow).__game;
    return { gx: g.scale.width / 2, gy: g.scale.height / 2 + 100 };
  });
  await tapGame(page, frame, pos);
}

export const gameState = (frame: Frame) =>
  frame.evaluate(() => {
    const s = (window as unknown as GameWindow).__game.scene.getScene('Game');
    return { state: s.state, revives: s.revivesUsed };
  });
