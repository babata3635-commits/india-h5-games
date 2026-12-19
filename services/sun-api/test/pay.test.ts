import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { hmacHex } from '../src/crypto';
import type { Env } from '../src/env';
import { mockWebhook, sortedJson } from '../src/pay-providers';
import { ADMIN, setup, type T } from './helpers';

const MOCK = 'test-mock-pay-secret-0123456789abcdef';
const BASE: Partial<Env> = {
  PAY_ENABLED: 'true',
  PAY_MOCK_SECRET: MOCK,
  PAY_RETURN_ORIGIN: 'https://lobby.test',
};
const STRIPE: Partial<Env> = {
  STRIPE_SECRET_KEY: 'sk_test_abc',
  STRIPE_WEBHOOK_SECRET: 'whsec_test_secret',
};
const RAZORPAY: Partial<Env> = {
  RAZORPAY_KEY_ID: 'rzp_test_abc',
  RAZORPAY_KEY_SECRET: 'rzp-secret',
  RAZORPAY_WEBHOOK_SECRET: 'rzp-webhook-secret',
};
const PAYPAL: Partial<Env> = {
  PAYPAL_CLIENT_ID: 'pp-client',
  PAYPAL_CLIENT_SECRET: 'pp-secret',
  PAYPAL_WEBHOOK_ID: 'WH-123',
};
const NOW: Partial<Env> = {
  NOWPAYMENTS_API_KEY: 'np-key',
  NOWPAYMENTS_IPN_SECRET: 'np-ipn-secret',
};

let t: T;
beforeAll(async () => {
  t = await setup(BASE);
});
afterAll(() => t.dispose());
afterEach(() => vi.unstubAllGlobals());

let n = 0;
const coid = () => `pay-test-${Date.now()}-${n++}`;
const balance = async (token: string) => (await t.call('GET', '/wallet', { token })).json.balance;

/** 直接往回调地址发请求（不带登录 token）。 */
async function webhook(
  provider: string,
  rawBody: string,
  headers: Record<string, string>,
  env: Partial<Env> = {},
) {
  const res = await t.app.request(
    `http://api.test/v1/pay/webhooks/${provider}`,
    { method: 'POST', headers: { 'cf-connecting-ip': '10.9.9.9', ...headers }, body: rawBody },
    { ...t.env, ...env },
  );
  return { status: res.status, json: (await res.json()) as { outcome?: string; error?: string } };
}

async function order(token: string, packageId: string, method: string, env: Partial<Env> = {}) {
  const r = await t.call('POST', '/pay/orders', {
    token,
    env,
    body: { packageId, method, clientOrderId: coid() },
  });
  expect(r.status, r.text).toBe(200);
  return r.json as { orderId: string; checkoutUrl: string; status: string; sun: number };
}

const row = (orderId: string) =>
  t.db.prepare('SELECT * FROM pay_orders WHERE id = ?').bind(orderId).first<{
    provider_ref: string;
    amount_minor: number;
    currency: string;
    status: string;
    sun_credited: number | null;
  }>();

/** 发一条签名正确的模拟「已付款」回调；fields 可以覆盖金额、币种等，用来测核对逻辑。 */
async function mockPaid(orderId: string, fields: Record<string, unknown> = {}) {
  const o = (await row(orderId))!;
  const hook = await mockWebhook(t.env, {
    type: 'paid',
    orderId,
    providerRef: o.provider_ref,
    amountMinor: o.amount_minor,
    currency: o.currency,
    ...fields,
  });
  return webhook('mock', hook.rawBody, Object.fromEntries(hook.headers));
}

/** 按 URL 片段给外部支付平台的请求配假响应，并记录收到的请求。 */
function stubFetch(routes: Array<[string, (init: RequestInit) => unknown]>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    for (const [frag, fn] of routes)
      if (url.includes(frag)) return new Response(JSON.stringify(fn(init)), { status: 200 });
    return new Response('{"error":"unexpected"}', { status: 500 });
  });
  return calls;
}

