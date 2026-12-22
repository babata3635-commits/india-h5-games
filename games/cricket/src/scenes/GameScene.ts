import Phaser from 'phaser';
import { GAME_CONFIG } from '../../game.config';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, confetti, fadeIn, floatText, goto } from '../../../_kit/src/fx';
import { t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { getParty } from '../../../_kit/src/party';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { payEntry, priceOf, sdkReady, spend, SunSDK } from '../../../_kit/src/sdk';
import { loadJSON, saveJSON } from '../../../_kit/src/storage';
import {
  dim,
  iconButton,
  label,
  makeButton,
  makePanel,
  popIn,
  spendButton,
  starRow,
  sunPill,
  toast,
} from '../../../_kit/src/ui';
import {
  Innings,
  ballPath,
  makeRng,
  pickDelivery,
  resolveBall,
  type BallOutcome,
  type CricketLevel,
  type Delivery,
  type Rng,
} from '../logic/innings';
import { LEVELS, clearedCount, recordWin } from '../levels';
import { drawVenue } from '../venue';

const HAND_H = 200; // 出手高度（像素），对应 ballPath 的 h = 1
const FIELD_SPOTS: Array<[number, number]> = [
  [470, -64],
  [650, -24],
  [560, -112],
  [690, -96],
  [390, -120],
  [610, 96],
  [470, 120],
  [690, 150],
  [350, 96],
];

type Phase = 'intro' | 'runup' | 'flight' | 'result' | 'wait' | 'ended';

export class GameScene extends Phaser.Scene {
  private level!: CricketLevel;
  private inn!: Innings;
  private rng!: Rng;
  private phase: Phase = 'intro';
  private pitchY = 0;
  private contactX = 300;
  private releaseX = 560;

  private batter!: Phaser.GameObjects.Image;
  private bowler!: Phaser.GameObjects.Image;
  private stumps!: Phaser.GameObjects.Image;
  private ball!: Phaser.GameObjects.Image;
  private ballShadow!: Phaser.GameObjects.Ellipse;
  private ring!: Phaser.GameObjects.Image;
  private shrink!: Phaser.GameObjects.Image;
  private fielders: Phaser.GameObjects.Image[] = [];
  private trail!: Phaser.GameObjects.Particles.ParticleEmitter;

  private delivery: Delivery | null = null;
  private releaseAt = 0;
  private tapErr: number | null = null;
  private swung = false;
  private tutorialHold = false;
  private tutUi: Phaser.GameObjects.GameObject[] = [];

  private runsText!: Phaser.GameObjects.Text;
  private needText!: Phaser.GameObjects.Text;
  private wicketIcons: Phaser.GameObjects.Image[] = [];
  private overDots!: Phaser.GameObjects.Container;
  private openPause!: () => void;
  private race: RaceCtl | null = null;
  private racing = false;

  constructor() {
    super('Game');
  }

  create(data: { level?: number; party?: boolean }) {
    if (!data?.party) payEntry(this, { level: data?.level });
    const { width: W } = this.scale;
    fadeIn(this);
    this.race = null;
    const raceSeed = data?.party ? getParty()?.raceSeed : null;
    this.racing = raceSeed != null;
    if (raceSeed != null) {
      // 好友比分：同一个种子 → 同一个场地、同一串来球；不设目标，打到 3 个门出局或时间到
      const seed = raceSeed >>> 0;
      const base = LEVELS[3 + (seed % (LEVELS.length - 3))]!;
      this.level = { ...base, balls: 999, wickets: 3, target: 99999, tutorial: undefined };
      this.rng = makeRng(seed);
    } else {
      const id = Phaser.Math.Clamp(data?.level ?? 1, 1, LEVELS.length);
      this.level = LEVELS[id - 1]!;
      this.rng = makeRng((Date.now() ^ (id * 104729)) >>> 0);
    }
    this.inn = new Innings(this.level);
    this.phase = 'intro';
    this.delivery = null;
    this.fielders = [];
    this.wicketIcons = [];
    this.tutUi = [];
    this.tutorialHold = false;

    const pitchY = (this.pitchY = drawVenue(this, this.level.venue));
    this.contactX = 300;
    this.releaseX = W - 150;

    // 守场员（按远近排序，远的小一点）
    FIELD_SPOTS.slice(0, this.level.fielders).forEach(([x, dy]) => {
      const f = this.add
        .image(x, pitchY + dy, 'cricket', 'fielder')
        .setOrigin(0.5, 1)
        .setScale(0.78 + (dy + 120) / 900)
        .setDepth(10 + dy / 10);
      this.tweens.add({
        targets: f,
        scaleY: f.scaleY * 1.04,
        duration: 600 + Math.random() * 500,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
      this.fielders.push(f);
    });

    this.stumps = this.add
      .image(92, pitchY + 18, 'cricket', 'stumps')
      .setOrigin(0.5, 1)
      .setDepth(18);
    this.batter = this.add
      .image(206, pitchY + 24, 'cricket', 'bat_stance')
      .setOrigin(0.5, 0.97)
      .setScale(1.12)
      .setDepth(20);
    this.bowler = this.add
      .image(W + 120, pitchY + 14, 'cricket', 'bowl_run_0')
      .setOrigin(0.5, 0.97)
      .setScale(1.02)
      .setDepth(19);

    this.ring = this.add
      .image(this.contactX, pitchY - 80, 'cricket', 'target_ring')
      .setDepth(21)
      .setVisible(false);
    this.shrink = this.add
      .image(this.contactX, pitchY - 80, 'fx-ring')
      .setDepth(21)
      .setVisible(false);
    this.ballShadow = this.add
      .ellipse(0, pitchY + 4, 30, 10, 0x1d2b53, 0.25)
      .setDepth(17)
      .setVisible(false);
    this.ball = this.add
      .image(0, 0, 'cricket', 'ball')
      .setScale(1.25)
      .setDepth(30)
      .setVisible(false);
    this.trail = this.add.particles(0, 0, 'fx-spark', {
      follow: this.ball,
      scale: { start: 0.7, end: 0 },
      alpha: { start: 0.8, end: 0 },
      lifespan: 300,
      frequency: 18,
      emitting: false,
    });
    this.trail.setDepth(29);

    this.buildHud();
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: unknown[]) => {
      if (over.length) return;
      this.onTap(p.event?.timeStamp ?? performance.now());
    });
    this.input.keyboard?.on('keydown-SPACE', (e: KeyboardEvent) => this.onTap(e.timeStamp));
    this.input.keyboard?.on('keydown-ESC', () => this.openPause());

    if (raceSeed != null) {
      this.openPause = () => undefined;
      this.race = startRace(this, { barY: 56, onStop: () => (this.phase = 'ended') });
    } else {
      this.openPause = bindPause(this, {
        home: 'Menu',
        restart: () => this.scene.start('Game', { level: this.level.id }),
      });
    }
    // 暂停回来时球已经飞过了：这一球重投
    this.events.on(Phaser.Scenes.Events.RESUME, () => {
      if (this.phase === 'flight' || this.phase === 'runup') this.rebowl();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.events.off(Phaser.Scenes.Events.RESUME),
    );

    if (this.race) {
      // 倒计时期间场景暂停，结束后直接开始投球
      this.phase = 'wait';
      this.time.delayedCall(500, () => this.startBall());
    } else this.showIntro();
  }

  // ───────────────────────── HUD

  private buildHud() {
    const { width: W } = this.scale;
    const lv = this.level;
    if (!this.racing) {
      sunPill(this, 20, 56);
      iconButton(this, W - 58, 56, 'btn_pause', () => this.openPause(), 72).setDepth(500);
    }
    const lvTx = label(
      this,
      W / 2 + 40,
      56,
      `${t('common.level', { level: lv.id, n: lv.id })} · ${t(lv.venue ?? 'cricket.venue.gully')}`,
      {
        size: 30,
        maxWidth: 330,
      },
    ).setDepth(500);
    // 好友比分时顶部一行归比分条
    lvTx.setVisible(!this.racing);

    const card = this.add.container(W / 2, 196).setDepth(500);
    card.add(makePanel(this, 680, 190));
    card.add(
      label(this, -230, -58, t('cricket.runs'), { size: 24, color: '#5a6690', stroke: false }),
    );
    this.runsText = label(this, -230, 0, '0', { size: 84, color: '#F2542D', stroke: false });
    card.add(this.runsText);
    if (!this.racing) {
      card.add(
        label(this, -230, 58, t('cricket.target', { runs: lv.target }), {
          size: 28,
          color: '#1D2B53',
        }),
      );
    }
    this.needText = label(this, 100, -46, '', { size: 34, color: '#1D2B53', maxWidth: 400 });
    card.add(this.needText);
    // 剩余的门
    for (let i = 0; i < lv.wickets; i++) {
      const ic = this.add
        .image(250 + (i - (lv.wickets - 1) / 2) * 44, 40, 'cricket', 'stumps')
        .setScale(0.36);
      card.add(ic);
      this.wicketIcons.push(ic);
    }
    this.overDots = this.add.container(-80, 40);
    card.add(this.overDots);
    this.refreshHud();
  }

  private refreshHud() {
    const inn = this.inn;
    this.runsText.setText(String(inn.runs));
    this.race?.report(inn.runs);
    this.needText.setText(
      this.racing
        ? ''
        : inn.need > 0
          ? t('cricket.need', { runs: inn.need, balls: inn.ballsLeft })
          : t('cricket.result.won'),
    );
    this.needText.setScale(1);
    if (this.needText.width > 400) this.needText.setScale(400 / this.needText.width);
    this.wicketIcons.forEach((ic, i) => {
      const alive = i < inn.wicketsLeft;
      ic.setFrame(alive ? 'stumps' : 'stumps_broken').setAlpha(alive ? 1 : 0.45);
    });
    // 最近 6 球
    this.overDots.removeAll(true);
    const recent = inn.history.slice(-6);
    recent.forEach((h, i) => {
      const x = i * 46;
      const color =
        h === 'W'
          ? 0xe5383b
          : h === 6
            ? 0xff9f1c
            : h === 4
              ? 0x1fa398
              : h === 0
                ? 0xc3c8d6
                : 0x7fd1f2;
      const g = this.add.graphics();
      g.fillStyle(0x1d2b53, 1).fillCircle(x, 0, 21);
      g.fillStyle(color, 1).fillCircle(x, 0, 18);
      this.overDots.add(g);
      this.overDots.add(
        label(this, x, -1, h === 'W' ? 'W' : h === 0 ? '•' : String(h), {
          size: 24,
          color: '#1D2B53',
          stroke: false,
        }),
      );
    });
  }

  // ───────────────────────── 开场

  private showIntro() {
    const { width: W, height: H } = this.scale;
    const lv = this.level;
    const shade = dim(this, 0.45).setDepth(600);
    const card = this.add.container(W / 2, H * 0.46).setDepth(601);
    const tut = lv.tutorial ? t(lv.tutorial) : '';
    const tutTx = tut
      ? label(this, 0, 0, tut, { size: 30, color: '#5a6690', stroke: false, wrap: 520 })
      : null;
    const h = 330 + (tutTx ? tutTx.height + 24 : 0);
    card.add(makePanel(this, 620, h));
    card.add(
      label(this, 0, -h / 2 + 60, t(lv.venue ?? 'cricket.venue.gully'), {
        size: 50,
        color: '#F2542D',
        stroke: false,
      }),
    );
    card.add(
      label(this, 0, -h / 2 + 132, t('cricket.need', { runs: lv.target, balls: lv.balls }), {
        size: 40,
        color: '#1D2B53',
        maxWidth: 540,
      }),
    );
    card.add(
      label(
        this,
        0,
        -h / 2 + 200,
        `🏏 ${t(lv.bowler.name)}  ·  ${lv.bowler.speedKmh[0]}–${t('cricket.kmh', { speed: lv.bowler.speedKmh[1] })}`,
        {
          size: 30,
          color: '#5a6690',
          stroke: false,
          maxWidth: 540,
        },
      ),
    );
    card.add(
      label(this, 0, -h / 2 + 258, `${t('cricket.wickets')}: ${lv.wickets}`, {
        size: 30,
        color: '#5a6690',
        stroke: false,
      }),
    );
    if (tutTx) {
      tutTx.setY(-h / 2 + 300 + tutTx.height / 2);
      card.add(tutTx);
    }
    popIn(this, card);
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      this.tweens.add({
        targets: [card, shade],
        alpha: 0,
        duration: 180,
        onComplete: () => {
          card.destroy();
          shade.destroy();
          this.phase = 'wait';
          this.time.delayedCall(350, () => this.startBall());
        },
      });
    };
    shade.on('pointerup', close);
    this.time.delayedCall(tut ? 4200 : 2600, close);
  }

  // ───────────────────────── 一球的流程

  private startBall() {
    if (this.phase === 'ended') return;
    const { width: W } = this.scale;
    this.phase = 'runup';
    this.swung = false;
    this.tapErr = null;
    this.delivery = null;
    this.ball.setVisible(false);
    this.ballShadow.setVisible(false);
    this.trail.stop();
    this.batter.setFrame('bat_stance');
    this.stumps.setFrame('stumps');
    this.bowler.setX(W + 120).setFrame('bowl_run_0');
    let f = 0;
    const step = this.time.addEvent({
      delay: 110,
      loop: true,
      callback: () => this.bowler.setFrame(`bowl_run_${++f % 2}`),
    });
    this.tweens.add({
      targets: this.bowler,
      x: this.releaseX,
      duration: 820,
      ease: 'Sine.In',
      onComplete: () => {
        step.remove();
        if (this.phase === 'runup') this.release();
      },
    });
    this.time.delayedCall(450, () => {
      if (this.phase === 'runup') this.batter.setFrame('bat_backlift');
    });
  }

  private release() {
    const d = (this.delivery = pickDelivery(this.level, this.rng));
    this.bowler.setFrame('bowl_release');
    this.releaseAt = performance.now();
    this.phase = 'flight';
    this.ball.setVisible(true).setScale(1.25).setAlpha(1).setAngle(0);
    this.ballShadow.setVisible(true);
    const ringY = this.pitchY - 8 - ballPath(d, 1).h * HAND_H;
    this.ring.setPosition(this.contactX, ringY).setVisible(true).setAlpha(1).setScale(1);
    this.shrink
      .setPosition(this.contactX, ringY)
      .setVisible(true)
      .setAlpha(this.level.id <= 3 ? 0.9 : 0.5);
    Sfx.play('whoosh', { volume: 0.35, rate: 0.9 + (d.kmh - 95) / 150 });
    floatText(this, this.releaseX - 10, this.pitchY - 290, t('cricket.kmh', { speed: d.kmh }), {
      size: 30,
      color: '#FFF4DC',
      rise: 40,
      hold: 500,
    });
    const tutKey = `${GAME_CONFIG.gameId}:tutDone`;
    this.tutorialHold =
      this.level.id === 1 && this.inn.history.length === 0 && !loadJSON(tutKey, false);
  }

  private rebowl() {
    this.tweens.killTweensOf(this.bowler);
    this.clearTut();
    this.ring.setVisible(false);
    this.shrink.setVisible(false);
    this.phase = 'wait';
    this.time.delayedCall(500, () => this.startBall());
  }

  private ballPos(u: number) {
    const d = this.delivery!;
    const { p, h } = ballPath(d, u);
    const x0 = this.releaseX - 34;
    return { x: x0 + (this.contactX - x0) * p, y: this.pitchY - 8 - h * HAND_H, h, p };
  }

  override update() {
    if (this.phase !== 'flight' || !this.delivery) return;
    const d = this.delivery;
    let elapsed = performance.now() - this.releaseAt;
    // 第一次玩：球到圈里时停住，等玩家点
    if (this.tutorialHold && elapsed >= d.flightMs) {
      this.releaseAt = performance.now() - d.flightMs;
      elapsed = d.flightMs;
      if (this.tutUi.length === 0) this.showTapPrompt();
    }
    const u = elapsed / d.flightMs;
    const pos = this.ballPos(u);
    this.ball.setPosition(pos.x, pos.y);
    this.ball.angle -= 14;
    this.ballShadow.setPosition(pos.x, this.pitchY + 6).setScale(1 - Math.min(0.5, pos.h * 0.4));
    this.shrink.setScale(1 + Math.max(0, 1 - pos.p) * 1.7);

    const lateLimit = d.flightMs + this.level.timing.goodMs + 50;
    if (elapsed > lateLimit) this.finishBall(this.tapErr);
  }

  private showTapPrompt() {
    const tx = label(this, this.contactX + 60, this.ring.y - 130, t('cricket.tap'), {
      size: 80,
      color: '#FFC93C',
    }).setDepth(40);
    this.tweens.add({ targets: tx, scale: 1.2, duration: 320, yoyo: true, repeat: -1 });
    this.tweens.add({ targets: this.ring, scale: 1.35, duration: 320, yoyo: true, repeat: -1 });
    this.tutUi = [tx];
  }

  private clearTut() {
    this.tutUi.forEach((o) => o.destroy());
    this.tutUi = [];
    this.tweens.killTweensOf(this.ring);
    this.ring.setScale(1);
  }

  private onTap(stamp: number) {
    if (this.phase !== 'flight' || !this.delivery || this.swung) return;
    const d = this.delivery;
    // 事件时间戳和 performance.now() 在同一条时间线上；异常值时退回当前时间
    const now = performance.now();
    const at = stamp > 0 && Math.abs(now - stamp) < 250 ? stamp : now;
    let err = at - (this.releaseAt + d.flightMs);
    if (this.tutorialHold && this.tutUi.length) {
      err = 0;
      saveJSON(`${GAME_CONFIG.gameId}:tutDone`, true);
    } else if (this.tutorialHold && err < -this.level.timing.goodMs) {
      return; // 教学球：点太早不算，等球到圈里
    }
    this.tutorialHold = false;
    this.clearTut();
    this.swung = true;
    this.tapErr = err;
    this.swingBat();
    // 点得太早：挥空，球继续飞，到位后再结算
    if (err < -this.level.timing.goodMs) {
      Sfx.play('whoosh', { volume: 0.5, rate: 1.3 });
      return;
    }
    this.finishBall(err);
  }

  private swingBat() {
    this.batter.setFrame('bat_swing');
    this.time.delayedCall(90, () => {
      if (this.batter.frame.name === 'bat_swing') this.batter.setFrame('bat_follow');
    });
  }

  private finishBall(err: number | null) {
    if (this.phase !== 'flight' || !this.delivery) return;
    this.phase = 'result';
    const d = this.delivery;
    const o = resolveBall(err, d, this.level, this.rng);
    this.inn.apply(o);
    this.ring.setVisible(false);
    this.shrink.setVisible(false);
    this.showOutcome(o);
    this.refreshHud();
    if (!this.racing)
      SunSDK.reportProgress({
        level: this.level.id,
        score: this.inn.runs,
        cleared: clearedCount(),
      });
    this.time.delayedCall(o.out ? 1500 : o.runs >= 4 ? 1500 : 950, () => this.afterBall(o));
  }

  private badge(frame: string) {
    const { width: W, height: H } = this.scale;
    const b = this.add
      .image(W / 2, H * 0.4, 'cricket', frame)
      .setDepth(700)
      .setScale(0)
      .setAngle(-20);
    this.tweens.add({ targets: b, scale: 1.9, angle: 0, duration: 300, ease: 'Back.Out' });
    this.tweens.add({
      targets: b,
      scale: 0,
      alpha: 0,
      delay: 1000,
      duration: 220,
      onComplete: () => b.destroy(),
    });
    return b;
  }

  private showOutcome(o: BallOutcome) {
    const { width: W } = this.scale;
    const bx = this.ball.x;
    const by = this.ball.y;
    const hit = o.judgement === 'perfect' || o.judgement === 'good';

    if (hit) {
      Sfx.play('bat_hit', { rate: o.judgement === 'perfect' ? 1 : 0.9 });
      burst(
        this,
        bx,
        by,
        'fx-star',
        o.judgement === 'perfect' ? 14 : 6,
        { tint: [0xffffff, 0xffc93c], lifespan: 380 },
        40,
      );
      this.ball.setPosition(this.contactX, by);
    }

    if (o.out === 'caught') {
      const f = Phaser.Utils.Array.GetRandom(this.fielders) ?? this.bowler;
      this.flyBall(f.x, f.y - f.displayHeight - 10, 620, 380);
      this.time.delayedCall(560, () => {
        this.tweens.add({ targets: f, y: f.y - 46, duration: 130, yoyo: true, ease: 'Quad.Out' });
        this.outFx(t('cricket.shot.caught'));
      });
      return;
    }
    if (o.out === 'bowled') {
      this.tweens.add({
        targets: this.ball,
        x: this.stumps.x + 6,
        y: this.pitchY - 56,
        duration: 90,
      });
      this.time.delayedCall(90, () => {
        this.stumps.setFrame('stumps_broken');
        burst(
          this,
          this.stumps.x,
          this.pitchY - 110,
          'fx-confetti',
          8,
          {
            tint: [0xffc93c, 0xfff4dc],
            gravityY: 900,
            speed: { min: 150, max: 420 },
            rotate: { min: 0, max: 360 },
          },
          40,
        );
        this.ball.setVisible(false);
        this.ballShadow.setVisible(false);
        this.outFx(t('cricket.shot.bowled'));
      });
      return;
    }

    if (o.runs === 6) {
      this.trail.start();
      this.flyBall(W + 160, this.pitchY - 1050, 900, 250, true);
      this.badge('badge_six');
      floatText(this, this.contactX + 40, by - 90, t('cricket.shot.perfect'), {
        size: 50,
        color: '#FFC93C',
        hold: 600,
      });
      Sfx.play('six');
      Sfx.play('crowd_cheer', { volume: 0.7 });
      this.cameras.main.shake(260, 0.012);
      this.cameras.main.flash(100, 255, 255, 255);
      confetti(this, 50);
      vibrate([30, 40, 80]);
    } else if (o.runs === 4) {
      this.trail.start();
      this.tweens.add({
        targets: this.ball,
        x: W + 80,
        y: this.pitchY - 20 - this.rng() * 120,
        duration: 520,
        ease: 'Quad.Out',
      });
      this.ballShadow.setVisible(false);
      this.badge('badge_four');
      if (o.judgement === 'perfect')
        floatText(this, this.contactX + 40, by - 90, t('cricket.shot.perfect'), {
          size: 46,
          color: '#FFC93C',
          hold: 600,
        });
      Sfx.play('four');
      Sfx.play('crowd_cheer', { volume: 0.4, rate: 1.1 });
      this.cameras.main.shake(140, 0.006);
      vibrate(40);
    } else if (hit) {
      const tx = 400 + this.rng() * 260;
      const ty = this.pitchY + (this.rng() * 200 - 90);
      this.tweens.add({ targets: this.ball, x: tx, y: ty, duration: 480, ease: 'Quad.Out' });
      this.ballShadow.setVisible(false);
      // 最近的守场员去捡球
      const f = this.fielders
        .slice()
        .sort(
          (a, b) =>
            Math.abs(a.x - tx) + Math.abs(a.y - ty) - (Math.abs(b.x - tx) + Math.abs(b.y - ty)),
        )[0];
      if (f)
        this.tweens.add({
          targets: f,
          x: f.x + (tx - f.x) * 0.5,
          duration: 420,
          yoyo: true,
          ease: 'Sine.InOut',
        });
      floatText(this, this.contactX + 30, by - 80, `+${o.runs}`, {
        size: 72,
        color: '#FFFFFF',
        hold: 500,
      });
      floatText(
        this,
        this.contactX + 30,
        by - 150,
        t(`cricket.shot.${o.judgement === 'perfect' ? 'perfect' : 'good'}`),
        {
          size: 36,
          color: '#7CFFB2',
          hold: 500,
        },
      );
    } else {
      // 没打到
      this.tweens.add({ targets: [this.ball, this.ballShadow], x: -60, duration: 260 });
      const key = o.judgement === 'early' ? 'early' : o.judgement === 'late' ? 'late' : 'dot';
      floatText(this, this.contactX + 40, this.pitchY - 260, t(`cricket.shot.${key}`), {
        size: 50,
        color: '#FFD6D6',
        hold: 600,
      });
    }
  }

  /** 球沿抛物线飞到目标点。 */
  private flyBall(tx: number, ty: number, ms: number, arc: number, shrink = false) {
    const sx = this.ball.x;
    const sy = this.ball.y;
    this.ballShadow.setVisible(false);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: ms,
      ease: 'Quad.Out',
      onUpdate: (tw) => {
        const k = tw.getValue() ?? 1;
        this.ball.setPosition(sx + (tx - sx) * k, sy + (ty - sy) * k - Math.sin(k * Math.PI) * arc);
        if (shrink) this.ball.setScale(1.25 - k * 0.7);
      },
    });
  }

  private outFx(text: string) {
    this.batter.setFrame('bat_out');
    this.badge('badge_out');
    floatText(this, this.scale.width / 2, this.scale.height * 0.4 + 190, text, {
      size: 64,
      color: '#FFD6D6',
      hold: 900,
    });
    Sfx.play('wicket');
    this.cameras.main.shake(220, 0.01);
    vibrate([60, 40, 60]);
  }

  private afterBall(o: BallOutcome) {
    if (this.phase !== 'result') return;
    this.trail.stop();
    if (
      o.out &&
      !this.racing &&
      sdkReady() &&
      priceOf('reroll', this.level.id) !== undefined &&
      this.inn.status !== 'won'
    ) {
      this.offerReplay();
      return;
    }
    this.proceed();
  }

  /** 出局后几秒内可以花 Sun“重打本球”。 */
  private offerReplay() {
    const { width: W, height: H } = this.scale;
    this.phase = 'wait';
    const y = Math.min(H - 150, this.pitchY + 330);
    const bar = this.add
      .rectangle(W / 2 - 230, y + 70, 460, 10, 0xffc93c)
      .setOrigin(0, 0.5)
      .setDepth(650);
    let busy = false;
    let done = false;
    const finish = (replayed: boolean) => {
      if (done) return;
      done = true;
      btn.destroy();
      bar.destroy();
      timer.remove();
      if (replayed) {
        this.inn.replayLast();
        this.refreshHud();
        Sfx.play('sun_spend');
        floatText(this, W / 2, H * 0.4, t('cricket.replayed'), {
          size: 56,
          color: '#7CFFB2',
          hold: 600,
        });
        this.time.delayedCall(700, () => this.startBall());
      } else this.proceed();
    };
    const btn = spendButton(
      this,
      W / 2,
      y,
      'reroll',
      this.level.id,
      () => {
        if (busy || done) return;
        busy = true;
        void spend('reroll', this.level.id).then((r) => {
          busy = false;
          if (r === 'ok') finish(true);
          else {
            left = Math.max(left, 2200);
            if (r === 'error') toast(this, t('spend.error'));
          }
        });
      },
      { width: 480, height: 104 },
    ).setDepth(650);
    popIn(this, btn);
    const total = 4000;
    let left = total;
    const timer = this.time.addEvent({
      delay: 50,
      loop: true,
      callback: () => {
        if (busy) return;
        left -= 50;
        bar.width = 460 * Math.max(0, left / total);
        if (left <= 0) finish(false);
      },
    });
  }

  private proceed() {
    const st = this.inn.status;
    if (st === 'playing') {
      this.phase = 'wait';
      this.time.delayedCall(250, () => this.startBall());
      return;
    }
    this.phase = 'ended';
    this.ball.setVisible(false);
    if (this.race) {
      this.race.finish(this.inn.runs);
      return;
    }
    if (st === 'won') this.showWin();
    else this.showLose();
  }

  // ───────────────────────── 结束面板

  private showWin() {
    const { width: W, height: H } = this.scale;
    const inn = this.inn;
    const stars = inn.stars();
    const id = this.level.id;
    recordWin(id, stars);
    SunSDK.gameOver({ level: id, score: inn.runs, cleared: clearedCount() });
    Sfx.play('win');
    Sfx.play('crowd_cheer', { volume: 0.6 });
    confetti(this, 120);
    this.batter.setFrame('bat_follow');
    dim(this, 0.5).setDepth(800);
    const panel = this.add.container(W / 2, H / 2).setDepth(801);
    panel.add(makePanel(this, 600, 620));
    panel.add(
      label(this, 0, -226, t('cricket.result.won'), { size: 50, color: '#1D2B53', maxWidth: 520 }),
    );
    panel.add(starRow(this, 0, -100, stars, 120, true));
    panel.add(
      label(this, 0, 20, t('cricket.result.wonBy', { balls: inn.ballsLeft }), {
        size: 32,
        color: '#5a6690',
        stroke: false,
        maxWidth: 520,
      }),
    );
    panel.add(
      label(this, 0, 80, `${inn.runs} / ${this.level.target}`, {
        size: 64,
        color: '#F2542D',
        stroke: false,
      }),
    );
    const last = id >= LEVELS.length;
    panel.add(
      makeButton(
        this,
        0,
        196,
        last ? t('common.home') : t('common.next_level'),
        () => goto(this, last ? 'Menu' : 'Game', { level: id + 1 }),
        {
          width: 330,
          height: 110,
          icon: last ? 'btn_home' : 'btn_play',
        },
      ),
    );
    panel.add(
      iconButton(this, -230, 196, 'btn_retry', () => goto(this, 'Game', { level: id }), 84),
    );
    panel.add(iconButton(this, 230, 196, 'btn_home', () => goto(this, 'Menu'), 84));
    popIn(this, panel);
  }

  private showLose() {
    const { width: W, height: H } = this.scale;
    const inn = this.inn;
    const id = this.level.id;
    const canSpend = sdkReady();
    const canRevive = canSpend && inn.canRevive() && priceOf('revive', id) !== undefined;
    Sfx.play('lose', { volume: 0.6 });
    const shade = dim(this, 0.5).setDepth(800);
    const panel = this.add.container(W / 2, H / 2).setDepth(801);
    const ph = 420 + (canRevive ? 130 : 0) + (canSpend ? 120 : 0);
    panel.add(makePanel(this, 600, ph));
    panel.add(
      label(
        this,
        0,
        -ph / 2 + 80,
        inn.status === 'all_out' ? t('cricket.allOut') : t('gameover.title'),
        {
          size: 60,
          color: '#1D2B53',
        },
      ),
    );
    panel.add(
      label(this, 0, -ph / 2 + 160, t('cricket.result.lost', { runs: inn.need }), {
        size: 36,
        color: '#F2542D',
        stroke: false,
        maxWidth: 520,
      }),
    );
    let y = -ph / 2 + 270;
    let busy = false;
    const leave = (key: string, level = id) => {
      SunSDK.gameOver({ level: id, score: inn.runs, cleared: clearedCount() });
      goto(this, key, { level });
    };
    if (canRevive) {
      const b = spendButton(
        this,
        0,
        y,
        'revive',
        id,
        () => {
          if (busy) return;
          busy = true;
          void spend('revive', id).then((r) => {
            busy = false;
            if (r === 'ok') {
              shade.destroy();
              panel.destroy();
              inn.revive();
              this.refreshHud();
              Sfx.play('sun_spend');
              floatText(this, W / 2, H * 0.4, t('common.revived'), {
                size: 64,
                color: '#7CFFB2',
                hold: 700,
              });
              this.phase = 'wait';
              this.time.delayedCall(900, () => this.startBall());
            } else if (r === 'error') toast(this, t('spend.error'));
          });
        },
        { width: 480, height: 110 },
      );
      panel.add(b);
      this.tweens.add({
        targets: b,
        scale: 1.04,
        duration: 500,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
      y += 128;
    }
    if (canSpend && priceOf('skip_level', id) !== undefined) {
      panel.add(
        spendButton(
          this,
          0,
          y,
          'skip_level',
          id,
          () => {
            if (busy) return;
            busy = true;
            void spend('skip_level', id).then((r) => {
              busy = false;
              if (r === 'ok') {
                Sfx.play('sun_spend');
                recordWin(id, 1);
                leave(id < LEVELS.length ? 'Game' : 'Menu', id + 1);
              } else if (r === 'error') toast(this, t('spend.error'));
            });
          },
          { width: 480, height: 92, style: 'secondary' },
        ),
      );
      y += 120;
    }
    panel.add(
      makeButton(this, -50, y, t('common.retry'), () => leave('Game'), {
        width: 360,
        height: 92,
        style: canSpend ? 'plain' : 'primary',
        icon: 'btn_retry',
      }),
    );
    panel.add(iconButton(this, 200, y - 2, 'btn_home', () => leave('Menu'), 84));
    popIn(this, panel);
  }
}
