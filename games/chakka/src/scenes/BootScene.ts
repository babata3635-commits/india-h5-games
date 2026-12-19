import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
import { makeBootScene } from '../../../_kit/src/scenes';

// 占位音效：暂时借用 Gully Sixes 的击球/欢呼音效，等本游戏的音频做好后换成 ../../assets/audio/*
const audio = import.meta.glob<string>('../../../cricket/assets/audio/*.{ogg,mp3}', {
  eager: true,
  query: '?url',
  import: 'default',
});

export const BootScene = makeBootScene({
  gameId: GAME_CONFIG.gameId,
  next: 'Menu',
  preload(scene) {
    queueAudio(scene, audio);
  },
});
