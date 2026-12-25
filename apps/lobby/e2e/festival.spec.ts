import { expect, test, type Page } from '@playwright/test';

/**
 * 节日活动·砸金蛋（components/Festival.tsx、lib/festival.ts）。
 * 配置和结果用拦截请求模拟，不改共用的 sun-api 设置；发奖、次数、预算在 services/sun-api/test/festival.test.ts。
 */
const API = process.env.SUN_API_E2E ?? '';
test.skip(!API, '需要 SUN_API_E2E 指向一个运行中的 sun-api');

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const PROMO = {
  bonus: { guestStart: 0, register: 0 },
  ads: { enabled: false },
  hype: { enabled: false },
};
const PRIZES = [
  {
    id: 'p1',
    nameEn: '5,000 Sun',
    nameHi: '5,000 Sun',
    kind: 'sun',
    amount: 5000,
    pct: 99,
    big: false,
  },
  { id: 'p5', nameEn: 'Jackpot', nameHi: 'जैकपॉट', kind: 'sun', amount: 500000, pct: 1, big: true },
];
const STATE = {
  active: true,
  eventId: 'e2e',
  titleEn: 'Golden Egg',
  titleHi: 'सुनहरा अंडा',
  endAt: null,
  serverNow: Date.now(),
  registered: true,
  allowed: true,
  hammers: 2,
  drawn: 0,
  perDay: 3,
  playsPerHammer: 3,
  playsToNext: 3,
  nextAt: Date.now() + 3600_000,
  prizes: PRIZES,
};

async function open(
  page: Page,
  o: { festival?: object; state?: object; lang?: string; draw?: object },
) {
  await page.addInitScript((l) => localStorage.setItem('k24_lang', l), o.lang ?? 'en');
  await page.route('**/v1/promo', (r) =>
    r.fulfill({
      headers: CORS,
      json: { ...PROMO, ...(o.festival ? { festival: o.festival } : {}) },
    }),
  );
  let draws = 0;
  await page.route('**/v1/festival?*', (r) => r.fulfill({ headers: CORS, json: o.state ?? STATE }));
  await page.route('**/v1/festival', (r) => r.fulfill({ headers: CORS, json: o.state ?? STATE }));
  await page.route('**/v1/festival/draw', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    draws++;
    if (o.draw) return r.fulfill({ headers: CORS, json: o.draw });
    return r.fulfill({
      headers: CORS,
      json: {
        ok: true,
        prize: draws === 1 ? PRIZES[0] : PRIZES[1],
        balance: 123456,
        hammers: 2 - draws,
        drawn: draws,
        perDay: 3,
      },
    });
  });
  await page.goto('/');
  await expect(page.getByTestId('logo-sun')).toBeVisible();
  return { draws: () => draws };
}

test('活动没开：没有入口，顶栏和平时一样', async ({ page }) => {
  await open(page, { festival: { active: false, testers: false } });
  await page.waitForTimeout(800);
  await expect(page.getByTestId('festival-entry')).toHaveCount(0);
});

test('旧服务端（promo 里没有 festival）：没有入口，不报错', async ({ page }) => {
  await open(page, {});
  await page.waitForTimeout(800);
  await expect(page.getByTestId('festival-entry')).toHaveCount(0);
});

test('入口不挤动 logo 和顶栏其他东西', async ({ page }) => {
  await open(page, { festival: { active: false } });
  const box = async (id: string) =>
    (await page.getByTestId(id).filter({ visible: true }).first().boundingBox())!;
  const before = { logo: await box('logo-sun'), bucket: await box('sun-bucket') };
  const mobile = (page.viewportSize()?.width ?? 0) < 768;
  await page.unrouteAll();
  await open(page, { festival: { active: true, titleEn: 'Golden Egg', titleHi: '' } });
  await expect(page.getByTestId('festival-entry')).toBeVisible();
  const after = { logo: await box('logo-sun'), bucket: await box('sun-bucket') };
  expect(after.logo).toEqual(before.logo);
  // 电脑端入口排在 logo 和搜索框之间，右边的阳光桶不动；手机上入口是叠上去的，什么都不动
  expect(after.bucket).toEqual(before.bucket);
  if (mobile) {
    const e = await box('festival-entry');
    expect(e.x).toBeGreaterThan(after.logo.x + after.logo.width);
    expect(e.x + e.width).toBeLessThan(page.viewportSize()!.width - 40);
  }
});

