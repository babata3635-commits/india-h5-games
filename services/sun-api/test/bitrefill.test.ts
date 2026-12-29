import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { toE164 } from '../src/bitrefill';
import { ADMIN, setup, type T } from './helpers';

/**
 * 假的 Bitrefill（照 DramaPX 项目 12-27 用真实密钥看到的返回写）：只拦 api.bitrefill.com，别的照常走。
 * 记下每次请求，检查"先建未付款订单再付一次""美元余额""号码带 +91"等规则。不真实下单。
 */
type Req = { method: string; path: string; body: Record<string, unknown> | null; auth: string };
type Inv = {
  id: string;
  status: string;
  payment: { method: string; currency: string; price: number; status: string };
  orders: { id: string; status: string; product: { id: string }; redemption_info?: unknown }[];
  paid?: number;
};
let reqs: Req[] = [];
const invs: Record<string, Inv> = {};
let n = 0;
let B: {
  create?: string; // 建订单时返回的 error_code
  currency?: string;
  price?: number;
  pay?: 'ok' | 'refuse' | 'lost';
  end?: string; // 付款后订单状态
  lookup?: string; // 号码查到的运营商商品 id
} = {};
const realFetch = globalThis.fetch;
const reply = (status: number, j: unknown) =>
  Promise.resolve(
    new Response(JSON.stringify(j), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
const JIO = {
  id: 'reliance-jio-india-bundles',
  name: 'Jio Bundles India',
  country_code: 'IN',
  currency: 'INR',
  recipient_type: 'phone_number',
  in_stock: true,
  packages: [
    {
      id: 'j<&>t',
      value: '₹7.47 Talktime Top-Up',
      price: 236,
      price_currency: 'BTC',
      price_decimals: 8,
      amount: 10,
    },
    {
      id: 'j<&>199',
      value: '2GB/day 28 days',
      price: 2700,
      price_currency: 'BTC',
      price_decimals: 8,
      amount: 199,
    },
  ],
};
const AMAZON = {
  id: 'amazon-in',
  name: 'Amazon.in',
  country_code: 'IN',
  currency: 'INR',
  recipient_type: 'none',
  in_stock: true,
  packages: [{ id: 'amazon-in<&>500', value: '500', amount: 500 }],
};

function fakeBitrefill(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input instanceof Request ? input.url : input));
  if (url.host !== 'api.bitrefill.com') return realFetch(input, init);
  const path = url.pathname.replace(/^\/v2\//, '');
  const method = init?.method ?? 'GET';
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
  const auth = String((init?.headers as Record<string, string>)?.Authorization);
  reqs.push({ method, path: path + url.search, body, auth });
  if (path === 'accounts/balance')
    return reply(200, {
      data: {
        balance: 0,
        currency: 'BTC',
        balances: [
          { currency: 'BTC', balance: 0 },
          { currency: 'USD', balance: 2500 },
        ],
      },
    });
  if (path === 'check_phone_number') {
    const op = B.lookup ?? JIO.id;
    return op === 'none'
      ? reply(404, { message: 'none' })
      : reply(200, { data: [{ id: op, name: op.replace(/-/g, ' ') }] });
  }
  if (path === 'products') return reply(200, { meta: { _next: '' }, data: [JIO, AMAZON] });
  if (path === `products/${JIO.id}`) return reply(200, { data: JIO });
  if (path === 'products/amazon-in') return reply(200, { data: AMAZON });
  if (path === 'invoices' && method === 'POST') {
    if (B.create) return reply(400, { error_code: B.create, message: 'bad +919876543210' });
    const pid = String((body!.products as Record<string, unknown>[])[0]!.product_id);
    const id = `inv-${++n}`;
    invs[id] = {
      id,
      status: 'not_delivered',
      payment: {
        method: 'balance',
        currency: B.currency ?? 'USD',
        price: B.price ?? 0.12,
        status: 'unpaid',
      },
      orders: [{ id: `o${n}`, status: 'created', product: { id: pid } }],
    };
    return reply(200, { data: invs[id] });
  }
  let m = /^invoices\/([^/]+)\/pay$/.exec(path);
  if (m) {
    const i = invs[m[1]!]!;
    if (B.pay === 'refuse') return reply(400, { error_code: 'balance_too_low' });
    i.paid = (i.paid ?? 0) + 1;
    i.status = 'complete';
    i.payment.status = 'paid';
    i.orders[0]!.status = B.end ?? 'delivered';
    if (i.orders[0]!.status === 'delivered' && i.orders[0]!.product.id === 'amazon-in')
      i.orders[0]!.redemption_info = { code: 'AMZ-1234', pin: '99' };
    if (B.pay === 'lost') return Promise.reject(new TypeError('fetch failed'));
    return reply(200, { data: i });
  }
  m = /^invoices\/([^/]+)$/.exec(path);
  if (m) return reply(200, { data: invs[m[1]!] });
  return reply(404, { message: 'not found' });
}

let t: T;
beforeAll(async () => {
  t = await setup({ BITREFILL_API_KEY: 'test-bitrefill-key' });
  vi.stubGlobal('fetch', fakeBitrefill);
});
afterAll(() => {
  vi.unstubAllGlobals();
  return t.dispose();
});
beforeEach(() => {
  reqs = [];
  B = {};
});

let ipN = 0;
const freshIp = () => `10.33.${Math.floor(ipN / 250)}.${ipN++ % 250}`;
let ev = 0;
const sun = {
  id: 'small',
  nameEn: '5000 Sun',
  nameHi: '5000 Sun',
  kind: 'sun',
  amount: 5000,
  pct: 0,
  stock: 0,
  big: false,
};
const digital = (more: Record<string, unknown> = {}) => ({
  id: 'jio',
  nameEn: 'Jio ₹10',
  nameHi: 'Jio ₹10',
  kind: 'digital',
  amount: 0,
  pct: 100,
  stock: 100,
  big: false,
  bitrefillProduct: JIO.id,
  bitrefillPackage: '10',
  ...more,
});
const put = (prize: Record<string, unknown>) =>
  t.call('PUT', '/admin/settings/festival', {
    token: ADMIN,
    body: {
      enabled: true,
      eventId: `br${ev++}`,
      titleEn: 'Golden Egg',
      titleHi: 'सुनहरा अंडा',
      startAt: 0,
      endAt: 0,
      playsPerHammer: 1,
      freeHammers: 1,
      hammersPerDay: 3,
      registeredOnly: true,
      firstPlayHammer: false,
      oneDevice: false,
      dailyBudget: 0,
      prizesPerDay: 0,
      ipPrizesPerDay: 0,
      testIds: [],
      prizes: [prize, sun],
    },
  });

/** 新注册一个号，砸中线上奖品，填好账号，返回领奖记录 id */
async function wonClaim(account = '98765 43210'): Promise<string> {
  const r = await t.call('POST', '/auth/password/register', {
    ip: freshIp(),
    body: { password: 'secret-pass-123' },
  });
  const token = r.json.token as string;
  const d = await t.call('POST', '/festival/draw', { token, ip: freshIp() });
  expect(d.json.prize.kind).toBe('digital');
  const id = d.json.claimId as string;
  const f = await t.call('POST', `/festival/claims/${id}/address`, {
    token,
    ip: freshIp(),
    body: { account },
  });
  expect(f.json.ok).toBe(true);
  return id;
}
const admin = (method: string, path: string, body?: Record<string, unknown>) =>
  t.call(method, path, { token: ADMIN, body });
const claimRow = async (id: string) =>
  (await admin('GET', '/admin/festival/claims')).json.items.find(
    (x: { id: string }) => x.id === id,
  );
const quote = (id: string, body: Record<string, unknown> = {}) =>
  admin('POST', `/admin/festival/claims/${id}/bitrefill/quote`, body);
const pay = (id: string, invoiceId: string) =>
  admin('POST', `/admin/festival/claims/${id}/bitrefill`, { confirm: true, invoiceId });
const pays = () => reqs.filter((r) => /\/pay$/.test(r.path)).length;
const errMsg = (r: { json: { message?: string } }) => String(r.json.message);

describe('Bitrefill 发放线上奖品', () => {
  it('手机号补成 +91', () => {
    expect(toE164('98765 43210')).toBe('+919876543210');
    expect(toE164('+91 98765-43210')).toBe('+919876543210');
    expect(toE164('919876543210')).toBe('+919876543210');
    expect(toE164('12345')).toBe('');
  });

  it('奖品设置里能存 Bitrefill 商品，但不出现在玩家看到的奖品表里', async () => {
    const r = await put(digital());
    expect(r.status).toBe(200);
    expect(r.json.prizes[0]).toMatchObject({ bitrefillProduct: JIO.id, bitrefillPackage: '10' });
    expect((await put(digital({ bitrefillProduct: 'has space' }))).status).toBe(400);
    expect(JSON.stringify((await t.call('GET', '/promo')).json)).not.toContain(JIO.id);
  });

  it('余额读美元那一档（分 → 美元）；商品面额读 amount，比特币列表价不当美元', async () => {
    expect((await t.call('GET', '/admin/bitrefill/status')).status).toBe(401);
    const s = await admin('GET', '/admin/bitrefill/status');
    expect(s.json).toMatchObject({ configured: true, balance: 25, currency: 'USD' });
    expect(reqs[0]?.auth).toBe('Bearer test-bitrefill-key');
    const p = await admin('GET', '/admin/bitrefill/products?country=IN&phone=1');
    expect(reqs.at(-1)?.path).toContain('type=phone_refill');
    expect(p.json.items[0].packages[0]).toEqual({
      id: 'j<&>t',
      amount: 10,
      label: '₹7.47 Talktime Top-Up',
      usd: null,
    });
  });

  it('报价建未付款的美元订单（不付钱）；确认后只付这一张，一次；到账自动标记已发放', async () => {
    await put(digital());
    const id = await wonClaim();
    const q = await quote(id);
    expect(q.status).toBe(200);
    expect(q.json).toMatchObject({
      priceUsd: 0.12,
      phone: '+919876543210',
      amount: 10,
      label: '₹7.47 Talktime Top-Up',
      operators: ['Jio'],
      operatorMismatch: false,
    });
    expect(reqs.find((r) => r.path === 'invoices')?.body).toEqual({
      products: [
        { product_id: JIO.id, package_id: 'j<&>t', phone_number: '+919876543210', quantity: 1 },
      ],
      payment_method: 'balance',
      balance_currency: 'USD',
      auto_pay: false,
    });
    expect(pays()).toBe(0);
    expect((await claimRow(id)).bitrefill).toMatchObject({ status: 'quoted', price: '0.12 USD' });

    const noConfirm = await admin('POST', `/admin/festival/claims/${id}/bitrefill`, {
      invoiceId: q.json.invoiceId,
    });
    expect(noConfirm.status).toBe(400);
    const b = await pay(id, q.json.invoiceId);
    expect(b.json).toMatchObject({ status: 'delivered', delivered: true });
    const row = await claimRow(id);
    expect(row).toMatchObject({
      status: 'shipped',
      tracking: 'Recharged via Bitrefill to +919876543210',
    });
    expect(row.bitrefill.status).toBe('delivered');

    // 再点一次：不付第二次，也不能重新报价
    expect((await pay(id, q.json.invoiceId)).status).toBe(409);
    expect((await quote(id)).status).toBe(409);
    expect(pays()).toBe(1);
    expect(invs[q.json.invoiceId]!.paid).toBe(1);
  });

  it('礼品卡：兑换码写给玩家；号码运营商和商品对不上时报价里提醒', async () => {
    await put(digital({ bitrefillProduct: 'amazon-in', bitrefillPackage: '500' }));
    const id = await wonClaim('someone@example.com');
    const q = await quote(id);
    expect(q.json).toMatchObject({ phone: '', operators: null });
    expect((await pay(id, q.json.invoiceId)).json.delivered).toBe(true);
    expect((await claimRow(id)).tracking).toBe('Code: AMZ-1234 · PIN: 99');

    await put(digital());
    const id2 = await wonClaim();
    B.lookup = 'airtel-india';
    expect((await quote(id2)).json).toMatchObject({
      operators: ['Airtel'],
      operatorMismatch: true,
    });
  });

  it('订单不是美元、价格超上限、Bitrefill 拒绝建单：都不付款，可以重试', async () => {
    await put(digital());
    const id = await wonClaim();
    B.currency = 'BTC';
    const a = await quote(id);
    expect(a.status).toBe(502);
    expect(errMsg(a)).toContain('不是美元余额');
    B = { price: 80 };
    expect(errMsg(await quote(id))).toContain('超过上限');
    B = { create: 'balance_too_low' };
    const c = await quote(id);
    expect(errMsg(c)).toContain('余额不够');
    expect(errMsg(c)).not.toContain('9876543210');
    expect(pays()).toBe(0);
    B = {};
    expect((await quote(id)).status).toBe(200);
  });

  it('付款被拒绝：标失败、没扣钱，可重新报价；付款没收到回答：只查这张订单，不新建', async () => {
    await put(digital());
    const id = await wonClaim();
    B.pay = 'refuse';
    const q = await quote(id);
    const r = await pay(id, q.json.invoiceId);
    expect(r.status).toBe(502);
    expect(errMsg(r)).toContain('余额不够');
    expect((await claimRow(id)).bitrefill.status).toBe('failed');

    B = { pay: 'lost', end: 'processing' };
    const q2 = await quote(id);
    expect(q2.json.invoiceId).not.toBe(q.json.invoiceId);
    const r2 = await pay(id, q2.json.invoiceId);
    expect(r2.json).toMatchObject({ status: 'pending', delivered: false });
    const created = reqs.filter((x) => x.path === 'invoices').length;
    invs[q2.json.invoiceId]!.orders[0]!.status = 'delivered';
    const f = await admin('POST', `/admin/festival/claims/${id}/bitrefill/refresh`);
    expect(f.json.delivered).toBe(true);
    expect(reqs.filter((x) => x.path === 'invoices').length).toBe(created);
    expect((await claimRow(id)).status).toBe('shipped');
  });

  it('运营商没充上：标失败；付款中的不到 1 小时不能作废', async () => {
    await put(digital());
    const id = await wonClaim();
    B.end = 'processing';
    const q = await quote(id);
    await pay(id, q.json.invoiceId);
    expect((await admin('DELETE', `/admin/festival/claims/${id}/bitrefill`)).status).toBe(409);
    invs[q.json.invoiceId]!.orders[0]!.status = 'failed';
    const f = await admin('POST', `/admin/festival/claims/${id}/bitrefill/refresh`);
    expect(f.json).toMatchObject({ status: 'failed', delivered: false });
    expect((await claimRow(id)).status).toBe('submitted');
    expect((await admin('DELETE', `/admin/festival/claims/${id}/bitrefill`)).json.ok).toBe(true);
  });

  it('玩家没填账号、奖品没配商品时不能报价', async () => {
    await put(digital({ bitrefillProduct: '', bitrefillPackage: '' }));
    const id = await wonClaim();
    expect((await quote(id)).status).toBe(409);
    expect(reqs.some((x) => x.path === 'invoices')).toBe(false);
  });
});

describe('没配 BITREFILL_API_KEY', () => {
  it('状态显示没配置，不请求 Bitrefill', async () => {
    const t2 = await setup();
    reqs = [];
    const s = await t2.call('GET', '/admin/bitrefill/status', { token: ADMIN });
    expect(s.json).toEqual({ configured: false });
    const list = await t2.call('GET', '/admin/festival/claims', { token: ADMIN });
    expect(list.json.bitrefill).toBe(false);
    expect(reqs).toHaveLength(0);
    await t2.dispose();
  });
});
