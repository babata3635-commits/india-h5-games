import bg0 from '../../assets/bg/bg_board_0.webp';
import bg1 from '../../assets/bg/bg_board_1.webp';
import bg2 from '../../assets/bg/bg_board_2.webp';
import atlas from '../../assets/match3.json';
import image from '../../assets/match3.webp';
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
    scene.load.atlas('match3', image, atlas as object);
    [bg0, bg1, bg2].forEach((u, i) => scene.load.image(`bg_board_${i}`, u));
    queueAudio(scene, audio);
  },
});
