import type Phaser from 'phaser';

/** 背景：等比铺满（不拉伸），顶部对齐。 */
export function addBackground(scene: Phaser.Scene, key: string) {
  const { width: W, height: H } = scene.scale;
  const bg = scene.add.image(W / 2, 0, key).setOrigin(0.5, 0);
  bg.setScale(Math.max(W / bg.width, H / bg.height));
  return bg;
}
