import { expect, test, type Page } from '@playwright/test';
import { dismissHowTo } from './helpers';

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
  o: { festival?: object; state?: object; lang?: string; draw?: object; path?: string },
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
  await page.goto(o.path ?? '/');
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
  // 奖品列表已经拿掉：奖品在六个蛋揭晓时亮出来
  await expect(modal.getByTestId('festival-prizes')).toHaveCount(0);

  await page.getByTestId('festival-egg').first().click();
  await expect(page.getByTestId('festival-prize')).toContainText('5,000');
  // 恭喜中奖的贺卡在屏幕正中，不超出屏幕
  await expect(page.getByTestId('festival-congrats-title')).toContainText('Badhaai Ho!');
  await expect(page.getByTestId('festival-congrats')).toContainText('Added to your Sun wallet');
  await page.waitForTimeout(1100);
  const card = (await page.getByTestId('festival-prize').boundingBox())!;
  const vp = page.viewportSize()!;
  expect(Math.abs(card.x + card.width / 2 - vp.width / 2)).toBeLessThan(4);
  expect(card.y).toBeGreaterThan(0);
  expect((await page.getByTestId('festival-next').boundingBox())!.y).toBeLessThan(vp.height - 40);
  expect(api.draws()).toBe(1);
  await expect(page.getByTestId('festival-dot')).toHaveText('1');
  await expect(page.getByTestId('festival-next')).toHaveText('Smash again (1 left)');
  await page.getByTestId('festival-next').click();
  await page.getByTestId('festival-egg').first().click();
  await expect(page.getByTestId('festival-prize')).toContainText('5,00,000');
  // 锤子用完但今天还能再拿：按钮带回金蛋那页，看怎么拿次数
  await expect(page.getByTestId('festival-next')).toHaveText('Get more hammers');
  await page.getByTestId('festival-next').click();
  await expect(page.getByTestId('festival-congrats')).toHaveCount(0);
  await expect(page.getByTestId('festival-status')).toContainText('Play 3 more games');
  await modal.getByRole('button', { name: 'Close' }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByTestId('festival-dot')).toHaveCount(0);
  expect(api.draws()).toBe(2);
});

