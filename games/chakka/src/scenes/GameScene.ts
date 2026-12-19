import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, confetti, fadeIn, floatText, goto, hitStop } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { SunSDK, sdkReady, spend } from '../../../_kit/src/sdk';
import {
  dim,
  iconButton,
  itemChip,
  label,
  makeButton,
  makePanel,
  popIn,
  spendButton,
  starRow,
  sunPill,
  toast,
} from '../../../_kit/src/ui';
import { LEVELS, levelById } from '../levels';
import type { ShotInput } from '../logic/batting';
import { recommendShot } from '../logic/bot';
import { coinsFor } from '../logic/batters';
import { ballAt, type Delivery } from '../logic/delivery';
import { PITCH } from '../logic/field';
import { Match, type BallPlay, type BallResult, type MatchMode } from '../logic/match';
import { addCoins, currentBatter, loadSave, recordSuper, recordWin } from '../store';
import {
  PALETTES,
  drawBackdrop,
  drawBall,
  drawBatter,
  drawBowler,
  drawFielders3D,
  drawPitchMarker,
  drawRadar,
  drawStumps,
} from './render/draw';
import { makeCamera, project, type Camera } from './render/projection';

type State = 'idle' | 'runup' | 'flight' | 'pass' | 'hit' | 'choice' | 'result' | 'ended';

export interface GameData {
  mode?: MatchMode;
  level?: number;
}

/** 自动化测试 / 调试用：传给 autoPlay 的击球 */
export type AutoShot = Partial<ShotInput> | 'best' | 'leave';

/** 自动击球/倍速只在开发环境和带 mock 钱包的测试包里可用（正式包里只保留只读的 state()） */
const DEBUG = import.meta.env.DEV || import.meta.env.VITE_SUN_MOCK === '1';

const RUNUP_S = 1.1;
/** 点按（防守）和滑动的分界、贴地和高吊的分界（像素） */
const TAP_PX = 36;
const LOFT_PX = 230;

/**
 * 对局场景：击球手身后的伪 3D 视角看来球 → 滑动击球 → 俯视大地图看球的去向和守场员 →
 * 选择跑分 → 结算。所有规则都在 logic/，这里只负责输入、节奏和画面。
 */
export class GameScene extends Phaser.Scene {
  private mode: MatchMode = 'career';
  private match!: Match;
  private cam!: Camera;
  private state: State = 'idle';
  private gfx!: Phaser.GameObjects.Graphics;
  private radarG!: Phaser.GameObjects.Graphics;
  private bigG!: Phaser.GameObjects.Graphics;
  private bigDim!: Phaser.GameObjects.Rectangle;
  private scoreTx!: Phaser.GameObjects.Text;
  private subTx!: Phaser.GameObjects.Text;
  private wktTx!: Phaser.GameObjects.Text;
  private histTx!: Phaser.GameObjects.Text;
  private bowlerTx!: Phaser.GameObjects.Text;
  private tutTx?: Phaser.GameObjects.Text;
  private hotTx!: Phaser.GameObjects.Text;
  private hintChip?: ReturnType<typeof itemChip>;
  private rebowlChip?: ReturnType<typeof itemChip>;
  private choiceUi?: Phaser.GameObjects.Container;
  private openPause!: () => void;

  private delivery: Delivery | null = null;
  private play: BallPlay | null = null;
  /** 当前阶段已经过的时间（秒，游戏时间） */
  private clock = 0;
  private flightClock = 0;
  private swingT = -1;
  private swingAim = 0;
  private stumpsDown = false;
  private down: { x: number; y: number } | null = null;
  private aimPreview: number | null = null;
  private hitDuration = 1;
  private choiceLeft = 0;
  private nextTimer?: Phaser.Time.TimerEvent;
  private busy = false;

  /** 调试钩子：自动击球、倍速 */
  private auto: AutoShot | null = null;
  private autoKeep = false;
  private autoChoice = 0;
  private speed = 1;

  constructor() {
    super('Game');
  }

  init(data: GameData) {
    this.mode = data.mode ?? 'career';
    const save = loadSave();
    const level = this.mode === 'career' ? levelById(data.level ?? save.unlocked) : undefined;
    this.match = new Match({
      mode: this.mode,
      level,
      batter: currentBatter(save).stats,
      seed: (Date.now() ^ ((level?.id ?? 0) * 7919)) >>> 0,
    });
    this.state = 'idle';
    this.delivery = null;
    this.play = null;
    this.busy = false;
    this.auto = null;
    this.down = null;
    this.aimPreview = null;
    this.stumpsDown = false;
    this.swingT = -1;
  }

