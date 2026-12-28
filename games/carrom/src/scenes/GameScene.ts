import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { reportPanelCorner } from '../../../_kit/src/panelcorner';
import { burst, confetti, fadeIn, floatText, goto, INK } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { getParty, type Party, type PartyMsg } from '../../../_kit/src/party';
import { countdown, emoteBar, popEmote } from '../../../_kit/src/partyui';
import { payEntry, sdkReady, spend, SunSDK, spendError } from '../../../_kit/src/sdk';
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
import { chooseShot, hintShot, soloOpts } from '../logic/ai';
import { applyResult, rankOf, resultOf, rivalFor } from '../logic/career';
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
import { loadSave } from './MenuScene';

const W = 720;
const H = 1280;
/** 棋盘中心和台面（1000 逻辑单位）在屏幕上的边长。 */
const BX = W / 2;
const BY = 600;
const PLAY = 600;
const K = PLAY / 1000;
const SLIDER_Y = 984;
/** 往后拉多远（像素）算满力。 */
const PULL_MIN = 28;
const PULL_MAX = 160;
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
  /** 我坐哪边（0 = 白子先在下方）。单机永远是 0；好友对战坐 1 的人把棋盘倒过来看，自己总在下面 */
  private me: 0 | 1 = 0;
  private opp: 0 | 1 = 1;
  private flip = false;
  // ── 好友对战（服务器跑物理和判定；这里只发出杆、按同一杆播动画）
  private net: Party | null = null;
  private netSeq = 0;
  private netRound = 0;
  private netNames: string[] = ['', ''];
  private netPids: string[] = ['', ''];
  private netBots = new Set<number>();
  private netQueue: PartyMsg[] = [];
  private netAt: number[] = [];
  private netBusy = false;
  private netReady = false;
  private netGone = false;
  /** 轮到我且服务器在等我出杆 */
  private netAwait = false;
  private aimSentAt = 0;
  private backAt = 0;
  private offs: Array<() => void> = [];
  private turnBar?: Phaser.GameObjects.Graphics;
  private autoBanner?: Phaser.GameObjects.Container;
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
  /** 买“重打”期间让 this.opp 停手。 */
  private holdAi = false;
  private aiToken = 0;
  private drag: 'none' | 'slider' | 'aim' = 'none';
  /** 第一次玩的玩家：打出第一杆前循环演示“从母子往后拉、松手”。 */
  /** 这局自己打出的杆数（统计新玩家停在哪） */
  private myShots = 0;
  private demoOn = false;
  /** pull = 第一杆演示往后拉；slide = 第二杆演示在滑轨上左右滑母子。 */
  private demoMode: 'pull' | 'slide' = 'pull';
  private demoG?: Phaser.GameObjects.Graphics;
  private demoLabel?: Phaser.GameObjects.Text;
  private demoT = 0;
  private demoPauseUntil = 0;
  private shot: Shot | null = null;
  private hint: Shot | null = null;
  private hints = 0;
  private sfxAt = 0;
  private acc = 0;

  constructor() {
    super('Game');
  }

  /** 读档续玩：不再收开局费 */
  private resumed = false;
  /** 这一局打了多久（毫秒），暂停和切到后台不算。记录榜比困难档的最快获胜用时 */
  private playMs = 0;

  init(data: { mode?: Mode; resume?: boolean; party?: boolean }) {
    this.resumed = false;
    const save = loadSave();
    this.rankId = rankOf(save.trophies).id;
    this.rival = RIVALS[this.rankId % RIVALS.length]!;
    this.me = 0;
    this.opp = 1;
    this.flip = false;
    this.net = data.party ? getParty() : null;
    this.netQueue = [];
    this.netAt = [];
    this.netBusy = false;
    this.netReady = false;
    this.netGone = false;
    this.netAwait = false;
    this.offs = [];
    this.turnBar = undefined;
    this.autoBanner = undefined;
    if (this.net) this.initNet(this.net);
    if (this.net) {
      // 对局状态已经由 turn:sync 给了
    } else if (data.resume && save.resume && save.resume.phase !== 'over') {
      this.s = save.resume;
      this.resumed = true;
    } else
      this.s = createMatch({
        mode: data.mode ?? 'classic',
        seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0,
        level: rivalFor(this.rankId, save.difficulty),
        first: this.me,
      });
    this.ended = false;
    this.playMs = 0;
    this.myShots = 0;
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
    if (!this.net && !this.resumed) payEntry(this);
    fadeIn(this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.netGone = true;
      this.offs.forEach((f) => f());
      this.offs = [];
    });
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
    // 倒过来看时 sx(BASE_X_MIN) 在右边：按左右排好
    const x0 = Math.min(this.sx(BASE_X_MIN), this.sx(BASE_X_MAX));
    const x1 = Math.max(this.sx(BASE_X_MIN), this.sx(BASE_X_MAX));
    g.fillStyle(0x0d1b2a, 0.55).fillRoundedRect(x0 - 50, SLIDER_Y - 24, x1 - x0 + 100, 48, 24);
    g.lineStyle(4, 0xffc93c, 0.8).lineBetween(x0, SLIDER_Y, x1, SLIDER_Y);
    this.knob = this.add.image(this.sx(500), SLIDER_Y, ATLAS, 'knob').setScale(0.7).setDepth(D_HUD);

    this.buildCards();
    this.buildHud();
    this.bindInput();
    this.syncAll();
    this.refresh();
    if (this.net) this.startNet();
    else {
      SunSDK.reportStep('play');
      // 第一次玩：不再先弹一大段文字规则（主页有 Rules 按钮），直接在棋盘上演示第一杆怎么打；
      // 打出第一杆后，下一杆再演示一次左右滑母子。各只出现一次（存档 aimed / slid）。
      const sv = loadSave();
      if (!sv.aimed && sv.matches === 0) this.startDemo('pull');
      else if (sv.aimed && !sv.slid) this.startDemo('slide');
    }
  }

  // ───────────────────────── 坐标

  private sx(x: number) {
    return BX + (this.flip ? 500 - x : x - 500) * K;
  }
  private sy(y: number) {
    return BY + (this.flip ? 500 - y : y - 500) * K;
  }
  /** 棋盘方向 → 屏幕方向（倒过来看时取反） */
  private get fs() {
    return this.flip ? -1 : 1;
  }
  private lx(px: number) {
    return this.flip ? 500 - (px - BX) / K : (px - BX) / K + 500;
  }

  // ───────────────────────── HUD

  private buildCards() {
    const mk = (player: number, y: number) => {
      const human = player === this.me;
      const box = this.add.container(W / 2, y).setDepth(D_HUD);
      const glow = this.add.graphics();
      glow.lineStyle(8, 0xffc93c, 1).strokeRoundedRect(-322, -50, 644, 100, 30);
      const bg = this.add.graphics();
      bg.fillStyle(0x0d1b2a, 0.72).fillRoundedRect(-318, -46, 636, 92, 26);
      box.add([glow, bg]);
      box.add(this.add.image(-270, 0, ATLAS, human ? HUMAN_AV : this.rival.av).setScale(0.66));
      const name = human
        ? t('carrom.you')
        : this.net
          ? this.netNames[player] || '?'
          : this.rival.name;
      box.add(
        label(this, -210, -18, name, {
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
          this.net
            ? `⚔ ${t('party.battle')}`
            : human
              ? rankOf(loadSave().trophies).name
              : t(`carrom.ai.${this.s.players[this.opp].level ?? 'normal'}`),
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
    mk(this.opp, 186);
    mk(this.me, 1076);
  }

  private buildHud() {
    this.status = label(this, W / 2, 1176, '', { size: 30, color: '#FFF4DC', wrap: 640 }).setDepth(
      D_HUD,
    );
    if (this.net) {
      // 好友对战：不能暂停、不用 Sun 道具；左上角是离开
      iconButton(this, 56, 58, 'btn_home', () => this.confirmLeave(), 72).setDepth(D_HUD);
      return;
    }
    const open = bindPause(this, { home: 'Menu' });
    iconButton(this, 56, 58, 'btn_pause', open, 72).setDepth(D_HUD);
    sunPill(this, W - 236, 58).setDepth(D_HUD);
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
    for (const p of [this.me, this.opp]) {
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
    else if (this.net)
      this.status.setText(
        this.s.turn === this.me
          ? t('party.yourTurn')
          : t('party.theirTurn', { name: this.netNames[this.opp] ?? '' }),
      );
    else if (this.s.turn === this.me)
      this.status.setText(t(this.s.shotNo === 0 ? 'carrom.tutorial' : 'carrom.yourTurn'));
    else this.status.setText(t('carrom.aiTurn', { name: this.rival.name }));
  }

  private humanAim() {
    if (this.net && (!this.netAwait || this.netBusy || this.netBots.has(this.me))) return false;
    return !this.busy && !this.ended && this.s.phase === 'aim' && this.s.turn === this.me;
  }

  /** this.opp 已经开始挪母子 / 出手：这时不能再撤。 */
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
      this.discs[STRIKER_ID]!.setFrame(this.s.turn === this.me ? 'striker' : 'striker_ai');
      if (this.s.phase === 'aim') this.knob.setX(this.sx(st.x));
    }
    this.knob.setVisible(this.s.phase === 'aim' && this.s.turn === this.me);
  }

  // ───────────────────────── 输入

  private bindInput() {
    this.input.on(
      'pointerdown',
      (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        this.demoPauseUntil = Infinity;
        if (over.length || !this.humanAim()) return;
        if (
          Math.abs(p.y - SLIDER_Y) < 44 &&
          p.x > Math.min(this.sx(BASE_X_MIN), this.sx(BASE_X_MAX)) - 70 &&
          p.x < Math.max(this.sx(BASE_X_MIN), this.sx(BASE_X_MAX)) + 70
        ) {
          this.drag = 'slider';
          if (this.demoOn && this.demoMode === 'slide') this.endDemo();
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
      // 没打出去：过一会儿再演示一遍
      if (this.demoOn) this.demoPauseUntil = this.time.now + 2500;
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
    this.sendAim(x, 0, 0);
  }

  /** 好友对战：把母子位置和瞄准线同步给对手看（限频） */
  private sendAim(x: number, angle: number, power: number, force = false) {
    if (!this.net) return;
    const now = Date.now();
    if (!force && now - this.aimSentAt < 90) return;
    this.aimSentAt = now;
    this.net.send({
      t: 'aim',
      seq: this.netSeq,
      a: [Math.round(x * 10) / 10, Math.round(angle * 1e4) / 1e4, Math.round(power * 1e3) / 1e3],
    });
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
      this.sendAim(st.x, 0, 0);
      return;
    }
    const power = Phaser.Math.Clamp((dist - PULL_MIN) / (PULL_MAX - PULL_MIN), MIN_POWER, 1);
    // 屏幕方向 → 棋盘方向（倒着看时反过来）
    this.shot = fixShot(this.s, {
      x: st.x,
      angle: Math.atan2(dy * this.fs, dx * this.fs),
      power,
    });
    this.drawAim(this.shot, { px, py });
    this.sendAim(this.shot.x, this.shot.angle, this.shot.power);
  }

  // ───────────────────────── 第一杆演示

  private startDemo(mode: 'pull' | 'slide') {
    this.demoOn = true;
    this.demoMode = mode;
    this.demoG = this.add.graphics().setDepth(D_HUD + 1);
    this.demoLabel = label(this, 0, 0, '', { size: 30, color: '#FFFFFF' }).setDepth(D_HUD + 1);
    this.events.on('update', (_: number, dt: number) => this.drawDemo(dt));
  }

  private endDemo() {
    this.demoOn = false;
    this.demoG?.destroy();
    this.demoLabel?.destroy();
    saveJSON(SAVE_KEY, { ...loadSave(), aimed: true, slid: true });
  }

  /** 一圈 2.6 秒：按住母子 → 往后拉（虚线 + 朝前的箭头）→ 松手。不接收触摸，不挡操作。 */
  private drawDemo(dt: number) {
    const g = this.demoG;
    const label = this.demoLabel;
    if (!g || !label || !g.active) return;
    g.clear();
    const show =
      this.demoOn && this.humanAim() && this.drag === 'none' && this.time.now > this.demoPauseUntil;
    label.setVisible(show);
    if (!show) {
      this.demoT = 0;
      return;
    }
    this.demoT = (this.demoT + dt / 2600) % 1;
    const u = this.demoT;
    if (this.demoMode === 'slide') {
      // 手指按在滑钮上，左右来回滑一下
      const kx = this.knob.x;
      const fx = kx + Math.sin(u * Math.PI * 2) * 90;
      const fy = SLIDER_Y;
      const tail = Math.sin(u * Math.PI * 2 - 0.5) * 90;
      g.fillStyle(0xffffff, 0.5);
      for (let d = 0; d < 1; d += 0.2) g.fillCircle(kx + tail + (fx - kx - tail) * d, fy, 4);
      g.fillStyle(0xffffff, 0.95).fillCircle(fx, fy, 20);
      g.lineStyle(5, 0xffffff, 0.6).strokeCircle(fx, fy, 32);
      label
        .setText(t('carrom.demoSlide'))
        .setPosition(kx, fy - 62)
        .setAlpha(1);
      return;
    }
    const st = this.s.board.discs[STRIKER_ID]!;
    const sx = this.sx(st.x);
    const sy = this.sy(st.y);
    // 拉的方向：背对棋盘中心，稍微斜一点，免得和下面的滑轨叠在一起
    const a = Math.atan2(sy - BY, sx - BX) + 0.45;
    const pull = 120;
    const ease = (v: number) => v * v * (3 - 2 * v);
    let k: number; // 拉开比例
    let alpha = 1;
    let pressed = true;
    if (u < 0.15) {
      k = 0;
      alpha = u / 0.15;
    } else if (u < 0.6) k = ease((u - 0.15) / 0.45);
    else if (u < 0.78) k = 1;
    else {
      k = 1;
      pressed = false;
      alpha = 1 - (u - 0.78) / 0.22;
    }
    const fx = sx + Math.cos(a) * pull * k;
    const fy = sy + Math.sin(a) * pull * k;
    // 虚线：手指 → 母子
    if (k > 0.05) {
      const len = pull * k;
      g.fillStyle(0xffffff, 0.9 * alpha);
      for (let d = 14; d < len; d += 18)
        g.fillCircle(sx + Math.cos(a) * d, sy + Math.sin(a) * d, 4);
      // 朝前的箭头：松手后母子往这边走
      const back = a + Math.PI;
      const L = 70 + 90 * k;
      const ex = sx + Math.cos(back) * L;
      const ey = sy + Math.sin(back) * L;
      g.lineStyle(7, 0xffc93c, 0.85 * alpha).lineBetween(
        sx + Math.cos(back) * 34,
        sy + Math.sin(back) * 34,
        ex,
        ey,
      );
      g.fillStyle(0xffc93c, 0.85 * alpha).fillTriangle(
        ex + Math.cos(back) * 22,
        ey + Math.sin(back) * 22,
        ex + Math.cos(back + 2.4) * 18,
        ey + Math.sin(back + 2.4) * 18,
        ex + Math.cos(back - 2.4) * 18,
        ey + Math.sin(back - 2.4) * 18,
      );
    }
    // 手指：白点，按下时带一圈
    g.fillStyle(0xffffff, 0.95 * alpha).fillCircle(fx, fy, 20);
    if (pressed) g.lineStyle(5, 0xffffff, 0.6 * alpha).strokeCircle(fx, fy, 32);
    else g.lineStyle(5, 0xffffff, 0.5 * alpha).strokeCircle(fx, fy, 32 + 40 * (1 - alpha));
    label
      .setText(t(u < 0.78 ? 'carrom.demoPull' : 'carrom.demoRelease'))
      .setPosition(fx + Math.cos(a) * 70, fy + Math.sin(a) * 50)
      .setAlpha(alpha);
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
    if (this.hint && this.s.turn === this.me) {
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
          cx + hp.hit.dirX * this.fs * 160,
          cy + hp.hit.dirY * this.fs * 160,
        );
      }
    }
    if (!shot) return;
    // 免费线也画到第一次反弹，付费提示时画 3 次
    const pv = previewOf(this.s, shot, this.hint ? 3 : 1);
    // 力度条：母子周围一圈
    const col = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(0x5bba47),
      Phaser.Display.Color.ValueToColor(0xff4e6a),
      100,
      shot.power * 100,
    );
    const pc = Phaser.Display.Color.GetColor(col.r, col.g, col.b);
    const ring = 34 * K + 13;
    g.lineStyle(11, 0x0d1b2a, 0.55).strokeCircle(sx, sy, ring);
    g.lineStyle(9, pc, 1).beginPath();
    g.arc(sx, sy, ring, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * shot.power).strokePath();
    if (pull) {
      g.lineStyle(7, 0x0d1b2a, 0.35).lineBetween(sx, sy, pull.px, pull.py);
      g.lineStyle(4, 0xffffff, 0.55).lineBetween(sx, sy, pull.px, pull.py);
    }
    // 瞄准线：深色描边 + 亮白实线（反弹后变淡），线上再走一串亮点
    const pts = pv.path.map((p) => ({ x: this.sx(p.x), y: this.sy(p.y) }));
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1]!;
      const p1 = pts[i]!;
      let ax = p0.x;
      let ay = p0.y;
      if (i === 1) {
        const len0 = Math.hypot(p1.x - ax, p1.y - ay) || 1;
        const k0 = Math.min(1, ring / len0);
        ax += (p1.x - ax) * k0;
        ay += (p1.y - ay) * k0;
      }
      const alpha = i === 1 ? 0.95 : 0.55;
      g.lineStyle(13, 0x0d1b2a, 0.35 * alpha).lineBetween(ax, ay, p1.x, p1.y);
      g.lineStyle(6, i === 1 ? 0xffffff : 0xfff3c4, alpha).lineBetween(ax, ay, p1.x, p1.y);
    }
    let n = 0;
    const gap = 26;
    for (let i = 1; i < pts.length && n < this.aimDots.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      for (let d = i === 1 ? ring + 10 : 0; d < len && n < this.aimDots.length; d += gap) {
        const k = d / len;
        this.aimDots[n++]!.setPosition(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k)
          .setVisible(true)
          .setScale(0.85)
          .setAlpha(i === 1 ? 1 : 0.6);
      }
    }
    const end = pv.path[pv.path.length - 1]!;
    const ex = this.sx(end.x);
    const ey = this.sy(end.y);
    if (pv.hit) {
      this.ghost
        .setPosition(ex, ey)
        .setScale((34 * K * 2.3) / 120)
        .setAlpha(1)
        .setVisible(true);
      g.fillStyle(0xffffff, 0.18).fillCircle(ex, ey, 34 * K);
      const cx = this.sx(pv.hit.cx);
      const cy = this.sy(pv.hit.cy);
      const L = 70 + 140 * Math.min(1, pv.hit.speed / 1400);
      const dx = pv.hit.dirX * this.fs;
      const dy = pv.hit.dirY * this.fs;
      g.lineStyle(13, 0x0d1b2a, 0.35).lineBetween(cx, cy, cx + dx * L, cy + dy * L);
      g.lineStyle(7, 0xffc93c, 1).lineBetween(cx, cy, cx + dx * L, cy + dy * L);
      this.head
        .setPosition(cx + dx * L, cy + dy * L)
        .setRotation(Math.atan2(dy, dx))
        .setVisible(true)
        .setScale(0.62);
    } else if (pts.length > 1) {
      const a = pts[pts.length - 2]!;
      this.head
        .setPosition(ex, ey)
        .setRotation(Math.atan2(ey - a.y, ex - a.x))
        .setVisible(true)
        .setScale(0.7);
    }
  }

  // ───────────────────────── 出手 / 推进

  private fire(shot: Shot) {
    if (this.demoOn && this.demoMode === 'pull') {
      // 第一杆打出去了：下一次轮到自己时演示左右滑
      saveJSON(SAVE_KEY, { ...loadSave(), aimed: true });
      this.demoMode = 'slide';
      this.demoPauseUntil = 0;
    } else if (this.demoOn) this.endDemo();
    this.hint = null;
    this.drawAim(null);
    if (this.net) {
      // 好友对战：出杆交给服务器算，收到 turn:move 再和对手同时播
      this.sendAim(shot.x, shot.angle, shot.power, true);
      if (!this.net.send({ t: 'turn', seq: this.netSeq, mv: shot })) {
        toast(this, t('party.reconnecting'));
        return;
      }
      this.netAwait = false;
      vibrate(15);
      this.refresh();
      return;
    }
    this.myShots++;
    if (this.myShots === 1) SunSDK.reportStep('move1');
    if (this.myShots === 5) SunSDK.reportStep('move5');
    this.play(shoot(this.s, shot));
    vibrate(15);
    this.refresh();
  }

  override update(_t: number, dms: number) {
    // 切到后台再回来时一帧可能很长，最多算 1 秒
    if (!this.ended) this.playMs += Math.min(this.game.loop.rawDelta, 1000);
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
        !this.net &&
        !this.ended &&
        this.s.phase === 'aim' &&
        this.s.turn === this.opp &&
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
          const human = e.player === this.me;
          const c = this.cards[e.player]!;
          const im = c.coins[Math.min(c.coins.length - 1, e.total - 1)];
          if (im) {
            im.setVisible(true).setScale(0.6);
            this.tweens.add({ targets: im, scale: 0.34, duration: 300, ease: 'Back.Out' });
          }
          if (human && e.by === this.me)
            floatText(this, W / 2, BY + 60, '+1', { size: 54, color: '#5BBA47', depth: D_HUD });
          break;
        }
        case 'queenPocketed':
          floatText(
            this,
            W / 2,
            BY - 40,
            t(e.player === this.me ? 'carrom.queenCover' : 'carrom.queenAi'),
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
          if (e.player === this.me) confetti(this, 50);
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
          if (e.player === this.me) toast(this, t('carrom.due', { n: e.count }));
          break;
        case 'coinReturned':
          this.popBack(e.id);
          break;
        case 'turn':
          settled = true;
          if (e.extra) {
            if (e.player === this.me)
              floatText(this, W / 2, BY + 200, t('carrom.again'), {
                size: 40,
                color: '#5BBA47',
                depth: D_HUD,
              });
          } else Sfx.play('turn');
          break;
        case 'matchEnd':
          settled = true;
          // 好友对战由服务器的 turn:end 出结算
          if (!this.net) this.time.delayedCall(600, () => this.onMatchEnd(e.winner));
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
    if (this.net) return; // 好友对战不进单机续玩存档
    const save = loadSave();
    save.resume = this.s.phase === 'over' ? null : this.s;
    saveJSON(SAVE_KEY, save);
  }

  // ───────────────────────── this.opp

  // ───────────────────────── 好友对战

  /** 用 turn:sync 快照建对局状态（create 之前） */
  private initNet(net: Party) {
    this.offs.push(
      net.follow((m) => {
        this.netQueue.push(m);
        this.netAt.push(Date.now());
        void this.pump();
      }),
    );
    const sync = this.netQueue.shift();
    this.netAt.shift();
    if (!sync || sync.t !== 'turn:sync') {
      this.offs.forEach((f) => f());
      this.offs = [];
      this.net = null;
      return;
    }
    this.applySync(sync);
  }

  private applySync(m: PartyMsg) {
    const seats = m.seats as Array<{ seat: number; pid: string; name: string; bot: boolean }>;
    this.s = m.state as MatchState;
    this.netSeq = m.seq as number;
    this.netRound = m.round as number;
    this.netNames = ['', ''];
    this.netPids = ['', ''];
    for (const x of seats) {
      this.netNames[x.seat] = x.name;
      this.netPids[x.seat] = x.pid;
    }
    this.netBots = new Set(seats.filter((x) => x.bot).map((x) => x.seat));
    this.me = (seats.find((x) => x.pid === this.net!.me)?.seat ?? 0) === 1 ? 1 : 0;
    this.opp = this.me === 1 ? 0 : 1;
    this.flip = this.me === 1;
  }

  private startNet() {
    const net = this.net!;
    this.offs.push(
      net.on('emote', (m) => {
        const seat = this.netPids.indexOf(m.pid as string);
        if (seat >= 0) popEmote(this, W / 2 + 200, seat === this.me ? 1040 : 150, m.e as number);
      }),
      net.on('offline', () => this.status.setText(t('party.reconnecting'))),
      // 服务器没收我这一杆（比如上一杆动画还没完）：还轮到我就让我重打
      net.on('error', () =>
        this.time.delayedCall(300, () => {
          if (!this.ended && this.s.turn === this.me && this.s.phase === 'aim')
            this.netAwait = true;
          this.refresh();
        }),
      ),
    );
    this.add.existing(emoteBar(this, net, W / 2, 1240, 50).setDepth(D_HUD));
    this.turnBar = this.add.graphics().setDepth(D_HUD + 1);
    // 托管中点屏幕任意位置：告诉服务器我回来了
    this.input.on('pointerdown', () => {
      if (!this.netBots.has(this.me) || this.ended) return;
      const now = Date.now();
      if (now - this.backAt < 1000) return;
      this.backAt = now;
      net.send({ t: 'back' });
    });
    this.showAutoBanner(this.netBots.has(this.me));
    const go = () => {
      this.netReady = true;
      void this.pump();
    };
    // 和服务器的开局倒计时一样长（LIMITS.countdownMs）
    if (this.s.shotNo === 0) countdown(this, 3500, go);
    else go();
  }

  private async pump() {
    if (this.netBusy || !this.netReady) return;
    this.netBusy = true;
    try {
      while (this.netQueue.length && !this.netGone) {
        const m = this.netQueue.shift()!;
        const at = this.netAt.shift() ?? Date.now();
        // 落后了（切到后台回来、消息攒了一堆）：不播动画，直接跳到最新局面
        const behind = Date.now() - at > 2500 || this.netQueue.length >= 3;
        await this.applyNet(m, behind);
      }
    } finally {
      this.netBusy = false;
      this.refresh();
    }
  }

  private async applyNet(m: PartyMsg, instant: boolean) {
    switch (m.t) {
      case 'turn:sync':
        // 重连或再来一局：按新快照重建
        if (m.round !== this.netRound || m.seq !== this.netSeq) this.scene.restart({ party: true });
        return;
      case 'turn:aim': {
        if (m.seat !== this.opp || this.s.phase !== 'aim' || this.s.turn !== this.opp) return;
        const [x, angle, power] = m.a as number[];
        placeStriker(this.s, x!);
        this.syncAll();
        this.drawAim(power! > 0 ? { x: x!, angle: angle!, power: power! } : null);
        return;
      }
      case 'turn:move': {
        const seq = m.seq as number;
        if (seq <= this.netSeq) return;
        if (seq !== this.netSeq + 1) return this.scene.restart({ party: true });
        this.netSeq = seq;
        this.netAwait = false;
        this.turnBar?.clear();
        const final = m.state as MatchState;
        const shot = m.mv as Shot;
        if (!instant && this.s.phase === 'aim') {
          // 对手的母子先滑到出杆的位置，亮一下瞄准线
          if (m.seat === this.opp) {
            placeStriker(this.s, shot.x);
            this.syncAll();
            this.drawAim(shot);
            await this.wait(350);
          }
          this.drawAim(null);
          placeStriker(this.s, shot.x);
          this.play(shoot(this.s, shot, false));
          vibrate(10);
          this.refresh();
          // update() 每帧推进物理；停稳后以服务器的局面为准
          for (let i = 0; i < 400 && (this.s.phase as string) === 'moving' && !this.netGone; i++)
            await this.wait(50);
        }
        if (!instant) {
          // 本地重放和服务器算的应该一模一样；对不上（不同浏览器的 sin/cos 有极小差别）就以服务器为准
          const off = final.board.discs.some((d, i) => {
            const l = this.s.board.discs[i];
            return !l || l.on !== d.on || Math.abs(l.x - d.x) > 0.5 || Math.abs(l.y - d.y) > 0.5;
          });
          if (off) console.warn('carrom: local replay differs from server, snapping');
        }
        this.s = final;
        this.drawAim(null);
        this.syncAll();
        this.refresh();
        return;
      }
      case 'turn:turn':
        this.onNetTurn(m);
        return;
      case 'turn:seat': {
        const seat = m.seat as number;
        if (m.bot) this.netBots.add(seat);
        else this.netBots.delete(seat);
        this.cards[seat]?.box.setAlpha(m.bot ? 0.6 : 1);
        if (seat === this.me) this.showAutoBanner(!!m.bot);
        else if (m.bot) toast(this, `${this.netNames[seat] ?? ''}: ${t('party.auto')}`, 1400);
        this.refresh();
        return;
      }
      case 'turn:end':
        await this.wait(400);
        this.finishNet(m);
        return;
    }
  }

  private onNetTurn(m: PartyMsg) {
    if (this.ended || this.s.phase === 'over' || m.seq !== this.netSeq) return;
    const seat = m.seat as number;
    const left = m.left as number;
    const bar = this.turnBar!;
    this.tweens.killTweensOf(bar);
    bar.clear();
    // 计时条：在当前出手方的卡片下沿慢慢缩短
    const y = seat === this.me ? 1076 + 52 : 186 + 52;
    const o = { k: 1 };
    this.tweens.add({
      targets: o,
      k: 0,
      duration: Math.max(1, left),
      onUpdate: () => {
        bar.clear();
        bar.fillStyle(0x000000, 0.35).fillRoundedRect(W / 2 - 300, y, 600, 8, 4);
        bar
          .fillStyle(o.k < 0.25 ? 0xff6b5b : 0xffe14d, 1)
          .fillRoundedRect(W / 2 - 300, y, Math.max(8, 600 * o.k), 8, 4);
      },
    });
    if (seat === this.me && !this.netBots.has(this.me)) {
      this.netAwait = true;
      Sfx.play('turn');
      vibrate(30);
    }
    this.refresh();
  }

  private showAutoBanner(on: boolean) {
    this.autoBanner?.destroy();
    this.autoBanner = undefined;
    if (!on || this.ended) return;
    const c = this.add.container(W / 2, BY).setDepth(D_HUD + 5);
    const tx = label(this, 0, 0, t('party.autoMe'), { size: 28, color: '#FFFFFF', wrap: W - 160 });
    const bg = this.add.graphics();
    const w = Math.min(W - 60, tx.width + 60);
    const h = tx.height + 28;
    bg.fillStyle(0x000000, 0.7).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    bg.lineStyle(3, 0xffe14d, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    c.add([bg, tx]);
    this.tweens.add({ targets: c, scale: 1.04, duration: 520, yoyo: true, repeat: -1 });
    this.autoBanner = c;
  }

  private finishNet(m: PartyMsg) {
    if (this.ended) return;
    this.ended = true;
    this.turnBar?.clear();
    this.showAutoBanner(false);
    this.refresh();
    this.status.setText('');
    const net = this.net!;
    const rows = m.results as Array<{
      pid: string;
      name: string;
      place: number;
      seat: number;
      score: number;
    }>;
    const mine = rows.find((r) => r.pid === net.me);
    const won = mine?.place === 1;
    if (won) {
      Sfx.play('win');
      confetti(this, 120);
    } else Sfx.play('lose', { volume: 0.7 });
    dim(this, 0.6).setDepth(800);
    const ph = 600;
    const panel = this.add.container(W / 2, H / 2).setDepth(801);
    const bg = makePanel(this, 620, ph);
    panel.add(bg);
    // 右上角留给大厅的活动金蛋
    reportPanelCorner(this, bg, () => ({ x: 620 / 2 - 24, y: -ph / 2 + 24, size: 84 }));
    let y = -ph / 2 + 80;
    if (won) panel.add(this.add.image(0, y - 80, ATLAS, 'crown').setScale(1.1));
    panel.add(
      label(this, 0, y, won ? t('carrom.win') : t('carrom.wonBy', { name: rows[0]?.name ?? '' }), {
        size: 46,
        color: INK,
        stroke: false,
        maxWidth: 540,
      }),
    );
    y += 90;
    for (const r of rows) {
      const pl = this.s.players[r.seat as 0 | 1];
      const row = this.add.container(0, y);
      const bg = this.add.graphics();
      bg.fillStyle(r.pid === net.me ? 0x5bba47 : 0x1d2b53, r.pid === net.me ? 0.25 : 0.1);
      bg.fillRoundedRect(-270, -38, 540, 76, 20);
      row.add(bg);
      row.add(
        this.add
          .image(-226, 0, ATLAS, r.seat === this.me ? HUMAN_AV : this.rival.av)
          .setScale(0.52),
      );
      row.add(
        label(this, -180, 0, r.pid === net.me ? t('carrom.you') : r.name, {
          size: 30,
          color: INK,
          stroke: false,
          align: 'left',
          maxWidth: 230,
        }).setOrigin(0, 0.5),
      );
      row.add(
        this.add.image(80, 0, ATLAS, pl?.color === 'white' ? 'c_white' : 'c_black').setScale(0.45),
      );
      row.add(
        label(this, 140, 0, `${r.score}/${this.s.coins}`, { size: 30, color: INK, stroke: false }),
      );
      if (pl?.queen) row.add(this.add.image(220, 0, ATLAS, 'c_queen').setScale(0.45));
      panel.add(row);
      y += 90;
    }
    const by = ph / 2 - 170;
    panel.add(
      net.isHost
        ? makeButton(this, 0, by, t('party.rematch'), () => net.send({ t: 'start' }), {
            width: 420,
            height: 92,
            fontSize: 34,
          })
        : label(this, 0, by, t('party.waitRematch'), {
            size: 26,
            color: '#5a6690',
            stroke: false,
            wrap: 540,
          }),
    );
    panel.add(
      makeButton(
        this,
        -150,
        by + 100,
        t('party.share'),
        () =>
          SunSDK.share({
            kind: 'score',
            score: mine?.score ?? 0,
            detail: t('party.shareDetail', { place: mine?.place ?? '-', n: rows.length }),
          }),
        { width: 260, height: 84, fontSize: 28, style: 'secondary' },
      ),
    );
    panel.add(
      makeButton(this, 150, by + 100, t('party.room'), () => goto(this, 'Party', { back: true }), {
        width: 260,
        height: 84,
        fontSize: 26,
        style: 'plain',
      }),
    );
    popIn(this, panel);
  }

  private confirmLeave() {
    if (this.ended) {
      this.net?.leave();
      goto(this, 'Menu');
      return;
    }
    const shade = dim(this, 0.55).setDepth(900);
    const panel = this.add.container(W / 2, H / 2).setDepth(901);
    panel.add(makePanel(this, 560, 360));
    panel.add(
      label(this, 0, -90, t('party.leaveAskTurns'), {
        size: 34,
        color: INK,
        stroke: false,
        wrap: 480,
      }),
    );
    panel.add(
      makeButton(
        this,
        -130,
        80,
        t('party.leave'),
        () => {
          this.net?.leave();
          goto(this, 'Menu');
        },
        { width: 230, height: 88, style: 'plain' },
      ),
    );
    panel.add(
      makeButton(
        this,
        130,
        80,
        t('common.back'),
        () => {
          shade.destroy();
          panel.destroy();
        },
        { width: 230, height: 88 },
      ),
    );
    popIn(this, panel);
  }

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
    if (
      token !== this.aiToken ||
      this.ended ||
      this.s.turn !== this.opp ||
      this.s.phase !== 'aim'
    ) {
      this.aiRunning = false;
      return;
    }
    this.aiSliding = true;
    this.refresh();
    const lead = this.s.players[this.opp].bag.length - this.s.players[this.me].bag.length;
    const level = this.s.players[this.opp].level ?? 'normal';
    // 高档试算多：慢手机上给到 500ms，别因为超时只算了一半而变弱
    const choice = chooseShot(this.s, level, {
      seed: this.s.shotNo,
      maxMs: 500,
      ...soloOpts(level, lead),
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
    if (!this.ended && this.s.phase === 'aim' && this.s.turn === this.opp)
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
    else if (r === 'error') toast(this, spendError());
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
    if (
      winner === this.opp &&
      sdkReady() &&
      canContinue(this.s, this.me) &&
      this.s.revives < MAX_REVIVE
    ) {
      this.busy = true;
      showRevive(this, {
        title: t('carrom.reviveTitle'),
        body: t('carrom.reviveBody'),
        level: this.s.revives + 1,
        onRevive: () => {
          this.busy = false;
          this.play(continueMatch(this.s, this.me));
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
    const r = resultOf(this.s, this.me);
    const sum = applyResult(loadSave(), r, true);
    saveJSON(SAVE_KEY, sum.save);
    const level = sum.rankAfter.id + 1;
    SunSDK.reportProgress({ level, score: sum.score });
    // 困难档经典局（9 颗子）赢了才报用时；续玩的局计时不完整，不报
    const timed =
      r.won &&
      !this.net &&
      !this.resumed &&
      this.s.mode === 'classic' &&
      this.s.players[this.opp as 0 | 1].level === 'ustad';
    SunSDK.gameOver({
      level,
      score: sum.score,
      ...(timed ? { timeMs: Math.round(this.playMs) } : {}),
    });
    if (r.won) {
      Sfx.play('win');
      confetti(this, 120);
    } else Sfx.play('lose', { volume: 0.7 });

    dim(this, 0.6).setDepth(800);
    const panel = this.add.container(W / 2, H / 2).setDepth(801);
    const ph = 640;
    const bg = makePanel(this, 620, ph);
    panel.add(bg);
    // 右上角留给大厅的活动金蛋
    reportPanelCorner(this, bg, () => ({ x: 620 / 2 - 24, y: -ph / 2 + 24, size: 84 }));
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
    for (const p of [this.me, this.opp]) {
      const pl = this.s.players[p as 0 | 1];
      const row = this.add.container(0, y);
      const bg = this.add.graphics();
      bg.fillStyle(p === this.me ? 0x5bba47 : 0x1d2b53, p === this.me ? 0.25 : 0.1).fillRoundedRect(
        -270,
        -38,
        540,
        76,
        20,
      );
      row.add(bg);
      row.add(
        this.add.image(-226, 0, ATLAS, p === this.me ? HUMAN_AV : this.rival.av).setScale(0.52),
      );
      row.add(
        label(this, -180, 0, p === this.me ? t('carrom.you') : this.rival.name, {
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
