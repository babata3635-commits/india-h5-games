import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, confetti, fadeIn, floatText, goto, INK } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { SunSDK, sdkReady, spend } from '../../../_kit/src/sdk';
import { saveJSON } from '../../../_kit/src/storage';
import { showRevive } from '../../../_kit/src/stageui';
import { addBackground } from '../../../_kit/src/tdui';
import {
  dim,
  iconButton,
  itemChip,
  label,
  makeButton,
  makePanel,
  popIn,
  sunPill,
  toast,
} from '../../../_kit/src/ui';
import { chooseShot, hintShot } from '../logic/ai';
import { applyResult, rankOf, resultOf, rivalForRank } from '../logic/career';
import { BASE_X_MAX, BASE_X_MIN, MIN_POWER, POCKETS, STRIKER_ID } from '../logic/physics';
import {
  advance,
  canContinue,
  canUndo,
  continueMatch,
  createMatch,
  fixShot,
  placeStriker,
  previewOf,
  shoot,
  undoShot,
  type GameEvent,
  type MatchState,
  type Mode,
  type Shot,
} from '../logic/rules';
import { ATLAS, HUMAN_AV, MAX_HINT, MAX_REVIVE, MAX_UNDO, RIVALS, SAVE_KEY } from '../def';
import { loadSave, showRules } from './MenuScene';

const HUMAN = 0;
const AI = 1;
const W = 720;
const H = 1280;
/** 棋盘中心和台面（1000 逻辑单位）在屏幕上的边长。 */
const BX = W / 2;
const BY = 600;
const PLAY = 600;
const K = PLAY / 1000;
const SLIDER_Y = 984;
/** 往后拉多远（像素）算满力。 */
const PULL_MIN = 36;
const PULL_MAX = 250;
const D_SHADOW = 1;
const D_DISC = 2;
const D_AIM = 4;
const D_HUD = 10;

interface Card {
  box: Phaser.GameObjects.Container;
  glow: Phaser.GameObjects.Graphics;
  coins: Phaser.GameObjects.Image[];
  queen: Phaser.GameObjects.Image;
}

/** 对局：画面 = MatchState 的投影；物理每帧推进若干步，事件驱动音效和特效。 */
export class GameScene extends Phaser.Scene {
  private s!: MatchState;
  private discs: Phaser.GameObjects.Image[] = [];
  private shadows: Phaser.GameObjects.Image[] = [];
  private aim!: Phaser.GameObjects.Graphics;
  private aimDots: Phaser.GameObjects.Image[] = [];
  private ghost!: Phaser.GameObjects.Image;
  private head!: Phaser.GameObjects.Image;
  private knob!: Phaser.GameObjects.Image;
  private status!: Phaser.GameObjects.Text;
  private cards: Card[] = [];
  private hintChip?: ReturnType<typeof itemChip>;
  private undoChip?: ReturnType<typeof itemChip>;

  private rankId = 0;
  private rival = RIVALS[0]!;
  private ended = false;
  /** 正在买道具 / 播放结算等：不接受输入。 */
  private busy = false;
  private aiRunning = false;
  /** 买“重打”期间让 AI 停手。 */
  private holdAi = false;
  private aiToken = 0;
  private drag: 'none' | 'slider' | 'aim' = 'none';
  private shot: Shot | null = null;
  private hint: Shot | null = null;
  private hints = 0;
  private sfxAt = 0;
  private acc = 0;

  constructor() {
    super('Game');
  }

  init(data: { mode?: Mode; resume?: boolean }) {
    const save = loadSave();
    this.rankId = rankOf(save.trophies).id;
    this.rival = RIVALS[this.rankId % RIVALS.length]!;
    if (data.resume && save.resume && save.resume.phase !== 'over') this.s = save.resume;
    else
      this.s = createMatch({
        mode: data.mode ?? 'classic',
        seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0,
        level: rivalForRank(this.rankId),
        first: HUMAN,
      });
    this.ended = false;
    this.busy = false;
    this.aiRunning = false;
    this.holdAi = false;
    this.drag = 'none';
    this.shot = null;
    this.hint = null;
    this.hints = 0;
    this.acc = 0;
    this.discs = [];
    this.shadows = [];
    this.aimDots = [];
    this.cards = [];
  }

