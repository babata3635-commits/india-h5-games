import { SunSDK, type InitInfo, type SunItem } from '@khelo/sun-sdk';
import { setLang } from './i18n';

/**
 * 游戏对 SDK 的薄封装：init 只调一次；SDK 不可用时游戏仍然能玩（只是不能花 Sun）。
 * 游戏只报 item / level，价格和确认弹窗都由大厅/服务端负责。
 */
let info: InitInfo | null = null;
let ready: Promise<InitInfo | null> | null = null;

SunSDK.onLang(setLang);

export function initSdk(gameId: string): Promise<InitInfo | null> {
  ready ??= SunSDK.init({
    gameId,
    // 生产包不进 mock：不在大厅里打开时没有钱包，游戏照常能玩，只是不显示花 Sun 的按钮
    allowMock: import.meta.env.DEV || import.meta.env.VITE_SUN_MOCK === '1',
  }).then(
    (i) => (info = i),
    (e) => {
      console.warn('[game] SunSDK init failed, Sun spending disabled', e);
      return null;
    },
  );
  return ready;
}

export function sdkReady() {
  return info !== null;
}

/** 用来在按钮上显示的参考价格（真实扣费以服务端为准）。 */
export function priceOf(item: SunItem, level?: number): number | undefined {
  return info ? SunSDK.getPrice(item, level) : undefined;
}

export type SpendOutcome = 'ok' | 'cancelled' | 'insufficient' | 'error';

export async function spend(item: SunItem, level?: number): Promise<SpendOutcome> {
  if (!info) return 'error';
  const r = await SunSDK.requestSpend(item, { level });
  return r.ok ? 'ok' : r.reason;
}

export { SunSDK };
export type { SunItem };
