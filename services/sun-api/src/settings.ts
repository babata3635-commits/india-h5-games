// 运营设置：存在 app_settings 表（key → JSON），后台「运营设置」页修改。
// 读的时候和默认值合并，所以表里没有、或只存了一部分字段都没关系。
import { bad } from './errors';

export interface BonusSettings {
  /** 游客第一次启动游戏送的 Sun（每个账号一次） */
  guestStart: number;
  /** 注册（游客升级或新注册）送的 Sun（每个账号一次） */
  register: number;
  /** 同一个 IP 每天最多领几次（两种奖励分别计） */
  perIpPerDay: number;
}

export interface AdCreative {
  id: string;
  /** 图片地址（https） */
  image: string;
  /** 点击跳转（https，可空） */
  link: string;
  weight: number;
  enabled: boolean;
}

export interface AdSettings {
  enabled: boolean;
  /** 弹窗时机：进游戏前 / 一局结束后 */
  onEnterGame: boolean;
  onGameOver: boolean;
  /** 注册用户也看广告 */
  showToRegistered: boolean;
  /** 两次弹窗至少间隔多少秒 */
  minIntervalSec: number;
  /** 每人每天最多弹几次 */
  maxPerDay: number;
  /** 几秒后才能关 */
  closeAfterSec: number;
  /** 广告来源：自己的图片广告，或第三方广告代码（放在隔离的 iframe 里运行） */
  source: 'images' | 'code';
  creatives: AdCreative[];
  /** 第三方广告代码（HTML/JS），source = code 时用 */
  code: string;
}

/** 广告像素和服务端回传（埋点见 tracking.ts）。ID 都是公开的；回传用的密钥放在 Worker secret 里，不在这里。 */
export interface TrackingSettings {
  /** 总开关：关掉时大厅不加载任何像素，也不回传（自己的埋点统计照常） */
  enabled: boolean;
  /** Meta（Facebook/Instagram）像素 ID，纯数字 */
  metaPixelId: string;
  /** GA4 衡量 ID，例如 G-ABC123XYZ */
  ga4Id: string;
  /** Google Ads 转化 ID，例如 AW-123456789 */
  googleAdsId: string;
  /** Google Ads 转化标签：注册 / 兑换 Key / 玩满 3 局（在 Google Ads 建转化操作后拿到） */
  googleAdsSignupLabel: string;
  googleAdsRedeemLabel: string;
  googleAdsEngagedLabel: string;
  /** TikTok 像素代码，例如 C1ABCDEF2GHIJK3LMNOP */
  tiktokPixelId: string;
  /** 服务端回传（Meta CAPI / TikTok Events API / GA4 Measurement Protocol）。还要在 Worker 里设对应密钥 */
  serverSide: boolean;
  /** Meta 事件管理工具里的测试代码（TEST12345），填了回传事件只进“测试事件”页，联调用，上线清空 */
  metaTestCode: string;
  /** TikTok 测试事件代码，同上 */
  tiktokTestCode: string;
}

export const DEFAULTS = {
  bonus: { guestStart: 10_000, register: 20_000, perIpPerDay: 3 } as BonusSettings,
  ads: {
    enabled: false,
    onEnterGame: true,
    onGameOver: false,
    showToRegistered: false,
    minIntervalSec: 180,
    maxPerDay: 6,
    closeAfterSec: 5,
    source: 'images',
    creatives: [],
    code: '',
  } as AdSettings,
  tracking: {
    enabled: false,
    metaPixelId: '',
    ga4Id: '',
    googleAdsId: '',
    googleAdsSignupLabel: '',
    googleAdsRedeemLabel: '',
    googleAdsEngagedLabel: '',
    tiktokPixelId: '',
    serverSide: true,
    metaTestCode: '',
    tiktokTestCode: '',
  } as TrackingSettings,
};
export type SettingKey = keyof typeof DEFAULTS;
export const SETTING_KEYS = Object.keys(DEFAULTS) as SettingKey[];

export async function getSetting<K extends SettingKey>(
  db: D1Database,
  key: K,
): Promise<(typeof DEFAULTS)[K]> {
  const row = await db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .bind(key)
    .first<{ value: string }>();
  let stored: Record<string, unknown> = {};
  try {
    stored = row ? (JSON.parse(row.value) as Record<string, unknown>) : {};
  } catch {
    /* 坏数据按默认 */
  }
  return { ...DEFAULTS[key], ...stored } as (typeof DEFAULTS)[K];
}

const intIn = (v: unknown, name: string, min: number, max: number) => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)
    throw bad(`${name} must be an integer between ${min} and ${max}`);
  return v;
};
const boolOf = (v: unknown, name: string) => {
  if (typeof v !== 'boolean') throw bad(`${name} must be true or false`);
  return v;
};
const httpsUrl = (v: unknown, name: string, optional = false) => {
  if (optional && (v === '' || v === undefined || v === null)) return '';
  if (typeof v !== 'string' || v.length > 1000) throw bad(`${name} is invalid`);
  try {
    if (new URL(v).protocol === 'https:') return v;
  } catch {
    /* fallthrough */
  }
  throw bad(`${name} must be an https URL`);
};

