/**
 * Bitrefill API v2（https://api.bitrefill.com/v2，Bearer BITREFILL_API_KEY）：
 * 后台用它给金蛋的线上奖品（话费充值、礼品卡）下单。说明见 docs/integration/bitrefill.md。
 *
 * 规则（用户 12-24 定"线上奖品半自动发放、人工审核"）：
 * - 只在后台由运营点按钮下单，玩家那边不能触发；下单前先看报价（quote）再确认（buy）。
 * - 付款方式固定 balance + auto_pay：从 Bitrefill 账户余额扣，不碰加密钱包。
 * - 一条领奖记录最多一笔订单（bitrefill_orders.claim_id 主键，先插行再下单），连点不会重复花钱。
 * - 到账后（refresh）把兑换码写进领奖记录的「快递单号 / 兑换码」，并标记已发放，玩家那边自动变灰。
 *
 * Bitrefill 的返回字段按公开资料写，个别字段名拿到真实 key 后要再核对，所以解析都做了兜底，
 * 并把原始返回截一段存进 error 列方便排查。
 */
import type { Env } from './env';
import { ApiError } from './errors';
import { getSetting, type FestivalPrize } from './settings';

const BASE = 'https://api.bitrefill.com/v2';
const TIMEOUT_MS = 20_000;

export const bitrefillConfigured = (env: Env) => !!env.BITREFILL_API_KEY?.trim();

type Json = Record<string, unknown>;