test('圣诞装扮只叠在画面上：开关前后位置不变，不挡点击', async ({ page }) => {
  const ids = ['festival-modal', 'festival-board', 'festival-status', 'festival-how'];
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
  await page.getByTestId('festival-egg').first().click();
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

test('后台填了未砸中展示奖品：其余五个蛋从那张表里显示', async ({ page }) => {
  const showcase = [
    { kind: 'gift', nameEn: 'Showcase Phone', nameHi: '', amount: 0 },
    { kind: 'sun', nameEn: '', nameHi: '', amount: 77000 },
  ];
  await open(page, {
    festival: { active: true, titleEn: 'Golden Egg', titleHi: '' },
    state: { ...STATE, showcase },
  });
  await page.getByTestId('festival-entry').click();
  await page.getByTestId('festival-egg').nth(2).click();
  const shown = page.getByTestId('festival-egg-prize');
  await expect(shown).toHaveCount(6);
  // 砸的那个仍是真正中的奖
  await expect(shown.nth(2)).toHaveAttribute('data-won', 'true');
  await expect(shown.nth(2)).toContainText('5,000');
  // 其余五个只出现表里的两样，奖池里的 Jackpot（5,00,000）不再出现
  const dim = page.locator('[data-testid="festival-egg-prize"][data-won="false"]');
  await expect(dim).toHaveCount(5);
  for (const t of await dim.allTextContents()) expect(['Showcase Phone', '77,000']).toContain(t);
  await expect(dim.filter({ hasText: 'Showcase Phone' }).first()).toBeVisible();
  await expect(dim.filter({ hasText: '77,000' }).first()).toBeVisible();
});

test('次数规则写在弹窗里；点转发后多 2 把锤子', async ({ page }) => {
  const rules = {
    playsPerHammer: 2,
    firstPlayHammer: false,
    minPlaySec: 15,
    playHammersPerDay: 5,
    videosPerHammer: 1,
    videoHammersPerDay: 3,
    videosToNext: 1,
    shareHammers: 2,
  };
  const before = { ...STATE, ...rules, hammers: 0, playsToNext: 2, shared: false, canShare: true };
  await open(page, {
    festival: { active: true, titleEn: 'Golden Egg', titleHi: '' },
    state: before,
  });
  let shares = 0;
  await page.route('**/v1/festival/share', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    shares++;
    return r.fulfill({
      headers: CORS,
      json: { ...before, hammers: 2, shared: true, canShare: false },
    });
  });
  // 不真的连 WhatsApp：新窗口拦下来，只看打开的地址
  await page
    .context()
    .route('https://wa.me/**', (r) => r.fulfill({ contentType: 'text/html', body: 'wa' }));
  await page.reload();
  await page.getByTestId('festival-entry').click();
  // 玩法说明默认收起，点开才看得到
  const how = page.getByTestId('festival-how');
  await expect(how.locator('li').first()).toBeHidden();
  await page.getByTestId('festival-how-toggle').click();
  await expect(how.locator('li').first()).toBeVisible();
  await expect(how).toContainText('Finish 2 games (15s+ each): 1 hammer, up to 5 a day');
  await expect(how).toContainText('Watch a video in Tasks: 1 hammer, up to 3 a day');
  await expect(how).toContainText('Share on WhatsApp: 2 hammers, once a day');
  await expect(page.getByTestId('festival-status')).toContainText(
    'Play 2 more games or watch 1 more video or share to get a hammer',
  );
  const share = page.getByTestId('festival-share');
  await expect(share).toContainText('Share on WhatsApp +2');
  const [popup] = await Promise.all([page.waitForEvent('popup'), share.click()]);
  await popup.waitForURL(/wa\.me/);
  expect(decodeURIComponent(popup.url())).toContain('utm_source=share');
  await popup.close();
  await expect(page.getByTestId('festival-hammers')).toContainText('2');
  await expect(page.getByTestId('festival-share')).toHaveCount(0);
  expect(shares).toBe(1);
});

test('六个金蛋：砸哪个哪个亮出中的奖，其余五个暗色亮出别的奖', async ({ page }) => {
  await open(page, { festival: { active: true, titleEn: 'Golden Egg', titleHi: '' } });
  await page.getByTestId('festival-entry').click();
  const eggs = page.getByTestId('festival-egg');
  await expect(eggs).toHaveCount(6);
  await expect(page.getByTestId('festival-egg-prize')).toHaveCount(0);
  await eggs.nth(4).click();
  const shown = page.getByTestId('festival-egg-prize');
  await expect(shown).toHaveCount(6);
  // 只有砸的那个是亮的，里面是真正中的奖；其余是奖池里别的奖
  await expect(page.locator('[data-testid="festival-egg-prize"][data-won="true"]')).toHaveCount(1);
  await expect(shown.nth(4)).toHaveAttribute('data-won', 'true');
  await expect(shown.nth(4)).toContainText('5,000');
  await expect(shown.nth(0)).toHaveAttribute('data-won', 'false');
  await expect(shown.nth(0)).toContainText('5,00,000');
  // 揭晓一会儿后才弹贺卡，贺卡里的奖和亮着的蛋一致
  await expect(page.getByTestId('festival-prize')).toContainText('5,000');
  // 再砸一次：六个蛋恢复原样
  await page.getByTestId('festival-next').click();
  await expect(page.getByTestId('festival-egg-prize')).toHaveCount(0);
  await expect(eggs).toHaveCount(6);
});

test('连点金蛋只发一次请求', async ({ page }) => {
  const api = await open(page, { festival: { active: true, titleEn: 'Golden Egg', titleHi: '' } });
  await page.getByTestId('festival-entry').click();
  const egg = page.getByTestId('festival-egg').first();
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
  await expect(page.getByTestId('festival-egg').first()).toBeDisabled();
  await expect(page.getByTestId('festival-watch')).toHaveCount(0);
  await page.getByTestId('festival-play').click();
  await expect(page.getByTestId('festival-modal')).toHaveCount(0);
});

test('没锤子、今天还没攒：规则不重复写', async ({ page }) => {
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
  // 规则三行：玩游戏、看视频、转发（旧服务端没给的项不显示）
  await expect(page.getByTestId('festival-how')).toContainText('Finish 3 games');
  await expect(page.getByTestId('festival-share')).toHaveCount(0);
});

test('看视频也给锤子：提示再看几条，按钮打开任务大厅', async ({ page }) => {
  await open(page, {
    festival: { active: true, titleEn: 'Golden Egg', titleHi: '' },
    state: { ...STATE, hammers: 0, playsToNext: 2, videosPerHammer: 5, videosToNext: 3 },
  });
  await page.getByTestId('festival-entry').click();
  await expect(page.getByTestId('festival-status')).toContainText('watch 3 more videos');
  await expect(page.getByTestId('festival-modal')).toContainText(
    'Watch 5 videos in Tasks: 1 hammer',
  );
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
  await expect(page.getByTestId('festival-egg').first()).toBeDisabled();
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
  await page.getByTestId('festival-egg').first().click();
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
  // 填过资料、后台还没发放：显示审核中
  await expect(page.getByTestId('festival-claim-review')).toHaveText('Under review');
  // 返回金蛋
  await page.getByTestId('festival-claims-back').click();
  await expect(page.getByTestId('festival-egg').first()).toBeVisible();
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
  await expect(modal.getByTestId('festival-board')).toHaveCount(0);
  await expect(modal.getByTestId('festival-claim')).toHaveCount(2);
  await expect(modal).toContainText('DL123456');
  await expect(modal.getByTestId('festival-claim-edit')).toHaveCount(1);
  // 没兑换的是金色小按钮「Claim」；后台发放后是灰色「Claimed」，点不了
  await expect(modal.getByTestId('festival-claim-edit')).toHaveText('Claim');
  await expect(modal.getByTestId('festival-claim-done')).toHaveCount(1);
  await expect(modal.getByTestId('festival-claim-done')).toContainText('Claimed');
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

test('线上奖品（不是话费）：什么都不用填，发放后看到兑换码', async ({ page }) => {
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
  await page.getByTestId('festival-egg').first().click();
  await expect(page.getByTestId('festival-prize')).toContainText('Prime 1 month');
  await expect(page.getByTestId('festival-hint')).toContainText('Nothing to fill in');
  await expect(page.getByTestId('festival-fill')).toHaveCount(0);
  await page.getByTestId('festival-next').click();
  await page.getByTestId('festival-mine').click();
  await expect(page.getByTestId('festival-claim')).toHaveCount(2);
  await expect(page.getByTestId('festival-claims')).toContainText('Nothing to fill in');
  await expect(page.getByTestId('festival-claim-edit')).toHaveCount(0);
  expect(st.sent).toBeNull();
  await expect(page.getByTestId('festival-claims')).toContainText('CODE-1234');
});

test('中了话费：贺卡有继续砸按钮；填写页是手机号栏，检查 10 位号码，有 Jio 说明', async ({
  page,
}) => {
  const recharge = {
    id: 'rc',
    nameEn: 'Mobile Recharge 199 (28 Days)',
    nameHi: 'मोबाइल रिचार्ज 199 (28 दिन)',
    kind: 'digital',
    amount: 0,
    pct: 0,
    big: true,
  };
  let sent: unknown = null;
  const row = {
    id: 'c1',
    kind: 'digital',
    prizeEn: recharge.nameEn,
    prizeHi: recharge.nameHi,
    at: 1,
  };
  await page.route('**/v1/festival/claims', (r) =>
    r.fulfill({
      headers: CORS,
      json: {
        items: [
          sent
            ? { ...row, status: 'submitted', name: '+919876543210' }
            : { ...row, status: 'pending' },
        ],
      },
    }),
  );
  await page.route('**/v1/festival/claims/c1/address', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    sent = r.request().postDataJSON();
    return r.fulfill({ headers: CORS, json: { ok: true, status: 'submitted' } });
  });
  await open(page, {
    festival: { active: true, titleEn: 'Golden Egg', titleHi: '' },
    state: { ...STATE, hammers: 5, prizes: [...PRIZES, recharge] },
    draw: {
      ok: true,
      prize: recharge,
      claimId: 'c1',
      balance: 1,
      hammers: 4,
      drawn: 1,
      perDay: 10,
    },
  });
  await page.getByTestId('festival-entry').click();
  await page.getByTestId('festival-egg').first().click();
  // 攒了多把锤子：按钮写着还剩几次
  await expect(page.getByTestId('festival-next')).toHaveText('🔨 Smash again (4 left)');
  await page.getByTestId('festival-fill').click();
  const form = page.getByTestId('festival-account');
  await expect(form).toContainText('Mobile number to recharge (10 digits after +91)');
  // 前面固定 +91，玩家只填后面 10 位
  await expect(page.getByTestId('festival-addr-cc')).toHaveText('+91');
  await expect(page.getByTestId('festival-jio-note')).toContainText('Jio numbers are supported');
  const input = page.getByTestId('festival-addr-account');
  await expect(input).toHaveAttribute('type', 'tel');
  await input.fill('12345');
  await page.getByTestId('festival-addr-save').click();
  await expect(page.getByTestId('festival-addr-error')).toContainText('10-digit');
  expect(sent).toBeNull();
  await input.fill('+91 98765 43210');
  await page.getByTestId('festival-addr-save').click();
  // 粘贴进来的 +91 自动去掉，保存时统一带一个 +91
  await expect.poll(() => sent).toEqual({ account: '+919876543210', remark: '' });
  // 再点修改：栏里回填的是后面 10 位，不会变成两个 +91
  await page.getByTestId('festival-claim-edit').click();
  await expect(page.getByTestId('festival-addr-account')).toHaveValue('9876543210');
});

// ---------- 游戏页 ----------

test('手机游戏页：游戏下面什么都没有，一屏放下；电脑端照旧', async ({ page }, info) => {
  await open(page, { path: '/game/bazaar', festival: { active: false } });
  await dismissHowTo(page);
  await page.getByTestId('exit-fullscreen').click(); // 进来默认全屏，退出后看页面本身
  const below = page.getByTestId('below-stage');
  const footer = page.locator('[data-site-footer]');
  if (info.project.name !== 'mobile') {
    await expect(below).toBeVisible();
    await expect(footer).toBeVisible();
    return;
  }
  await expect(below).toBeHidden();
  await expect(footer).toBeHidden();
  const [doc, view] = await page.evaluate(() => [
    document.documentElement.scrollHeight,
    window.innerHeight,
  ]);
  expect(doc).toBeLessThanOrEqual(view + 1);
});

test('游戏页的金蛋：进游戏、玩的时候在顶上窄条里，结算面板出来挂在面板右上角；退出全屏也有', async ({
  page,
}) => {
  await open(page, {
    path: '/game/bazaar',
    festival: { active: true, titleEn: 'Golden Egg', titleHi: '' },
  });
  await dismissHowTo(page);
  const entry = page.getByTestId('festival-entry').locator('visible=true');
  // 游戏主页：窄条里是"金蛋 + 活动名"的金色胶囊
  await expect(entry).toHaveCount(1, { timeout: 60_000 });
  await expect(entry).toContainText('Golden Egg');
  await expect(entry.getByTestId('festival-dot')).toHaveText('2');
  const frame = (await page.getByTestId('game-frame').boundingBox())!;
  const above = async () => {
    const b = await entry.boundingBox();
    return b ? b.y + b.height : 9999;
  };
  expect(await above()).toBeLessThanOrEqual(frame.y + 1);
  // 开始一局：还在窄条里，缩成小蛋（不带字）
  const f = page.frames().find((x) => x.url().includes('/games/'))!;
  const send = (type: string, payload: object, id?: string) =>
    f.evaluate((m) => window.parent.postMessage(m, '*'), {
      type: `khelo24:${type}`,
      v: 1,
      payload,
      id,
    });
  await send('play', { op: 'start', level: 1, clientPlayId: `e2e-egg-${Date.now()}` }, 'egg-1');
  await expect(entry).not.toContainText('Golden Egg');
  expect(await above()).toBeLessThanOrEqual(frame.y + 1);
  await expect(entry).toHaveCount(1);
  // 一局结束：又变回带字的胶囊，仍在窄条里（游戏还没报面板位置）
  await send('gameOver', { level: 1, score: 10, cleared: 0 });
  await expect(entry).toContainText('Golden Egg');
  expect(await above()).toBeLessThanOrEqual(frame.y + 1);
  // 结算面板报了右上角：金蛋挂过去（中心对准报的位置），窄条里不再放
  await send('corner', { x: 0.82, y: 0.3, size: 0.12 });
  const egg = page.getByTestId('corner-egg');
  await expect(egg).toBeVisible();
  await expect(entry).toHaveCount(1);
  await expect(entry).not.toContainText('Golden Egg');
  await expect
    .poll(async () => {
      const b = (await egg.boundingBox())!;
      return [
        Math.round(((b.x + b.width / 2 - frame.x) / frame.width) * 100),
        Math.round(((b.y + b.height / 2 - frame.y) / frame.height) * 100),
      ];
    })
    .toEqual([82, 30]);
  // 面板关了：回到窄条里的胶囊
  await send('corner', {});
  await expect(egg).toHaveCount(0);
  await expect(entry).toContainText('Golden Egg');
  await send('corner', { x: 0.82, y: 0.3, size: 0.12 });
  await expect(egg).toBeVisible();
  await entry.click();
  await page.getByTestId('festival-egg').first().click();
  await expect(page.getByTestId('festival-prize')).toContainText('5,000');
  await page.getByTestId('festival-next').click();
  await page.getByTestId('festival-modal').getByRole('button', { name: 'Close' }).click();
  await expect(page.getByTestId('festival-modal')).toHaveCount(0);
  await page.getByTestId('exit-fullscreen').click();
  await expect(entry).toHaveCount(1);
});

test('玩完一局：游戏页的金蛋马上亮出红色数字', async ({ page }) => {
  let hammers = 0;
  await open(page, {
    path: '/game/bazaar',
    festival: { active: true, titleEn: 'Golden Egg', titleHi: '' },
  });
  await page.unroute('**/v1/festival?*');
  await page.route('**/v1/festival?*', (r) =>
    r.fulfill({ headers: CORS, json: { ...STATE, hammers, firstPlayHammer: true } }),
  );
  await page.reload();
  await dismissHowTo(page);
  const entry = page.getByTestId('festival-entry').locator('visible=true');
  await expect(entry).toHaveCount(1, { timeout: 60_000 });
  await expect(page.getByTestId('festival-dot')).toHaveCount(0);
  // 服务端算出第 1 局给了一把；大厅收到"这一局结束"就重新问
  hammers = 1;
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('k24:play-end', { detail: {} })));
  await expect(entry.getByTestId('festival-dot')).toHaveText('1');
});

