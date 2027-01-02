export interface Env {
  DB: D1Database;
  /** 防刷限频器（wrangler.jsonc 的 ratelimits）。没绑定时这类限频不生效，见 src/ratelimit.ts 的 burst */
  BURST?: RateLimit;
  /** 签发登录 token 和扣费 ticket 的密钥（≥32 字符） */
  TOKEN_SECRET: string;
  /** Key 哈希用的 pepper（≥32 字符）。一旦发过 Key 就不能再换，否则已发的 Key 全部失效 */
  KEY_PEPPER: string;
  /** 管理接口的 Bearer token（≥24 字符） */
  ADMIN_TOKEN: string;
  /** 允许的前端 origin，逗号分隔；`*` 表示全部（仅本地开发用） */
  ALLOWED_ORIGINS?: string;
  /** "true" 时才接受导入的旧 Key */
  LEGACY_KEYS_ENABLED?: string;
  /** 可选：合作方（短剧站）发 Key 接口的配置，见 src/partner.ts。含密钥，用 wrangler secret 设置 */
  PARTNERS_JSON?: string;
  /**
   * 验证码测试模式："true" 时不真的发短信/邮件，验证码直接放在接口返回的 devCode 里。
   * 只用于本地和预览环境，生产环境不要设。
   */
  OTP_TEST_MODE?: string;
  /** 短信验证码（MSG91，印度）：auth key 和已在 DLT 备案的 OTP 模板 id。都设了才启用手机号登录 */
  MSG91_AUTH_KEY?: string;
  MSG91_TEMPLATE_ID?: string;
  /** 邮件验证码（Resend）：API key 和发件人，例如 "KHELO24 <login@mail.khelo24.com>"。都设了才启用邮箱登录 */
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  /**
   * WhatsApp 验证码（Meta WhatsApp Cloud API）：永久访问令牌、发件号码的 Phone number ID、
   * 已审核通过的 Authentication 模板名（默认 login_code）和语言（默认 en）。前两项都设了才启用
   */
  WHATSAPP_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  WHATSAPP_TEMPLATE?: string;
  WHATSAPP_LANG?: string;
  /** Google 登录：Google Cloud 里建的 Web OAuth 客户端 id。设了才启用 */
  GOOGLE_CLIENT_ID?: string;
  /** 排行榜前八的缓存秒数（默认 60；0 = 不缓存，测试用） */
  LEADERBOARD_CACHE_SEC?: string;
  /** 可选：用 JSON 覆盖 DEFAULT_LIMITS 里的任意字段 */
  LIMITS_JSON?: string;

  /**
   * Bitrefill API v2 的密钥（Bearer）。设了才能在后台用 Bitrefill 发金蛋的线上奖品（话费、礼品卡）。
   * 下单从 Bitrefill 账户余额扣真钱，用 wrangler secret 设置，类型选“秘密”。见 docs/integration/bitrefill.md
   */
  BITREFILL_API_KEY?: string;
  /** Bitrefill 单笔订单最多多少美元，超过不付款（默认 50） */
  BITREFILL_MAX_USD?: string;

  // ---------- 充值支付（见 docs/integration/payments.md）。全部可选，没配的渠道不会出现在充值页 ----------
  /** 充值总开关：只有 "true" 才开放充值。默认关闭，Sun 只在生态内流转（Key 兑换、游戏内获得和消耗） */
  PAY_ENABLED?: string;
  /** "live" 才会走真实资金；其他任何值（包括不设置）都是测试模式，只接受各家的测试/沙箱密钥 */
  PAY_MODE?: string;
  /** 请求里没有可用的 Origin 时，付款后跳回的大厅地址，例如 https://khelo24.pages.dev */
  PAY_RETURN_ORIGIN?: string;
  /** Stripe：银行卡、Apple Pay、Google Pay */
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  /** Razorpay：UPI（含印度的 Google Pay / PhonePe / Paytm）、印度本地卡 */
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
  /** PayPal */
  PAYPAL_CLIENT_ID?: string;
  PAYPAL_CLIENT_SECRET?: string;
  PAYPAL_WEBHOOK_ID?: string;
  /** NOWPayments：数字货币 */
  NOWPAYMENTS_API_KEY?: string;
  NOWPAYMENTS_IPN_SECRET?: string;
  /** 模拟支付渠道（不连任何支付平台，用来联调和自动化测试）。只在测试模式下生效 */
  PAY_MOCK_SECRET?: string;
  /** 好友房间（Durable Object PartyRoom，见 src/party/）。没绑定时好友对战接口返回 PARTY_UNAVAILABLE */
  PARTY?: DurableObjectNamespace;
  /** 可选：这些国家的 IP 不能玩竞猜，例如 "IN"。见 blockedCountries */
  WAGER_BLOCKED_COUNTRIES?: string;

  // ---------- 广告服务端回传（见 docs/integration/ad-tracking.md）。像素 ID 在后台「投放数据」里填，这里只放密钥 ----------
  /** Meta Conversions API 访问令牌（事件管理工具 → 像素 → 设置 → 生成访问令牌） */
  META_CAPI_TOKEN?: string;
  /** TikTok Events API 访问令牌（事件管理 → 像素 → 设置 → 生成访问令牌） */
  TIKTOK_EVENTS_TOKEN?: string;
  /** GA4 Measurement Protocol API secret（管理 → 数据流 → Measurement Protocol API secrets） */
  GA4_API_SECRET?: string;
}

