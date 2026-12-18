// 支付渠道适配层。每个渠道只做三件事：
//   create        向支付平台建一笔收款，拿到跳转地址
//   parseWebhook  验证回调签名，把回调翻译成统一的 PayEvent（签名不对返回 null）
//   sync          （可选）服务器直接向支付平台查这笔订单的状态
// 入账逻辑不在这里，在 pay.ts。这里的任何结果都只来自「支付平台 → 我们的服务器」，不经过浏览器。
import { hmacHex, safeEqual, uuid } from './crypto';
import type { Env } from './env';

export type ProviderId = 'stripe' | 'razorpay' | 'paypal' | 'nowpayments' | 'mock';

export interface OrderForProvider {
  id: string;
  currency: string;
  amountMinor: number;
  sun: number;
  providerRef: string | null;
}

export interface CreateContext {
  /** sun-api 自己的地址，用来拼回调地址 */
  apiOrigin: string;
  successUrl: string;
  cancelUrl: string;
}

export type PayEventKind = 'paid' | 'failed' | 'expired' | 'refunded' | 'ignored';

export interface PayEvent {
  /** 支付平台的事件 id，用来去重 */
  eventId: string;
  kind: PayEventKind;
  /** 平台事件的原始类型，只用于记录 */
  rawType: string;
  /** 我们的订单号（下单时放进支付平台的 metadata，回调里带回来） */
  orderId?: string;
  providerRef?: string;
  amountMinor?: number;
  currency?: string;
  /** PayPal：买家已同意付款，需要服务器去「捕获」才真正扣款 */
  needsCapture?: boolean;
}

export interface Provider {
  id: ProviderId;
  /** 密钥齐全、且密钥类型和当前模式（测试/正式）一致 */
  configured(env: Env): boolean;
  create(
    env: Env,
    order: OrderForProvider,
    ctx: CreateContext,
  ): Promise<{ providerRef: string; checkoutUrl: string }>;
  parseWebhook(env: Env, headers: Headers, rawBody: string): Promise<PayEvent | null>;
  sync?(env: Env, order: OrderForProvider): Promise<PayEvent | null>;
}

export const isLive = (env: Env) => env.PAY_MODE === 'live';

export class ProviderError extends Error {}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function api(url: string, init: RequestInit, name: string): Promise<Json> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (e) {
    throw new ProviderError(`${name}: network error ${String(e)}`);
  }
  const text = await res.text();
  let data: Json = null;
  try {
    data = JSON.parse(text);
  } catch {
    /* 非 JSON */
  }
  if (!res.ok) throw new ProviderError(`${name}: HTTP ${res.status} ${text.slice(0, 300)}`);
  return data;
}

const basic = (user: string, pass: string) => `Basic ${btoa(`${user}:${pass}`)}`;
const major = (minor: number) => (minor / 100).toFixed(2);
/** "11.19" → 1119；不是合法金额返回 undefined */
function minorOf(v: unknown): number | undefined {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.round(n * 100) : undefined;
}
const up = (v: unknown) => (typeof v === 'string' ? v.toUpperCase() : undefined);
const s = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

// ---------- Stripe（Checkout 托管页：银行卡 / Apple Pay / Google Pay） ----------

const STRIPE = 'https://api.stripe.com/v1';
const STRIPE_TOLERANCE_SEC = 300;

function stripeSession(obj: Json, eventId: string, rawType: string): PayEvent {
  return {
    eventId,
    rawType,
    kind: obj?.payment_status === 'paid' ? 'paid' : 'ignored',
    orderId: s(obj?.metadata?.order_id) ?? s(obj?.client_reference_id),
    providerRef: s(obj?.id),
    amountMinor: typeof obj?.amount_total === 'number' ? obj.amount_total : undefined,
    currency: up(obj?.currency),
  };
}