  create() {
    fadeIn(this);
    addBackground(this, 'bg_carrom');
    Sfx.music();
    this.add
      .image(BX + 6, BY + 14, 'board')
      .setScale(K)
      .setTint(0x000000)
      .setAlpha(0.35);
    this.add.image(BX, BY, 'board').setScale(K);
    // 子和影子
    for (const d of this.s.board.discs) {
      const striker = d.id === STRIKER_ID;
      const frame = striker
        ? 'striker'
        : d.kind === 'queen'
          ? 'c_queen'
          : d.kind === 'white'
            ? 'c_white'
            : 'c_black';
      const r = striker ? 34 : 26;
      this.shadows[d.id] = this.add
        .image(0, 0, ATLAS, 'shadow')
        .setScale((r * K * 2.3) / 112)
        .setDepth(D_SHADOW)
        .setAlpha(0.7);
      this.discs[d.id] = this.add
        .image(0, 0, ATLAS, frame)
        .setScale((r * K) / (striker ? 48 : 36))
        .setDepth(D_DISC + (striker ? 1 : 0));
    }
    this.aim = this.add.graphics().setDepth(D_AIM);
    for (let i = 0; i < 40; i++)
      this.aimDots.push(this.add.image(0, 0, ATLAS, 'aim_dot').setDepth(D_AIM).setVisible(false));
    this.ghost = this.add.image(0, 0, ATLAS, 'ring').setDepth(D_AIM).setVisible(false);
    this.head = this.add
      .image(0, 0, ATLAS, 'aim_head')
      .setDepth(D_AIM)
      .setVisible(false)
      .setScale(0.8);

    // 母子滑轨
    const g = this.add.graphics().setDepth(D_HUD - 1);
    const x0 = this.sx(BASE_X_MIN);
    const x1 = this.sx(BASE_X_MAX);
    g.fillStyle(0x0d1b2a, 0.55).fillRoundedRect(x0 - 50, SLIDER_Y - 24, x1 - x0 + 100, 48, 24);
    g.lineStyle(4, 0xffc93c, 0.8).lineBetween(x0, SLIDER_Y, x1, SLIDER_Y);
    this.knob = this.add.image(this.sx(500), SLIDER_Y, ATLAS, 'knob').setScale(0.7).setDepth(D_HUD);

    this.buildCards();
    this.buildHud();
    this.bindInput();
    this.syncAll();
    this.refresh();
    if (this.s.shotNo === 0 && loadSave().matches === 0)
      this.time.delayedCall(400, () => {
        this.busy = true;
        showRules(this, () => (this.busy = false));
      });
  }

  // ───────────────────────── 坐标

  private sx(x: number) {
    return BX + (x - 500) * K;
  }
  private sy(y: number) {
    return BY + (y - 500) * K;
  }
  private lx(px: number) {
    return (px - BX) / K + 500;
  }

  // ───────────────────────── HUD

  private buildCards() {
    const mk = (player: number, y: number) => {
      const human = player === HUMAN;
      const box = this.add.container(W / 2, y).setDepth(D_HUD);
      const glow = this.add.graphics();
      glow.lineStyle(8, 0xffc93c, 1).strokeRoundedRect(-322, -50, 644, 100, 30);
      const bg = this.add.graphics();
      bg.fillStyle(0x0d1b2a, 0.72).fillRoundedRect(-318, -46, 636, 92, 26);
      box.add([glow, bg]);
      box.add(this.add.image(-270, 0, ATLAS, human ? HUMAN_AV : this.rival.av).setScale(0.66));
      box.add(
        label(this, -210, -18, human ? t('carrom.you') : this.rival.name, {
          size: 30,
          color: '#FFFFFF',
          align: 'left',
        }).setOrigin(0, 0.5),
      );
      box.add(
        label(
          this,
          -210,
          20,
          human
            ? rankOf(loadSave().trophies).name
            : t(`carrom.ai.${this.s.players[AI].level ?? 'normal'}`),
          {
            size: 20,
            color: '#9FB4D8',
            align: 'left',
          },
        ).setOrigin(0, 0.5),
      );
      const coins: Phaser.GameObjects.Image[] = [];
      const slots = this.add.graphics();
      slots.fillStyle(0xfff4dc, 0.16).fillRoundedRect(-30, -20, this.s.coins * 30 + 56, 40, 20);
      for (let i = 0; i < this.s.coins; i++)
        slots.fillStyle(0xfff4dc, 0.22).fillCircle(-10 + i * 30, 0, 12);
      box.add(slots);
      for (let i = 0; i < this.s.coins; i++) {
        const c = this.add
          .image(
            -10 + i * 30,
            0,
            ATLAS,
            this.s.players[player as 0 | 1].color === 'white' ? 'c_white' : 'c_black',
          )
          .setScale(0.34);
        coins.push(c);
        box.add(c);
      }
      const queen = this.add
        .image(-10 + this.s.coins * 30 + 10, 0, ATLAS, 'c_queen')
        .setScale(0.4)
        .setVisible(false);
      box.add(queen);
      this.cards[player] = { box, glow, coins, queen };
    };
    mk(AI, 186);
    mk(HUMAN, 1076);
  }

