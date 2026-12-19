import atlas from '../../assets/mines.json';
import image from '../../assets/mines.webp';
import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
import { makeBootScene } from '../../../_kit/src/scenes';

const audio = import.meta.glob<string>('../../assets/audio/*.{ogg,mp3}', {
  eager: true,
  query: '?url',
  import: 'default',
});
const bgs = import.meta.glob<string>('../../assets/bg/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

export const BootScene = makeBootScene({
  gameId: GAME_CONFIG.gameId,
  next: 'Play',
  preload(scene) {
    scene.load.atlas('mines', image, atlas as object);
    for (const [path, url] of Object.entries(bgs))
      scene.load.image(path.split('/').pop()!.replace('.webp', ''), url);
    queueAudio(scene, audio);
  },
});
