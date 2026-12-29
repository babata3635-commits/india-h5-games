import bg from '../../assets/bg/bg_kancha.webp';
import menuBg from '../../assets/bg/bg_kancha_menu.webp';
import atlas from '../../assets/kancha.json';
import image from '../../assets/kancha.webp';
import logo from '../../assets/logo.webp';
import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
import { nextScene } from '../../../_kit/src/autostart';
import { LOGO } from '../../../_kit/src/levelmap';
import { makeBootScene } from '../../../_kit/src/scenes';
import { MAX_STAGE } from '../logic/stage';

const audio = import.meta.glob<string>('../../assets/audio/*.{ogg,mp3}', {
  eager: true,
  query: '?url',
  import: 'default',
});

export const BootScene = makeBootScene({
  gameId: GAME_CONFIG.gameId,
  // 从广告进来、还没过第 1 关的新玩家：跳过菜单直接开打
  next: nextScene(GAME_CONFIG.gameId, MAX_STAGE),
  preload(scene) {
    scene.load.atlas('kancha', image, atlas as object);
    scene.load.image('bg_kancha', bg);
    scene.load.image('bg_kancha_menu', menuBg);
    scene.load.image(LOGO, logo);
    queueAudio(scene, audio);
  },
});
