import { expect, test } from '@playwright/test';

/**
 * 任务大厅冒烟（真 sun-api）：首页入口 → 弹窗；注册账号领每日登录、看视频领奖励、看到邀请链接。
 * 视频地址用拦截返回的小文件，不连外网。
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

// 不在 afterAll 里还原：mobile、desktop 两个项目并行跑，先跑完的一方还原会让另一方找不到视频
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
});

test('task hall: guest sees sign-up prompts; registered player claims daily login and opens a video', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('task-hall-entry').locator('visible=true').click();
  const hall = page.getByTestId('task-hall');
  await expect(hall.getByTestId('task-daily')).toBeVisible();
  // 注册那一行在注册奖励为 0 时不显示（CI 关了奖励），所以看按钮文字
  await expect(hall.getByTestId('task-daily')).toContainText('Sign up first');

  // 游客直接升级成注册账号（ID + 密码），再打开
  const token = await page.evaluate(() => localStorage.getItem('k24_sun_token'));
  const r = await (
    await fetch(`${API}/v1/auth/password/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ password: 'secret-pass-123' }),
    })
  ).json();
  await page.evaluate((t) => localStorage.setItem('k24_sun_token', t), r.token as string);
  await page.reload();
  await page.getByTestId('task-hall-entry').locator('visible=true').click();
  await expect(page.getByTestId('invite-link')).toContainText('inv=');
  await page.getByTestId('task-daily').getByRole('button').click();
  await expect(page.getByTestId('task-daily')).toContainText(/Claimed|ले लिया/);

  // 商家像素：放不出来的不算展示，放出来的那条只发到自己的像素
  const hits: string[] = [];
  await page.context().route(/facebook\.com/, (r) => {
    const q = new URL(r.request().url()).searchParams;
    hits.push(`${q.get('id')} ${q.get('ev')}`);
    return r.fulfill({ status: 204 });
  });
  await page
    .context()
    .route('**/v1/go?*', (r) => r.fulfill({ contentType: 'text/html', body: 'ok' }));

  // 全都放不出来：逐条换过去，最后给提示，能重试
  const tried: string[] = [];
  let okWorks = false;
  await page.route('https://video.e2e.test/**', (route) => {
    const id = new URL(route.request().url()).pathname.slice(1, -5);
    if (tried.at(-1) !== id) tried.push(id);
    if (id === 'ok' && okWorks)
      return route.fulfill({ path: 'e2e/fixtures/clip.webm', contentType: 'video/webm' });
    return id === 'blocked' ? route.abort('blockedbyclient') : route.fulfill({ status: 404 });
  });
  await page.getByTestId('task-video-start').click();
  const failed = page.getByTestId('task-video-failed');
  await expect(failed).toBeVisible();
  expect(tried).toEqual(['gone', 'blocked', 'ok']);

  // 重试：前两条还是不行，自动换到能放的那条，看完领奖
  okWorks = true;
  await failed.getByRole('button').click();
  // 先等旧窗口（也叫 E2E ok）换掉，再等换到能放的那条；反过来会在中途换片时就往下走
  await expect(failed).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'E2E ok' })).toBeVisible();
  // 竖版视频完整显示在中间，不盖住下面的倒计时
  const box = (await page.getByTestId('task-video-el').boundingBox())!;
  const bar = (await page.getByTestId('task-video-left').boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(bar.y);

  // 播放时点画面：新窗口打开商家链接，回来接着看
  // 先停住：短片只有 7 秒，慢机器上开新窗口时可能就放完了；回来后要自动接着放
  const clip = page.getByTestId('task-video-el');
  await clip.evaluate((v: HTMLVideoElement) => v.pause());
  const [shop] = await Promise.all([
    page.context().waitForEvent('page'),
    page.getByTestId('video-ad-link').click(),
  ]);
  await expect(shop).toHaveURL(/\/v1\/go\?p=video&c=ok&/);
  await expect.poll(() => hits).toEqual(['333333333333 SunQQAdView', '333333333333 SunQQAdClick']);
  await shop.close();
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))); // 无界面浏览器切标签不发 focus
  await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);

  // 没看完点 ×：先提醒，继续看不关窗口
  await page.getByTestId('task-video-close').click();
  const leave = page.getByTestId('task-video-leave');
  await expect(leave).toContainText('you get nothing');
  await leave.getByRole('button', { name: 'Keep watching' }).click();
  await expect(leave).toHaveCount(0);
  // 手机返回键也一样：先提醒，不直接关
  await page.goBack();
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Keep watching' }).click();
  await expect(leave).toHaveCount(0);

  // 看完自动结算，不用点领取；显示今日次数，回到任务大厅也是 1/30
  const result = page.getByTestId('task-video-result');
  await expect(result).toContainText('+10,000', { timeout: 20_000 });
  await expect(page.getByTestId('task-video-progress')).toHaveText('Today 1/30');
  await result.locator('a[href*="/v1/go?p=video&c=ok&"]').click();
  await expect.poll(() => hits.slice(2)).toEqual(['333333333333 SunQQAdClick']);
  await page.bringToFront();
  await result.getByRole('button', { name: 'Back to tasks' }).click();
  await expect(page.getByTestId('task-video-count')).toHaveText('Today 1/30');
  await expect(page.getByTestId('task-goal-5')).toContainText('1/5');

  // 看满达标次数后，入口出现可领提示，弹窗里自动出现领取按钮
  await page.reload();
  await expect(page.getByTestId('task-hall-ready').locator('visible=true')).toContainText('1');
  await page.getByTestId('task-hall-entry').locator('visible=true').click();
  const goal = page.getByTestId('task-goal-1');
  await goal.getByRole('button').click();
  await expect(goal).toContainText('Claimed');
  await expect(page.getByTestId('task-hall-ready')).toHaveCount(0);
});
