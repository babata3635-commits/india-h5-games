import { GAME_CONFIG } from '../../game.config';
import { makeBootScene } from '../../../_kit/src/scenes';

/** 占位：还没有素材，只加载公共资源。 */
export const BootScene = makeBootScene({
  gameId: GAME_CONFIG.gameId,
  next: 'Game',
  preload() {
    // 正式素材（图集、背景、音效）接入时在这里排队加载
  },
});
