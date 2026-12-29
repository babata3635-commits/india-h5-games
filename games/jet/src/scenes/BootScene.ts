import atlas from '../../assets/jet.json';
import image from '../../assets/jet.webp';
import logo from '../../assets/logo.webp';
import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
import { LOGO } from '../../../_kit/src/levelmap';
import { makeBootScene } from '../../../_kit/src/scenes';
import { loadProgress } from '../../../_kit/src/stageui';
import { MAX_STAGE } from '../logic/stage';
import { loadSpace, PREFETCH_FROM } from '../space';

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
  // 看广告换道具：每局送 1 个烟花箱（+2 个烟花筒）
  freeKit: { extra_moves: 1 },
  preload(scene) {
    scene.load.atlas('jet', image, atlas as object);
    scene.load.image(LOGO, logo);
    // bg_jet_0..3（四个时段的天空）、clouds_0/1（可平铺的云层）
    for (const [path, url] of Object.entries(bgs)) {
      const key = path.split('/').pop()!.replace('.webp', '');
      scene.load.image(key, url);
    }
    queueAudio(scene, audio);
  },
  // 老玩家快打到太空了：菜单一出来就在后台把第二章的图下好
  create(scene) {
    if (loadProgress(GAME_CONFIG.gameId, MAX_STAGE).cleared + 1 >= PREFETCH_FROM)
      loadSpace(scene.game);
  },
});
