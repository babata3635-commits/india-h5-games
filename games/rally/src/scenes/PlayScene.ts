import Phaser from 'phaser';
import type { RallyBet, RallyBetKind, RallyView, RoundView, WagerInfo } from '@khelo/sun-sdk';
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
import { planRace, progress, type Lane, type RacePlan } from '../race';

type Round = RoundView<RallyView>;
type Phase = 'loading' | 'betting' | 'busy' | 'racing' | 'results';

const N = 4;
const MAX_BETS = 4;
const STAKE_KEY = 'rally:stake';
const PANEL_H = 540;
/** 比赛时面板缩成底部一条，显示自己的注 */
const STRIP_H = 170;
const ROAD_H = 400;
const TRACK = 2600;
const RACE_MS = 8600;
/** 车身帧里前保险杠底部的位置，容器原点放在这里 */
const ORIGIN = { x: 288, y: 190 };

interface Car {
  c: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Image;
  wheels: Phaser.GameObjects.Image[];
  dust: Phaser.GameObjects.Particles.ParticleEmitter;
  laneY: number;
  scale: number;
}

const multText = (x100: number) => `×${(x100 / 100).toFixed(x100 >= 1000 ? 1 : 2)}`;
const betKey = (b: { kind: RallyBetKind; a: number; b?: number }) =>
  `${b.kind}:${b.a}:${b.b ?? ''}`;

/**
 * Rickshaw Rally：上半屏是赛道，下半屏是下注面板。
 * 开局（不扣钱）拿到 4 辆车的状态和赔率 → 选玩法、押注额、点赔率下注（最多 4 注）→ Race!
 * 名次在 Race! 请求里由服务端抽出并结算，这里按名次演一段比赛。
 */
export class PlayScene extends Phaser.Scene {
  private wager = new Wager<RallyView>(GAME_CONFIG.gameId);
  private info: WagerInfo | null = null;
  private round: Round | null = null;
  private phase: Phase = 'loading';
  private mode: RallyBetKind = 'win';
  private first: number | null = null;
  private bets = new Map<string, RallyBet>();
  private stake = 1000;
  private maxStake = 20_000;

  private W = 720;
  private H = 1280;
  private roadY = 460;
  private cars: Car[] = [];
  private far!: Phaser.GameObjects.TileSprite;
  private near!: Phaser.GameObjects.TileSprite;
  private road!: Phaser.GameObjects.TileSprite;
  private finishLine!: Phaser.GameObjects.Image;
  private panel!: Phaser.GameObjects.Container;
  private body!: Phaser.GameObjects.Container;
  private openPause!: () => void;
  private festivalHint!: Phaser.GameObjects.Text;
  private lanes: Lane[] = [];
  private plan: RacePlan | null = null;
  private raceT = 0;
  /** 比赛中已经演过的节点：节日加倍揭晓、照片判定 */
  private beats = new Set<string>();
  private cam = 0;

  constructor() {
    super('Play');
  }

