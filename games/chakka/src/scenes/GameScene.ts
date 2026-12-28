import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { reportPanelCorner } from '../../../_kit/src/panelcorner';
import { burst, confetti, fadeIn, floatText, goto, hitStop } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { getParty } from '../../../_kit/src/party';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { bindPause } from '../../../_kit/src/scenes';
import {
  payEntry,
  sdkReady,
  spend,
  SunSDK,
  spendError,
  canSkip,
  canGet,
} from '../../../_kit/src/sdk';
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
import { Match, type BallPlay, type BallResult, type MatchMode } from '../logic/match';
import { addCoins, currentBatter, loadSave, recordSuper, recordWin } from '../store';
import { venueUrl } from './BootScene';
import { PALETTES, drawRadar } from './render/draw';
import { makeCamera, project, type Camera } from './render/projection';
import { KIT_COLORS, Stage, oppColor, type BatterPose } from './render/stage';

type State = 'idle' | 'runup' | 'flight' | 'pass' | 'hit' | 'choice' | 'result' | 'ended';

export interface GameData {
  mode?: MatchMode;
  level?: number;
  /** 好友限时比分：同一个种子的 Super Over */
  party?: boolean;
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
  private stage!: Stage;
  private ring!: Phaser.GameObjects.Image;
  private ringCore!: Phaser.GameObjects.Image;
  private hist!: Phaser.GameObjects.Container;
  private hotFx?: Phaser.GameObjects.Particles.ParticleEmitter;
  private hotEdge!: Phaser.GameObjects.Graphics;
  private batterTint = KIT_COLORS[0]!;
  /** 出手后过了多久（秒）：投手随球动作 */
  private afterRelease = -1;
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
  private party = false;
  private race: RaceCtl | null = null;

  /** 调试钩子：自动击球、倍速 */
  private auto: AutoShot | null = null;
  private autoKeep = false;
  private autoChoice = 0;
  private speed = 1;

  constructor() {
    super('Game');
  }

