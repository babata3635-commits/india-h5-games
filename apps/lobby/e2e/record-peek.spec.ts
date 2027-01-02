import { expect, test, type Page } from '@playwright/test';
import { gameFrame, type GameWindow } from './helpers';

/**
 * 游戏界面顶条上的名次（components/RecordPeek.tsx）和点开的前 10 名（components/RecordTop10.tsx）：
 * 打完第一局才请求、才出现；上榜人数够 10 个才有名次和前 10 名，不够就只显示自己的最好成绩；游戏界面不再写 Sun 说明。
 */
const API = process.env.SUN_API_E2E ?? '';
test.skip(!API, '需要 SUN_API_E2E 指向一个运行中的 sun-api');

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const AD = '/game/jet?utm_source=e2e&utm_medium=paid&utm_campaign=peek&fbclid=e2epeek';

type Me = { rank: number | null; value: number; registered: boolean };
const board = (players: number, me: Me) => ({
  game: 'jet',
  by: 'score',
  players,
  updatedAt: Date.now(),
  top: Array.from({ length: Math.min(players, 10) }, (_, i) => ({
    rank: i + 1,
    playerId: null,
    name: `Player ${i + 1}`,
    avatar: null,
    level: null,
    value: me.rank === i + 1 ? me.value : 30_000 - i * 1_000,
    at: 1,
    isMe: me.rank === i + 1,
  })),
  me,
});

/** 记下所有记录榜请求；/v1/records/jet 用给定的数据回答 */
async function watchRecords(page: Page, players: number, me: Me) {
  const asked: string[] = [];
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith('/v1/records')) asked.push(path);
  });
  await page.route('**/v1/records/jet', (r) =>
    r.fulfill({ headers: CORS, json: board(players, me) }),
  );
  return asked;
}
/** 一局结束：大厅收到服务端记成绩的结果后发的事件（SunGameFrame） */
const endRound = (page: Page, score: number) =>
  page.evaluate((score) => {
    const best = { score, level: 1, newBest: true };
    const detail = { gameId: 'jet', best, leveledUp: false };
    window.dispatchEvent(new CustomEvent('k24:play-end', { detail }));
  }, score);
const inPlay = async (page: Page) => {
  await expect
    .poll(() => page.frames().some((f) => f.url().includes('/games/jet/')), { timeout: 30_000 })
    .toBe(true);
  const f = page.frames().find((x) => x.url().includes('/games/jet/'))!;
  await f.waitForFunction(
    () => (window as unknown as GameWindow).__game?.scene.isActive('Game'),
    null,
    { timeout: 60_000 },
  );
  // 第一次来的广告访客，游戏比大厅先到（lite-landing）：等大厅接手，才有人听"一局结束"
  await expect(page.locator('[data-k24-loading]')).toHaveCount(0, { timeout: 30_000 });
};

