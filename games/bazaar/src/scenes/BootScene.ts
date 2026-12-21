import bg0 from '../../assets/bg/bg_bazaar_0.webp';
import bg1 from '../../assets/bg/bg_bazaar_1.webp';
import bg2 from '../../assets/bg/bg_bazaar_2.webp';
import bg3 from '../../assets/bg/bg_bazaar_3.webp';
import uiJson from '../../assets/bazaar.json';
import uiImage from '../../assets/bazaar.webp';
import itemsAJson from '../../assets/items_a.json';
import itemsAImage from '../../assets/items_a.webp';
import itemsBJson from '../../assets/items_b.json';
import itemsBImage from '../../assets/items_b.webp';
import { GAME_CONFIG } from '../../game.config';
import { audioSources, queueAudio } from '../../../_kit/src/audio';
import { ensureFx2Textures } from '../../../_kit/src/fx2';
import { makeBootScene } from '../../../_kit/src/scenes';
import { SFX_PREFIX } from './view';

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
    scene.load.atlas('bazaar', uiImage, uiJson as object);
    scene.load.atlas('items_a', itemsAImage, itemsAJson as object);
    scene.load.atlas('items_b', itemsBImage, itemsBJson as object);
    [bg0, bg1, bg2, bg3].forEach((url, i) => scene.load.image(`bg_bazaar_${i}`, url));
    // 背景音乐交给 kit 在后台下载；音效加前缀，免得和公共音效（win、lose）重名被跳过
    const music: Record<string, string> = {};
    for (const [path, url] of Object.entries(audio)) if (/\/music\./.test(path)) music[path] = url;
    queueAudio(scene, music);
    for (const [key, list] of Object.entries(audioSources(audio)))
      if (key !== 'music') scene.load.audio(SFX_PREFIX + key, list);
  },
});
