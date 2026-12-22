import type Phaser from 'phaser';
import { ambient, vignette } from '../../../_kit/src/fx2';

/** 背景：等比铺满（不拉伸），顶部对齐。 */
export function addBackground(scene: Phaser.Scene, key: string) {
  const { width: W, height: H } = scene.scale;
  const bg = scene.add.image(W / 2, 0, key).setOrigin(0.5, 0);
  bg.setScale(Math.max(W / bg.width, H / bg.height));
  // 环境动画：空中飘着的彩粉
  ambient(scene, 'petals', {
    count: 9,
    depth: 1,
    colors: [0xe84a7f, 0xffc93c, 0x5bba47, 0x3b82f6, 0x7b4fc9, 0xff9f1c],
  });
  vignette(scene, { strength: 0.14 });
  return bg;
}