  create() {
    const { width: W, height: H } = this.scale;
    this.W = W;
    this.H = H;
    this.roadY = Math.max(300, H - PANEL_H - ROAD_H + 20);
    this.phase = 'loading';
    this.cars = [];
    this.bets.clear();
    this.first = null;
    this.stake = loadJSON<number>(STAKE_KEY, 1000);
    fadeIn(this);
    (window as unknown as { __rally?: PlayScene }).__rally = this;

    const sky = this.add.image(W / 2, 0, 'bg_sky').setOrigin(0.5, 0);
    sky.setScale(Math.max(W / sky.width, (this.roadY + 120) / sky.height));
    this.far = this.add.tileSprite(0, this.roadY - 240, W, 260, 'far').setOrigin(0, 0);
    this.near = this.add.tileSprite(0, this.roadY - 214, W, 230, 'near').setOrigin(0, 0);
    this.road = this.add.tileSprite(0, this.roadY, W, ROAD_H, 'road').setOrigin(0, 0);
    this.road.setTileScale(1, ROAD_H / 340);
    this.add.rectangle(0, this.roadY + ROAD_H, W, H, 0x4e566b).setOrigin(0, 0);
    this.finishLine = this.add
      .image(0, this.roadY + 38, 'rally', 'finish')
      .setOrigin(0, 0)
      .setScale(1, (ROAD_H - 50) / 420);
    this.finishLine.setVisible(false);

    for (let i = 0; i < N; i++) this.cars.push(this.makeCar(i));
    this.placeCarsAtStart();

    // 标题（比赛开始后淡出）
    const title = this.add
      .container(W / 2, 170)
      .setDepth(50)
      .setName('title');
    title.add(
      label(this, -40, -40, t('rally.title1'), { size: 84, color: '#FFFFFF', strokeThickness: 14 }),
    );
    title.add(
      label(this, 60, 40, t('rally.title2'), { size: 92, color: '#FFC93C', strokeThickness: 14 }),
    );
    this.festivalHint = label(this, 20, 128, t('rally.festivalHint', { max: 10 }), {
      size: 28,
      color: '#FFFFFF',
    });
    title.add(this.festivalHint);
    this.tweens.add({
      targets: this.festivalHint,
      scale: 1.06,
      duration: 800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    title.setAngle(-3);
    this.tweens.add({ targets: title, scale: { from: 0, to: 1 }, duration: 500, ease: 'Back.Out' });

    this.panel = this.add.container(0, H - PANEL_H).setDepth(100);
    this.panel.add(
      makePanel(this, W - 20, PANEL_H + 40)
        .setOrigin(0, 0)
        .setPosition(10, 0),
    );
    this.body = this.add.container(0, 0);
    this.panel.add(this.body);

    sunPill(this, 20, 56);
    maxToggle(this, GAME_CONFIG.gameId, {
      canToggle: () =>
        this.phase === 'results' || (this.phase === 'betting' && (this.round?.stake ?? 0) === 0),
    });
    audioButtons(this, W - 128, 56, 64).setDepth(500);
    iconButton(this, W - 52, 56, 'btn_pause', () => this.openPause(), 64).setDepth(500);
    iconButton(this, W - 272, 56, 'hint', () => this.showRules(), 58).setDepth(500);
    this.openPause = bindPause(this, { home: 'Play' });
    footerNote(this);

    this.events.on(Phaser.Scenes.Events.UPDATE, (_t: number, dt: number) => this.tick(dt));

    void this.wager.info().then((info) => {
      this.info = info;
      if (info) {
        this.maxStake = info.maxStake;
        const max = this.festivalMax();
        this.festivalHint.setVisible(max > 1).setText(t('rally.festivalHint', { max }));
        if (!info.stakes.includes(this.stake))
          this.stake = info.stakes[Math.min(1, info.stakes.length - 1)]!;
      }
      ageGate(this, info, () => void this.loadRound());
    });
  }

  // ------------------------------------------------------------ 车

  private makeCar(i: number): Car {
    const scale = 0.6 + i * 0.05;
    const laneY = this.roadY + 108 + i * 86;
    const c = this.add
      .container(0, laneY)
      .setScale(scale)
      .setDepth(10 + i);
    const body = this.add
      .image(0, 0, 'rally', `auto_${i}`)
      .setOrigin(ORIGIN.x / 300, ORIGIN.y / 200);
    const wheels = [78, 238].map((wx) =>
      this.add.image(wx - ORIGIN.x, 164 - ORIGIN.y, 'rally', 'wheel').setScale(0.95),
    );
    const numTx = this.add
      .text(104 - ORIGIN.x, 112 - ORIGIN.y, String(i + 1), {
        fontFamily: FONT,
        fontSize: '36px',
        fontStyle: 'bold',
        color: INK,
      })
      .setOrigin(0.5);
    const dust = this.add.particles(0, 0, 'rally', {
      frame: 'dust',
      lifespan: 500,
      speedX: { min: -260, max: -120 },
      speedY: { min: -40, max: 0 },
      scale: { start: 0.7 * scale, end: 1.4 * scale },
      alpha: { start: 0.8, end: 0 },
      frequency: 70,
      emitting: false,
    });
    dust.setDepth(9 + i);
    c.add([body, numTx, ...wheels]);
    return { c, body, wheels, dust, laneY, scale };
  }

  private placeCarsAtStart() {
    this.cam = 0;
    this.raceT = 0;
    this.far.tilePositionX = 0;
    this.near.tilePositionX = 0;
    this.road.tilePositionX = 0;
    this.finishLine.setVisible(false);
    for (const car of this.cars) {
      this.tweens.killTweensOf(car.body);
      car.c.setPosition(this.startX(), car.laneY);
      car.body.setY(0);
      this.tweens.add({
        targets: car.body,
        y: -3,
        duration: 90,
        yoyo: true,
        repeat: -1,
        delay: Math.random() * 90,
      });
    }
  }

  private startX() {
    return Math.min(this.W * 0.42, 300);
  }

  /** 每帧：比赛中按剧本推进；车轮转动、背景卷动 */
  private tick(dt: number) {
    if (this.phase !== 'racing') return;
    this.raceT += dt / RACE_MS;
    const sx = this.startX();
    const pos = this.lanes.map((l) => progress(l, this.raceT) * TRACK);
    const lead = Math.max(...pos);
    const target = Math.min(Math.max(0, lead - (this.W - sx - 140)), TRACK - (this.W - sx - 260));
    const dCam = target - this.cam;
    this.cam = target;
    this.far.tilePositionX += dCam * 0.25;
    this.near.tilePositionX += dCam * 0.6;
    this.road.tilePositionX += dCam;
    const fx = sx + TRACK - this.cam;
    this.finishLine.setVisible(fx < this.W + 50).setX(fx);
    this.cars.forEach((car, i) => {
      const x = sx + pos[i]! - this.cam;
      const v = (x - car.c.x) / Math.max(dt, 1);
      car.c.x = x;
      for (const w of car.wheels) w.angle += (v + dCam / Math.max(dt, 1)) * dt * 1.6;
      car.dust.setPosition(x - 290 * car.scale, car.laneY - 10);
    });
    this.raceBeats(pos);
    if (this.raceT > this.lanes.reduce((m, l) => Math.max(m, l.finish), 0) + 0.12) this.endRace();
  }

  // ------------------------------------------------------------ 下注面板

  private async loadRound() {
    this.phase = 'loading';
    let r = await this.wager.current();
    if (!r) {
      const res = await this.wager.start({});
      if (!res.ok) {
        this.onFail(res.fail);
        this.renderOffline(res.fail);
        return;
      }
      r = res.round;
    } else toast(this, t('wager.resumed'));
    this.round = r;
    this.bets.clear();
    this.first = null;
    this.phase = 'betting';
    this.renderBetting();
  }

  private renderOffline(f: WagerFail) {
    this.body.removeAll(true);
    this.body.add(
      label(this, this.W / 2, 140, failText(f), { size: 32, color: INK, wrap: this.W - 120 }),
    );
    this.body.add(
      makeButton(this, this.W / 2, 300, t('common.retry'), () => void this.loadRound(), {
        width: 360,
        height: 96,
      }),
    );
  }

  private totalStake() {
    let s = 0;
    for (const b of this.bets.values()) s += b.stake;
    return s;
  }

  private oddsOf(b: { kind: RallyBetKind; a: number; b?: number }) {
    const o = this.round!.state.odds;
    return b.kind === 'win'
      ? o.win[b.a]!
      : b.kind === 'place'
        ? o.place[b.a]!
        : o.exacta[b.a]![b.b!]!;
  }

  private renderBetting() {
    const r = this.round;
    if (!r) return;
    const { W } = this;
    const s = r.state;
    this.body.removeAll(true);

    // 玩法切换
    const modes: RallyBetKind[] = ['win', 'place', 'exacta'];
    const tabW = (W - 80) / 3;
    modes.forEach((m, i) => {
      const on = this.mode === m;
      const b = makeButton(
        this,
        40 + tabW * (i + 0.5),
        46,
        t(`rally.${m}`),
        () => {
          this.mode = m;
          this.first = null;
          this.renderBetting();
        },
        { width: tabW - 12, height: 70, style: on ? 'primary' : 'plain', fontSize: 30 },
      );
      this.body.add(b);
    });

    const hint =
      this.mode === 'exacta'
        ? this.first === null
          ? t('rally.pickFirst')
          : t('rally.pickSecond')
        : this.bets.size === 0
          ? t('rally.noBets')
          : '';
    this.body.add(
      this.add
        .text(W / 2, 94, hint, { fontFamily: FONT, fontSize: '24px', color: '#7A6A55' })
        .setOrigin(0.5),
    );

    // 每辆车一行
    for (let i = 0; i < N; i++) {
      const y = 140 + i * 64;
      const row = this.add.container(0, y);
      const bg = this.add.graphics();
      bg.fillStyle(i % 2 ? 0xfbe9c6 : 0xfff4dc, 1).fillRoundedRect(28, -30, W - 56, 60, 18);
      row.add(bg);
      row.add(this.add.image(66, 0, 'rally', `badge_${i}`).setScale(0.54));
      row.add(
        this.add
          .text(66 + 36 * 0.54, -34 * 0.54, String(i + 1), {
            fontFamily: FONT,
            fontSize: '16px',
            fontStyle: 'bold',
            color: INK,
          })
          .setOrigin(0.5),
      );
      const nm = this.add
        .text(108, -12, t(`rally.names.${i}`), {
          fontFamily: FONT,
          fontSize: '30px',
          fontStyle: 'bold',
          color: INK,
        })
        .setOrigin(0, 0.5);
      row.add(nm);
      for (let k = 0; k < 5; k++)
        row.add(
          this.add
            .circle(112 + k * 20, 18, 7, k < s.form[i]! ? 0xff9f1c : 0xd9dee8)
            .setStrokeStyle(2.5, 0x1d2b53),
        );
      row.add(this.oddsButton(i));
      this.body.add(row);
    }

    // 押注额
    const stakes =
      this.info?.stakes ?? [500, 1000, 2000, 5000].map((v) => (this.wager.max ? v * 2 : v));
    if (!stakes.includes(this.stake)) this.stake = stakes[0]!;
    const picker = stakePicker(
      this,
      W / 2,
      400,
      stakes,
      this.stake,
      (v) => {
        this.stake = v;
        saveJSON(STAKE_KEY, v);
      },
      W - 80,
    );
    this.body.add(picker.container);

    // 底部：汇总 + Race!
    const total = this.totalStake();
    let maxWin = 0;
    for (const b of this.bets.values()) maxWin += Math.floor((b.stake * this.oddsOf(b)) / 100);
    const sum = this.add
      .text(
        40,
        452,
        this.bets.size ? t('rally.slip', { n: this.bets.size, stake: num(total) }) : '',
        {
          fontFamily: FONT,
          fontSize: '26px',
          fontStyle: 'bold',
          color: INK,
        },
      )
      .setOrigin(0, 0.5);
    const mw = this.add
      .text(40, 484, this.bets.size ? t('rally.maxWin', { amount: num(maxWin) }) : '', {
        fontFamily: FONT,
        fontSize: '22px',
        color: '#1FA398',
        fontStyle: 'bold',
      })
      .setOrigin(0, 0.5);
    const go = makeButton(this, W - 170, 466, t('rally.race'), () => void this.race(), {
      width: 280,
      height: 88,
      icon: 'btn_play',
    });
    go.setEnabled(this.bets.size > 0 && this.phase === 'betting');
    if (this.bets.size > 0)
      this.tweens.add({
        targets: go,
        scale: 1.05,
        duration: 600,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    this.body.add([sum, mw, go]);
  }

  private oddsButton(i: number): GameButton {
    const W = this.W;
    let txt: string;
    let on = false;
    if (this.mode === 'exacta') {
      if (this.first === null) {
        const placed = [...this.bets.values()].filter(
          (b) => b.kind === 'exacta' && b.a === i,
        ).length;
        txt = placed ? `1st · ${placed}` : '1st?';
        on = placed > 0;
      } else if (this.first === i) {
        txt = '1st ✓';
        on = true;
      } else {
        const k = betKey({ kind: 'exacta', a: this.first, b: i });
        const b = this.bets.get(k);
        txt = b
          ? `☀${num(b.stake)}`
          : multText(this.oddsOf({ kind: 'exacta', a: this.first, b: i }));
        on = !!b;
      }
    } else {
      const k = betKey({ kind: this.mode, a: i });
      const b = this.bets.get(k);
      txt = b ? `☀${num(b.stake)}` : multText(this.oddsOf({ kind: this.mode, a: i }));
      on = !!b;
    }
    // 基础赔率不到 ×1.01 的玩法本场不开放
    const closed =
      !on &&
      !(this.mode === 'exacta' && (this.first === null || this.first === i)) &&
      this.oddsOf(
        this.mode === 'exacta'
          ? { kind: 'exacta', a: this.first!, b: i }
          : { kind: this.mode, a: i },
      ) <= 0;
    if (closed) txt = t('rally.unavailable');
    const btn = makeButton(this, W - 150, -2, txt, () => this.tapOdds(i), {
      width: 220,
      height: 60,
      style: on ? 'primary' : 'secondary',
      fontSize: 30,
    });
    btn.setEnabled(this.phase === 'betting' && !closed);
    return btn;
  }

  private tapOdds(i: number) {
    if (this.phase !== 'betting') return;
    if (this.mode === 'exacta' && this.first === null) {
      this.first = i;
      Sfx.play('chip');
      return this.renderBetting();
    }
    if (this.mode === 'exacta' && this.first === i) {
      this.first = null;
      return this.renderBetting();
    }
    const bet: RallyBet =
      this.mode === 'exacta'
        ? { kind: 'exacta', a: this.first!, b: i, stake: this.stake }
        : { kind: this.mode, a: i, stake: this.stake };
    const k = betKey(bet);
    if (this.bets.has(k)) {
      this.bets.delete(k);
    } else {
      if (this.bets.size >= MAX_BETS) {
        toast(this, t('rally.tooMany', { n: MAX_BETS }));
        return;
      }
      if (this.totalStake() + bet.stake > this.maxStake) {
        toast(this, t('rally.overLimit', { max: num(this.maxStake) }));
        return;
      }
      this.bets.set(k, bet);
      Sfx.play('chip');
      vibrate(10);
    }
    if (this.mode === 'exacta') this.first = null;
    this.renderBetting();
  }

  // ------------------------------------------------------------ 比赛

  private async race() {
    const r = this.round;
    if (!r || this.phase !== 'betting' || this.bets.size === 0) return;
    this.phase = 'busy';
    this.renderBetting();
    const bets = [...this.bets.values()].map(({ kind, a, b, stake }) => ({ kind, a, b, stake }));
    const res = await this.wager.act(r, { type: 'bet', bets });
    if (!res.ok) {
      this.onFail(res.fail);
      if (res.fail === 'conflict') return void this.loadRound();
      this.phase = 'betting';
      return this.renderBetting();
    }
    Sfx.play('sun_spend');
    this.round = res.round;
    const order = res.round.state.order!;
    this.plan = planRace(order);
    this.lanes = this.plan.lanes;
    this.beats.clear();

    // 面板滑下去，标题淡出，倒计时
    const title = this.children.getByName('title');
    if (title) this.tweens.add({ targets: title, alpha: 0, duration: 300 });
    this.tweens.add({ targets: this.panel, y: this.H - STRIP_H, duration: 420, ease: 'Cubic.In' });
    this.renderStrip();
    await this.countdown();
    Sfx.play('engine', { volume: 0.6 });
    Sfx.play('crowd', { volume: 0.5 });
    for (const car of this.cars) car.dust.start();
    this.raceT = 0;
    this.phase = 'racing';
  }

  private async countdown() {
    const { W } = this;
    const y = this.roadY - 120;
    for (const s of ['3', '2', '1']) {
      const tx = label(this, W / 2, y, s, {
        size: 140,
        color: '#FFFFFF',
        strokeThickness: 18,
      }).setDepth(300);
      tx.setScale(0.3);
      Sfx.play('ui_click');
      this.tweens.add({ targets: tx, scale: 1, duration: 260, ease: 'Back.Out' });
      this.tweens.add({
        targets: tx,
        alpha: 0,
        delay: 420,
        duration: 160,
        onComplete: () => tx.destroy(),
      });
      await this.wait(560);
    }
    Sfx.play('horn');
    floatText(this, W / 2, y, t('rally.go'), {
      size: 120,
      color: '#FFC93C',
      hold: 300,
      depth: 300,
    });
  }

  /** 节日加倍的最大倍数（后台配置；还没拿到配置时按默认表）。 */
  private festivalMax() {
    const table = this.info?.lucky ?? [[10, 1]];
    return table.reduce((m, [x]) => Math.max(m, x), 1);
  }

  /** 比赛中的演出节点：三成路程时揭晓节日加倍；冠军冲线时如果咬得很紧，来一个照片判定。 */
  private raceBeats(pos: number[]) {
    const r = this.round;
    if (!r || !this.plan) return;
    const boost = r.state.boost ?? 1;
    if (boost > 1 && this.raceT > 0.3 && !this.beats.has('festival')) {
      this.beats.add('festival');
      this.festivalBanner(boost);
    }
    const winner = r.state.order![0]!;
    if (this.plan.photo && !this.beats.has('photo') && pos[winner]! >= TRACK - 4) {
      this.beats.add('photo');
      Sfx.play('photo');
      this.cameras.main.flash(160, 255, 255, 255);
      floatText(this, this.W / 2, this.roadY - 120, t('rally.photo'), {
        size: 72,
        color: '#FFFFFF',
        hold: 900,
        depth: 300,
      });
    }
  }

  private festivalBanner(boost: number) {
    const { W } = this;
    Sfx.play('festival');
    vibrate([20, 20, 40]);
    const y = this.roadY - 150;
    const c = this.add.container(W / 2, y).setDepth(300);
    const band = this.add.rectangle(0, 0, W + 40, 150, 0xf2542d, 0.94).setStrokeStyle(6, 0xffc93c);
    c.add(band);
    c.add(label(this, 0, -30, t('rally.festival'), { size: 58, color: '#FFC93C' }));
    c.add(label(this, 0, 36, t('rally.festivalX', { x: boost }), { size: 40, color: '#FFFFFF' }));
    c.setScale(1, 0);
    this.tweens.add({ targets: c, scaleY: 1, duration: 260, ease: 'Back.Out' });
    this.tweens.add({
      targets: c,
      alpha: 0,
      y: y - 40,
      delay: 1900,
      duration: 400,
      onComplete: () => c.destroy(),
    });
    burst(this, W / 2, y, 'fx-star', boost >= 5 ? 40 : 24, {
      tint: [0xffc93c, 0xfff3b0, 0xff9f1c, 0xffffff],
      speed: { min: 220, max: 640 },
    });
    if (boost >= 5) confetti(this, 90);
  }

  private endRace() {
    this.phase = 'results';
    for (const car of this.cars) car.dust.stop();
    const r = this.round!;
    const won = r.payout > 0;
    const winner = r.state.order![0]!;
    const car = this.cars[winner]!;
    const trophy = this.add
      .image(car.c.x - 150 * car.scale, car.laneY - 210 * car.scale, 'rally', 'trophy')
      .setScale(0)
      .setDepth(60);
    this.tweens.add({ targets: trophy, scale: 0.7, duration: 400, ease: 'Back.Out' });
    Sfx.play('horn');
    this.time.delayedCall(500, () => {
      if (won) {
        Sfx.play('win');
        confetti(this, 100);
        vibrate([30, 30, 60]);
      } else Sfx.play('lose', { volume: 0.6 });
      this.wager.reveal();
      this.renderResults();
      this.tweens.add({
        targets: this.panel,
        y: this.H - PANEL_H,
        duration: 420,
        ease: 'Back.Out',
      });
      void this.wager.info().then((info) => info && (this.info = info));
    });
    this.time.delayedCall(4000, () => trophy.destroy());
  }

  private renderResults() {
    const r = this.round!;
    const { W } = this;
    this.body.removeAll(true);
    const boost = r.state.boost ?? 1;
    this.body.add(
      label(
        this,
        W / 2,
        50,
        boost > 1
          ? `${t('rally.results')} · 🎉 ${t('rally.festivalX', { x: boost })}`
          : t('rally.results'),
        { size: boost > 1 ? 36 : 44, color: boost > 1 ? '#F2542D' : INK },
      ),
    );
    const order = r.state.order!;
    order.forEach((runner, place) => {
      const x = W / 2 + (place - 1.5) * 150;
      const c = this.add.container(x, 140);
      c.add(this.add.image(0, 0, 'rally', `badge_${runner}`).setScale(place === 0 ? 0.9 : 0.7));
      c.add(
        label(this, 0, 62, `${place + 1}`, {
          size: 34,
          color: place === 0 ? '#FFC93C' : '#FFFFFF',
        }),
      );
      c.setScale(0);
      this.tweens.add({
        targets: c,
        scale: 1,
        delay: place * 120,
        duration: 320,
        ease: 'Back.Out',
      });
      this.body.add(c);
    });
    r.state.bets.forEach((b, i) => {
      const y = 236 + i * 42;
      const name =
        b.kind === 'win'
          ? t('rally.betWin', { a: b.a + 1 })
          : b.kind === 'place'
            ? t('rally.betPlace', { a: b.a + 1 })
            : t('rally.betExacta', { a: b.a + 1, b: (b.b ?? 0) + 1 });
      this.body.add(
        this.add
          .text(48, y, `${name}  ☀${num(b.stake)} ${multText(b.x100)}`, {
            fontFamily: FONT,
            fontSize: '26px',
            color: INK,
          })
          .setOrigin(0, 0.5),
      );
      this.body.add(
        this.add
          .text(W - 48, y, b.won ? `+${num(b.payout)}` : t('rally.lost'), {
            fontFamily: FONT,
            fontSize: '28px',
            fontStyle: 'bold',
            color: b.won ? '#1FA398' : '#9AA5B8',
          })
          .setOrigin(1, 0.5),
      );
    });
    const totalY = 236 + Math.max(1, r.state.bets.length) * 42 + 8;
    this.body.add(
      label(
        this,
        W / 2,
        totalY,
        r.payout > 0 ? t('wager.youWon', { amount: num(r.payout) }) : t('wager.noWin'),
        {
          size: 36,
          color: r.payout > 0 ? '#FFC93C' : '#FFFFFF',
        },
      ),
    );
    this.body.add(
      makeButton(this, W / 2, 468, t('rally.nextRace'), () => this.nextRace(), {
        width: 380,
        height: 92,
        icon: 'btn_play',
      }),
    );
  }

  /** 比赛中底部那一条：自己押了哪几注 */
  private renderStrip() {
    const { W } = this;
    this.body.removeAll(true);
    const bets = [...this.bets.values()];
    const w = Math.min(200, (W - 60) / Math.max(1, bets.length));
    bets.forEach((b, i) => {
      const x = W / 2 + (i - (bets.length - 1) / 2) * w;
      const c = this.add.container(x, 70);
      const g = this.add.graphics();
      g.fillStyle(0x1fa398, 1).fillRoundedRect(-w / 2 + 6, -40, w - 12, 80, 20);
      g.lineStyle(4, 0x1d2b53, 1).strokeRoundedRect(-w / 2 + 6, -40, w - 12, 80, 20);
      c.add(g);
      const ids = b.kind === 'exacta' ? [b.a, b.b!] : [b.a];
      ids.forEach((id, k) =>
        c.add(
          this.add
            .image((k - (ids.length - 1) / 2) * 40 - 30, -4, 'rally', `badge_${id}`)
            .setScale(0.36),
        ),
      );
      c.add(
        this.add
          .text(26, -12, t(`rally.${b.kind}`), {
            fontFamily: FONT,
            fontSize: '18px',
            color: '#FFFFFF',
            fontStyle: 'bold',
          })
          .setOrigin(0, 0.5),
      );
      c.add(
        this.add
          .text(26, 14, `☀${num(b.stake)}`, {
            fontFamily: FONT,
            fontSize: '20px',
            color: '#FFC93C',
            fontStyle: 'bold',
          })
          .setOrigin(0, 0.5),
      );
      this.body.add(c);
    });
  }

  private nextRace() {
    if (this.phase !== 'results') return;
    this.round = null;
    this.placeCarsAtStart();
    const title = this.children.getByName('title') as Phaser.GameObjects.Container | null;
    if (title) this.tweens.add({ targets: title, alpha: 1, duration: 300 });
    this.body.removeAll(true);
    void this.loadRound();
  }

  // ------------------------------------------------------------ 其它

  private onFail(f: WagerFail) {
    Sfx.play('error');
    if (f === 'insufficient') {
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

  private showRules() {
    showModal(this, {
      title: t('wager.rules'),
      lines: [
        t('rally.rules1'),
        t('rally.rules2'),
        t('rally.rules3', { n: MAX_BETS }),
        t('rally.rules4'),
        ...(this.festivalMax() > 1 ? [t('rally.rules5', { max: this.festivalMax() })] : []),
        t('wager.gateNoCash'),
      ],
      ok: t('common.ok'),
      icon: 'hint',
    });
  }

  private wait(ms: number) {
    return new Promise<void>((r) => this.time.delayedCall(ms, r));
  }
}
