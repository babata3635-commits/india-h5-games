// 充值支付：档位、下单、回调入账。
//
// 安全原则：
// - 价格和 Sun 数量只看服务端的档位表，前端只传档位 id 和支付方式。
// - 入账只有两个来源：验签通过的支付平台回调，或服务器自己向支付平台查到「已付款」。
//   浏览器跳回大厅这件事本身不会加余额。
// - 入账前核对订单号、支付平台单号、币种、金额，全部一致才入账。
// - 幂等：同一笔订单只会从未付款变成 paid 一次，加余额和写账本跟这次状态变化在同一个事务里。
import { uuid } from './crypto';
import { getLimits, type Env } from './env';
import { ApiError } from './errors';
import {
  PROVIDERS,
  ProviderError,
  isLive,
  type PayEvent,
  type Provider,
  type ProviderId,
} from './pay-providers';
import { enforce } from './ratelimit';

export const PAY_METHODS = [
  { id: 'upi', providers: ['razorpay'], currency: 'INR', minMinor: 0 },
  { id: 'card', providers: ['stripe', 'razorpay'], currency: 'INR', minMinor: 0 },
  { id: 'google_pay', providers: ['stripe'], currency: 'INR', minMinor: 0 },
  { id: 'apple_pay', providers: ['stripe'], currency: 'INR', minMinor: 0 },
  // PayPal 每笔有固定手续费，数字货币有链上最低金额，太小的档位不开放
  { id: 'paypal', providers: ['paypal'], currency: 'USD', minMinor: 100 },
  { id: 'crypto', providers: ['nowpayments'], currency: 'USD', minMinor: 500 },
  { id: 'test', providers: ['mock'], currency: 'INR', minMinor: 0 },
] as const satisfies readonly {
  id: string;
  providers: readonly ProviderId[];
  currency: 'INR' | 'USD';
  minMinor: number;
}[];

export type PayMethodId = (typeof PAY_METHODS)[number]['id'];
/** 充值总开关，默认关闭。 */
export const payEnabled = (env: Env) => env.PAY_ENABLED === 'true';

export const isPayMethod = (v: unknown): v is PayMethodId =>
  typeof v === 'string' && PAY_METHODS.some((m) => m.id === v);

function providerFor(env: Env, method: PayMethodId): Provider | null {
  const def = PAY_METHODS.find((m) => m.id === method)!;
  for (const id of def.providers) if (PROVIDERS[id].configured(env)) return PROVIDERS[id];
  return null;
}

interface PackageRow {
  id: string;
  inr_paise: number;
  usd_cents: number;
  sun: number;
  sun_base: number;
  first_only: number;
  best: number;
}

interface OrderRow {
  id: string;
  user_id: string;
  package_id: string;
  provider: ProviderId;
  method: string;
  currency: string;
  amount_minor: number;
  sun: number;
  status: 'created' | 'paid' | 'failed' | 'expired' | 'refunded';
  provider_ref: string | null;
  checkout_url: string | null;
  return_url: string | null;
  sun_credited: number | null;
}

const firstUsed = async (db: D1Database, userId: string) =>
  !!(await db
    .prepare(
      `SELECT 1 FROM pay_orders WHERE user_id = ? AND first_only = 1 AND status IN ('paid', 'refunded') LIMIT 1`,
    )
    .bind(userId)
    .first());

/** 充值页用：当前可买的档位、可用的支付方式。 */
export async function listPackages(env: Env, userId: string) {
  const { results } = await env.DB.prepare(
    'SELECT id, inr_paise, usd_cents, sun, sun_base, first_only, best FROM pay_packages WHERE active = 1 ORDER BY sort, inr_paise',
  ).all<PackageRow>();
  if (!payEnabled(env))
    return { enabled: false, testMode: !isLive(env), methods: [], packages: [] };
  const used = await firstUsed(env.DB, userId);
  return {
    enabled: true,
    testMode: !isLive(env),
    // 所有正式支付方式都列出来，没接通的 available=false（充值页显示成灰色）；
    // 模拟渠道只在启用时出现
    methods: PAY_METHODS.filter((m) => m.id !== 'test' || providerFor(env, m.id)).map((m) => ({
      id: m.id,
      currency: m.currency,
      minMinor: m.minMinor,
      available: !!providerFor(env, m.id),
    })),
    packages: results.map((p) => ({
      id: p.id,
      inr: p.inr_paise / 100,
      usd: p.usd_cents / 100,
      sun: p.sun,
      bonus: p.sun - p.sun_base,
      firstOnly: p.first_only === 1,
      best: p.best === 1,
      available: !(p.first_only === 1 && used),
    })),
  };
}

