import Phaser from 'phaser';

export const PX_PER_M = 64;

export function layout(scene: Phaser.Scene) {
  const { width: W, height: H } = scene.scale;
  const portrait = H > W;
  const groundH = portrait ? Math.round(Math.max(300, H * 0.25)) : 150;
  return { W, H, portrait, groundH, groundY: H - groundH, heroX: portrait ? 170 : 270 };
}

/** 多层视差街景：天空、太阳光晕、云、远处天际线、近处店铺、路面。 */
export class Backdrop {
  readonly groundY: number;
  private far: Phaser.GameObjects.TileSprite;
  private near: Phaser.GameObjects.TileSprite;
  private ground: Phaser.GameObjects.TileSprite;
  private clouds: Phaser.GameObjects.Image[] = [];

  constructor(private scene: Phaser.Scene) {
    const { W, H, portrait, groundH, groundY } = layout(scene);
    this.groundY = groundY;
    scene.add.image(0, 0, 'bg_sky').setOrigin(0).setDisplaySize(W, H).setDepth(-100);

    const sunX = W * 0.8;
    const sunY = Math.max(190, groundY - (portrait ? 560 : 430));
    const glow = scene.add
      .image(sunX, sunY, 'fx-glow')
      .setDepth(-96)
      .setScale(1.7)
      .setAlpha(0.7)
      .setBlendMode(Phaser.BlendModes.ADD);
    scene.tweens.add({
      targets: glow,
      scale: 1.9,
      alpha: 0.55,
      duration: 2600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    const sun = scene.add.image(sunX, sunY, 'ui', 'sun_plain').setDepth(-95).setScale(1.25);
    scene.tweens.add({ targets: sun, angle: 360, duration: 50000, repeat: -1 });

    for (let i = 0; i < 4; i++) {
      const c = scene.add
        .image(
          Phaser.Math.Between(0, W),
          Phaser.Math.Between(100, Math.max(140, groundY - 620)),
          'cloud',
        )
        .setDepth(-94)
        .setAlpha(Phaser.Math.FloatBetween(0.6, 0.95))
        .setScale(Phaser.Math.FloatBetween(0.7, 1.3));
      c.setData('v', Phaser.Math.FloatBetween(6, 16));
      this.clouds.push(c);
    }

    const fs = portrait ? 1.7 : 1.1;
    const ns = portrait ? 1.6 : 1.0;
    this.far = scene.add
      .tileSprite(0, groundY + 2, W / fs, 400, 'bg_far')
      .setOrigin(0, 1)
      .setScale(fs)
      .setDepth(-90);
    this.near = scene.add
      .tileSprite(0, groundY + 2, W / ns, 360, 'bg_near')
      .setOrigin(0, 1)
      .setScale(ns)
      .setDepth(-80);
    const gs = groundH / 160;
    this.ground = scene.add
      .tileSprite(0, groundY, W / gs, 160, 'ground')
      .setOrigin(0, 0)
      .setScale(gs)
      .setDepth(-10);
  }

  /** 每帧调用：dx 为这一帧世界向左移动的像素。 */
  scroll(dx: number, dtMs: number) {
    this.far.tilePositionX += (dx * 0.2) / this.far.scaleX;
    this.near.tilePositionX += (dx * 0.5) / this.near.scaleX;
    this.ground.tilePositionX += dx / this.ground.scaleX;
    const W = this.scene.scale.width;
    for (const c of this.clouds) {
      c.x -= ((c.getData('v') as number) * dtMs) / 1000 + dx * 0.04;
      if (c.x < -160) c.x = W + 160;
    }
  }
}