describe('充值总开关', () => {
  it('默认关闭：不列档位、不能下单、回调和模拟收银台都不存在', async () => {
    const off = { PAY_ENABLED: undefined, ...STRIPE, ...NOW };
    const g = await t.guest();
    const pk = await t.call('GET', '/pay/packages', { token: g.token, env: off });
    expect(pk.json).toMatchObject({ enabled: false, methods: [], packages: [] });
    const r = await t.call('POST', '/pay/orders', {
      token: g.token,
      env: off,
      body: { packageId: 'inr100', method: 'crypto', clientOrderId: coid() },
    });
    expect(r.json.error).toBe('PAY_UNAVAILABLE');
    expect((await webhook('mock', '{}', {}, off)).status).toBe(404);
    expect((await webhook('nowpayments', '{}', {}, off)).status).toBe(404);
    // 开关打开前下的单（这里用打开时下单模拟）在关闭后也打不开模拟收银台
    const o = await order(g.token, 'inr100', 'test');
    expect((await t.app.request(o.checkoutUrl, {}, { ...t.env, ...off })).status).toBe(404);
    expect(await balance(g.token)).toBe(0);
  });
});

describe('档位和支付方式', () => {
  it('没配密钥的渠道不出现；测试模式只开模拟渠道', async () => {
    const g = await t.guest();
    const r = await t.call('GET', '/pay/packages', { token: g.token });
    expect(r.json.testMode).toBe(true);
    // 没接通的也列出来（灰色），模拟渠道只在启用时出现
    expect(r.json.methods.map((m: { id: string }) => m.id)).toEqual([
      'upi',
      'card',
      'google_pay',
      'apple_pay',
      'paypal',
      'crypto',
      'test',
    ]);
    expect(
      r.json.methods
        .filter((m: { available: boolean }) => m.available)
        .map((m: { id: string }) => m.id),
    ).toEqual(['test']);
    const live = await t.call('GET', '/pay/packages', {
      token: g.token,
      env: { PAY_MODE: 'live' },
    });
    expect(live.json.methods.map((m: { id: string }) => m.id)).not.toContain('test');
    expect(r.json.packages).toHaveLength(7);
    expect(r.json.packages[0]).toMatchObject({
      id: 'inr50',
      inr: 50,
      sun: 150000,
      bonus: 100000,
      firstOnly: true,
      available: true,
    });
  });

  it('配了密钥后按渠道开放；正式密钥在测试模式下不生效，正式模式下模拟渠道关闭', async () => {
    const g = await t.guest();
    const ids = async (env: Partial<Env>) =>
      (await t.call('GET', '/pay/packages', { token: g.token, env })).json.methods
        .filter((m: { available: boolean }) => m.available)
        .map((m: { id: string }) => m.id);
    expect(await ids({ ...STRIPE, ...RAZORPAY, ...PAYPAL, ...NOW })).toEqual([
      'upi',
      'card',
      'google_pay',
      'apple_pay',
      'paypal',
      'crypto',
      'test',
    ]);
    expect(await ids({ STRIPE_SECRET_KEY: 'sk_live_x', STRIPE_WEBHOOK_SECRET: 'whsec' })).toEqual([
      'test',
    ]);
    expect(await ids({ ...RAZORPAY, RAZORPAY_KEY_ID: 'rzp_live_x' })).toEqual(['test']);
    expect(await ids({ ...STRIPE, PAY_MODE: 'live' })).toEqual([]);
    // 正式模式下只接通数字货币：其他方式灰色，数字货币可用
    expect(await ids({ ...NOW, PAY_MODE: 'live' })).toEqual(['crypto']);
    // 只配了 Razorpay 时，银行卡也走 Razorpay
    expect(await ids({ ...RAZORPAY, PAY_MOCK_SECRET: '' })).toEqual(['upi', 'card']);
  });

  it('需要登录', async () => {
    expect((await t.call('GET', '/pay/packages')).status).toBe(401);
    expect((await t.call('POST', '/pay/orders', { body: {} })).status).toBe(401);
  });
});

