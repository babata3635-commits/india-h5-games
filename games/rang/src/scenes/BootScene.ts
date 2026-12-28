import bg from '../../assets/bg/bg_holi.webp';
import atlas from '../../assets/rang.json';
import image from '../../assets/rang.webp';
import cabinet from '../../assets/levels/cabinet.webp';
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
    scene.load.atlas('rang', image, atlas as object);
    scene.load.image('bg_holi', bg);
    scene.load.image('cabinet', cabinet);
    scene.load.image(LOGO, logo);
    preloadLevelArt(scene);
    queueAudio(scene, audio);
  },
});
