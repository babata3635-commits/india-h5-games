import bg from '../../assets/bg/bg_carrom.webp';
import board from '../../assets/bg/board.webp';
import atlas from '../../assets/carrom.json';
import image from '../../assets/carrom.webp';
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
  preload(scene) {
    scene.load.atlas('carrom', image, atlas as object);
    scene.load.image('bg_carrom', bg);
    scene.load.image(LOGO, logo);
    scene.load.image('board', board);
    queueAudio(scene, audio); // music.* 由 kit 延后在后台加载
  },
});
