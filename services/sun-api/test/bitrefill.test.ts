import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { toE164 } from '../src/bitrefill';
import { ADMIN, setup, type T } from './helpers';

/**
 * Bitrefill 不真的请求：把 fetch 换成假的 Bitrefill（只认 api.bitrefill.com，别的照常走）。
 * 记下每次请求，检查"一条奖品只下一次单""付款方式是余额"等规则。
 */
type Req = { method: string; path: string; body: Record<string, unknown> | null; auth: string };
let reqs: Req[] = [];
let mode: { invoice: 'ok' | 'reject' | 'network'; order: string } = {
  invoice: 'ok',
  order: 'delivered',
};
const realFetch = globalThis.fetch;
const reply = (status: number, j: unknown) =>
  new Response(JSON.stringify(j), { status, headers: { 'Content-Type': 'application/json' } });

function fakeBitrefill(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input instanceof Request ? input.url : input));
  if (url.host !== 'api.bitrefill.com') return realFetch(input, init);
  const path = url.pathname.replace(/^\/v2\//, '') + url.search;
  const method = init?.method ?? 'GET';
  const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
  reqs.push({
    method,
    path,
    body,
    auth: String((init?.headers as Record<string, string>)?.Authorization),
  });
  if (path.startsWith('accounts/balance'))
    return Promise.resolve(reply(200, { meta: {}, data: { balance: 42.5, currency: 'USD' } }));
  if (path.startsWith('products/jio-india'))
    return Promise.resolve(
      reply(200, {
        meta: {},
        data: {
          id: 'jio-india',
          name: 'Jio India',
          country_code: 'IN',
          currency: 'INR',
          recipient_type: 'phone_number',
          in_stock: true,
          packages: [{ id: 'jio-india<&>199', value: '199', price: 2.41 }],
        },
      }),
    );
  if (path.startsWith('products/amazon-in'))
    return Promise.resolve(
      reply(200, {
        meta: {},
        data: {
          id: 'amazon-in',
          name: 'Amazon.in',
          country_code: 'IN',
          currency: 'INR',
          recipient_type: 'none',
          in_stock: true,
          packages: [{ id: 'amazon-in<&>500', value: '500', price: 6.1 }],
        },
      }),
    );
  if (path.startsWith('products?') || path.startsWith('products/search'))
    return Promise.resolve(
      reply(200, {
        meta: { total_results: 1 },
        data: [
          {
            id: 'jio-india',
            name: 'Jio India',
            packages: [{ id: 'jio-india<&>199', value: '199', price: 2.41 }],
          },
        ],
      }),
    );
  if (path === 'invoices' && method === 'POST') {
    if (mode.invoice === 'network') return Promise.reject(new TypeError('fetch failed'));
    if (mode.invoice === 'reject')
      return Promise.resolve(reply(400, { error: { message: 'Insufficient balance' } }));
    return Promise.resolve(
      reply(200, {
        meta: {},
        data: {
          id: 'inv-1',
          status: 'paid',
          price: 2.41,
          currency: 'USD',
          orders: [{ id: 'ord-1' }],
        },
      }),
    );
  }
  if (path.startsWith('invoices/inv-1'))
    return Promise.resolve(
      reply(200, { meta: {}, data: { id: 'inv-1', orders: [{ id: 'ord-1' }] } }),
    );
  if (path.startsWith('orders/ord-1'))
    return Promise.resolve(
      reply(200, {
        meta: {},
        data: {
          id: 'ord-1',
          status: mode.order,
          redemption_info: mode.order === 'delivered' ? { code: 'AMZ-1234', pin: '99' } : undefined,
        },
      }),
    );
  return Promise.resolve(reply(404, { message: 'not found' }));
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
  mode = { invoice: 'ok', order: 'delivered' };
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
  nameEn: 'Jio ₹199',
  nameHi: 'Jio ₹199',
  kind: 'digital',
  amount: 0,
  pct: 100,
  stock: 100,
  big: false,
  bitrefillProduct: 'jio-india',
  bitrefillPackage: 'jio-india<&>199',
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

describe('Bitrefill 发放线上奖品', () => {
  it('手机号补成 E.164', () => {
    expect(toE164('98765 43210')).toBe('+919876543210');
    expect(toE164('+91 98765-43210')).toBe('+919876543210');
    expect(toE164('919876543210')).toBe('+919876543210');
    expect(toE164('12345')).toBe('');
  });

  it('奖品设置里能存 Bitrefill 商品，但不出现在玩家看到的奖品表里', async () => {
    const r = await put(digital());
    expect(r.status).toBe(200);
    expect(r.json.prizes[0]).toMatchObject({
      bitrefillProduct: 'jio-india',
      bitrefillPackage: 'jio-india<&>199',
    });
    expect((await put(digital({ bitrefillProduct: 'has space' }))).status).toBe(400);
    const promo = await t.call('GET', '/promo');
    expect(JSON.stringify(promo.json)).not.toContain('jio-india');
  });

  it('后台状态和商品搜索要管理员，带 Bearer 密钥', async () => {
    expect((await t.call('GET', '/admin/bitrefill/status')).status).toBe(401);
    const s = await admin('GET', '/admin/bitrefill/status');
    expect(s.json).toMatchObject({ configured: true, balance: 42.5, currency: 'USD' });
    expect(reqs[0]?.auth).toBe('Bearer test-bitrefill-key');
    const p = await admin('GET', '/admin/bitrefill/products?country=IN');
    expect(p.json.items[0]).toMatchObject({
      id: 'jio-india',
      packages: [{ id: 'jio-india<&>199', price: 2.41 }],
    });
    expect(reqs.at(-1)?.path).toContain('country=IN');
  });

  it('报价不花钱；下单用余额 + 自动付款，带手机号；到账后领奖记录自动变已发放', async () => {
    await put(digital());
    const id = await wonClaim();
    const q = await admin('POST', `/admin/festival/claims/${id}/bitrefill/quote`, {});
    expect(q.json).toMatchObject({
      price: 2.41,
      needsPhone: true,
      phone: '+919876543210',
      existing: null,
    });
    expect(reqs.some((r) => r.path === 'invoices')).toBe(false);

    // 没有 confirm 不下单
    expect((await admin('POST', `/admin/festival/claims/${id}/bitrefill`, {})).status).toBe(400);
    const b = await admin('POST', `/admin/festival/claims/${id}/bitrefill`, { confirm: true });
    expect(b.status).toBe(200);
    expect(b.json).toMatchObject({ status: 'delivered', delivered: true });
    const inv = reqs.find((r) => r.path === 'invoices');
    expect(inv?.body).toEqual({
      products: [
        {
          product_id: 'jio-india',
          quantity: 1,
          package_id: 'jio-india<&>199',
          phone_number: '+919876543210',
        },
      ],
      payment_method: 'balance',
      auto_pay: true,
    });
    const row = await claimRow(id);
    expect(row).toMatchObject({ status: 'shipped', tracking: 'Code: AMZ-1234 · PIN: 99' });
    expect(row.bitrefill).toMatchObject({ status: 'delivered', price: '2.41 USD' });

    // 同一条不能再下第二单
    reqs = [];
    const again = await admin('POST', `/admin/festival/claims/${id}/bitrefill`, { confirm: true });
    expect(again.status).toBe(409);
    expect(reqs.some((r) => r.path === 'invoices')).toBe(false);
  });

  it('还没到账：先是 paid，刷新到 delivered 后才标记已发放；礼品卡不需要手机号', async () => {
    await put(digital({ bitrefillProduct: 'amazon-in', bitrefillPackage: '500' }));
    const id = await wonClaim('someone@example.com');
    mode.order = 'pending';
    const b = await admin('POST', `/admin/festival/claims/${id}/bitrefill`, { confirm: true });
    expect(b.json).toMatchObject({ status: 'paid', delivered: false });
    const line = reqs.find((r) => r.path === 'invoices')?.body?.products as Record<
      string,
      unknown
    >[];
    expect(line[0]).toEqual({
      product_id: 'amazon-in',
      quantity: 1,
      package_id: 'amazon-in<&>500',
    });
    expect((await claimRow(id)).status).toBe('submitted');
    mode.order = 'delivered';
    const r = await admin('POST', `/admin/festival/claims/${id}/bitrefill/refresh`);
    expect(r.json.delivered).toBe(true);
    expect((await claimRow(id)).status).toBe('shipped');
  });

  it('Bitrefill 拒绝（余额不足）：不留订单，可以重试；网络断了：挡住重下，核对后可清掉', async () => {
    await put(digital());
    const id = await wonClaim();
    mode.invoice = 'reject';
    const r = await admin('POST', `/admin/festival/claims/${id}/bitrefill`, { confirm: true });
    expect(r.status).toBe(502);
    expect(JSON.stringify(r.json)).toContain('Insufficient balance');
    expect((await claimRow(id)).bitrefill).toBeNull();

    mode.invoice = 'network';
    const n = await admin('POST', `/admin/festival/claims/${id}/bitrefill`, { confirm: true });
    expect(n.status).toBe(502);
    expect((await claimRow(id)).bitrefill).toMatchObject({ status: 'unknown' });
    mode.invoice = 'ok';
    expect(
      (await admin('POST', `/admin/festival/claims/${id}/bitrefill`, { confirm: true })).status,
    ).toBe(409);
    expect((await admin('DELETE', `/admin/festival/claims/${id}/bitrefill`)).json.ok).toBe(true);
    expect(
      (await admin('POST', `/admin/festival/claims/${id}/bitrefill`, { confirm: true })).json
        .delivered,
    ).toBe(true);
  });

  it('玩家没填账号、奖品没配商品时不能下单', async () => {
    await put(digital({ bitrefillProduct: '', bitrefillPackage: '' }));
    const id = await wonClaim();
    const r = await admin('POST', `/admin/festival/claims/${id}/bitrefill`, { confirm: true });
    expect(r.status).toBe(409);
    expect(reqs.some((x) => x.path === 'invoices')).toBe(false);
  });
});

describe('没配 BITREFILL_API_KEY', () => {
  it('状态显示没配置，不请求 Bitrefill', async () => {
    const t2 = await setup();
    reqs = [];
    const s = await t2.call('GET', '/admin/bitrefill/status', { token: ADMIN });
    expect(s.json).toEqual({ configured: false });
    expect((await t2.call('GET', '/admin/festival/claims', { token: ADMIN })).json.bitrefill).toBe(
      false,
    );
    expect(reqs).toHaveLength(0);
    await t2.dispose();
  });
});