  init(data: GameData) {
    this.party = !!data.party;
    this.race = null;
    this.mode = this.party ? 'super' : (data.mode ?? 'career');
    const raceSeed = this.party ? getParty()?.raceSeed : null;
    const save = loadSave();
    const level = this.mode === 'career' ? levelById(data.level ?? save.unlocked) : undefined;
    this.match = new Match({
      mode: this.mode,
      level,
      batter: currentBatter(save).stats,
      seed: raceSeed != null ? raceSeed >>> 0 : (Date.now() ^ ((level?.id ?? 0) * 7919)) >>> 0,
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
    this.afterRelease = -1;
    const b = currentBatter(save);
    this.batterTint = KIT_COLORS[Math.max(0, BATTER_IDS.indexOf(b.def.id))] ?? KIT_COLORS[0]!;
  }

  preload() {
    const key = `venue_${this.match.venue.id}`;
    if (!this.textures.exists(key)) this.load.image(key, venueUrl(this.match.venue.id));
  }

  create() {
    if (!this.party) payEntry(this);
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    this.cam = makeCamera(W, H);
    const m = this.match;

    const night = PALETTES[m.venue.id].night;
    this.stage = new Stage(this, this.cam, {
      venueKey: `venue_${m.venue.id}`,
      batterTint: this.batterTint,
      oppTint: oppColor(m.venue.id + m.level.id),
      night,
    });
    this.stage.setBowler(0, 0.45);
    this.stage.syncFielders(m.fielders);
    this.gfx = this.add.graphics().setDepth(250);
    this.ring = this.add.image(0, 0, 'chakka', 'ring').setDepth(251).setVisible(false);
    this.ringCore = this.add.image(0, 0, 'chakka', 'ring_core').setDepth(251).setVisible(false);
    this.radarG = this.add.graphics().setDepth(300);
    // 热手：画面四周一圈橙色光 + 击球手身上的火花
    this.hotEdge = this.add.graphics().setDepth(240).setVisible(false);
    for (let i = 0; i < 14; i++) {
      this.hotEdge.lineStyle(60 - i * 4, 0xff7b00, 0.02 + i * 0.006).strokeRect(0, 0, W, H);
    }
    this.bigDim = this.add
      .rectangle(0, 0, W, H, 0x0b1b33, 0.55)
      .setOrigin(0)
      .setDepth(590)
      .setVisible(false);
    this.bigG = this.add.graphics().setDepth(600);

    // ── HUD：记分牌卡片 ──
    const board = this.add.graphics().setDepth(400);
    board.fillStyle(0x0b1b33, 0.35).fillRoundedRect(24, 108, W - 48, 136, 26);
    board.fillStyle(0x0b1b33, 0.86).fillRoundedRect(20, 100, W - 40, 136, 26);
    board.lineStyle(4, 0xffc93c, 0.9).strokeRoundedRect(20, 100, W - 40, 136, 26);
    board.fillStyle(0xffffff, 0.06).fillRoundedRect(28, 106, W - 56, 52, 20);
    this.scoreTx = label(this, 48, 148, '', { size: 62, color: '#FFC93C' })
      .setOrigin(0, 0.5)
      .setDepth(410);
    this.subTx = label(this, W - 48, 136, '', { size: 28, maxWidth: 330 })
      .setOrigin(1, 0.5)
      .setDepth(410);
    this.wktTx = label(this, W - 48, 178, '', { size: 24, color: '#FFB4A2' })
      .setOrigin(1, 0.5)
      .setDepth(410);
    this.histTx = label(this, 48, 210, '', { size: 1 }).setVisible(false);
    this.hist = this.add.container(48, 210).setDepth(410);
    // 投手名条
    const pill = this.add.graphics().setDepth(400);
    pill.fillStyle(0x0b1b33, 0.7).fillRoundedRect(W / 2 - 300, 252, 600, 44, 22);
    this.bowlerTx = label(this, W / 2, 274, '', { size: 26, maxWidth: 580 }).setDepth(410);
    this.hotTx = label(this, W / 2, H - 104, '', { size: 26, color: '#FFC93C' }).setDepth(410);
    if (this.party) {
      // 好友比分：顶部一行给比分条，不能暂停、不用 Sun 道具
      this.openPause = () => undefined;
      this.race = startRace(this, { barY: 52, onStop: () => (this.state = 'ended') });
    } else {
      sunPill(this, 20, 56);
      this.openPause = bindPause(this, { home: 'Menu', restart: () => this.scene.restart() });
      iconButton(this, W - 56, 56, 'btn_pause', () => this.openPause(), 72).setDepth(420);
    }

    if (m.level.tutorial && this.mode === 'career') {
      this.tutTx = label(this, W / 2, H - 330, t(m.level.tutorial), {
        size: 30,
        wrap: W - 80,
      }).setDepth(410);
    }

    // ── Sun 道具 ──
    if (sdkReady() && !this.race) {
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
      this.hintChip.setDepth(420);
      this.rebowlChip.setDepth(420).setEnabled(false);
    }

    // ── 输入：滑动 = 击球，轻点 = 防守 ──
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: unknown[]) => {
      if (over.length > 0 || p.y < 300) return;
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
    this.afterRelease = -1;
    this.stage.fixStumps();
    this.stage.setUmpire('stand');
    this.stage.setBatterPose('stance');
    this.stage.cheerFielders(false);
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
      this.stage.setBatterPose(poseFor(input));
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
      if (c.contact === 'edge') Sfx.play('bat_edge');
      else Sfx.play(c.judgement === 'perfect' ? 'bat_perfect' : 'bat_hit');
      const s = project(this.cam, -0.1, 0.4, 0.7);
      if (c.judgement === 'perfect') {
        hitStop(this, 80);
        vibrate(20);
        burst(this, s.x, s.y, 'fx-spark', 18, {}, 320);
        this.cameras.main.flash(90, 255, 240, 200, false);
      } else {
        burst(this, s.x, s.y, 'fx-spark', 6, {}, 220);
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
      if (c.dismissal === 'lbw') Sfx.play('pad');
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
      if (this.stumpsDown) this.stage.breakStumps();
      this.stage.setBatterPose('out');
      this.stage.setUmpire('out');
      this.stage.cheerFielders(true);
      Sfx.play(this.stumpsDown ? 'wicket' : 'catch');
      Sfx.play('appeal', { volume: 0.7 });
      vibrate([40, 60, 40]);
      this.cameras.main.shake(180, 0.006);
      this.badge('badge_out', y - 30);
      floatText(this, W / 2, y + 110, t(`chakka.out.${r.out}`), {
        color: '#FF6B6B',
        size: 64,
        hold: 900,
      });
    } else if (r.boundary === 6) {
      Sfx.play('six');
      this.stage.setUmpire('six');
      confetti(this, 70);
      this.badge('badge_six', y - 30);
      floatText(this, W / 2, y + 110, t('chakka.six'), { color: '#FFC93C', size: 72, hold: 800 });
    } else if (r.boundary === 4) {
      Sfx.play('four');
      this.stage.setUmpire('four');
      this.badge('badge_four', y - 30);
      floatText(this, W / 2, y + 110, t('chakka.four'), { color: '#7CFC8A', size: 64, hold: 700 });
    } else if (r.runs > 0) {
      floatText(this, W / 2, y, `+${r.runs}`, { color: '#FFFFFF', size: 80 });
    } else if (play.flight?.kind === 'dropped') {
      floatText(this, W / 2, y, t('chakka.dropped'), { color: '#FFFFFF', size: 56 });
    } else {
      floatText(this, W / 2, y, t('chakka.dot'), { color: '#D0D6E8', size: 48 });
    }
    if (r.ignitedHot) {
      Sfx.play('hot');
      floatText(this, W / 2, y + 120, t('chakka.hot'), { color: '#FF7B00', size: 72, hold: 900 });
    }
  }

  // ───────────────────────── 画面 ─────────────────────────

  override update(_time: number, deltaMs: number) {
    const dt = (Math.min(deltaMs, 50) / 1000) * this.speed;
    const d = this.delivery;
    this.clock += dt;
    if (this.afterRelease >= 0) this.afterRelease += dt;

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
    const st = this.stage;
    g.clear();
    this.ring.setVisible(false);
    this.ringCore.setVisible(false);

    // 投手
    const relX = d?.release.x ?? 0.45;
    if (this.state === 'runup') st.setBowler(this.clock / RUNUP_S, relX);
    else if (this.state === 'idle') st.setBowler(0, relX);
    else {
      if (this.afterRelease < 0) this.afterRelease = 0;
      st.setBowler(1, relX, this.afterRelease);
    }

    // 守场员：回放时追球的那个跑过去
    const f = this.play?.flight;
    if (this.state === 'hit' && f && f.fielderId !== undefined) {
      const k = Phaser.Math.Clamp(this.clock / this.hitDuration, 0, 1);
      st.syncFielders(m.fielders, {
        id: f.fielderId,
        to: f.at,
        k: Phaser.Math.Easing.Sine.Out(k),
        catching: f.kind === 'caught',
      });
    } else if (this.state !== 'result') {
      st.syncFielders(m.fielders);
    }

    // 击球手：球出手后引拍
    if (d && this.state === 'flight' && this.swingT < 0) {
      st.setBatterPose(this.flightClock > d.tHit - 0.42 ? 'backlift' : 'stance');
    }
    st.batter.setGlow(m.hot);

    const flying = this.state === 'flight' || this.state === 'pass';
    // 落点标记：读球时助跑就显示；否则出手后过一会儿才出现
    if (d && (this.state === 'runup' || flying)) {
      const shown = m.revealed || (flying && this.flightClock > d.tBounce * 0.3);
      if (shown && this.flightClock < d.tBounce + 0.15) {
        const a =
          flying && this.flightClock > d.tBounce ? 1 - (this.flightClock - d.tBounce) / 0.15 : 0.95;
        st.setMarker(d.pitch, a, m.revealed);
      } else st.setMarker(null, 0, false);
    } else st.setMarker(null, 0, false);

    if (d && this.state === 'flight') {
      // 时机圈：收缩到击球点时就是最佳时机
      const left = Math.max(0, d.tHit - this.flightClock);
      const c = project(cam, d.atBatter.x, 0, Math.max(0.3, d.atBatter.z));
      const core = c.scale * 0.34;
      const r = core + c.scale * left * 1.8;
      this.ring
        .setVisible(true)
        .setPosition(c.x, c.y)
        .setScale((r * 2) / 184)
        .setAlpha(Phaser.Math.Clamp(1.2 - left, 0.25, 1))
        .setTint(left < 0.08 ? 0xffc93c : 0xffffff);
      this.ringCore
        .setVisible(true)
        .setPosition(c.x, c.y)
        .setScale((core * 2) / 64);
      // 推荐击球方向（教程前几关 / 读球生效时）
      if (m.revealed || (this.mode === 'career' && m.level.id <= 3)) {
        const a = ((recommendShot(d, m.fielders).aimDeg - 90) * Math.PI) / 180;
        const bx = this.scale.width / 2;
        const by = this.scale.height - 430;
        const ex = bx + Math.cos(a) * 110;
        const ey = by + Math.sin(a) * 110;
        g.lineStyle(14, 0x1d2b53, 0.6).lineBetween(bx, by, ex, ey);
        g.lineStyle(9, 0xffc93c, 0.95).lineBetween(bx, by, ex, ey);
        g.fillStyle(0xffc93c, 1).fillCircle(ex, ey, 17);
        g.fillStyle(0xffffff, 0.9).fillCircle(bx, by, 9);
      }
    }

    if (d && flying) {
      const pos = ballAt(d, this.flightClock);
      st.setBall(pos, m.hot);
      if (
        this.stumpsDown ||
        (this.play?.contact.dismissal === 'bowled' && this.flightClock >= d.tHit + 0.05)
      ) {
        st.breakStumps();
      }
    } else if (this.state === 'hit' && f) {
      // 击出的球先在 3D 视角里飞出去
      const tt = Math.min(f.t, (this.clock / this.hitDuration) * f.t);
      st.setBall(sampleAt(f.path, tt), m.hot);
    } else {
      st.setBall(null);
    }

    // 滑动中的瞄准线
    if (this.down && this.aimPreview !== null) {
      const p = this.input.activePointer;
      const len = Math.hypot(p.x - this.down.x, p.y - this.down.y);
      const loft = len >= LOFT_PX;
      g.lineStyle(22, loft ? 0xffc93c : 0xffffff, 0.18).lineBetween(
        this.down.x,
        this.down.y,
        p.x,
        p.y,
      );
      g.lineStyle(8, loft ? 0xffc93c : 0xffffff, 0.75).lineBetween(
        this.down.x,
        this.down.y,
        p.x,
        p.y,
      );
      g.fillStyle(loft ? 0xffc93c : 0xffffff, 0.95).fillCircle(p.x, p.y, loft ? 22 : 14);
    }
  }

  private renderRadars() {
    const { width: W, height: H } = this.scale;
    const m = this.match;
    const night = PALETTES[m.venue.id].night;
    const g = this.radarG;
    g.clear();
    drawRadar(g, 118, H - 140, 92, m.venue, m.fielders, {
      movedId: m.field.movedId,
      aimDeg: this.aimPreview,
      night,
      palette: PALETTES[m.venue.id],
      team: this.stage.oppTint,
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
        palette: PALETTES[m.venue.id],
        team: this.stage.oppTint,
      });
    }
  }

  private refreshHud() {
    const m = this.match;
    this.race?.report(m.runs);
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
    this.hotEdge.setVisible(m.hot);
    if (m.hot && !this.hotFx) {
      const p = project(this.cam, -0.52, -0.22, 1.0);
      this.hotFx = this.add
        .particles(p.x, p.y, 'chakka', {
          frame: 'spark',
          speedY: { min: -160, max: -60 },
          speedX: { min: -40, max: 40 },
          x: { min: -60, max: 60 },
          y: { min: -80, max: 60 },
          scale: { start: 0.45, end: 0 },
          tint: [0xffc93c, 0xff7b00, 0xff4d00],
          lifespan: 600,
          frequency: 45,
          blendMode: 'ADD',
        })
        .setDepth(260);
    } else if (!m.hot && this.hotFx) {
      this.hotFx.destroy();
      this.hotFx = undefined;
    }
    this.drawHistory(m.history.slice(-6));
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

  /** 4 / 6 / 出局的大徽章：弹出、停一下、飞走 */
  private badge(frame: string, y: number) {
    const { width: W } = this.scale;
    const b = this.add
      .image(W / 2, y, 'chakka', frame)
      .setDepth(880)
      .setScale(0.2)
      .setAngle(-20);
    this.tweens.add({ targets: b, scale: 1.05, angle: 0, duration: 320, ease: 'Back.Out' });
    this.tweens.add({
      targets: b,
      alpha: 0,
      scale: 0.6,
      y: y - 80,
      delay: 950,
      duration: 260,
      onComplete: () => b.destroy(),
    });
  }

  /** 记分牌里最近 6 球：彩色小圆片 */
  private drawHistory(balls: ReadonlyArray<number | 'W'>) {
    this.hist.removeAll(true);
    balls.forEach((v, i) => {
      const col =
        v === 'W'
          ? 0xe23b3b
          : v === 6
            ? 0xff9f1c
            : v === 4
              ? 0x1fa398
              : v === 0
                ? 0x4a5578
                : 0xf4f1e8;
      const g = this.add.graphics();
      g.fillStyle(0x0b1b33, 1).fillCircle(i * 48 + 18, 2, 20);
      g.fillStyle(col, 1).fillCircle(i * 48 + 18, 0, 18);
      const tx = label(this, i * 48 + 18, 0, v === 0 ? '•' : String(v), {
        size: 22,
        color: v === 'W' || v === 6 || v === 4 || v === 0 ? '#FFFFFF' : '#1D2B53',
        stroke: false,
      });
      this.hist.add([g, tx]);
    });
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
    if (this.race) return this.race.finish(m.runs);
    if (m.status === 'won') return this.showWin();
    if ((m.canRevive() && canGet('revive')) || (m.canRebowl() && canGet('reroll')))
      return this.showLastChance();
    this.showFail();
  }

  private panel(h: number) {
    const { width: W, height: H } = this.scale;
    const shade = dim(this).setDepth(1000);
    const c = this.add.container(W / 2, H / 2).setDepth(1001);
    const bg = makePanel(this, 600, h);
    c.add(bg);
    // 右上角留给大厅的活动金蛋
    reportPanelCorner(this, bg, () => ({ x: 600 / 2 - 24, y: -h / 2 + 24, size: 84 }));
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
    const canRevive = m.canRevive() && canGet('revive');
    const canRebowl = m.canRebowl() && canGet('reroll');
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
            if (r === 'error') toast(this, spendError());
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
    const skipShown = career && sdkReady() && id < LEVELS.length;
    const { c, top } = this.panel(560 + (skipShown ? 110 : 0));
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
    if (skipShown) {
      y += 110;
      c.add(
        spendButton(
          this,
          0,
          y,
          'skip_level',
          id,
          () => {
            if (!canSkip(id, (n) => loadSave().stars[n])) {
              toast(this, t('spend.skipNeedStar'));
              return;
            }
            void spend('skip_level', id).then((r) => {
              if (r === 'error') toast(this, spendError());
              if (r !== 'ok') return;
              recordWin(id, 0); // 跳过的关没有星，下一关就不能再跳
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

const BATTER_IDS = ['veer', 'chhotu', 'tara', 'bheem', 'kabir', 'zoya'];

/** 滑动输入 → 击球手动作帧 */
function poseFor(input: ShotInput): BatterPose {
  if (input.block) return 'block';
  if (input.loft >= 0.35 && input.aimDeg <= 30) return 'loft';
  if (input.aimDeg > 28) return 'drive_off';
  if (input.aimDeg < -28) return 'pull_leg';
  return 'drive_straight';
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
