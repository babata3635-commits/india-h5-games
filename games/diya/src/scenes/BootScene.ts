import bg from '../../assets/bg/bg_night.webp';
import atlas from '../../assets/diya.json';
import image from '../../assets/diya.webp';
import ghat from '../../assets/levels/ghat.webp';
import river from '../../assets/levels/river.webp';
import logo from '../../assets/logo.webp';
import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
import { ensureFx2Textures } from '../../../_kit/src/fx2';
import { LOGO, preloadLevelArt } from '../../../_kit/src/levelmap';
import { makeBootScene } from '../../../_kit/src/scenes';

const audio = import.meta.glob<string>('../../assets/audio/*.{ogg,mp3}', {
  eager: true,
  query: '?url',
  import: 'default',
});

export const BootScene = makeBootScene({
  gameId: GAME_CONFIG.gameId,
  next: 'Menu',
  create(scene) {
    ensureFx2Textures(scene);
  },
  preload(scene) {
    scene.load.atlas('diya', image, atlas as object);
    scene.load.image('bg_night', bg);
    scene.load.image('ghat', ghat);
    scene.load.image('river', river);
    scene.load.image(LOGO, logo);
    preloadLevelArt(scene);
    queueAudio(scene, audio);
  },
});
