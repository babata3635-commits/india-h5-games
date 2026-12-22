import bgBoard from '../../assets/bg/bg_board.webp';
import atlas from '../../assets/shaadi.json';
import image from '../../assets/shaadi.webp';
import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
import { ensureFx2Textures } from '../../../_kit/src/fx2';
import { makeBootScene } from '../../../_kit/src/scenes';
import { game } from '../state';
import { queueChapter } from './assets';

const audio = import.meta.glob<string>('../../assets/audio/*.{ogg,mp3}', {
  eager: true,
  query: '?url',
  import: 'default',
});

export const BootScene = makeBootScene({
  gameId: GAME_CONFIG.gameId,
  next: 'Menu',
  // fx2 只在用它的新游戏里引入，老游戏的包不带它
  create(scene) {
    ensureFx2Textures(scene);
  },
  preload(scene) {
    scene.load.atlas('shaadi', image, atlas as object);
    scene.load.image('bg_board', bgBoard);
    queueAudio(scene, audio);
    // 首屏就是当前这一章的场景：跟着一起加载，其余章节进场景时再懒加载
    queueChapter(scene, game().story.chapter);
  },
});