test('有锤子：红点、砸蛋、出奖、再砸出大奖', async ({ page }) => {
  const api = await open(page, { festival: { active: true, titleEn: 'Golden Egg', titleHi: '' } });
  await expect(page.getByTestId('festival-dot')).toHaveText('2');
  await page.getByTestId('festival-entry').click();
  const modal = page.getByTestId('festival-modal');
  await expect(modal).toBeVisible();
  await expect(page.getByTestId('festival-hammers')).toContainText('2');
  await modal.getByTestId('festival-prizes').locator('summary').click();
  await expect(modal.getByTestId('festival-prizes')).toContainText('99%');
  await expect(modal.getByTestId('festival-prizes')).toContainText('Jackpot');

  await page.getByTestId('festival-egg').click();
  await expect(page.getByTestId('festival-prize')).toContainText('5,000');
  expect(api.draws()).toBe(1);
  await expect(page.getByTestId('festival-dot')).toHaveText('1');
  await expect(page.getByTestId('festival-next')).toContainText('Smash again');
  await page.getByTestId('festival-next').click();
  await page.getByTestId('festival-egg').click();
  await expect(page.getByTestId('festival-prize')).toContainText('5,00,000');
  await expect(page.getByTestId('festival-next')).toHaveText('OK');
  await page.getByTestId('festival-next').click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByTestId('festival-dot')).toHaveCount(0);
  expect(api.draws()).toBe(2);
});

test('圣诞装扮只叠在画面上：开关前后位置不变，不挡点击', async ({ page }) => {
  const ids = ['festival-modal', 'festival-egg', 'festival-status', 'festival-prizes'];
  const layout = async (xmas: string) => {
    // 入口的网址参数决定装扮开关
    await page.unrouteAll();
    await page.addInitScript(
      (x) => history.replaceState(null, '', `${location.pathname}?xmas=${x}`),
      xmas,
    );
    await open(page, { festival: { active: true, titleEn: 'Golden Egg', titleHi: '' } });
    const entry = await page.getByTestId('festival-entry').boundingBox();
    await page.getByTestId('festival-entry').click();
    await expect(page.getByTestId('festival-hammers')).toBeVisible();
    return [entry, ...(await Promise.all(ids.map((id) => page.getByTestId(id).boundingBox())))];
  };
  const plain = await layout('0');
  await expect(page.getByTestId('festival-xmas')).toBeHidden();
  expect(await layout('1')).toEqual(plain);
  await expect(page.getByTestId('festival-xmas')).toBeVisible();
  await page.getByTestId('festival-egg').click();
  await expect(page.getByTestId('festival-prize')).toContainText('5,000');
});

test('圣诞装饰日期：12 月 20 日到 1 月 3 日，首页和金蛋一起', async ({ page }) => {
  for (const [day, on] of [
    ['2026-12-19T23:00:00', false],
    ['2026-12-31T12:00:00', true],
    ['2027-01-03T23:00:00', true],
    ['2027-01-04T01:00:00', false],
  ] as const) {
    await page.clock.setSystemTime(new Date(day));
    await page.unrouteAll();
    await open(page, { festival: { active: true, titleEn: 'Golden Egg', titleHi: '' } });
    await expect(page.getByTestId('xmas-lights')).toBeVisible({ visible: on });
    await page.getByTestId('festival-entry').click();
    await expect(page.getByTestId('festival-hammers')).toBeVisible();
    await expect(page.getByTestId('festival-xmas')).toBeVisible({ visible: on });
  }
});

