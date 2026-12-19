import Phaser from 'phaser';
import type { HiloView, RoundView, WagerInfo } from '@khelo/sun-sdk';
import { GAME_CONFIG } from '../../game.config';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { FONT, INK, burst, confetti, fadeIn, floatText } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { SunSDK } from '../../../_kit/src/sdk';
import { loadJSON, saveJSON } from '../../../_kit/src/storage';
import {
  iconButton,
  label,
  makeButton,
  makePanel,
  popIn,
  audioButtons,
  sunPill,
  toast,
  type GameButton,
  maxToggle,
} from '../../../_kit/src/ui';
import {
  Wager,
  ageGate,
  failText,
  footerNote,
  showModal,
  stakePicker,
  type WagerFail,
} from '../../../_kit/src/wager';
import { multText, pctText, schemeOf } from '../kites';

type Round = RoundView<HiloView>;
type Phase = 'idle' | 'busy' | 'playing' | 'over';

const STAKE_KEY = 'hilo:stake';
const KITE_SCALE = 1.12;

/**
 * Patang Hi-Lo：一屏完成。
 * idle：选押注额 → Fly（服务端开局、扣押注、亮出第一只风筝）
 * playing：Higher / Lower / Swap / Collect，每一步结果都由服务端给出，这里只负责演出。
 */
export class PlayScene extends Phaser.Scene {
  private wager = new Wager<HiloView>(GAME_CONFIG.gameId);
  private info: WagerInfo | null = null;
  private round: Round | null = null;
  private phase: Phase = 'idle';
  private stake = 1000;

  private W = 720;
  private H = 1280;
  private KX = 360;
  private KY = 360;
  private kite!: Phaser.GameObjects.Container;
  private flyer!: Phaser.GameObjects.Image;
  private string!: Phaser.GameObjects.Graphics;
  private stringOn = true;
  private history!: Phaser.GameObjects.Container;
  private potBox!: Phaser.GameObjects.Container;
  private potText!: Phaser.GameObjects.Text;
  private streakText!: Phaser.GameObjects.Text;
  private luckyHint!: Phaser.GameObjects.Text;
  private shownPot = 0;
  private title!: Phaser.GameObjects.Container;
  private idleUI!: Phaser.GameObjects.Container;
  private playUI!: Phaser.GameObjects.Container;
  private hiBtn!: GameButton;
  private loBtn!: GameButton;
  private hiSub!: Phaser.GameObjects.Text;
  private loSub!: Phaser.GameObjects.Text;
  private collectBtn!: GameButton;
  private swapBtn!: GameButton;
  private limitText!: Phaser.GameObjects.Text;
  private openPause!: () => void;
  private overlay: Phaser.GameObjects.Container | null = null;

  constructor() {
    super('Play');
  }

