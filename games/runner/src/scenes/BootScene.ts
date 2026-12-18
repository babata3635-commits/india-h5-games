import atlas from '../../assets/runner.json';
import image from '../../assets/runner.webp';
import bgFar from '../../assets/bg/bg_far.webp';
import bgNear from '../../assets/bg/bg_near.webp';
import bgSky from '../../assets/bg/bg_sky.webp';
import ground from '../../assets/bg/ground.webp';
import { GAME_CONFIG } from '../../game.config';
import { queueAudio } from '../../../_kit/src/audio';
import { makeBootScene } from '../../../_kit/src/scenes';

const audio = import.meta.glob<string>('../../assets/audio/*.{ogg,mp3}', {
  eager: true,
  query: '?url',
  import: 'default',
});

export const BootScene = makeBootScene({
  gameId: GAME_CONFIG.gameId,
  next: 'Menu',
  preload(scene) {
    scene.load.atlas('runner', image, atlas as object);
    scene.load.image('bg_sky', bgSky);
    scene.load.image('bg_far', bgFar);
    scene.load.image('bg_near', bgNear);
    scene.load.image('ground', ground);
    queueAudio(scene, audio);
  },
  create(scene) {
    scene.anims.create({
      key: 'hero-run',
      frames: scene.anims.generateFrameNames('runner', { prefix: 'hero_run_', start: 0, end: 5 }),
      frameRate: 12,
      repeat: -1,
    });
    scene.anims.create({
      key: 'dog-run',
      frames: scene.anims.generateFrameNames('runner', { prefix: 'obs_dog_', start: 0, end: 1 }),
      frameRate: 8,
      repeat: -1,
    });
    // 云朵贴图（背景里没有，代码画）
    const c = scene.textures.createCanvas('cloud', 220, 100)!;
    const ctx = c.getContext();
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    for (const [x, y, r] of [
      [60, 62, 34],
      [105, 46, 42],
      [155, 60, 36],
      [110, 70, 30],
    ] as const) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    c.refresh();
  },
});