describe('下单', () => {
  it('价格和 Sun 数量由服务端决定，前端多传的字段没用', async () => {
    const g = await t.guest();
    const r = await t.call('POST', '/pay/orders', {
      token: g.token,
      body: {
        packageId: 'inr100',
        method: 'test',
        clientOrderId: coid(),
        sun: 99_999_999,
        amount: 1,
        amountMinor: 1,
        currency: 'USD',
      },
    });
    expect(r.json).toMatchObject({ status: 'created', sun: 100000, amount: 100, currency: 'INR' });
    expect(r.json.checkoutUrl).toContain('/v1/pay/mock/checkout?order=');
    expect(await balance(g.token)).toBe(0); // 下单本身不加余额
  });

  it('同一个 clientOrderId 重复下单返回同一笔；换了内容则拒绝', async () => {
    const g = await t.guest();
    const body = { packageId: 'inr100', method: 'test', clientOrderId: coid() };
    const a = await t.call('POST', '/pay/orders', { token: g.token, body });
    const b = await t.call('POST', '/pay/orders', { token: g.token, body });
    expect(b.json.orderId).toBe(a.json.orderId);
    const c = await t.call('POST', '/pay/orders', {
      token: g.token,
      body: { ...body, packageId: 'inr200' },
    });
    expect(c.json.error).toBe('ORDER_MISMATCH');
  });

  it('不存在的档位、没开通的支付方式、太小的档位都会被拒绝', async () => {
    const g = await t.guest();
    const post = (body: Record<string, unknown>, env: Partial<Env> = {}) =>
      t.call('POST', '/pay/orders', {
        token: g.token,
        env,
        body: { clientOrderId: coid(), ...body },
      });
    expect((await post({ packageId: 'nope', method: 'test' })).status).toBe(400);
    expect((await post({ packageId: 'inr100', method: 'bitcoin' })).status).toBe(400);
    expect((await post({ packageId: 'inr100', method: 'card' })).json.error).toBe(
      'PAY_UNAVAILABLE',
    );
    // inr50 折合 0.59 美元，低于 PayPal 的最低金额
    expect((await post({ packageId: 'inr50', method: 'paypal' }, PAYPAL)).json.error).toBe(
      'PAY_UNAVAILABLE',
    );
  });

  it('跳回地址只认允许列表里的大厅地址', async () => {
    const g = await t.guest();
    const post = (origin: string | undefined, env: Partial<Env>) =>
      t.app.request(
        'http://api.test/v1/pay/orders',
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${g.token}`,
            'content-type': 'application/json',
            ...(origin ? { origin } : {}),
          },
          body: JSON.stringify({ packageId: 'inr100', method: 'test', clientOrderId: coid() }),
        },
        { ...t.env, ...env },
      );
    expect((await post('https://evil.example', { PAY_RETURN_ORIGIN: '' })).status).toBe(400);
    const ok = await post('https://lobby.test', { PAY_RETURN_ORIGIN: '' });
    const { orderId } = (await ok.json()) as { orderId: string };
    const o = await t.db
      .prepare('SELECT return_url FROM pay_orders WHERE id = ?')
      .bind(orderId)
      .first<{ return_url: string }>();
    expect(o!.return_url).toBe('https://lobby.test/recharge');
  });

  it('别人的订单查不到', async () => {
    const a = await t.guest();
    const b = await t.guest();
    const o = await order(a.token, 'inr100', 'test');
    expect((await t.call('GET', `/pay/orders/${o.orderId}`, { token: b.token })).status).toBe(404);
    expect((await t.call('GET', `/pay/orders/${o.orderId}`, { token: a.token })).json.status).toBe(
      'created',
    );
  });

  it('被封的账号不能下单', async () => {
    const g = await t.guest();
    await t.call('POST', `/admin/users/${g.userId}/status`, {
      token: ADMIN,
      body: { status: 'banned' },
    });
    const r = await t.call('POST', '/pay/orders', {
      token: g.token,
      body: { packageId: 'inr100', method: 'test', clientOrderId: coid() },
    });
    expect(r.status).toBe(403);
  });
});

describe('回调入账', () => {
  it('验签通过的回调才入账；写账本；重复回调不会重复加', async () => {
    const g = await t.guest();
    const o = await order(g.token, 'inr500', 'test');

    const first = await mockPaid(o.orderId);
    expect(first).toEqual({ status: 200, json: { ok: true, outcome: 'credited' } });
    expect(await balance(g.token)).toBe(600000);

    // 同一笔订单的另一条「已付款」事件（事件 id 不同）
    expect((await mockPaid(o.orderId)).json.outcome).toBe('already_paid');
    expect(await balance(g.token)).toBe(600000);

    const led = await t.call('GET', '/wallet/ledger', { token: g.token });
    expect(led.json.items).toHaveLength(1);
    expect(led.json.items[0]).toMatchObject({
      type: 'purchase',
      amount: 600000,
      balanceAfter: 600000,
      ref: o.orderId,
    });
    const view = await t.call('GET', `/pay/orders/${o.orderId}`, { token: g.token });
    expect(view.json).toMatchObject({ status: 'paid', sun: 600000, balance: 600000 });
    expect(view.json.checkoutUrl).toBeNull();
  });

  it('同一个事件重发只处理一次', async () => {
    const g = await t.guest();
    const o = await order(g.token, 'inr100', 'test');
    const r = (await row(o.orderId))!;
    const hook = await mockWebhook(t.env, {
      type: 'paid',
      orderId: o.orderId,
      providerRef: r.provider_ref,
      amountMinor: r.amount_minor,
      currency: r.currency,
    });
    const send = () => webhook('mock', hook.rawBody, Object.fromEntries(hook.headers));
    expect((await send()).json.outcome).toBe('credited');
    expect((await send()).json.outcome).toBe('duplicate');
    expect(await balance(g.token)).toBe(100000);
  });

  it('并发送达的多条回调也只入账一次', async () => {
    const g = await t.guest();
    const o = await order(g.token, 'inr200', 'test');
    const res = await Promise.all(Array.from({ length: 8 }, () => mockPaid(o.orderId)));
    expect(res.filter((r) => r.json.outcome === 'credited')).toHaveLength(1);
    expect(await balance(g.token)).toBe(200000);
  });

  it('签名不对、没有签名、内容被改过：一律 400，不入账', async () => {
    const g = await t.guest();
    const o = await order(g.token, 'inr100', 'test');
    const r = (await row(o.orderId))!;
    const hook = await mockWebhook(t.env, {
      type: 'paid',
      orderId: o.orderId,
      providerRef: r.provider_ref,
      amountMinor: r.amount_minor,
      currency: r.currency,
    });
    const sig = hook.headers.get('x-mock-signature')!;
    expect((await webhook('mock', hook.rawBody, {})).status).toBe(400);
    expect((await webhook('mock', hook.rawBody, { 'x-mock-signature': 'deadbeef' })).status).toBe(
      400,
    );
    const tampered = hook.rawBody.replace(o.orderId, o.orderId.replace(/.$/, 'x'));
    expect((await webhook('mock', tampered, { 'x-mock-signature': sig })).status).toBe(400);
    // 用别的密钥签的
    const forged = await mockWebhook(
      { ...t.env, PAY_MOCK_SECRET: 'attacker-secret-0123456789abcdef' },
      { type: 'paid', orderId: o.orderId, providerRef: r.provider_ref, amountMinor: 10000 },
    );
    expect((await webhook('mock', forged.rawBody, Object.fromEntries(forged.headers))).status).toBe(
      400,
    );
    expect(await balance(g.token)).toBe(0);
    expect((await row(o.orderId))!.status).toBe('created');
  });

  it('金额、币种、平台单号和下单时不一致就不入账', async () => {
    const g = await t.guest();
    const o = await order(g.token, 'inr1000', 'test');
    expect((await mockPaid(o.orderId, { amountMinor: 100 })).json.outcome).toBe('mismatch');
    expect((await mockPaid(o.orderId, { currency: 'USD' })).json.outcome).toBe('mismatch');
    expect((await mockPaid(o.orderId, { providerRef: 'mock_other' })).json.outcome).toBe(
      'mismatch',
    );
    const ghost = await mockWebhook(t.env, { type: 'paid', orderId: 'p_does-not-exist' });
    const r = await webhook('mock', ghost.rawBody, Object.fromEntries(ghost.headers));
    expect(r.json.outcome).toBe('unknown_order');
    expect(await balance(g.token)).toBe(0);
    // 正确的回调仍然可以入账
    expect((await mockPaid(o.orderId)).json.outcome).toBe('credited');
    expect(await balance(g.token)).toBe(1000000);
  });

  it('没开通的渠道和不存在的渠道，回调地址是 404', async () => {
    expect((await webhook('stripe', '{}', {})).status).toBe(404);
    expect((await webhook('nope', '{}', {})).status).toBe(404);
    expect((await webhook('mock', '{}', {}, { PAY_MODE: 'live' })).status).toBe(404);
  });

  it('首充档位每人只享受一次：付过之后不能再下单，已下的第二单按标准数量入账', async () => {
    const g = await t.guest();
    const a = await order(g.token, 'inr50', 'test');
    const b = await order(g.token, 'inr50', 'test');
    expect((await mockPaid(a.orderId)).json.outcome).toBe('credited');
    expect(await balance(g.token)).toBe(150000);

    const again = await t.call('POST', '/pay/orders', {
      token: g.token,
      body: { packageId: 'inr50', method: 'test', clientOrderId: coid() },
    });
    expect(again.json.error).toBe('PAY_UNAVAILABLE');
    const pk = await t.call('GET', '/pay/packages', { token: g.token });
    expect(pk.json.packages[0].available).toBe(false);

    // 第二单是在第一单付款前下的，玩家真的付了钱：照常到账，但没有首充赠送
    expect((await mockPaid(b.orderId)).json.outcome).toBe('credited');
    expect(await balance(g.token)).toBe(200000);
    expect((await row(b.orderId))!.sun_credited).toBe(50000);
  });

  it('失败、过期只影响未付款的订单；退款只做标记', async () => {
    const g = await t.guest();
    const o = await order(g.token, 'inr100', 'test');
    const send = async (type: 'failed' | 'expired' | 'refunded') => {
      const hook = await mockWebhook(t.env, { type, orderId: o.orderId });
      return webhook('mock', hook.rawBody, Object.fromEntries(hook.headers));
    };
    expect((await send('refunded')).json.outcome).toBe('ignored');
    expect((await send('expired')).json.outcome).toBe('marked');
    expect((await row(o.orderId))!.status).toBe('expired');
    // 标了过期之后钱还是到了：照常入账
    expect((await mockPaid(o.orderId)).json.outcome).toBe('credited');
    expect((await send('failed')).json.outcome).toBe('ignored');
    expect((await send('refunded')).json.outcome).toBe('marked');
    expect((await row(o.orderId))!.status).toBe('refunded');
    expect(await balance(g.token)).toBe(100000);
    // 退款后的订单不会再次入账
    expect((await mockPaid(o.orderId)).json.outcome).toBe('already_paid');
    expect(await balance(g.token)).toBe(100000);
  });
});

describe('模拟收银台', () => {
  it('链接签名不对打不开；点付款后入账并跳回大厅', async () => {
    const g = await t.guest();
    const o = await order(g.token, 'inr100', 'test');
    const url = new URL(o.checkoutUrl);
    const bad = await t.app.request(
      `${url.origin}${url.pathname}?order=${o.orderId}&sig=00`,
      {},
      t.env,
    );
    expect(bad.status).toBe(404);

    const page = await t.app.request(o.checkoutUrl, {}, t.env);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('TEST MODE');

    const cancel = await t.app.request(
      o.checkoutUrl,
      { method: 'POST', body: new URLSearchParams({ action: 'cancel' }) },
      t.env,
    );
    expect(cancel.headers.get('location')).toBe(
      `https://lobby.test/recharge?order=${o.orderId}&pay=cancel`,
    );
    expect(await balance(g.token)).toBe(0);

    const pay = await t.app.request(
      o.checkoutUrl,
      { method: 'POST', body: new URLSearchParams({ action: 'pay' }) },
      t.env,
    );
    expect(pay.status).toBe(303);
    expect(pay.headers.get('location')).toBe(
      `https://lobby.test/recharge?order=${o.orderId}&pay=return`,
    );
    expect(await balance(g.token)).toBe(100000);

    // 正式模式下收银台不存在
    const live = await t.app.request(o.checkoutUrl, {}, { ...t.env, PAY_MODE: 'live' });
    expect(live.status).toBe(404);
  });
});

