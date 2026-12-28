import bg from '../../assets/bg/bg_jod.webp';
import atlas from '../../assets/jod.json';
import image from '../../assets/jod.webp';
import logo from '../../assets/logo.webp';
import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
import { LOGO } from '../../../_kit/src/levelmap';
import { makeBootScene } from '../../../_kit/src/scenes';

const audio = import.meta.glob<string>('../../assets/audio/*.{ogg,mp3}', {
  eager: true,
  query: '?url',
  import: 'default',
});

export const BootScene = makeBootScene({
  gameId: GAME_CONFIG.gameId,
  next: 'Menu',
  // 看广告换道具：每局送 1 个甜点盒（+5 步）
  freeKit: { extra_moves: 1 },
  preload(scene) {
    scene.load.atlas('jod', image, atlas as object);
    scene.load.image('bg_jod', bg);
    scene.load.image(LOGO, logo);
    queueAudio(scene, audio);
  },
});
