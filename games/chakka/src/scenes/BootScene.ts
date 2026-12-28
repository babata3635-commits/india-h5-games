import logo from '../../assets/logo.webp';
import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
import { LOGO } from '../../../_kit/src/levelmap';
import { makeBootScene } from '../../../_kit/src/scenes';
import batterAtlas from '../../assets/batter.json';
import batterImg from '../../assets/batter.webp';
import atlas from '../../assets/chakka.json';
import image from '../../assets/chakka.webp';

const audio = import.meta.glob<string>('../../assets/audio/*.{ogg,mp3}', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** 6 个场地背景：只在进入对局时按需加载（见 GameScene.preload） */
export const VENUE_BG = import.meta.glob<string>('../../assets/bg/venue_*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

export function venueUrl(id: string) {
  return VENUE_BG[`../../assets/bg/venue_${id}.webp`]!;
}

export const BootScene = makeBootScene({
  gameId: GAME_CONFIG.gameId,
  next: 'Menu',
  preload(scene) {
    scene.load.atlas('chakka', image, atlas as object);
    scene.load.image(LOGO, logo);
    scene.load.atlas('batter', batterImg, batterAtlas as object);
    // 场地背景都很小（共约 200KB），菜单也要用，全部预加载
    for (const id of ['gully', 'maidan', 'rooftop', 'coastal', 'hill', 'stadium']) {
      scene.load.image(`venue_${id}`, venueUrl(id));
    }
    queueAudio(scene, audio);
  },
});