  create() {
    const { width: W, height: H } = this.scale;
    this.W = W;
    this.H = H;
    this.KX = W / 2;
    this.KY = Math.round(H * 0.29);
    this.phase = 'idle';
    this.round = null;
    this.overlay = null;
    fadeIn(this);
    (window as unknown as { __hilo?: PlayScene }).__hilo = this;

    // 背景：天空按高度铺满，屋顶贴底
    const sky = this.add.image(W / 2, 0, 'bg_sky').setOrigin(0.5, 0);
    sky.setScale(Math.max(W / sky.width, H / sky.height));
    this.add
      .image(W / 2, H, 'roof')
      .setOrigin(0.5, 1)
      .setScale(W / 720);

    this.string = this.add.graphics().setDepth(5);
    this.flyer = this.add
      .image(130, H - 30, 'hilo', 'flyer_0')
      .setOrigin(0.5, 1)
      .setScale(1.25)
      .setDepth(6);
    this.time.addEvent({
      delay: 650,
      loop: true,
      callback: () => {
        const f = this.flyer.frame.name;
        if (f === 'flyer_0') this.flyer.setFrame('flyer_1');
        else if (f === 'flyer_1') this.flyer.setFrame('flyer_0');
      },
    });

    this.kite = this.makeKite(null).setDepth(10);
    this.kite.setPosition(this.KX, this.KY + 30);
    this.sway(this.kite);

    this.title = this.add.container(W / 2, 150).setDepth(20);
    this.title.add(
      label(this, -60, -40, t('hilo.title1'), { size: 96, color: '#FFFFFF', strokeThickness: 16 }),
    );
    this.title.add(
      label(this, 70, 46, t('hilo.title2'), { size: 104, color: '#FFC93C', strokeThickness: 16 }),
    );
    this.title.setAngle(-3);
    this.tweens.add({
      targets: this.title,
      scale: { from: 0, to: 1 },
      duration: 500,
      ease: 'Back.Out',
    });

    this.makeRays();
    this.history = this.add.container(W / 2, this.KY + 238).setDepth(20);
    this.buildPot();
    this.buildIdleUI();
    this.buildPlayUI();
    this.showIdle(false);

    sunPill(this, 20, 56);
    maxToggle(this, GAME_CONFIG.gameId, {
      canToggle: () => this.phase === 'idle' || this.phase === 'over',
    });
    audioButtons(this, W - 128, 56, 64).setDepth(500);
    iconButton(this, W - 52, 56, 'btn_pause', () => this.openPause(), 64).setDepth(500);
    iconButton(this, W - 272, 56, 'hint', () => this.showRules(), 58).setDepth(500);
    this.openPause = bindPause(this, { home: 'Play' });
    footerNote(this);

    // SDK 就绪后：18+ 提示 → 看看有没有没下完的局
    void this.wager.info().then((info) => {
      this.info = info;
      if (info) this.applyInfo(info);
      ageGate(this, info, () => void this.tryResume());
    });

    this.events.on(Phaser.Scenes.Events.UPDATE, () => this.drawString());
  }

  // ------------------------------------------------------------ 画面元素

  /** 幸运风筝背后的金色光芒（程序生成一次）。 */
  private makeRays() {
    if (this.textures.exists('hilo-rays')) return;
    const R = 260;
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    for (let i = 0; i < 16; i++) {
      const a0 = (i / 16) * Math.PI * 2;
      const a1 = a0 + Math.PI / 16;
      g.fillStyle(i % 2 ? 0xfff3b0 : 0xffc93c, 0.55);
      g.beginPath();
      g.moveTo(R, R);
      g.lineTo(R + Math.cos(a0) * R, R + Math.sin(a0) * R);
      g.lineTo(R + Math.cos(a1) * R, R + Math.sin(a1) * R);
      g.closePath();
      g.fillPath();
    }
    for (let r = 150; r > 0; r -= 10) {
      g.fillStyle(0xfff6c8, 0.05);
      g.fillCircle(R, R, r);
    }
    g.generateTexture('hilo-rays', R * 2, R * 2);
    g.destroy();
  }

