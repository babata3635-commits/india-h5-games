import bg from '../../assets/bg/bg_rangoli.webp';
import atlas from '../../assets/blocks.json';
import image from '../../assets/blocks.webp';
import logo from '../../assets/logo.webp';
import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
import { ensureFx2Textures } from '../../../_kit/src/fx2';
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
  create(scene) {
    ensureFx2Textures(scene);
  },
  preload(scene) {
    scene.load.atlas('blocks', image, atlas as object);
    scene.load.image('bg_rangoli', bg);
    scene.load.image(LOGO, logo);
    queueAudio(scene, audio);
  },
});