test('连点金蛋只发一次请求', async ({ page }) => {
  const api = await open(page, { festival: { active: true, titleEn: 'Golden Egg', titleHi: '' } });
  await page.getByTestId('festival-entry').click();
  const egg = page.getByTestId('festival-egg');
  await egg.click();
  await egg.click({ force: true }).catch(() => {});
  await egg.click({ force: true }).catch(() => {});
  await expect(page.getByTestId('festival-prize')).toBeVisible();
  expect(api.draws()).toBe(1);
});

test('没锤子：提示再玩几局；印地语', async ({ page }) => {
  await open(page, {
    festival: { active: true, titleEn: 'Golden Egg', titleHi: 'सुनहरा अंडा' },
    state: { ...STATE, hammers: 0, playsToNext: 2 },
    lang: 'hi',
  });
  await expect(page.getByTestId('festival-dot')).toHaveCount(0);
  await page.getByTestId('festival-entry').click();
  await expect(page.getByTestId('festival-modal')).toContainText('सुनहरा अंडा');
  await expect(page.getByTestId('festival-status')).toContainText('2');
  await expect(page.getByTestId('festival-egg')).toBeDisabled();
  await expect(page.getByTestId('festival-watch')).toHaveCount(0);
  await page.getByTestId('festival-play').click();
  await expect(page.getByTestId('festival-modal')).toHaveCount(0);
});

test('没锤子、今天还没攒：规则不重复写；有礼品奖时奖品表下面说明怎么领', async ({ page }) => {
  await open(page, {
    festival: { active: true, titleEn: 'Golden Egg', titleHi: '' },
    state: {
      ...STATE,
      hammers: 0,
      playsToNext: 3,
      prizes: [
        ...PRIZES,
        { id: 'g', nameEn: 'Recharge', nameHi: '', kind: 'digital', amount: 0, pct: 0, big: true },
      ],
    },
  });
  await page.getByTestId('festival-entry').click();
  await expect(page.getByTestId('festival-status')).toContainText('Play 3 more games');
  await expect(page.getByTestId('festival-how')).toHaveCount(0);
  await page.getByTestId('festival-prizes').locator('summary').click();
  await expect(page.getByTestId('festival-gift-how')).toContainText('My prizes');
});

test('看视频也给锤子：提示再看几条，按钮打开任务大厅', async ({ page }) => {
  await open(page, {
    festival: { active: true, titleEn: 'Golden Egg', titleHi: '' },
    state: { ...STATE, hammers: 0, playsToNext: 2, videosPerHammer: 5, videosToNext: 3 },
  });
  await page.getByTestId('festival-entry').click();
  await expect(page.getByTestId('festival-status')).toContainText('watch 3 more videos');
  await expect(page.getByTestId('festival-modal')).toContainText('or watch 5 videos');
  await page.getByTestId('festival-watch').click();
  await expect(page.getByTestId('festival-modal')).toHaveCount(0);
  await expect(page.getByTestId('task-hall')).toBeVisible();
});

test('游客：提示先注册', async ({ page }) => {
  await open(page, {
    festival: { active: true, titleEn: 'Golden Egg', titleHi: '' },
    state: { ...STATE, registered: false, allowed: false, hammers: 0 },
  });
  await page.getByTestId('festival-entry').click();
  await expect(page.getByTestId('festival-signup')).toBeVisible();
  await expect(page.getByTestId('festival-egg')).toBeDisabled();
});

test('测试账号：活动关着，只有接口说可以的人看到入口', async ({ page }) => {
  await open(page, { festival: { active: false, testers: true }, state: { ...STATE, test: true } });
  await expect(page.getByTestId('festival-entry')).toBeVisible();
  await page.unrouteAll();
  await open(page, {
    festival: { active: false, testers: true },
    state: { active: false, phase: 'off' },
  });
  await page.waitForTimeout(800);
  await expect(page.getByTestId('festival-entry')).toHaveCount(0);
});

