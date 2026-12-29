import atlas from '../../assets/jet.json';
import image from '../../assets/jet.webp';
import logo from '../../assets/logo.webp';
import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
import { LOGO } from '../../../_kit/src/levelmap';
import { makeBootScene } from '../../../_kit/src/scenes';
import { loadProgress } from '../../../_kit/src/stageui';
import { roomFromUrl } from '../../../_kit/src/party';
import { autoStart } from '../autostart';
import { MAX_STAGE } from '../logic/stage';
import { loadLate } from '../late';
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
  // 从广告进来、还没过第 1 关的新玩家：跳过菜单直接开打（见 autostart.ts）
  next: () =>
    autoStart(location.search, loadProgress(GAME_CONFIG.gameId, MAX_STAGE).cleared, roomFromUrl())
      ? { scene: 'Game', data: { stage: 1, auto: true } }
      : { scene: 'Menu' },
  // 看广告换道具：每局送 1 个烟花箱（+2 个烟花筒）
  freeKit: { extra_moves: 1 },
  preload(scene) {
    scene.load.atlas('jet', image, atlas as object);
    scene.load.image(LOGO, logo);
    // bg_jet_0/1（早晨、正午的天空）、菜单背景、clouds_0/1（可平铺的云层）；傍晚和夜晚的天空在 late.ts 里后台下
    for (const [path, url] of Object.entries(bgs)) {
      const key = path.split('/').pop()!.replace('.webp', '');
      scene.load.image(key, url);
    }
    queueAudio(scene, audio);
  },
  // 菜单一出来就在后台下头两关用不到的图（后面的 Boss、敌机、天空）；
  // 老玩家快打到太空了：也把第二章的图下好
  create(scene) {
    loadLate(scene.game);
    if (loadProgress(GAME_CONFIG.gameId, MAX_STAGE).cleared + 1 >= PREFETCH_FROM)
      loadSpace(scene.game);
  },
});
