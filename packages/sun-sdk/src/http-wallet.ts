import type { RoundRequest, RoundResponse, RoundView, WagerInfo } from '@khelo/sun-rounds';
import {
  WalletError,
  type ItemAdsInfo,
  type PriceItem,
  type SpendRequest,
  type SunItem,
  type SpendResult,
  type WalletBackend,
  type WalletErrorCode,
  type PartyTicket,
  type RedeemInfo,
  type WalletInfo,
  type EndPlayRequest,
  type EndPlayResult,
  type RefundPlayResult,
  type StartPlayRequest,
  type StartPlayResult,
} from './types';

export interface HttpWalletOptions {
  /** sun-api 地址，例如 https://sun-api.example.com（不含 /v1） */
  baseUrl: string;
  /** 设备 id，用于游客登录 */
  deviceId: string;
  /** 保存/读取 token；不传则只存在内存里 */
  tokenStore?: { get(): string | null; set(token: string): void };
  fetchImpl?: typeof fetch;
  /**
   * token 被服务端拒绝（401）时先调用它，再游客登录重试。
   * 大厅用它处理"注册账号被登出/注销"：清掉账号状态，回到游客。
   */
  onUnauthorized?: (token: string | null) => void;
}

const KNOWN_CODES: WalletErrorCode[] = [
  'KEY_INVALID',
  'KEY_USED',
  'RATE_LIMITED',
  'INSUFFICIENT',
  'DAILY_LIMIT',
  'ROUND_CONFLICT',
  'WAGER_DISABLED',
  'WAGER_FUNDS',
  'WAGER_REGION',
  'ACCOUNT_BANNED',
];

/** 钱包 API v1 客户端（见 docs/contracts/wallet-api.md）。 */
export class HttpWallet implements WalletBackend {
  private token: string | null;
  private userId: string | null = null;
  private fetchImpl: typeof fetch;
  /** 正在进行的游客登录：首屏好几个请求同时发现没有 token 时共用这一次，不各自登录一遍 */
  private guestInflight: Promise<{ userId: string }> | null = null;
  /** setToken 之后变化：登录中途换了账号，游客登录的结果就不要再覆盖新 token */
  private tokenGen = 0;

  constructor(private opts: HttpWalletOptions) {
    this.token = opts.tokenStore?.get() ?? null;
    this.fetchImpl = opts.fetchImpl ?? fetch.bind(globalThis);
  }

