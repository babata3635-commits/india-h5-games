import bg from '../../assets/bg/bg_goti.webp';
import board from '../../assets/bg/board.webp';
import atlas from '../../assets/goti.json';
import image from '../../assets/goti.webp';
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
    scene.load.atlas('goti', image, atlas as object);
    scene.load.image('bg_goti', bg);
    scene.load.image(LOGO, logo);
    scene.load.image('board', board);
    queueAudio(scene, audio); // music.* 由 kit 延后在后台加载
  },
});
