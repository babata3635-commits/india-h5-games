import bg from '../../assets/bg/bg_gaon.webp';
import grass from '../../assets/bg/grass.webp';
import near from '../../assets/bg/near.webp';
import atlas from '../../assets/gaon.json';
import image from '../../assets/gaon.webp';
import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
import { makeBootScene } from '../../../_kit/src/scenes';

const audio = import.meta.glob<string>('../../assets/audio/*.{ogg,mp3}', {
  eager: true,
  query: '?url',
  import: 'default',
});

export const BootScene = makeBootScene({
  gameId: GAME_CONFIG.gameId,
  next: 'Menu',
  preload(scene) {
    scene.load.atlas('gaon', image, atlas as object);
    scene.load.image('bg_gaon', bg);
    scene.load.image('gaon_grass', grass);
    scene.load.image('gaon_near', near);
    queueAudio(scene, audio);
  },
});
