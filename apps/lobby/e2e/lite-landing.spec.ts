import { expect, test, type Page } from '@playwright/test';

/**
 * 广告访客"先加载游戏"（docs/integration/lite-landing.md）：第一次来、点广告进打飞机的人，
 * 游戏不等大厅脚本就能玩；像素、来源和打开记录照样各发一次；其他访客照旧先加载大厅。
 */
const API = process.env.SUN_API_E2E ?? '';
test.skip(!API, '需要 SUN_API_E2E 指向一个运行中的 sun-api（没有后端时页面不会被改写）');

const AD = '/game/jet?utm_source=e2e&utm_medium=paid&utm_campaign=lite&utm_id=4242&fbclid=e2eclick';
const PIXEL = {
  enabled: true,
  metaPixelId: '1234567890',
  ga4Id: '',
  googleAdsId: '',
  googleAdsSignupLabel: '',
  googleAdsRedeemLabel: '',
  googleAdsEngagedLabel: '',
  tiktokPixelId: '',
};

type Sent = { visits: Record<string, unknown>[]; events: string[]; api: string[] };

/** 像素打开但不真的连 Meta；记下发给后台的埋点；记下游戏报"能玩了"的时刻 */
async function watch(page: Page): Promise<Sent> {
  const sent: Sent = { visits: [], events: [], api: [] };
  await page.route(/connect\.facebook\.net|facebook\.com\/tr/, (r) => r.abort());
  await page.route(`${API}/v1/promo`, async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), tracking: PIXEL } });
  });
  page.on('request', (r) => {
    if (!r.url().startsWith(`${API}/v1/`)) return;
    const path = new URL(r.url()).pathname;
    sent.api.push(`${r.method()} ${path}`);
    if (r.method() !== 'POST') return;
    const body = (r.postDataJSON() ?? {}) as Record<string, unknown>;
    if (path === '/v1/visit') sent.visits.push(body);
    if (path === '/v1/track')
      for (const e of (body.events ?? []) as { name: string }[]) sent.events.push(e.name);
  });
  await page.addInitScript(() => {
    if (window.top !== window) return;
    window.addEventListener('message', (e) => {
      const d = e.data as { type?: string; payload?: { step?: string } } | null;
      if (d?.type === 'khelo24:step' && d.payload?.step === 'ready')
        (window as unknown as { __readyAt?: number }).__readyAt ??= performance.now();
    });
  });
  return sent;
}

const pixelEvents = (page: Page) =>
  page.evaluate(() =>
    ((window as unknown as { fbq?: { queue: unknown[][] } }).fbq?.queue ?? [])
      .filter((a) => a[0] === 'track' || a[0] === 'trackCustom')
      .map((a) => String(a[1])),
  );
/** 大厅脚本最早什么时候开始下、游戏什么时候报能玩了（页面自己的时钟，毫秒） */
const timing = (page: Page) =>
  page.evaluate(() => ({
    readyAt: (window as unknown as { __readyAt?: number }).__readyAt ?? null,
    firstChunkAt: Math.min(
      ...performance
        .getEntriesByType('resource')
        .filter((e) => e.name.includes('/_next/static/chunks/'))
        .map((e) => e.startTime),
    ),
  }));
const inGame = (page: Page, scene: string) =>
  expect
    .poll(
      () =>
        page
          .getByTestId('game-frame')
          .elementHandle()
          .then((el) => el!.contentFrame())
          .then((f) =>
            f!.evaluate(
              (s) =>
                !!(
                  window as unknown as { __game?: { scene: { isActive(k: string): boolean } } }
                ).__game?.scene.isActive(s),
              scene,
            ),
          )
          .catch(() => false),
      { timeout: 40_000 },
    )
    .toBe(true);
const count = (list: string[], v: string) => list.filter((x) => x === v).length;
/** 机器忙的时候（CI、刚启动）像素配置、埋点会晚几秒到 */
const SLOW = { timeout: 20_000 };