test('ad visitor: no record request and no Sun note before the first round ends, then best score and top 10', async ({
  page,
}) => {
  const asked = await watchRecords(page, 24, { rank: null, value: 12_400, registered: false });
  await page.goto(AD, { waitUntil: 'commit' });
  const stage = page.locator('#k24-stage');
  await expect(stage).toBeVisible();
  await expect(stage).not.toContainText(/withdraw|cash value/i); // 加载画面上也没有
  await inPlay(page);
  await page.waitForTimeout(3_000);
  expect(asked).toEqual([]);
  await expect(stage).not.toContainText(/withdraw|cash value/i);
  const peek = page.getByTestId('record-peek');
  await expect(peek).toHaveCount(0);

  const game = page.getByTestId('game-frame');
  const before = await game.boundingBox();
  await endRound(page, 12_400);
  await expect(peek).toHaveCount(2); // 全屏条上一个，收起的那一行里一个（看不见）
  const shown = peek.locator('visible=true');
  await expect(shown).toHaveCount(1);
  await expect(shown).toHaveText('Top 10');
  expect(await game.boundingBox()).toEqual(before); // 出现时游戏画面不动
  await page.setViewportSize({ width: 360, height: 740 }); // 常见的窄屏手机：字不被截断
  const cut = await shown.evaluate((el) =>
    [...el.querySelectorAll('.truncate')].some((x) => x.scrollWidth > x.clientWidth),
  );
  expect(cut).toBe(false);
  const exit = (await page.getByTestId('exit-fullscreen').boundingBox())!;
  const box = (await shown.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(exit.x + 0.5);

  await shown.click();
  const modal = page.getByTestId('record-modal');
  await expect(modal.getByTestId('rb-row')).toHaveCount(10);
  await expect(modal.getByTestId('rb-my-best')).toHaveText('12,400');
  await modal.getByRole('button', { name: 'Join the board' }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByRole('dialog')).toBeVisible(); // 注册窗口
});

test('registered player sees the rank; leaving full screen never shows the board twice', async ({
  page,
}, info) => {
  await watchRecords(page, 24, { rank: 8, value: 23_500, registered: true });
  await page.goto(AD);
  await inPlay(page);
  await endRound(page, 23_500);
  const shown = page.getByTestId('record-peek').locator('visible=true');
  await expect(shown).toHaveText('#8');

  await shown.click();
  await expect(page.getByTestId('record-modal')).toBeVisible();
  // 我在前 10 名里：只有名单里那一行，底下不再写一遍
  await expect(page.getByTestId('record-modal').getByText('23,500')).toHaveCount(1);
  await expect(page.getByTestId('record-modal').getByTestId('rb-my-best')).toHaveCount(0);
  await page.goBack(); // 手机返回键只关榜，不离开游戏
  await expect(page.getByTestId('record-modal')).toHaveCount(0);
  await expect(page).toHaveURL(/\/game\/jet/);

  await page.getByTestId('exit-fullscreen').click();
  if (info.project.name === 'mobile') {
    await expect(shown).toHaveCount(1);
    await expect(page.getByTestId('record-board')).toHaveCount(0); // 看不见的榜不加载
  } else {
    await expect(page.getByTestId('record-board')).toBeVisible();
    await expect(shown).toHaveCount(0);
  }
});

type Scene = { scene: { stop(): void }; time: { now: number }; takeOver?(): void; finish(): void };
type AnyGame = {
  __game: {
    scene: {
      isActive(key: string): boolean;
      getScene(key: string): Scene;
      getScenes(active: boolean): Scene[];
      start(key: string, data: object): void;
    };
  };
};

/** 每款有排行榜的游戏：对局里点开榜就停，关掉还停着，玩家点了才继续；不重开、不重新加载 */
for (const id of [
  'jet',
  'jod',
  'kancha',
  'bazaar',
  'bhoot',
  'sadak',
  'carrom',
  'chakka',
  'blocks',
  'qila',
  'bagh',
  'shaadi',
])
  test(`${id}: opening the board mid-game pauses it until the player taps Resume`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'mobile', '暂停和继续跟屏幕大小无关，只跑一遍，省检查时间');
    let loads = 0;
    page.on('framenavigated', (f) => {
      if (f.url().includes(`/games/${id}/`)) loads++;
    });
    const me = { rank: 8, value: 23_500, registered: true };
    await page.route(`**/v1/records/${id}`, (r) =>
      r.fulfill({ headers: CORS, json: { ...board(24, me), game: id } }),
    );
    await page.goto(`/game/${id}`);
    const frame = await gameFrame(page);
    const scene = id === 'shaadi' ? 'Board' : 'Game';
    await frame.evaluate((scene) => {
      const g = (window as unknown as AnyGame).__game;
      g.scene.getScenes(true).forEach((s) => s.scene.stop());
      g.scene.start(scene, { stage: 1, level: 1 });
    }, scene);
    const state = () =>
      frame.evaluate((scene) => {
        const g = (window as unknown as AnyGame).__game;
        return { on: g.scene.isActive(scene), at: g.scene.getScene(scene).time.now };
      }, scene);
    await expect.poll(async () => (await state()).on, { timeout: 30_000 }).toBe(true);
    await page.waitForTimeout(1_000);
    await page.evaluate((gameId) => {
      const detail = { gameId, best: { score: 1, level: 1, newBest: false }, leveledUp: false };
      window.dispatchEvent(new CustomEvent('k24:play-end', { detail }));
    }, id);

    await page.getByTestId('record-peek').locator('visible=true').click();
    await expect(page.getByTestId('record-modal')).toBeVisible();
    await expect.poll(async () => (await state()).on).toBe(false);
    const stopped = (await state()).at;
    await page.getByTestId('rb-close').click();
    await expect(page.getByTestId('record-modal')).toHaveCount(0);
    await page.waitForTimeout(1_500);
    expect(await state()).toEqual({ on: false, at: stopped }); // 关掉榜，游戏一步都没走

    await page.getByTestId('resume-game').click();
    await expect(page.getByTestId('resume-wait')).toHaveCount(0);
    await expect.poll(async () => (await state()).on).toBe(true);
    await expect.poll(async () => (await state()).at).toBeGreaterThan(stopped + 300); // 接着走
    expect(loads).toBe(1);
  });