const view = (o: OrderRow, balance?: number) => ({
  orderId: o.id,
  status: o.status,
  packageId: o.package_id,
  method: o.method,
  currency: o.currency,
  amount: o.amount_minor / 100,
  sun: o.sun_credited ?? o.sun,
  checkoutUrl: o.status === 'created' ? o.checkout_url : null,
  ...(balance === undefined ? {} : { balance }),
});

const loadOrder = (db: D1Database, id: string) =>
  db.prepare('SELECT * FROM pay_orders WHERE id = ?').bind(id).first<OrderRow>();

const forProvider = (o: OrderRow) => ({
  id: o.id,
  currency: o.currency,
  amountMinor: o.amount_minor,
  sun: o.sun,
  providerRef: o.provider_ref,
});

export interface CreateOrderInput {
  packageId: string;
  method: PayMethodId;
  clientOrderId: string;
  /** sun-api 自己的 origin */
  apiOrigin: string;
  /** 付款后跳回的大厅 origin（已校验在允许列表里） */
  returnOrigin: string;
}

/** 下单：按 (userId, clientOrderId) 幂等，重复请求返回同一笔订单。 */
export async function createPayOrder(
  env: Env,
  userId: string,
  input: CreateOrderInput,
  now: number,
) {
  const db = env.DB;
  const find = () =>
    db
      .prepare('SELECT * FROM pay_orders WHERE user_id = ? AND client_order_id = ?')
      .bind(userId, input.clientOrderId)
      .first<OrderRow>();
  const replay = (o: OrderRow) => {
    if (o.package_id !== input.packageId || o.method !== input.method)
      throw new ApiError('ORDER_MISMATCH', 'clientOrderId was already used for a different order');
    return view(o);
  };
  if (!payEnabled(env)) throw new ApiError('PAY_UNAVAILABLE', 'top-ups are closed');
  const existing = await find();
  if (existing) return replay(existing);

  const def = PAY_METHODS.find((m) => m.id === input.method)!;
  const provider = providerFor(env, input.method);
  if (!provider) throw new ApiError('PAY_UNAVAILABLE', 'payment method is not available');

  const u = await db
    .prepare('SELECT status FROM users WHERE id = ?')
    .bind(userId)
    .first<{ status: string }>();
  if (!u) throw new ApiError('UNAUTHORIZED', 'unknown user');
  if (u.status !== 'active') throw new ApiError('FORBIDDEN', 'account disabled');

  const pkg = await db
    .prepare('SELECT * FROM pay_packages WHERE id = ? AND active = 1')
    .bind(input.packageId)
    .first<PackageRow>();
  if (!pkg) throw new ApiError('BAD_REQUEST', 'packageId is invalid');
  const amountMinor = def.currency === 'INR' ? pkg.inr_paise : pkg.usd_cents;
  if (amountMinor < def.minMinor)
    throw new ApiError('PAY_UNAVAILABLE', 'this pack is too small for the chosen payment method');
  if (pkg.first_only === 1 && (await firstUsed(db, userId)))
    throw new ApiError('PAY_UNAVAILABLE', 'first top-up offer already used');

  await enforce(db, `pay-create:user:${userId}`, getLimits(env).payCreatePerUser, 600, now);

  const id = `p_${uuid()}`;
  const returnUrl = `${input.returnOrigin}/recharge`;
  const ins = await db
    .prepare(
      `INSERT INTO pay_orders (id, user_id, package_id, provider, method, currency, amount_minor,
         sun, sun_base, first_only, client_order_id, return_url, test, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?14)
       ON CONFLICT (user_id, client_order_id) DO NOTHING`,
    )
    .bind(
      id,
      userId,
      pkg.id,
      provider.id,
      input.method,
      def.currency,
      amountMinor,
      pkg.sun,
      pkg.sun_base,
      pkg.first_only,
      input.clientOrderId,
      returnUrl,
      isLive(env) ? 0 : 1,
      now,
    )
    .run();
  if (ins.meta.changes !== 1) {
    const raced = await find();
    if (raced) return replay(raced);
    throw new ApiError('INTERNAL');
  }

  try {
    const r = await provider.create(
      env,
      { id, currency: def.currency, amountMinor, sun: pkg.sun, providerRef: null },
      {
        apiOrigin: input.apiOrigin,
        successUrl: `${returnUrl}?order=${id}&pay=return`,
        cancelUrl: `${returnUrl}?order=${id}&pay=cancel`,
      },
    );
    await db
      .prepare('UPDATE pay_orders SET provider_ref = ?2, checkout_url = ?3 WHERE id = ?1')
      .bind(id, r.providerRef, r.checkoutUrl)
      .run();
  } catch (e) {
    await db
      .prepare(`UPDATE pay_orders SET status = 'failed', updated_at = ?2 WHERE id = ?1`)
      .bind(id, now)
      .run();
    if (!(e instanceof ProviderError)) throw e;
    console.error(e.message);
    throw new ApiError('PAY_PROVIDER', 'payment provider is unavailable, try again later');
  }
  return view((await loadOrder(db, id))!);
}

