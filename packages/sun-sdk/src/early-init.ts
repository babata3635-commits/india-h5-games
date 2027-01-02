// 把 sun-api 的原始返回拼成游戏要的 init 结果。
// 大厅给广告访客用的"先加载游戏"脚本（apps/lobby/lite/entry.ts）在大厅自己的脚本还没下载时，
// 就用页面打开时抢跑拿到的登录、余额、价格、开局统计（HttpWalletOptions.early）先回答游戏的 init，
// 游戏不用等大厅。拼法必须和 SunHost.onInit 经 HttpWallet 得到的一样，所以放在 SDK 里、HttpWallet 也用同一份。
import type { InitResult } from './protocol';
import type { ItemAdsInfo, PlayFeeInfo, PriceItem, SunItem } from './types';

/** 从 token 里读出 userId（v1.<userId>.… 四段 / v2.<userId>.… 五段）；不校验签名，只用于显示。 */
export function tokenUserId(token: string): string | null {
  const p = token.split('.');
  return (p[0] === 'v1' && p.length === 4) || (p[0] === 'v2' && p.length === 5) ? p[1]! : null;
}

/** GET /v1/item-ads 的原始返回 */
export interface ItemAdsReply {
  on: boolean;
  items?: SunItem[];
  perRun?: number;
  adOnly?: SunItem[];
  sunPerRun?: number;
}
/** 没开、或者没有走广告的道具：null */
export function itemAdsOf(r: ItemAdsReply): ItemAdsInfo | null {
  if (!r.on || !r.items?.length) return null;
  return {
    items: r.items,
    perRun: r.perRun ?? 3,
    ...(r.adOnly ? { adOnly: r.adOnly } : {}),
    ...(r.sunPerRun === undefined ? {} : { sunPerRun: r.sunPerRun }),
  };
}

/** 抢跑请求的键（和 apps/lobby/lib/early-boot.ts 发的一致，HttpWallet.fromEarly 用同样的格式找） */
export function earlyKeys(gameId: string) {
  const g = encodeURIComponent(gameId);
  return {
    wallet: 'GET /wallet',
    prices: `GET /prices?gameId=${g}`,
    itemAds: `GET /item-ads?gameId=${g}`,
    session: `POST /sessions/start ${JSON.stringify({ gameId })}`,
  };
}

const obj = (v: unknown): Record<string, unknown> | null =>
  typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;

/**
 * 登录、余额、价格都拿到了才有结果，缺一样返回 null（调用方改为等大厅照常回答）。
 * 看广告换道具、开局统计拿不到不挡：和 SunHost 一样当没开 / 空的 sessionId。
 */
export function earlyInitResult(
  token: string | null,
  wallet: unknown,
  prices: unknown,
  itemAds: unknown,
  session: unknown,
): InitResult | null {
  const userId = token ? tokenUserId(token) : null;
  const w = obj(wallet);
  const items = obj(prices)?.items;
  if (!userId || !w || typeof w.balance !== 'number' || !Array.isArray(items)) return null;
  const a = obj(itemAds);
  const ads = a ? itemAdsOf(a as unknown as ItemAdsReply) : null;
  const sessionId = obj(session)?.sessionId;
  return {
    userId,
    balance: w.balance,
    prices: items as PriceItem[],
    sessionId: typeof sessionId === 'string' ? sessionId : '',
    ...(w.play ? { play: w.play as PlayFeeInfo } : {}),
    ...(ads ? { ads } : {}),
  };
}