  create() {
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    this.cam = makeCamera(W, H);
    const m = this.match;

    const bg = this.add.graphics().setDepth(0);
    drawBackdrop(bg, this.cam, W, H, m.venue);
    this.gfx = this.add.graphics().setDepth(10);
    this.radarG = this.add.graphics().setDepth(20);
    this.bigDim = this.add
      .rectangle(0, 0, W, H, 0x0b1b33, 0.55)
      .setOrigin(0)
      .setDepth(590)
      .setVisible(false);
    this.bigG = this.add.graphics().setDepth(600);

    // ── HUD ──
    this.add.rectangle(0, 0, W, 236, 0x0b1b33, 0.55).setOrigin(0).setDepth(100);
    this.scoreTx = label(this, W / 2, 112, '', { size: 64, color: '#FFC93C' }).setDepth(110);
    this.subTx = label(this, W / 2, 168, '', { size: 28, maxWidth: W - 60 }).setDepth(110);
    this.wktTx = label(this, W - 24, 208, '', { size: 26 })
      .setOrigin(1, 0.5)
      .setDepth(110);
    this.histTx = label(this, 24, 208, '', { size: 26 }).setOrigin(0, 0.5).setDepth(110);
    this.bowlerTx = label(this, W / 2, 272, '', { size: 28, maxWidth: W - 40 }).setDepth(110);
    this.hotTx = label(this, W / 2, H - 112, '', { size: 26, color: '#FFC93C' }).setDepth(110);
    sunPill(this, 20, 56);
    this.openPause = bindPause(this, { home: 'Menu', restart: () => this.scene.restart() });
    iconButton(this, W - 56, 56, 'btn_pause', () => this.openPause(), 72).setDepth(120);

    if (m.level.tutorial && this.mode === 'career') {
      this.tutTx = label(this, W / 2, H - 330, t(m.level.tutorial), {
        size: 30,
        wrap: W - 80,
      }).setDepth(110);
    }

    // ── Sun 道具 ──
    if (sdkReady()) {
      this.hintChip = itemChip(
        this,
        W - 196,
        H - 150,
        'hint',
        undefined,
        () => void this.buyHint(),
        88,
      );
      this.rebowlChip = itemChip(
        this,
        W - 84,
        H - 150,
        'reroll',
        undefined,
        () => void this.buyRebowl(),
        88,
      );
      this.hintChip.setDepth(120);
      this.rebowlChip.setDepth(120).setEnabled(false);
    }

    // ── 输入：滑动 = 击球，轻点 = 防守 ──
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: unknown[]) => {
      if (over.length > 0 || p.y < 236) return;
      this.down = { x: p.x, y: p.y };
      this.aimPreview = null;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.down || !p.isDown) return;
      const dx = p.x - this.down.x;
      const dy = p.y - this.down.y;
      this.aimPreview = Math.hypot(dx, dy) >= TAP_PX ? (Math.atan2(dx, -dy) * 180) / Math.PI : null;
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      const d = this.down;
      this.down = null;
      this.aimPreview = null;
      if (!d || this.state !== 'flight') return;
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      const len = Math.hypot(dx, dy);
      this.shoot({
        aimDeg: (Math.atan2(dx, -dy) * 180) / Math.PI,
        loft: len >= LOFT_PX ? Phaser.Math.Clamp((len - LOFT_PX) / 200, 0.15, 1) : 0,
        block: len < TAP_PX,
        errMs: this.errNow(),
      });
    });

    this.installDebug();
    this.refreshHud();
    this.time.delayedCall(700, () => this.startBall());
  }

  // ───────────────────────── 每球流程 ─────────────────────────

  private startBall() {
    const m = this.match;
    if (m.status !== 'playing') return this.endMatch();
    this.rebowlChip?.setEnabled(false);
    const fieldBefore = m.field;
    this.delivery = m.nextDelivery();
    this.play = null;
    this.clock = 0;
    this.flightClock = 0;
    this.swingT = -1;
    this.stumpsDown = false;
    this.state = 'runup';
    if (m.field !== fieldBefore && m.ballsBowled > 0) {
      toast(this, t('chakka.fieldChange'), 1200);
    }
    this.refreshHud();
  }

  /** 现在松手的话，离最佳击球时刻差多少毫秒（真实时间） */
  private errNow(): number {
    const d = this.delivery!;
    return (this.flightClock - d.tHit) * 1000 * this.slow();
  }

  /** hot streak 时来球放慢 */
  private slow(): number {
    return this.match.hot ? 1.25 : 1;
  }

  private shoot(input: ShotInput | null) {
    if (this.state !== 'flight' || !this.delivery) return;
    const m = this.match;
    const play = m.playShot(input);
    this.play = play;
    const c = play.contact;
    const { width: W, height: H } = this.scale;
    if (input) {
      this.swingT = 0;
      this.swingAim = input.block ? 0 : input.aimDeg;
      Sfx.play('whoosh', { volume: 0.5 });
    }
    const jx = W / 2;
    const jy = H * 0.52;
    const colors: Record<string, string> = {
      perfect: '#FFC93C',
      good: '#7CFC8A',
      early: '#FFB4A2',
      late: '#FFB4A2',
      miss: '#FF6B6B',
      leave: '#FFFFFF',
    };
    const text = c.contact === 'edge' ? t('chakka.shot.edge') : t(`chakka.shot.${c.judgement}`);
    floatText(this, jx, jy, text, { color: colors[c.judgement], size: 54 });

    if (play.flight) {
      Sfx.play('bat_hit', { rate: c.judgement === 'perfect' ? 1.1 : 0.95 });
      if (c.judgement === 'perfect') {
        hitStop(this, 70);
        vibrate(20);
        const s = project(this.cam, 0, 0.3, 0.8);
        burst(this, s.x, s.y, 'fx-spark', 14, {}, 300);
      }
      this.state = 'hit';
      this.clock = 0;
      // 回放时长：真实飞行时间压缩到 1.1–3 秒
      this.hitDuration = Phaser.Math.Clamp(play.flight.t * 0.75, 1.1, 3);
      this.bigDim.setVisible(true).setAlpha(0);
      this.tweens.add({ targets: this.bigDim, alpha: 1, duration: 200, delay: 150 });
    } else {
      this.state = 'pass';
      this.clock = 0;
    }
  }

  /** 击球后的回放结束：需要选择跑分就弹按钮，否则直接结算 */
  private afterHit() {
    const play = this.play!;
    if (play.options.length > 1) {
      this.state = 'choice';
      this.choiceLeft = 3;
      this.showChoice(play);
      if (this.auto !== null || this.autoKeep) this.choose(this.autoChoice);
    } else {
      this.finishBall(0);
    }
  }

  private showChoice(play: BallPlay) {
    const { width: W, height: H } = this.scale;
    const [safe, push] = play.options as [BallPlay['options'][0], BallPlay['options'][0]];
    const c = this.add.container(W / 2, H - 250).setDepth(700);
    const safeText =
      safe.runs === 0 ? t('chakka.run.stay') : t('chakka.run.take', { n: safe.runs });
    c.add(
      makeButton(this, -170, 0, safeText, () => this.choose(0), {
        width: 310,
        height: 104,
        style: 'secondary',
        fontSize: 34,
      }),
    );
    c.add(
      makeButton(
        this,
        170,
        0,
        t('chakka.run.push', { n: push.runs, risk: Math.round(push.risk * 100) }),
        () => this.choose(1),
        { width: 310, height: 104, fontSize: 30 },
      ),
    );
    const bar = this.add.rectangle(-320, 74, 640, 10, 0xffc93c).setOrigin(0, 0.5);
    c.add(bar);
    this.tweens.add({ targets: bar, scaleX: 0, duration: 3000 / this.speed });
    this.choiceUi = c;
  }

  private choose(i: number) {
    if (this.state !== 'choice') return;
    this.choiceUi?.destroy();
    this.choiceUi = undefined;
    this.finishBall(i);
  }

  private finishBall(choice: number) {
    const m = this.match;
    const play = this.play!;
    const r = m.commit(choice);
    this.state = 'result';
    this.clock = 0;
    this.bigDim.setVisible(false);
    this.bigG.clear();
    this.announce(r, play);
    this.refreshHud();
    if (r.overEnded || r.status !== 'playing') {
      SunSDK.reportProgress(m.sdkScore());
    }
    // 出局后多停一会儿，给玩家点“重投”的时间
    this.rebowlChip?.setEnabled(m.canRebowl());
    const wait = (r.out && this.rebowlChip ? 2400 : 1100) / this.speed;
    this.nextTimer = this.time.delayedCall(wait, () => {
      if (this.busy) return;
      if (m.status === 'playing') this.startBall();
      else this.endMatch();
    });
    if (this.tutTx && m.ballsBowled >= 3) {
      this.tutTx.destroy();
      this.tutTx = undefined;
    }
  }

  private announce(r: BallResult, play: BallPlay) {
    const { width: W, height: H } = this.scale;
    const y = H * 0.4;
    if (r.out) {
      this.stumpsDown = r.out === 'bowled' || r.out === 'run_out';
      Sfx.play('wicket');
      vibrate([40, 60, 40]);
      this.cameras.main.shake(180, 0.006);
      floatText(this, W / 2, y, t(`chakka.out.${r.out}`), {
        color: '#FF6B6B',
        size: 84,
        hold: 900,
      });
    } else if (r.boundary === 6) {
      Sfx.play('six');
      Sfx.play('crowd_cheer', { volume: 0.6 });
      confetti(this, 60);
      floatText(this, W / 2, y, t('chakka.six'), { color: '#FFC93C', size: 110, hold: 800 });
    } else if (r.boundary === 4) {
      Sfx.play('four');
      floatText(this, W / 2, y, t('chakka.four'), { color: '#7CFC8A', size: 96, hold: 700 });
    } else if (r.runs > 0) {
      floatText(this, W / 2, y, `+${r.runs}`, { color: '#FFFFFF', size: 80 });
    } else if (play.flight?.kind === 'dropped') {
      floatText(this, W / 2, y, t('chakka.dropped'), { color: '#FFFFFF', size: 56 });
    } else {
      floatText(this, W / 2, y, t('chakka.dot'), { color: '#D0D6E8', size: 48 });
    }
    if (r.ignitedHot) {
      Sfx.play('crowd_cheer');
      floatText(this, W / 2, y + 120, t('chakka.hot'), { color: '#FF7B00', size: 72, hold: 900 });
    }
  }

  // ───────────────────────── 画面 ─────────────────────────

  override update(_time: number, deltaMs: number) {
    const dt = (Math.min(deltaMs, 50) / 1000) * this.speed;
    const d = this.delivery;
    this.clock += dt;

    if (this.state === 'runup' && this.clock >= RUNUP_S) {
      this.state = 'flight';
      this.flightClock = 0;
    } else if (this.state === 'flight' && d) {
      this.flightClock += dt / this.slow();
      // 自动击球（调试 / Playwright）
      if (this.auto !== null) {
        const shot = this.resolveAuto(d);
        if (shot === null) {
          if (this.flightClock >= d.tHit + 0.05) this.consumeAuto(null);
        } else if (this.errNow() >= shot.errMs) {
          // 用请求的误差值（不受帧间隔影响，自动化测试结果稳定）
          this.consumeAuto(shot);
        }
      }
      // 球过去了还没出手 = leave
      if (this.state === 'flight' && this.flightClock > d.tHit + 0.22) this.shoot(null);
    } else if (this.state === 'pass' && d) {
      this.flightClock += dt / this.slow();
      if (this.play?.contact.dismissal === 'bowled' && this.flightClock >= d.tHit + 0.05) {
        this.stumpsDown = true;
      }
      if (this.clock > 0.45) this.finishBall(0);
    } else if (this.state === 'hit') {
      if (this.clock >= this.hitDuration + 0.25) this.afterHit();
    } else if (this.state === 'choice') {
      this.choiceLeft -= dt;
      if (this.choiceLeft <= 0) this.choose(0);
    }
    if (this.swingT >= 0) this.swingT = Math.min(1, this.swingT + dt / 0.12);

    this.render3D();
    this.renderRadars();
  }

  private render3D() {
    const g = this.gfx;
    const cam = this.cam;
    const m = this.match;
    const d = this.delivery;
    const night = PALETTES[m.venue.id].night;
    g.clear();
    drawStumps(g, cam, PITCH.bowlStumpsY);
    drawFielders3D(g, cam, m.fielders);
    if (this.state === 'runup') drawBowler(g, cam, this.clock / RUNUP_S, d?.release.x ?? 0.45);
    else drawBowler(g, cam, 1, d?.release.x ?? 0.45);

    const flying = this.state === 'flight' || this.state === 'pass';
    if (d && (this.state === 'runup' || flying)) {
      // 落点标记：hint 读出时从助跑就显示；否则出手后过一会儿才出现
      const shown = m.revealed || (flying && this.flightClock > d.tBounce * 0.3);
      if (shown && this.flightClock < d.tBounce + 0.1)
        drawPitchMarker(g, cam, d.pitch, 0.9, m.revealed);
    }
    if (d && this.state === 'flight') {
      // 时机圈：收缩到击球点时就是最佳时机
      const left = Math.max(0, d.tHit - this.flightClock);
      const c = project(cam, d.atBatter.x, 0, Math.max(0.3, d.atBatter.z));
      const r = c.scale * (0.16 + left * 0.9);
      g.lineStyle(4, 0xffffff, Phaser.Math.Clamp(1.1 - left, 0.2, 0.9)).strokeCircle(c.x, c.y, r);
      g.lineStyle(3, 0xffc93c, 0.9).strokeCircle(c.x, c.y, c.scale * 0.16);
      // 推荐击球方向（教程前几关 / hint 生效时）
      if (m.revealed || (this.mode === 'career' && m.level.id <= 3)) {
        // 屏幕上的滑动方向：上 = 直线，右 = off 侧
        const a = ((recommendShot(d, m.fielders).aimDeg - 90) * Math.PI) / 180;
        const bx = this.scale.width / 2;
        const by = this.scale.height - 450;
        const ex = bx + Math.cos(a) * 96;
        const ey = by + Math.sin(a) * 96;
        g.lineStyle(10, 0xffc93c, 0.9).lineBetween(bx, by, ex, ey);
        g.fillStyle(0xffc93c, 1).fillCircle(ex, ey, 16);
        g.fillStyle(0xffffff, 0.9).fillCircle(bx, by, 9);
      }
    }
    drawStumps(g, cam, PITCH.batStumpsY, this.stumpsDown);
    drawBatter(g, cam, Math.max(0, this.swingT), this.swingAim, m.hot);
    if (d && flying) {
      drawBall(g, cam, ballAt(d, this.flightClock), night ? 0xffffff : 0xd62828);
    } else if (this.state === 'hit' && this.play?.flight) {
      // 击出的球先在 3D 视角里飞出去
      const f = this.play.flight;
      const tt = Math.min(f.t, (this.clock / this.hitDuration) * f.t);
      const s = sampleAt(f.path, tt);
      drawBall(g, cam, s, night ? 0xffffff : 0xd62828);
    }
    // 滑动中的瞄准线
    if (this.down && this.aimPreview !== null) {
      const p = this.input.activePointer;
      g.lineStyle(10, 0xffffff, 0.5).lineBetween(this.down.x, this.down.y, p.x, p.y);
      const len = Math.hypot(p.x - this.down.x, p.y - this.down.y);
      g.fillStyle(len >= LOFT_PX ? 0xffc93c : 0xffffff, 0.9).fillCircle(
        p.x,
        p.y,
        len >= LOFT_PX ? 22 : 14,
      );
    }
  }

  private renderRadars() {
    const { width: W, height: H } = this.scale;
    const m = this.match;
    const night = PALETTES[m.venue.id].night;
    const g = this.radarG;
    g.clear();
    drawRadar(g, 118, H - 140, 96, m.venue, m.fielders, {
      movedId: m.field.movedId,
      aimDeg: this.aimPreview,
      night,
    });
    // 气势条
    const bw = 250;
    const bx = W / 2 - bw / 2 + 10;
    const by = H - 70;
    g.fillStyle(0x0b1b33, 0.7).fillRoundedRect(bx - 4, by - 4, bw + 8, 30, 15);
    g.fillStyle(m.hot ? 0xff7b00 : 0xffc93c, 1);
    g.fillRoundedRect(bx, by, Math.max(22, (bw * m.momentum.meter) / 100), 22, 11);

    const big = this.bigG;
    big.clear();
    if (this.state === 'hit' && this.play?.flight && this.clock > 0.15) {
      const f = this.play.flight;
      const k = Phaser.Math.Clamp(this.clock / this.hitDuration, 0, 1);
      const chaser =
        f.fielderId !== undefined
          ? { id: f.fielderId, to: f.at, k: Phaser.Math.Easing.Sine.Out(k) }
          : undefined;
      drawRadar(big, W / 2, H * 0.47, Math.min(W * 0.44, H * 0.3), m.venue, m.fielders, {
        path: f.path,
        t: k * f.t,
        chaser,
        night,
      });
    }
  }

  private refreshHud() {
    const m = this.match;
    if (this.mode === 'career') {
      this.scoreTx.setText(`${num(m.runs)} / ${num(m.target)}`);
      this.subTx.setText(
        m.status === 'won'
          ? t('chakka.result.won')
          : t('chakka.hud.need', { runs: m.need, balls: m.ballsLeft }),
      );
    } else {
      this.scoreTx.setText(num(m.runs));
      this.subTx.setText(t('chakka.hud.superOver', { n: m.over + 1 }));
    }
    this.wktTx.setText(t('chakka.hud.wickets', { n: Math.max(0, m.wicketsLeft) }));
    this.histTx.setText(m.history.slice(-6).join('  '));
    this.hotTx.setText(
      m.hot ? t('chakka.hud.hotBalls', { n: m.momentum.hotBalls }) : t('chakka.hud.momentum'),
    );
    const d = this.delivery;
    if (d && m.phase === 'bowled') {
      const kind = m.revealed ? d.kind : d.looksLike;
      this.bowlerTx.setText(
        `${t(`chakka.bowler.${m.bowler.id}`)} · ${t(`chakka.kind.${kind}`)}${m.revealed ? ` · ${t('chakka.kmh', { speed: d.speedKmh })}` : ''}`,
      );
      this.bowlerTx.setColor(m.revealed ? '#FFC93C' : '#FFFFFF');
    } else {
      this.bowlerTx.setText(
        `${t(`chakka.bowler.${m.bowler.id}`)} · ${t(`chakka.bowlerType.${m.bowler.type}`)}`,
      );
      this.bowlerTx.setColor('#FFFFFF');
    }
    this.hintChip?.setEnabled(m.hintBalls === 0);
  }

  // ───────────────────────── Sun 道具 ─────────────────────────

  private async buyHint() {
    if (this.busy || this.match.hintBalls > 0 || this.state === 'ended') return;
    const r = await spend('hint');
    if (r !== 'ok') return;
    this.match.useHint();
    toast(this, t('chakka.item.hintOn', { n: this.match.hintBalls }));
    this.refreshHud();
  }

  private async buyRebowl(after?: () => void) {
    const m = this.match;
    if (this.busy || !m.canRebowl()) return;
    this.busy = true;
    this.nextTimer?.remove();
    const r = await spend('reroll');
    this.busy = false;
    if (r === 'ok' && m.rebowl()) {
      after?.();
      this.state = 'idle';
      toast(this, t('chakka.item.rebowled'), 1000);
      this.refreshHud();
      this.time.delayedCall(500, () => this.startBall());
    } else if (!after) {
      if (m.status === 'playing') this.startBall();
      else this.endMatch();
    }
  }

  // ───────────────────────── 结算 ─────────────────────────

  private endMatch() {
    const m = this.match;
    this.state = 'ended';
    this.rebowlChip?.setEnabled(false);
    if (m.status === 'won') return this.showWin();
    if (sdkReady() && (m.canRevive() || m.canRebowl())) return this.showLastChance();
    this.showFail();
  }

  private panel(h: number) {
    const { width: W, height: H } = this.scale;
    const shade = dim(this).setDepth(1000);
    const c = this.add.container(W / 2, H / 2).setDepth(1001);
    c.add(makePanel(this, 600, h));
    popIn(this, c);
    return { c, shade, top: -h / 2 };
  }

  private payout(newStars: number) {
    const m = this.match;
    const coins = coinsFor({
      mode: this.mode,
      runs: m.runs,
      fours: m.fours,
      sixes: m.sixes,
      won: m.status === 'won',
      levelId: m.level.id,
      newStars,
    });
    addCoins(coins);
    return coins;
  }

  private showWin() {
    const m = this.match;
    const id = m.level.id;
    const stars = m.stars();
    const coins = this.payout(recordWin(id, stars));
    SunSDK.gameOver(m.sdkScore());
    Sfx.play('win');
    confetti(this, 120);
    const { c, top } = this.panel(660);
    c.add(
      label(this, 0, top + 80, t('chakka.result.won'), {
        size: 52,
        color: '#1D2B53',
        maxWidth: 520,
      }),
    );
    c.add(starRow(this, 0, top + 200, stars, 96, true));
    c.add(
      label(this, 0, top + 310, t('chakka.result.wonBy', { balls: m.ballsLeft }), {
        size: 32,
        color: '#1D2B53',
        maxWidth: 520,
      }),
    );
    c.add(
      label(this, 0, top + 368, t('chakka.result.coins', { n: num(coins) }), {
        size: 36,
        color: '#B45309',
        stroke: false,
      }),
    );
    const hasNext = id < LEVELS.length;
    c.add(
      makeButton(
        this,
        0,
        top + 470,
        hasNext ? t('common.next_level') : t('common.home'),
        () =>
          hasNext ? goto(this, 'Game', { mode: 'career', level: id + 1 }) : goto(this, 'Menu'),
        { width: 420, icon: 'btn_play' },
      ),
    );
    c.add(
      makeButton(this, -120, top + 580, t('common.retry'), () => this.scene.restart(), {
        width: 220,
        height: 84,
        style: 'secondary',
      }),
    );
    c.add(
      makeButton(this, 120, top + 580, t('common.home'), () => goto(this, 'Menu'), {
        width: 220,
        height: 84,
        style: 'secondary',
      }),
    );
  }

  /** 输掉之前的最后机会：复活（全部出局）和/或重投最后一球。都不要才真正结算。 */
  private showLastChance() {
    const m = this.match;
    const canRevive = m.canRevive();
    const canRebowl = m.canRebowl();
    const { c, shade, top } = this.panel(410 + (canRevive ? 120 : 0) + (canRebowl ? 120 : 0));
    const close = () => {
      c.destroy();
      shade.destroy();
    };
    const title =
      m.status === 'all_out'
        ? t('chakka.result.allOut')
        : t('chakka.result.lost', { runs: m.need });
    c.add(label(this, 0, top + 80, title, { size: 52, color: '#1D2B53', maxWidth: 520 }));
    c.add(
      label(
        this,
        0,
        top + 170,
        t(canRevive ? 'chakka.item.reviveBody' : 'chakka.item.rebowlBody'),
        {
          size: 30,
          color: '#1D2B53',
          wrap: 500,
        },
      ),
    );
    let y = top + 170;
    if (canRevive) {
      y += 120;
      const nth = m.revives + 1;
      c.add(
        spendButton(this, 0, y, 'revive', nth, () => {
          void spend('revive', nth).then((r) => {
            if (r !== 'ok' || !m.revive()) return;
            close();
            this.state = 'idle';
            toast(this, t('common.revived'), 1000);
            this.refreshHud();
            this.time.delayedCall(500, () => this.startBall());
          });
        }),
      );
    }
    if (canRebowl) {
      y += 120;
      c.add(spendButton(this, 0, y, 'reroll', undefined, () => void this.buyRebowl(close)));
    }
    c.add(
      makeButton(
        this,
        0,
        y + 120,
        t('common.give_up'),
        () => {
          close();
          this.showFail();
        },
        { width: 320, height: 84, style: 'plain' },
      ),
    );
  }

  private showFail() {
    const m = this.match;
    const career = this.mode === 'career';
    const id = m.level.id;
    const coins = this.payout(0);
    const best = !career && recordSuper(m.runs);
    SunSDK.gameOver(m.sdkScore());
    Sfx.play(career ? 'lose' : 'win');
    const canSkip = career && sdkReady() && id < LEVELS.length;
    const { c, top } = this.panel(560 + (canSkip ? 110 : 0));
    const title = career
      ? m.status === 'all_out'
        ? t('chakka.result.allOut')
        : t('chakka.result.lost', { runs: m.need })
      : t('chakka.result.superOver', { runs: num(m.runs) });
    c.add(label(this, 0, top + 80, title, { size: 48, color: '#1D2B53', maxWidth: 520 }));
    const sub = career
      ? t('chakka.result.score', { runs: num(m.runs), target: num(m.target) })
      : best
        ? t('common.new_best')
        : t('chakka.menu.best', { n: num(loadSave().bestSuper) });
    c.add(label(this, 0, top + 160, sub, { size: 34, color: '#1D2B53', maxWidth: 520 }));
    c.add(
      label(this, 0, top + 222, t('chakka.result.coins', { n: num(coins) }), {
        size: 34,
        color: '#B45309',
        stroke: false,
      }),
    );
    let y = top + 330;
    c.add(
      makeButton(this, 0, y, t('common.retry'), () => this.scene.restart(), {
        width: 420,
        icon: 'btn_retry',
      }),
    );
    if (canSkip) {
      y += 110;
      c.add(
        spendButton(
          this,
          0,
          y,
          'skip_level',
          id,
          () => {
            void spend('skip_level', id).then((r) => {
              if (r !== 'ok') return;
              recordWin(id, 1);
              goto(this, 'Game', { mode: 'career', level: id + 1 });
            });
          },
          { height: 88 },
        ),
      );
    }
    y += 110;
    c.add(
      makeButton(this, 0, y, t('common.home'), () => goto(this, 'Menu'), {
        width: 320,
        height: 84,
        style: 'secondary',
      }),
    );
  }

  // ───────────────────────── 调试钩子 ─────────────────────────

  private resolveAuto(d: Delivery): ShotInput | null {
    const a = this.auto;
    if (a === 'leave' || a === null) return null;
    if (a === 'best') {
      return { aimDeg: recommendShot(d, this.match.fielders).aimDeg, loft: 0, errMs: 0 };
    }
    return { aimDeg: a.aimDeg ?? 0, loft: a.loft ?? 0, block: a.block, errMs: a.errMs ?? 0 };
  }

  private consumeAuto(shot: ShotInput | null) {
    if (!this.autoKeep) this.auto = null;
    this.shoot(shot);
  }

  /**
   * window.__chakka（同时挂在 window.__game.chakka）：
   *   state()               当前对局状态快照
   *   autoPlay(shot, keep)  下一球（keep = true 则每一球）自动击球：
   *                         'best' = 推荐击球零误差；'leave' = 不出手；或 { aimDeg, loft, errMs, block }
   *   setSpeed(n)           整体倍速（Playwright 跑完整局用）
   *   setChoice(i)          自动击球时的跑分选择（0 稳 / 1 抢）
   */
  private installDebug() {
    const api = {
      scene: this,
      match: () => this.match,
      state: () => {
        const m = this.match;
        return {
          scene: 'Game',
          mode: this.mode,
          state: this.state,
          level: m.level.id,
          venue: m.venue.id,
          runs: m.runs,
          target: m.target === Infinity ? null : m.target,
          ballsBowled: m.ballsBowled,
          ballsLeft: m.ballsLeft === Infinity ? null : m.ballsLeft,
          wicketsLeft: m.wicketsLeft,
          status: m.status,
          momentum: { ...m.momentum },
          hintBalls: m.hintBalls,
          history: [...m.history],
          bowler: m.bowler.id,
          delivery: this.delivery && {
            kind: this.delivery.kind,
            line: this.delivery.line,
            length: this.delivery.length,
            speedKmh: this.delivery.speedKmh,
            tHit: this.delivery.tHit,
          },
          last: m.last,
        };
      },
      autoPlay: (shot: AutoShot = 'best', keep = false) => {
        if (!DEBUG) return;
        this.auto = shot;
        this.autoKeep = keep;
      },
      stopAuto: () => {
        this.auto = null;
        this.autoKeep = false;
      },
      setSpeed: (n: number) => {
        if (DEBUG) this.speed = Math.max(0.1, n);
      },
      setChoice: (i: number) => {
        this.autoChoice = i;
      },
    };
    const w = window as unknown as { __chakka?: unknown; __game?: Record<string, unknown> };
    w.__chakka = api;
    if (w.__game) w.__game.chakka = api;
  }
}

/** 在轨迹采样里按时间线性插值 */
function sampleAt(path: readonly { t: number; x: number; y: number; z: number }[], tt: number) {
  let prev = path[0]!;
  for (const s of path) {
    if (s.t >= tt) {
      const span = s.t - prev.t || 1;
      const k = Phaser.Math.Clamp((tt - prev.t) / span, 0, 1);
      return {
        x: prev.x + (s.x - prev.x) * k,
        y: prev.y + (s.y - prev.y) * k,
        z: prev.z + (s.z - prev.z) * k,
      };
    }
    prev = s;
  }
  return prev;
}
