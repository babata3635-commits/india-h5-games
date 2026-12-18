/**
 * 每款游戏只需要改这里：gameId 必须和大厅目录（apps/lobby/data/games.ts）里的 sdkGameId 一致。
 */
export const GAME_CONFIG = {
  gameId: 'sun-runner-demo',
  title: 'Sun Runner',
  /** 设计分辨率：竖屏和横屏各一套，启动时按屏幕方向选 */
  portrait: { width: 720, height: 1280 },
  landscape: { width: 1280, height: 720 },
} as const;