describe('Stripe（银行卡 / Apple Pay / Google Pay）', () => {
  const sign = async (rawBody: string, ts = Math.floor(Date.now() / 1000)) => ({
    'stripe-signature': `t=${ts},v1=${await hmacHex(STRIPE.STRIPE_WEBHOOK_SECRET!, `${ts}.${rawBody}`)}`,
  });
  const completed = (orderId: string, over: Record<string, unknown> = {}) =>
    JSON.stringify({
      id: `evt_${coid()}`,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_1',
          payment_status: 'paid',
          amount_total: 10000,
          currency: 'inr',
          client_reference_id: orderId,
          metadata: { order_id: orderId },
          ...over,
        },
      },
    });

  it('下单建 Checkout 会话，金额来自档位；回调验签后入账', async () => {
    const calls = stubFetch([
      ['/checkout/sessions', () => ({ id: 'cs_test_1', url: 'https://checkout.stripe.test/c/1' })],
    ]);
    const g = await t.guest();
    const o = await order(g.token, 'inr100', 'apple_pay', STRIPE);
    expect(o.checkoutUrl).toBe('https://checkout.stripe.test/c/1');
    const sent = new URLSearchParams(calls[0]!.init.body as string);
    expect(calls[0]!.url).toBe('https://api.stripe.com/v1/checkout/sessions');
    expect(sent.get('line_items[0][price_data][unit_amount]')).toBe('10000');
    expect(sent.get('line_items[0][price_data][currency]')).toBe('inr');
    expect(sent.get('metadata[order_id]')).toBe(o.orderId);
    expect(sent.get('success_url')).toBe(
      `https://lobby.test/recharge?order=${o.orderId}&pay=return`,
    );

    const body = completed(o.orderId);
    // 签名错、时间戳太旧、金额不符：都不入账
    expect(
      (await webhook('stripe', body, { 'stripe-signature': 't=1,v1=00' }, STRIPE)).status,
    ).toBe(400);
    const old = Math.floor(Date.now() / 1000) - 3600;
    expect((await webhook('stripe', body, await sign(body, old), STRIPE)).status).toBe(400);
    const cheap = completed(o.orderId, { amount_total: 100 });
    expect((await webhook('stripe', cheap, await sign(cheap), STRIPE)).json.outcome).toBe(
      'mismatch',
    );
    const unpaid = completed(o.orderId, { payment_status: 'unpaid' });
    expect((await webhook('stripe', unpaid, await sign(unpaid), STRIPE)).json.outcome).toBe(
      'ignored',
    );
    expect(await balance(g.token)).toBe(0);

    expect((await webhook('stripe', body, await sign(body), STRIPE)).json.outcome).toBe('credited');
    expect((await webhook('stripe', body, await sign(body), STRIPE)).json.outcome).toBe(
      'duplicate',
    );
    expect(await balance(g.token)).toBe(100000);
  });

  it('回调没到时，查订单会向 Stripe 核对并入账', async () => {
    let paid = false;
    let currentId = '';
    stubFetch([
      [
        '/checkout/sessions/cs_test_2',
        () => ({
          id: 'cs_test_2',
          payment_status: paid ? 'paid' : 'unpaid',
          amount_total: 20000,
          currency: 'inr',
          client_reference_id: currentId,
        }),
      ],
      ['/checkout/sessions', () => ({ id: 'cs_test_2', url: 'https://checkout.stripe.test/c/2' })],
    ]);
    const g = await t.guest();
    const o = await order(g.token, 'inr200', 'card', STRIPE);
    currentId = o.orderId;
    const get = () => t.call('GET', `/pay/orders/${o.orderId}`, { token: g.token, env: STRIPE });
    expect((await get()).json.status).toBe('created');
    paid = true;
    expect((await get()).json).toMatchObject({ status: 'paid', balance: 200000 });
  });

  it('Stripe 接口报错时订单标记失败并返回 502', async () => {
    vi.stubGlobal('fetch', async () => new Response('{"error":{}}', { status: 401 }));
    const g = await t.guest();
    const r = await t.call('POST', '/pay/orders', {
      token: g.token,
      env: STRIPE,
      body: { packageId: 'inr100', method: 'card', clientOrderId: coid() },
    });
    expect(r.status).toBe(502);
    expect(r.json.error).toBe('PAY_PROVIDER');
  });
});

