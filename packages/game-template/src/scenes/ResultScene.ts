import Phaser from 'phaser';
import { GAME_CONFIG } from '../../game.config';
import { Backdrop } from '../core/backdrop';
import { FONT, fadeIn, goto } from '../core/fx';
import { t } from '../core/i18n';
import { getLevel } from '../core/levels';
import { Sfx } from '../core/sfx';
import { loadJSON, saveJSON } from '../core/storage';
import { makeButton, makePanel, popIn } from '../core/ui';

export interface ResultData {
  mode: 'over' | 'complete';
  level: number;
  score: number;
}

/** 结算页：分数滚动、最高分、下一关/再来一局。 */
export class ResultScene extends Phaser.Scene {
  private backdrop!: Backdrop;

  constructor() {
    super('Result');
  }

  create(data: ResultData) {
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    this.backdrop = new Backdrop(this, getLevel(data.level).sky);
    this.add.rectangle(0, 0, W, H, 0x12081f, 0.45).setOrigin(0);

    const bestKey = `${GAME_CONFIG.gameId}:best`;
    const prevBest = loadJSON<number>(bestKey, 0);
    const isBest = data.score > prevBest;
    if (isBest) saveJSON(bestKey, data.score);

    const complete = data.mode === 'complete';
    const panel = this.add.container(W / 2, H / 2);
    panel.add(makePanel(this, 600, 720));

    const hero = this.add.image(0, -330, complete ? 'hero-jump' : 'hero-hurt').setScale(1.3);
    panel.add(hero);
    this.tweens.add({
      targets: hero,
      y: hero.y - 16,
      angle: complete ? 6 : -4,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    panel.add(
      this.add
        .text(0, -200, complete ? t('common.level_complete') : t('common.game_over'), {
          fontFamily: FONT,
          fontSize: '60px',
          fontStyle: 'bold',
          color: complete ? '#b8ffcf' : '#ffd6d6',
          stroke: '#1b0d2e',
          strokeThickness: 8,
        })
        .setOrigin(0.5),
    );
    panel.add(
      this.add
        .text(0, -130, t('common.level', { n: data.level }), {
          fontFamily: FONT,
          fontSize: '34px',
          color: '#cdb8f0',
        })
        .setOrigin(0.5),
    );
    panel.add(
      this.add
        .text(0, -70, t('common.score'), { fontFamily: FONT, fontSize: '32px', color: '#ffe6a8' })
        .setOrigin(0.5),
    );
    const scoreText = this.add
      .text(0, 0, '0', {
        fontFamily: FONT,
        fontSize: '104px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#7a2b06',
        strokeThickness: 10,
      })
      .setOrigin(0.5);
    panel.add(scoreText);

    const bestText = this.add
      .text(
        0,
        78,
        isBest
          ? `★ ${t('common.new_best')} ★`
          : `${t('common.best')}  ${prevBest.toLocaleString('en-US')}`,
        {
          fontFamily: FONT,
          fontSize: '34px',
          fontStyle: 'bold',
          color: isBest ? '#ffe066' : '#cdb8f0',
        },
      )
      .setOrigin(0.5)
      .setAlpha(0);
    panel.add(bestText);

    const main = complete
      ? makeButton(
          this,
          0,
          190,
          t('common.next_level'),
          () => goto(this, 'Game', { level: data.level + 1, score: data.score }),
          { width: 460, icon: '▶' },
        )
      : makeButton(
          this,
          0,
          190,
          t('common.retry'),
          () => goto(this, 'Game', { level: data.level, score: 0 }),
          { width: 460, icon: '↻' },
        );
    panel.add(main);
    panel.add(
      makeButton(this, 0, 300, t('common.home'), () => goto(this, 'Menu'), {
        width: 460,
        height: 84,
        fontSize: 36,
        color: 0x8f7bd6,
        textColor: '#ffffff',
      }),
    );
    popIn(this, panel, 150);

    // 分数滚动
    const counter = { v: 0 };
    this.tweens.add({
      targets: counter,
      v: data.score,
      delay: 450,
      duration: Math.min(1400, 400 + data.score),
      ease: 'Cubic.Out',
      onUpdate: () => scoreText.setText(Math.floor(counter.v).toLocaleString('en-US')),
      onComplete: () => {
        scoreText.setText(data.score.toLocaleString('en-US'));
        this.tweens.add({ targets: scoreText, scale: 1.15, duration: 120, yoyo: true });
        this.tweens.add({ targets: bestText, alpha: 1, duration: 250 });
        if (isBest || complete) {
          Sfx.play('win');
          this.add
            .particles(W / 2, H / 2 - 20, 'fx-star', {
              speed: { min: 200, max: 520 },
              angle: { min: 0, max: 360 },
              scale: { start: 0.7, end: 0 },
              rotate: { min: 0, max: 360 },
              tint: [0xffe066, 0xff9f1c, 0xffffff, 0x7ae7ff],
              lifespan: 900,
              gravityY: 500,
              emitting: false,
            })
            .explode(40);
        }
      },
    });
  }

  override update(_time: number, delta: number) {
    this.backdrop.scroll((60 * delta) / 1000, delta);
  }
}
