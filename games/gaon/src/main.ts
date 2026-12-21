/**
 * 占位入口：场景（Phaser）由画面组接入，逻辑核心在 src/logic/。
 * 接入时照 games/jod/src/main.ts 的写法调用 startGame。
 */
import { GAME_CONFIG } from '../game.config';

document.title = GAME_CONFIG.title;