  private makeKite(n: number | null, boost = 0) {
    const c = this.add.container(0, 0);
    if (boost > 1) {
      const rays = this.add.image(0, -10, 'hilo-rays').setScale(0.95);
      c.add(rays);
      this.tweens.add({ targets: rays, angle: 360, duration: 9000, repeat: -1 });
      this.tweens.add({
        targets: rays,
        scale: 1.08,
        duration: 600,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    }
    const img = this.add.image(0, 0, 'hilo', n === null ? 'kite_back' : schemeOf(n));
    if (boost > 1) img.setTint(0xffe9a0, 0xffe9a0, 0xffc93c, 0xffc93c);
    c.add(img);
    if (n !== null) {
      c.add(
        this.add
          .text(0, -14, String(n), {
            fontFamily: FONT,
            fontSize: n >= 10 ? '80px' : '92px',
            fontStyle: 'bold',
            color: INK,
          })
          .setOrigin(0.5),
      );
    }
    if (boost > 1) {
      const tag = this.add.container(86, 70);
      tag.add(this.add.circle(0, 0, 44, 0xf2542d).setStrokeStyle(6, 0xffffff));
      tag.add(
        this.add
          .text(0, -2, `×${boost}`, {
            fontFamily: FONT,
            fontSize: boost >= 10 ? '34px' : '40px',
            fontStyle: 'bold',
            color: '#FFFFFF',
          })
          .setOrigin(0.5),
      );
      tag.setAngle(12);
      c.add(tag);
    }
    c.setScale(KITE_SCALE);
    c.setData('n', n);
    return c;
  }

  private sway(k: Phaser.GameObjects.Container) {
    this.tweens.killTweensOf(k);
    k.setAngle(-3);
    this.tweens.add({
      targets: k,
      angle: 3,
      duration: 1300,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    this.tweens.add({
      targets: k,
      y: k.y - 12,
      duration: 1700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
  }

  /**
   * 等服务器出结果的这一小段：风筝被线猛拽、来回抖，小孩做拉线动作。
   * 点下去马上有反应，不再是按钮变灰、画面不动地干等（结果由服务器产生，这段等待省不掉）。
   * 返回的函数用来收尾；之后要么换新风筝，要么恢复平时的轻轻摇摆。
   */
  private tug() {
    const k = this.kite;
    const baseY = k.y;
    this.tweens.killTweensOf(k);
    Sfx.play('whoosh', { volume: 0.35, rate: 1.3 });
    vibrate(10);
    this.flyer.setFrame('flyer_1');
    const pull = this.tweens.add({
      targets: k,
      y: baseY - 26,
      angle: { from: -7, to: 7 },
      duration: 170,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    return (resumeSway: boolean) => {
      pull.stop();
      if (resumeSway && this.kite === k && k.active) {
        k.y = baseY;
        this.sway(k);
      }
    };
  }

  /** 风筝线：从小孩的手到风筝尾巴，带一点下垂。 */
  private drawString() {
    const g = this.string;
    g.clear();
    if (!this.stringOn || !this.kite?.active) return;
    const hx = this.flyer.x + 34;
    const hy = this.flyer.y - 160;
    const a = Phaser.Math.DegToRad(this.kite.angle);
    const ty = 118 * this.kite.scaleY;
    const kx = this.kite.x - Math.sin(a) * ty;
    const ky = this.kite.y + Math.cos(a) * ty;
    const curve = new Phaser.Curves.QuadraticBezier(
      new Phaser.Math.Vector2(hx, hy),
      new Phaser.Math.Vector2((hx + kx) / 2 + 40, Math.max(hy, ky) + 30),
      new Phaser.Math.Vector2(kx, ky),
    );
    g.lineStyle(3, 0xffffff, 0.95);
    curve.draw(g, 24);
  }

  private buildPot() {
    const { W } = this;
    const y = Math.round(this.H * 0.54);
    const c = this.add.container(W / 2, y).setDepth(30);
    c.add(makePanel(this, 560, 132));
    c.add(this.add.image(-200, 0, 'hilo', 'potli').setScale(0.82));
    c.add(
      this.add
        .text(-130, -34, t('hilo.pot'), {
          fontFamily: FONT,
          fontSize: '28px',
          fontStyle: 'bold',
          color: '#7A6A55',
        })
        .setOrigin(0, 0.5),
    );
    this.potText = this.add
      .text(-130, 14, '0', { fontFamily: FONT, fontSize: '58px', fontStyle: 'bold', color: INK })
      .setOrigin(0, 0.5);
    this.streakText = this.add
      .text(250, 0, '', {
        fontFamily: FONT,
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#F2542D',
        align: 'right',
      })
      .setOrigin(1, 0.5);
    c.add([this.potText, this.streakText]);
    this.potBox = c;
  }

  private setPot(pot: number, streak: number, animate: boolean) {
    const from = this.shownPot;
    this.shownPot = pot;
    if (animate && pot !== from) {
      this.tweens.addCounter({
        from,
        to: pot,
        duration: 600,
        ease: 'Cubic.Out',
        onUpdate: (tw) => this.potText.setText(num(tw.getValue() ?? pot)),
      });
      this.tweens.add({
        targets: this.potBox,
        scale: { from: 1.08, to: 1 },
        duration: 300,
        ease: 'Back.Out',
      });
    } else this.potText.setText(num(pot));
    this.streakText.setText(streak > 0 ? t('hilo.streak', { n: streak }) : '');
  }

  private buildIdleUI() {
    const { W, H } = this;
    const c = this.add.container(0, 0).setDepth(40);
    const saved = loadJSON<number>(STAKE_KEY, 1000);
    const stakes = [500, 1000, 2000, 5000, 10_000];
    this.stake = stakes.includes(saved) ? saved : 1000;
    const y = Math.round(H * 0.665);
    this.luckyHint = label(this, W / 2, y - 150, t('hilo.luckyHint', { max: 25 }), {
      size: 30,
      color: '#FFC93C',
    });
    this.tweens.add({
      targets: this.luckyHint,
      scale: 1.06,
      duration: 800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    c.add(this.luckyHint);
    c.add(label(this, W / 2, y - 66, t('wager.stake'), { size: 32 }));
    const picker = stakePicker(this, W / 2, y, stakes, this.stake, (v) => {
      this.stake = v;
      saveJSON(STAKE_KEY, v);
    });
    c.add(picker.container);
    c.setData('picker', picker);
    this.limitText = label(this, W / 2, y + 62, '', { size: 24 }).setAlpha(0.9);
    c.add(this.limitText);
    const fly = makeButton(this, W / 2 + 90, H - 200, t('hilo.fly'), () => void this.fly(), {
      width: 400,
      height: 116,
      icon: 'btn_play',
    });
    this.tweens.add({
      targets: fly,
      scale: 1.05,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    c.add(fly);
    this.idleUI = c;
  }

  /** 后台改了押注范围时，重建押注条。 */
  private applyInfo(info: WagerInfo) {
    const old = this.idleUI.getData('picker') as { container: Phaser.GameObjects.Container };
    const y = old.container.y;
    old.container.destroy();
    const stakes = info.stakes.length ? info.stakes : [info.minStake];
    if (!stakes.includes(this.stake)) this.stake = stakes[Math.min(1, stakes.length - 1)]!;
    const picker = stakePicker(this, this.W / 2, y, stakes, this.stake, (v) => {
      this.stake = v;
      saveJSON(STAKE_KEY, v);
    });
    this.idleUI.add(picker.container);
    this.idleUI.setData('picker', picker);
    const max = this.luckyMax();
    this.luckyHint.setVisible(max > 1).setText(t('hilo.luckyHint', { max }));
    this.limitText.setText(
      info.dailyLossCap > 0
        ? t('wager.limitLine', { used: num(info.lossToday), cap: num(info.dailyLossCap) })
        : '',
    );
  }

  private buildPlayUI() {
    const { W, H } = this;
    const c = this.add.container(0, 0).setDepth(40);
    const y = Math.round(H * 0.665);
    const mk = (x: number, txt: string, guess: 'hi' | 'lo', style: 'primary' | 'secondary') => {
      const b = makeButton(this, x, y, txt, () => void this.guess(guess), {
        width: 316,
        height: 118,
        style,
        fontSize: 40,
      });
      const arrow = this.add
        .image(-118, -6, 'hilo', guess === 'hi' ? 'arrow_up' : 'arrow_down')
        .setScale(0.52);
      b.add(arrow);
      b.label.setX(b.label.x + 24);
      this.tweens.add({
        targets: arrow,
        y: guess === 'hi' ? -12 : 0,
        duration: 500,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
      return b;
    };
    this.hiBtn = mk(W / 2 - 166, t('hilo.higher'), 'hi', 'primary');
    this.loBtn = mk(W / 2 + 166, t('hilo.lower'), 'lo', 'secondary');
    const sub = (x: number) => label(this, x, y + 82, '', { size: 26, color: '#FFFFFF' });
    this.hiSub = sub(W / 2 - 166);
    this.loSub = sub(W / 2 + 166);
    this.collectBtn = makeButton(
      this,
      W - 215,
      H - 214,
      t('hilo.collect'),
      () => void this.cashOut(),
      {
        width: 390,
        height: 108,
        price: 0,
      },
    );
    this.swapBtn = makeButton(
      this,
      W - 215,
      H - 104,
      t('hilo.swap', { n: 1 }),
      () => void this.swap(),
      {
        width: 390,
        height: 80,
        style: 'plain',
        fontSize: 30,
      },
    );
    c.add([this.hiBtn, this.loBtn, this.hiSub, this.loSub, this.collectBtn, this.swapBtn]);
    this.playUI = c;
  }

  // ------------------------------------------------------------ 状态切换

  private showIdle(animate = true) {
    this.phase = 'idle';
    this.playUI.setVisible(false);
    this.idleUI.setVisible(true);
    this.potBox.setVisible(false);
    this.title.setVisible(true);
    this.history.removeAll(true);
    if (animate) {
      this.title.setScale(0);
      this.tweens.add({ targets: this.title, scale: 1, duration: 450, ease: 'Back.Out' });
      this.replaceKite(null);
    }
    this.flyer.setFrame('flyer_0');
  }

  private showPlaying() {
    this.phase = 'playing';
    this.idleUI.setVisible(false);
    this.title.setVisible(false);
    this.playUI.setVisible(true);
    this.potBox.setVisible(true);
    this.refreshButtons();
  }

  /** 按服务端给的视图刷新按钮上的倍数、概率、可用状态。 */
  private refreshButtons() {
    const r = this.round;
    if (!r) return;
    const s = r.state;
    const busy = this.phase !== 'playing';
    const set = (b: GameButton, sub: Phaser.GameObjects.Text, o: HiloView['hi'], word: string) => {
      if (o) {
        b.label.setText(`${word} ${multText(o.x100)}`);
        sub.setText(t('hilo.chance', { pct: pctText(o.chance) }));
      } else {
        b.label.setText(word);
        sub.setText('—');
      }
      b.setEnabled(!!o && !busy);
      const max = 316 - 120;
      b.label.setScale(1);
      if (b.label.width > max) b.label.setScale(max / b.label.width);
    };
    set(this.hiBtn, this.hiSub, s.hi, t('hilo.higher'));
    set(this.loBtn, this.loSub, s.lo, t('hilo.lower'));
    this.collectBtn.destroy();
    this.collectBtn = makeButton(
      this,
      this.W - 215,
      this.H - 214,
      t('hilo.collect'),
      () => void this.cashOut(),
      {
        width: 390,
        height: 108,
        price: s.pot,
      },
    ).setDepth(41);
    this.playUI.add(this.collectBtn);
    this.collectBtn.setEnabled(s.canCashOut && !busy);
    this.swapBtn.label.setText(t('hilo.swap', { n: s.skipsLeft }));
    this.swapBtn.setEnabled(s.skipsLeft > 0 && !busy);
  }

  private setBusy(b: boolean) {
    if (b) this.phase = 'busy';
    else if (this.phase === 'busy') this.phase = 'playing';
    this.refreshButtons();
  }

  // ------------------------------------------------------------ 对局

  private async tryResume() {
    const r = await this.wager.current();
    if (!r || r.status !== 'open' || this.phase !== 'idle') return;
    this.round = r;
    this.enterRound(r, true);
    toast(this, t('wager.resumed'));
  }

  private async fly() {
    if (this.phase !== 'idle') return;
    if (!this.wager.available) return toast(this, t('wager.offline'));
    this.phase = 'busy';
    const settle = this.tug();
    const res = await this.wager.start({ stake: this.stake });
    settle(!res.ok);
    if (!res.ok) {
      this.phase = 'idle';
      return this.onFail(res.fail);
    }
    Sfx.play('sun_spend');
    this.round = res.round;
    if (res.round.resumed) toast(this, t('wager.resumed'));
    this.enterRound(res.round, false);
  }

  private enterRound(r: Round, resumed: boolean) {
    this.history.removeAll(true);
    for (const h of r.state.history)
      if (h.guess !== 'skip') this.pushHistory(h.from, h.x100 > 0, h.boost);
    this.shownPot = resumed ? r.state.pot : r.state.stake;
    this.setPot(r.state.pot, r.state.streak, false);
    this.showPlaying();
    this.revealKite(r.state.card);
  }

  private async guess(g: 'hi' | 'lo') {
    const r = this.round;
    if (!r || this.phase !== 'playing') return;
    this.setBusy(true);
    const settle = this.tug();
    const res = await this.wager.act(r, { type: 'guess', guess: g });
    settle(!res.ok);
    if (!res.ok) return this.onActFail(res.fail);
    const next = res.round;
    const last = next.state.history[next.state.history.length - 1];
    const from = last?.from ?? r.state.card;
    this.round = next;
    this.revealKite(next.state.card);
    Sfx.play('flip');
    await this.wait(520);

    if (next.state.result === 'lost') {
      this.pushHistory(from, false);
      await this.loseAnim();
      this.finish(next);
      return;
    }
    const tie = last?.to === from;
    this.pushHistory(from, !tie, last?.boost);
    if (last?.boost) {
      await this.luckyAnim(next.state.card, last.boost);
    } else if (tie) {
      Sfx.play('tie');
      floatText(this, this.KX, this.KY - 180, t('hilo.tie'), { size: 40, color: '#FFFFFF' });
    } else {
      Sfx.play('streak', { rate: 1 + Math.min(next.state.streak, 8) * 0.05 });
      vibrate(20);
      floatText(this, this.KX, this.KY - 190, t('hilo.kaiPoChe'), {
        size: 60,
        color: '#FFC93C',
        hold: 600,
      });
      burst(this, this.KX, this.KY, 'fx-star', 18, {
        tint: [0xffc93c, 0xff9f1c, 0xffffff],
        speed: { min: 200, max: 520 },
      });
      this.flyer.setFrame('flyer_cheer');
      this.time.delayedCall(700, () => this.phase !== 'over' && this.flyer.setFrame('flyer_0'));
    }
    this.setPot(next.state.pot, next.state.streak, true);
    if (next.status === 'settled') {
      // 到达奖池上限自动收手
      toast(this, t('hilo.maxPot'));
      await this.wait(500);
      await this.winAnim(next.payout);
      this.finish(next);
      return;
    }
    this.setBusy(false);
  }

  private async swap() {
    const r = this.round;
    if (!r || this.phase !== 'playing') return;
    this.setBusy(true);
    const settle = this.tug();
    const res = await this.wager.act(r, { type: 'skip' });
    settle(!res.ok);
    if (!res.ok) return this.onActFail(res.fail);
    this.round = res.round;
    Sfx.play('whoosh');
    this.revealKite(res.round.state.card);
    await this.wait(450);
    this.setBusy(false);
  }

  private async cashOut() {
    const r = this.round;
    if (!r || this.phase !== 'playing' || !r.state.canCashOut) return;
    this.setBusy(true);
    const settle = this.tug();
    const res = await this.wager.act(r, { type: 'cashout' });
    settle(true);
    if (!res.ok) return this.onActFail(res.fail);
    this.round = res.round;
    await this.winAnim(res.round.payout);
    this.finish(res.round);
  }

  /** 结算之后：在大厅显示新余额，弹出结果面板。 */
  private finish(r: Round) {
    this.phase = 'over';
    this.wager.reveal();
    this.refreshButtons();
    void this.wager.info().then((info) => {
      if (info) {
        this.info = info;
        this.applyInfo(info);
      }
    });
    this.time.delayedCall(350, () => this.resultPanel(r));
  }

  private resultPanel(r: Round) {
    const { W, H } = this;
    const won = r.payout > 0;
    const c = this.add.container(W / 2, H * 0.6).setDepth(1500);
    c.add(makePanel(this, 600, 360));
    c.add(
      label(this, 0, -120, won ? t('hilo.collected', { amount: num(r.payout) }) : t('hilo.lost'), {
        size: won ? 42 : 36,
        color: won ? '#1FA398' : '#F2542D',
        maxWidth: 540,
        wrap: 520,
      }),
    );
    const sun = this.add.image(-60, -30, 'ui', 'sun_mark').setScale(0.5);
    const amt = label(this, 30, -30, num(r.payout), { size: 56, color: INK });
    c.add([sun, amt]);
    c.add(
      makeButton(
        this,
        -140,
        110,
        t('wager.playAgain'),
        () => {
          c.destroy();
          this.overlay = null;
          this.showIdle(true);
          void this.fly();
        },
        { width: 260, height: 96, fontSize: 34, price: this.stake },
      ),
    );
    c.add(
      makeButton(
        this,
        150,
        110,
        t('wager.stake'),
        () => {
          c.destroy();
          this.overlay = null;
          this.showIdle(true);
        },
        { width: 260, height: 96, style: 'secondary', fontSize: 34 },
      ),
    );
    this.overlay = c;
    popIn(this, c);
    this.round = null;
  }

  // ------------------------------------------------------------ 演出

  /** 新风筝从右上方飞进来，替换当前风筝。 */
  private revealKite(n: number) {
    this.replaceKite(n);
    Sfx.play('whoosh', { volume: 0.5 });
  }

  private replaceKite(n: number | null) {
    const old = this.kite;
    this.tweens.killTweensOf(old);
    this.tweens.add({
      targets: old,
      x: old.x - 520,
      y: old.y - 220,
      angle: -40,
      scale: 0.4,
      alpha: 0,
      duration: 420,
      ease: 'Cubic.In',
      onComplete: () => old.destroy(),
    });
    const k = this.makeKite(n).setDepth(10);
    k.setPosition(this.KX + 520, this.KY - 260)
      .setAngle(30)
      .setScale(0.4);
    this.kite = k;
    this.tweens.add({
      targets: k,
      x: this.KX,
      y: n === null ? this.KY + 30 : this.KY,
      angle: 0,
      scale: KITE_SCALE,
      duration: 520,
      ease: 'Back.Out',
      onComplete: () => this.sway(k),
    });
  }

  private pushHistory(n: number, good: boolean, boost?: number) {
    const chip = this.add.container(0, 0);
    const bg = this.add.image(0, 0, 'hilo', good ? 'chip_win' : 'chip_lose').setScale(0.9);
    if (boost) bg.setTint(0xffd34d);
    chip.add(bg);
    if (boost)
      chip.add(
        this.add
          .text(0, -40, `×${boost}`, {
            fontFamily: FONT,
            fontSize: '22px',
            fontStyle: 'bold',
            color: '#FFC93C',
            stroke: INK,
            strokeThickness: 5,
          })
          .setOrigin(0.5),
      );
    chip.add(
      this.add
        .text(0, -4, String(n), {
          fontFamily: FONT,
          fontSize: '28px',
          fontStyle: 'bold',
          color: '#FFFFFF',
          stroke: INK,
          strokeThickness: 6,
        })
        .setOrigin(0.5),
    );
    this.history.add(chip);
    while (this.history.length > 8)
      (this.history.getAt(0) as Phaser.GameObjects.Container).destroy();
    const list = this.history.list as Phaser.GameObjects.Container[];
    list.forEach((c, i) => {
      const x = (i - (list.length - 1) / 2) * 66;
      if (c === chip) {
        c.setPosition(x, 0).setScale(0);
        this.tweens.add({ targets: c, scale: 1, duration: 260, ease: 'Back.Out' });
      } else this.tweens.add({ targets: c, x, duration: 200 });
    });
  }

  /** 最大的幸运倍数（后台配置；还没拿到配置时按默认表）。 */
  private luckyMax() {
    const table = this.info?.lucky ?? [[25, 1]];
    return table.reduce((m, [x]) => Math.max(m, x), 1);
  }

  /** 猜对且飞出来的是幸运风筝：风筝变金色，大字报倍数。 */
  private async luckyAnim(card: number, boost: number) {
    const old = this.kite;
    this.tweens.killTweensOf(old);
    const k = this.makeKite(card, boost).setDepth(10);
    k.setPosition(old.x, old.y).setScale(0.2);
    old.destroy();
    this.kite = k;
    this.cameras.main.flash(220, 255, 240, 190);
    Sfx.play('lucky');
    vibrate([30, 30, 60]);
    this.tweens.add({
      targets: k,
      scale: KITE_SCALE,
      duration: 520,
      ease: 'Back.Out',
      onComplete: () => this.sway(k),
    });
    burst(this, this.KX, this.KY, 'fx-star', boost >= 5 ? 40 : 26, {
      tint: [0xffc93c, 0xfff3b0, 0xffffff, 0xff9f1c],
      speed: { min: 260, max: 720 },
    });
    floatText(this, this.KX, this.KY - 200, t('hilo.lucky', { x: boost }), {
      size: boost >= 10 ? 76 : 66,
      color: '#FFC93C',
      hold: 1000,
    });
    if (boost >= 5) confetti(this, boost >= 10 ? 160 : 90);
    if (boost >= 10) {
      this.cameras.main.shake(300, 0.008);
      this.time.delayedCall(450, () =>
        floatText(this, this.KX, this.KY - 110, t('hilo.mega'), {
          size: 58,
          color: '#FFFFFF',
          hold: 900,
        }),
      );
    }
    this.flyer.setFrame('flyer_cheer');
    this.time.delayedCall(1100, () => this.phase !== 'over' && this.flyer.setFrame('flyer_0'));
    await this.wait(boost >= 10 ? 1100 : 750);
  }

  private async loseAnim() {
    Sfx.play('cut');
    vibrate([40, 40, 80]);
    this.cameras.main.shake(260, 0.01);
    this.stringOn = false;
    floatText(this, this.KX, this.KY - 190, t('hilo.cut'), {
      size: 64,
      color: '#F2542D',
      hold: 700,
    });
    const k = this.kite;
    this.tweens.killTweensOf(k);
    this.tweens.add({
      targets: k,
      angle: 540,
      x: k.x + 220,
      y: this.H + 300,
      duration: 1500,
      ease: 'Quad.In',
    });
    this.flyer.setFrame('flyer_sad');
    Sfx.play('lose');
    this.setPot(0, 0, true);
    await this.wait(1200);
    this.stringOn = true;
    this.kite = this.makeKite(null).setDepth(10).setPosition(this.KX, -300);
    this.tweens.add({
      targets: this.kite,
      y: this.KY + 30,
      duration: 600,
      ease: 'Back.Out',
      onComplete: () => this.sway(this.kite),
    });
  }

  private async winAnim(amount: number) {
    Sfx.play('win');
    confetti(this, 90);
    this.flyer.setFrame('flyer_cheer');
    const from = this.potBox;
    for (let i = 0; i < 14; i++) {
      const coin = this.add
        .image(from.x - 200, from.y, 'ui', 'sun_coin')
        .setScale(0.5)
        .setDepth(1200);
      this.tweens.add({
        targets: coin,
        x: 110 + Phaser.Math.Between(-20, 20),
        y: 56,
        scale: 0.3,
        delay: i * 45,
        duration: 650,
        ease: 'Cubic.In',
        onComplete: () => {
          coin.destroy();
          if (i % 3 === 0) Sfx.play('sun_gain', { volume: 0.4 });
        },
      });
    }
    floatText(this, this.W / 2, from.y - 90, `+${num(amount)}`, {
      size: 64,
      color: '#FFC93C',
      hold: 700,
    });
    await this.wait(1100);
  }

  // ------------------------------------------------------------ 错误与说明

  private onFail(f: WagerFail) {
    Sfx.play('error');
    if (f === 'insufficient') {
      toast(this, t('wager.insufficient'));
      showModal(this, {
        title: t('spend.insufficientTitle'),
        lines: [t('wager.insufficient')],
        ok: t('wager.getSun'),
        icon: 'key',
        onOk: () => SunSDK.openRedeem(),
      });
      return;
    }
    toast(this, failText(f), 2600);
  }

  /** 走一步失败：多半是状态过期（另一个窗口动过）或断网，重新拉当前局。 */
  private async onActFail(f: WagerFail) {
    this.onFail(f);
    const r = await this.wager.current();
    if (r && r.status === 'open') {
      this.round = r;
      this.setPot(r.state.pot, r.state.streak, false);
      if (this.kite.getData('n') !== r.state.card) this.revealKite(r.state.card);
      this.phase = 'playing';
      this.refreshButtons();
    } else {
      this.round = null;
      this.showIdle(true);
    }
  }

  private showRules() {
    showModal(this, {
      title: t('wager.rules'),
      lines: [1, 2, 3, 4, 5]
        .map((i) => t(`hilo.rules${i}`))
        .concat(this.luckyMax() > 1 ? [t('hilo.rules6', { max: this.luckyMax() })] : [])
        .concat(t('wager.gateNoCash')),
      ok: t('common.ok'),
      icon: 'hint',
    });
  }

  private wait(ms: number) {
    return new Promise<void>((r) => this.time.delayedCall(ms, r));
  }
}
