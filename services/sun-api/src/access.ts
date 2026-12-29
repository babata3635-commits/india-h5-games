// 按国家限制访问（用户 12-24 定）：只放行名单里的国家，另加一份 IP 白名单（自己人、办公室）。
// 名单在后台「运营设置」里改（app_settings 的 access 键），不用重新部署。
//
// 只拦“玩家浏览器发来的请求”。下面这些不看国家：
// - 运营后台 /v1/admin/*（凭 ADMIN_TOKEN）：管理员人在名单外的国家也能进后台改名单，不会把自己锁在外面
// - 短剧站等合作方 /v1/partner/*、支付回调 /v1/pay/webhooks/*：对方服务器在哪个国家都有可能，各有自己的密钥校验
// - /v1/access（大厅用它决定要不要显示“本地区不可用”）、/v1/health、CORS 预检
// - 搜索引擎和广告平台的抓取（只放行 GET）：Google、Bing、Meta、TikTok 审核落地页的机器可能在名单外的国家
// 我们自己往外发的请求（Resend 发邮件验证码、MSG91/WhatsApp 发短信、校验 Google 登录、广告回传）是出站，
// 不经过这道门：验证码邮件从哪个国家的机房发出都不受影响。
import { ipKey } from './bonus';
import { getSetting, type AccessSettings } from './settings';

const TTL_MS = 30_000;
const cache = new WeakMap<D1Database, { at: number; value: AccessSettings }>();

/** 每个请求都要看这份设置，所以在内存里记 30 秒，免得每次多查一趟数据库。后台改完最多 30 秒生效。 */
export async function accessSettings(db: D1Database, now: number): Promise<AccessSettings> {
  const hit = cache.get(db);
  if (hit && now - hit.at < TTL_MS) return hit.value;
  const value = await getSetting(db, 'access');
  cache.set(db, { at: now, value });
  return value;
}
export function clearAccessCache(db: D1Database) {
  cache.delete(db);
}

const v4ToInt = (ip: string): number | null => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((n) => n > 255)) return null;
  return ((p[0]! << 24) | (p[1]! << 16) | (p[2]! << 8) | p[3]!) >>> 0;
};

/**
 * 白名单的一项能不能匹配这个 IP。支持三种写法：
 * - 完整地址：1.2.3.4、2401:4900:1c2b:3d4e::1
 * - IPv4 网段：1.2.3.0/24
 * - IPv6 一律按 /64 比（家用宽带和手机网络的 IPv6 后半段会变，写哪个地址都代表这一段）
 */
export function ipMatches(rule: string, ip: string): boolean {
  const r = rule.trim().toLowerCase();
  const addr = ip
    .trim()
    .toLowerCase()
    .replace(/^::ffff:(?=\d+\.)/, '');
  if (!r || !addr) return false;
  if (r === addr) return true;
  const [base = '', bitsRaw] = r.split('/');
  if (base.includes(':')) return addr.includes(':') && ipKey(base) === ipKey(addr);
  const a = v4ToInt(addr);
  const b = v4ToInt(base);
  if (a === null || b === null) return false;
  const bits = bitsRaw === undefined ? 32 : Number(bitsRaw);
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  if (bits === 0) return true;
  const mask = (0xffffffff << (32 - bits)) >>> 0;
  return (a & mask) === (b & mask);
}

/** 搜索引擎、广告平台、社交分享预览的抓取程序（按 User-Agent 认，只用来放行 GET）。 */
const CRAWLER =
  /googlebot|google-inspectiontool|adsbot-google|mediapartners-google|googleother|storebot-google|apis-google|bingbot|bingpreview|adidxbot|msnbot|facebookexternalhit|facebookcatalog|meta-external|facebot|tiktokspider|bytespider|twitterbot|whatsapp|telegrambot|linkedinbot|duckduckbot|yandex(bot|mobilebot)|applebot|lighthouse|chrome-lighthouse/i;
export const isCrawler = (ua: string | undefined) => !!ua && CRAWLER.test(ua);

export interface AccessVerdict {
  allowed: boolean;
  /** country 国家在名单里；ip IP 在白名单里；off 没开限制；unknown 判断不出国家（本地开发） */
  reason: 'country' | 'ip' | 'off' | 'unknown' | 'blocked';
}

export function judge(s: AccessSettings, country: string | undefined, ip: string): AccessVerdict {
  if (!s.enabled) return { allowed: true, reason: 'off' };
  if (s.allowIps.some((r) => ipMatches(r, ip))) return { allowed: true, reason: 'ip' };
  // 没有国家信息只会出现在本地开发和测试里（线上 Cloudflare 一定带）。XX = Cloudflare 也判断不出来，放行
  const cc = country?.toUpperCase();
  if (!cc || cc === 'XX') return { allowed: true, reason: 'unknown' };
  if (s.countries.includes(cc)) return { allowed: true, reason: 'country' };
  return { allowed: false, reason: 'blocked' };
}

/** 这些路径不看国家（见文件开头）。 */
export function accessExempt(method: string, path: string, ua: string | undefined): boolean {
  if (method === 'OPTIONS') return true;
  if (path === '/' || path === '/v1/health' || path === '/v1/access') return true;
  if (path.startsWith('/v1/admin/') || path.startsWith('/v1/partner/')) return true;
  if (path.startsWith('/v1/pay/webhooks/')) return true;
  // 商家看报数页（商家可能在别的国家）、点广告跳转（只跳去商家网站）
  if (method === 'GET' && (path === '/v1/report' || path === '/v1/go')) return true;
  if (method === 'GET' && isCrawler(ua)) return true;
  return false;
}
