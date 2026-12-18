import Phaser from 'phaser';
import { FONT } from '../core/fx';
import { t } from '../core/i18n';
import { makeButton, makePanel, popIn } from '../core/ui';

/** 暂停浮层：盖在 GameScene 上面。 */
export class PauseScene extends Phaser.Scene {
  constructor() {
    super('Pause');
  }

  create() {
    const { width: W, height: H } = this.scale;
    this.add.rectangle(0, 0, W, H, 0x12081f, 0.6).setOrigin(0).setInteractive();
    const panel = this.add.container(W / 2, H / 2);
    panel.add(makePanel(this, 520, 420));
    panel.add(
      this.add
        .text(0, -120, t('common.paused'), {
          fontFamily: FONT,
          fontSize: '64px',
          fontStyle: 'bold',
          color: '#fff6d6',
        })
        .setOrigin(0.5),
    );
    panel.add(
      makeButton(
        this,
        0,
        10,
        t('common.resume'),
        () => {
          this.scene.stop();
          this.scene.resume('Game');
        },
        { width: 380, icon: '▶' },
      ),
    );
    panel.add(
      makeButton(
        this,
        0,
        130,
        t('common.home'),
        () => {
          this.scene.stop('Game');
          this.scene.start('Menu');
        },
        { width: 380, height: 84, fontSize: 36, color: 0x8f7bd6, textColor: '#ffffff' },
      ),
    );
    popIn(this, panel);
  }
}
