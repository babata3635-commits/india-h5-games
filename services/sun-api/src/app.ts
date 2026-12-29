import { accessExempt, accessSettings, clearAccessCache, isCrawler, judge } from './access';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import {
  deleteAccount,
  getMe,
  listFavorites,
  listHistory,
  logout,
  recordPlay,
  setFavorite,
  signInWithIdentity,
  callerState,
  slug,
  updateProfile,
  checkAuth,
} from './accounts';
import { readToken, safeEqual, signToken, type TokenInfo } from './crypto';
import { verifyGoogleIdToken } from './google';
import {
  channelAvailable,
  checkOtp,
  normalizeTarget,
  otpTestMode,
  sendOtp,
  smsAvailable,
  whatsappAvailable,
} from './otp';
import {
  adminResetPassword,
  changePassword,
  checkLogin,
  checkPassword,
  loginWithPassword,
  registerWithPassword,
  setUsername,
  checkUsername,
} from './password';
import { blockedCountries, configProblem, getLimits, type Env } from './env';
import { ApiError, bad } from './errors';
import {
  createBatch,
  importLegacy,
  keysToCsv,
  listBatches,
  lookupKey,
  revokeBatch,
} from './keys-admin';
import {
  createPayOrder,
  getPayOrder,
  handlePayEvent,
  isPayMethod,
  listPackages,
  listPayOrders,
  loadPayOrder,
  mockCheckoutPage,
  payEnabled,
} from './pay';
import {
  PROVIDERS,
  ProviderError,
  isProviderId,
  mockCheckoutSig,
  mockWebhook,
} from './pay-providers';
import {
  adminTransfers,
  friendsOverview,
  playerCard,
  myTransfers,
  putTransferSettings,
  removeFriend,
  requestFriend,
  respondFriend,
  transfer,
  transferSettings,
  transferTop,
  userIdByCode,
} from './friends';
import {
  banState,
  banUser,
  bannedError,
  clearProfileField,
  listUsers,
  unbanUser,
  userDetail,
  type UserFilter,
} from './moderation';
import { authPartner, issueKey, issueStatus, type PartnerConfig } from './partner';
import { grantBonus } from './bonus';
import { claimDaily, endPlay, refundPlay, startPlay, walletView } from './economy';
import {
  bindInvite,
  claimDailyTask,
  claimInvites,
  claimVideo,
  claimVideoGoal,
  cleanDev,
  startVideo,
  taskList,
  touchMarks,
} from './tasks';
import { claimItemAd, itemAdInfo, itemAdStats, startItemAd, sunBlocked } from './item-ads';
import {
  adminClaims,
  adminUpdateClaim,
  festivalDraw,
  festivalDraws,
  festivalShare,
  festivalState,
  festivalStats,
  myClaims,
  publicFestival,
  submitClaim,
} from './festival';
import {
  SETTING_KEYS,
  getSetting,
  publicAds,
  publicBanner,
  publicSignupBadge,
  publicHype,
  publicNotice,
  publicTracking,
  putSetting,
  type SettingKey,
} from './settings';
import {
  conversionLog,
  countEvents,
  parseAttribution,
  parseEvents,
  saveAttribution,
  sendConversions,
  serverEvent,
  istDay,
  trackingReport,
  type TrackEvent,
} from './tracking';
import { parseVisit, saveVisit, visitReport } from './visits';
import {
  advertisers,
  checkReportSig,
  promoDaily,
  promoStats,
  recordClick,
  recordViews,
  reportSig,
  siteTraffic,
} from './promo-stats';
import { reportPage } from './promo-report';
import { isItem, listPrices, parsePriceItems, replacePrices } from './prices';
import { enforce, hit, peek } from './ratelimit';
import {
  actRound,
  currentRound,
  putWagerConfig,
  startRound,
  wagerConfig,
  wagerInfo,
} from './rounds';
import { endSession, startSession } from './sessions';
import { partyRoutes } from './party/routes';
import {
  bitrefillBuy,
  bitrefillClear,
  bitrefillProducts,
  bitrefillQuote,
  bitrefillRefresh,
  bitrefillStatus,
} from './bitrefill';
import { getStats } from './stats';
import { getVip, vipLevels } from './vip';
import {
  adminRewards,
  claimReward,
  getLeaderboard,
  myRewards,
  putRewardTable,
  rewardTable,
  settleDue,
  settleIfDue,
} from './leaderboard';
import { clearRecordCache, getRecordBoard, recordGames } from './records';
import { adjust, getUserOr404, guestLogin, redeemKey, spend } from './wallet';

export type Ctx = {
  Bindings: Env;
  Variables: { userId: string; auth: TokenInfo; partner: { id: string; cfg: PartnerConfig } };
};
type C = Context<Ctx>;

const GAME_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const SAFE_ID = /^[A-Za-z0-9_.:-]{8,100}$/;

async function body(c: C): Promise<Record<string, unknown>> {
  const b = await c.req.json().catch(() => null);
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('JSON object body required');
  return b as Record<string, unknown>;
}

function str(v: unknown, name: string, max = 200): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > max) throw bad(`${name} is required`);
  return v;
}

function int(v: unknown, name: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)
    throw bad(`${name} must be an integer between ${min} and ${max}`);
  return v;
}

function gameId(v: unknown): string {
  if (typeof v !== 'string' || !GAME_ID.test(v)) throw bad('gameId is invalid');
  return v;
}

const ip = (c: C) => c.req.header('cf-connecting-ip') ?? 'unknown';
/** 请求来自哪个国家（Cloudflare 按 IP 判断）。本地开发没有这个值。 */
const country = (c: C) =>
  ((c.req.raw as unknown as { cf?: { country?: string } }).cf?.country ??
    c.req.header('cf-ipcountry')) ||
  undefined;

/**
 * ALLOWED_ORIGINS 是逗号分隔的列表。每一项可以是：
 * - 完整的 origin，例如 https://khelo24.pages.dev
 * - 带一个通配子域名的 origin，例如 https://*.india-h5-games.pages.dev（只匹配一级子域名，用于 Pages 预览）
 * - `*`：全部放行（仅本地开发用）
 */
export function originAllowed(allowed: string | undefined, origin: string): boolean {
  for (const raw of (allowed ?? '').split(',')) {
    const rule = raw.trim();
    if (!rule) continue;
    if (rule === '*') return true;
    if (!origin) continue;
    if (rule === origin) return true;
    const i = rule.indexOf('://*.');
    if (i > 0) {
      const scheme = rule.slice(0, i + 3);
      const suffix = rule.slice(i + 4); // 形如 .india-h5-games.pages.dev
      if (origin.startsWith(scheme) && origin.endsWith(suffix)) {
        const label = origin.slice(scheme.length, origin.length - suffix.length);
        if (/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/i.test(label)) return true;
      }
    }
  }
  return false;
}

/** 注册成功（新账号或游客升级）后发注册奖励，结果放进返回值的 bonus 字段。 */
async function withRegisterBonus<R extends { userId: string; isNew: boolean; upgraded: boolean }>(
  c: C,
  r: R,
) {
  const bonus =
    r.isNew || r.upgraded
      ? await grantBonus(c.env.DB, r.userId, 'register', ip(c), Date.now())
      : null;
  // event_id 和大厅像素一致（signup-<userId>），广告平台据此去重
  if (r.isNew || r.upgraded) await trackServer(c, r.userId, 'sign_up', `signup-${r.userId}`);
  return c.json({ ...r, bonus });
}

/** 后台跑（不拖慢响应）。测试里没有 executionCtx，就直接等它跑完。出错只打日志。 */
async function background(c: C, p: Promise<unknown>) {
  const safe = p.catch((e) => console.error('background task failed', e));
  try {
    c.executionCtx.waitUntil(safe);
  } catch {
    await safe;
  }
}

/** 服务端埋点：注册、兑换（计数 + 回传广告平台） */
function trackServer(c: C, userId: string, event: TrackEvent, eventId: string, value = 0) {
  return background(
    c,
    serverEvent(c.env, {
      userId,
      event,
      eventId,
      value,
      ip: ip(c),
      userAgent: c.req.header('user-agent') ?? '',
      url: c.req.header('referer') ?? '',
      now: Date.now(),
    }),
  );
}

