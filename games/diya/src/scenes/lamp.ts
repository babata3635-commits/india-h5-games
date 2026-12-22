import Phaser from 'phaser';
import { ambient, vignette } from '../../../_kit/src/fx2';

/** 油灯芯在 diya_on 帧里的位置（相对帧中心，未缩放）。 */
export const WICK = { x: 44, y: -8 };

/** 一簇会抖动的火苗 + 暖光，(x, y) 是灯芯尖。 */
export function addFlame(scene: Phaser.Scene, x: number, y: number, scale: number, depth = 0) {
  const glow = scene.add
    .image(x, y - 20 * scale, 'fx-glow')
    .setScale(scale * 0.8)
    .setAlpha(0.7)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(depth);
  const flame = scene.add
    .image(x, y + 4 * scale, 'diya', 'flame')
    .setOrigin(0.5, 0.95)
    .setScale(scale)
    .setDepth(depth);
  scene.tweens.add({
    targets: flame,
    scaleY: scale * 1.15,
    scaleX: scale * 0.9,
    angle: { from: -4, to: 4 },
    duration: 260 + Math.random() * 160,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.InOut',
    delay: Math.random() * 200,
  });
  scene.tweens.add({
    targets: glow,
    alpha: 0.95,
    scale: scale * 0.95,
    duration: 700 + Math.random() * 400,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.InOut',
  });
  return { flame, glow };
}

/** 夜景背景：等比铺满（不拉伸），顶部对齐，多出来的部分是地面。 */
export function addBackground(scene: Phaser.Scene) {
  const { width: W, height: H } = scene.scale;
  const bg = scene.add.image(W / 2, 0, 'bg_night').setOrigin(0.5, 0);
  bg.setScale(Math.max(W / bg.width, H / bg.height));
  // 环境动画：院子里的萤火和光尘
  ambient(scene, 'fireflies', { count: 10, depth: 1 });
  ambient(scene, 'dust', { count: 14, depth: 1, colors: [0xffd9a0] });
  vignette(scene, { strength: 0.16 });
  return bg;
}