  private buildHud() {
    const open = bindPause(this, { home: 'Menu' });
    iconButton(this, 56, 58, 'btn_pause', open, 72).setDepth(D_HUD);
    sunPill(this, W - 236, 58).setDepth(D_HUD);
    this.status = label(this, W / 2, 1176, '', { size: 30, color: '#FFF4DC', wrap: 640 }).setDepth(
      D_HUD,
    );
    if (!sdkReady()) return;
    // 两个道具放在底部两角，不挡状态文字
    this.hintChip = itemChip(
      this,
      70,
      1190,
      'hint',
      undefined,
      () => void this.onHint(),
      76,
    ).setDepth(D_HUD);
    this.undoChip = itemChip(
      this,
      W - 70,
      1190,
      'reroll',
      undefined,
      () => void this.onUndo(),
      76,
    ).setDepth(D_HUD);
  }

  private refresh() {
    for (const p of [HUMAN, AI]) {
      const c = this.cards[p]!;
      const pl = this.s.players[p as 0 | 1];
      const n = pl.bag.length;
      c.coins.forEach((im, i) => im.setVisible(i < n));
      c.queen.setVisible(pl.queen);
      c.glow.setVisible(this.s.turn === p && this.s.phase !== 'over');
    }
    const humanAim = this.humanAim();
    this.hintChip?.setEnabled(humanAim && !this.hint && this.hints < MAX_HINT);
    this.undoChip?.setEnabled(
      !this.busy &&
        !this.ended &&
        this.s.phase === 'aim' &&
        canUndo(this.s) &&
        this.s.undos < MAX_UNDO &&
        !this.aiShooting(),
    );
    this.knob.setAlpha(humanAim ? 1 : 0.4);
    if (this.ended) return;
    if (this.s.phase !== 'aim') this.status.setText('');
    else if (this.s.turn === HUMAN)
      this.status.setText(t(this.s.shotNo === 0 ? 'carrom.tutorial' : 'carrom.yourTurn'));
    else this.status.setText(t('carrom.aiTurn', { name: this.rival.name }));
  }

  private humanAim() {
    return !this.busy && !this.ended && this.s.phase === 'aim' && this.s.turn === HUMAN;
  }

  /** AI 已经开始挪母子 / 出手：这时不能再撤。 */
  private aiSliding = false;
  private aiShooting() {
    return this.aiSliding;
  }

  // ───────────────────────── 画面同步

  private syncAll() {
    for (const d of this.s.board.discs) {
      const im = this.discs[d.id]!;
      const sh = this.shadows[d.id]!;
      const show = d.on;
      im.setVisible(show).setAlpha(1);
      sh.setVisible(show);
      if (!show) continue;
      const x = this.sx(d.x);
      const y = this.sy(d.y);
      im.setPosition(x, y);
      sh.setPosition(x + 3, y + 5);
      const v = Math.hypot(d.vx, d.vy);
      if (v > 5) im.angle += (v / 60) * (d.id % 2 ? 1 : -1);
    }
    const st = this.s.board.discs[STRIKER_ID]!;
    if (st.on) {
      this.discs[STRIKER_ID]!.setFrame(this.s.turn === HUMAN ? 'striker' : 'striker_ai');
      if (this.s.phase === 'aim') this.knob.setX(this.sx(st.x));
    }
    this.knob.setVisible(this.s.phase === 'aim' && this.s.turn === HUMAN);
  }

  // ───────────────────────── 输入