export function createApp() {
  const app = new Hono<Ctx>();

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      if (err.extra?.retryAfter) c.header('Retry-After', String(err.extra.retryAfter));
      return c.json({ error: err.code, message: err.message, ...err.extra }, err.status);
    }
    console.error(err);
    return c.json({ error: 'INTERNAL', message: 'internal error' }, 500);
  });
  app.notFound((c) => c.json({ error: 'NOT_FOUND', message: 'not found' }, 404));

  app.use('*', async (c, next) => {
    const problem = configProblem(c.env);
    if (problem) throw new ApiError('CONFIG', `server misconfigured: ${problem}`);
    await next();
  });

  app.use(
    '*',
    cors({
      origin: (origin, c) =>
        originAllowed((c.env as Env).ALLOWED_ORIGINS, origin) ? origin || '*' : null,
      allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowHeaders: ['authorization', 'content-type'],
      maxAge: 86400,
    }),
  );

  // 按国家限制访问（access.ts）。放在 CORS 后面，被拦的浏览器也能读到 REGION_BLOCKED。
  app.use('*', async (c, next) => {
    if (accessExempt(c.req.method, c.req.path, c.req.header('user-agent'))) return next();
    const s = await accessSettings(c.env.DB, Date.now());
    if (!judge(s, country(c), ip(c)).allowed)
      throw new ApiError('REGION_BLOCKED', 'not available in your region', {
        country: country(c) ?? '',
      });
    await next();
  });

  app.get('/', (c) => c.json({ service: 'sun-api', version: 1 }));
  /** 大厅用：这位访客能不能用本站。也回访客自己的 IP 和国家，方便管理员把自己的 IP 加进白名单。 */
  app.get('/v1/access', async (c) => {
    const s = await accessSettings(c.env.DB, Date.now());
    const v = judge(s, country(c), ip(c));
    c.header('Cache-Control', 'no-store');
    return c.json({ allowed: v.allowed, reason: v.reason, country: country(c) ?? '', ip: ip(c) });
  });
  app.get('/v1/health', async (c) => {
    await c.env.DB.prepare('SELECT 1').first();
    return c.json({ ok: true });
  });

  // ---------- 登录 ----------

  app.post('/v1/auth/guest', async (c) => {
    const now = Date.now();
    const limits = getLimits(c.env);
    await enforce(c.env.DB, `auth:ip:${ip(c)}`, limits.authPerIp, 600, now);
    const b = await body(c);
    const deviceId = b.deviceId;
    if (typeof deviceId !== 'string' || !SAFE_ID.test(deviceId) || deviceId.length < 16)
      throw bad('deviceId must be 16-100 chars of [A-Za-z0-9_.:-]');
    const { userId, isNew } = await guestLogin(c.env, deviceId, now, limits.welcomeBonus);
    const exp = Math.floor(now / 1000) + limits.tokenTtlSec;
    return c.json({
      token: await signToken(c.env.TOKEN_SECRET, userId, exp),
      userId,
      isNew,
      expiresAt: exp * 1000,
    });
  });

  /** 读请求里的 token（可以没有）。签名对、没过期、没被吊销才算。 */
  const readAuth = async (c: C): Promise<TokenInfo | null> => {
    const m = /^Bearer (.+)$/.exec(c.req.header('authorization') ?? '');
    if (!m) return null;
    const now = Date.now();
    const t = await readToken(c.env.TOKEN_SECRET, m[1]!, Math.floor(now / 1000));
    return t && (await checkAuth(c.env.DB, t, now)) ? t : null;
  };
  const auth = async (c: C, next: () => Promise<void>) => {
    const m = /^Bearer (.+)$/.exec(c.req.header('authorization') ?? '');
    const now = Date.now();
    // 先验签名（不查库），拿到 userId 后“会话是否有效”和“是否被禁用”两条查询同时发，
    // 写操作少等一次数据库往返。
    const t = m ? await readToken(c.env.TOKEN_SECRET, m[1]!, Math.floor(now / 1000)) : null;
    if (!t) throw new ApiError('UNAUTHORIZED', 'missing or invalid token');
    // 被禁用/拉黑的账号只读：能看余额、流水和封禁原因，所有写操作（兑换、消耗、竞猜、对局、改资料、互转…）都拒绝
    const write = c.req.method !== 'GET' && c.req.path !== '/v1/auth/logout';
    const [valid, ban] = await Promise.all([
      checkAuth(c.env.DB, t, now),
      write ? banState(c.env.DB, t.userId, now) : null,
    ]);
    if (!valid) throw new ApiError('UNAUTHORIZED', 'missing or invalid token');
    c.set('userId', t.userId);
    c.set('auth', t);
    if (ban) throw bannedError(ban);
    await next();
  };
  for (const p of [
    '/v1/wallet',
    '/v1/wallet/*',
    '/v1/vip/*',
    '/v1/keys/*',
    '/v1/prices',
    '/v1/spend',
    '/v1/sessions/*',
    '/v1/pay/packages',
    '/v1/pay/orders',
    '/v1/pay/orders/*',
    '/v1/me',
    '/v1/me/*',
    '/v1/auth/logout',
    '/v1/rounds/*',
    '/v1/friends',
    '/v1/friends/*',
    '/v1/transfers',
    '/v1/players/*',
    '/v1/party/ticket',
    '/v1/bonus/*',
    '/v1/play/*',
    '/v1/daily/*',
    '/v1/tasks',
    '/v1/tasks/*',
    '/v1/item-ads',
    '/v1/item-ads/*',
    '/v1/festival',
    '/v1/festival/*',
  ])
    app.use(p, auth);

  // ---------- 注册 / 登录（手机号、邮箱验证码，Google） ----------

  /** 大厅用来决定显示哪些登录方式。 */
  app.get('/v1/auth/methods', (c) =>
    c.json({
      password: true,
      phone: smsAvailable(c.env),
      whatsapp: whatsappAvailable(c.env),
      email: channelAvailable(c.env, 'email'),
      googleClientId: c.env.GOOGLE_CLIENT_ID || null,
      testMode: otpTestMode(c.env),
    }),
  );

  app.post('/v1/auth/otp/send', async (c) => {
    const b = await body(c);
    const channel = b.channel;
    if (channel !== 'phone' && channel !== 'email') throw bad('channel must be phone or email');
    const target = normalizeTarget(channel, b.target);
    const via = b.via === undefined ? 'sms' : b.via;
    if (via !== 'sms' && via !== 'whatsapp') throw bad('via must be sms or whatsapp');
    if (channel === 'email' && via !== 'sms') throw bad('via is only for phone');
    return c.json(await sendOtp(c.env, channel, target, ip(c), Date.now(), via));
  });

  /**
   * 密码注册（可带自定义用户名）：登录名是玩家的 8 位数字 ID（返回 loginId）或用户名。带游客 token 时游客升级。
   */
  app.post('/v1/auth/password/register', async (c) => {
    const b = await body(c);
    return withRegisterBonus(
      c,
      await registerWithPassword(
        c.env,
        checkPassword(b.password),
        b.username === undefined || b.username === null || b.username === ''
          ? null
          : checkUsername(b.username),
        await readAuth(c),
        ip(c),
        Date.now(),
        cleanDev(b.dev),
      ),
    );
  });

  app.post('/v1/auth/password/login', async (c) => {
    const b = await body(c);
    const pw = typeof b.password === 'string' && b.password.length <= 64 ? b.password : '';
    if (!pw) throw bad('password is required');
    return c.json(
      await loginWithPassword(
        c.env,
        checkLogin(b.login ?? b.loginId),
        pw,
        await readAuth(c),
        ip(c),
        Date.now(),
      ),
    );
  });

  /**
   * 核对验证码并登录。带上当前 token（游客或注册账号）时：
   * 游客 → 升级或并入；注册账号 → 绑定这个手机号/邮箱。见 accounts.ts signInWithIdentity。
   */
  app.post('/v1/auth/otp/verify', async (c) => {
    const now = Date.now();
    const b = await body(c);
    await enforce(c.env.DB, `otp-verify:ip:${ip(c)}`, 60, 600, now);
    const { channel, target } = await checkOtp(
      c.env,
      str(b.otpId, 'otpId', 100),
      str(b.code, 'code', 12),
      now,
    );
    return withRegisterBonus(
      c,
      await signInWithIdentity(c.env, channel, target, await readAuth(c), now),
    );
  });

  app.post('/v1/auth/google', async (c) => {
    const now = Date.now();
    if (!c.env.GOOGLE_CLIENT_ID)
      throw new ApiError('GOOGLE_UNAVAILABLE', 'google login is not configured');
    await enforce(c.env.DB, `google:ip:${ip(c)}`, 60, 600, now);
    const claims = await verifyGoogleIdToken(
      str((await body(c)).idToken, 'idToken', 4096),
      c.env.GOOGLE_CLIENT_ID,
      now,
    );
    return withRegisterBonus(
      c,
      await signInWithIdentity(c.env, 'google', claims.sub, await readAuth(c), now),
    );
  });

  // ---------- 新人奖励、广告配置 ----------

  /** 游客第一次启动游戏：送新人奖励（每个账号一次，同 IP 每天有上限）。注册账号不发。 */
  app.post('/v1/bonus/guest-start', async (c) => {
    const st = await callerState(c.env.DB, c.get('auth'));
    if (!st.guest) return c.json({ granted: false, reason: 'not_guest' });
    return c.json(await grantBonus(c.env.DB, c.get('userId'), 'guest-start', ip(c), Date.now()));
  });

  /** 大厅要的公开运营配置：新人奖励金额（文案里显示）、弹窗广告、人气展示。不用登录。 */
  app.get('/v1/promo', async (c) => {
    c.header('cache-control', 'public, max-age=60');
    // 这些配置同时查（以前一项一项查，要等五次数据库往返）
    const db = c.env.DB;
    const [b, ads, hype, tracking, banner, signupBadge, popups, festival] = await Promise.all([
      getSetting(db, 'bonus'),
      publicAds(db),
      publicHype(db),
      publicTracking(db),
      publicBanner(db),
      publicSignupBadge(db),
      getSetting(db, 'popups'),
      // 节日活动出任何错都当没有活动，不能连累奖励和广告配置
      publicFestival(db, Date.now()).catch(() => ({ active: false, testers: false })),
    ]);
    return c.json({
      bonus: { guestStart: b.guestStart, register: b.register },
      ads,
      hype,
      tracking,
      banner,
      signupBadge,
      popups,
      festival,
    });
  });

  /** 系统通知（home）和全站通知（site）。单独一个接口：大厅开着时会定时重拉，出错也不影响 /v1/promo 里的奖励和广告。不用登录。 */
  app.get('/v1/notice', async (c) => {
    c.header('cache-control', 'public, max-age=60');
    const [home, site] = await Promise.all([
      publicNotice(c.env.DB, 'notice'),
      publicNotice(c.env.DB, 'siteNotice'),
    ]);
    return c.json({ home, site });
  });

  // ---------- 商家广告统计（见 src/promo-stats.ts）。路径不带 ad 字样，免得被广告拦截插件挡掉 ----------

  /** 大厅报广告展示：{ v: 本机统计 ID, items: [{ p: popup|bar|side, c: 广告 id }] }。不用登录。 */
  app.post('/v1/promo/seen', async (c) => {
    const now = Date.now();
    await enforce(c.env.DB, `promo-seen:ip:${ip(c)}`, 300, 600, now);
    const b = await body(c);
    // 统计表出错只打日志，不让大厅收到 500（参数不对的 400 照常）
    const counted = await recordViews(c.env.DB, b.items, b.v, now).catch((e) => {
      if (e instanceof ApiError) throw e;
      console.error('promo seen failed', e);
      return 0;
    });
    return c.json({ ok: true, counted });
  });

  /** 点广告：计点击，302 跳到商家链接（自动带 utm 和点击 ID sqclid）。?p=位置&c=广告 id&v=本机统计 ID */
  app.get('/v1/go', async (c) => {
    const now = Date.now();
    const ua = c.req.header('user-agent');
    // 限频超了也照样跳，只是不计数
    const ok = await enforce(c.env.DB, `promo-go:ip:${ip(c)}`, 120, 600, now).then(
      () => true,
      () => false,
    );
    const to = await recordClick(c.env.DB, {
      placement: c.req.query('p'),
      id: c.req.query('c'),
      viewer: c.req.query('v'),
      country: country(c) ?? '',
      isBot:
        !ok ||
        isCrawler(ua) ||
        c.req.header('purpose') === 'prefetch' ||
        c.req.header('sec-purpose')?.includes('prefetch') === true,
      now,
    });
    c.header('cache-control', 'no-store');
    c.header('referrer-policy', 'no-referrer');
    return c.redirect(to ?? 'https://sunqq.app/', 302);
  });

  /** 商家报数页（HTML）：链接里的签名就是密码，后台「商家广告统计」生成。?a=商家名&k=签名&days=天数 */
  app.get('/v1/report', async (c) => {
    const a = c.req.query('a') ?? '';
    const k = c.req.query('k') ?? '';
    await enforce(c.env.DB, `promo-report:ip:${ip(c)}`, 60, 600, Date.now());
    if (!a || !(await checkReportSig(c.env.TOKEN_SECRET, a, k)))
      return c.html('<!doctype html><meta charset="utf-8"><p>Link is invalid or expired.</p>', 403);
    const days = Math.min(90, Math.max(1, Number(c.req.query('days')) || 30));
    const now = Date.now();
    const to = istDay(now);
    const from = istDay(now - (days - 1) * 86_400_000);
    const [rows, daily, traffic] = await Promise.all([
      promoStats(c.env.DB, from, to, a),
      promoDaily(c.env.DB, from, to, a),
      siteTraffic(c.env.DB, from, to),
    ]);
    c.header('cache-control', 'private, no-store');
    c.header('x-robots-tag', 'noindex');
    return c.html(reportPage({ advertiser: a, k, from, to, days, rows, daily, traffic }));
  });

  // ---------- 埋点与归因（见 src/tracking.ts） ----------

  /** 大厅上报一次打开游戏页的加载、停留时间（同一次会报好几次，按 id 合并，见 visits.ts）。token 可以不带。 */
  app.post('/v1/visit', async (c) => {
    const now = Date.now();
    await enforce(c.env.DB, `visit:ip:${ip(c)}`, 1200, 600, now);
    const v = parseVisit(await body(c));
    const who = await readAuth(c);
    await saveVisit(c.env.DB, v, who?.userId ?? null, now);
    return c.json({ ok: true });
  });

  /**
   * 大厅上报埋点，可带归因（落地参数、像素 cookie）。token 可以不带：没 token 只计数（来源用请求里的归因），
   * 带了就把首次来源记到这个账号上，计数用账号的首次来源。
   */
  app.post('/v1/track', async (c) => {
    const now = Date.now();
    await enforce(c.env.DB, `track:ip:${ip(c)}`, 600, 600, now);
    const b = await body(c);
    const events = parseEvents(b.events ?? []);
    const attr = parseAttribution(b.attribution, now);
    const who = await readAuth(c);
    const src = who
      ? await saveAttribution(c.env.DB, who.userId, attr, c.req.header('user-agent') ?? '', now)
      : { source: attr?.source ?? 'unknown', campaign: attr?.campaign ?? '' };
    await countEvents(c.env.DB, src, events, now);
    // 玩满 3 局：回传广告平台（优化“会留下来玩的人”）
    const engaged = events.find((e) => e.event === 'engaged');
    if (who && engaged)
      await background(
        c,
        sendConversions(c.env, {
          userId: who.userId,
          event: 'engaged',
          eventId: engaged.id || `engaged-${who.userId}`,
          value: 0,
          ip: ip(c),
          userAgent: c.req.header('user-agent') ?? '',
          url: engaged.url,
          now,
        }),
      );
    return c.json({ ok: true, counted: events.length });
  });

  app.post('/v1/auth/logout', async (c) => {
    await logout(c.env.DB, c.get('auth'), Date.now());
    return c.json({ ok: true });
  });

  // ---------- 个人中心 ----------

  app.get('/v1/me', async (c) => c.json(await getMe(c.env.DB, c.get('userId'))));

  app.put('/v1/me', async (c) => {
    await updateProfile(c.env.DB, c.get('userId'), await body(c), Date.now());
    return c.json(await getMe(c.env.DB, c.get('userId')));
  });

  /** 注销账号。剩余 Sun 作废，流水作为财务记录保留。 */
  app.post('/v1/me/delete', async (c) => {
    if ((await body(c)).confirm !== 'DELETE') throw bad('confirm must be "DELETE"');
    await deleteAccount(c.env.DB, c.get('userId'), Date.now());
    return c.json({ ok: true });
  });

  /** 改密码（需要旧密码）。 */
  app.put('/v1/me/username', async (c) =>
    c.json(
      await setUsername(
        c.env.DB,
        c.get('userId'),
        checkUsername((await body(c)).username),
        Date.now(),
      ),
    ),
  );

  app.put('/v1/me/password', async (c) => {
    const b = await body(c);
    const old =
      typeof b.oldPassword === 'string' && b.oldPassword.length <= 64 ? b.oldPassword : '';
    if (!old) throw bad('oldPassword is required');
    return c.json(
      await changePassword(
        c.env,
        c.get('userId'),
        old,
        checkPassword(b.newPassword),
        Date.now(),
        c.get('auth').sid,
      ),
    );
  });

  app.get('/v1/me/favorites', async (c) =>
    c.json({ items: await listFavorites(c.env.DB, c.get('userId')) }),
  );
  app.put('/v1/me/favorites/:slug', async (c) => {
    await setFavorite(c.env.DB, c.get('userId'), slug(c.req.param('slug')), true, Date.now());
    return c.json({ ok: true });
  });
  app.delete('/v1/me/favorites/:slug', async (c) => {
    await setFavorite(c.env.DB, c.get('userId'), slug(c.req.param('slug')), false, Date.now());
    return c.json({ ok: true });
  });

  app.get('/v1/me/history', async (c) => {
    const limit = Math.min(Math.max(Number(c.req.query('limit')) || 30, 1), 50);
    return c.json({ items: await listHistory(c.env.DB, c.get('userId'), limit) });
  });
  app.post('/v1/me/history', async (c) => {
    const now = Date.now();
    const s = slug((await body(c)).slug);
    await enforce(c.env.DB, `history:user:${c.get('userId')}`, 60, 60, now);
    await recordPlay(c.env.DB, c.get('userId'), s, now);
    return c.json({ ok: true });
  });

  // ---------- 钱包 ----------

  /** 钱包 + 阳光桶 + 开局费 + 每日登录 + 军衔（docs/contracts/economy-v2.md） */
  app.get('/v1/wallet', async (c) => c.json(await walletView(c.env, c.get('userId'), Date.now())));

  /** 每日登录奖励（只给注册账号，印度时间每天一次） */
  app.post('/v1/daily/claim', async (c) => {
    const now = Date.now();
    await enforce(c.env.DB, `daily:user:${c.get('userId')}`, 20, 60, now);
    return c.json(await claimDaily(c.env, c.get('userId'), now));
  });

  // ---------- 任务大厅（docs/contracts/tasks.md） ----------

  /** 任务列表和进度。?dev= 是大厅算的设备摘要（防刷比对用，可省）。 */
  app.get('/v1/tasks', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    await touchMarks(c.env, userId, ip(c), cleanDev(c.req.query('dev')), now);
    return c.json(await taskList(c.env, userId, now));
  });

  app.post('/v1/tasks/daily/claim', async (c) => {
    const now = Date.now();
    await enforce(c.env.DB, `daily:user:${c.get('userId')}`, 20, 60, now);
    return c.json(await claimDailyTask(c.env, c.get('userId'), now));
  });

  app.post('/v1/tasks/video/start', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    const b = await body(c);
    await enforce(c.env.DB, `task-video:user:${userId}`, 90, 600, now);
    return c.json(await startVideo(c.env, userId, b.videoId, now, b.skip));
  });

  app.post('/v1/tasks/video/claim', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    const b = await body(c);
    await enforce(c.env.DB, `task-claim:user:${userId}`, 30, 60, now);
    return c.json(await claimVideo(c.env, userId, str(b.watchId, 'watchId', 100), now));
  });

  /** 当天看视频累计达标奖 */
  app.post('/v1/tasks/video/goal', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    const b = await body(c);
    await enforce(c.env.DB, `task-claim:user:${userId}`, 30, 60, now);
    return c.json(await claimVideoGoal(c.env, userId, int(b.count, 'count', 1, 500), now));
  });

  /** 新账号绑定邀请人（落地链接带 ?inv=<玩家ID>） */
  app.post('/v1/tasks/invite/bind', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    const b = await body(c);
    await enforce(c.env.DB, `task-bind:ip:${ip(c)}`, 30, 3600, now);
    await touchMarks(c.env, userId, ip(c), cleanDev(b.dev), now);
    return c.json(await bindInvite(c.env, userId, b.code, now));
  });

  app.post('/v1/tasks/invite/claim', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    await enforce(c.env.DB, `task-claim:user:${userId}`, 30, 60, now);
    await touchMarks(c.env, userId, ip(c), undefined, now);
    return c.json(await claimInvites(c.env, userId, now));
  });

  // ---------- 看广告换道具（docs/contracts/item-ads.md） ----------

  /** 这个游戏开没开「看广告换道具」、哪些道具走广告、今天还能看几次。 */
  app.get('/v1/item-ads', async (c) =>
    c.json(await itemAdInfo(c.env, c.get('userId'), gameId(c.req.query('gameId')), Date.now())),
  );

  app.post('/v1/item-ads/start', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    const b = await body(c);
    if (!isItem(b.item)) throw bad('item is invalid');
    const level =
      b.level === undefined || b.level === null ? undefined : int(b.level, 'level', 1, 100000);
    const playId =
      b.playId === undefined || b.playId === null ? undefined : str(b.playId, 'playId', 100);
    await enforce(c.env.DB, `item-ad:user:${userId}`, 90, 600, now);
    return c.json(
      await startItemAd(
        c.env,
        userId,
        { gameId: gameId(b.gameId), item: b.item, level, playId, skip: b.skip },
        now,
      ),
    );
  });

  app.post('/v1/item-ads/claim', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    const b = await body(c);
    await enforce(c.env.DB, `item-ad-claim:user:${userId}`, 30, 60, now);
    return c.json(
      await claimItemAd(c.env, userId, str(b.adId, 'adId', 100), b.failed === true, now),
    );
  });

  // ---------- 节日活动·砸金蛋（docs/contracts/festival.md） ----------

  /** 活动内容、奖池和概率、我今天的锤子。?dev= 是大厅算的设备摘要（同设备限一个号用，可省）。 */
  app.get('/v1/festival', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    const st = await festivalState(c.env, userId, now);
    if (st.active) await touchMarks(c.env, userId, ip(c), cleanDev(c.req.query('dev')), now);
    return c.json(st);
  });

  app.post('/v1/festival/draw', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    await enforce(c.env.DB, `festival:user:${userId}`, 30, 60, now);
    return c.json(await festivalDraw(c.env, userId, now, ip(c)));
  });

  /** 玩家点了转发：今天第一次给锤子 */
  app.post('/v1/festival/share', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    await enforce(c.env.DB, `festival-share:user:${userId}`, 20, 60, now);
    return c.json(await festivalShare(c.env, userId, now));
  });

  /** 我中过的实物奖。活动结束后也能看、能填收货信息。 */
  app.get('/v1/festival/claims', async (c) => c.json(await myClaims(c.env, c.get('userId'))));

  app.post('/v1/festival/claims/:id/address', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    await enforce(c.env.DB, `festival-claim:user:${userId}`, 20, 600, now);
    return c.json(await submitClaim(c.env, userId, c.req.param('id'), await body(c), now));
  });

  // ---------- 开局（收开局费：先阳光桶，后钱包） ----------

  app.post('/v1/play/start', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    const b = await body(c);
    const clientPlayId = b.clientPlayId;
    if (typeof clientPlayId !== 'string' || !SAFE_ID.test(clientPlayId))
      throw bad('clientPlayId must be 8-100 chars of [A-Za-z0-9_.:-]');
    const level =
      b.level === undefined || b.level === null ? undefined : int(b.level, 'level', 0, 1_000_000);
    if (b.party !== undefined && b.party !== null && typeof b.party !== 'string')
      throw bad('party must be a room code');
    await enforce(c.env.DB, `play:user:${userId}`, getLimits(c.env).sessionPerUser, 60, now);
    return c.json(
      await startPlay(
        c.env,
        userId,
        {
          gameId: gameId(b.gameId),
          clientPlayId,
          level,
          party: typeof b.party === 'string' ? b.party.trim().toUpperCase() : undefined,
        },
        now,
      ),
    );
  });

  app.post('/v1/play/refund', async (c) => {
    const b = await body(c);
    return c.json(await refundPlay(c.env, c.get('userId'), str(b.playId, 'playId'), Date.now()));
  });

  app.post('/v1/play/end', async (c) => {
    const b = await body(c);
    if (b.cleared !== undefined && b.cleared !== null && typeof b.cleared !== 'boolean')
      throw bad('cleared must be true or false');
    return c.json(
      await endPlay(
        c.env,
        c.get('userId'),
        {
          playId: str(b.playId, 'playId'),
          score: int(b.score, 'score', 0, Number.MAX_SAFE_INTEGER),
          level: int(b.level, 'level', 0, 1_000_000),
          cleared: typeof b.cleared === 'boolean' ? b.cleared : undefined,
          timeMs:
            b.timeMs === undefined || b.timeMs === null
              ? undefined
              : int(b.timeMs, 'timeMs', 1, 86_400_000),
        },
        Date.now(),
      ),
    );
  });

  /** 别人的 VIP 等级（好友列表等显示头像角标用）：?ids=a,b,c，最多 100 个。 */
  app.get('/v1/vip/levels', async (c) => {
    const ids = (c.req.query('ids') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^u_[\w-]{1,64}$/.test(s));
    return c.json({ levels: await vipLevels(c.env.DB, ids) });
  });

  /**
   * 阳光消耗排行榜前八（公开，不用登录）：?period=day|week（默认 day）。
   * 带了有效 token 时多返回自己的名次 me。规则见 src/leaderboard.ts。
   */
  app.get('/v1/leaderboard/spend', async (c) => {
    const period = c.req.query('period') === 'week' ? 'week' : 'day';
    const now = Date.now();
    // 上一期还没结算（cron 没跑到）就顺手结算，不拖慢这次请求
    const settle = settleIfDue(c.env, now).catch((e) => console.error('leaderboard settle', e));
    try {
      c.executionCtx.waitUntil(settle);
    } catch {
      await settle; // 测试环境没有 executionCtx
    }
    const t = await readAuth(c).catch(() => null);
    const ttl = Number(c.env.LEADERBOARD_CACHE_SEC ?? 60);
    const board = await getLeaderboard(c.env.DB, {
      period,
      now,
      ttlSec: Number.isFinite(ttl) && ttl >= 0 ? ttl : 60,
      userId: t?.userId ?? null,
    });
    // 同一个地址带不带 token 结果不同：不让浏览器缓存（前八名服务端已经缓存）
    c.header('cache-control', 'no-store');
    return c.json(board);
  });

  /** 游戏记录榜：有哪些游戏、各按什么排（公开）。规则见 src/records.ts、docs/contracts/records.md。 */
  app.get('/v1/records', async (c) => {
    c.header('cache-control', 'public, max-age=60');
    return c.json(await recordGames(c.env.DB));
  });

  /** 某款游戏的记录榜前 N 名（公开）；带 token 时多返回自己的最好成绩和名次 me。 */
  app.get('/v1/records/:game', async (c) => {
    const t = await readAuth(c).catch(() => null);
    const ttl = Number(c.env.LEADERBOARD_CACHE_SEC ?? 60);
    const board = await getRecordBoard(c.env.DB, {
      gameId: c.req.param('game'),
      now: Date.now(),
      ttlSec: Number.isFinite(ttl) && ttl >= 0 ? ttl : 60,
      userId: t?.userId ?? null,
    });
    c.header('cache-control', 'no-store');
    return c.json(board);
  });

  /** 我的排行榜奖励（专属兑换 Key，带明文，只给本人）。 */
  app.get('/v1/me/rewards', async (c) =>
    c.json({ rewards: await myRewards(c.env.DB, c.get('userId'), Date.now()) }),
  );

  /** 一键领取：用这条奖励的 Key 兑换。 */
  app.post('/v1/me/rewards/:id/claim', async (c) => {
    const r = await claimReward(c.env, c.get('userId'), c.req.param('id'), Date.now());
    if (!r.ok)
      throw new ApiError(
        r.reason,
        r.reason === 'KEY_USED' ? 'reward already claimed' : 'reward key is expired or invalid',
      );
    return c.json({ credited: r.credited, balance: r.balance });
  });

  /** 玩家自己的流水（大厅「我的记录」用），按时间倒序。 */
  app.get('/v1/wallet/ledger', async (c) => {
    const limit = Math.min(Math.max(Number(c.req.query('limit')) || 20, 1), 50);
    const type = c.req.query('type');
    if (type !== undefined && !/^[a-z]{2,20}$/.test(type)) throw bad('type is invalid');
    return c.json(await ledgerPage(c.env.DB, c.get('userId'), limit, c.req.query('cursor'), type));
  });

  app.post('/v1/keys/redeem', async (c) => {
    const now = Date.now();
    const db = c.env.DB;
    const userId = c.get('userId');
    const limits = getLimits(c.env);
    const code = (await body(c)).code;
    if (typeof code !== 'string' || !code.trim()) throw bad('code is required');

    const failUser = `redeem-fail:user:${userId}`;
    const failIp = `redeem-fail:ip:${ip(c)}`;
    await enforce(db, `redeem:user:${userId}`, limits.redeemPerUser, 600, now);
    await enforce(db, `redeem:ip:${ip(c)}`, limits.redeemPerIp, 600, now);
    if (
      (await peek(db, failUser, 3600, now)) >= limits.redeemFailPerUser ||
      (await peek(db, failIp, 3600, now)) >= limits.redeemFailPerIp
    )
      throw new ApiError('RATE_LIMITED', 'too many failed attempts, try again later');

    const r = await redeemKey(c.env, userId, code, now);
    if (!r.ok) {
      await hit(db, failUser, 3600, now);
      await hit(db, failIp, 3600, now);
      throw new ApiError(
        r.reason,
        r.reason === 'KEY_USED' ? 'key already redeemed' : 'key is not valid',
      );
    }
    await trackServer(c, userId, 'redeem', `redeem-${r.redemptionId}`, r.credited);
    return c.json({
      redemptionId: r.redemptionId,
      credited: r.credited,
      vipBonus: r.vipBonus,
      vipLevel: r.vipLevel,
      balance: r.balance,
    });
  });

  app.get('/v1/prices', async (c) => {
    return c.json({ items: await listPrices(c.env.DB, gameId(c.req.query('gameId'))) });
  });

  app.post('/v1/spend', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    const b = await body(c);
    if (!isItem(b.item)) throw bad('item is invalid');
    const clientOrderId = b.clientOrderId;
    if (typeof clientOrderId !== 'string' || !SAFE_ID.test(clientOrderId))
      throw bad('clientOrderId must be 8-100 chars of [A-Za-z0-9_.:-]');
    const level =
      b.level === undefined || b.level === null ? undefined : int(b.level, 'level', 1, 100000);
    await enforce(c.env.DB, `spend:user:${userId}`, getLimits(c.env).spendPerUser, 60, now);
    // 开了「看广告换道具」的游戏：跳关只能看视频，其他道具每局只能花 Sun 买 sunPerRun 次
    const gid = gameId(b.gameId);
    const blocked = await sunBlocked(c.env.DB, userId, {
      gameId: gid,
      item: b.item,
      clientOrderId,
    });
    if (blocked === 'ad') throw new ApiError('FORBIDDEN', 'this item is available by ad only');
    if (blocked === 'limit')
      throw new ApiError('DAILY_LIMIT', 'no more Sun purchases of this item this run', {
        scope: 'sun',
      });
    const r = await spend(c.env, userId, { gameId: gid, item: b.item, level, clientOrderId }, now);
    return c.json(r);
  });

  // ---------- 对局 ----------

  app.post('/v1/sessions/start', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    const gid = gameId((await body(c)).gameId);
    await enforce(c.env.DB, `session:user:${userId}`, getLimits(c.env).sessionPerUser, 60, now);
    return c.json({ sessionId: await startSession(c.env.DB, userId, gid, now) });
  });

  app.post('/v1/sessions/end', async (c) => {
    const b = await body(c);
    const tickets = b.tickets ?? [];
    if (
      !Array.isArray(tickets) ||
      tickets.length > 50 ||
      tickets.some((t) => typeof t !== 'string' || t.length > 200)
    )
      throw bad('tickets must be an array of at most 50 strings');
    const r = await endSession(
      c.env,
      c.get('userId'),
      {
        sessionId: str(b.sessionId, 'sessionId'),
        score: int(b.score, 'score', 0, Number.MAX_SAFE_INTEGER),
        level: int(b.level, 'level', 0, 1_000_000),
        tickets: tickets as string[],
      },
      Date.now(),
    );
    return c.json(r);
  });

  // ---------- 充值支付（见 docs/integration/payments.md） ----------

  app.get('/v1/pay/packages', async (c) => c.json(await listPackages(c.env, c.get('userId'))));

  app.post('/v1/pay/orders', async (c) => {
    const b = await body(c);
    if (!isPayMethod(b.method)) throw bad('method is invalid');
    const clientOrderId = b.clientOrderId;
    if (typeof clientOrderId !== 'string' || !SAFE_ID.test(clientOrderId))
      throw bad('clientOrderId must be 8-100 chars of [A-Za-z0-9_.:-]');
    // 付款后跳回哪里：只认允许列表里的大厅地址，不接受前端随便传的 URL
    const origin = c.req.header('origin') ?? '';
    const returnOrigin =
      /^https?:\/\/[^/]+$/.test(origin) && originAllowed(c.env.ALLOWED_ORIGINS, origin)
        ? origin
        : (c.env.PAY_RETURN_ORIGIN ?? '').replace(/\/$/, '');
    if (!returnOrigin) throw bad('Origin header is required');
    return c.json(
      await createPayOrder(
        c.env,
        c.get('userId'),
        {
          packageId: str(b.packageId, 'packageId', 40),
          method: b.method,
          clientOrderId,
          apiOrigin: new URL(c.req.url).origin,
          returnOrigin,
        },
        Date.now(),
      ),
    );
  });

  app.get('/v1/pay/orders/:id', async (c) =>
    c.json(await getPayOrder(c.env, c.get('userId'), c.req.param('id'), Date.now())),
  );

  /**
   * 支付平台回调。不需要登录 token，靠各家的签名验证；验签失败一律 400。
   * 处理出错返回 500，让支付平台稍后重发（入账是幂等的）。
   */
  app.post('/v1/pay/webhooks/:provider', async (c) => {
    const id = c.req.param('provider');
    const provider = isProviderId(id) ? PROVIDERS[id] : null;
    if (!payEnabled(c.env) || !provider || !provider.configured(c.env))
      throw new ApiError('NOT_FOUND', 'not found');
    const rawBody = await c.req.text();
    if (rawBody.length > 262_144) throw bad('body too large');
    let evt;
    try {
      evt = await provider.parseWebhook(c.env, c.req.raw.headers, rawBody);
    } catch (e) {
      if (e instanceof SyntaxError) throw bad('invalid body');
      if (e instanceof ProviderError) {
        console.error(e.message);
        throw new ApiError('PAY_PROVIDER', 'could not verify webhook');
      }
      throw e;
    }
    if (!evt) {
      await enforce(c.env.DB, `pay-webhook-fail:ip:${ip(c)}`, 60, 600, Date.now());
      throw bad('invalid signature');
    }
    return c.json({ ok: true, outcome: await handlePayEvent(c.env, provider, evt, Date.now()) });
  });

  // 模拟收银台：只有测试模式且配了 PAY_MOCK_SECRET 才存在。链接里的 sig 由服务端签发，猜不出来
  const mockOrder = async (c: C) => {
    if (!payEnabled(c.env) || !PROVIDERS.mock.configured(c.env))
      throw new ApiError('NOT_FOUND', 'not found');
    const id = c.req.query('order') ?? '';
    const sig = c.req.query('sig') ?? '';
    const o = SAFE_ID.test(id) ? await loadPayOrder(c.env.DB, id) : null;
    if (!o || o.provider !== 'mock' || !(await safeEqual(sig, await mockCheckoutSig(c.env, id))))
      throw new ApiError('NOT_FOUND', 'not found');
    return { o, sig };
  };

  app.get('/v1/pay/mock/checkout', async (c) => {
    const { o, sig } = await mockOrder(c);
    if (o.status !== 'created') return c.redirect(`${o.return_url}?order=${o.id}&pay=return`, 303);
    return c.html(
      mockCheckoutPage(
        { id: o.id, amount: `${o.currency} ${(o.amount_minor / 100).toFixed(2)}`, sun: o.sun },
        sig,
      ),
    );
  });

  app.post('/v1/pay/mock/checkout', async (c) => {
    const { o } = await mockOrder(c);
    const form = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
    const paid = form.action === 'pay';
    if (paid) {
      // 和真实渠道走同一条路：生成带签名的回调 → 验签 → 入账
      const hook = await mockWebhook(c.env, {
        type: 'paid',
        orderId: o.id,
        providerRef: o.provider_ref,
        amountMinor: o.amount_minor,
        currency: o.currency,
      });
      const evt = await PROVIDERS.mock.parseWebhook(c.env, hook.headers, hook.rawBody);
      if (evt) await handlePayEvent(c.env, PROVIDERS.mock, evt, Date.now());
    }
    return c.redirect(`${o.return_url}?order=${o.id}&pay=${paid ? 'return' : 'cancel'}`, 303);
  });

  // ---------- 竞猜对局（结果由服务端产生，见 src/rounds.ts） ----------

  const roundLimit = (c: C) =>
    enforce(
      c.env.DB,
      `round:user:${c.get('userId')}`,
      getLimits(c.env).roundPerUser,
      60,
      Date.now(),
    );

  app.get('/v1/rounds/config', async (c) => {
    const gid = gameId(c.req.query('gameId'));
    return c.json({ info: await wagerInfo(c.env, c.get('userId'), gid, Date.now(), country(c)) });
  });

  app.get('/v1/rounds/current', async (c) => {
    const gid = gameId(c.req.query('gameId'));
    return c.json({ round: await currentRound(c.env.DB, c.get('userId'), gid) });
  });

  app.post('/v1/rounds/start', async (c) => {
    await roundLimit(c);
    const b = await body(c);
    const clientRoundId = b.clientRoundId;
    if (typeof clientRoundId !== 'string' || !SAFE_ID.test(clientRoundId))
      throw bad('clientRoundId must be 8-100 chars of [A-Za-z0-9_.:-]');
    if (JSON.stringify(b.params ?? null).length > 2000) throw bad('params too large');
    const round = await startRound(
      c.env,
      c.get('userId'),
      { gameId: gameId(b.gameId), clientRoundId, params: b.params ?? {} },
      Date.now(),
      country(c),
    );
    return c.json({ round });
  });

  app.post('/v1/rounds/act', async (c) => {
    await roundLimit(c);
    const b = await body(c);
    for (const k of ['roundId', 'actionId'] as const)
      if (typeof b[k] !== 'string' || !SAFE_ID.test(b[k] as string))
        throw bad(`${k} must be 8-100 chars of [A-Za-z0-9_.:-]`);
    if (JSON.stringify(b.action ?? null).length > 2000) throw bad('action too large');
    const round = await actRound(
      c.env,
      c.get('userId'),
      {
        gameId: gameId(b.gameId),
        roundId: b.roundId as string,
        actionId: b.actionId as string,
        seq: int(b.seq, 'seq', 0, 10_000),
        action: b.action,
      },
      Date.now(),
      country(c),
    );
    return c.json({ round });
  });

  // ---------- 好友与互转（见 src/friends.ts） ----------

  const friendLimit = (c: C) =>
    enforce(c.env.DB, `friends:user:${c.get('userId')}`, 60, 60, Date.now());

  app.get('/v1/friends', async (c) => {
    await friendLimit(c);
    return c.json(await friendsOverview(c.env, c.get('userId'), Date.now()));
  });

  app.post('/v1/friends/request', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    await friendLimit(c);
    const s = await transferSettings(c.env.DB);
    await enforce(c.env.DB, `friend-req:user:${userId}`, s.requestsPerDay, 86400, now);
    return c.json(await requestFriend(c.env.DB, userId, (await body(c)).code, now));
  });

  app.post('/v1/friends/respond', async (c) => {
    await friendLimit(c);
    const b = await body(c);
    if (typeof b.accept !== 'boolean') throw bad('accept must be true or false');
    return c.json(await respondFriend(c.env.DB, c.get('userId'), b.code, b.accept, Date.now()));
  });

  app.post('/v1/friends/remove', async (c) => {
    await friendLimit(c);
    return c.json(await removeFriend(c.env.DB, c.get('userId'), (await body(c)).code));
  });

  /** 玩家资料卡（排行榜、好友列表、按 ID 搜索点开时用） */
  app.get('/v1/players/:playerId', async (c) => {
    await enforce(c.env.DB, `player-card:user:${c.get('userId')}`, 120, 60, Date.now());
    return c.json(await playerCard(c.env, c.get('userId'), c.req.param('playerId'), Date.now()));
  });

  app.get('/v1/transfers', async (c) => {
    const limit = Math.min(Math.max(Number(c.req.query('limit')) || 20, 1), 50);
    return c.json(await myTransfers(c.env.DB, c.get('userId'), limit, c.req.query('cursor')));
  });

  app.post('/v1/transfers', async (c) => {
    const now = Date.now();
    const userId = c.get('userId');
    await enforce(c.env.DB, `transfer:user:${userId}`, 10, 60, now);
    await enforce(c.env.DB, `transfer:ip:${ip(c)}`, 120, 600, now);
    const b = await body(c);
    const clientTransferId = b.clientTransferId;
    if (typeof clientTransferId !== 'string' || !SAFE_ID.test(clientTransferId))
      throw bad('clientTransferId must be 8-100 chars of [A-Za-z0-9_.:-]');
    const r = await transfer(
      c.env,
      userId,
      { toCode: b.toCode, amount: int(b.amount, 'amount', 1, 1e12), clientTransferId },
      now,
    );
    return c.json(r);
  });

  // ---------- 好友房间（实时对战，见 src/party/） ----------
  partyRoutes(app, { body, ip });

  // ---------- 合作方接口（短剧站的服务器调用，不能从浏览器调用） ----------

  app.use('/v1/partner/*', async (c, next) => {
    const partner = await authPartner(c.env, c.req.header('authorization'));
    if (!partner) {
      await enforce(c.env.DB, `partner-fail:ip:${ip(c)}`, 20, 600, Date.now());
      throw new ApiError('UNAUTHORIZED', 'partner credentials required');
    }
    c.set('partner', partner);
    await next();
  });

  app.post('/v1/partner/keys/issue', async (c) => {
    const b = await body(c);
    const requestId = b.requestId;
    if (typeof requestId !== 'string' || !SAFE_ID.test(requestId))
      throw bad('requestId must be 8-100 chars of [A-Za-z0-9_.:-]');
    const r = await issueKey(
      c.env,
      c.get('partner'),
      {
        requestId,
        amount: int(b.amount, 'amount', 1, getLimits(c.env).keyMaxAmount),
        userRef:
          b.userRef === undefined || b.userRef === null
            ? undefined
            : str(b.userRef, 'userRef', 100),
      },
      Date.now(),
    );
    return c.json(r);
  });

  app.get('/v1/partner/keys/status', async (c) => {
    return c.json(
      await issueStatus(
        c.env.DB,
        c.get('partner').id,
        str(c.req.query('requestId'), 'requestId', 100),
      ),
    );
  });

  // ---------- 管理接口 ----------

  app.use('/v1/admin/*', async (c, next) => {
    const now = Date.now();
    const m = /^Bearer (.+)$/.exec(c.req.header('authorization') ?? '');
    if (!m || !(await safeEqual(m[1]!, c.env.ADMIN_TOKEN))) {
      // 猜管理员 token 的请求也限频
      await enforce(c.env.DB, `admin-fail:ip:${ip(c)}`, 20, 600, now);
      throw new ApiError('UNAUTHORIZED', 'admin token required');
    }
    await next();
  });

  const audit = (c: C, action: string, detail: unknown) =>
    c.env.DB.prepare('INSERT INTO admin_audit (action, detail, ip, created_at) VALUES (?, ?, ?, ?)')
      .bind(action, JSON.stringify(detail), ip(c), Date.now())
      .run();

  app.post('/v1/admin/keys/batch', async (c) => {
    const now = Date.now();
    const limits = getLimits(c.env);
    const b = await body(c);
    const input = {
      count: int(b.count, 'count', 1, limits.batchMaxCount),
      amount: int(b.amount, 'amount', 1, limits.keyMaxAmount),
      source: str(b.source, 'source', 60),
      note: b.note === undefined ? undefined : str(b.note, 'note', 200),
      expiresAt:
        b.expiresAt === undefined || b.expiresAt === null
          ? undefined
          : int(b.expiresAt, 'expiresAt', now, 4e12),
    };
    const batch = await createBatch(c.env, input, now);
    await audit(c, 'keys.batch', { batchId: batch.batchId, ...input });
    if (c.req.query('format') === 'csv') {
      return c.body(keysToCsv(batch), 200, {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="sun-keys-${batch.batchId}.csv"`,
      });
    }
    return c.json({ ...batch, count: input.count });
  });

  app.post('/v1/admin/keys/import', async (c) => {
    const limits = getLimits(c.env);
    const b = await body(c);
    if (!Array.isArray(b.keys) || b.keys.length === 0 || b.keys.length > limits.batchMaxCount)
      throw bad(`keys must be an array of 1-${limits.batchMaxCount} entries`);
    const rows = b.keys.map((k) => {
      const o = k as Record<string, unknown>;
      return {
        code: str(o?.code, 'code', 64),
        amount: int(o?.amount, 'amount', 1, limits.keyMaxAmount),
      };
    });
    const r = await importLegacy(
      c.env,
      rows,
      str(b.source, 'source', 60),
      b.note === undefined ? undefined : str(b.note, 'note', 200),
      Date.now(),
    );
    await audit(c, 'keys.import', r);
    return c.json({ ...r, legacyEnabled: c.env.LEGACY_KEYS_ENABLED === 'true' });
  });

  app.get('/v1/admin/keys/batches', async (c) => {
    const limit = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 200);
    return c.json({ items: await listBatches(c.env.DB, limit) });
  });

  app.post('/v1/admin/keys/batches/:id/revoke', async (c) => {
    const r = await revokeBatch(c.env.DB, c.req.param('id'), Date.now());
    await audit(c, 'keys.revoke', { batchId: c.req.param('id') });
    return c.json(r);
  });

  app.post('/v1/admin/keys/lookup', async (c) => {
    return c.json(await lookupKey(c.env, str((await body(c)).code, 'code', 64)));
  });

  app.get('/v1/admin/ledger', async (c) => {
    const userId = c.req.query('userId');
    if (userId) await getUserOr404(c.env.DB, userId);
    const limit = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 200);
    return c.json(await ledgerPage(c.env.DB, userId, limit, c.req.query('cursor')));
  });

  app.get('/v1/admin/pay/orders', async (c) => {
    const status = c.req.query('status');
    if (status && !['created', 'paid', 'failed', 'expired', 'refunded'].includes(status))
      throw bad('status is invalid');
    const limit = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 200);
    return c.json(await listPayOrders(c.env.DB, { userId: c.req.query('userId'), status, limit }));
  });

  app.get('/v1/admin/users/:id', async (c) => {
    const u = await getUserOr404(c.env.DB, c.req.param('id'));
    const ban = await banState(c.env.DB, u.id, Date.now());
    return c.json({
      userId: u.id,
      balance: u.balance,
      stars: u.stars,
      status: ban ? 'banned' : 'active',
      ban,
      createdAt: u.created_at,
      lastSeenAt: u.last_seen_at,
      vip: await getVip(c.env.DB, u.id),
    });
  });

  /** 旧接口（保留兼容）：banned = 拉黑，active = 解除。新后台用下面的 ban / unban。 */
  app.post('/v1/admin/users/:id/status', async (c) => {
    const status = (await body(c)).status;
    if (status !== 'active' && status !== 'banned') throw bad('status must be active or banned');
    const id = c.req.param('id');
    if (status === 'banned') await banUser(c.env.DB, id, { days: null, reason: '' }, Date.now());
    else await unbanUser(c.env.DB, id, null, Date.now());
    await audit(c, 'user.status', { userId: id, status });
    return c.json({ ok: true });
  });

  // ---------- 运营设置（新人奖励、弹窗广告） ----------

  app.get('/v1/admin/settings', async (c) => {
    const out: Record<string, unknown> = {};
    for (const k of SETTING_KEYS) out[k] = await getSetting(c.env.DB, k);
    return c.json(out);
  });

  app.put('/v1/admin/settings/:key', async (c) => {
    const key = c.req.param('key') as SettingKey;
    if (!SETTING_KEYS.includes(key)) throw new ApiError('NOT_FOUND', 'unknown setting');
    const v = await putSetting(c.env.DB, key, await body(c), Date.now());
    if (key === 'records' || key === 'hype') clearRecordCache(c.env.DB);
    if (key === 'access') clearAccessCache(c.env.DB);
    await audit(c, `settings.${key}`, v);
    return c.json(v);
  });

  // ---------- 节日活动（参数在 settings 的 festival 键，这里是数字和中奖记录） ----------

  /** 看广告换道具：最近几天每款游戏、每种道具的广告次数 */
  app.get('/v1/admin/item-ads/stats', async (c) => {
    const days = Math.min(60, Math.max(1, Number(c.req.query('days')) || 7));
    return c.json(await itemAdStats(c.env, days, Date.now()));
  });

  /** 商家广告统计：每条广告的展示/点击/看完、全站每天新访客，以及每个商家的报数链接 */
  app.get('/v1/admin/promo-stats', async (c) => {
    const from = c.req.query('from') ?? '';
    const to = c.req.query('to') ?? '';
    const [rows, traffic, names] = await Promise.all([
      promoStats(c.env.DB, from, to),
      siteTraffic(c.env.DB, from, to),
      advertisers(c.env.DB),
    ]);
    const base = new URL(c.req.url).origin;
    const links = await Promise.all(
      names.map(async (n) => ({
        advertiser: n,
        reportUrl: `${base}/v1/report?a=${encodeURIComponent(n)}&k=${await reportSig(c.env.TOKEN_SECRET, n)}`,
      })),
    );
    return c.json({ rows, traffic, advertisers: links });
  });

  app.get('/v1/admin/festival/stats', async (c) => c.json(await festivalStats(c.env, Date.now())));

  app.get('/v1/admin/festival/draws', async (c) => {
    const limit = Math.min(200, Math.max(1, Number(c.req.query('limit')) || 50));
    return c.json(await festivalDraws(c.env, limit, c.req.query('big') === '1'));
  });

  /** 实物发放列表（含收货信息，只有后台能看） */
  app.get('/v1/admin/festival/claims', async (c) => {
    const limit = Math.min(500, Math.max(1, Number(c.req.query('limit')) || 200));
    return c.json(await adminClaims(c.env, c.req.query('status'), limit));
  });

  app.put('/v1/admin/festival/claims/:id', async (c) => {
    const id = c.req.param('id');
    const b = await body(c);
    const r = await adminUpdateClaim(c.env, id, b, Date.now());
    // 审计只记动作，不记收货信息
    await audit(c, 'festival.claim', { id, status: r.status });
    return c.json(r);
  });

  // ---------- Bitrefill：用余额给线上奖品（话费、礼品卡）下单（docs/integration/bitrefill.md） ----------

  app.get('/v1/admin/bitrefill/status', async (c) => c.json(await bitrefillStatus(c.env)));

  app.get('/v1/admin/bitrefill/products', async (c) =>
    c.json(
      await bitrefillProducts(c.env, {
        q: c.req.query('q'),
        country: c.req.query('country') ?? 'IN',
        start: Number(c.req.query('start')) || 0,
        phoneOnly: c.req.query('phone') === '1',
      }),
    ),
  );

  app.post('/v1/admin/festival/claims/:id/bitrefill/quote', async (c) =>
    c.json(await bitrefillQuote(c.env, c.req.param('id'), await body(c), Date.now())),
  );

  app.post('/v1/admin/festival/claims/:id/bitrefill', async (c) => {
    const id = c.req.param('id');
    const b = await body(c);
    // 先记审计再下单：花钱的动作就算后面出错也留痕
    await audit(c, 'festival.bitrefill.pay', { id, invoiceId: b.invoiceId ?? null });
    return c.json(await bitrefillBuy(c.env, id, b, Date.now()));
  });

  app.post('/v1/admin/festival/claims/:id/bitrefill/refresh', async (c) =>
    c.json(await bitrefillRefresh(c.env, c.req.param('id'), Date.now())),
  );

  app.delete('/v1/admin/festival/claims/:id/bitrefill', async (c) => {
    const id = c.req.param('id');
    const r = await bitrefillClear(c.env, id, Date.now());
    await audit(c, 'festival.bitrefill.clear', { id });
    return c.json(r);
  });

  // ---------- 投放数据（埋点报表、回传日志） ----------

  app.get('/v1/admin/tracking/report', async (c) => {
    const by = c.req.query('by') === 'source' ? 'source' : 'campaign';
    return c.json({
      items: await trackingReport(c.env.DB, c.req.query('from') ?? '', c.req.query('to') ?? '', by),
    });
  });

  app.get('/v1/admin/tracking/visits', async (c) =>
    c.json(
      await visitReport(
        c.env.DB,
        c.req.query('from') ?? '',
        c.req.query('to') ?? '',
        c.req.query('ads') === '1',
      ),
    ),
  );

  app.get('/v1/admin/tracking/conversions', async (c) =>
    c.json({
      ...(await conversionLog(c.env.DB, 50)),
      secrets: {
        meta: !!c.env.META_CAPI_TOKEN,
        tiktok: !!c.env.TIKTOK_EVENTS_TOKEN,
        ga4: !!c.env.GA4_API_SECRET,
      },
    }),
  );

  // ---------- 用户管理 ----------

  app.get('/v1/admin/users', async (c) => {
    const filter = (c.req.query('filter') ?? 'all') as UserFilter;
    if (!['all', 'active', 'suspended', 'blacklisted', 'bio'].includes(filter))
      throw bad('filter is invalid');
    const q = c.req.query('q');
    if (q && q.length > 100) throw bad('q is too long');
    const limit = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 200);
    return c.json(
      await listUsers(c.env.DB, { q, filter, limit, cursor: c.req.query('cursor') }, Date.now()),
    );
  });

  app.get('/v1/admin/users/:id/detail', async (c) =>
    c.json(await userDetail(c.env.DB, c.req.param('id'), Date.now())),
  );

  /** 封禁：带 days = 禁用 N 天（到期自动解除）；不带 days = 拉黑（永久，要手动解除）。 */
  app.post('/v1/admin/users/:id/ban', async (c) => {
    const b = await body(c);
    const days = b.days === undefined || b.days === null ? null : int(b.days, 'days', 1, 3650);
    const reason = str(b.reason, 'reason', 200).trim();
    if (!reason) throw bad('reason is required');
    const id = c.req.param('id');
    const ban = await banUser(c.env.DB, id, { days, reason }, Date.now());
    await audit(c, days === null ? 'user.blacklist' : 'user.suspend', { userId: id, days, reason });
    return c.json({ ban });
  });

  app.post('/v1/admin/users/:id/unban', async (c) => {
    const b = await body(c);
    const reason = b.reason === undefined || b.reason === '' ? null : str(b.reason, 'reason', 200);
    const id = c.req.param('id');
    await unbanUser(c.env.DB, id, reason, Date.now());
    await audit(c, 'user.unban', { userId: id, reason });
    return c.json({ ok: true });
  });

  /** 清除违规签名或昵称。field: bio | nickname */
  app.post('/v1/admin/users/:id/clear', async (c) => {
    const b = await body(c);
    if (b.field !== 'bio' && b.field !== 'nickname') throw bad('field must be bio or nickname');
    const reason = str(b.reason ?? '违规内容', 'reason', 200);
    const id = c.req.param('id');
    const r = await clearProfileField(c.env.DB, id, b.field, reason, Date.now());
    await audit(c, `user.clear_${b.field}`, { userId: id, reason });
    return c.json(r);
  });

  /** 重置密码：玩家忘了一键注册的随机密码等情况。返回新密码给客服转告；审计只记做过，不记密码。 */
  app.post('/v1/admin/users/:id/password', async (c) => {
    const id = c.req.param('id');
    const r = await adminResetPassword(c.env.DB, id, Date.now());
    await audit(c, 'user.reset_password', { userId: id, loginId: r.loginId });
    return c.json(r);
  });

  app.post('/v1/admin/users/:id/adjust', async (c) => {
    const b = await body(c);
    const amount = int(b.amount, 'amount', -1e9, 1e9);
    if (amount === 0) throw bad('amount must not be 0');
    const reason = str(b.reason, 'reason', 200);
    const r = await adjust(c.env.DB, c.req.param('id'), amount, reason, Date.now());
    await audit(c, 'user.adjust', { userId: c.req.param('id'), amount, reason, ref: r.ref });
    return c.json(r);
  });

  app.get('/v1/admin/prices', async (c) => {
    const { results } = await c.env.DB.prepare(
      'SELECT game_id AS gameId, item, level, price, updated_at AS updatedAt FROM prices ORDER BY game_id, item, level',
    ).all<{ gameId: string; item: string; level: number; price: number; updatedAt: number }>();
    return c.json({
      items: results.map(({ level, ...r }) => (level === 0 ? r : { ...r, level })),
    });
  });

  app.put('/v1/admin/prices', async (c) => {
    const b = await body(c);
    const gid = b.gameId === undefined || b.gameId === '*' ? '*' : gameId(b.gameId);
    const items = parsePriceItems(b.items);
    await replacePrices(c.env.DB, gid, items, Date.now());
    await audit(c, 'prices.put', { gameId: gid, items });
    return c.json({ gameId: gid, items: gid === '*' ? items : await listPrices(c.env.DB, gid) });
  });

  app.put('/v1/admin/game-limits', async (c) => {
    const b = await body(c);
    const countedItems = b.countedItems;
    if (countedItems !== undefined && (!Array.isArray(countedItems) || !countedItems.every(isItem)))
      throw bad('countedItems must be an array of item names');
    const row = {
      gameId: gameId(b.gameId),
      maxScorePerSec: int(b.maxScorePerSec, 'maxScorePerSec', 1, 1e9),
      maxScoreBase: int(b.maxScoreBase ?? 0, 'maxScoreBase', 0, 1e12),
      maxLevel: int(b.maxLevel, 'maxLevel', 1, 1_000_000),
    };
    // 不传 countedItems 时保留原来的设置
    const counted = countedItems === undefined ? null : (countedItems as string[]).join(',');
    await c.env.DB.prepare(
      `INSERT INTO game_limits (game_id, max_score_per_sec, max_score_base, max_level, counted_items, updated_at)
       VALUES (?1, ?2, ?3, ?4, COALESCE(?5, ''), ?6)
       ON CONFLICT (game_id) DO UPDATE SET max_score_per_sec = excluded.max_score_per_sec,
         max_score_base = excluded.max_score_base, max_level = excluded.max_level,
         counted_items = COALESCE(?5, game_limits.counted_items), updated_at = excluded.updated_at`,
    )
      .bind(row.gameId, row.maxScorePerSec, row.maxScoreBase, row.maxLevel, counted, Date.now())
      .run();
    await audit(c, 'game-limits.put', row);
    return c.json(row);
  });

  app.get('/v1/admin/wager-games/:gameId', async (c) => {
    const gid = gameId(c.req.param('gameId'));
    return c.json({
      gameId: gid,
      config: await wagerConfig(c.env.DB, gid),
      limits: wagerLimits(c.env),
    });
  });

  /** 改竞猜游戏参数（押注范围、返奖率、开关）。请求体是要覆盖的字段，整体替换之前的覆盖项。 */
  app.put('/v1/admin/wager-games/:gameId', async (c) => {
    const gid = gameId(c.req.param('gameId'));
    const b = await body(c);
    const config = await putWagerConfig(c.env.DB, gid, b, Date.now());
    await audit(c, 'wager-games.put', { gameId: gid, override: b });
    return c.json({ gameId: gid, config, limits: wagerLimits(c.env) });
  });

  /** 排行榜发奖记录 + 每期结算记录。 */
  app.get('/v1/admin/leaderboard/rewards', async (c) => {
    const limit = Math.min(500, Math.max(1, Number(c.req.query('limit')) || 200));
    return c.json({ ...(await adminRewards(c.env.DB, limit)), table: await rewardTable(c.env.DB) });
  });

  /** 改奖励额度：{"day":[...最多 8 个],"week":[...]}，传哪个改哪个，下一次结算生效。 */
  app.put('/v1/admin/leaderboard/rewards', async (c) => {
    const b = await body(c);
    const table = await putRewardTable(c.env.DB, b, Date.now());
    await audit(c, 'leaderboard-rewards.put', b);
    return c.json({ table });
  });

  /** 手动补结算上一期（平时 cron 自动跑；已经结算过的不会重复发）。 */
  app.post('/v1/admin/leaderboard/settle', async (c) => {
    const results = await settleDue(c.env, Date.now());
    await audit(c, 'leaderboard.settle', results);
    return c.json({ results });
  });

  app.get('/v1/admin/transfer-settings', async (c) => {
    return c.json({ settings: await transferSettings(c.env.DB) });
  });

  /** 改互转设置：传哪些字段改哪些（例如 {"enabled":0} 一键关闭互转）。 */
  app.put('/v1/admin/transfer-settings', async (c) => {
    const b = await body(c);
    const settings = await putTransferSettings(c.env.DB, b, Date.now());
    await audit(c, 'transfer-settings.put', b);
    return c.json({ settings });
  });

  app.get('/v1/admin/transfers', async (c) => {
    const code = c.req.query('code');
    const userId = code ? await userIdByCode(c.env.DB, code) : c.req.query('userId') || undefined;
    if (userId) await getUserOr404(c.env.DB, userId);
    const limit = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 200);
    return c.json({
      userId: userId ?? null,
      ...(await adminTransfers(c.env.DB, userId, limit, c.req.query('cursor'))),
    });
  });

  app.get('/v1/admin/transfers/top', async (c) => {
    return c.json(await transferTop(c.env, Date.now()));
  });

  app.get('/v1/admin/sessions/flagged', async (c) => {
    const limit = Math.min(Math.max(Number(c.req.query('limit')) || 50, 1), 200);
    const { results } = await c.env.DB.prepare(
      `SELECT id AS sessionId, user_id AS userId, game_id AS gameId, started_at AS startedAt,
              ended_at AS endedAt, score, level, flags
       FROM sessions WHERE flags != '' ORDER BY ended_at DESC LIMIT ?`,
    )
      .bind(limit)
      .all();
    return c.json({ items: results });
  });

  app.get('/v1/admin/stats', async (c) => {
    const days = Math.min(Math.max(Number(c.req.query('days')) || 14, 1), 90);
    return c.json(await getStats(c.env, days, Date.now()));
  });

  return app;
}

const wagerLimits = (env: Env) => {
  const l = getLimits(env);
  return {
    wagerEnabled: l.wagerEnabled,
    wagerDailyLossCap: l.wagerDailyLossCap,
    wagerDailyStakeCap: l.wagerDailyStakeCap,
    wagerMinAge: l.wagerMinAge,
    wagerFreeSunOnly: l.wagerFreeSunOnly,
    blockedCountries: blockedCountries(env),
  };
};

async function ledgerPage(
  db: D1Database,
  userId: string | undefined,
  limit: number,
  cursor?: string,
  type?: string,
) {
  const before = cursor && /^\d+$/.test(cursor) ? Number(cursor) : Number.MAX_SAFE_INTEGER;
  const { results } = await db
    .prepare(
      `SELECT id, user_id AS userId, type, amount, balance_after AS balanceAfter, ref,
              game_id AS gameId, item, note, created_at AS createdAt
       FROM ledger WHERE id < ?1 AND (?2 IS NULL OR user_id = ?2) AND (?4 IS NULL OR type = ?4)
       ORDER BY id DESC LIMIT ?3`,
    )
    .bind(before, userId ?? null, limit + 1, type ?? null)
    .all<{ id: number }>();
  const items = results.slice(0, limit);
  return { items, nextCursor: results.length > limit ? String(items[items.length - 1]!.id) : null };
}