/** 调 Bitrefill。HTTP 报错 → BITREFILL_ERROR（带对方的 message）；连不上/超时 → 抛 NetworkError。 */
class NetworkError extends Error {}
async function call(env: Env, method: 'GET' | 'POST', path: string, body?: Json): Promise<Json> {
  const key = env.BITREFILL_API_KEY?.trim();
  if (!key) throw new ApiError('BITREFILL_UNAVAILABLE', 'BITREFILL_API_KEY is not set');
  let res: Response;
  try {
    res = await fetch(`${BASE}/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new NetworkError((e as Error).message || 'network error');
  }
  const text = await res.text();
  let json: Json = {};
  try {
    json = text ? (JSON.parse(text) as Json) : {};
  } catch {
    json = { raw: text.slice(0, 300) };
  }
  if (!res.ok) {
    const err = (json.error ?? json) as Json;
    const msg =
      (typeof err.message === 'string' && err.message) ||
      (typeof json.message === 'string' && json.message) ||
      (typeof json.error === 'string' && json.error) ||
      `HTTP ${res.status}`;
    throw new ApiError('BITREFILL_ERROR', `Bitrefill: ${msg}`, { httpStatus: res.status });
  }
  return json;
}
const data = (j: Json): Json => ((j.data ?? j) as Json) ?? {};
const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

// ---------- 账户和商品目录 ----------

/** GET /v1/admin/bitrefill/status：有没有配密钥、账户余额 */
export async function bitrefillStatus(env: Env) {
  if (!bitrefillConfigured(env)) return { configured: false as const };
  try {
    const b = data(await call(env, 'GET', 'accounts/balance'));
    return {
      configured: true as const,
      balance: b.balance ?? b.amount ?? null,
      currency: str(b.currency),
    };
  } catch (e) {
    if (e instanceof NetworkError) throw new ApiError('BITREFILL_ERROR', `Bitrefill: ${e.message}`);
    throw e;
  }
}

export interface BitrefillPackage {
  id: string;
  value: string;
  price: number | null;
}
export interface BitrefillProduct {
  id: string;
  name: string;
  country: string;
  currency: string;
  recipientType: string;
  inStock: boolean;
  image: string;
  packages: BitrefillPackage[];
  range: { min: number; max: number; step: number } | null;
}
function slimProduct(p: Json): BitrefillProduct {
  const packages = Array.isArray(p.packages) ? (p.packages as Json[]) : [];
  const r = (p.range ?? null) as Json | null;
  return {
    id: str(p.id),
    name: str(p.name),
    country: str(p.country_code),
    currency: str(p.currency),
    recipientType: str(p.recipient_type),
    inStock: p.in_stock !== false,
    image: str(p.image),
    packages: packages.slice(0, 40).map((x) => ({
      id: str(x.id),
      value: str(x.value),
      price: typeof x.price === 'number' ? x.price : null,
    })),
    range:
      r && typeof r.min === 'number' && typeof r.max === 'number'
        ? { min: r.min, max: r.max, step: typeof r.step === 'number' ? r.step : 1 }
        : null,
  };
}

/** GET /v1/admin/bitrefill/products?q=&country=IN&start=：搜索或按国家浏览商品（后台挑奖品用） */
export async function bitrefillProducts(
  env: Env,
  q: { q?: string; country?: string; start?: number; test?: boolean },
) {
  const params = new URLSearchParams();
  const kw = (q.q ?? '').trim().slice(0, 60);
  if (kw) params.set('q', kw);
  const country = (q.country ?? '').trim().toUpperCase();
  if (!kw && /^[A-Z]{2}$/.test(country)) params.set('country', country);
  params.set('start', String(Math.max(0, Math.floor(q.start ?? 0))));
  params.set('limit', '50');
  if (q.test) params.set('include_test_products', 'true');
  const j = await wrap(() => call(env, 'GET', `${kw ? 'products/search' : 'products'}?${params}`));
  const list = Array.isArray(j.data) ? (j.data as Json[]) : [];
  const meta = (j.meta ?? {}) as Json;
  return {
    items: list.map(slimProduct),
    total: typeof meta.total_results === 'number' ? meta.total_results : null,
  };
}

async function product(env: Env, id: string) {
  return slimProduct(
    data(await wrap(() => call(env, 'GET', `products/${encodeURIComponent(id)}`))),
  );
}

async function wrap<T>(f: () => Promise<T>): Promise<T> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof NetworkError) throw new ApiError('BITREFILL_ERROR', `Bitrefill: ${e.message}`);
    throw e;
  }
}

// ---------- 给领奖记录下单 ----------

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
    throw new ApiError(
      'BITREFILL_UNAVAILABLE',
      'only online (digital) prizes can be sent with Bitrefill',
    );
  const s = await getSetting(env.DB, 'festival');
  const prize: FestivalPrize | undefined =
    c.eventId === s.eventId ? s.prizes.find((p) => p.id === c.prizeId) : undefined;
  return { c, prize };
}

/** 话费充值要 E.164：10 位印度手机号补 +91；已经带 + 的原样（去掉空格横线） */
export function toE164(raw: string): string {
  const t = raw.trim();
  const digits = t.replace(/\D/g, '');
  if (t.startsWith('+') && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return '';
}
const isPhoneProduct = (p: BitrefillProduct) => /phone/i.test(p.recipientType);

/** 商品和面额：请求里给了就用请求的（运营当场改），否则用奖品设置里配的 */
function pick(b: Json, prize: FestivalPrize | undefined) {
  const productId = (str(b.productId).trim() || prize?.bitrefillProduct || '').trim();
  const pkg = (str(b.package).trim() || prize?.bitrefillPackage || '').trim();
  if (!productId || !pkg)
    throw new ApiError(
      'BITREFILL_UNAVAILABLE',
      'this prize has no Bitrefill product yet: set the product and package in the prize table first',
    );
  if (productId.length > 120 || pkg.length > 120) throw new ApiError('BAD_REQUEST', 'id too long');
  return { productId, pkg };
}
/** 面额对上商品的固定面额（package_id 或面值都行）；对不上且商品支持任意面额时按数字下单 */
function resolvePkg(p: BitrefillProduct, pkg: string) {
  const want = pkg.includes('<&>') ? pkg.split('<&>')[1]! : pkg;
  const found = p.packages.find(
    (x) => x.id === pkg || x.value === want || x.id === `${p.id}<&>${want}`,
  );
  if (found) return { packageId: found.id, value: found.value, price: found.price };
  const n = Number(want);
  if (p.range && Number.isFinite(n) && n >= p.range.min && n <= p.range.max)
    return { amount: n, value: want, price: null };
  return null;
}
function lineItem(productId: string, r: NonNullable<ReturnType<typeof resolvePkg>>, phone: string) {
  const item: Json = { product_id: productId, quantity: 1 };
  if ('packageId' in r) item.package_id = r.packageId;
  else item.value = r.amount;
  if (phone) item.phone_number = phone;
  return item;
}

/** POST /v1/admin/festival/claims/:id/bitrefill/quote：下单前给运营看的报价，不花钱 */
export async function bitrefillQuote(env: Env, claimId: string, b: Json) {
  const { c, prize } = await claimOf(env, claimId);
  const { productId, pkg } = pick(b, prize);
  const p = await product(env, productId);
  const found = resolvePkg(p, pkg);
  const phone = isPhoneProduct(p) ? toE164(str(b.phone) || c.name || '') : '';
  const existing = await env.DB.prepare(`SELECT status FROM bitrefill_orders WHERE claim_id = ?`)
    .bind(claimId)
    .first<{ status: string }>();
  return {
    product: {
      id: p.id,
      name: p.name,
      country: p.country,
      currency: p.currency,
      inStock: p.inStock,
    },
    package: pkg,
    found: !!found,
    value: found?.value ?? pkg,
    price: found?.price ?? null,
    needsPhone: isPhoneProduct(p),
    phone,
    account: c.name ?? '',
    claimStatus: c.status,
    existing: existing?.status ?? null,
    balance: await bitrefillStatus(env).catch(() => null),
  };
}

/**
 * POST /v1/admin/festival/claims/:id/bitrefill：真的下单（从 Bitrefill 余额扣钱）。
 * 要带 confirm: true。玩家得先填了账号（status = submitted）。
 */
export async function bitrefillBuy(env: Env, claimId: string, b: Json, now: number) {
  if (b.confirm !== true)
    throw new ApiError('BAD_REQUEST', 'confirm: true is required (this spends money)');
  const { c, prize } = await claimOf(env, claimId);
  if (c.status !== 'submitted')
    throw new ApiError(
      'BITREFILL_UNAVAILABLE',
      c.status === 'pending'
        ? 'the player has not filled in the account yet'
        : `this prize is already ${c.status}`,
    );
  const { productId, pkg } = pick(b, prize);
  const p = await product(env, productId);
  if (!p.inStock)
    throw new ApiError('BITREFILL_UNAVAILABLE', 'this Bitrefill product is out of stock');
  const resolved = resolvePkg(p, pkg);
  if (!resolved)
    throw new ApiError(
      'BAD_REQUEST',
      `package ${pkg} is not offered for ${p.id}; pick one from the catalog`,
    );
  let phone = '';
  if (isPhoneProduct(p)) {
    phone = toE164(str(b.phone) || c.name || '');
    if (!phone)
      throw new ApiError(
        'BAD_REQUEST',
        'a phone top-up needs a valid phone number like +919876543210',
      );
  }

  // 先占位：同一条记录第二次下单在这里就被主键挡住
  const ins = await env.DB.prepare(
    `INSERT OR IGNORE INTO bitrefill_orders (claim_id, product_id, package, phone, status, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, 'creating', ?5, ?5)`,
  )
    .bind(claimId, productId, pkg, phone || null, now)
    .run();
  if (!ins.meta.changes)
    throw new ApiError('BITREFILL_UNAVAILABLE', 'a Bitrefill order already exists for this prize');

  let inv: Json;
  try {
    inv = data(
      await call(env, 'POST', 'invoices', {
        products: [lineItem(productId, resolved, phone)],
        payment_method: 'balance',
        auto_pay: true,
      }),
    );
  } catch (e) {
    if (e instanceof NetworkError) {
      // 不知道 Bitrefill 那边成没成：留着这行（挡住重复下单），让运营去 Bitrefill 后台核对
      await setRow(env, claimId, { status: 'unknown', error: `network: ${e.message}` }, Date.now());
      throw new ApiError(
        'BITREFILL_ERROR',
        'Bitrefill did not answer; check the Bitrefill dashboard before trying again',
      );
    }
    // Bitrefill 明确拒绝（余额不足、号码不对等）：没花钱，删掉占位行可以重试
    await env.DB.prepare(`DELETE FROM bitrefill_orders WHERE claim_id = ? AND status = 'creating'`)
      .bind(claimId)
      .run();
    throw e;
  }
  const invoiceId = str(inv.id);
  const orders = orderIdsOf(inv);
  await setRow(
    env,
    claimId,
    {
      status: 'paid',
      invoice_id: invoiceId,
      order_ids: orders.join(','),
      price: priceOf(inv),
      error: null,
    },
    Date.now(),
  );
  // 有些商品（礼品卡）几秒内就发货，顺手查一次
  return bitrefillRefresh(env, claimId, Date.now()).catch(() => ({
    status: 'paid',
    invoiceId,
    delivered: false,
  }));
}

function orderIdsOf(inv: Json): string[] {
  const out: string[] = [];
  const orders = inv.orders ?? inv.order_ids;
  if (Array.isArray(orders))
    for (const o of orders) {
      const id = typeof o === 'string' ? o : str((o as Json)?.id ?? (o as Json)?.order_id);
      if (id) out.push(id);
    }
  return out.slice(0, 20);
}
function priceOf(inv: Json): string | null {
  const pay = (inv.payment ?? {}) as Json;
  const amount = inv.price ?? inv.amount ?? pay.price ?? pay.amount;
  const cur = str(inv.currency ?? pay.currency);
  return amount === undefined || amount === null ? null : `${str(amount)} ${cur}`.trim();
}

async function setRow(env: Env, claimId: string, v: Record<string, string | null>, now: number) {
  const cols = Object.keys(v);
  await env.DB.prepare(
    `UPDATE bitrefill_orders SET ${cols.map((k, i) => `${k} = ?${i + 2}`).join(', ')}, updated_at = ?${cols.length + 2}
     WHERE claim_id = ?1`,
  )
    .bind(claimId, ...cols.map((k) => v[k]), now)
    .run();
}

const DELIVERED = ['delivered', 'complete', 'completed', 'all_delivered', 'success'];
const FAILED = ['failed', 'refunded', 'expired', 'cancelled', 'canceled', 'payment_failed'];

/** 兑换码给玩家看（写进 tracking，最多 200 字） */
function codeText(r: Json | undefined): string {
  if (!r) return '';
  const parts = [
    str(r.code) && `Code: ${str(r.code)}`,
    str(r.pin) && `PIN: ${str(r.pin)}`,
    str(r.link) && str(r.link),
  ].filter(Boolean);
  return parts.join(' · ').slice(0, 200);
}

/**
 * POST /v1/admin/festival/claims/:id/bitrefill/refresh：去 Bitrefill 查订单。
 * 到账了就把兑换码写进领奖记录并标记已发放（玩家那边变灰色 Claimed）；失败就记下原因，领奖记录不动。
 */
export async function bitrefillRefresh(env: Env, claimId: string, now: number) {
  const row = await env.DB.prepare(`SELECT * FROM bitrefill_orders WHERE claim_id = ?`)
    .bind(claimId)
    .first<{
      invoice_id: string | null;
      order_ids: string | null;
      status: string;
      phone: string | null;
    }>();
  if (!row) throw new ApiError('NOT_FOUND', 'no Bitrefill order for this prize');
  if (!row.invoice_id)
    throw new ApiError(
      'BITREFILL_UNAVAILABLE',
      'this order has no invoice id (the request may have failed); check the Bitrefill dashboard',
    );
  const inv = data(
    await wrap(() => call(env, 'GET', `invoices/${encodeURIComponent(row.invoice_id!)}`)),
  );
  let ids = orderIdsOf(inv);
  if (!ids.length && row.order_ids) ids = row.order_ids.split(',').filter(Boolean);
  const orders: Json[] = [];
  for (const id of ids)
    orders.push(data(await wrap(() => call(env, 'GET', `orders/${encodeURIComponent(id)}`))));

  const invStatus = str(inv.delivery_status ?? inv.status).toLowerCase();
  const statuses = orders.map((o) => str(o.status ?? o.delivery_status).toLowerCase());
  const delivered =
    (statuses.length > 0 && statuses.every((s) => DELIVERED.includes(s))) ||
    (!statuses.length && DELIVERED.includes(invStatus));
  const failed = statuses.some((s) => FAILED.includes(s)) || FAILED.includes(invStatus);

  const code = orders
    .map((o) => codeText(o.redemption_info as Json | undefined))
    .filter(Boolean)
    .join(' | ');
  const status = delivered ? 'delivered' : failed ? 'failed' : 'paid';
  await setRow(
    env,
    claimId,
    {
      status,
      order_ids: ids.join(','),
      error: failed ? `Bitrefill status: ${statuses.join(',') || invStatus}` : null,
    },
    now,
  );
  if (delivered) {
    // 话费没有兑换码：写"已充值到 号码"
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
  return { status, invoiceId: row.invoice_id, delivered, orderStatuses: statuses };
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
      .all<{
        claim_id: string;
        status: string;
        product_id: string;
        package: string;
        price: string | null;
        error: string | null;
        updated_at: number;
      }>();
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

/** 后台手动清掉一笔"不知道成没成"或失败的订单记录（核对过 Bitrefill 后台没扣钱），之后可以重新下单 */
export async function bitrefillClear(env: Env, claimId: string) {
  const r = await env.DB.prepare(
    `DELETE FROM bitrefill_orders WHERE claim_id = ? AND status IN ('unknown', 'failed', 'creating')`,
  )
    .bind(claimId)
    .run();
  if (!r.meta.changes)
    throw new ApiError('BITREFILL_UNAVAILABLE', 'only an unknown or failed order can be cleared');
  return { ok: true };
}
