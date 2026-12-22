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
    videoGoals: [{ count: 1, reward: 50_000 }],
    videos: [{ id: 'e2e', url: 'https://video.e2e.test/clip.mp4', title: 'E2E clip', sec: 5 }],
  });
});

test('task hall: guest sees sign-up prompts; registered player claims daily login and opens a video', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('task-hall-entry').click();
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
  await page.getByTestId('task-hall-entry').click();
  await expect(page.getByTestId('invite-link')).toContainText('inv=');
  await page.getByTestId('task-daily').getByRole('button').click();
  await expect(page.getByTestId('task-daily')).toContainText(/Claimed|ले लिया/);

  // 视频：打开播放窗口（无头浏览器里不一定能真的播，只检查窗口和倒计时）
  await page.route('https://video.e2e.test/**', (route) =>
    route.fulfill({ status: 404, body: '' }),
  );
  await page.getByTestId('task-video-start').click();
  await expect(page.getByTestId('task-video')).toBeVisible();
  await expect(page.getByTestId('task-video-left')).toBeVisible();

  // 看满达标次数后（这里直接调接口看一次），入口出现可领提示，弹窗里自动出现领取按钮
  const token2 = r.token as string;
  const post = async (path: string, body: unknown) =>
    (
      await fetch(`${API}/v1${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token2}` },
        body: JSON.stringify(body),
      })
    ).json();
  const w = await post('/tasks/video/start', {});
  await new Promise((done) => setTimeout(done, 5200));
  expect((await post('/tasks/video/claim', { watchId: w.watchId })).granted).toBe(true);
  await page.reload();
  await expect(page.getByTestId('task-hall-ready')).toContainText('1');
  await page.getByTestId('task-hall-entry').click();
  const goal = page.getByTestId('task-goal-1');
  await goal.getByRole('button').click();
  await expect(goal).toContainText('Claimed');
  await expect(page.getByTestId('task-hall-ready')).toHaveCount(0);
});