describe('Razorpay（UPI）', () => {
  it('建 Payment Link；payment_link.paid 验签后入账', async () => {
    const calls = stubFetch([
      ['/payment_links', () => ({ id: 'plink_1', short_url: 'https://rzp.test/i/1' })],
    ]);
    const g = await t.guest();
    const o = await order(g.token, 'inr500', 'upi', RAZORPAY);
    expect(o.checkoutUrl).toBe('https://rzp.test/i/1');
    expect(JSON.parse(calls[0]!.init.body as string)).toMatchObject({
      amount: 50000,
      currency: 'INR',
      reference_id: o.orderId,
    });

    const body = JSON.stringify({
      event: 'payment_link.paid',
      payload: {
        payment_link: {
          entity: {
            id: 'plink_1',
            reference_id: o.orderId,
            status: 'paid',
            amount: 50000,
            amount_paid: 50000,
            currency: 'INR',
          },
        },
      },
    });
    const sig = await hmacHex(RAZORPAY.RAZORPAY_WEBHOOK_SECRET!, body);
    expect(
      (await webhook('razorpay', body, { 'x-razorpay-signature': 'bad' }, RAZORPAY)).status,
    ).toBe(400);
    const ok = await webhook(
      'razorpay',
      body,
      { 'x-razorpay-signature': sig, 'x-razorpay-event-id': 'rzp-evt-1' },
      RAZORPAY,
    );
    expect(ok.json.outcome).toBe('credited');
    expect(await balance(g.token)).toBe(600000);
  });
});