test('on the result panel the board closes straight back to it', async ({ page }) => {
  await watchRecords(page, 24, { rank: 8, value: 23_500, registered: true });
  await page.goto(AD);
  await inPlay(page);
  const frame = page.frames().find((f) => f.url().includes('/games/jet/'))!;
  const started = page.waitForResponse((r) => r.url().endsWith('/v1/play/start'));
  await frame.evaluate(() =>
    (window as unknown as AnyGame).__game.scene.getScene('Game').takeOver?.(),
  );
  await started; // 玩家接手才算开局；等大厅记下这一局，再结束它
  await page.waitForTimeout(500);
  await frame.evaluate(() => (window as unknown as AnyGame).__game.scene.getScene('Game').finish());
  await endRound(page, 23_500);
  await page.waitForTimeout(1_500);
  await page.getByTestId('record-peek').locator('visible=true').click();
  await page.getByTestId('rb-close').click();
  await expect(page.getByTestId('record-modal')).toHaveCount(0);
  await expect(page.getByTestId('resume-wait')).toHaveCount(0);
  const active = () =>
    frame.evaluate(() => (window as unknown as AnyGame).__game.scene.isActive('Game'));
  await expect.poll(active).toBe(true); // 结算面板上的按钮能点
});

test('desktop: the board under the game loads after leaving full screen, not before', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'mobile', '手机上游戏下面没有内容');
  const asked = await watchRecords(page, 24, { rank: 8, value: 21_000, registered: true });
  await page.goto('/game/jet');
  await gameFrame(page);
  await page.waitForTimeout(2_000);
  expect(asked).toEqual([]);
  await page.getByTestId('exit-fullscreen').click();
  await expect(page.getByTestId('record-board').getByTestId('rb-row')).toHaveCount(10);
});

test('fewer than 10 ranked players: only my own best, nothing to open', async ({ page }) => {
  await watchRecords(page, 9, { rank: 3, value: 900, registered: true });
  await page.goto(AD);
  await inPlay(page);
  await endRound(page, 900);
  const shown = page.getByTestId('record-peek').locator('visible=true');
  await expect(shown).toHaveText('900');
  expect(await shown.evaluate((e) => e.tagName)).toBe('DIV');
});

test('real backend: the first finished round brings up my best', async ({ page }, info) => {
  const asked: string[] = [];
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith('/v1/records')) asked.push(path);
  });
  await page.goto('/game/jod');
  const frame = await gameFrame(page);
  // 等大厅回话"可以开始"再报结束：只等接口返回的话，大厅可能还没记下这一局
  const ok = await frame.evaluate(
    (clientPlayId) =>
      new Promise<boolean>((resolve) => {
        window.addEventListener('message', (e) => {
          if (e.data?.id === 'peek-1') resolve(!!e.data.payload?.ok);
        });
        const payload = { op: 'start', clientPlayId, level: 1 };
        window.parent.postMessage({ type: 'khelo24:play', v: 1, id: 'peek-1', payload }, '*');
      }),
    `e2e-peek-${Date.now()}`,
  );
  expect(ok).toBe(true);
  expect(asked).toEqual([]);
  await frame.evaluate(() => {
    const payload = { level: 1, score: 10, cleared: 1, won: true };
    window.parent.postMessage({ type: 'khelo24:gameOver', v: 1, payload }, '*');
  });
  const shown = page.getByTestId('record-peek').locator('visible=true');
  await expect(shown).toHaveText('Stage 1');
  // 先取这款游戏的榜；电脑上接着加载游戏下面的榜，还会问有哪些游戏
  expect(asked[0]).toBe('/v1/records/jod');
  if (info.project.name === 'mobile') expect(asked).toHaveLength(1);
});
