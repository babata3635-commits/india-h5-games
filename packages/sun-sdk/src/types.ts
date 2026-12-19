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
export type SunItem = 'revive' | 'skip_level' | 'extra_moves' | 'hint' | 'reroll' | 'shield';

export const SUN_ITEMS: readonly SunItem[] = [
  'revive',
  'skip_level',
  'extra_moves',
  'hint',
  'reroll',
  'shield',
];

export interface PriceItem {
  item: SunItem;
  /** 没有 level 表示该道具的默认价格 */
  level?: number;
  price: number;
}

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
}

export interface WalletInfo {
  balance: number;
  stars: number;
  /** sun-api 返回的 VIP 状态（规则见 @khelo/sun-vip）；本地假钱包没有 */
  vip?: {
    level: number;
    spent: number;
    redeemBonusPct: number;
    /** 在线游戏产出 Sun 的加成（%）；旧服务端没有 */
    playBonusPct?: number;
    nextAt: number | null;
    progress: number;
  } | null;
}

export interface RedeemInfo {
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
  ) {
    super(message ?? code);
    this.name = 'WalletError';
  }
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
}

/** 根据道具和关卡查价格：先找同关卡的价格，再找默认价格。 */
export function findPrice(prices: PriceItem[], item: SunItem, level?: number): number | undefined {
  if (level !== undefined) {
    const exact = prices.find((p) => p.item === item && p.level === level);
    if (exact) return exact.price;
  }
  return prices.find((p) => p.item === item && p.level === undefined)?.price;
}