export interface Limits {
  /** 登录 token 有效期（秒） */
  tokenTtlSec: number;
  /** 新用户欢迎奖励（Sun）。默认 0：游客账号可以无限注册，开了就能被刷 */
  welcomeBonus: number;
  /** 游客登录：每 IP 每 10 分钟次数（印度运营商大量共用出口 IP，按 IP 的限制要放宽） */
  authPerIp: number;
  /** Key 兑换：每用户 / 每 IP 每 10 分钟的尝试次数 */
  redeemPerUser: number;
  redeemPerIp: number;
  /** Key 兑换：每用户 / 每 IP 每小时允许的失败次数 */
  redeemFailPerUser: number;
  redeemFailPerIp: number;
  /** 每个用户每天最多消耗多少 Sun（按统计时区分天）。0 = 不限 */
  dailySpendCap: number;
  /** 充值下单：每用户每 10 分钟次数 */
  payCreatePerUser: number;
  /** 查订单时向支付平台核对状态：每用户每分钟次数 */
  paySyncPerUser: number;
  /** 扣费、开局：每用户每分钟次数 */
  spendPerUser: number;
  sessionPerUser: number;
  /** 对局最长时间（秒），超过后不能再结算 */
  sessionMaxSec: number;
  /** 没有单独配置的游戏用的分数/关卡上限 */
  maxScorePerSec: number;
  maxScoreBase: number;
  maxLevel: number;
  /** Stars：每满 starsEverySec 秒给 starsPerStep，每天最多 starsDailyCap */
  starsEverySec: number;
  starsPerStep: number;
  starsDailyCap: number;
  /**
   * 在线游戏产出 Sun（自研游戏，按服务端计时）：每满 playSunEverySec 秒给 playSunPerStep，
   * 每天最多 playSunDailyCap。这两个都是 VIP1/游客的基础值，按 VIP 等级的 playBonusPct 放大。
   * playSunPerStep 设 0 关闭。
   */
  playSunEverySec: number;
  playSunPerStep: number;
  playSunDailyCap: number;
  /** 管理接口：单批 Key 数量和面额上限 */
  batchMaxCount: number;
  keyMaxAmount: number;
  /** 验证码：有效期（秒）、同一号码两次发送的最短间隔（秒）、每号码每小时最多发几次、每 IP 每 10 分钟最多发几次、每个验证码最多试几次 */
  otpTtlSec: number;
  otpResendSec: number;
  otpPerTargetHour: number;
  otpPerIp: number;
  otpMaxAttempts: number;
  /** 统计按天分组用的时区偏移（分钟），默认印度时间 +5:30 */
  statsTzOffsetMin: number;
  /** 竞猜类游戏总开关：1 开，0 关（关掉后不能开新局，已开的局可以收尾） */
  wagerEnabled: number;
  /** 竞猜：每个用户每天净亏损上限（Sun，按统计时区分天）。0 = 不限 */
  wagerDailyLossCap: number;
  /** 竞猜：每个用户每天押注总额上限。0 = 不限 */
  wagerDailyStakeCap: number;
  /** 竞猜：进入前让玩家确认的最低年龄。0 = 不显示 */
  wagerMinAge: number;
  /** 竞猜：每用户每分钟请求次数 */
  roundPerUser: number;
  /**
   * 默认 0（关）。1 = 竞猜只能用「非充值来源」的 Sun（Key 兑换、赠送、竞猜赢的）。充值买来的 Sun 只能买道具。
   * 充值的 Sun 按「先花充值的」算：可押注余额 = 余额 − max(0, 累计充值 − 累计道具消费)。
   * 法律风险见 docs/contracts/wallet-api.md「竞猜对局」，上线前请律师确认。
   */
  wagerFreeSunOnly: number;
}