/** 校验后台提交的设置，返回要存的完整对象。 */
export function parseSetting(key: SettingKey, v: unknown): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw bad('value must be an object');
  const o = { ...DEFAULTS[key], ...(v as Record<string, unknown>) } as Record<string, unknown>;
  if (key === 'bonus') {
    return {
      guestStart: intIn(o.guestStart, 'guestStart', 0, 10_000_000),
      register: intIn(o.register, 'register', 0, 10_000_000),
      perIpPerDay: intIn(o.perIpPerDay, 'perIpPerDay', 0, 10_000),
    };
  }
  if (key === 'tracking') {
    const id = (name: string, re: RegExp, hint: string) => {
      const x = typeof o[name] === 'string' ? (o[name] as string).trim() : o[name];
      if (x === '' || x === undefined || x === null) return '';
      if (typeof x !== 'string' || !re.test(x)) throw bad(`${name} looks wrong (${hint})`);
      return x;
    };
    return {
      enabled: boolOf(o.enabled, 'enabled'),
      metaPixelId: id('metaPixelId', /^\d{6,20}$/, 'digits only'),
      ga4Id: id('ga4Id', /^G-[A-Z0-9]{4,16}$/, 'like G-ABC123XYZ'),
      googleAdsId: id('googleAdsId', /^AW-\d{6,15}$/, 'like AW-123456789'),
      googleAdsSignupLabel: id('googleAdsSignupLabel', /^[A-Za-z0-9_-]{4,40}$/, 'conversion label'),
      googleAdsRedeemLabel: id('googleAdsRedeemLabel', /^[A-Za-z0-9_-]{4,40}$/, 'conversion label'),
      googleAdsEngagedLabel: id(
        'googleAdsEngagedLabel',
        /^[A-Za-z0-9_-]{4,40}$/,
        'conversion label',
      ),
      tiktokPixelId: id(
        'tiktokPixelId',
        /^[A-Z0-9]{10,30}$/,
        'pixel code, capital letters and digits',
      ),
      serverSide: boolOf(o.serverSide, 'serverSide'),
      metaTestCode: id('metaTestCode', /^[A-Za-z0-9]{3,30}$/, 'like TEST12345'),
      tiktokTestCode: id('tiktokTestCode', /^[A-Za-z0-9]{3,30}$/, 'like TEST12345'),
    };
  }
  const creatives = o.creatives;
  if (!Array.isArray(creatives) || creatives.length > 50)
    throw bad('creatives must be a list (max 50)');
  if (o.source !== 'images' && o.source !== 'code') throw bad('source must be images or code');
  if (typeof o.code !== 'string' || o.code.length > 20_000) throw bad('code is too long');
  return {
    enabled: boolOf(o.enabled, 'enabled'),
    onEnterGame: boolOf(o.onEnterGame, 'onEnterGame'),
    onGameOver: boolOf(o.onGameOver, 'onGameOver'),
    showToRegistered: boolOf(o.showToRegistered, 'showToRegistered'),
    minIntervalSec: intIn(o.minIntervalSec, 'minIntervalSec', 0, 86_400),
    maxPerDay: intIn(o.maxPerDay, 'maxPerDay', 0, 1000),
    closeAfterSec: intIn(o.closeAfterSec, 'closeAfterSec', 0, 60),
    source: o.source,
    code: o.code,
    creatives: creatives.map((c, i) => {
      const x = (c ?? {}) as Record<string, unknown>;
      return {
        id: typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x.id) ? x.id : `ad${i + 1}`,
        image: httpsUrl(x.image, `creatives[${i}].image`),
        link: httpsUrl(x.link, `creatives[${i}].link`, true),
        weight: intIn(x.weight ?? 1, `creatives[${i}].weight`, 1, 100),
        enabled: x.enabled === undefined ? true : boolOf(x.enabled, `creatives[${i}].enabled`),
      };
    }),
  };
}

export async function putSetting(db: D1Database, key: SettingKey, value: unknown, now: number) {
  const v = parseSetting(key, value);
  await db
    .prepare(
      `INSERT INTO app_settings (key, value, updated_at) VALUES (?1, ?2, ?3)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    )
    .bind(key, JSON.stringify(v), now)
    .run();
  return v;
}

/** 给大厅的广告配置：关掉时只回 enabled:false；只带启用的图片。 */
export async function publicAds(db: D1Database) {
  const a = await getSetting(db, 'ads');
  if (!a.enabled) return { enabled: false };
  return {
    ...a,
    creatives: a.source === 'images' ? a.creatives.filter((c) => c.enabled) : [],
    code: a.source === 'code' ? a.code : '',
  };
}

/** 给大厅的像素配置：关掉时只回 enabled:false，测试代码不下发。 */
export async function publicTracking(db: D1Database) {
  const t = await getSetting(db, 'tracking');
  if (!t.enabled) return { enabled: false as const };
  return {
    enabled: true as const,
    metaPixelId: t.metaPixelId,
    ga4Id: t.ga4Id,
    googleAdsId: t.googleAdsId,
    googleAdsSignupLabel: t.googleAdsSignupLabel,
    googleAdsRedeemLabel: t.googleAdsRedeemLabel,
    googleAdsEngagedLabel: t.googleAdsEngagedLabel,
    tiktokPixelId: t.tiktokPixelId,
  };
}