const stripe: Provider = {
  id: 'stripe',
  configured: (env) =>
    !!env.STRIPE_WEBHOOK_SECRET &&
    !!env.STRIPE_SECRET_KEY &&
    /^(sk|rk)_(test|live)_/.test(env.STRIPE_SECRET_KEY) &&
    /^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY) === isLive(env),

  async create(env, order, ctx) {
    const p = new URLSearchParams({
      mode: 'payment',
      client_reference_id: order.id,
      success_url: ctx.successUrl,
      cancel_url: ctx.cancelUrl,
      'metadata[order_id]': order.id,
      'payment_intent_data[metadata][order_id]': order.id,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': order.currency.toLowerCase(),
      'line_items[0][price_data][unit_amount]': String(order.amountMinor),
      'line_items[0][price_data][product_data][name]': `${order.sun.toLocaleString('en-IN')} Sun`,
    });
    const r = await api(
      `${STRIPE}/checkout/sessions`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
          'content-type': 'application/x-www-form-urlencoded',
          'idempotency-key': order.id,
        },
        body: p.toString(),
      },
      'stripe',
    );
    if (!s(r?.id) || !s(r?.url)) throw new ProviderError('stripe: unexpected response');
    return { providerRef: r.id, checkoutUrl: r.url };
  },

  async parseWebhook(env, headers, rawBody) {
    // Stripe-Signature: t=<秒>,v1=<hex>[,v1=<hex>]；签名内容是 `${t}.${原始请求体}`
    const parts = (headers.get('stripe-signature') ?? '').split(',').map((x) => x.trim());
    const t = parts.find((x) => x.startsWith('t='))?.slice(2);
    const sigs = parts.filter((x) => x.startsWith('v1=')).map((x) => x.slice(3));
    if (!t || !/^\d+$/.test(t) || sigs.length === 0) return null;
    if (Math.abs(Date.now() / 1000 - Number(t)) > STRIPE_TOLERANCE_SEC) return null;
    const expect = await hmacHex(env.STRIPE_WEBHOOK_SECRET!, `${t}.${rawBody}`);
    let ok = false;
    for (const sig of sigs) if (await safeEqual(sig, expect)) ok = true;
    if (!ok) return null;

    const evt = JSON.parse(rawBody) as Json;
    const obj = evt?.data?.object;
    const eventId = String(evt?.id ?? '');
    const rawType = String(evt?.type ?? '');
    if (!eventId) return null;
    switch (rawType) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        return stripeSession(obj, eventId, rawType);
      case 'checkout.session.expired':
      case 'checkout.session.async_payment_failed':
        return {
          eventId,
          rawType,
          kind: rawType.endsWith('expired') ? 'expired' : 'failed',
          orderId: s(obj?.metadata?.order_id) ?? s(obj?.client_reference_id),
          providerRef: s(obj?.id),
        };
      case 'charge.refunded':
        // charge 的 metadata 继承自 payment_intent_data.metadata
        return { eventId, rawType, kind: 'refunded', orderId: s(obj?.metadata?.order_id) };
      default:
        return { eventId, rawType, kind: 'ignored' };
    }
  },

  async sync(env, order) {
    if (!order.providerRef) return null;
    const r = await api(
      `${STRIPE}/checkout/sessions/${encodeURIComponent(order.providerRef)}`,
      { headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}` } },
      'stripe',
    );
    const e = stripeSession(r, `sync:${order.providerRef}`, 'sync');
    return e.kind === 'paid' ? e : null;
  },
};

// ---------- Razorpay（Payment Link 托管页：UPI / 印度本地卡 / 网银） ----------

const RAZORPAY = 'https://api.razorpay.com/v1';

const razorpay: Provider = {
  id: 'razorpay',
  configured: (env) =>
    !!env.RAZORPAY_KEY_SECRET &&
    !!env.RAZORPAY_WEBHOOK_SECRET &&
    !!env.RAZORPAY_KEY_ID &&
    /^rzp_(test|live)_/.test(env.RAZORPAY_KEY_ID) &&
    env.RAZORPAY_KEY_ID.startsWith('rzp_live_') === isLive(env),

  async create(env, order, ctx) {
    const r = await api(
      `${RAZORPAY}/payment_links`,
      {
        method: 'POST',
        headers: {
          authorization: basic(env.RAZORPAY_KEY_ID!, env.RAZORPAY_KEY_SECRET!),
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          amount: order.amountMinor,
          currency: order.currency,
          reference_id: order.id,
          description: `${order.sun.toLocaleString('en-IN')} Sun`,
          callback_url: ctx.successUrl,
          callback_method: 'get',
          notes: { order_id: order.id },
        }),
      },
      'razorpay',
    );
    if (!s(r?.id) || !s(r?.short_url)) throw new ProviderError('razorpay: unexpected response');
    return { providerRef: r.id, checkoutUrl: r.short_url };
  },

  async parseWebhook(env, headers, rawBody) {
    // X-Razorpay-Signature = hex(HMAC-SHA256(原始请求体, webhook secret))
    const sig = headers.get('x-razorpay-signature') ?? '';
    if (!sig || !(await safeEqual(sig, await hmacHex(env.RAZORPAY_WEBHOOK_SECRET!, rawBody))))
      return null;
    const evt = JSON.parse(rawBody) as Json;
    const rawType = String(evt?.event ?? '');
    const link = evt?.payload?.payment_link?.entity;
    const eventId = headers.get('x-razorpay-event-id') ?? `${rawType}:${link?.id ?? ''}`;
    const base = {
      eventId,
      rawType,
      orderId: s(link?.reference_id) ?? s(link?.notes?.order_id),
      providerRef: s(link?.id),
    };
    switch (rawType) {
      case 'payment_link.paid':
        return {
          ...base,
          kind: link?.status === 'paid' ? 'paid' : 'ignored',
          amountMinor: typeof link?.amount_paid === 'number' ? link.amount_paid : undefined,
          currency: up(link?.currency),
        };
      case 'payment_link.expired':
      case 'payment_link.cancelled':
        return { ...base, kind: 'expired' };
      default:
        return { eventId, rawType, kind: 'ignored' };
    }
  },
};

// ---------- PayPal（Orders v2：跳转到 PayPal 同意付款 → 服务器捕获） ----------

const paypalBase = (env: Env) =>
  isLive(env) ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';

async function paypalToken(env: Env): Promise<string> {
  const r = await api(
    `${paypalBase(env)}/v1/oauth2/token`,
    {
      method: 'POST',
      headers: {
        authorization: basic(env.PAYPAL_CLIENT_ID!, env.PAYPAL_CLIENT_SECRET!),
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    },
    'paypal',
  );
  if (!s(r?.access_token)) throw new ProviderError('paypal: no access token');
  return r.access_token;
}

/** 从 PayPal 订单对象里取已完成的捕获。 */
function paypalCompleted(o: Json, eventId: string, rawType: string): PayEvent | null {
  const unit = o?.purchase_units?.[0];
  const cap = unit?.payments?.captures?.[0];
  if (o?.status !== 'COMPLETED' || cap?.status !== 'COMPLETED') return null;
  return {
    eventId,
    rawType,
    kind: 'paid',
    orderId: s(cap?.custom_id) ?? s(unit?.custom_id),
    providerRef: s(o?.id),
    amountMinor: minorOf(cap?.amount?.value),
    currency: up(cap?.amount?.currency_code),
  };
}

const paypal: Provider = {
  id: 'paypal',
  configured: (env) =>
    !!env.PAYPAL_CLIENT_ID && !!env.PAYPAL_CLIENT_SECRET && !!env.PAYPAL_WEBHOOK_ID,

  async create(env, order, ctx) {
    const token = await paypalToken(env);
    const r = await api(
      `${paypalBase(env)}/v2/checkout/orders`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
          'paypal-request-id': order.id,
        },
        body: JSON.stringify({
          intent: 'CAPTURE',
          purchase_units: [
            {
              reference_id: order.id,
              custom_id: order.id,
              description: `${order.sun.toLocaleString('en-IN')} Sun`,
              amount: { currency_code: order.currency, value: major(order.amountMinor) },
            },
          ],
          payment_source: {
            paypal: {
              experience_context: {
                user_action: 'PAY_NOW',
                shipping_preference: 'NO_SHIPPING',
                return_url: ctx.successUrl,
                cancel_url: ctx.cancelUrl,
              },
            },
          },
        }),
      },
      'paypal',
    );
    const link = (r?.links as Json[] | undefined)?.find(
      (l) => l?.rel === 'payer-action' || l?.rel === 'approve',
    );
    if (!s(r?.id) || !s(link?.href)) throw new ProviderError('paypal: unexpected response');
    return { providerRef: r.id, checkoutUrl: link.href };
  },

  async parseWebhook(env, headers, rawBody) {
    // PayPal 的签名要用它的证书验，这里用官方的 verify-webhook-signature 接口。
    // webhook_event 必须是收到的原文，所以手工拼请求体，不能 parse 之后再 stringify。
    const h = (n: string) => headers.get(n) ?? '';
    const tid = h('paypal-transmission-id');
    if (!tid || !h('paypal-transmission-sig')) return null;
    let evt: Json;
    try {
      evt = JSON.parse(rawBody);
    } catch {
      return null;
    }
    const meta = JSON.stringify({
      auth_algo: h('paypal-auth-algo'),
      cert_url: h('paypal-cert-url'),
      transmission_id: tid,
      transmission_sig: h('paypal-transmission-sig'),
      transmission_time: h('paypal-transmission-time'),
      webhook_id: env.PAYPAL_WEBHOOK_ID,
    });
    const token = await paypalToken(env);
    const v = await api(
      `${paypalBase(env)}/v1/notifications/verify-webhook-signature`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: `${meta.slice(0, -1)},"webhook_event":${rawBody}}`,
      },
      'paypal',
    );
    if (v?.verification_status !== 'SUCCESS') return null;

    const eventId = String(evt?.id ?? '');
    const rawType = String(evt?.event_type ?? '');
    const res = evt?.resource;
    if (!eventId) return null;
    switch (rawType) {
      case 'CHECKOUT.ORDER.APPROVED':
        return {
          eventId,
          rawType,
          kind: 'ignored',
          needsCapture: true,
          orderId: s(res?.purchase_units?.[0]?.custom_id),
          providerRef: s(res?.id),
        };
      case 'PAYMENT.CAPTURE.COMPLETED':
        return {
          eventId,
          rawType,
          kind: res?.status === 'COMPLETED' ? 'paid' : 'ignored',
          orderId: s(res?.custom_id),
          providerRef: s(res?.supplementary_data?.related_ids?.order_id),
          amountMinor: minorOf(res?.amount?.value),
          currency: up(res?.amount?.currency_code),
        };
      case 'PAYMENT.CAPTURE.DENIED':
        return { eventId, rawType, kind: 'failed', orderId: s(res?.custom_id) };
      case 'PAYMENT.CAPTURE.REFUNDED':
      case 'PAYMENT.CAPTURE.REVERSED':
        return { eventId, rawType, kind: 'refunded', orderId: s(res?.custom_id) };
      default:
        return { eventId, rawType, kind: 'ignored' };
    }
  },

  /** 查 PayPal 订单：买家已同意（APPROVED）就捕获；已完成就返回 paid。 */
  async sync(env, order) {
    if (!order.providerRef) return null;
    const token = await paypalToken(env);
    const url = `${paypalBase(env)}/v2/checkout/orders/${encodeURIComponent(order.providerRef)}`;
    const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    let o = await api(url, { headers }, 'paypal');
    if (o?.status === 'APPROVED') {
      o = await api(
        `${url}/capture`,
        { method: 'POST', headers: { ...headers, 'paypal-request-id': `cap-${order.id}` } },
        'paypal',
      );
    }
    return paypalCompleted(o, `sync:${order.providerRef}`, 'sync');
  },
};

// ---------- NOWPayments（数字货币托管发票：BTC / ETH / USDT / USDC 等） ----------

const nowBase = (env: Env) =>
  isLive(env) ? 'https://api.nowpayments.io/v1' : 'https://api-sandbox.nowpayments.io/v1';

/** NOWPayments 的签名内容：把回调 JSON 的键按字母排序（递归）后再序列化。 */
export function sortedJson(v: unknown): string {
  const sort = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(sort);
    if (x && typeof x === 'object') {
      const o = x as Record<string, unknown>;
      return Object.fromEntries(
        Object.keys(o)
          .sort()
          .map((k) => [k, sort(o[k])]),
      );
    }
    return x;
  };
  return JSON.stringify(sort(v));
}

const nowpayments: Provider = {
  id: 'nowpayments',
  configured: (env) => !!env.NOWPAYMENTS_API_KEY && !!env.NOWPAYMENTS_IPN_SECRET,

  async create(env, order, ctx) {
    const r = await api(
      `${nowBase(env)}/invoice`,
      {
        method: 'POST',
        headers: { 'x-api-key': env.NOWPAYMENTS_API_KEY!, 'content-type': 'application/json' },
        body: JSON.stringify({
          price_amount: order.amountMinor / 100,
          price_currency: order.currency.toLowerCase(),
          order_id: order.id,
          order_description: `${order.sun.toLocaleString('en-IN')} Sun`,
          ipn_callback_url: `${ctx.apiOrigin}/v1/pay/webhooks/nowpayments`,
          success_url: ctx.successUrl,
          cancel_url: ctx.cancelUrl,
          is_fixed_rate: true,
        }),
      },
      'nowpayments',
    );
    if (r?.id === undefined || !s(r?.invoice_url))
      throw new ProviderError('nowpayments: unexpected response');
    return { providerRef: String(r.id), checkoutUrl: r.invoice_url };
  },

  async parseWebhook(env, headers, rawBody) {
    // x-nowpayments-sig = hex(HMAC-SHA512(键排序后的 JSON, IPN secret))
    const sig = headers.get('x-nowpayments-sig') ?? '';
    let evt: Json;
    try {
      evt = JSON.parse(rawBody);
    } catch {
      return null;
    }
    const expect = await hmacHex(env.NOWPAYMENTS_IPN_SECRET!, sortedJson(evt), 'SHA-512');
    if (!sig || !(await safeEqual(sig.toLowerCase(), expect))) return null;

    const status = String(evt?.payment_status ?? '');
    const kind: PayEventKind =
      status === 'finished'
        ? 'paid'
        : status === 'failed'
          ? 'failed'
          : status === 'expired'
            ? 'expired'
            : status === 'refunded'
              ? 'refunded'
              : 'ignored'; // waiting / confirming / confirmed / sending / partially_paid
    return {
      eventId: `${evt?.payment_id ?? ''}:${status}`,
      rawType: status,
      kind,
      orderId: s(evt?.order_id),
      providerRef: evt?.invoice_id === undefined ? undefined : String(evt.invoice_id),
      // finished 表示发票已按标价付清（少付是 partially_paid，不会到 finished）
      amountMinor: minorOf(evt?.price_amount),
      currency: up(evt?.price_currency),
    };
  },
};

// ---------- 模拟渠道（只在测试模式下、配了 PAY_MOCK_SECRET 才启用） ----------

export const mockCheckoutSig = (env: Env, orderId: string) =>
  hmacHex(env.PAY_MOCK_SECRET!, `mock-checkout|${orderId}`);

/** 生成一条带签名的模拟回调（模拟收银台和测试用）。 */
export async function mockWebhook(
  env: Env,
  body: { type: PayEventKind; orderId: string; providerRef?: string | null } & Partial<
    Pick<PayEvent, 'amountMinor' | 'currency'>
  >,
): Promise<{ rawBody: string; headers: Headers }> {
  const rawBody = JSON.stringify({ id: `mevt_${uuid()}`, ...body });
  return {
    rawBody,
    headers: new Headers({ 'x-mock-signature': await hmacHex(env.PAY_MOCK_SECRET!, rawBody) }),
  };
}

const mock: Provider = {
  id: 'mock',
  configured: (env) => !isLive(env) && !!env.PAY_MOCK_SECRET && env.PAY_MOCK_SECRET.length >= 24,

  async create(env, order, ctx) {
    const sig = await mockCheckoutSig(env, order.id);
    return {
      providerRef: `mock_${uuid()}`,
      checkoutUrl: `${ctx.apiOrigin}/v1/pay/mock/checkout?order=${order.id}&sig=${sig}`,
    };
  },

  async parseWebhook(env, headers, rawBody) {
    const sig = headers.get('x-mock-signature') ?? '';
    if (!sig || !(await safeEqual(sig, await hmacHex(env.PAY_MOCK_SECRET!, rawBody)))) return null;
    const evt = JSON.parse(rawBody) as Json;
    const kinds: PayEventKind[] = ['paid', 'failed', 'expired', 'refunded', 'ignored'];
    if (!s(evt?.id) || !kinds.includes(evt?.type)) return null;
    return {
      eventId: evt.id,
      rawType: evt.type,
      kind: evt.type,
      orderId: s(evt.orderId),
      providerRef: s(evt.providerRef),
      amountMinor: typeof evt.amountMinor === 'number' ? evt.amountMinor : undefined,
      currency: up(evt.currency),
    };
  },
};

export const PROVIDERS: Record<ProviderId, Provider> = {
  stripe,
  razorpay,
  paypal,
  nowpayments,
  mock,
};

export const isProviderId = (v: string): v is ProviderId => Object.hasOwn(PROVIDERS, v);
