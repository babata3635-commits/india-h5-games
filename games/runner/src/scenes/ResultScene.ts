import Phaser from 'phaser';
import { GAME_CONFIG } from '../../game.config';
import { Sfx } from '../../../_kit/src/audio';
import { confetti, fadeIn, goto } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { loadJSON, saveJSON } from '../../../_kit/src/storage';
import { iconButton, label, makeButton, makePanel, popIn, sunPill } from '../../../_kit/src/ui';
import { COIN_SCORE } from '../logic/course';
import { Backdrop } from '../world';

export interface ResultData {
  meters: number;
  coins: number;
  bonus: number;
  score: number;
}

export class ResultScene extends Phaser.Scene {
  private backdrop!: Backdrop;

  constructor() {
    super('Result');
  }

  create(data: ResultData) {
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    this.backdrop = new Backdrop(this);
    this.add.rectangle(0, 0, W, H, 0x101a36, 0.45).setOrigin(0);

    const bestKey = `${GAME_CONFIG.gameId}:best`;
    const prev = loadJSON<number>(bestKey, 0);
    const isBest = data.score > prev;
    if (isBest) saveJSON(bestKey, data.score);

    const landscape = W > H;
    const panel = this.add.container(W / 2, H / 2 + (landscape ? 20 : 0));
    const ph = landscape ? 600 : 760;
    panel.add(makePanel(this, 600, ph));
    const top = -ph / 2;
    panel.add(label(this, 0, top + 70, t('gameover.title'), { size: 60, color: '#1D2B53' }));

    const rows: Array<[string, string]> = [
      [t('runner.result.distance'), t('runner.distance', { meters: num(data.meters) })],
      [t('runner.result.coins'), `${num(data.coins)} × ${COIN_SCORE}`],
    ];
    if (data.bonus > 0) rows.push([t('runner.result.bonus'), `+${num(data.bonus)}`]);
    let y = top + 160;
    for (const [k, v] of rows) {
      panel.add(
        label(this, -240, y, k, { size: 34, color: '#5a6690', stroke: false }).setOrigin(0, 0.5),
      );
      panel.add(label(this, 240, y, v, { size: 38, color: '#1D2B53' }).setOrigin(1, 0.5));
      y += 58;
    }
    const line = this.add.rectangle(0, y - 14, 480, 4, 0x1d2b53, 0.15);
    panel.add(line);
    y += 60;
    panel.add(
      label(this, 0, y - 44, t('runner.result.total'), {
        size: 30,
        color: '#5a6690',
        stroke: false,
      }),
    );
    const scoreTx = label(this, 0, y + 20, '0', { size: 96, color: '#F2542D', stroke: false });
    panel.add(scoreTx);
    this.tweens.addCounter({
      from: 0,
      to: data.score,
      duration: 900,
      delay: 350,
      ease: 'Cubic.Out',
      onUpdate: (tw) => scoreTx.setText(num(tw.getValue() ?? 0)),
      onComplete: () => {
        scoreTx.setText(num(data.score));
        if (isBest && data.score > 0) {
          const nb = label(this, 0, y + 92, t('gameover.newBest'), {
            size: 40,
            color: '#E84A7F',
            stroke: false,
          });
          panel.add(nb);
          this.tweens.add({ targets: nb, scale: 1.15, duration: 400, yoyo: true, repeat: -1 });
          confetti(this);
          Sfx.play('win');
        }
      },
    });
    if (!isBest) {
      panel.add(
        label(this, 0, y + 92, `${t('common.best')}  ${num(Math.max(prev, data.score))}`, {
          size: 32,
          color: '#5a6690',
          stroke: false,
        }),
      );
    }

    panel.add(
      makeButton(this, -44, ph / 2 - 90, t('common.playAgain'), () => goto(this, 'Game', {}), {
        width: 400,
        height: 108,
        icon: 'btn_retry',
      }),
    );
    panel.add(iconButton(this, 222, ph / 2 - 92, 'btn_home', () => goto(this, 'Menu'), 96));
    popIn(this, panel);
    sunPill(this, 20, 62);
    if (!isBest) Sfx.play('lose', { volume: 0.5 });
  }

  override update(_time: number, delta: number) {
    this.backdrop.scroll((120 * delta) / 1000, delta);
  }
}
