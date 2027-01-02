import type { RoundRequest, RoundResponse } from '@khelo/sun-rounds';

export type {
  RoundRequest,
  RoundResponse,
  RoundView,
  WagerInfo,
  WagerConfig,
  HiloView,
  HiloState,
  RallyView,
  MinesView,
  MinesState,
  DropView,
  DropState,
  DropBall,
  DropRisk,
  RallyState,
  RallyBet,
  RallyBetKind,
} from '@khelo/sun-rounds';

/** 可消耗的道具，与钱包 API v1 一致。 */
/** unlock：看一次广告永久解锁游戏里的东西（比如 Jugaad Jet 的 Garuda 战机），只能看广告，不能花 Sun。 */
export type SunItem =
  'revive' | 'skip_level' | 'extra_moves' | 'hint' | 'reroll' | 'shield' | 'unlock';

export const SUN_ITEMS: readonly SunItem[] = [
  'revive',
  'skip_level',
  'extra_moves',
  'hint',
  'reroll',
  'shield',
  'unlock',
];

export interface PriceItem {
  item: SunItem;
  /** 没有 level 表示该道具的默认价格 */
  level?: number;
  price: number;
}

/**
 * 看广告换道具（docs/contracts/item-ads.md）。大厅给这个游戏开了这个玩法时，init 里带给游戏。
 * items 里的道具：每局先用送的，再可以花 Sun 买 sunPerRun 次，之后 requestSpend() 只能看视频，看完才算成功。
 */
export interface ItemAdsInfo {
  /** 能看广告拿的道具；不在里面的照旧花 Sun */
  items: SunItem[];
  /** 其中只能看广告、完全不能花 Sun 的（跳关） */
  adOnly?: SunItem[];
  /** 每局每种道具最多花 Sun 买几次；不给 = 0（只能看广告） */
  sunPerRun?: number;
  /** 每局最多看几次 */
  perRun: number;
}

/** 同一个道具花 Sun 和看视频各给几个（游戏报的，只用来在选择框里标出来，发多少由游戏自己算） */
export interface SpendGives {
  sun: number;
  ad: number;
}

/** 大厅放广告时拿到的请求 */
export interface ItemAdRequest {
  gameId: string;
  item: SunItem;
  level?: number;
  /** 正在进行的这一局（收过开局费的才有）：服务端按它限每局次数 */
  playId?: string;
}

/** ok = 看完了（或视频放不出来、按兜底规则白送）；limit = 今天 / 这一局的次数用完了 */
export type ItemAdOutcome = 'ok' | 'cancelled' | 'limit' | 'error';

export interface SpendRequest {
  gameId: string;
  item: SunItem;
  level?: number;
  clientOrderId: string;
}

export interface SpendResult {
  orderId: string;
  ticket: string;
  balance: number;
  /** 这次花 Sun 得的经验（经营核心 v2）；旧服务端、本地钱包没有 */
  xp?: XpInfo;
}

// ---------- 经营核心 v2：阳光桶、开局费、经验（docs/contracts/economy-v2.md） ----------

/** 阳光桶：自动恢复、有上限，只能付开局费。前端用 serverNow + perMin 自己走秒。 */
export interface BucketInfo {
  amount: number;
  cap: number;
  perMin: number;
  /** 预计装满的时间（ms）；已满为 null */
  fullAt: number | null;
  serverNow: number;
}

export interface PlayFeeInfo {
  /** 每开一局收多少 Sun */
  fee: number;
  /** 还剩几局免费 */
  freeLeft: number;
  refundSec?: number;
}

export interface XpInfo {
  earned: number;
  total: number;
  level: number;
  leveledUp: boolean;
  parts?: { finish: number; record: number; firstOfDay: number };
}

export interface StartPlayRequest {
  gameId: string;
  clientPlayId: string;
  level?: number;
  /** 好友房间码：好友对战不收开局费、不给经验（服务端核对） */
  party?: string;
}

export interface StartPlayResult {
  playId: string;
  /** 本局实际收的；免费局、好友对战为 0 */
  fee: number;
  free: boolean;
  party?: boolean;
  fromBucket: number;
  fromWallet: number;
  balance: number;
  bucket: BucketInfo;
  freeLeft: number;
  refundUntil: number;
  xp: XpInfo;
}

export interface EndPlayRequest {
  playId: string;
  score: number;
  level: number;
  cleared?: boolean;
  /** 获胜用时（毫秒），比最快用时的游戏才有 */
  timeMs?: number;
}

export interface EndPlayResult {
  ok: boolean;
  /** time：最快用时（毫秒），没有成绩时为 null 或不带 */
  best: { score: number; level: number; time?: number | null; newBest: boolean };
  xp: XpInfo;
}

export interface RefundPlayResult {
  refunded: boolean;
  balance: number;
  bucket: BucketInfo;
  freeLeft: number;
}

