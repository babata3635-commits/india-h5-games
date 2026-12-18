'use client';

import {
  HttpWallet,
  MockWallet,
  WalletError,
  type SpendPrompt,
  type WalletBackend,
  type WalletErrorCode,
} from '@khelo/sun-sdk';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { RedeemModal } from '@/components/RedeemModal';
import { SpendConfirmModal } from '@/components/SpendConfirmModal';

const API = process.env.NEXT_PUBLIC_SUN_API ?? '';

interface WalletCtx {
  /** 登录完成、余额已取到 */
  ready: boolean;
  userId: string | null;
  balance: number | null;
  /** 当前用的是浏览器本地的模拟钱包 */
  isMock: boolean;
  backend: WalletBackend | null;
  refresh(): Promise<void>;
  /** 打开 Key 兑换窗口；关闭时 resolve，true 表示至少兑换成功一次 */
  openRedeem(need?: SpendPrompt): Promise<boolean>;
  /** 统一扣费确认弹窗 */
  confirmSpend(prompt: SpendPrompt): Promise<boolean>;
  /** 有弹窗（兑换/确认）开着：游戏页据此暂停游戏 */
  modalOpen: boolean;
  /** SunHost 等外部扣费后同步余额 */
  setBalance(balance: number): void;
}

const Ctx = createContext<WalletCtx | null>(null);

function deviceId(): string {
  const KEY = 'khelo:device-id';
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

function createBackend(): WalletBackend {
  if (API) {
    return new HttpWallet({
      baseUrl: API,
      deviceId: deviceId(),
      tokenStore: {
        get: () => {
          try {
            return localStorage.getItem('khelo:token');
          } catch {
            return null;
          }
        },
        set: (t) => {
          try {
            localStorage.setItem('khelo:token', t);
          } catch {
            /* 忽略 */
          }
        },
      },
    });
  }
  let storage: Storage | undefined;
  try {
    localStorage.getItem('khelo:probe');
    storage = localStorage;
  } catch {
    storage = undefined;
  }
  return new MockWallet({ storage, storageKey: 'khelo:mock-wallet', latencyMs: 150 });
}

export type RedeemResult =
  { ok: true; credited: number; balance: number } | { ok: false; code: WalletErrorCode };

interface RedeemState {
  need?: SpendPrompt;
  resolve(redeemed: boolean): void;
}
interface ConfirmState {
  prompt: SpendPrompt;
  resolve(ok: boolean): void;
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const backendRef = useRef<WalletBackend | null>(null);
  const [backend, setBackend] = useState<WalletBackend | null>(null);
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [redeem, setRedeem] = useState<RedeemState | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  useEffect(() => {
    let cancelled = false;
    const b = (backendRef.current ??= createBackend());
    setBackend(b);
    (async () => {
      try {
        const { userId } = await b.login();
        const w = await b.getWallet();
        if (cancelled) return;
        setUserId(userId);
        setBalance(w.balance);
      } catch (e) {
        console.warn('[lobby] wallet login failed', e);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const refresh = useCallback(async () => {
    const b = backendRef.current;
    if (!b) return;
    try {
      setBalance((await b.getWallet()).balance);
    } catch (e) {
      console.warn('[lobby] wallet refresh failed', e);
    }
  }, []);

  const openRedeem = useCallback(
    (need?: SpendPrompt) =>
      new Promise<boolean>((resolve) => {
        setRedeem((prev) => {
          prev?.resolve(false);
          return { need, resolve };
        });
      }),
    [],
  );

  const confirmSpend = useCallback(
    (prompt: SpendPrompt) =>
      new Promise<boolean>((resolve) => {
        setConfirm((prev) => {
          prev?.resolve(false);
          return { prompt, resolve };
        });
      }),
    [],
  );

  const doRedeem = useCallback(async (code: string): Promise<RedeemResult> => {
    const b = backendRef.current;
    if (!b) return { ok: false, code: 'UNKNOWN' };
    try {
      const r = await b.redeem(code);
      setBalance(r.balance);
      return { ok: true, ...r };
    } catch (e) {
      return { ok: false, code: e instanceof WalletError ? e.code : 'UNKNOWN' };
    }
  }, []);

  const value = useMemo<WalletCtx>(
    () => ({
      ready,
      userId,
      balance,
      isMock: !API,
      backend,
      refresh,
      openRedeem,
      confirmSpend,
      modalOpen: !!redeem || !!confirm,
      setBalance,
    }),
    [ready, userId, balance, backend, refresh, openRedeem, confirmSpend, redeem, confirm],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      {confirm && (
        <SpendConfirmModal
          prompt={confirm.prompt}
          onClose={(ok) => {
            confirm.resolve(ok);
            setConfirm(null);
          }}
        />
      )}
      {redeem && (
        <RedeemModal
          need={redeem.need}
          isMock={!API}
          redeem={doRedeem}
          onClose={(redeemed) => {
            redeem.resolve(redeemed);
            setRedeem(null);
          }}
        />
      )}
    </Ctx.Provider>
  );
}

export function useWallet() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useWallet must be used inside WalletProvider');
  return v;
}