test('第一次来、还没有账号：点金蛋直接提示注册，不卡在重试', async ({ page }) => {
  // 拦住游客账号的创建，页面上就一直没有账号
  await page.route('**/v1/auth/guest', (r) =>
    r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: CORS }) : r.abort(),
  );
  await open(page, { festival: { active: true, titleEn: 'Golden Egg', titleHi: '' } });
  await page.getByTestId('festival-entry').click();
  await expect(page.getByTestId('festival-modal')).toContainText('Golden Egg');
  await expect(page.getByTestId('festival-signup')).toBeVisible();
});

// ---------- 实物奖 ----------

const TOY = {
  id: 'toy',
  nameEn: 'Sunny plush toy',
  nameHi: 'सनी सॉफ्ट टॉय',
  kind: 'item',
  amount: 0,
  pct: 1,
  big: true,
};
const CLAIM = { id: 'c1', prizeEn: TOY.nameEn, prizeHi: TOY.nameHi, status: 'pending', at: 1 };

/** 模拟领奖记录接口：记下玩家交上来的地址，之后列表里就是 submitted */
async function claims(page: Page, first: object[]) {
  const st: { items: Record<string, unknown>[]; sent: Record<string, unknown> | null } = {
    items: first as Record<string, unknown>[],
    sent: null,
  };
  await page.route('**/v1/festival/claims', (r) =>
    r.fulfill({ headers: CORS, json: { items: st.items } }),
  );
  await page.route('**/v1/festival/claims/*/address', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    st.sent = r.request().postDataJSON();
    const id = r.request().url().split('/').at(-2);
    st.items = st.items.map((c) => (c.id === id ? { ...c, ...st.sent, status: 'submitted' } : c));
    return r.fulfill({ headers: CORS, json: { ok: true, status: 'submitted' } });
  });
  return st;
}