/**
 * 入账。三条语句在一个事务里：
 * 1) 订单从未付款变成 paid（只有这一步命中，后两步才会生效）
 * 2) 加余额  3) 写账本（账本 UNIQUE(type, ref) 再兜一层）
 * 首充档位如果这个用户已经用过，按不含赠送的标准数量入账。
 */
async function credit(db: D1Database, orderId: string, now: number): Promise<boolean> {
  const creditId = `pc_${uuid()}`;
  const [mark] = await db.batch([
    db
      .prepare(
        `UPDATE pay_orders SET status = 'paid', paid_at = ?2, updated_at = ?2, credit_id = ?3,
           sun_credited = CASE WHEN first_only = 1 AND EXISTS (
               SELECT 1 FROM pay_orders o2 WHERE o2.user_id = pay_orders.user_id AND o2.id != pay_orders.id
                 AND o2.first_only = 1 AND o2.status IN ('paid', 'refunded'))
             THEN sun_base ELSE sun END
         WHERE id = ?1 AND status IN ('created', 'failed', 'expired')`,
      )
      .bind(orderId, now, creditId),
    db
      .prepare(
        `UPDATE users SET balance = balance + (SELECT sun_credited FROM pay_orders WHERE credit_id = ?1)
         WHERE id = (SELECT user_id FROM pay_orders WHERE credit_id = ?1)`,
      )
      .bind(creditId),
    db
      .prepare(
        `INSERT INTO ledger (user_id, type, amount, balance_after, ref, note, created_at)
         SELECT u.id, 'purchase', o.sun_credited, u.balance, o.id, o.method || ' ' || o.currency, ?2
         FROM pay_orders o JOIN users u ON u.id = o.user_id WHERE o.credit_id = ?1`,
      )
      .bind(creditId, now),
  ]);
  return mark?.meta.changes === 1;
}

export type EventOutcome =
  'credited' | 'already_paid' | 'marked' | 'ignored' | 'duplicate' | 'unknown_order' | 'mismatch';

async function apply(env: Env, provider: Provider, evt: PayEvent, now: number) {
  const db = env.DB;
  if (evt.kind === 'ignored' || !evt.orderId) return 'ignored';
  const o = await loadOrder(db, evt.orderId);
  if (!o || o.provider !== provider.id) return 'unknown_order';

  if (evt.kind === 'paid') {
    if (o.status === 'paid') return 'already_paid';
    // 订单号、平台单号、币种、金额必须和下单时一致
    if (
      !o.provider_ref ||
      evt.providerRef !== o.provider_ref ||
      evt.currency !== o.currency ||
      evt.amountMinor !== o.amount_minor
    ) {
      console.error(
        `pay mismatch: order ${o.id} expects ${o.amount_minor} ${o.currency} ref ${o.provider_ref}, ` +
          `event ${evt.eventId} has ${evt.amountMinor} ${evt.currency} ref ${evt.providerRef}`,
      );
      return 'mismatch';
    }
    return (await credit(db, o.id, now)) ? 'credited' : 'already_paid';
  }

  // failed / expired：只动还没付款的订单。refunded：只做标记，是否扣回 Sun 由运营在后台处理
  const from = evt.kind === 'refunded' ? `('paid')` : `('created')`;
  const r = await db
    .prepare(
      `UPDATE pay_orders SET status = ?2, updated_at = ?3 WHERE id = ?1 AND status IN ${from}`,
    )
    .bind(o.id, evt.kind, now)
    .run();
  return r.meta.changes === 1 ? 'marked' : 'ignored';
}

