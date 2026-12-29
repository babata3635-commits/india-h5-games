/**
 * Bitrefill API v2（https://api.bitrefill.com/v2）：后台用它给金蛋的线上奖品（话费充值、礼品卡）下单。
 * 说明见 docs/integration/bitrefill.md。接口细节按 DramaPX 项目 12-27 用真实密钥查过的结果写：
 * - 一个账户有 BTC/EUR/USD 几种余额，默认 BTC：建订单必须带 balance_currency: 'USD'，并核对订单真按美元计价。
 * - 未付款订单真实返回 {status:'not_delivered', payment:{status:'unpaid'}}（文档写 status:'unpaid'，两种都认）。
 * - 余额 balances[] 里的 USD 单位是美分；订单 payment.price 单位是美元。
 * - 商品列表里的价格是账户默认币种的最小单位（price_currency/price_decimals），只当参考；以订单的美元价为准。
 * - 面额看 packages[].amount（卢比），value 是文字（Jio ₹10 写的是 "₹7.47 Talktime Top-Up"）。
 * - 错误返回 {error_code, message}。商家密钥写成 ID:SECRET，用 Basic。
 *
 * 规则（用户 12-24 定"线上奖品半自动发放、人工审核"）：
 * - 只在后台由运营点按钮下单，玩家那边不能触发，没有全自动模式。
 * - 两步：①报价 = 建一张未付款订单（不花钱），把订单号和美元价存下来给运营看；
 *   ②确认 = 只给这一张订单付款一次。付款没收到回答时只查这张订单，绝不新建。
 * - 一条领奖记录最多一笔订单（bitrefill_orders.claim_id 主键）；状态从 quoted 改成 paying 是一条条件 UPDATE，连点也只付一次。
 * - 价格超过 BITREFILL_MAX_USD（默认 50 美元）的订单不付款。
 * - 到账后把兑换码写进领奖记录的「快递单号 / 兑换码」，并标记已发放，玩家那边自动变灰。
 */
import type { Env } from './env';
import { ApiError } from './errors';
import { getSetting, type FestivalPrize } from './settings';

const BASE = 'https://api.bitrefill.com/v2';
const TIMEOUT_MS = 25_000;
const PAY_IN = 'USD';
/** 报价（未付款订单）多久内可以确认付款 */
const QUOTE_TTL_MS = 30 * 60_000;
/** 付款没收到回答：订单过了这么久还是未付款，才算没付 */
const UNPAID_AFTER_MS = 10 * 60_000;
/** 付款中的订单过了这么久还没结果，才允许人工作废 */
const RELEASE_AFTER_MS = 60 * 60_000;

export const bitrefillConfigured = (env: Env) => !!env.BITREFILL_API_KEY?.trim();
const maxUsd = (env: Env) => {
  const n = Number(env.BITREFILL_MAX_USD);
  return Number.isFinite(n) && n > 0 ? n : 50;
};

type Json = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {});
/** Bitrefill 的话原样给后台看，但去掉手机号 */
const clean = (t: unknown) =>
  str(t)
    .replace(/\+?\d[\d\s-]{8,}\d/g, '…')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
const SAY: Record<string, string> = {
  balance_too_low: 'Bitrefill 余额不够，请先充值',
  insufficient_balance: 'Bitrefill 余额不够，请先充值',
  out_of_stock: '这个面额暂时没货',
  not_found: 'Bitrefill 上找不到这个商品',
  invalid_phone_number: 'Bitrefill 说号码不对',
  unsupported_operator: 'Bitrefill 不支持这个号码的运营商',
  '401': 'Bitrefill 密钥不对或已失效',
  '403': '这个 Bitrefill 密钥没有权限买这个商品',
  '429': '问 Bitrefill 太快了，请过一分钟再试',
};

