import atlas from '../../assets/bhoot.json';
import image from '../../assets/bhoot.webp';
import uiAtlas from '../../assets/bhoot_ui.json';
import uiImage from '../../assets/bhoot_ui.webp';
import logo from '../../assets/logo.webp';
import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
import { ensureFx2Textures } from '../../../_kit/src/fx2';
import { LOGO } from '../../../_kit/src/levelmap';
import { makeBootScene } from '../../../_kit/src/scenes';

const bgs = import.meta.glob<string>('../../assets/bg/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
const audio = import.meta.glob<string>('../../assets/audio/*.{ogg,mp3}', {
  eager: true,
  query: '?url',
  import: 'default',
});

export const BootScene = makeBootScene({
  gameId: GAME_CONFIG.gameId,
  next: 'Menu',
  preload(scene) {
    scene.load.atlas('bhoot', image, atlas as object);
    scene.load.image(LOGO, logo);
    scene.load.atlas('bhoot_ui', uiImage, uiAtlas as object);
    // bg_bhoot_<章>（背景）、fg_<章>（顶部前景：彩旗、树叶、帘子）
    for (const [path, url] of Object.entries(bgs)) {
      scene.load.image(path.split('/').pop()!.replace('.webp', ''), url);
    }
    queueAudio(scene, audio);
  },
  // fx2 的贴图（金币、光晕、放射光…）场景里会直接用键取，进菜单前先生成
  create(scene) {
    ensureFx2Textures(scene);
  },
});
