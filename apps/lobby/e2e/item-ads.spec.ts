import { expect, test, type Frame } from '@playwright/test';
import { gameFrame, type GameWindow } from './helpers';

/**
 * 看广告换道具（真 sun-api，docs/contracts/item-ads.md）：Jugaad Jet 每局开局手里 2 个炸弹，
 * 再要就在弹窗里选花一次 Sun（+1）或看一条任务大厅的视频（+2）。视频地址用拦截返回的小文件，不连外网。
 * 只给 jet 开（别的用例不玩这款），所以不影响并行跑的其他用例。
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

// 视频清单和 tasks.spec.ts 写的一模一样（两个文件并行跑，谁后写都不影响对方）；不在 afterAll 里还原
test.beforeAll(async () => {
  const saved = (await admin('GET', '/admin/settings')).tasks;
  await admin('PUT', '/admin/settings/tasks', {
    ...saved,
    videoGoals: [
      { count: 1, reward: 50_000 },
      { count: 5, reward: 50_000 },
    ],
    videoShortReward: 10_000,
    videoPerDay: 30,
    videos: ['gone', 'blocked', 'ok'].map((id) => ({
      id,
      url: `https://video.e2e.test/${id}.webm`,
      title: `E2E ${id}`,
      sec: 7,
      link: `https://shop.example.com/${id}`,
      pixel: { meta: id === 'ok' ? '333333333333' : '444444444444' },
    })),
  });
  await admin('PUT', '/admin/settings/itemAds', {
    enabled: true,
    games: ['jet'],
    perRun: 3,
    perDay: 30,
    maxSec: 5,
    fallbackFree: 1,
  });
});

interface JetScene {
  crates: number;
  w: { bombs: number };
  frozen: boolean;
  ended: boolean;
  buyCrate(): Promise<void>;
}
const jet = (frame: Frame) => ({
  start: () =>
    frame.evaluate(() => {
      const g = (window as unknown as GameWindow).__game;
      const m = g.scene as unknown as { start(k: string, d: unknown): void; stop(k: string): void };
      m.stop('Menu'); // 不停掉的话，点大厅弹窗会同时点到后面菜单的开始按钮，又开一局
      m.start('Game', { stage: 1 });
    }),
  /** 点补给箱（不等它结束：看广告时会一直挂着） */
  buy: () =>
    frame.evaluate(() => {
      const g = (window as unknown as GameWindow).__game;
      void (g.scene.getScene('Game') as unknown as JetScene).buyCrate();
    }),
  state: () =>
    frame.evaluate(() => {
      const g = (window as unknown as GameWindow).__game;
      const s = g.scene.getScene('Game') as unknown as JetScene;
      return {
        crates: s.crates,
        bombs: s.w?.bombs ?? 0,
        frozen: s.frozen,
        ended: s.ended,
        active: g.scene.isActive('Game'),
        mutes: (window as unknown as { __mutes?: boolean[] }).__mutes ?? [],
      };
    }),
  /**
   * 记下游戏每次整体静音 / 恢复。不直接读 sound.mute：没有真实点击时浏览器不让出声，
   * Phaser 的静音值要等音频启动后才变，读出来一直是 false。
   */
  watchMute: () =>
    frame.evaluate(() => {
      const w = window as unknown as GameWindow & { __mutes?: boolean[] };
      w.__mutes = [];
      (
        w.__game as unknown as {
          sound: { on(e: string, cb: (sm: unknown, v: boolean) => void): void };
        }
      ).sound.on('mute', (_sm, v) => w.__mutes!.push(v));
    }),
});

