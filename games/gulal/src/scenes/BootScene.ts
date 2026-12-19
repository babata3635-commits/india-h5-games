import bg from '../../assets/bg/bg_holi.webp';
import atlas from '../../assets/gulal.json';
import image from '../../assets/gulal.webp';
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
    scene.load.atlas('gulal', image, atlas as object);
    scene.load.image('bg_holi', bg);
    queueAudio(scene, audio);
  },
});
