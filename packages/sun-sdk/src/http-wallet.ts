import type { RoundRequest, RoundResponse, RoundView, WagerInfo } from '@khelo/sun-rounds';
import {
  WalletError,
  type PriceItem,
  type SpendRequest,
  type SpendResult,
  type WalletBackend,
  type WalletErrorCode,
  type WalletInfo,
} from './types';

export interface HttpWalletOptions {
  /** sun-api 地址，例如 https://sun-api.example.com（不含 /v1） */
  baseUrl: string;
  /** 设备 id，用于游客登录 */
  deviceId: string;
  /** 保存/读取 token；不传则只存在内存里 */
  tokenStore?: { get(): string | null; set(token: string): void };
  fetchImpl?: typeof fetch;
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
];

/** 钱包 API v1 客户端（见 docs/contracts/wallet-api.md）。 */
export class HttpWallet implements WalletBackend {
  private token: string | null;
  private userId: string | null = null;
  private fetchImpl: typeof fetch;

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
      if (!this.token) await this.login();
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
        this.token = null;
        // token 过期：重新游客登录后自动重试一次
        if (auth && !retried) return this.call<T>(method, path, body, auth, true);
        throw new WalletError('UNAUTHORIZED');
      }
      const code = (data.error ?? data.code) as WalletErrorCode | undefined;
      throw new WalletError(
        code && KNOWN_CODES.includes(code) ? code : 'UNKNOWN',
        String(data.message ?? res.status),
      );
    }
    return data as T;
  }

  async login() {
    const r = await this.call<{ token: string; userId: string }>(
      'POST',
      '/auth/guest',
      { deviceId: this.opts.deviceId },
      false,
    );
    this.token = r.token;
    this.userId = r.userId;
    this.opts.tokenStore?.set(r.token);
    return { userId: r.userId };
  }

  getUserId() {
    return this.userId;
  }

  getWallet() {
    return this.call<WalletInfo>('GET', '/wallet');
  }

  redeem(code: string) {
    return this.call<{ credited: number; balance: number }>('POST', '/keys/redeem', { code });
  }

  async getPrices(gameId: string) {
    const r = await this.call<{ items: PriceItem[] }>(
      'GET',
      `/prices?gameId=${encodeURIComponent(gameId)}`,
    );
    return r.items;
  }

  spend(req: SpendRequest) {
    return this.call<SpendResult>('POST', '/spend', req);
  }

  startSession(gameId: string) {
    return this.call<{ sessionId: string }>('POST', '/sessions/start', { gameId });
  }

  endSession(req: { sessionId: string; score: number; level: number; tickets: string[] }) {
    return this.call<{ ok: boolean }>('POST', '/sessions/end', req);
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
