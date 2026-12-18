import bg from '../../assets/bg/bg_gully.webp';
import atlas from '../../assets/cricket.json';
import image from '../../assets/cricket.webp';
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
    scene.load.atlas('cricket', image, atlas as object);
    scene.load.image('bg_gully', bg);
    queueAudio(scene, audio);
  },
});
