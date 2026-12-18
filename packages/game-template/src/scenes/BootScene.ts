import Phaser from 'phaser';
import { FONT, makeFxTextures } from '../core/fx';
import { t } from '../core/i18n';
import { initSdk } from '../core/sdk';

/** 加载场景：进度条 + 资源加载 + SDK 初始化。 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    const { width: W, height: H } = this.scale;
    const barW = Math.min(W * 0.6, 520);

    const label = this.add
      .text(W / 2, H / 2 - 60, t('common.loading'), {
        fontFamily: FONT,
        fontSize: '40px',
        fontStyle: 'bold',
        color: '#ffe6a8',
      })
      .setOrigin(0.5);
    const track = this.add.graphics();
    track.fillStyle(0x000000, 0.35).fillRoundedRect(W / 2 - barW / 2, H / 2, barW, 28, 14);
    const bar = this.add.graphics();
    this.load.on('progress', (p: number) => {
      bar.clear();
      bar
        .fillStyle(0xffb300, 1)
        .fillRoundedRect(W / 2 - barW / 2 + 4, H / 2 + 4, Math.max(20, (barW - 8) * p), 20, 10);
    });
    this.load.on('complete', () => label.setText('100%'));

    const svg = (key: string, w: number, h: number) =>
      this.load.svg(key, `assets/${key}.svg`, { width: w, height: h });
    for (const f of ['run1', 'run2', 'run3', 'jump', 'fall', 'hurt']) svg(`hero-${f}`, 160, 160);
    svg('coin', 72, 72);
    svg('obstacle-pot', 108, 144);
    svg('obstacle-crate', 140, 120);
    svg('obstacle-bird', 126, 90);
    svg('obstacle-bird2', 126, 90);
    svg('bg-far', 1536, 540);
    svg('bg-near', 1536, 480);
    svg('ground', 256, 160);
    svg('cloud', 240, 108);
    svg('logo-sun', 320, 320);
  }

  create() {
    makeFxTextures(this);
    this.anims.create({
      key: 'hero-run',
      frames: [
        { key: 'hero-run1' },
        { key: 'hero-run2' },
        { key: 'hero-run3' },
        { key: 'hero-run2' },
      ],
      frameRate: 12,
      repeat: -1,
    });
    this.anims.create({
      key: 'bird-fly',
      frames: [{ key: 'obstacle-bird' }, { key: 'obstacle-bird2' }],
      frameRate: 8,
      repeat: -1,
    });

    // SDK 初始化最多等 1.5 秒，不挡住进入菜单；失败也能玩（只是不能花 Sun）
    const timeout = new Promise((r) => setTimeout(r, 1500));
    void Promise.race([initSdk(), timeout]).then(() => this.scene.start('Menu'));
  }
}