/** 处理一条已经验过签的支付事件。同一个事件 id 只处理一次。 */
export async function handlePayEvent(
  env: Env,
  provider: Provider,
  evt: PayEvent,
  now: number,
): Promise<EventOutcome> {
  const db = env.DB;
  const seen = await db
    .prepare('SELECT 1 FROM pay_events WHERE provider = ? AND event_id = ?')
    .bind(provider.id, evt.eventId)
    .first();
  if (seen) return 'duplicate';

  let outcome: EventOutcome = await apply(env, provider, evt, now);

  // PayPal：买家同意付款后由服务器捕获；捕获成功等同于一条 paid 事件
  if (evt.needsCapture && evt.orderId && provider.sync) {
    const o = await loadOrder(db, evt.orderId);
    if (
      o &&
      o.provider === provider.id &&
      o.status === 'created' &&
      o.provider_ref === evt.providerRef
    ) {
      const paid = await provider.sync(env, forProvider(o));
      if (paid) outcome = await apply(env, provider, paid, now);
    }
  }

  // 处理完才登记：中途出错时支付平台会重发，入账本身是幂等的
  await db
    .prepare(
      `INSERT OR IGNORE INTO pay_events (provider, event_id, order_id, kind, outcome, received_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(provider.id, evt.eventId, evt.orderId ?? null, evt.rawType.slice(0, 80), outcome, now)
    .run();
  return outcome;
}

/**
 * 玩家查自己的订单（付款后跳回大厅时轮询）。
 * 订单还没付款时，服务器会去支付平台核对一次（Stripe 查会话、PayPal 捕获），
 * 这样回调晚到也不影响到账。结果仍然只取自支付平台，不取自浏览器。
 */
export async function getPayOrder(env: Env, userId: string, orderId: string, now: number) {
  const db = env.DB;
  let o = await loadOrder(db, orderId);
  if (!o || o.user_id !== userId) throw new ApiError('NOT_FOUND', 'order not found');
  const provider = PROVIDERS[o.provider];
  if (o.status === 'created' && provider?.sync && provider.configured(env)) {
    await enforce(db, `pay-sync:user:${userId}`, getLimits(env).paySyncPerUser, 60, now);
    try {
      const evt = await provider.sync(env, forProvider(o));
      if (evt) await apply(env, provider, evt, now);
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      console.error(e.message);
    }
    o = (await loadOrder(db, orderId))!;
  }
  const u = await db
    .prepare('SELECT balance FROM users WHERE id = ?')
    .bind(userId)
    .first<{ balance: number }>();
  return view(o, u?.balance ?? 0);
}

/** 运营后台：支付订单列表。 */
export async function listPayOrders(
  db: D1Database,
  f: { userId?: string; status?: string; limit: number },
) {
  const { results } = await db
    .prepare(
      `SELECT id AS orderId, user_id AS userId, package_id AS packageId, provider, method, currency,
              amount_minor AS amountMinor, sun, sun_credited AS sunCredited, status,
              provider_ref AS providerRef, test, created_at AS createdAt, paid_at AS paidAt
       FROM pay_orders WHERE (?1 IS NULL OR user_id = ?1) AND (?2 IS NULL OR status = ?2)
       ORDER BY created_at DESC LIMIT ?3`,
    )
    .bind(f.userId ?? null, f.status ?? null, f.limit)
    .all();
  return { items: results };
}

/** 模拟收银台（只有 mock 渠道启用时能打开）：一个带「付款 / 取消」按钮的页面。 */
export function mockCheckoutPage(o: { id: string; amount: string; sun: number }, sig: string) {
  const q = `order=${encodeURIComponent(o.id)}&sig=${encodeURIComponent(sig)}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Test checkout</title>
<style>body{font-family:system-ui,sans-serif;background:#0f0b15;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0}
main{background:#17131f;border:1px solid #3b2d60;border-radius:16px;padding:28px;max-width:340px;width:calc(100% - 32px);box-sizing:border-box}
.tag{display:inline-block;background:#f6c453;color:#241426;font-weight:800;font-size:11px;padding:4px 10px;border-radius:99px}
h1{font-size:28px;margin:14px 0 4px}p{color:#aaa0bf;font-size:13px;margin:0 0 20px}
button{width:100%;padding:14px;border-radius:12px;border:0;font-weight:800;font-size:14px;margin-top:10px;cursor:pointer}
.pay{background:linear-gradient(90deg,#f6c453,#e755a7);color:#fff}.cancel{background:#241d31;color:#aaa0bf}</style></head>
<body><main><span class="tag">TEST MODE · no real money</span>
<h1>${o.amount}</h1><p>☀ ${o.sun.toLocaleString('en-IN')} Sun</p>
<form method="post" action="/v1/pay/mock/checkout?${q}">
<button class="pay" name="action" value="pay" data-testid="mock-pay">Pay (test)</button>
<button class="cancel" name="action" value="cancel" data-testid="mock-cancel">Cancel</button>
</form></main></body></html>`;
}

export { loadOrder as loadPayOrder };