test('砸中实物：不加阳光，填收货信息，我的奖品里看得到', async ({ page }) => {
  const st = await claims(page, [CLAIM]);
  await open(page, {
    festival: { active: true, titleEn: 'Golden Egg', titleHi: '' },
    state: { ...STATE, hammers: 1, prizes: [...PRIZES, TOY] },
    draw: { ok: true, prize: TOY, claimId: 'c1', balance: 123456, hammers: 0, drawn: 1, perDay: 3 },
  });
  await page.getByTestId('festival-entry').click();
  await page.getByTestId('festival-egg').click();
  await expect(page.getByTestId('festival-prize')).toContainText('Sunny plush toy');
  await expect(page.getByTestId('festival-prize')).not.toContainText('+0');
  // 没填地址：入口红点提醒
  await expect(page.getByTestId('festival-dot')).toHaveText('!');
  await page.getByTestId('festival-fill').click();
  const form = page.getByTestId('festival-address');
  await expect(form).toContainText('Sunny plush toy');
  await expect(form.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute(
    'href',
    /\/privacy/,
  );

  // 没填全：本地就拦住，不发请求
  await page.getByTestId('festival-addr-name').fill('Asha Devi');
  await page.getByTestId('festival-addr-save').click();
  await expect(page.getByTestId('festival-addr-error')).toContainText('phone');
  expect(st.sent).toBeNull();

  await page.getByTestId('festival-addr-phone').fill('98765 43210');
  await page.getByTestId('festival-addr-line1').fill('12 MG Road');
  await page.getByTestId('festival-addr-city').fill('Pune');
  await page.getByTestId('festival-addr-state').fill('Maharashtra');
  await page.getByTestId('festival-addr-pin').fill('411001');
  await page.getByTestId('festival-addr-save').click();
  await expect(page.getByTestId('festival-claim')).toHaveAttribute('data-status', 'submitted');
  expect(st.sent).toMatchObject({ name: 'Asha Devi', line1: '12 MG Road', pin: '411001' });
  await expect(page.getByTestId('festival-claim')).toContainText('12 MG Road');
  await expect(page.getByTestId('festival-claim-edit')).toHaveText('Edit details');
  // 返回金蛋
  await page.getByTestId('festival-claims-back').click();
  await expect(page.getByTestId('festival-egg')).toBeVisible();
});

test('活动结束后：还有没领完的实物，入口留着，点开是我的奖品', async ({ page }) => {
  await claims(page, [
    CLAIM,
    { ...CLAIM, id: 'c2', prizeEn: 'Cricket cap', status: 'shipped', tracking: 'DL123456' },
  ]);
  await open(page, {
    festival: { active: false, testers: true },
    state: { active: false, phase: 'ended', pendingClaims: 1, openClaims: 2 },
  });
  await expect(page.getByTestId('festival-dot')).toHaveText('!');
  await page.getByTestId('festival-entry').click();
  const modal = page.getByTestId('festival-modal');
  await expect(modal).toContainText('My prizes');
  await expect(modal.getByTestId('festival-egg')).toHaveCount(0);
  await expect(modal.getByTestId('festival-claim')).toHaveCount(2);
  await expect(modal).toContainText('DL123456');
  await expect(modal.getByTestId('festival-claim-edit')).toHaveCount(1);
});

test('印地语：实物和表单都是印地语', async ({ page }) => {
  await claims(page, [CLAIM]);
  await open(page, {
    lang: 'hi',
    festival: { active: false, testers: true },
    state: { active: false, phase: 'ended', pendingClaims: 1, openClaims: 1 },
  });
  await page.getByTestId('festival-entry').click();
  await expect(page.getByTestId('festival-claim')).toContainText('सनी सॉफ्ट टॉय');
  await page.getByTestId('festival-claim-edit').click();
  await expect(page.getByTestId('festival-address')).toContainText('पिन कोड');
});

test('线上奖品（会员、话费）：只填充值账号，发放后看到兑换码', async ({ page }) => {
  const card = { ...TOY, id: 'prime', nameEn: 'Prime 1 month', kind: 'digital' };
  const st = await claims(page, [
    { ...CLAIM, kind: 'digital', prizeEn: card.nameEn },
    {
      ...CLAIM,
      id: 'c9',
      kind: 'digital',
      prizeEn: 'Gift code',
      status: 'shipped',
      tracking: 'CODE-1234',
    },
  ]);
  await open(page, {
    festival: { active: true, titleEn: 'Golden Egg', titleHi: '' },
    state: { ...STATE, hammers: 1, prizes: [...PRIZES, card] },
    draw: { ok: true, prize: card, claimId: 'c1', balance: 1, hammers: 0, drawn: 1, perDay: 3 },
  });
  await page.getByTestId('festival-entry').click();
  await page.getByTestId('festival-egg').click();
  await expect(page.getByTestId('festival-prize')).toContainText('Prime 1 month');
  await expect(page.getByTestId('festival-fill')).toHaveText('Add account details');
  await page.getByTestId('festival-fill').click();
  // 不问地址，只有账号和备注
  await expect(page.getByTestId('festival-address')).toHaveCount(0);
  const form = page.getByTestId('festival-account');
  await expect(form.locator('input')).toHaveCount(2);
  await page.getByTestId('festival-addr-save').click();
  await expect(page.getByTestId('festival-addr-error')).toBeVisible();
  expect(st.sent).toBeNull();
  await page.getByTestId('festival-addr-account').fill('9876543210');
  await page.getByTestId('festival-addr-remark').fill('Jio prepaid');
  await page.getByTestId('festival-addr-save').click();
  await expect(page.getByTestId('festival-claim')).toHaveCount(2);
  expect(st.sent).toEqual({ account: '9876543210', remark: 'Jio prepaid' });
  await expect(page.getByTestId('festival-claims')).toContainText('CODE-1234');
});