/** 调用结果：ok=false 且 status=0 表示不知道 Bitrefill 收没收到（超时、断网、看不懂的回答） */
type Res = { ok: true; data: unknown; meta: Json } | { ok: false; status: number; error: string };
async function call(env: Env, method: 'GET' | 'POST', path: string, body?: Json): Promise<Res> {
  const key = env.BITREFILL_API_KEY?.trim();
  if (!key) throw new ApiError('BITREFILL_UNAVAILABLE', 'BITREFILL_API_KEY is not set');
  const auth = key.includes(':') ? `Basic ${btoa(key)}` : `Bearer ${key}`;
  try {
    const r = await fetch(`${BASE}/${path}`, {
      method,
      redirect: 'error',
      headers: {
        Authorization: auth,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const d = obj(await r.json().catch(() => null));
    if (r.ok && d.data != null) return { ok: true, data: d.data, meta: obj(d.meta) };
    if (r.ok) return { ok: false, status: 0, error: 'Bitrefill 的回答看不懂' };
    const code = str(d.error_code) || str(obj(d.error).code);
    return {
      ok: false,
      status: r.status,
      error:
        SAY[code] ||
        SAY[String(r.status)] ||
        clean(d.message || obj(d.error).message || code) ||
        `Bitrefill 出错 ${r.status}`,
    };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      error: (e as Error).name === 'TimeoutError' ? 'Bitrefill 没有及时回答' : '连不上 Bitrefill',
    };
  }
}
/** 查询类接口：失败直接报给后台 */
async function must(env: Env, method: 'GET' | 'POST', path: string, body?: Json) {
  const r = await call(env, method, path, body);
  if (!r.ok)
    throw new ApiError('BITREFILL_ERROR', `Bitrefill: ${r.error}`, { httpStatus: r.status });
  return r;
}

// ---------- 账户和商品目录 ----------

/** GET /v1/admin/bitrefill/status：有没有配密钥、美元余额 */
export async function bitrefillStatus(env: Env) {
  if (!bitrefillConfigured(env)) return { configured: false as const };
  const d = obj((await must(env, 'GET', 'accounts/balance')).data);
  // {balance, currency} 是默认那种余额；balances[] 里每种都有，单位是分
  const usd = (Array.isArray(d.balances) ? (d.balances as Json[]) : []).find(
    (x) => str(x.currency).toUpperCase() === PAY_IN,
  );
  return {
    configured: true as const,
    balance: usd ? Number(usd.balance) / 100 : null,
    currency: PAY_IN,
    maxUsd: maxUsd(env),
  };
}

export interface BitrefillPackage {
  id: string;
  /** 卢比面额（packages[].amount，没有时从 value 里取数字） */
  amount: number | null;
  /** Bitrefill 的文字说明，例如 "₹7.47 Talktime Top-Up" */
  label: string;
  /** 美元参考价（只有列表价本来就是美元时才有） */
  usd: number | null;
}
export interface BitrefillProduct {
  id: string;
  name: string;
  country: string;
  currency: string;
  recipientType: string;
  inStock: boolean;
  packages: BitrefillPackage[];
  range: { min: number; max: number; step: number } | null;
}
const rupees = (v: unknown) => {
  const m = /^\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)/i.exec(str(v));
  return m ? Number(m[1]!.replace(/,/g, '')) : null;
};
const listUsd = (x: Json) => {
  const p = Number(x.price);
  const cur = str(x.price_currency).toUpperCase();
  if (!(p > 0) || (cur && cur !== PAY_IN)) return null;
  return Math.round((p / 10 ** (Number(x.price_decimals) || 0)) * 10000) / 10000;
};
function slimProduct(raw: unknown): BitrefillProduct {
  const p = obj(raw);
  const pk = p.packages;
  const packs = Array.isArray(pk)
    ? (pk as Json[])
    : pk && typeof pk === 'object'
      ? [pk as Json]
      : [];
  const r = obj(p.range);
  return {
    id: str(p.id),
    name: str(p.name),
    country: str(p.country_code),
    currency: str(p.currency),
    recipientType: str(p.recipient_type),
    inStock: p.in_stock !== false,
    packages: packs
      .map((x) => ({
        id: str(x.package_id || x.id),
        amount: Number(x.amount) > 0 ? Number(x.amount) : rupees(x.value),
        label: str(x.value).slice(0, 80),
        usd: listUsd(x),
      }))
      .filter((x) => x.id)
      .slice(0, 60),
    range:
      typeof r.min === 'number' && typeof r.max === 'number'
        ? { min: r.min, max: r.max, step: typeof r.step === 'number' ? r.step : 1 }
        : null,
  };
}

/** GET /v1/admin/bitrefill/products?q=&country=IN&phone=1：搜索或按国家浏览商品（后台挑奖品用） */
export async function bitrefillProducts(
  env: Env,
  q: { q?: string; country?: string; start?: number; phoneOnly?: boolean },
) {
  const params = new URLSearchParams();
  const kw = (q.q ?? '').trim().slice(0, 60);
  if (kw) params.set('q', kw);
  const country = (q.country ?? '').trim().toUpperCase();
  if (!kw && /^[A-Z]{2}$/.test(country)) params.set('country', country);
  if (!kw && q.phoneOnly) params.set('type', 'phone_refill');
  params.set('start', String(Math.max(0, Math.floor(q.start ?? 0))));
  params.set('limit', '50');
  const r = await must(env, 'GET', `${kw ? 'products/search' : 'products'}?${params}`);
  const list = Array.isArray(r.data) ? r.data : [];
  return {
    items: list.map(slimProduct),
    total: typeof r.meta.total_results === 'number' ? r.meta.total_results : null,
    more: !!str(r.meta._next),
  };
}

async function product(env: Env, id: string) {
  return slimProduct((await must(env, 'GET', `products/${encodeURIComponent(id)}`)).data);
}

/** 面额：奖品里配的可以是 package_id 或卢比数字；对不上固定面额但商品支持任意面额时按数字下单 */
export function resolvePkg(p: BitrefillProduct, pkg: string) {
  const want = pkg.includes('<&>') ? pkg.split('<&>')[1]! : pkg;
  const n = Number(want);
  const found =
    p.packages.find((x) => x.id === pkg || x.id === `${p.id}<&>${want}`) ??
    (Number.isFinite(n) ? p.packages.find((x) => x.amount === n) : undefined);
  if (found)
    return { packageId: found.id, amount: found.amount, label: found.label, usd: found.usd };
  const g = p.range;
  if (g && Number.isFinite(n) && n >= g.min && n <= g.max) {
    const off = (n - g.min) / (g.step || 1);
    if (Math.abs(off - Math.round(off)) < 1e-6)
      return { value: n, amount: n, label: String(n), usd: null as number | null };
  }
  return null;
}

// ---------- 领奖记录 ----------

interface ClaimRow {
  id: string;
  kind: string | null;
  eventId: string;
  prizeId: string;
  status: string;
  name: string | null;
}
async function claimOf(env: Env, claimId: string) {
  const c = await env.DB.prepare(
    `SELECT f.id, (SELECT d.kind FROM festival_draws d WHERE d.id = f.id) AS kind, f.event_id AS eventId,
            f.prize_id AS prizeId, f.status, f.name
     FROM festival_claims f WHERE f.id = ?`,
  )
    .bind(claimId)
    .first<ClaimRow>();
  if (!c) throw new ApiError('NOT_FOUND', 'unknown claim');
  if (c.kind !== 'digital')
    throw new ApiError('BITREFILL_UNAVAILABLE', '只有线上奖品能用 Bitrefill 发放');
  const s = await getSetting(env.DB, 'festival');
  const prize: FestivalPrize | undefined =
    c.eventId === s.eventId ? s.prizes.find((p) => p.id === c.prizeId) : undefined;
  return { c, prize };
}

/** 话费充值要 +91 加 10 位：10 位印度手机号补 +91；已经带 + 的原样（去掉空格横线） */
export function toE164(raw: string): string {
  const t = raw.trim();
  const digits = t.replace(/\D/g, '');
  if (t.startsWith('+') && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return '';
}
const isPhoneProduct = (p: BitrefillProduct) => /phone/i.test(p.recipientType);

const OP_RE: Record<string, RegExp> = {
  Jio: /\bjio\b/i,
  Airtel: /\bairtel\b/i,
  Vi: /\bvodafone\b|\bidea\b|\bvi\b/i,
  BSNL: /\bbsnl\b/i,
};
const NOT_MOBILE = /\bdth\b|digital tv|broadband|fiber|postpaid|landline/i;
const opsIn = (text: string) => Object.keys(OP_RE).filter((k) => OP_RE[k]!.test(text));
/** 问 Bitrefill 这个号码是哪家（查不到返回 []，没查成返回 null；只作提示，不挡下单） */
async function operatorsOf(env: Env, phone: string): Promise<string[] | null> {
  const r = await call(env, 'GET', `check_phone_number?phone_number=${encodeURIComponent(phone)}`);
  if (!r.ok) return r.status === 404 || r.status === 400 ? [] : null;
  const d = r.data;
  const list = (
    Array.isArray(d) ? d : Array.isArray(obj(d).operators) ? obj(d).operators : [d]
  ) as unknown[];
  const names = list
    .map((p) => `${str(obj(p).name)} ${str(obj(p).id).replace(/-/g, ' ')}`)
    .filter((t) => t.trim() && !NOT_MOBILE.test(t));
  return [...new Set(names.flatMap(opsIn))];
}

/** 商品和面额：请求里给了就用请求的（运营当场改），否则用奖品设置里配的 */
function pick(b: Json, prize: FestivalPrize | undefined) {
  const productId = (str(b.productId).trim() || prize?.bitrefillProduct || '').trim();
  const pkg = (str(b.package).trim() || prize?.bitrefillPackage || '').trim();
  if (!productId || !pkg)
    throw new ApiError(
      'BITREFILL_UNAVAILABLE',
      '这个奖还没配 Bitrefill 商品：先在奖品表里填商品和面额并保存',
    );
  if (productId.length > 120 || pkg.length > 120) throw new ApiError('BAD_REQUEST', 'id too long');
  return { productId, pkg };
}

interface OrderRow {
  claim_id: string;
  product_id: string;
  package: string;
  phone: string | null;
  invoice_id: string | null;
  status: string;
  price: string | null;
  refused: number | null;
  error: string | null;
  paid_at: number | null;
  created_at: number;
  updated_at: number;
}
const rowOf = (env: Env, claimId: string) =>
  env.DB.prepare(`SELECT * FROM bitrefill_orders WHERE claim_id = ?`)
    .bind(claimId)
    .first<OrderRow>();

const isUnpaid = (inv: Json) => inv.status === 'unpaid' || obj(inv.payment).status === 'unpaid';

/**
 * POST /v1/admin/festival/claims/:id/bitrefill/quote：报价。
 * 在 Bitrefill 建一张未付款订单（不花钱），核对商品、美元计价和价格上限，存下订单号给确认用。
 * 同一条记录可以重新报价（旧的未付款订单作废），已经在付款或付过的不行。
 */
export async function bitrefillQuote(env: Env, claimId: string, b: Json, now: number) {
  const { c, prize } = await claimOf(env, claimId);
  if (c.status !== 'submitted')
    throw new ApiError(
      'BITREFILL_UNAVAILABLE',
      c.status === 'pending' ? '玩家还没填充值账号' : '这条已经处理过了，请刷新',
    );
  const old = await rowOf(env, claimId);
  if (old && old.status !== 'quoted' && old.status !== 'failed')
    throw new ApiError('BITREFILL_UNAVAILABLE', '这条已经下过单了，请刷新看结果');
  const { productId, pkg } = pick(b, prize);
  const p = await product(env, productId);
  if (!p.inStock) throw new ApiError('BITREFILL_UNAVAILABLE', '这个 Bitrefill 商品暂时没货');
  const o = resolvePkg(p, pkg);
  if (!o)
    throw new ApiError(
      'BAD_REQUEST',
      `Bitrefill 的 ${p.id} 没有面额 ${pkg}，请在奖品表里改成目录里有的面额`,
    );
  let phone = '';
  let ops: string[] | null = null;
  if (isPhoneProduct(p)) {
    phone = toE164(str(b.phone) || c.name || '');
    if (!phone) throw new ApiError('BAD_REQUEST', '话费充值要 +91 加 10 位手机号，请确认号码');
    ops = await operatorsOf(env, phone);
  }

  const made = await call(env, 'POST', 'invoices', {
    products: [
      {
        product_id: p.id,
        ...('packageId' in o ? { package_id: o.packageId } : { value: o.value }),
        ...(phone ? { phone_number: phone } : {}),
        quantity: 1,
      },
    ],
    payment_method: 'balance',
    balance_currency: PAY_IN,
    auto_pay: false,
  });
  if (!made.ok) throw new ApiError('BITREFILL_ERROR', `${made.error}（没有扣钱）`);
  const inv = obj(made.data);
  const pay = obj(inv.payment);
  const orders = Array.isArray(inv.orders) ? (inv.orders as Json[]) : [];
  const got = str(obj(orders[0]?.product).id);
  const price = Number(pay.price ?? inv.price);
  const currency = str(pay.currency ?? inv.currency).toUpperCase();
  const fail = (msg: string) => new ApiError('BITREFILL_ERROR', `${msg}，所以不付款（没有扣钱）`);
  if (!str(inv.id)) throw fail('Bitrefill 没有给出订单号');
  if (orders.length > 1 || (got && got !== p.id)) throw fail('Bitrefill 建的订单和要买的不一样');
  if (!isUnpaid(inv))
    throw fail(`Bitrefill 建的订单状态不对（${clean(pay.status || inv.status)}）`);
  if (currency !== PAY_IN) throw fail(`订单要从 ${clean(currency) || '未知'} 余额扣，不是美元余额`);
  if (!(price > 0)) throw fail('订单没有价格');
  if (price > maxUsd(env)) throw fail(`订单 ${price} 美元，超过上限 ${maxUsd(env)} 美元`);

  await env.DB.prepare(
    `INSERT INTO bitrefill_orders (claim_id, product_id, package, phone, invoice_id, status, price, refused, error, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, 'quoted', ?6, 0, NULL, ?7, ?7)
     ON CONFLICT (claim_id) DO UPDATE SET product_id = ?2, package = ?3, phone = ?4, invoice_id = ?5, status = 'quoted',
       price = ?6, refused = 0, error = NULL, paid_at = NULL, created_at = ?7, updated_at = ?7
     WHERE bitrefill_orders.status IN ('quoted', 'failed')`,
  )
    .bind(
      claimId,
      p.id,
      'packageId' in o ? o.packageId : String(o.value),
      phone || null,
      str(inv.id).slice(0, 100),
      `${price} ${PAY_IN}`,
      now,
    )
    .run();
  const want = phone ? opsIn(`${p.name} ${p.id.replace(/-/g, ' ')}`) : [];
  return {
    invoiceId: str(inv.id),
    product: { id: p.id, name: p.name, currency: p.currency },
    amount: o.amount,
    label: o.label,
    priceUsd: price,
    phone,
    account: c.name ?? '',
    /** Bitrefill 查到的号码运营商（null = 没查成） */
    operators: ops,
    /** 号码运营商和商品对不上时提醒运营（例如奖品配的是 Jio，号码是 Airtel） */
    operatorMismatch: !!(ops?.length && want.length && !ops.some((x) => want.includes(x))),
  };
}

/**
 * POST /v1/admin/festival/claims/:id/bitrefill：确认付款（从 Bitrefill 美元余额扣钱）。
 * 要带 confirm: true 和报价时拿到的 invoiceId。只付这一张订单，只付一次。
 */
export async function bitrefillBuy(env: Env, claimId: string, b: Json, now: number) {
  if (b.confirm !== true)
    throw new ApiError('BAD_REQUEST', 'confirm: true is required (this spends money)');
  const invoiceId = str(b.invoiceId);
  if (!invoiceId) throw new ApiError('BAD_REQUEST', '先报价，再确认付款');
  const { c } = await claimOf(env, claimId);
  if (c.status !== 'submitted')
    throw new ApiError('BITREFILL_UNAVAILABLE', '这条已经处理过了，请刷新');
  const row = await rowOf(env, claimId);
  if (!row || row.invoice_id !== invoiceId || row.status !== 'quoted')
    throw new ApiError('BITREFILL_UNAVAILABLE', '这张报价已经用过或作废了，请刷新后重新报价');
  if (now - row.created_at > QUOTE_TTL_MS)
    throw new ApiError('BITREFILL_UNAVAILABLE', '报价超过 30 分钟了，请重新报价');
  // 占住：只有一个请求能把 quoted 改成 paying
  const go = await env.DB.prepare(
    `UPDATE bitrefill_orders SET status = 'paying', paid_at = ?3, updated_at = ?3
     WHERE claim_id = ?1 AND invoice_id = ?2 AND status = 'quoted'`,
  )
    .bind(claimId, invoiceId, now)
    .run();
  if (!go.meta.changes) throw new ApiError('BITREFILL_UNAVAILABLE', '这笔正在付款，请刷新看结果');

  const paid = await call(env, 'POST', `invoices/${encodeURIComponent(invoiceId)}/pay`, {});
  // refused：-1 Bitrefill 收下了付款；1 明确拒绝；0 没收到回答
  const refused = paid.ok ? -1 : paid.status >= 400 && paid.status < 500 ? 1 : 0;
  await setRow(env, claimId, { refused, error: paid.ok ? null : paid.error }, now);
  const r = await bitrefillRefresh(env, claimId, now);
  if (r.status === 'failed') throw new ApiError('BITREFILL_ERROR', r.error ?? '付款没有成功');
  return r;
}

const DELIVERED = ['delivered', 'complete', 'completed', 'all_delivered', 'success'];
const FAILED_ORDER = ['failed', 'refunded', 'cancelled', 'canceled'];
const PAY_BAD: Record<string, string> = { denied: '付款被拒绝', payment_error: '付款出错' };

/** 兑换码给玩家看（写进 tracking，最多 200 字） */
function codeText(r: Json): string {
  const parts = [
    str(r.code) && `Code: ${str(r.code)}`,
    str(r.pin) && `PIN: ${str(r.pin)}`,
    str(r.link) && str(r.link),
  ].filter(Boolean);
  return parts.join(' · ').slice(0, 200);
}

/**
 * POST /v1/admin/festival/claims/:id/bitrefill/refresh：查订单结果。
 * 到账 → 兑换码写进领奖记录并标记已发放；运营商没充上 → failed（钱会退回 Bitrefill 余额）；
 * 付款被明确拒绝且订单仍未付款 → failed（没扣钱，可重新报价）。
 */
export async function bitrefillRefresh(
  env: Env,
  claimId: string,
  now: number,
): Promise<{ status: string; delivered: boolean; error?: string }> {
  const row = await rowOf(env, claimId);
  if (!row?.invoice_id) throw new ApiError('NOT_FOUND', '这条没有 Bitrefill 订单');
  if (row.status === 'quoted' || row.status === 'delivered' || row.status === 'failed')
    return {
      status: row.status,
      delivered: row.status === 'delivered',
      ...(row.error ? { error: row.error } : {}),
    };
  const r = await call(env, 'GET', `invoices/${encodeURIComponent(row.invoice_id)}`);
  if (!r.ok) {
    await setRow(env, claimId, { error: r.error }, now);
    return { status: row.status, delivered: false, error: r.error };
  }
  const inv = obj(r.data);
  const st = str(inv.status).toLowerCase();
  const ps = str(obj(inv.payment).status).toLowerCase();
  const orders = Array.isArray(inv.orders) ? (inv.orders as Json[]) : [];
  const os = orders.map((o) => str(o.status).toLowerCase());
  // 从开始付款算起
  const age = now - (row.paid_at ?? row.created_at);

  let status = 'pending';
  let error: string | null = null;
  if (os.length && os.every((s) => DELIVERED.includes(s))) status = 'delivered';
  else if (os.some((s) => FAILED_ORDER.includes(s))) {
    status = 'failed';
    const why = clean(orders.map((o) => str(o.error)).find(Boolean));
    error = `运营商没有充上，Bitrefill 会把钱退回余额${why ? `：${why}` : ''}`;
  } else if (PAY_BAD[st] || PAY_BAD[ps]) {
    status = 'failed';
    error = PAY_BAD[st] || PAY_BAD[ps]!;
  } else if (isUnpaid(inv)) {
    if (row.refused === 1) {
      status = 'failed';
      error = `${row.error ?? '付款被拒绝'}（没有扣钱）`;
    } else if (row.refused === 0 && age > UNPAID_AFTER_MS) {
      status = 'failed';
      error = '没有付款成功（没有扣钱）';
    } else {
      status = 'paying';
      error =
        row.refused === -1 && age > UNPAID_AFTER_MS
          ? 'Bitrefill 收了付款，订单却还显示没付款，请到 Bitrefill 后台核对'
          : row.error;
    }
  } else if (st === 'blocked') error = 'Bitrefill 的风控拦下了这笔，请联系 Bitrefill';

  await setRow(env, claimId, { status, error }, now);
  if (status === 'delivered') {
    const code = orders
      .map((o) => codeText(obj(o.redemption_info)))
      .filter(Boolean)
      .join(' | ');
    const tracking = (
      code || `Recharged via Bitrefill${row.phone ? ` to ${row.phone}` : ''}`
    ).slice(0, 200);
    await env.DB.prepare(
      `UPDATE festival_claims SET status = 'shipped', tracking = ?2, updated_at = ?3
       WHERE id = ?1 AND status = 'submitted'`,
    )
      .bind(claimId, tracking, now)
      .run();
  }
  return { status, delivered: status === 'delivered', ...(error ? { error } : {}) };
}

async function setRow(
  env: Env,
  claimId: string,
  v: Record<string, string | number | null>,
  now: number,
) {
  const cols = Object.keys(v);
  await env.DB.prepare(
    `UPDATE bitrefill_orders SET ${cols.map((k, i) => `${k} = ?${i + 2}`).join(', ')}, updated_at = ?${cols.length + 2}
     WHERE claim_id = ?1`,
  )
    .bind(claimId, ...cols.map((k) => v[k] ?? null), now)
    .run();
}

/** 后台发放列表要显示的 Bitrefill 订单状态。表还没建（迁移 0033 没跑）时返回空，不影响列表。 */
export async function bitrefillRows(env: Env, claimIds: string[]) {
  const out: Record<
    string,
    {
      status: string;
      productId: string;
      package: string;
      price: string | null;
      error: string | null;
      updatedAt: number;
    }
  > = {};
  if (!claimIds.length) return out;
  try {
    const r = await env.DB.prepare(
      `SELECT claim_id, status, product_id, package, price, error, updated_at FROM bitrefill_orders
       WHERE claim_id IN (SELECT value FROM json_each(?))`,
    )
      .bind(JSON.stringify(claimIds))
      .all<OrderRow>();
    for (const x of r.results)
      out[x.claim_id] = {
        status: x.status,
        productId: x.product_id,
        package: x.package,
        price: x.price,
        error: x.error,
        updatedAt: x.updated_at,
      };
  } catch {
    // 没有表
  }
  return out;
}

/**
 * 后台作废订单记录：失败的、只报了价的随时可以；付款中的要从开始付款满 1 小时，
 * 并且运营要先到 Bitrefill 后台核对没扣钱。之后可以重新报价。
 */
export async function bitrefillClear(env: Env, claimId: string, now: number) {
  const row = await rowOf(env, claimId);
  if (!row) throw new ApiError('NOT_FOUND', '这条没有 Bitrefill 订单');
  if (row.status === 'delivered') throw new ApiError('BITREFILL_UNAVAILABLE', '已经到账的不能作废');
  if (
    (row.status === 'paying' || row.status === 'pending') &&
    now - (row.paid_at ?? row.created_at) < RELEASE_AFTER_MS
  )
    throw new ApiError('BITREFILL_UNAVAILABLE', '还在等结果，满 1 小时后才能作废');
  await env.DB.prepare(`DELETE FROM bitrefill_orders WHERE claim_id = ? AND status <> 'delivered'`)
    .bind(claimId)
    .run();
  return { ok: true };
}