test('活动没开：游戏页没有金蛋入口', async ({ page }) => {
  await open(page, { path: '/game/bazaar', festival: { active: false, testers: false } });
  await page.waitForTimeout(800);
  await expect(page.getByTestId('festival-entry')).toHaveCount(0);
});

test('兑奖链接：后台给奖品配了链接时，贺卡上的领奖按钮打开它', async ({ page }) => {
  const link = 'https://example.com/claim';
  const card = { ...TOY, id: 'prime', nameEn: 'Amazon Prime (1 Month)', kind: 'digital' };
  await claims(page, [{ ...CLAIM, kind: 'digital', prizeEn: card.nameEn, claimUrl: link }]);
  await open(page, {
    lang: 'hi',
    festival: { active: true, titleEn: 'Golden Egg', titleHi: '' },
    state: { ...STATE, hammers: 1, prizes: [...PRIZES, card] },
    draw: {
      ok: true,
      prize: { ...card, claimUrl: link },
      claimId: 'c1',
      balance: 1,
      hammers: 0,
      drawn: 1,
      perDay: 3,
    },
  });
  await page.getByTestId('festival-entry').click();
  await page.getByTestId('festival-egg').first().click();
  await expect(page.getByTestId('festival-congrats-title')).toContainText('बधाई हो!');
  await expect(page.getByTestId('festival-prize')).toContainText('आपने जीता:');
  const a = page.getByTestId('festival-congrats').getByTestId('festival-claim-link');
  await expect(a).toHaveText('इनाम लें');
  await expect(a).toHaveAttribute('href', link);
  await expect(a).toHaveAttribute('target', '_blank');
  // 不是话费，不用填资料；我的奖品里也有同一个链接
  await expect(page.getByTestId('festival-fill')).toHaveCount(0);
  await page.getByTestId('festival-next').click();
  await page.getByTestId('festival-mine').click();
  await expect(
    page.getByTestId('festival-claim').getByTestId('festival-claim-link'),
  ).toHaveAttribute('href', link);
});

test('游客（后台没勾"只有注册账号"）：不用注册直接砸', async ({ page }) => {
  await open(page, {
    festival: { active: true, titleEn: 'Golden Egg', titleHi: '' },
    state: { ...STATE, registered: false, allowed: true },
  });
  await page.getByTestId('festival-entry').click();
  await expect(page.getByTestId('festival-signup')).toHaveCount(0);
  await page.getByTestId('festival-egg').first().click();
  await expect(page.getByTestId('festival-congrats-title')).toBeVisible();
});
