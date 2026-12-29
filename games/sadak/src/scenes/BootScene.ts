import atlas from '../../assets/sadak.json';
import image from '../../assets/sadak.webp';
import logo from '../../assets/logo.webp';
import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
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
    scene.load.atlas('sadak', image, atlas as object);
    scene.load.image(LOGO, logo);
    // bg_fields / bg_city / …：六种地貌的远景
    for (const [path, url] of Object.entries(bgs)) {
      const key = path.split('/').pop()!.replace('.webp', '');
      scene.load.image(key, url);
    }
    queueAudio(scene, audio);
  },
});
