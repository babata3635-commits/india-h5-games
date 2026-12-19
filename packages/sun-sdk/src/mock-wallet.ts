import { LocalRounds, RoundError, type RoundRequest } from '@khelo/sun-rounds';
import { DEFAULT_PRICES, MOCK_INITIAL_BALANCE } from './default-prices';
import { randomId } from './protocol';
import {
  WalletError,
  findPrice,
  type PriceItem,
  type SpendRequest,
  type SpendResult,
  type WalletBackend,
  type WalletInfo,
} from './types';

export interface KVStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function memoryStorage(): KVStorage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
  };
}

interface MockState {
  userId: string;
  balance: number;
  stars: number;
  usedKeys: string[];
  orders: Record<string, SpendResult>;
}

export interface MockWalletOptions {
  storage?: KVStorage;
  storageKey?: string;
  initialBalance?: number;
  prices?: PriceItem[];
  /** 人为延迟（毫秒），用来模拟网络 */
  latencyMs?: number;
  now?: () => number;
}

/** 演示用的固定 Key（每个只能用一次）。 */
export const MOCK_DEMO_KEYS: Record<string, number> = {
  'DEMO-100K': 100_000,
  'DEMO-200K': 200_000,
};

/** 任意符合此格式的 Key 在 mock 模式下都按 100,000 Sun 兑换（每个只能用一次）。 */
export const MOCK_KEY_PATTERN = /^SUN-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

const MAX_FAILS = 5;
const FAIL_WINDOW_MS = 60_000;

/**
 * 本地假钱包：sun-api 上线前，大厅和游戏都用它。
 * 行为尽量贴近钱包 API v1：Key 只能用一次、spend 按 clientOrderId 幂等、余额不足报 INSUFFICIENT。
 */
export class MockWallet implements WalletBackend {
  private storage: KVStorage;
  private key: string;
  private prices: PriceItem[];
  private latency: number;
  private now: () => number;
  private fails: number[] = [];
  private initialBalance: number;

  constructor(opts: MockWalletOptions = {}) {
    this.storage = opts.storage ?? memoryStorage();
    this.key = opts.storageKey ?? 'sun-sdk:mock-wallet';
    this.prices = opts.prices ?? DEFAULT_PRICES;
    this.latency = opts.latencyMs ?? 0;
    this.now = opts.now ?? Date.now;
    this.initialBalance = opts.initialBalance ?? MOCK_INITIAL_BALANCE;
  }

  private load(): MockState {
    const raw = this.storage.getItem(this.key);
    if (raw) {
      try {
        return JSON.parse(raw) as MockState;
      } catch {
        /* 数据损坏就重建 */
      }
    }
    const state: MockState = {
      userId: randomId('mock-'),
      balance: this.initialBalance,
      stars: 0,
      usedKeys: [],
      orders: {},
    };
    this.save(state);
    return state;
  }

  private save(s: MockState) {
    this.storage.setItem(this.key, JSON.stringify(s));
  }

  private async delay() {
    if (this.latency > 0) await new Promise((r) => setTimeout(r, this.latency));
  }

  /** 仅 mock：直接设置余额（调试用）。 */
  setBalance(balance: number) {
    const s = this.load();
    s.balance = balance;
    this.save(s);
  }

  async login() {
    await this.delay();
    return { userId: this.load().userId };
  }

  async getWallet(): Promise<WalletInfo> {
    await this.delay();
    const s = this.load();
    return { balance: s.balance, stars: s.stars };
  }

  async redeem(rawCode: string) {
    await this.delay();
    const t = this.now();
    this.fails = this.fails.filter((f) => t - f < FAIL_WINDOW_MS);
    if (this.fails.length >= MAX_FAILS) throw new WalletError('RATE_LIMITED');

    const code = rawCode.trim().toUpperCase();
    const s = this.load();
    const amount = MOCK_DEMO_KEYS[code] ?? (MOCK_KEY_PATTERN.test(code) ? 100_000 : undefined);
    if (amount === undefined) {
      this.fails.push(t);
      throw new WalletError('KEY_INVALID');
    }
    if (s.usedKeys.includes(code)) {
      this.fails.push(t);
      throw new WalletError('KEY_USED');
    }
    s.usedKeys.push(code);
    s.balance += amount;
    this.save(s);
    return { credited: amount, balance: s.balance };
  }

  async getPrices(_gameId: string) {
    await this.delay();
    return this.prices.map((p) => ({ ...p }));
  }

  async spend(req: SpendRequest): Promise<SpendResult> {
    await this.delay();
    const s = this.load();
    const existing = s.orders[req.clientOrderId];
    if (existing) return { ...existing, balance: s.balance };

    const price = findPrice(this.prices, req.item, req.level);
    if (price === undefined) throw new WalletError('UNKNOWN', `no price for ${req.item}`);
    if (s.balance < price) throw new WalletError('INSUFFICIENT');

    s.balance -= price;
    const result: SpendResult = {
      orderId: randomId('ord-'),
      ticket: randomId('mock-ticket-'),
      balance: s.balance,
    };
    s.orders[req.clientOrderId] = result;
    this.save(s);
    return result;
  }

  async startSession(_gameId: string) {
    await this.delay();
    return { sessionId: randomId('sess-') };
  }

  async endSession(_req: { sessionId: string; score: number; level: number; tickets: string[] }) {
    await this.delay();
    return { ok: true };
  }

  private rounds?: LocalRounds;
  /** 竞猜对局：规则和服务端同一份（@khelo/sun-rounds），结果在本地随机。仅开发用。 */
  async round(req: RoundRequest) {
    await this.delay();
    this.rounds ??= new LocalRounds({
      storage: this.storage,
      storageKey: `${this.key}:rounds`,
      getBalance: () => this.load().balance,
      addBalance: (d) => {
        const s = this.load();
        if (s.balance + d < 0) throw new WalletError('INSUFFICIENT');
        s.balance += d;
        this.save(s);
        return s.balance;
      },
    });
    try {
      return await this.rounds.handle(req);
    } catch (e) {
      if (e instanceof RoundError)
        throw new WalletError(
          e.message === 'INSUFFICIENT'
            ? 'INSUFFICIENT'
            : e.code === 'ROUND_CONFLICT'
              ? 'ROUND_CONFLICT'
              : 'UNKNOWN',
          e.message,
        );
      throw e;
    }
  }
}
