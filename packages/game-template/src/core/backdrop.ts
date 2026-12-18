import Phaser from 'phaser';
import { makeSkyTexture } from './fx';

/** 地面高度：竖屏留更多空间给拇指。 */
export function groundHeight(scene: Phaser.Scene) {
  return scene.scale.height > scene.scale.width ? 330 : 150;
}

/** 多层视差背景：天空渐变、太阳光晕、云、远山、近景街道、地面。 */
export class Backdrop {
  readonly groundY: number;
  private far: Phaser.GameObjects.TileSprite;
  private near: Phaser.GameObjects.TileSprite;
  private ground: Phaser.GameObjects.TileSprite;
  private clouds: Phaser.GameObjects.Image[] = [];

  constructor(
    private scene: Phaser.Scene,
    sky: string[],
  ) {
    const { width: W, height: H } = scene.scale;
    const gh = groundHeight(scene);
    this.groundY = H - gh;

    makeSkyTexture(scene, 'sky', sky, H);
    scene.add.image(0, 0, 'sky').setOrigin(0).setDisplaySize(W, H).setDepth(-100);

    const glow = scene.add
      .image(W * 0.72, this.groundY - 330, 'fx-glow')
      .setDepth(-95)
      .setScale(1.5)
      .setBlendMode(Phaser.BlendModes.ADD);
    scene.tweens.add({
      targets: glow,
      scale: 1.65,
      alpha: 0.85,
      duration: 2600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    const sun = scene.add
      .image(W * 0.72, this.groundY - 330, 'logo-sun')
      .setDepth(-94)
      .setScale(0.55);
    scene.tweens.add({ targets: sun, angle: 360, duration: 40000, repeat: -1 });

    for (let i = 0; i < 4; i++) {
      const c = scene.add
        .image(
          Phaser.Math.Between(0, W),
          Phaser.Math.Between(90, Math.max(120, this.groundY - 520)),
          'cloud',
        )
        .setDepth(-93)
        .setAlpha(Phaser.Math.FloatBetween(0.55, 0.9))
        .setScale(Phaser.Math.FloatBetween(0.7, 1.3));
      c.setData('v', Phaser.Math.FloatBetween(6, 16));
      this.clouds.push(c);
    }

    this.far = scene.add
      .tileSprite(0, this.groundY + 4, W, 540, 'bg-far')
      .setOrigin(0, 1)
      .setDepth(-90);
    this.near = scene.add
      .tileSprite(0, this.groundY + 4, W, 480, 'bg-near')
      .setOrigin(0, 1)
      .setDepth(-80);
    this.ground = scene.add
      .tileSprite(0, this.groundY, W, gh, 'ground')
      .setOrigin(0, 0)
      .setDepth(-10);
    const s = Math.max(1, gh / 160);
    this.ground.setTileScale(s, s);
  }

  /** 每帧调用：dx 为这一帧世界向左移动的像素。 */
  scroll(dx: number, dtMs: number) {
    this.far.tilePositionX += dx * 0.12;
    this.near.tilePositionX += dx * 0.35;
    this.ground.tilePositionX += dx / this.ground.tileScaleX;
    const W = this.scene.scale.width;
    for (const c of this.clouds) {
      c.x -= ((c.getData('v') as number) * dtMs) / 1000 + dx * 0.05;
      if (c.x < -160) c.x = W + 160;
    }
  }
}
