import type Phaser from 'phaser';
import { ambient, vignette } from '../../../_kit/src/fx2';

/** 背景：等比铺满（不拉伸），顶部对齐。 */
export function addBackground(scene: Phaser.Scene, key: string) {
  const { width: W, height: H } = scene.scale;
  const bg = scene.add.image(W / 2, 0, key).setOrigin(0.5, 0);
  bg.setScale(Math.max(W / bg.width, H / bg.height));
  // 环境动画：飘落的花瓣和光尘
  ambient(scene, 'petals', { count: 7, depth: 1, colors: [0xffc93c, 0xff9f1c, 0xe84a7f] });
  ambient(scene, 'dust', { count: 14, depth: 1, colors: [0xffe2b0] });
  vignette(scene, { strength: 0.16 });
  return bg;
}