describe('PayPal', () => {
  function paypalStub(o: { verify: string; status: () => string }) {
    const capture = () => ({
      id: 'PP-ORDER-1',
      status: 'COMPLETED',
      purchase_units: [
        {
          payments: {
            captures: [
              {
                status: 'COMPLETED',
                custom_id: currentOrder,
                amount: { currency_code: 'USD', value: '5.59' },
              },
            ],
          },
        },
      ],
    });
    return stubFetch([
      ['/v1/oauth2/token', () => ({ access_token: 'tok' })],
      ['/verify-webhook-signature', () => ({ verification_status: o.verify })],
      ['/capture', capture],
      [
        '/v2/checkout/orders/PP-ORDER-1',
        () => (o.status() === 'COMPLETED' ? capture() : { id: 'PP-ORDER-1', status: o.status() }),
      ],
      [
        '/v2/checkout/orders',
        () => ({
          id: 'PP-ORDER-1',
          links: [{ rel: 'payer-action', href: 'https://paypal.test/approve/1' }],
        }),
      ],
    ]);
  }
  let currentOrder = '';
  const approved = (orderId: string) =>
    JSON.stringify({
      id: `WH-${coid()}`,
      event_type: 'CHECKOUT.ORDER.APPROVED',
      resource: { id: 'PP-ORDER-1', purchase_units: [{ custom_id: orderId }] },
    });
  const headers = { 'paypal-transmission-id': 'tid', 'paypal-transmission-sig': 'sig' };

  it('按美元下单；买家同意后服务器捕获并入账；验签用 PayPal 官方接口', async () => {
    let status = 'APPROVED';
    const calls = paypalStub({ verify: 'SUCCESS', status: () => status });
    const g = await t.guest();
    const o = await order(g.token, 'inr500', 'paypal', PAYPAL);
    currentOrder = o.orderId;
    expect(o.checkoutUrl).toBe('https://paypal.test/approve/1');
    const create = calls.find((c) => c.url.endsWith('/v2/checkout/orders'))!;
    expect(create.url).toContain('api-m.sandbox.paypal.com');
    expect(JSON.parse(create.init.body as string).purchase_units[0]).toMatchObject({
      custom_id: o.orderId,
      amount: { currency_code: 'USD', value: '5.59' },
    });

    const body = approved(o.orderId);
    const r = await webhook('paypal', body, headers, PAYPAL);
    expect(r.json.outcome).toBe('credited');
    status = 'COMPLETED';
    // 验签请求里带的是回调原文
    const verify = calls.find((c) => c.url.includes('verify-webhook-signature'))!;
    expect(verify.init.body as string).toContain(`"webhook_event":${body}}`);
    expect(JSON.parse(verify.init.body as string).webhook_id).toBe('WH-123');
    expect(await balance(g.token)).toBe(600000);
  });

  it('PayPal 说签名无效就不处理', async () => {
    paypalStub({ verify: 'FAILURE', status: () => 'APPROVED' });
    const g = await t.guest();
    const o = await order(g.token, 'inr500', 'paypal', PAYPAL);
    currentOrder = o.orderId;
    expect((await webhook('paypal', approved(o.orderId), headers, PAYPAL)).status).toBe(400);
    expect((await webhook('paypal', approved(o.orderId), {}, PAYPAL)).status).toBe(400);
    expect(await balance(g.token)).toBe(0);
  });

  it('跳回大厅后查订单：买家已同意就捕获入账，还没同意就保持未付款', async () => {
    let status = 'PAYER_ACTION_REQUIRED';
    paypalStub({ verify: 'SUCCESS', status: () => status });
    const g = await t.guest();
    const o = await order(g.token, 'inr500', 'paypal', PAYPAL);
    currentOrder = o.orderId;
    const get = () => t.call('GET', `/pay/orders/${o.orderId}`, { token: g.token, env: PAYPAL });
    expect((await get()).json.status).toBe('created');
    status = 'APPROVED';
    expect((await get()).json).toMatchObject({ status: 'paid', balance: 600000 });
    expect((await get()).json.balance).toBe(600000);
  });
});