export interface WalletInfo {
  balance: number;
  stars: number;
  /** sun-api 返回的 VIP 状态（规则见 @khelo/sun-vip）；本地假钱包没有 */
  vip?: {
    level: number;
    /** 已废弃（恒为 0）：等级改按经验值 xp */
    spent: number;
    redeemBonusPct: number;
    /** 已取消，恒为 0 */
    playBonusPct?: number;
    nextAt: number | null;
    progress: number;
    /** 军衔（经营核心 v2）：key 见 @khelo/sun-vip 的 RANKS */
    key?: string;
    xp?: number;
    bucketCap?: number;
  } | null;
  /** 经营核心 v2；旧服务端、本地钱包没有 */
  bucket?: BucketInfo;
  play?: PlayFeeInfo;
  daily?: { amount: number; claimable: boolean; nextAt: number };
}

export interface RedeemInfo {
  /** 这次兑换的编号（埋点去重用）；旧服务端没有这个字段 */
  redemptionId?: string;
  credited: number;
  /** VIP 加赠（已算进 balance）；旧服务端没有这个字段 */
  vipBonus?: number;
  vipLevel?: number;
  balance: number;
}

export type WalletErrorCode =
  | 'KEY_INVALID'
  | 'KEY_USED'
  | 'RATE_LIMITED'
  | 'INSUFFICIENT'
  | 'DAILY_LIMIT'
  | 'ROUND_CONFLICT'
  | 'WAGER_DISABLED'
  | 'WAGER_FUNDS'
  | 'WAGER_REGION'
  /** 账号被禁用或拉黑（只读） */
  | 'ACCOUNT_BANNED'
  | 'UNAUTHORIZED'
  | 'NETWORK'
  | 'UNKNOWN';

export class WalletError extends Error {
  constructor(
    public readonly code: WalletErrorCode,
    message?: string,
    /** 服务端错误响应里的其他字段（例如 INSUFFICIENT 带的 fee / bucket / balance / nextPlayAt） */
    public readonly details?: Record<string, unknown>,
  ) {
    super(message ?? code);
    this.name = 'WalletError';
  }
}

/**
 * 好友房间的入场券（见 docs/contracts/party-protocol.md）。大厅用登录 token 向 sun-api 换来，
 * 交给游戏；游戏凭它建房、连 WebSocket。15 分钟过期，过期了再要一张。
 */
export interface PartyTicket {
  ticket: string;
  expiresAt: number;
  /** 8 位公开玩家 ID */
  playerId: string;
  name: string;
  /** sun-api 地址（不含 /v1），游戏直接连它 */
  api: string;
}

/** 游戏请大厅弹出分享面板。kind=room：邀请进房间；score：晒分数。 */
export interface ShareRequest {
  kind: 'room' | 'score';
  /** room：房间码 */
  room?: string;
  score?: number;
  /** 分数卡上的小字，例如 "2 min battle · 1st of 3" */
  detail?: string;
}

/**
 * 大厅使用的钱包后端。MockWallet（本地假钱包）和 HttpWallet（sun-api）都实现它。
 * 方法与 docs/contracts/wallet-api.md 一一对应。
 */
export interface WalletBackend {
  login(): Promise<{ userId: string }>;
  getWallet(): Promise<WalletInfo>;
  redeem(code: string): Promise<RedeemInfo>;
  getPrices(gameId: string): Promise<PriceItem[]>;
  spend(req: SpendRequest): Promise<SpendResult>;
  startSession(gameId: string): Promise<{ sessionId: string }>;
  endSession(req: { sessionId: string; score: number; level: number; tickets: string[] }): Promise<{
    ok: boolean;
    /** 本局发的在线 Sun（已按 VIP 加成）；旧服务端没有 */ sunEarned?: number;
  }>;
  /**
   * 竞猜类游戏的对局（开局/走一步/查当前局/查配置）。结果由后端产生。
   * 不支持竞猜的后端可以不实现。见 docs/contracts/wallet-api.md「竞猜对局」。
   */
  round?(req: RoundRequest): Promise<RoundResponse>;
  /** 好友房间入场券。不支持（本地钱包）的后端不实现，游戏里“好友对战”会提示需要联网。 */
  partyTicket?(): Promise<PartyTicket>;
  /**
   * 开局费（经营核心 v2）：开一局 / 结束一局 / 开局后短时间内退还。
   * 不实现的后端（本地钱包）= 不收开局费。
   */
  startPlay?(req: StartPlayRequest): Promise<StartPlayResult>;
  /** 看广告换道具：这个游戏开没开、哪些道具走广告。没开返回 null；不实现 = 没开。 */
  itemAds?(gameId: string): Promise<ItemAdsInfo | null>;
  endPlay?(req: EndPlayRequest): Promise<EndPlayResult>;
  refundPlay?(playId: string): Promise<RefundPlayResult>;
}

/** 根据道具和关卡查价格：先找同关卡的价格，再找默认价格。 */
export function findPrice(prices: PriceItem[], item: SunItem, level?: number): number | undefined {
  if (level !== undefined) {
    const exact = prices.find((p) => p.item === item && p.level === level);
    if (exact) return exact.price;
  }
  return prices.find((p) => p.item === item && p.level === undefined)?.price;
}
