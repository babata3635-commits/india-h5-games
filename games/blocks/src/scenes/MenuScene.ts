import Phaser from 'phaser';
import { fadeIn, goto } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { label, makeButton, audioButtons, moreGamesPill } from '../../../_kit/src/ui';
import { roomFromUrl } from '../../../_kit/src/party';
import { autoJoin, openFriendsBattle } from '../../../_kit/src/partyui';
import { SHAPE_BY_ID } from '../logic/blocks';
import { loadBest } from '../store';
import { addBackground } from './art';

/** 主页：标题 + 最高分 + 开始。 */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create() {
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    // 点好友的邀请链接进来：直接进房间
    if (autoJoin(this, roomFromUrl())) return;
    addBackground(this, 'bg_rangoli');

    // 一组飘浮的方块拼成小图案
    const demo: Array<[string, number, number, number]> = [
      ['t2', 3, -230, -40],
      ['o2', 5, 210, -60],
      ['l1', 2, -180, 200],
      ['i3h', 7, 170, 220],
      ['c1', 4, 0, 60],
    ];
    const cy = H * 0.44;
    demo.forEach(([id, color, dx, dy], i) => {
      const c = this.add.container(W / 2 + dx, cy + dy);
      for (const [r, cc] of SHAPE_BY_ID[id]!.cells) {
        c.add(this.add.image(cc * 66, r * 66, 'blocks', `block_${color}`).setScale(66 / 96));
      }
      const b = c.getBounds();
      c.x -= b.width / 2 - 33;
      c.y -= b.height / 2 - 33;
      c.setAngle(Phaser.Math.Between(-12, 12)).setScale(0);
      this.tweens.add({
        targets: c,
        scale: 1,
        duration: 500,
        delay: 200 + i * 90,
        ease: 'Back.Out',
      });
      this.tweens.add({
        targets: c,
        y: c.y - 14,
        angle: c.angle + Phaser.Math.Between(-6, 6),
        duration: 1400 + i * 170,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    });

    const title = this.add.container(W / 2, 200);
    title.add(label(this, 0, -50, 'Rangoli', { size: 118, color: '#FFC93C', strokeThickness: 16 }));
    title.add(label(this, 0, 60, 'Blocks', { size: 118, color: '#FFFFFF', strokeThickness: 16 }));
    title.setScale(0).setAngle(-3);
    this.tweens.add({ targets: title, scale: 1, duration: 550, ease: 'Back.Out' });
    label(this, W / 2, 330, t('games.blocks.short'), {
      size: 32,
      color: '#FFF4DC',
      maxWidth: W - 100,
    });

    const best = loadBest();
    if (best > 0) {
      label(this, W / 2, H - 390, `${t('common.best')}: ${num(best)}`, {
        size: 40,
        color: '#FFC93C',
      });
    }
    makeButton(this, W / 2, H - 280, t('common.play'), () => goto(this, 'Game'), {
      width: 420,
      height: 124,
      icon: 'btn_play',
    });
    makeButton(this, W / 2, H - 140, `⚔ ${t('party.battle')}`, () => openFriendsBattle(this), {
      width: 420,
      height: 104,
      style: 'secondary',
      fontSize: 38,
    });
    moreGamesPill(this, 20, 62);
    audioButtons(this, W - 62, 62, 76);
  }
}
