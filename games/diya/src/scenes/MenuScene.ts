import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { fadeIn, goto } from '../../../_kit/src/fx';
import { t } from '../../../_kit/src/i18n';
import { label, makeButton, audioButtons, moreGamesPill } from '../../../_kit/src/ui';
import { LEVELS, loadProgress } from '../levels';
import { roomFromUrl } from '../../../_kit/src/party';
import { autoJoin, openFriendsBattle } from '../../../_kit/src/partyui';
import { WICK, addBackground, addFlame } from './lamp';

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
    addBackground(this);
    const prog = loadProgress();

    // 标题：大铜灯 + 两盏小油灯
    const titleY = 210;
    const glow = this.add
      .image(W / 2, titleY + 20, 'fx-glow')
      .setScale(2.2)
      .setAlpha(0.55)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({
      targets: glow,
      alpha: 0.75,
      scale: 2.4,
      duration: 1400,
      yoyo: true,
      repeat: -1,
    });
    const title = this.add.container(W / 2, titleY);
    title.add(
      label(this, 0, -40, t('games.diya.name'), {
        size: 104,
        color: '#FFC93C',
        strokeThickness: 16,
        maxWidth: W - 120,
      }),
    );
    title.add(
      label(this, 0, 50, t('games.diya.short'), { size: 34, color: '#FFF4DC', maxWidth: W - 120 }),
    );
    title.setScale(0);
    this.tweens.add({ targets: title, scale: 1, duration: 550, ease: 'Back.Out' });
    for (const side of [-1, 1]) {
      const x = W / 2 + side * 270;
      const d = this.add.image(x, titleY + 120, 'diya', 'diya_on').setScale(0.7);
      if (side > 0) d.setFlipX(true);
      addFlame(this, x - side * WICK.x * 0.7, titleY + 120 + WICK.y * 0.7, 0.6);
    }

    // 关卡格子
    const cols = 5;
    const rows = Math.ceil(LEVELS.length / cols);
    const top = 440;
    const bottomPad = 190;
    const stepY = Math.min(132, (H - top - bottomPad) / (rows - 1));
    const stepX = 128;
    LEVELS.forEach((lv, i) => {
      const x = W / 2 + ((i % cols) - (cols - 1) / 2) * stepX;
      const y = top + Math.floor(i / cols) * stepY;
      const unlocked = lv.id <= prog.unlocked;
      const stars = prog.stars[lv.id] ?? 0;
      const c = this.add.container(x, y);
      const base = this.add.image(0, 0, 'diya', i % 2 ? 'tile_b' : 'tile_a').setScale(0.68);
      c.add(base);
      if (stars > 0) c.add(this.add.image(0, 0, 'diya', 'tile_glow').setScale(0.68));
      if (unlocked) {
        c.add(
          label(this, 0, -10, String(lv.id), { size: 44, color: stars ? '#FFC93C' : '#FFF4DC' }),
        );
        for (let s = 0; s < 3; s++) {
          c.add(
            this.add
              .image((s - 1) * 26, 30, 'ui', s < stars ? 'star' : 'star_empty')
              .setScale(0.26)
              .setAlpha(s < stars ? 1 : 0.5),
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
        base.setTint(0x8a80a8);
        c.add(this.add.image(0, 0, 'ui', 'lock').setScale(0.5));
      }
    });

    const next = Math.min(prog.unlocked, LEVELS.length);
    makeButton(
      this,
      W / 2 - 110,
      H - 92,
      t('common.level', { level: next, n: next }),
      () => goto(this, 'Game', { level: next }),
      { width: 380, height: 116, icon: 'btn_play' },
    );
    // 好友对战：同一串关卡，限时比谁点亮得多
    makeButton(this, W / 2 + 205, H - 92, `⚔ ${t('party.battle')}`, () => openFriendsBattle(this), {
      width: 230,
      height: 116,
      fontSize: 26,
    });

    moreGamesPill(this, 20, 62);
    audioButtons(this, W - 62, 62, 76);
  }
}