test('a first-time ad visitor can play before the lobby scripts arrive', async ({ page }) => {
  const sent = await watch(page);
  // 大厅脚本全部卡住：游戏必须不靠它们就能开打
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let held = 0;
  await page.route('**/_next/static/chunks/**', async (route) => {
    held++;
    await gate;
    await route.continue();
  });
  let gameLoads = 0;
  page.on('framenavigated', (f) => {
    if (f.url().includes('/games/jet/')) gameLoads++;
  });

  // 不等整页的 load 事件：游戏要是先报了"能玩了"，大厅脚本就在 load 之前开始要，而它们被上面卡着
  await page.goto(AD, { waitUntil: 'domcontentloaded' });
  await inGame(page, 'Game');
  // 遮罩已经让开，页面浏览和"游戏加载好"已经发给像素，这次打开也记上了加载时间
  await expect(page.locator('[data-k24-loading]')).toBeHidden(SLOW);
  await expect.poll(() => pixelEvents(page), SLOW).toEqual(['PageView', 'ViewContent']);
  await expect.poll(() => sent.visits.some((v) => typeof v.readyMs === 'number'), SLOW).toBe(true);
  expect(sent.visits[0]).toMatchObject({ game: 'jet', landing: true, adId: '4242', source: 'e2e' });
  // 大厅脚本是游戏报"能玩了"之后才开始要的
  await expect.poll(() => held, SLOW).toBeGreaterThan(0);
  const t = await timing(page);
  expect(t.readyAt).not.toBeNull();
  expect(t.firstChunkAt).toBeGreaterThanOrEqual(t.readyAt!);
  expect(sent.api).not.toContain('GET /v1/me');

  // 放行：大厅跑起来接手，游戏不重新加载，已经发过的不再发
  release();
  await expect.poll(() => sent.api.includes('GET /v1/me'), { timeout: 30_000 }).toBe(true);
  await expect(page.locator('[data-k24-loading]')).toHaveCount(0, SLOW);

  // 玩家动手：大厅收开局、操控够久后发 PlayedGame
  const box = (await page.getByTestId('game-frame').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height * 0.7;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await expect(async () => {
    for (let i = 0; i < 10; i++) {
      await page.mouse.move(cx + Math.sin(Date.now() / 300) * box.width * 0.25, cy);
      await page.waitForTimeout(100);
    }
    expect(await pixelEvents(page)).toContain('PlayedGame');
  }).toPass({ timeout: 40_000 });
  await page.mouse.up();
  await expect.poll(() => sent.events.includes('real_play'), SLOW).toBe(true);
  expect(sent.api).toContain('POST /v1/play/start');

  expect(await pixelEvents(page)).toEqual(['PageView', 'ViewContent', 'PlayedGame']);
  expect(count(sent.events, 'first_open')).toBe(1);
  expect(count(sent.events, 'game_start')).toBe(1);
  expect(count(sent.events, 'real_play')).toBe(1);
  expect(new Set(sent.visits.map((v) => v.id)).size).toBe(1);
  expect(count(sent.api, 'POST /v1/auth/guest')).toBe(1);
  expect(count(sent.api, 'POST /v1/sessions/start')).toBe(1);
  expect(gameLoads).toBe(1);
});

test('the same visitor coming back, and visitors who did not click an ad, get the lobby first as before', async ({
  page,
}) => {
  const sent = await watch(page);
  // 不是广告点击：进菜单，大厅脚本一开始就下
  await page.goto('/game/jet');
  await inGame(page, 'Menu');
  let t = await timing(page);
  expect(t.firstChunkAt).toBeLessThan(t.readyAt!);
  expect(await page.evaluate(() => '__k24t' in window)).toBe(false);
  await expect.poll(() => pixelEvents(page), SLOW).toEqual(['PageView', 'ViewContent']);
  await expect.poll(() => count(sent.events, 'game_start'), SLOW).toBe(1);

  // 同一台设备（已有账号）再点广告进来：直接开打照旧，但大厅先加载
  await page.goto(AD);
  await inGame(page, 'Game');
  t = await timing(page);
  expect(t.firstChunkAt).toBeLessThan(t.readyAt!);
  expect(await page.evaluate(() => '__k24t' in window)).toBe(false);
  await expect.poll(() => pixelEvents(page), SLOW).toEqual(['PageView', 'ViewContent']);
  await expect.poll(() => count(sent.events, 'game_start'), SLOW).toBe(2);
  expect(count(sent.api, 'POST /v1/auth/guest')).toBe(1);
});
