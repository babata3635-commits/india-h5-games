import { SunSDK, type InitInfo } from '@khelo/sun-sdk';
import { GAME_CONFIG } from '../../game.config';

/**
 * 游戏对 SDK 的薄封装：保证 init 只调一次，SDK 不可用时游戏仍然能玩（只是不能花 Sun）。
 */
let info: InitInfo | null = null;
let ready: Promise<InitInfo | null> | null = null;

export function initSdk(): Promise<InitInfo | null> {
  ready ??= SunSDK.init({ gameId: GAME_CONFIG.gameId }).then(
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