  private async call<T>(
    method: string,
    path: string,
    body?: unknown,
    auth = true,
    retried = false,
  ): Promise<T> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (auth) {
      if (!this.token) await this.guestLogin();
      headers.authorization = `Bearer ${this.token}`;
    }
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.opts.baseUrl.replace(/\/$/, '')}/v1${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (e) {
      throw new WalletError('NETWORK', String(e));
    }
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      if (res.status === 401) {
        const rejected = this.token;
        this.token = null;
        this.userId = null;
        if (auth) this.opts.onUnauthorized?.(rejected);
        // token 过期：重新游客登录后自动重试一次
        if (auth && !retried) return this.call<T>(method, path, body, auth, true);
        throw new WalletError('UNAUTHORIZED');
      }
      const code = (data.error ?? data.code) as WalletErrorCode | undefined;
      throw new WalletError(
        code && KNOWN_CODES.includes(code) ? code : 'UNKNOWN',
        String(data.message ?? res.status),
        data,
      );
    }
    return data as T;
  }

  /**
   * 登录。已经有 token（游客 v1 或注册账号 v2）时直接用，不再发请求，
   * 否则进游戏时会把注册账号顶成游客。没有 token 时游客登录。
   */
  async login() {
    const known = this.token ?? this.opts.tokenStore?.get() ?? null;
    const uid = known ? HttpWallet.userIdOf(known) : null;
    if (known && uid) {
      this.token = known;
      this.userId = uid;
      return { userId: uid };
    }
    return this.guestLogin();
  }

  /** 从 token 里读出 userId（v1.<userId>.… / v2.<userId>.…）；不校验签名，只用于显示。 */
  static userIdOf(token: string): string | null {
    const p = token.split('.');
    return (p[0] === 'v1' && p.length === 4) || (p[0] === 'v2' && p.length === 5) ? p[1]! : null;
  }

  /** 换一个 token（大厅登录/登出注册账号后调用）。传 null 表示下次请求时重新游客登录。 */
  setToken(token: string | null) {
    this.tokenGen++;
    this.guestInflight = null;
    this.token = token;
    this.userId = token ? HttpWallet.userIdOf(token) : null;
    if (token) this.opts.tokenStore?.set(token);
  }

  private guestLogin(): Promise<{ userId: string }> {
    this.guestInflight ??= (async () => {
      const gen = this.tokenGen;
      try {
        const r = await this.call<{ token: string; userId: string }>(
          'POST',
          '/auth/guest',
          { deviceId: this.opts.deviceId },
          false,
        );
        if (gen !== this.tokenGen && this.token) return { userId: this.userId ?? r.userId };
        this.token = r.token;
        this.userId = r.userId;
        this.opts.tokenStore?.set(r.token);
        return { userId: r.userId };
      } finally {
        if (gen === this.tokenGen) this.guestInflight = null;
      }
    })();
    return this.guestInflight;
  }

  getUserId() {
    return this.userId;
  }

  getWallet() {
    return this.call<WalletInfo>('GET', '/wallet');
  }

  redeem(code: string) {
    return this.call<RedeemInfo>('POST', '/keys/redeem', { code });
  }

  async getPrices(gameId: string) {
    const r = await this.call<{ items: PriceItem[] }>(
      'GET',
      `/prices?gameId=${encodeURIComponent(gameId)}`,
    );
    return r.items;
  }

  /** 看广告换道具（docs/contracts/item-ads.md）：没开返回 null。旧服务端没有这个接口，也当没开。 */
  async itemAds(gameId: string): Promise<ItemAdsInfo | null> {
    const r = await this.call<{
      on: boolean;
      items?: SunItem[];
      perRun?: number;
      adOnly?: SunItem[];
      sunPerRun?: number;
    }>('GET', `/item-ads?gameId=${encodeURIComponent(gameId)}`);
    if (!r.on || !r.items?.length) return null;
    return {
      items: r.items,
      perRun: r.perRun ?? 3,
      ...(r.adOnly ? { adOnly: r.adOnly } : {}),
      ...(r.sunPerRun === undefined ? {} : { sunPerRun: r.sunPerRun }),
    };
  }

  spend(req: SpendRequest) {
    return this.call<SpendResult>('POST', '/spend', req);
  }

  startSession(gameId: string) {
    return this.call<{ sessionId: string }>('POST', '/sessions/start', { gameId });
  }

  endSession(req: { sessionId: string; score: number; level: number; tickets: string[] }) {
    return this.call<{ ok: boolean; sunEarned?: number }>('POST', '/sessions/end', req);
  }

  startPlay(req: StartPlayRequest) {
    return this.call<StartPlayResult>('POST', '/play/start', req);
  }

  endPlay(req: EndPlayRequest) {
    return this.call<EndPlayResult>('POST', '/play/end', req);
  }

  refundPlay(playId: string) {
    return this.call<RefundPlayResult>('POST', '/play/refund', { playId });
  }

  /** 每日登录奖励（只给注册账号） */
  claimDaily() {
    return this.call<{
      granted: boolean;
      amount?: number;
      balance?: number;
      reason?: string;
      nextAt: number;
    }>('POST', '/daily/claim', {});
  }

  /** 好友房间入场券（POST /v1/party/ticket） */
  async partyTicket(): Promise<PartyTicket> {
    const r = await this.call<Omit<PartyTicket, 'api'>>('POST', '/party/ticket', {});
    return { ...r, api: this.opts.baseUrl.replace(/\/$/, '') };
  }

  async round(req: RoundRequest): Promise<RoundResponse> {
    const q = `gameId=${encodeURIComponent(req.gameId)}`;
    switch (req.op) {
      case 'config':
        return {
          op: 'config',
          ...(await this.call<{ info: WagerInfo }>('GET', `/rounds/config?${q}`)),
        };
      case 'current':
        return {
          op: 'current',
          ...(await this.call<{ round: RoundView | null }>('GET', `/rounds/current?${q}`)),
        };
      case 'start': {
        const { gameId, clientRoundId, params } = req;
        const r = await this.call<{ round: RoundView }>('POST', '/rounds/start', {
          gameId,
          clientRoundId,
          params,
        });
        return { op: 'start', round: r.round };
      }
      case 'act': {
        const { gameId, roundId, actionId, seq, action } = req;
        const r = await this.call<{ round: RoundView }>('POST', '/rounds/act', {
          gameId,
          roundId,
          actionId,
          seq,
          action,
        });
        return { op: 'act', round: r.round };
      }
    }
  }
}