  private bindInput() {
    this.input.on(
      'pointerdown',
      (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        if (over.length || !this.humanAim()) return;
        if (
          Math.abs(p.y - SLIDER_Y) < 44 &&
          p.x > this.sx(BASE_X_MIN) - 70 &&
          p.x < this.sx(BASE_X_MAX) + 70
        ) {
          this.drag = 'slider';
          this.slideTo(p.x);
        } else if (p.y > BY - PLAY / 2 - 40 && p.y < SLIDER_Y - 30) {
          this.drag = 'aim';
          this.aimAt(p.x, p.y);
        }
      },
    );
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.isDown || !this.humanAim()) return;
      if (this.drag === 'slider') this.slideTo(p.x);
      else if (this.drag === 'aim') this.aimAt(p.x, p.y);
    });
    const up = () => {
      const was = this.drag;
      this.drag = 'none';
      if (was === 'aim' && this.shot && this.humanAim()) this.fire(this.shot);
      else this.drawAim(null);
      this.shot = null;
    };
    this.input.on('pointerup', up);
    this.input.on('pointerupoutside', up);
  }

  private lastSlideSfx = 0;
  private slideTo(px: number) {
    const x = placeStriker(this.s, Phaser.Math.Clamp(this.lx(px), BASE_X_MIN, BASE_X_MAX));
    this.syncAll();
    if (this.time.now - this.lastSlideSfx > 70) {
      this.lastSlideSfx = this.time.now;
      Sfx.play('slide', { volume: 0.4 });
    }
    this.knob.setX(this.sx(x));
    this.drawAim(this.hint ? { ...this.hint, x } : null);
  }

  /** 往后拉：方向 = 指针 → 母子，力度 = 拉开的距离。 */
  private aimAt(px: number, py: number) {
    const st = this.s.board.discs[STRIKER_ID]!;
    const sx = this.sx(st.x);
    const sy = this.sy(st.y);
    const dx = sx - px;
    const dy = sy - py;
    const dist = Math.hypot(dx, dy);
    if (dist < PULL_MIN) {
      this.shot = null;
      this.drawAim(null);
      return;
    }
    const power = Phaser.Math.Clamp((dist - PULL_MIN) / (PULL_MAX - PULL_MIN), MIN_POWER, 1);
    this.shot = fixShot(this.s, { x: st.x, angle: Math.atan2(dy, dx), power });
    this.drawAim(this.shot, { px, py });
  }

  private drawAim(shot: Shot | null, pull?: { px: number; py: number }) {
    const g = this.aim.clear();
    this.aimDots.forEach((d) => d.setVisible(false));
    this.ghost.setVisible(false);
    this.head.setVisible(false);
    const show = shot ?? this.hint;
    if (!show || this.s.phase !== 'aim') return;
    const st = this.s.board.discs[STRIKER_ID]!;
    const sx = this.sx(st.x);
    const sy = this.sy(st.y);
    // 提示：金色虚线是建议的一杆
    if (this.hint && this.s.turn === HUMAN) {
      const hp = previewOf(this.s, { ...this.hint, x: st.x }, 3);
      g.lineStyle(6, 0xffc93c, 0.55);
      for (let i = 1; i < hp.path.length; i++)
        g.lineBetween(
          this.sx(hp.path[i - 1]!.x),
          this.sy(hp.path[i - 1]!.y),
          this.sx(hp.path[i]!.x),
          this.sy(hp.path[i]!.y),
        );
      if (hp.hit) {
        const cx = this.sx(hp.hit.cx);
        const cy = this.sy(hp.hit.cy);
        g.lineStyle(5, 0xffc93c, 0.8).lineBetween(
          cx,
          cy,
          cx + hp.hit.dirX * 160,
          cy + hp.hit.dirY * 160,
        );
      }
    }
    if (!shot) return;
    const pv = previewOf(this.s, shot, this.hint ? 3 : 0);
    // 力度条：母子周围一圈
    const col = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(0x5bba47),
      Phaser.Display.Color.ValueToColor(0xff4e6a),
      100,
      shot.power * 100,
    );
    const pc = Phaser.Display.Color.GetColor(col.r, col.g, col.b);
    g.lineStyle(8, 0x0d1b2a, 0.5).strokeCircle(sx, sy, 34 * K + 12);
    g.lineStyle(8, pc, 1).beginPath();
    g.arc(sx, sy, 34 * K + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * shot.power).strokePath();
    if (pull) {
      g.lineStyle(5, 0xffffff, 0.35).lineBetween(sx, sy, pull.px, pull.py);
    }
    // 瞄准点线
    let n = 0;
    const gap = 22;
    for (let i = 1; i < pv.path.length && n < this.aimDots.length; i++) {
      const a = pv.path[i - 1]!;
      const b = pv.path[i]!;
      const ax = this.sx(a.x);
      const ay = this.sy(a.y);
      const bx = this.sx(b.x);
      const by = this.sy(b.y);
      const len = Math.hypot(bx - ax, by - ay);
      for (let d = i === 1 ? 34 * K + 14 : 0; d < len && n < this.aimDots.length; d += gap) {
        const k = d / len;
        this.aimDots[n++]!.setPosition(ax + (bx - ax) * k, ay + (by - ay) * k)
          .setVisible(true)
          .setScale(0.7)
          .setAlpha(1 - n / (this.aimDots.length + 6));
      }
    }
    const end = pv.path[pv.path.length - 1]!;
    const ex = this.sx(end.x);
    const ey = this.sy(end.y);
    if (pv.hit) {
      this.ghost
        .setPosition(ex, ey)
        .setScale((34 * K * 2.2) / 120)
        .setVisible(true);
      const cx = this.sx(pv.hit.cx);
      const cy = this.sy(pv.hit.cy);
      const L = 50 + 110 * Math.min(1, pv.hit.speed / 1400);
      g.lineStyle(5, 0xffffff, 0.9).lineBetween(cx, cy, cx + pv.hit.dirX * L, cy + pv.hit.dirY * L);
      this.head
        .setPosition(cx + pv.hit.dirX * L, cy + pv.hit.dirY * L)
        .setRotation(Math.atan2(pv.hit.dirY, pv.hit.dirX))
        .setVisible(true)
        .setScale(0.5);
    } else if (pv.path.length > 1) {
      const a = pv.path[pv.path.length - 2]!;
      this.head
        .setPosition(ex, ey)
        .setRotation(Math.atan2(end.y - a.y, end.x - a.x))
        .setVisible(true)
        .setScale(0.6);
    }
  }

  // ───────────────────────── 出手 / 推进

  private fire(shot: Shot) {
    this.hint = null;
    this.drawAim(null);
    this.play(shoot(this.s, shot));
    vibrate(15);
    this.refresh();
  }

  override update(_t: number, dms: number) {
    if (this.s.phase === 'moving') {
      this.acc += Math.min(dms, 100) / 1000;
      const n = Math.min(10, Math.floor(this.acc * 120));
      if (n > 0) {
        this.acc -= n / 120;
        const evs = advance(this.s, n);
        this.syncAll();
        this.play(evs);
      }
    } else {
      this.acc = 0;
      if (
        !this.ended &&
        this.s.phase === 'aim' &&
        this.s.turn === AI &&
        !this.aiRunning &&
        !this.busy
      )
        void this.aiTurn();
    }
  }

  // ───────────────────────── 事件 → 音效 / 特效

  private play(evs: GameEvent[]) {
    let settled = false;
    for (const e of evs) {
      switch (e.t) {
        case 'shotStart':
          Sfx.play('strike', { volume: 0.4 + e.power * 0.6 });
          break;
        case 'hit':
          if (this.time.now - this.sfxAt > 35) {
            this.sfxAt = this.time.now;
            Sfx.play(e.a === STRIKER_ID ? 'hit2' : 'hit', {
              volume: Math.min(1, 0.15 + e.speed / 1600),
              rate: 0.9 + Math.random() * 0.2,
            });
          }
          if (e.speed > 900)
            burst(
              this,
              this.sx(e.x),
              this.sy(e.y),
              'fx-star',
              5,
              { tint: 0xfff3a6, speed: { min: 40, max: 140 } },
              300,
            );
          break;
        case 'cushion':
          if (e.speed > 120 && this.time.now - this.sfxAt > 35) {
            this.sfxAt = this.time.now;
            Sfx.play('cushion', { volume: Math.min(1, 0.2 + e.speed / 1800) });
          }
          break;
        case 'pocket':
          this.sinkAnim(e.id, e.pocket);
          Sfx.play(e.kind === 'queen' ? 'queen' : 'pocket');
          if (e.kind !== 'striker') vibrate(20);
          break;
        case 'scored': {
          const human = e.player === HUMAN;
          const c = this.cards[e.player]!;
          const im = c.coins[Math.min(c.coins.length - 1, e.total - 1)];
          if (im) {
            im.setVisible(true).setScale(0.6);
            this.tweens.add({ targets: im, scale: 0.34, duration: 300, ease: 'Back.Out' });
          }
          if (human && e.by === HUMAN)
            floatText(this, W / 2, BY + 60, '+1', { size: 54, color: '#5BBA47', depth: D_HUD });
          break;
        }
        case 'queenPocketed':
          floatText(
            this,
            W / 2,
            BY - 40,
            t(e.player === HUMAN ? 'carrom.queenCover' : 'carrom.queenAi'),
            {
              size: 40,
              color: '#FF8A8A',
              depth: D_HUD,
              hold: 900,
            },
          );
          break;
        case 'queenCovered':
          Sfx.play('cover');
          floatText(this, W / 2, BY - 40, t('carrom.covered'), {
            size: 50,
            color: '#FFC93C',
            depth: D_HUD,
            hold: 700,
          });
          if (e.player === HUMAN) confetti(this, 50);
          break;
        case 'queenReturned':
          this.popBack(1);
          floatText(this, W / 2, BY - 40, t('carrom.queenBack'), {
            size: 36,
            color: '#FFFFFF',
            depth: D_HUD,
          });
          break;
        case 'foul':
          Sfx.play('foul');
          vibrate(60);
          floatText(this, W / 2, BY + 120, t(`carrom.foul.${e.reason}`), {
            size: 42,
            color: '#FF4E6A',
            depth: D_HUD,
            hold: 900,
          });
          break;
        case 'due':
          if (e.player === HUMAN) toast(this, t('carrom.due', { n: e.count }));
          break;
        case 'coinReturned':
          this.popBack(e.id);
          break;
        case 'turn':
          settled = true;
          if (e.extra) {
            if (e.player === HUMAN)
              floatText(this, W / 2, BY + 200, t('carrom.again'), {
                size: 40,
                color: '#5BBA47',
                depth: D_HUD,
              });
          } else Sfx.play('turn');
          break;
        case 'matchEnd':
          settled = true;
          this.time.delayedCall(600, () => this.onMatchEnd(e.winner));
          break;
        default:
          break;
      }
    }
    if (settled) {
      this.syncAll();
      this.refresh();
      this.persist();
    }
  }

  /** 子掉进洞：留一个替身图片往洞心缩下去。 */
  private sinkAnim(id: number, pocket: number) {
    const src = this.discs[id]!;
    const p = POCKETS[pocket]!;
    const im = this.add
      .image(src.x, src.y, ATLAS, src.frame.name)
      .setScale(src.scale)
      .setDepth(D_DISC)
      .setAngle(src.angle);
    src.setVisible(false);
    this.shadows[id]!.setVisible(false);
    this.tweens.add({
      targets: im,
      x: this.sx(p.x),
      y: this.sy(p.y),
      scale: src.scale * 0.45,
      alpha: 0.2,
      duration: 220,
      ease: 'Quad.In',
      onComplete: () => im.destroy(),
    });
  }

  /** 子摆回台面：从 0 弹出来。 */
  private popBack(id: number) {
    const d = this.s.board.discs[id]!;
    const im = this.discs[id]!;
    const sc = im.scale || (26 * K) / 36;
    const target = (26 * K) / 36;
    im.setPosition(this.sx(d.x), this.sy(d.y)).setVisible(true).setScale(0);
    this.shadows[id]!.setPosition(this.sx(d.x) + 3, this.sy(d.y) + 5).setVisible(true);
    this.tweens.add({ targets: im, scale: target || sc, duration: 320, ease: 'Back.Out' });
    burst(
      this,
      this.sx(d.x),
      this.sy(d.y),
      'fx-ring',
      1,
      { tint: 0xffffff, scale: { start: 0.3, end: 1 } },
      400,
    );
  }

  private persist() {
    const save = loadSave();
    save.resume = this.s.phase === 'over' ? null : this.s;
    saveJSON(SAVE_KEY, save);
  }

  // ───────────────────────── AI

  private wait(ms: number) {
    return new Promise<void>((res) => this.time.delayedCall(ms, res));
  }

  private async aiTurn() {
    this.aiRunning = true;
    const token = ++this.aiToken;
    this.refresh();
    // 玩家刚打完、还能“重打”：多给一点时间去点
    const undoable = !!this.undoChip && canUndo(this.s) && this.s.undos < MAX_UNDO;
    await this.wait(undoable ? 1800 : 700);
    while (this.holdAi) await this.wait(100);
    if (token !== this.aiToken || this.ended || this.s.turn !== AI || this.s.phase !== 'aim') {
      this.aiRunning = false;
      return;
    }
    this.aiSliding = true;
    this.refresh();
    const choice = chooseShot(this.s, this.s.players[AI].level ?? 'normal', {
      seed: this.s.shotNo,
      maxMs: 300,
    });
    const st = this.s.board.discs[STRIKER_ID]!;
    const from = st.x;
    const proxy = { x: from };
    await new Promise<void>((res) =>
      this.tweens.add({
        targets: proxy,
        x: choice.shot.x,
        duration: 250 + Math.abs(choice.shot.x - from) * 1.2,
        ease: 'Sine.InOut',
        onUpdate: () => {
          placeStriker(this.s, proxy.x);
          this.syncAll();
        },
        onComplete: () => res(),
      }),
    );
    placeStriker(this.s, choice.shot.x);
    this.syncAll();
    // 亮一下瞄准线，像真人在瞄
    for (let i = 0; i <= 6; i++) {
      this.drawAim({ ...choice.shot, power: Math.max(MIN_POWER, (choice.shot.power * i) / 6) });
      await this.wait(70);
    }
    await this.wait(250);
    this.drawAim(null);
    if (!this.ended && this.s.phase === 'aim' && this.s.turn === AI)
      this.play(shoot(this.s, choice.shot));
    this.aiSliding = false;
    this.aiRunning = false;
    this.refresh();
  }

  // ───────────────────────── Sun 道具

  private async buy(item: 'hint' | 'reroll'): Promise<boolean> {
    this.busy = true;
    this.refresh();
    const r = await spend(item);
    this.busy = false;
    if (r === 'ok') Sfx.play('sun_spend');
    else if (r === 'error') toast(this, t('spend.error'));
    this.refresh();
    return r === 'ok';
  }

  /** 提示：按高手的眼光挑一杆，母子挪过去，金线标出来；这一杆的瞄准线也变长（3 次反弹）。 */
  private async onHint() {
    if (!this.humanAim() || this.hint || this.hints >= MAX_HINT) return;
    if (!(await this.buy('hint'))) return;
    this.hints++;
    const c = hintShot(this.s);
    this.hint = c.ideal;
    placeStriker(this.s, c.shot.x);
    this.syncAll();
    this.drawAim(null);
    toast(this, t('carrom.hintOn'));
    this.refresh();
  }

  /** 重打：回到自己上一杆出手之前。 */
  private async onUndo() {
    if (!canUndo(this.s) || this.s.undos >= MAX_UNDO || this.aiSliding || this.s.phase !== 'aim')
      return;
    this.holdAi = true;
    const ok = await this.buy('reroll');
    this.holdAi = false;
    if (!ok || this.aiSliding || !canUndo(this.s)) return;
    this.aiToken++;
    this.aiRunning = false;
    undoShot(this.s);
    Sfx.play('rewind');
    this.syncAll();
    for (const d of this.s.board.discs)
      if (d.on)
        this.discs[d.id]!.setScale(
          (d.id === STRIKER_ID ? 34 * K : 26 * K) / (d.id === STRIKER_ID ? 48 : 36),
        );
    floatText(this, W / 2, BY, t('carrom.undone'), { size: 44, color: '#7FD1F2', depth: D_HUD });
    this.persist();
    this.refresh();
  }

  // ───────────────────────── 结算

  private onMatchEnd(winner: number) {
    if (this.ended) return;
    if (winner === AI && sdkReady() && canContinue(this.s, HUMAN) && this.s.revives < MAX_REVIVE) {
      this.busy = true;
      showRevive(this, {
        title: t('carrom.reviveTitle'),
        body: t('carrom.reviveBody'),
        level: this.s.revives + 1,
        onRevive: () => {
          this.busy = false;
          this.play(continueMatch(this.s, HUMAN));
          Sfx.play('shield');
          this.syncAll();
          this.refresh();
          this.persist();
        },
        onGiveUp: () => {
          this.busy = false;
          this.finish();
        },
      });
      return;
    }
    this.finish();
  }

  private finish() {
    if (this.ended) return;
    this.ended = true;
    this.refresh();
    this.status.setText('');
    const r = resultOf(this.s, HUMAN);
    const sum = applyResult(loadSave(), r, true);
    saveJSON(SAVE_KEY, sum.save);
    const level = sum.rankAfter.id + 1;
    SunSDK.reportProgress({ level, score: sum.score });
    SunSDK.gameOver({ level, score: sum.score });
    if (r.won) {
      Sfx.play('win');
      confetti(this, 120);
    } else Sfx.play('lose', { volume: 0.7 });

    dim(this, 0.6).setDepth(800);
    const panel = this.add.container(W / 2, H / 2).setDepth(801);
    const ph = 640;
    panel.add(makePanel(this, 620, ph));
    let y = -ph / 2 + 80;
    if (r.won) panel.add(this.add.image(0, y - 80, ATLAS, 'crown').setScale(1.1));
    panel.add(
      label(this, 0, y, r.won ? t('carrom.win') : t('carrom.wonBy', { name: this.rival.name }), {
        size: 48,
        color: INK,
        stroke: false,
        maxWidth: 540,
      }),
    );
    y += 90;
    for (const p of [HUMAN, AI]) {
      const pl = this.s.players[p as 0 | 1];
      const row = this.add.container(0, y);
      const bg = this.add.graphics();
      bg.fillStyle(p === HUMAN ? 0x5bba47 : 0x1d2b53, p === HUMAN ? 0.25 : 0.1).fillRoundedRect(
        -270,
        -38,
        540,
        76,
        20,
      );
      row.add(bg);
      row.add(
        this.add.image(-226, 0, ATLAS, p === HUMAN ? HUMAN_AV : this.rival.av).setScale(0.52),
      );
      row.add(
        label(this, -180, 0, p === HUMAN ? t('carrom.you') : this.rival.name, {
          size: 30,
          color: INK,
          stroke: false,
          align: 'left',
        }).setOrigin(0, 0.5),
      );
      row.add(
        this.add.image(80, 0, ATLAS, pl.color === 'white' ? 'c_white' : 'c_black').setScale(0.45),
      );
      row.add(
        label(this, 140, 0, `${pl.bag.length}/${this.s.coins}`, {
          size: 30,
          color: INK,
          stroke: false,
        }),
      );
      if (pl.queen) row.add(this.add.image(220, 0, ATLAS, 'c_queen').setScale(0.45));
      panel.add(row);
      y += 90;
    }
    y += 10;
    if (r.won) {
      panel.add(
        label(this, 0, y, t('carrom.points', { n: this.s.points }), { size: 30, color: '#E0A82E' }),
      );
      y += 56;
    }
    const tro = sum.trophyDelta;
    panel.add(this.add.image(-170, y, ATLAS, 'trophy').setScale(0.55));
    panel.add(
      label(
        this,
        -130,
        y,
        tro >= 0 ? t('carrom.trophyUp', { n: num(tro) }) : t('carrom.trophyDown', { n: num(tro) }),
        {
          size: 32,
          color: tro >= 0 ? '#2FAE66' : '#E8423F',
          stroke: false,
          align: 'left',
        },
      ).setOrigin(0, 0.5),
    );
    panel.add(
      label(this, 160, y, `${t('common.score')}: ${num(sum.score)}`, {
        size: 28,
        color: INK,
        stroke: false,
      }),
    );
    y += 56;
    if (sum.promoted)
      panel.add(
        label(this, 0, y, t('carrom.promoted', { rank: sum.rankAfter.name }), {
          size: 32,
          color: '#E0A82E',
        }),
      );
    const by = ph / 2 - 70;
    panel.add(
      makeButton(
        this,
        -140,
        by,
        t('common.playAgain'),
        () => goto(this, 'Game', { mode: this.s.mode }),
        {
          width: 270,
          height: 92,
          fontSize: 32,
        },
      ),
    );
    panel.add(
      makeButton(this, 140, by, t('common.home'), () => goto(this, 'Menu'), {
        width: 250,
        height: 92,
        style: 'secondary',
        fontSize: 32,
      }),
    );
    popIn(this, panel);
  }
}
