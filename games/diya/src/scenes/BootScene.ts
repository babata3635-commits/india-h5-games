import bg from '../../assets/bg/bg_night.webp';
import atlas from '../../assets/diya.json';
import image from '../../assets/diya.webp';
import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
import { ensureFx2Textures } from '../../../_kit/src/fx2';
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
    queueAudio(scene, audio);
  },
});
