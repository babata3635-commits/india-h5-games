import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { burst, fadeIn, goto, INK } from '../../../_kit/src/fx';
import { ambient, punch, ring, vignette } from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { coinPill } from '../../../_kit/src/tdui';
import { iconButton, label, makeButton, makePanel, toast } from '../../../_kit/src/ui';
import { fmtBig } from '../../../_kit/src/td';
import {
  buyLine,
  canBuy,
  lineCost,
  lineLevel,
  LINES,
  lineValue,
  startPicksAt,
  type LineId,
} from '../logic/karkhana';
import { loadSave, storeSave } from '../store';
import { addChapterBg, AU } from './common';

const pct = (v: number) => `+${num(Math.round((v - 1) * 100))}%`;

/** Karkhana 工坊：四条永久升级。 */
export class WorkshopScene extends Phaser.Scene {
  constructor() {
    super('Workshop');
  }

  create() {
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    addChapterBg(this, 'gali');
    this.add.rectangle(0, 0, W, H, 0x120c30, 0.55).setOrigin(0).setDepth(5);
    ambient(this, 'dust', { depth: 6 });
    vignette(this, { depth: 6 });
    const save = loadSave();
    iconButton(this, 62, 62, 'btn_home', () => goto(this, 'Menu'), 76).setDepth(20);
    label(this, W / 2 - 20, 62, t('td.workshop'), {
      size: 50,
      color: '#FFC93C',
      maxWidth: 300,
    }).setDepth(20);
    const pill = coinPill(this, W - 232, 62, ['fx-coin', '__BASE'], save.gold);
    pill.icon.setScale(0.72);
    label(this, W / 2, 144, t('td.workshopHint'), {
      size: 26,
      color: '#FFF4DC',
      wrap: W - 80,
    }).setDepth(20);

    const rowH = Math.min(250, (H - 230) / LINES.length);
    const refreshers: Array<() => void> = [];
    LINES.forEach((l, i) => {
      const y = 210 + rowH * (i + 0.5);
      const c = this.add.container(W / 2, y).setDepth(20);
      c.add(makePanel(this, 672, rowH - 18));
      const icon = this.add.image(-258, -6, AU, `kk_${l.id}`).setScale(1.05);
      c.add(icon);
      c.add(
        label(this, -176, -rowH * 0.27, t(`bhoot.kk.${l.id}.n`), {
          size: 38,
          color: INK,
          stroke: false,
          maxWidth: 300,
        }).setOrigin(0, 0.5),
      );
      const lvTx = label(this, 300, -rowH * 0.27, '', {
        size: 28,
        color: '#7B4FC9',
        stroke: false,
      }).setOrigin(1, 0.5);
      c.add(lvTx);
      const info = label(this, -176, 2, '', {
        size: 26,
        color: '#5a6690',
        stroke: false,
        align: 'left',
      }).setOrigin(0, 0.5);
      c.add(info);
      const bar = this.add.graphics();
      c.add(bar);
      const btn = makeButton(
        this,
        205,
        rowH * 0.16,
        '●00000',
        () => {
          if (!buyLine(save, l.id)) {
            toast(this, t('td.needGold'));
            return;
          }
          storeSave(save);
          Sfx.play('levelup', { rate: 1.1, volume: 0.6 });
          ring(this, W / 2 - 258, y, { color: 0xffc93c, to: 110, depth: 30 });
          burst(this, W / 2 - 258, y, 'fx-star', 14, { tint: [0xffc93c, 0xfff4dc] }, 31);
          punch(icon);
          pill.set(save.gold);
          refreshers.forEach((f) => f());
        },
        { width: 210, height: 82, fontSize: 30 },
      );
      c.add(btn);
      const refresh = () => {
        const lv = lineLevel(save, l.id);
        const maxed = lv >= l.max;
        lvTx.setText(`${t('td.lv', { n: num(lv) })} / ${num(l.max)}`);
        info.setText(this.effect(l.id, lv, maxed));
        info.setScale(1);
        if (info.width > 270) info.setScale(270 / info.width);
        const bw = 270;
        bar.clear();
        bar.fillStyle(0x1d2b53, 0.25).fillRoundedRect(-176, rowH * 0.23, bw, 16, 8);
        if (lv > 0)
          bar
            .fillStyle(0x5bba47, 1)
            .fillRoundedRect(-176, rowH * 0.23, Math.max(16, (bw * lv) / l.max), 16, 8);
        btn.label.setText(maxed ? 'MAX' : `● ${fmtBig(lineCost(save, l.id))}`);
        btn.setEnabled(!maxed && canBuy(save, l.id));
      };
      refreshers.push(refresh);
      refresh();
    });
  }

  private effect(id: LineId, lv: number, maxed: boolean) {
    const a = pct(lineValue(id, lv));
    const s = maxed ? a : `${a}  →  ${pct(lineValue(id, lv + 1))}`;
    if (id !== 'taleem') return `${t(`bhoot.kk.${id}.d`)}\n${s}`;
    return `${t('bhoot.kk.taleem.d')} ${s}\n${t('bhoot.startCards', { n: num(startPicksAt(lv)) })}`;
  }
}
