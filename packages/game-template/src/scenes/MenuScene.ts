import Phaser from 'phaser';
import { GAME_CONFIG } from '../../game.config';
import { Backdrop } from '../core/backdrop';
import { FONT, fadeIn, formatSun, goto } from '../core/fx';
import { t } from '../core/i18n';
import { getLevel } from '../core/levels';
import { SunSDK, sdkInfo } from '../core/sdk';
import { Sfx } from '../core/sfx';
import { loadJSON } from '../core/storage';
import { makeButton } from '../core/ui';

export class MenuScene extends Phaser.Scene {
  private backdrop!: Backdrop;
  private offBalance?: () => void;

  constructor() {
    super('Menu');
  }

  create() {
    const { width: W, height: H } = this.scale;
    const portrait = H > W;
    fadeIn(this);
    this.backdrop = new Backdrop(this, getLevel(1).sky);
    const gy = this.backdrop.groundY;

    // 标题：逐字弹入
    const titleY = portrait ? H * 0.2 : H * 0.2;
    const title = this.add
      .text(W / 2, titleY, GAME_CONFIG.title, {
        fontFamily: FONT,
        fontSize: portrait ? '112px' : '104px',
        fontStyle: 'bold',
        color: '#fff6d6',
        stroke: '#7a2b06',
        strokeThickness: 14,
        shadow: { offsetX: 0, offsetY: 8, color: '#3a1503', blur: 0, fill: true, stroke: true },
      })
      .setOrigin(0.5)
      .setScale(0);
    this.tweens.add({ targets: title, scale: 1, duration: 600, ease: 'Back.Out', delay: 120 });
    this.tweens.add({
      targets: title,
      y: titleY - 10,
      duration: 1800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
      delay: 800,
    });

    // 主角原地奔跑
    const hero = this.add
      .sprite(W * (portrait ? 0.5 : 0.28), gy + 8, 'hero-run1')
      .setOrigin(0.5, 1)
      .setScale(portrait ? 1.5 : 1.2);
    hero.play('hero-run');
    const dust = this.add.particles(0, 0, 'fx-dust', {
      x: hero.x - 50,
      y: gy - 6,
      speedX: { min: -220, max: -120 },
      speedY: { min: -60, max: -10 },
      scale: { start: 0.6, end: 0 },
      alpha: { start: 0.7, end: 0 },
      lifespan: 420,
      frequency: 90,
    });
    dust.setDepth(-1);

    const best = loadJSON<number>(`${GAME_CONFIG.gameId}:best`, 0);
    const btnX = portrait ? W / 2 : W * 0.68;
    const btnY = portrait ? gy + 150 : H * 0.56;
    const play = makeButton(
      this,
      btnX,
      btnY,
      t('common.play'),
      () => {
        goto(this, 'Game', { level: 1, score: 0 });
      },
      { width: 400, height: 120, fontSize: 56, icon: '▶' },
    );
    this.tweens.add({
      targets: play,
      scaleX: 1.05,
      scaleY: 1.05,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    if (best > 0) {
      this.add
        .text(btnX, btnY + 110, `${t('common.best')}  ${best.toLocaleString('en-US')}`, {
          fontFamily: FONT,
          fontSize: '36px',
          fontStyle: 'bold',
          color: '#fff3c4',
          stroke: '#5a2a00',
          strokeThickness: 6,
        })
        .setOrigin(0.5);
    }

    // Sun 余额
    const chip = this.add
      .text(28, 28, '', {
        fontFamily: FONT,
        fontSize: '34px',
        fontStyle: 'bold',
        color: '#fff3b0',
        backgroundColor: 'rgba(0,0,0,.35)',
        padding: { x: 18, y: 8 },
      })
      .setOrigin(0, 0);
    const setBal = (b: number) => chip.setText(`☀ ${formatSun(b)}`);
    if (sdkInfo()) setBal(SunSDK.getBalance());
    else chip.setVisible(false);
    this.offBalance = SunSDK.onBalance(setBal);

    // 静音
    const mute = this.add
      .text(W - 28, 28, Sfx.muted ? '🔇' : '🔊', {
        fontSize: '48px',
        backgroundColor: 'rgba(0,0,0,.35)',
        padding: { x: 12, y: 8 },
      })
      .setOrigin(1, 0)
      .setInteractive({ useHandCursor: true });
    mute.on('pointerup', () => {
      Sfx.unlock();
      mute.setText(Sfx.toggleMute() ? '🔇' : '🔊');
      Sfx.play('click');
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.offBalance?.());
  }

  override update(_time: number, delta: number) {
    this.backdrop.scroll((260 * delta) / 1000, delta);
  }
}
