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

/**
 * 人气展示（用户 12-21 要求「让站点看起来热闹」）：大厅按这里的范围显示在线人数、
 * 每款自研游戏「正在玩」人数和首页动态滚动条。数字在大厅按印度时间和分钟算出来（不写库），
 * 不碰账本、余额、排行榜（排行榜按名次发奖励 Key，必须是真实数据）。默认关。
 */
export interface HypeSettings {
  enabled: boolean;
  /** 全站在线人数：凌晨接近下限，晚上 9 点左右接近上限 */
  onlineMin: number;
  onlineMax: number;
  /** 自研游戏卡片上显示「N 人在玩」（按在线人数分到各游戏） */
  perGame: boolean;
  /** 首页动态滚动条（某某刚通过第几关、升到 VIP 几），不含竞猜输赢 */
  ticker: boolean;
  /** 排行榜人气（单独开关，不受 enabled 影响）：在消耗榜前八里混入虚拟玩家，只展示，不领奖 */
  leaderboard: boolean;
  /** 虚拟玩家人数（1–8） */
  leaderboardBots: number;
  /** 日榜第一名的虚拟消耗（周期结束时大约到这个数），周榜 ×4 */
  leaderboardTopDay: number;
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
  hype: {
    enabled: false,
    onlineMin: 800,
    onlineMax: 3_000,
    perGame: true,
    ticker: true,
    leaderboard: false,
    leaderboardBots: 5,
    leaderboardTopDay: 800_000,
  } as HypeSettings,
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
  if (key === 'hype') {
    const onlineMin = intIn(o.onlineMin, 'onlineMin', 0, 10_000_000);
    const onlineMax = intIn(o.onlineMax, 'onlineMax', 0, 10_000_000);
    if (onlineMax < onlineMin) throw bad('onlineMax must be ≥ onlineMin');
    return {
      enabled: boolOf(o.enabled, 'enabled'),
      onlineMin,
      onlineMax,
      perGame: boolOf(o.perGame, 'perGame'),
      ticker: boolOf(o.ticker, 'ticker'),
      leaderboard: boolOf(o.leaderboard, 'leaderboard'),
      leaderboardBots: intIn(o.leaderboardBots, 'leaderboardBots', 1, 8),
      leaderboardTopDay: intIn(o.leaderboardTopDay, 'leaderboardTopDay', 1000, 1_000_000_000),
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

/** 给大厅的人气展示配置：关掉时只回 enabled:false。 */
export async function publicHype(db: D1Database) {
  const h = await getSetting(db, 'hype');
  if (!h.enabled) return { enabled: false };
  return {
    enabled: true,
    onlineMin: h.onlineMin,
    onlineMax: h.onlineMax,
    perGame: h.perGame,
    ticker: h.ticker,
  };
}
