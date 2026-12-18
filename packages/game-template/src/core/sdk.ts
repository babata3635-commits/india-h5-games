import { SunSDK, type InitInfo } from '@khelo/sun-sdk';
import { GAME_CONFIG } from '../../game.config';
import { setLang } from './i18n';

/**
 * 游戏对 SDK 的薄封装：保证 init 只调一次，SDK 不可用时游戏仍然能玩（只是不能花 Sun）。
 */
let info: InitInfo | null = null;
let ready: Promise<InitInfo | null> | null = null;

// 玩家在大厅切换语言：下一个场景开始生效
SunSDK.onLang(setLang);

export function initSdk(): Promise<InitInfo | null> {
  ready ??= SunSDK.init({
    gameId: GAME_CONFIG.gameId,
    // 模拟钱包只在开发时可用；正式包里没有大厅就不能花 Sun（游戏照常能玩）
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

export function sdkInfo() {
  return info;
}

export { SunSDK };