describe('NOWPayments（数字货币）', () => {
  it('建发票；IPN 用 HMAC-SHA512 验签；付清（finished）才入账，少付不入账', async () => {
    const calls = stubFetch([
      ['/v1/invoice', () => ({ id: 777, invoice_url: 'https://nowpayments.test/i/777' })],
    ]);
    const g = await t.guest();
    const o = await order(g.token, 'inr1000', 'crypto', NOW);
    expect(o.checkoutUrl).toBe('https://nowpayments.test/i/777');
    expect(calls[0]!.url).toContain('api-sandbox.nowpayments.io');
    expect(JSON.parse(calls[0]!.init.body as string)).toMatchObject({
      price_amount: 11.19,
      price_currency: 'usd',
      order_id: o.orderId,
      ipn_callback_url: 'http://api.test/v1/pay/webhooks/nowpayments',
    });

    const ipn = async (payment_status: string, secret = NOW.NOWPAYMENTS_IPN_SECRET!) => {
      // 故意不按字母顺序排：签名是对排序后的 JSON 算的
      const evt = {
        payment_status,
        payment_id: 5001,
        order_id: o.orderId,
        invoice_id: 777,
        price_amount: 11.19,
        price_currency: 'usd',
        pay_currency: 'usdttrc20',
        actually_paid: 11.2,
      };
      const sig = await hmacHex(secret, sortedJson(evt), 'SHA-512');
      return webhook('nowpayments', JSON.stringify(evt), { 'x-nowpayments-sig': sig }, NOW);
    };
    expect((await ipn('finished', 'wrong-secret')).status).toBe(400);
    expect((await ipn('confirming')).json.outcome).toBe('ignored');
    expect((await ipn('partially_paid')).json.outcome).toBe('ignored');
    expect(await balance(g.token)).toBe(0);
    expect((await ipn('finished')).json.outcome).toBe('credited');
    expect((await ipn('finished')).json.outcome).toBe('duplicate');
    expect(await balance(g.token)).toBe(1000000);
  });
});

describe('运营后台', () => {
  it('可以按状态和用户查支付订单', async () => {
    const g = await t.guest();
    const o = await order(g.token, 'inr100', 'test');
    await mockPaid(o.orderId);
    const r = await t.call('GET', `/admin/pay/orders?userId=${g.userId}&status=paid`, {
      token: ADMIN,
    });
    expect(r.json.items).toHaveLength(1);
    expect(r.json.items[0]).toMatchObject({
      orderId: o.orderId,
      provider: 'mock',
      amountMinor: 10000,
      sunCredited: 100000,
      test: 1,
    });
    expect((await t.call('GET', '/admin/pay/orders', { token: 'nope' })).status).toBe(401);
  });
});
