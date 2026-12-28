import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { fadeIn, goto } from '../../../_kit/src/fx';
import { t } from '../../../_kit/src/i18n';
import { label, makeButton, audioButtons, moreGamesPill } from '../../../_kit/src/ui';
import { LEVELS, loadProgress } from '../levels';
import { roomFromUrl } from '../../../_kit/src/party';
import { autoJoin, openFriendsBattle } from '../../../_kit/src/partyui';
import { addBackground } from './art';

/** 主页 = 标题 + 关卡选择。 */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create() {
    // 点邀请链接进来：直接进房间
    if (autoJoin(this, roomFromUrl())) return;
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    addBackground(this, 'bg_holi');
    const prog = loadProgress();

    const titleY = 190;
    const title = this.add.container(W / 2, titleY);
    title.add(label(this, 0, -50, 'Rang', { size: 120, color: '#E84A7F', strokeThickness: 16 }));
    title.add(label(this, 0, 60, 'Sort', { size: 120, color: '#FFC93C', strokeThickness: 16 }));
    title.setScale(0).setAngle(-3);
    this.tweens.add({ targets: title, scale: 1, duration: 550, ease: 'Back.Out' });
    // 两边的彩色瓶子
    [-1, 1].forEach((side, i) => {
      const x = W / 2 + side * 250;
      const c = this.add
        .container(x, titleY + 10)
        .setScale(0.5)
        .setAngle(side * 10);
      c.add(this.add.image(0, 0, 'rang', 'tube_back'));
      for (let k = 0; k < 4; k++) {
        const color = ((i * 4 + k * 3) % 10) + 1;
        c.add(this.add.image(0, 109 - 60 * k, 'rang', `${k ? 'layer' : 'layerb'}_${color}`));
      }
      c.add(this.add.image(0, 0, 'rang', 'tube_front'));
      this.tweens.add({
        targets: c,
        y: c.y - 12,
        duration: 1300 + i * 200,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    });
    label(this, W / 2, titleY + 150, t('games.rang.short'), {
      size: 30,
      color: '#1D2B53',
      stroke: '#FFF4DC',
      maxWidth: W - 100,
    });

    const cols = 5;
    const rows = Math.ceil(LEVELS.length / cols);
    const top = 430;
    const stepY = Math.min(128, (H - top - 190) / (rows - 1));
    LEVELS.forEach((lv, i) => {
      const x = W / 2 + ((i % cols) - (cols - 1) / 2) * 128;
      const y = top + Math.floor(i / cols) * stepY;
      const unlocked = lv.id <= prog.unlocked;
      const stars = prog.stars[lv.id] ?? 0;
      const c = this.add.container(x, y);
      const pot = this.add.image(0, 0, 'rang', 'pot').setScale(0.95);
      c.add(pot);
      if (unlocked) {
        c.add(label(this, 0, 18, String(lv.id), { size: 40, color: '#FFFFFF' }));
        for (let s = 0; s < 3; s++) {
          c.add(
            this.add
              .image((s - 1) * 24, 58, 'ui', s < stars ? 'star' : 'star_empty')
              .setScale(0.24)
              .setAlpha(s < stars ? 1 : 0.6),
          );
        }
        c.setSize(108, 108).setInteractive({ useHandCursor: true });
        c.on('pointerdown', () => this.tweens.add({ targets: c, scale: 0.9, duration: 60 }));
        c.on('pointerout', () => this.tweens.add({ targets: c, scale: 1, duration: 150 }));
        c.on('pointerup', () => {
          Sfx.play('ui_click');
          goto(this, 'Game', { level: lv.id });
        });
        if (lv.id === prog.unlocked && stars === 0) {
          this.tweens.add({
            targets: c,
            scale: 1.1,
            duration: 600,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.InOut',
          });
        }
      } else {
        pot.setTint(0x9a96a8);
        c.add(this.add.image(0, 10, 'ui', 'lock').setScale(0.45));
      }
    });

    const next = Math.min(prog.unlocked, LEVELS.length);
    makeButton(
      this,
      W / 2 - 110,
      H - 92,
      t('common.level', { level: next, n: next }),
      () => goto(this, 'Game', { level: next }),
      {
        width: 380,
        height: 116,
        icon: 'btn_play',
      },
    );
    // 好友对战：同一串关卡，限时比谁排得多
    makeButton(this, W / 2 + 205, H - 92, `⚔ ${t('party.battle')}`, () => openFriendsBattle(this), {
      width: 230,
      height: 116,
      fontSize: 26,
    });
    moreGamesPill(this, 20, 62);
    audioButtons(this, W - 62, 62, 76);
  }
}
