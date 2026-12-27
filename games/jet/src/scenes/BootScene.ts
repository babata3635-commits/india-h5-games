import atlas from '../../assets/jet.json';
import image from '../../assets/jet.webp';
import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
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
  // 看广告换道具：每局送 1 个烟花箱（+2 个烟花筒）
  freeKit: { extra_moves: 1 },
  preload(scene) {
    scene.load.atlas('jet', image, atlas as object);
    // bg_jet_0..3（四个时段的天空）、clouds_0/1（可平铺的云层）
    for (const [path, url] of Object.entries(bgs)) {
      const key = path.split('/').pop()!.replace('.webp', '');
      scene.load.image(key, url);
    }
    queueAudio(scene, audio);
  },
});
