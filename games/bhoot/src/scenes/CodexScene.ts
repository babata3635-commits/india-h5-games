import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { fadeIn, goto } from '../../../_kit/src/fx';
import { ambient, glowPulse, vignette } from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { iconButton, label } from '../../../_kit/src/ui';
import { EVOS, isEvo, isMaha, MAHA_IDS, MAHAS, MERGE_IDS, type CardId } from '../logic/skills';
import { loadMeta } from '../store';
import { addChapterBg, AU } from './common';

/** 合成图鉴：6 条终极合成树（4 技能 → 2 进化 → 1 终极）。没合成过的压暗，配方一直看得见。 */
export class CodexScene extends Phaser.Scene {
  private info!: Phaser.GameObjects.Container;

  constructor() {
    super('Codex');
  }

  create() {
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    addChapterBg(this, 'haveli', 0.6);
    this.add.rectangle(0, 0, W, H, 0x120c30, 0.62).setOrigin(0).setDepth(5);
    ambient(this, 'fireflies', { depth: 6, count: 12 });
    vignette(this, { depth: 6 });
    const { codex } = loadMeta();
    const got = MERGE_IDS.filter((id) => codex[id]).length;
    iconButton(this, 62, 62, 'btn_home', () => goto(this, 'Menu'), 76).setDepth(20);
    label(this, W / 2, 52, t('bhoot.codex'), {
      size: 48,
      color: '#FFC93C',
      maxWidth: 420,
    }).setDepth(20);
    label(this, W / 2, 104, t('bhoot.codexCount', { n: num(got), m: num(MERGE_IDS.length) }), {
      size: 26,
      color: '#FFF4DC',
    }).setDepth(20);

    const top = 146;
    const rowH = Math.min(196, (H - top - 170) / MAHA_IDS.length);
    MAHA_IDS.forEach((m, i) => {
      const y = top + rowH * (i + 0.5);
      const g = this.add.graphics().setDepth(18);
      g.fillStyle(0x231a56, 0.92).fillRoundedRect(20, y - rowH / 2 + 5, W - 40, rowH - 10, 24);
      g.lineStyle(3, codex[m] ? 0xffc93c : 0x5b4f9c, 1).strokeRoundedRect(
        20,
        y - rowH / 2 + 5,
        W - 40,
        rowH - 10,
        24,
      );
      const def = MAHAS[m];
      const cell = (id: CardId, x: number, cy: number, size: number) => {
        const known = !(isEvo(id) || isMaha(id)) || !!codex[id as keyof typeof codex];
        const im = this.add.image(x, cy, AU, `sk_${id}`).setDepth(21);
        im.setScale(size / im.height);
        if (!known) im.setTint(0x6f6aa8).setAlpha(0.75);
        im.setInteractive({ useHandCursor: true });
        im.on('pointerup', () => this.show(id, known, H));
        return im;
      };
      const s = Math.min(66, rowH * 0.42);
      const branch = (e: 'a' | 'b', cy: number) => {
        const ev = EVOS[def[e]];
        cell(ev.a, 74, cy, s);
        label(this, 116, cy, '+', { size: 30, color: '#FFF4DC' }).setDepth(21);
        cell(ev.b, 158, cy, s);
        label(this, 206, cy, '→', { size: 30, color: '#FFC93C' }).setDepth(21);
        cell(ev.id, 256, cy, s * 1.12);
        label(this, 300, cy, t(`bhoot.sk.${ev.id}.n`), {
          size: 23,
          color: '#FFF4DC',
          maxWidth: 140,
        })
          .setOrigin(0, 0.5)
          .setDepth(21);
      };
      const dy = rowH * 0.22;
      branch('a', y - dy);
      branch('b', y + dy);
      g.lineStyle(4, 0xffc93c, 0.8);
      g.beginPath();
      g.moveTo(446, y - dy);
      g.lineTo(464, y - dy);
      g.lineTo(464, y + dy);
      g.lineTo(446, y + dy);
      g.strokePath();
      g.lineBetween(464, y, 486, y);
      const big = cell(m, 590, y - 14, Math.min(124, rowH * 0.72));
      if (codex[m]) glowPulse(big, { color: 0xc58cff, scale: 1.25, alpha: 0.6 });
      label(this, 590, y + rowH / 2 - 26, t(`bhoot.sk.${m}.n`), {
        size: 25,
        color: codex[m] ? '#FFC93C' : '#B9B2E4',
        maxWidth: 200,
      }).setDepth(22);
    });
    this.info = this.add.container(W / 2, H - 88).setDepth(30);
    this.info.add(
      label(this, 0, 0, t('bhoot.codexHint'), { size: 27, color: '#FFF4DC', wrap: W - 90 }),
    );
  }

  private show(id: CardId, known: boolean, H: number) {
    Sfx.play('card', { volume: 0.6 });
    const W = this.scale.width;
    this.info.destroy();
    const g = this.add.graphics();
    g.fillStyle(0xfff4dc, 1).fillRoundedRect(-335, -68, 670, 136, 26);
    g.lineStyle(5, 0x1d2b53, 1).strokeRoundedRect(-335, -68, 670, 136, 26);
    const im = this.add.image(-270, 0, AU, `sk_${id}`);
    im.setScale(100 / im.height);
    const name = label(this, -204, -36, t(`bhoot.sk.${id}.n`), {
      size: 34,
      color: '#1D2B53',
      maxWidth: 380,
    }).setOrigin(0, 0.5);
    const d = label(this, -204, 18, t(`bhoot.sk.${id}.d`), {
      size: 24,
      color: '#5a6690',
      stroke: false,
      align: 'left',
      wrap: 520,
    }).setOrigin(0, 0.5);
    this.info = this.add.container(W / 2, H - 88, [g, im, name, d]).setDepth(30);
    if (!known)
      this.info.add(
        label(this, 316, -40, t('bhoot.notYet'), {
          size: 22,
          color: '#E84A7F',
          stroke: false,
        }).setOrigin(1, 0.5),
      );
    this.info.setScale(0.9);
    this.tweens.add({ targets: this.info, scale: 1, duration: 200, ease: 'Back.Out' });
  }
}