test('item ads: no free crate, a video gives 2 bombs; leaving early gives nothing; blocked videos fall back once', async ({
  page,
}) => {
  await page.goto('/game/jet');
  const frame = await gameFrame(page);
  const g = jet(frame);
  // 详情页的道具条：标明 Sun 买过一次后要看视频（手机上游戏下面的内容不显示，但仍在页面里）
  await expect(page.getByTestId('sun-item-ad').first()).toContainText('watch a video');
  const watch = async () => {
    await expect(page.getByTestId('spend-modal')).toBeVisible();
    await expect(page.getByTestId('spend-cancel')).toHaveCount(0);
    // 两个按钮标明各给几个：看视频 +2，花 Sun +1
    await expect(page.getByTestId('spend-watch')).toContainText('+2');
    await expect(page.getByTestId('spend-confirm')).toContainText('+1');
    await page.getByTestId('spend-watch').click();
  };

  const tried: string[] = [];
  let okWorks = true;
  await page.route('https://video.e2e.test/**', (route) => {
    const id = new URL(route.request().url()).pathname.slice(1, -5);
    if (tried.at(-1) !== id) tried.push(id);
    if (id === 'ok' && okWorks)
      return route.fulfill({ path: 'e2e/fixtures/clip.webm', contentType: 'video/webm' });
    return id === 'blocked' ? route.abort('blockedbyclient') : route.fulfill({ status: 404 });
  });

  await g.watchMute();
  await g.start();
  await expect.poll(async () => (await g.state()).active).toBe(true);
  const ad = page.getByTestId('item-ad');

  // 开局手里就有 2 个炸弹，没有免费补给箱
  expect((await g.state()).bombs).toBe(2);

  // 第 1 次就弹窗，选看视频（弹窗左边）：前两条放不出来自动换，游戏停住并静音
  await g.buy();
  await watch();
  await expect(ad).toBeVisible();
  await expect.poll(() => tried.at(-1), { timeout: 30_000 }).toBe('ok');
  await expect(page.getByTestId('item-ad-left')).toBeVisible({ timeout: 30_000 });
  const during = await g.state();
  expect(during.active).toBe(false);
  expect(during.mutes).toEqual([true]);
  expect(during.crates).toBe(0);

  // 点画面：新窗口打开商家链接，回来接着看，后面照样到手
  await page.context().route(/facebook\.com/, (r) => r.fulfill({ status: 204 }));
  await page
    .context()
    .route('**/v1/go?*', (r) => r.fulfill({ contentType: 'text/html', body: 'ok' }));
  // 先停住：短片只有 7 秒，慢机器上开新窗口时可能就放完了；回来后要自动接着放
  const clip = page.getByTestId('item-ad-el');
  await clip.evaluate((v: HTMLVideoElement) => v.pause());
  const [shop] = await Promise.all([
    page.context().waitForEvent('page'),
    page.getByTestId('video-ad-link').click(),
  ]);
  await expect(shop).toHaveURL(/\/v1\/go\?p=video&c=ok&/);
  await shop.close();
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); // 无界面浏览器切标签不发 focus
  await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);

  // 没看完点 ×：先提醒，继续看不关
  // 先停住再点：短片只要看 5 秒，慢机器上点到 × 之前就看满领到了，那时本来就不该再提醒
  await clip.evaluate((v: HTMLVideoElement) => v.pause());
  await page.getByTestId('item-ad-close').click();
  const leave = page.getByTestId('item-ad-leave');
  await expect(leave).toContainText('you get nothing');
  await leave.getByRole('button', { name: 'Keep watching' }).click();
  await expect(leave).toHaveCount(0);

  // 看满自动到手，回到游戏，声音恢复
  await expect(page.getByTestId('item-ad-done')).toBeVisible({ timeout: 30_000 });
  await expect(ad).toHaveCount(0);
  await expect.poll(async () => (await g.state()).crates).toBe(1);
  const after = await g.state();
  expect(after.bombs).toBeGreaterThanOrEqual(during.bombs + 2); // 路上可能又捡到一个
  expect(after.mutes).toEqual([true, false]);
  expect(after.active).toBe(true);

  // 再看一条，中途离开：什么都没有
  await g.buy();
  await watch();
  await expect(page.getByTestId('item-ad-left')).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('item-ad-close').click();
  await page.getByTestId('item-ad-quit').click();
  await expect(ad).toHaveCount(0);
  await expect.poll(async () => (await g.state()).frozen).toBe(false);
  expect((await g.state()).crates).toBe(1);

  // 跳关只能看视频，阳光买不了
  const token = await page.evaluate(() => localStorage.getItem('k24_sun_token'));
  const spend = await fetch(`${API}/v1/spend`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      gameId: 'jet',
      item: 'skip_level',
      clientOrderId: `e2e-${Date.now()}`,
    }),
  });
  expect(spend.status).toBe(403);

  // 新的一局。这回视频全都放不出来：按兜底白送 1 次，再要就没有了
  okWorks = false;
  await g.start();
  await expect
    .poll(async () => (await g.state()).active && (await g.state()).crates === 0)
    .toBe(true);
  await g.buy();
  await watch();
  await expect(page.getByTestId('item-ad-done')).toBeVisible({ timeout: 60_000 });
  await expect(ad).toHaveCount(0);
  await expect.poll(async () => (await g.state()).crates).toBe(1);
  await g.buy();
  await watch();
  const failed = page.getByTestId('item-ad-failed');
  await expect(failed).toBeVisible({ timeout: 60_000 });
  await failed.getByRole('button', { name: 'Close' }).click();
  await expect(ad).toHaveCount(0);
  await expect.poll(async () => (await g.state()).frozen).toBe(false);
  expect((await g.state()).crates).toBe(1);

  // 后台能看到：看完 1 次、白送 1 次（mobile、desktop 两个项目各跑一遍，所以是「至少」）
  const stats = (await admin('GET', '/admin/item-ads/stats?days=1')) as {
    rows: { gameId: string; item: string; watched: number; fallback: number }[];
  };
  const row = stats.rows.find((r) => r.gameId === 'jet' && r.item === 'extra_moves');
  expect(row?.watched).toBeGreaterThanOrEqual(1);
  expect(row?.fallback).toBeGreaterThanOrEqual(1);
});

test('item ads settings fail to load: no sign-up prompt, and the video option is back once they load', async ({
  page,
}) => {
  let down = true;
  await page.route('**/v1/item-ads?*', (r) => (down ? r.abort() : r.continue()));
  await page.goto('/game/jet');
  const g = jet(await gameFrame(page));
  await g.start();
  await expect.poll(async () => (await g.state()).active).toBe(true);

  // 查不到设置：游戏里提示出错，不弹只能花 Sun 的窗，也不要求注册
  await g.buy();
  await expect.poll(async () => (await g.state()).frozen).toBe(false);
  await expect(page.getByTestId('spend-modal')).toHaveCount(0);
  await expect(page.getByTestId('guest-gate')).toHaveCount(0);
  expect((await g.state()).crates).toBe(0);

  // 网络好了再点：看视频的选项在
  down = false;
  await g.buy();
  await expect(page.getByTestId('spend-modal')).toBeVisible();
  await expect(page.getByTestId('spend-watch')).toBeEnabled();
});
