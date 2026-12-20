import Phaser from 'phaser';
import { GAME_CONFIG } from '../../game.config';
import { Sfx } from '../../../_kit/src/audio';
import { fadeIn, goto } from '../../../_kit/src/fx';
import { t } from '../../../_kit/src/i18n';
import { label, makeButton, makePanel, audioButtons, sunPill } from '../../../_kit/src/ui';
import { LEVELS, loadProgress } from '../levels';
import { drawVenue } from '../venue';
import { roomFromUrl } from '../../../_kit/src/party';
import { autoJoin, openFriendsBattle } from '../../../_kit/src/partyui';

/** 主页 = 关卡选择。 */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create() {
    // 点邀请链接进来：直接进房间
    if (autoJoin(this, roomFromUrl())) return;
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    const pitchY = drawVenue(this);
    const prog = loadProgress();

    const titleY = 210;
    const [w1, w2] = GAME_CONFIG.title.split(' ');
    const title = this.add.container(W / 2, titleY);
    title.add(
      label(this, -20, -56, w1 ?? '', { size: 124, color: '#FFFFFF', strokeThickness: 18 }),
    );
    title.add(label(this, 20, 60, w2 ?? '', { size: 136, color: '#FFC93C', strokeThickness: 18 }));
    const ball = this.add.image(250, -100, 'cricket', 'ball').setScale(2.4);
    title.add(ball);
    this.tweens.add({ targets: ball, angle: 360, duration: 1600, repeat: -1 });
    title.setScale(0).setAngle(-4);
    this.tweens.add({ targets: title, scale: 1, duration: 550, ease: 'Back.Out' });

    // 关卡面板
    const cols = 5;
    const rows = Math.ceil(LEVELS.length / cols);
    const step = 122;
    const ph = rows * step + 60;
    const py = H - 180 - ph / 2;
    if (py - ph / 2 > pitchY + 40) {
      // 屏幕够高时，击球手站在面板上方的球场上
      this.add.image(86, pitchY + 16, 'cricket', 'stumps').setOrigin(0.5, 1);
      const bat = this.add
        .image(200, pitchY + 22, 'cricket', 'bat_stance')
        .setOrigin(0.5, 0.97)
        .setScale(1.1);
      this.tweens.add({
        targets: bat,
        scaleY: 1.13,
        duration: 700,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    }
    const panel = this.add.container(W / 2, py);
    panel.add(makePanel(this, 660, ph).setAlpha(0.96));
    LEVELS.forEach((lv, i) => {
      const x = ((i % cols) - (cols - 1) / 2) * step;
      const y = -ph / 2 + 30 + step / 2 + Math.floor(i / cols) * step;
      const unlocked = lv.id <= prog.unlocked;
      const stars = prog.stars[lv.id] ?? 0;
      const c = this.add.container(x, y);
      const g = this.add.graphics();
      g.fillStyle(0x1d2b53, 1).fillCircle(0, 4, 50);
      g.fillStyle(unlocked ? (stars > 0 ? 0x1fa398 : 0xff9f1c) : 0xc3c8d6, 1).fillCircle(0, 0, 46);
      c.add(g);
      if (unlocked) {
        c.add(label(this, 0, -8, String(lv.id), { size: 44, color: '#FFFFFF' }));
        for (let s = 0; s < 3; s++)
          c.add(
            this.add
              .image((s - 1) * 24, 28, 'ui', s < stars ? 'star' : 'star_empty')
              .setScale(0.24),
          );
        c.setSize(100, 100).setInteractive({ useHandCursor: true });
        c.on('pointerdown', () => this.tweens.add({ targets: c, scale: 0.9, duration: 60 }));
        c.on('pointerout', () => this.tweens.add({ targets: c, scale: 1, duration: 150 }));
        c.on('pointerup', () => {
          Sfx.play('ui_click');
          goto(this, 'Game', { level: lv.id });
        });
        if (lv.id === prog.unlocked && stars === 0)
          this.tweens.add({
            targets: c,
            scale: 1.1,
            duration: 600,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.InOut',
          });
      } else {
        c.add(this.add.image(0, 0, 'ui', 'lock').setScale(0.46));
      }
      panel.add(c);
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
    // 好友对战：同一场地、同一串来球，限时比跑分
    makeButton(this, W / 2 + 205, H - 92, `⚔ ${t('party.battle')}`, () => openFriendsBattle(this), {
      width: 230,
      height: 116,
      fontSize: 26,
    });
    sunPill(this, 20, 62);
    audioButtons(this, W - 62, 62, 76);
  }
}