/**
 * 竞猜按地区屏蔽：ISO 国家代码，逗号分隔，例如 "IN" 或 "IN,PK"。空 = 不屏蔽。
 * 国家取 Cloudflare 的 request.cf.country / cf-ipcountry（按 IP 判断，VPN 可以绕过，只是合规上的一道门）。
 */
export function blockedCountries(env: Env): string[] {
  return (env.WAGER_BLOCKED_COUNTRIES ?? '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^[A-Z]{2}$/.test(s));
}

export const DEFAULT_LIMITS: Limits = {
  tokenTtlSec: 30 * 24 * 3600,
  welcomeBonus: 0,
  authPerIp: 300,
  redeemPerUser: 10,
  redeemPerIp: 200,
  redeemFailPerUser: 5,
  redeemFailPerIp: 100,
  dailySpendCap: 0,
  payCreatePerUser: 10,
  paySyncPerUser: 20,
  spendPerUser: 60,
  sessionPerUser: 30,
  sessionMaxSec: 6 * 3600,
  maxScorePerSec: 2000,
  maxScoreBase: 5000,
  maxLevel: 1000,
  starsEverySec: 300,
  starsPerStep: 10,
  starsDailyCap: 200,
  playSunEverySec: 300,
  // 经营核心 v2：在线时长产出取消，被阳光桶取代（设回正数可以重新打开）
  playSunPerStep: 0,
  playSunDailyCap: 25000,
  batchMaxCount: 2000,
  keyMaxAmount: 10_000_000,
  statsTzOffsetMin: 330,
  otpTtlSec: 600,
  otpResendSec: 60,
  otpPerTargetHour: 5,
  otpPerIp: 30,
  otpMaxAttempts: 5,
  wagerEnabled: 1,
  wagerDailyLossCap: 0,
  wagerDailyStakeCap: 0,
  wagerMinAge: 18,
  roundPerUser: 120,
  wagerFreeSunOnly: 0,
};

export function getLimits(env: Env): Limits {
  if (!env.LIMITS_JSON) return DEFAULT_LIMITS;
  try {
    const o = JSON.parse(env.LIMITS_JSON) as Record<string, unknown>;
    const out = { ...DEFAULT_LIMITS };
    for (const k of Object.keys(DEFAULT_LIMITS) as (keyof Limits)[]) {
      const v = o[k];
      if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    }
    return out;
  } catch {
    return DEFAULT_LIMITS;
  }
}

/** 密钥没配好就拒绝服务，避免带着空密钥上线。 */
export function configProblem(env: Env): string | null {
  if (!env.DB) return 'DB binding missing';
  if (!env.TOKEN_SECRET || env.TOKEN_SECRET.length < 32) return 'TOKEN_SECRET missing or too short';
  if (!env.KEY_PEPPER || env.KEY_PEPPER.length < 32) return 'KEY_PEPPER missing or too short';
  if (!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < 24) return 'ADMIN_TOKEN missing or too short';
  return null;
}
