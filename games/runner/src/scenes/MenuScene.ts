import Phaser from 'phaser';
import { GAME_CONFIG } from '../../game.config';
import { fadeIn, goto } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { priceOf, sdkReady, spend } from '../../../_kit/src/sdk';
import { loadJSON } from '../../../_kit/src/storage';
import { roomFromUrl } from '../../../_kit/src/party';
import { autoJoin, openFriendsBattle } from '../../../_kit/src/partyui';
import { label, makeButton, audioButtons, spendButton, sunPill, toast } from '../../../_kit/src/ui';
import { Backdrop, layout } from '../world';

export class MenuScene extends Phaser.Scene {
  private backdrop!: Backdrop;

  constructor() {
    super('Menu');
  }

  create() {
    // 点邀请链接进来：直接进房间
    if (autoJoin(this, roomFromUrl())) return;
    const { W, H, portrait, groundY } = layout(this);
    fadeIn(this);
    this.backdrop = new Backdrop(this);

    // 标题
    const titleY = portrait ? H * 0.19 : H * 0.24;
    const titleX = portrait ? W / 2 : W * 0.3;
    const [w1, w2] = GAME_CONFIG.title.split(' ');
    const title = this.add.container(titleX, titleY);
    const l1 = label(this, -30, -62, w1 ?? '', {
      size: 132,
      color: '#FFC93C',
      strokeThickness: 18,
    });
    const l2 = label(this, 30, 62, w2 ?? '', { size: 148, color: '#FFFFFF', strokeThickness: 18 });
    const tiffin = this.add
      .image(l1.width / 2 + 40, -84, 'runner', 'pick_tiffin')
      .setScale(1.15)
      .setAngle(14);
    title.add([l1, l2, tiffin]);
    title.setAngle(-4).setScale(0);
    this.tweens.add({
      targets: title,
      scale: portrait ? 1 : 0.86,
      duration: 600,
      ease: 'Back.Out',
      delay: 100,
    });
    this.tweens.add({
      targets: tiffin,
      angle: 24,
      y: tiffin.y - 10,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    if (portrait)
      label(this, titleX, titleY + 180, t('games.runner.short'), {
        size: 30,
        wrap: Math.min(W - 80, 560),
      });

    // 主角原地奔跑
    const heroX = portrait ? W * 0.5 : W * 0.3;
    const hero = this.add
      .sprite(heroX, groundY, 'runner', 'hero_run_0')
      .setOrigin(0.5, 0.92)
      .setScale(portrait ? 1.5 : 1.15);
    hero.play('hero-run');
    this.add
      .particles(heroX - 60, groundY - 6, 'fx-dust', {
        speedX: { min: -260, max: -140 },
        speedY: { min: -70, max: -10 },
        scale: { start: 0.7, end: 0 },
        alpha: { start: 0.7, end: 0 },
        lifespan: 420,
        frequency: 90,
      })
      .setDepth(-1);

    const btnX = portrait ? W / 2 : W * 0.72;
    const btnY = portrait ? groundY + Math.min(110, (H - groundY) * 0.34) : H * 0.42;
    const play = makeButton(this, btnX, btnY, t('common.play'), () => goto(this, 'Game', {}), {
      width: 400,
      height: 120,
      icon: 'btn_play',
    });
    this.tweens.add({
      targets: play,
      scale: 1.05,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    // 好友对战：同一条赛道限时比分
    makeButton(this, btnX, btnY + 118, `⚔ ${t('party.battle')}`, () => openFriendsBattle(this), {
      width: 400,
      height: 84,
      fontSize: 30,
    });

    // 开局护盾（花 Sun）
    if (sdkReady() && priceOf('shield') !== undefined) {
      let busy = false;
      spendButton(
        this,
        btnX,
        btnY + 214,
        'shield',
        undefined,
        () => {
          if (busy) return;
          busy = true;
          void spend('shield').then((r) => {
            busy = false;
            if (r === 'ok') goto(this, 'Game', { startShield: true });
            else if (r === 'error') toast(this, t('spend.error'));
          });
        },
        { width: 400, height: 84, style: 'secondary' },
      );
    }

    const best = loadJSON<number>(`${GAME_CONFIG.gameId}:best`, 0);
    if (best > 0) {
      label(this, btnX, btnY - 100, `${t('common.best')}  ${num(best)}`, {
        size: 36,
        color: '#FFF4DC',
      });
    }

    sunPill(this, 20, 62);
    audioButtons(this, W - 62, 62, 76);
  }

  override update(_time: number, delta: number) {
    this.backdrop.scroll((420 * delta) / 1000, delta);
  }
}
