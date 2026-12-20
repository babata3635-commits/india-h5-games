import Phaser from 'phaser';
import { GAME_CONFIG } from '../../game.config';
import { Sfx } from '../../../_kit/src/audio';
import { fadeIn, goto } from '../../../_kit/src/fx';
import { t } from '../../../_kit/src/i18n';
import { label, makeButton, audioButtons, sunPill } from '../../../_kit/src/ui';
import { TILE_NAMES } from '../logic/board';
import { LEVELS, loadProgress } from '../levels';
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
    this.add.image(W / 2, H / 2, 'bg_board').setDisplaySize(W, H);
    const prog = loadProgress();

    // 标题 + 一圈飘动的图块
    const titleY = 190;
    const [w1, w2] = GAME_CONFIG.title.split(' ');
    const title = this.add.container(W / 2, titleY);
    title.add(label(this, 0, -52, w1 ?? '', { size: 112, color: '#FFC93C', strokeThickness: 16 }));
    title.add(label(this, 0, 52, w2 ?? '', { size: 112, color: '#FFFFFF', strokeThickness: 16 }));
    title.setScale(0).setAngle(-3);
    this.tweens.add({ targets: title, scale: 1, duration: 550, ease: 'Back.Out' });
    TILE_NAMES.forEach((name, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      const tile = this.add
        .image(
          W / 2 + side * (250 + (i % 3) * 22),
          titleY - 90 + Math.floor(i / 2) * 84,
          'match3',
          `tile_${name}`,
        )
        .setScale(0.5)
        .setAngle(side * 12);
      this.tweens.add({
        targets: tile,
        y: tile.y - 12,
        angle: -side * 8,
        duration: 1100 + i * 130,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    });

    // 关卡格子
    const cols = 5;
    const rows = Math.ceil(LEVELS.length / cols);
    const top = 400;
    const bottomPad = 190;
    const stepY = Math.min(128, (H - top - bottomPad) / (rows - 1));
    const stepX = 128;
    LEVELS.forEach((lv, i) => {
      const x = W / 2 + ((i % cols) - (cols - 1) / 2) * stepX;
      const y = top + Math.floor(i / cols) * stepY;
      const unlocked = lv.id <= prog.unlocked;
      const stars = prog.stars[lv.id] ?? 0;
      const c = this.add.container(x, y);
      const base = this.add
        .image(0, 0, 'match3', lv.id % 2 ? 'cell_light' : 'cell_dark')
        .setScale(0.82);
      c.add(base);
      if (unlocked) {
        c.add(label(this, 0, -8, String(lv.id), { size: 46, color: '#1D2B53' }));
        for (let s = 0; s < 3; s++) {
          c.add(
            this.add
              .image((s - 1) * 26, 30, 'ui', s < stars ? 'star' : 'star_empty')
              .setScale(0.26)
              .setAlpha(s < stars ? 1 : 0.55),
          );
        }
        c.setSize(104, 104).setInteractive({ useHandCursor: true });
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
        base.setTint(0xb9b2c9);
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
      {
        width: 380,
        height: 116,
        icon: 'btn_play',
      },
    );
    // 好友对战：同一盘面限时比分
    makeButton(this, W / 2 + 205, H - 92, `⚔ ${t('party.battle')}`, () => openFriendsBattle(this), {
      width: 230,
      height: 116,
      fontSize: 26,
    });

    sunPill(this, 20, 62);
    audioButtons(this, W - 62, 62, 76);
  }
}
