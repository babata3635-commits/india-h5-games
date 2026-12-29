import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { showHand } from '../../../_kit/src/autostart';
import { burst, fadeIn, floatText, FONT, INK } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { SunSDK, payEntry, sdkReady, spend, spendError } from '../../../_kit/src/sdk';
import { loadProgress, showResult, showRevive } from '../../../_kit/src/stageui';
import { fmtBig, mixSeed } from '../../../_kit/src/td';
import { addBackground } from '../../../_kit/src/tdui';
import { iconButton, itemChip, label, sunPill, toast } from '../../../_kit/src/ui';
import {
  bossBar,
  bossDown,
  introCard,
  powerBar,
  timerBadge,
  type PowerBar,
  type PowerItem,
} from '../../../_kit/src/monsterui';
import {
  COLS,
  DT,
  Field,
  ROWS,
  clampAngle,
  type Boss,
  type Brick,
  type Ev,
  type ItemKind,
  type Kind,
} from '../logic/field';
import { MAX_STAGE, chapterOf, introAt, itemsAt, makeEndless, makeStage } from '../logic/stage';
import { CH2, LATE, MON, bgOf } from '../late';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { DEF } from '../def';

/**
 * 这次打开一共发射几回合算「真的在玩」（像素事件 PlayedGame）。点一下屏幕就会发射，
 * 误点最多一次；要等弹珠全落下来才能发下一次，所以第 2 次一定是自己在玩。
 */
const REAL_SHOTS = 2;
/** 这次打开发射了几回合（跨局累计） */
let shots = 0;

const MAX_REVIVES = 2;
const MAX_JARS = 3;
const JAR_BALLS = 5;
/** 一回合飞了这么久还没结束就自动 ×2、×3 加速。 */
const FAST_AFTER = [4, 8];

/** 攒着用的道具和冷却秒数：威力越大冷却越长，最长 20 秒。 */
const ITEMS: PowerItem<ItemKind>[] = [
  { kind: 'fire', icon: [MON, 'fire'], cooldown: 8 },
  { kind: 'pierce', icon: [MON, 'pierce'], cooldown: 12 },
  { kind: 'freeze', icon: [MON, 'freeze'], cooldown: 15 },
  { kind: 'blast', icon: [MON, 'blast'], cooldown: 20 },
];
const IN_BASE = new Set<string>(['brick', 'bomb', 'plus', 'rowz', 'colz']);

interface BrickView {
  badge?: ReturnType<typeof timerBadge>;
  c: Phaser.GameObjects.Container;
  img: Phaser.GameObjects.Image;
  tx?: Phaser.GameObjects.Text;
  pulse?: Phaser.Tweens.Tween;
}

/** Kancha Blast 对局：瞄准、弹珠飞行、砖墙下压、Sun 道具。 */
export class GameScene extends Phaser.Scene {
  private f!: Field;
  private stageN = 1;
  private endless = false;
  private fx0 = 0;
  private fy0 = 0;
  private cs = 94;
  private views = new Map<number, BrickView>();
  private marbles: Phaser.GameObjects.Image[] = [];
  private skin = 0;
  private sling!: Phaser.GameObjects.Image;
  private countText!: Phaser.GameObjects.Text;
  private aimG!: Phaser.GameObjects.Graphics;
  private aiming = false;
  private aimAngle = Math.PI / 2;
  private acc = 0;
  private flyTime = 0;
  private speed = 1;
  private ended = false;
  private revives = 0;
  private jars = 0;
  private rowsText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private ballsText!: Phaser.GameObjects.Text;
  private jarChip?: ReturnType<typeof itemChip>;
  private recallBtn!: Phaser.GameObjects.Container;
  private danger!: Phaser.GameObjects.Rectangle;
  private dangerOn = false;
  private unit = 1;
  private ch2 = false;
  private bar?: PowerBar<ItemKind>;
  /** 正在给炸弹选位置。 */
  private targeting = false;
  /** 出场卡开着：不接受瞄准。 */
  private card = false;
  private bossV?: {
    c: Phaser.GameObjects.Container;
    img: Phaser.GameObjects.Image;
    guard: Phaser.GameObjects.Image;
    next: Phaser.GameObjects.Image;
    bubble: Phaser.GameObjects.Arc;
    rage: ReturnType<typeof timerBadge>;
  };
  private bossHud?: ReturnType<typeof bossBar>;
  private lastBlock = 0;
  /** 好友限时比分：大家打同一个种子的无尽模式 */
  private party = false;
  /** 自动开局、玩家还没发射：弹弓自己左右瞄准做示范 */
  private demo = false;
  private demoHand?: Phaser.GameObjects.Container;
  private race: RaceCtl | null = null;

  constructor() {
    super('Game');
  }

  init(data: {
    stage?: number;
    endless?: boolean;
    party?: boolean;
    /** 从广告进来自动开的局 */ auto?: boolean;
  }) {
    this.demo = !!data.auto;
    this.demoHand = undefined;
    this.party = !!data.party;
    this.race = null;
    this.endless = !!data.endless || this.party;
    this.stageN = Math.max(1, Math.floor(data.stage ?? 1));
    this.f = undefined as unknown as Field;
    this.views = new Map();
    this.marbles = [];
    this.ended = false;
    this.revives = 0;
    this.jars = 0;
    this.aiming = false;
    this.acc = 0;
    this.flyTime = 0;
    this.speed = 1;
    this.dangerOn = false;
    this.bar = undefined;
    this.bossV = undefined;
    this.bossHud = undefined;
    this.jarChip = undefined;
    this.targeting = false;
    this.card = false;
    this.lastBlock = 0;
  }

  /** 这一关要用的图还没下好：先等，下好了重开本场景。 */
  private waitForArt() {
    const need = this.endless ? 6 : this.stageN;
    if (LATE.ready(this.game, need)) {
      LATE.prefetch(this.game, this.stageN);
      return false;
    }
    addBackground(this, bgOf(this.game, this.stageN));
    const { width: W, height: H } = this.scale;
    const tx = label(this, W / 2, H / 2, t('mon.loading'), { size: 38, wrap: W - 120 });
    const go = () =>
      LATE.wait(this.game, need, () => {
        if (!this.scene.isActive()) return;
        if (LATE.ready(this.game, need)) {
          this.scene.restart(
            this.party
              ? { party: true }
              : this.endless
                ? { endless: true }
                : { stage: this.stageN, auto: this.demo },
          );
          return;
        }
        tx.setText(t('mon.netRetry'));
        this.input.once('pointerup', () => {
          tx.setText(t('mon.loading'));
          go();
        });
      });
    go();
    return true;
  }

  create() {
    if (this.waitForArt()) return;
    if (!this.party && !this.demo) payEntry(this, { level: this.stageN });
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    addBackground(this, bgOf(this.game, this.endless ? 1 : this.stageN));
    this.ch2 = !this.endless && chapterOf(this.stageN) === 2 && this.textures.exists(CH2);
    if (this.party) this.race = startRace(this, { onStop: () => (this.ended = true) });
    if (this.endless) {
      const seed = this.race ? this.race.seed & 0xffffff : Date.now() & 0xffffff;
      this.f = new Field(null, makeEndless(mixSeed(seed, 7)));
      this.unit = 1;
    } else {
      const st = makeStage(this.stageN);
      this.f = new Field(st);
      this.unit = st.unit ?? st.balls * st.power;
    }
    this.skin = (this.stageN - 1) % 6;

    this.cs = Math.floor((W - 56) / COLS);
    this.fx0 = (W - this.cs * COLS) / 2;
    const room = H - 320;
    this.fy0 = 190 + Math.max(0, (room - this.cs * ROWS) * 0.4);
    const fw = this.cs * COLS;
    const fh = this.cs * ROWS;
    const g = this.add.graphics();
    g.fillStyle(0x140c22, 0.8).fillRoundedRect(this.fx0 - 10, this.fy0 - 10, fw + 20, fh + 20, 24);
    g.lineStyle(4, 0xffffff, 0.25).strokeRoundedRect(
      this.fx0 - 10,
      this.fy0 - 10,
      fw + 20,
      fh + 20,
      24,
    );
    // 发射线（砖压到这里就输）
    g.lineStyle(4, 0xff5e7e, 0.6).lineBetween(
      this.fx0,
      this.py(ROWS - 1),
      this.fx0 + fw,
      this.py(ROWS - 1),
    );
    g.fillStyle(0xff5e7e, 0.08).fillRect(this.fx0, this.py(ROWS - 1), fw, this.cs);
    this.danger = this.add
      .rectangle(W / 2, this.py(ROWS - 1) + this.cs / 2, fw, this.cs, 0xff2e4e, 0)
      .setDepth(2);

    this.aimG = this.add.graphics().setDepth(40);
    this.sling = this.add
      .image(0, 0, DEF.atlas, 'sling')
      .setScale(0.62)
      .setDepth(50)
      .setOrigin(0.5, 0.9);
    this.countText = label(this, 0, 0, '', { size: 28, color: '#FFFFFF' }).setDepth(51);
    this.placeSling();

    this.syncBricks(false);
    this.buildHud();
    this.bindInput();
    this.makeBoss();
    this.showIntro();
  }

  /** 第一次见到的东西、Boss 出场。 */
  private showIntro() {
    if (this.endless) return;
    if (this.demo) {
      this.demoHand = showHand(this, 0, 0, 'kancha.tutorial', this.py(ROWS * 0.52));
      this.sweep();
      return;
    }
    if (this.stageN === 1) {
      this.time.delayedCall(500, () => toast(this, t('kancha.tutorial'), 4200));
      return;
    }
    const boss = this.f.boss;
    if (boss) {
      const name = this.bossName(boss);
      this.card = true;
      introCard(this, {
        boss: true,
        icon: this.bossFrame(boss),
        name,
        body: t(`kan.intro.b_${boss.type}.d`),
        onClose: () => (this.card = false),
      });
      return;
    }
    const key = introAt(this.stageN);
    if (!key || loadProgress('kancha', MAX_STAGE).stars[this.stageN - 1]) return;
    // 头几关只给一行字，不挡着玩
    if (this.stageN < 6) {
      this.time.delayedCall(500, () => toast(this, t(`kan.intro.${key}.d`), 3400));
      return;
    }
    const mob = this.textures.get(MON).has(`m_${key}`);
    this.card = true;
    introCard(this, {
      icon: IN_BASE.has(key) ? [DEF.atlas, key] : [MON, mob ? `m_${key}` : key],
      name: t(`kan.intro.${key}.n`),
      body: t(`kan.intro.${key}.d`),
      onClose: () => (this.card = false),
    });
  }

  // ───────────────────────── Boss

  private bossName(b: Boss) {
    const name = t(`kan.intro.b_${b.type}.n`);
    return b.evolved ? t('kan.evo', { name }) : name;
  }
  private bossFrame(b: Boss): [string, string] {
    const mad = b.phase > 1 || b.rage ? 1 : 0;
    return b.evolved && this.textures.exists(CH2)
      ? [CH2, `b_${b.type}_e${mad}`]
      : [MON, `b_${b.type}_${mad}`];
  }
  private bossAt(b: { r: number; c: number; w: number; h: number }) {
    return { x: this.px(b.c + b.w / 2), y: this.py(b.r + b.h / 2) };
  }

  private makeBoss() {
    const b = this.f.boss;
    if (!b) return;
    const { x, y } = this.bossAt(b);
    const size = b.w * this.cs;
    const img = this.add.image(0, 0, ...this.bossFrame(b));
    const k = (size * 1.02) / img.width;
    img.setScale(k);
    const guard = this.add.image(0, 0, MON, 'guard').setVisible(false);
    const next = this.add.image(0, 0, MON, 'guard').setVisible(false).setAlpha(0.35);
    const bubble = this.add
      .circle(0, 0, size * 0.54, 0x7ff2ff, 0.28)
      .setStrokeStyle(6, 0xdffcff, 0.95)
      .setVisible(false);
    const rage = timerBadge(this, size / 2 - 14, -size / 2 + 14, 20);
    const c = this.add.container(x, y, [img, next, guard, bubble, rage]).setDepth(20);
    this.bossV = { c, img, guard, next, bubble, rage };
    this.tweens.add({
      targets: img,
      scaleY: k * 1.035,
      scaleX: k * 0.985,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    this.refreshBoss();
  }

  private refreshBoss() {
    const b = this.f.boss;
    const v = this.bossV;
    if (!b || !v) return;
    const [key, frame] = this.bossFrame(b);
    v.img.setTexture(key, frame);
    const half = (b.w * this.cs) / 2;
    const place = (g: Phaser.GameObjects.Image, face: Boss['shieldFace']) => {
      g.setVisible(!!face);
      if (!face) return;
      g.setScale((half * 2 + 8) / g.width);
      if (face === 'bottom') g.setPosition(0, half - 6).setAngle(180);
      else if (face === 'left') g.setPosition(-half + 6, 0).setAngle(-90);
      else g.setPosition(half - 6, 0).setAngle(90);
    };
    place(v.guard, b.shieldFace);
    place(v.next, b.timer <= 1 ? b.nextFace : null);
    v.bubble.setVisible(b.immune > 0);
    v.rage.set(b.rageIn > 0 && b.rageIn <= 5 ? b.rageIn : undefined);
    this.bossHud?.set({
      hp: b.hp,
      max: b.max,
      intent: b.intent ? [MON, `int_${b.intent}`] : null,
      timer: b.timer,
    });
  }

  private bossHop() {
    const v = this.bossV;
    if (!v) return;
    this.tweens.add({
      targets: v.c,
      scale: { from: 1.16, to: 1 },
      duration: 320,
      ease: 'Back.Out',
    });
  }

  // ───────────────────────── 坐标

  private px(x: number) {
    return this.fx0 + x * this.cs;
  }
  private py(y: number) {
    return this.fy0 + y * this.cs;
  }

  private placeSling() {
    const x = this.px(this.f.launchX);
    const y = this.py(ROWS);
    this.sling.setPosition(x, y + 18);
    this.placeCount(x);
    this.countText.setText(`×${num(this.f.ballCount)}`);
  }

  /** 弹珠数写在弹弓旁边（下面是道具栏）。 */
  private placeCount(x: number) {
    const right = x < this.scale.width - 130;
    this.countText
      .setOrigin(right ? 0 : 1, 0.5)
      .setPosition(x + (right ? 40 : -40), this.py(ROWS) - 6);
  }

  // ───────────────────────── 砖

  private colorOf(b: Brick) {
    if (this.endless) return Math.min(5, Math.floor(b.hp / 8));
    return Math.max(0, Math.min(5, Math.floor((b.hp / this.unit) * 3.2)));
  }

  private makeView(b: Brick, r: number, c: number): BrickView {
    const x = this.px(c + 0.5);
    const y = this.py(r + 0.5);
    const k = (this.cs - 4) / 96;
    if (b.kind === 'mob' || b.kind === 'alarm' || b.kind === 'steel')
      return this.makeMob(b, x, y, k);
    if (b.kind === 'brick' || b.kind === 'bomb') {
      const img = this.add.image(0, 0, ...this.brickFrame(b)).setScale(k);
      const tx = this.add
        .text(0, b.kind === 'bomb' ? 26 * k : 0, fmtBig(b.hp), {
          fontFamily: FONT,
          fontSize: `${b.kind === 'bomb' ? 26 : 36}px`,
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: INK,
          strokeThickness: 6,
        })
        .setOrigin(0.5);
      this.fitText(tx);
      const c2 = this.add.container(x, y, [img, tx]).setDepth(10);
      return { c: c2, img, tx };
    }
    const img = this.add.image(0, 0, IN_BASE.has(b.kind) ? DEF.atlas : MON, b.kind).setScale(k);
    const c2 = this.add.container(x, y, [img]).setDepth(9);
    if (b.kind === 'well') {
      // 井口慢慢转，旁边写还能吞几颗
      const tx = label(this, 0, 4, String(b.hp), { size: 28 });
      c2.add(tx);
      return { c: c2, img, tx };
    }
    const pulse = this.tweens.add({
      targets: img,
      scale: k * 1.12,
      duration: 600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    return { c: c2, img, pulse };
  }

  private brickFrame(b: Brick): [string, string] {
    if (b.kind === 'bomb') return [DEF.atlas, 'bomb'];
    const i = this.colorOf(b);
    return this.ch2 ? [CH2, `brick2_${i}`] : [DEF.atlas, `brick_${i}`];
  }

  /** 小怪、闹钟、钢板：各有各的样子和小动作。 */
  private makeMob(b: Brick, x: number, y: number, k: number): BrickView {
    const img = this.add.image(0, 0, MON, b.kind === 'mob' ? `m_${b.mob}` : b.kind).setScale(k);
    const c = this.add.container(x, y, [img]).setDepth(11);
    if (b.kind === 'steel') return { c, img };
    const tx = label(this, 0, this.cs * 0.33, fmtBig(b.hp), { size: 29, strokeThickness: 7 });
    const badge = timerBadge(this, this.cs * 0.36, -this.cs * 0.36, 15);
    c.add([tx, badge]);
    this.fitText(tx);
    const v: BrickView = { c, img, tx, badge };
    const idle: Record<string, object> = {
      walker: { angle: { from: -4, to: 4 }, duration: 260 },
      hopper: { scaleY: k * 0.9, y: 4, duration: 420 },
      ghost: { y: -5, duration: 900 },
      splitter: { scaleX: k * 1.06, scaleY: k * 0.95, duration: 480 },
      splitlet: { scaleX: k * 1.07, scaleY: k * 0.94, duration: 380 },
      spawner: { angle: { from: -3, to: 5 }, duration: 520 },
      healer: { scale: k * 1.05, duration: 620 },
      alarm: { angle: { from: -5, to: 5 }, duration: 90, repeatDelay: 700 },
    };
    v.pulse = this.tweens.add({
      targets: img,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
      delay: Math.random() * 400,
      ...(idle[b.mob ?? b.kind] ?? { scaleY: k * 1.04, duration: 640 }),
    });
    this.tuneMob(b, v);
    return v;
  }

  /** 预告（还有几步行动、朝哪边走、是不是透明）跟着逻辑走。 */
  private tuneMob(b: Brick, v: BrickView) {
    v.badge?.set(b.timer);
    if (b.mob === 'walker') v.img.setFlipX(b.dir === -1);
    if (b.mob === 'ghost') v.c.setAlpha(b.phased ? 0.38 : 1);
    if (v.tx && b.kind !== 'brick' && b.kind !== 'bomb') {
      v.tx.setText(b.kind === 'well' ? String(b.hp) : fmtBig(b.hp));
      this.fitText(v.tx);
    }
  }

  private fitText(tx: Phaser.GameObjects.Text) {
    tx.setScale(1);
    const max = this.cs - 18;
    if (tx.width > max) tx.setScale(max / tx.width);
  }

  /** 让画面上的砖和逻辑一致；drop=true 时整面墙往下滑一格的动画。 */
  private syncBricks(drop: boolean) {
    const alive = new Set<number>();
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const b = this.f.grid[r]![c];
        if (!b || b.kind === 'boss') continue;
        alive.add(b.id);
        let v = this.views.get(b.id);
        const x = this.px(c + 0.5);
        const y = this.py(r + 0.5);
        if (!v) {
          v = this.makeView(b, r, c);
          this.views.set(b.id, v);
          if (drop) {
            v.c.setY(y - this.cs).setAlpha(0);
            this.tweens.add({
              targets: v.c,
              y,
              alpha: b.phased ? 0.38 : 1,
              duration: 260,
              ease: 'Quad.Out',
            });
          } else if (this.f.state !== 'aim' || this.f.turn > 0)
            this.tweens.add({
              targets: v.c,
              scale: { from: 0.2, to: 1 },
              duration: 240,
              ease: 'Back.Out',
            });
        } else if (v.badge || b.kind === 'well') this.tuneMob(b, v);
        if ((v.c.y !== y && !this.tweens.isTweening(v.c)) || v.c.x !== x) {
          this.tweens.add({ targets: v.c, x, y, duration: 260, ease: 'Quad.Out' });
        }
      }
    for (const [id, v] of this.views) {
      if (alive.has(id)) continue;
      v.pulse?.stop();
      this.tweens.add({
        targets: v.c,
        scale: 0,
        alpha: 0,
        duration: 200,
        onComplete: () => v.c.destroy(),
      });
      this.views.delete(id);
    }
  }

  private refreshBrick(r: number, c: number) {
    const b = this.f.grid[r]?.[c];
    if (!b) return;
    const v = this.views.get(b.id);
    if (!v?.tx) return;
    v.tx.setText(fmtBig(b.hp));
    this.fitText(v.tx);
    if (b.kind === 'brick') v.img.setFrame(this.brickFrame(b)[1]);
    v.img.setTintFill(0xffffff);
    this.time.delayedCall(40, () => v.img.clearTint());
  }

  // ───────────────────────── HUD

  private buildHud() {
    const { width: W, height: H } = this.scale;
    // 好友比分：顶部一行给比分条（计时、对手分数、离开），不能暂停、不用 Sun 道具
    if (!this.race) {
      const open = bindPause(this, {
        home: 'Menu',
        restart: () =>
          this.scene.restart(this.endless ? { endless: true } : { stage: this.stageN }),
      });
      iconButton(this, 56, 58, 'btn_pause', open, 72);
      sunPill(this, W - 236, 58);
      label(
        this,
        110,
        58,
        this.endless ? t('td.endless') : t('td.stage', { n: num(this.stageN) }),
        { size: 32, color: '#FFF4DC' },
      ).setOrigin(0, 0.5);
    }
    const y = 138;
    this.rowsText = label(this, 30, y, '', { size: 28, color: '#FFC93C' }).setOrigin(0, 0.5);
    this.scoreText = label(this, W - 30, y, '', { size: 28, color: '#FFFFFF' }).setOrigin(1, 0.5);
    this.ballsText = label(this, W / 2, y, '', { size: 28, color: '#7FD1F2' });
    if (this.f.boss) {
      const b = this.f.boss;
      this.rowsText.setVisible(false);
      this.scoreText.setVisible(false);
      this.ballsText.setPosition(W - 24, y).setOrigin(1, 0.5);
      this.bossHud = bossBar(this, 28, y + 2, W - 210, this.bossName(b), { hp: b.hp, max: b.max });
    }

    const barY = Math.min(H - 62, this.py(ROWS) + 120);
    if (sdkReady() && !this.race)
      this.jarChip = itemChip(
        this,
        66,
        barY - 20,
        'extra_moves',
        undefined,
        () => void this.buyJar(),
        78,
      );
    // 攒着的道具：只摆这一关会掉的
    const kinds = new Set<Kind>(this.endless ? [] : itemsAt(this.stageN));
    const items = ITEMS.filter((it) => kinds.has(it.kind));
    if (items.length)
      this.bar = powerBar(this, {
        x: 122 + (items.length * 90) / 2,
        y: barY - 14,
        size: 80,
        items,
        count: (k) => this.f.stock[k],
        enabled: () => this.f.state === 'aim' && !this.ended && !this.card,
        active: (k) => k !== 'blast' && this.f.fx[k],
        onPick: (k) => this.pickItem(k),
      });
    // 收回弹珠：飞太久时点一下立刻结束这一回合
    const rb = this.add.graphics();
    rb.fillStyle(0x1d2b53, 0.9).fillRoundedRect(-78, -34, 156, 68, 24);
    rb.lineStyle(4, 0xffffff, 0.6).strokeRoundedRect(-78, -34, 156, 68, 24);
    const rt = label(this, 0, 0, t('kancha.recall'), { size: 28, color: '#FFFFFF', maxWidth: 136 });
    this.recallBtn = this.add
      .container(W - 94, barY - 14, [rb, rt])
      .setSize(156, 68)
      .setDepth(500)
      .setVisible(false);
    this.recallBtn.setInteractive({ useHandCursor: true });
    this.recallBtn.on('pointerup', () => {
      Sfx.play('ui_click');
      this.f.recall();
    });
    this.refreshHud();
  }

  private refreshHud() {
    this.rowsText.setText(
      this.endless
        ? `${t('kancha.turn')} ${num(this.f.turn + 1)}`
        : t('kancha.rowsLeft', { n: this.f.rowsLeft() }),
    );
    this.scoreText.setText(`${t('common.score')}: ${fmtBig(this.f.score)}`);
    this.race?.report(this.f.score);
    this.ballsText.setText(
      `● ${num(this.f.ballCount)}${this.f.power > 1 ? `  ⚡${num(this.f.power)}` : ''}`,
    );
    this.countText.setText(`×${num(this.f.ballCount)}`);
    this.jarChip?.setEnabled(this.jars < MAX_JARS && this.f.state === 'aim');
    this.bar?.refresh();
    this.refreshBoss();
    this.sling.setTint(this.f.fx.fire ? 0xff9a5c : this.f.fx.pierce ? 0x9affc0 : 0xffffff);
    const low = this.f.lowestRow();
    const on = low >= ROWS - 3;
    if (on !== this.dangerOn) {
      this.dangerOn = on;
      this.tweens.killTweensOf(this.danger);
      if (on) {
        Sfx.play('danger');
        this.danger.setFillStyle(0xff2e4e, 0.35).setAlpha(0.2);
        this.tweens.add({ targets: this.danger, alpha: 1, duration: 450, yoyo: true, repeat: -1 });
      } else this.danger.setAlpha(0);
    }
  }

  // ───────────────────────── 瞄准

  private bindInput() {
    const angleTo = (p: Phaser.Input.Pointer) => {
      const lx = this.px(this.f.launchX);
      const ly = this.py(ROWS);
      return Math.atan2(ly - p.y, p.x - lx);
    };
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.card) return;
      if (this.targeting) return this.drawTarget(p);
      if (this.f.state !== 'aim' || this.ended || p.y > this.py(ROWS) + 20 || p.y < this.fy0 - 40)
        return;
      this.aiming = true;
      this.demoHand?.setVisible(false);
      this.aimAngle = clampAngle(angleTo(p));
      this.drawAim();
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.targeting) {
        if (p.isDown) this.drawTarget(p);
        return;
      }
      if (!this.aiming) return;
      this.aimAngle = clampAngle(angleTo(p));
      this.drawAim();
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (this.targeting) return this.dropBlast(p);
      if (!this.aiming) return;
      this.aiming = false;
      this.aimG.clear();
      this.demoHand?.setVisible(true); // 取消了：示范接着放；发射了会在 shoot 里收掉
      // 手指拖回发射线以下 = 取消
      if (p.y > this.py(ROWS - 0.3)) return;
      this.shoot(clampAngle(angleTo(p)));
    });
  }

  // ───────────────────────── 攒着的道具

  private pickItem(k: ItemKind) {
    if (this.f.state !== 'aim' || this.ended) return;
    if (k === 'blast') {
      this.setTargeting(!this.targeting);
      return;
    }
    this.setTargeting(false);
    this.runItem(k);
  }

  private setTargeting(on: boolean) {
    this.targeting = on;
    this.aiming = false;
    this.aimG.clear();
    this.bar?.select(on ? 'blast' : null);
    if (on) toast(this, t('kan.m.pickSpot'), 2200);
  }

  private cellAt(p: Phaser.Input.Pointer): [number, number] | null {
    const c = Math.floor((p.x - this.fx0) / this.cs);
    const r = Math.floor((p.y - this.fy0) / this.cs);
    return c < 0 || c >= COLS || r < 0 || r > ROWS - 2 ? null : [r, c];
  }

  private drawTarget(p: Phaser.Input.Pointer) {
    this.aimG.clear();
    const at = this.cellAt(p);
    if (!at) return;
    const r0 = Math.max(0, at[0] - 1);
    const c0 = Math.max(0, at[1] - 1);
    const w = (Math.min(COLS, at[1] + 2) - c0) * this.cs;
    const h = (Math.min(ROWS - 1, at[0] + 2) - r0) * this.cs;
    this.aimG
      .fillStyle(0xff5e3a, 0.35)
      .fillRoundedRect(this.px(c0), this.py(r0), w, h, 18)
      .lineStyle(5, 0xffe14d, 1)
      .strokeRoundedRect(this.px(c0), this.py(r0), w, h, 18);
  }

  private dropBlast(p: Phaser.Input.Pointer) {
    const at = this.cellAt(p);
    // 点道具按钮本身的那一下抬手不算；点到场外就取消
    if (!at) {
      if (p.y < this.py(ROWS) + 20) this.setTargeting(false);
      this.aimG.clear();
      return;
    }
    this.setTargeting(false);
    this.runItem('blast', at[0], at[1]);
  }

  private runItem(k: ItemKind, r?: number, c?: number) {
    const ev = this.f.useItem(k, r, c);
    if (!ev) return;
    Sfx.play('use');
    this.bar?.used(k);
    if (k !== 'blast') {
      const color = { fire: 0xff8a2c, pierce: 0x7bf2a8, freeze: 0x7fd1f2 }[k];
      const ring = this.add
        .image(this.sling.x, this.sling.y - 40, 'fx-ring')
        .setDepth(60)
        .setTint(color)
        .setScale(2.6);
      this.tweens.add({
        targets: ring,
        scale: 0.3,
        duration: 320,
        ease: 'Cubic.In',
        onComplete: () => ring.destroy(),
      });
    }
    for (const e of ev) this.onEvent(e);
    this.refreshHud();
  }

  private drawAim() {
    const pts = this.f.aimPath(this.aimAngle, 1);
    this.aimG.clear();
    let left = 0;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1]!;
      const [x1, y1] = pts[i]!;
      const len = Math.hypot(x1 - x0, y1 - y0);
      for (let d = left; d < len; d += 0.32) {
        const k = d / len;
        const fade = i === 1 ? 1 : 0.55;
        this.aimG
          .fillStyle(0xffffff, fade)
          .fillCircle(this.px(x0 + (x1 - x0) * k), this.py(y0 + (y1 - y0) * k), 6);
      }
      left = 0;
    }
    const [ex, ey] = pts[pts.length - 1]!;
    this.aimG.lineStyle(4, 0xffffff, 0.8).strokeCircle(this.px(ex), this.py(ey), this.cs * 0.17);
    this.sling.setAngle(90 - Phaser.Math.RadToDeg(this.aimAngle));
  }

  private shoot(a: number) {
    if (!this.f.shoot(a)) return;
    this.takeOver();
    if (++shots === REAL_SHOTS && !this.race) SunSDK.reportStep('real');
    this.flyTime = 0;
    this.speed = 1;
    this.acc = 0;
    this.sling.setAngle(90 - Phaser.Math.RadToDeg(a));
    this.tweens.add({ targets: this.sling, scaleY: 0.5, duration: 70, yoyo: true });
    this.refreshHud();
  }

  /** 自动开局的示范：手指左右移，瞄准线跟着走，不发射。 */
  private sweep() {
    this.aimAngle = Math.PI / 2 + Math.sin(this.time.now / 700) * 0.7;
    this.drawAim();
    const r = this.cs * 2.6;
    this.demoHand?.setPosition(
      this.sling.x + Math.cos(this.aimAngle) * r,
      this.py(ROWS) - Math.sin(this.aimAngle) * r,
    );
  }

  /** 玩家第一次真的动手：收起示范，从现在起才算开了一局（向大厅报开局、扣开局费）。 */
  private takeOver() {
    if (!this.demo) return;
    this.demo = false;
    this.demoHand?.destroy();
    this.demoHand = undefined;
    payEntry(this, { level: this.stageN, live: true });
  }

  // ───────────────────────── 每帧

  override update(_t: number, delta: number) {
    if (this.demo && this.f && !this.aiming) this.sweep();
    if (!this.f || this.f.state !== 'fly') return;
    const dt = Math.min(0.1, delta / 1000);
    this.flyTime += dt;
    this.speed = 1 + FAST_AFTER.filter((s) => this.flyTime > s).length;
    this.recallBtn.setVisible(this.flyTime > 2);
    this.acc += dt * this.speed;
    let steps = 0;
    let hits = 0;
    while (this.acc >= DT && steps < 400) {
      this.acc -= DT;
      steps++;
      for (const e of this.f.step()) {
        if (e.t === 'hit') hits++;
        this.onEvent(e);
      }
      if (this.f.state !== 'fly') break;
    }
    if (hits)
      Sfx.play('hit', { rate: 0.9 + Math.random() * 0.3, volume: Math.min(1, 0.4 + hits * 0.1) });
    this.drawBalls();
    if (this.f.state === 'fly')
      this.countText.setText(`×${num(this.f.balls.filter((b) => b.live).length)}`);
  }

  private drawBalls() {
    const live = this.f.balls;
    const k = (this.cs * 0.34) / 40;
    while (this.marbles.length < live.length)
      this.marbles.push(
        this.add
          .image(0, 0, this.ch2 ? CH2 : DEF.atlas, `marble${this.ch2 ? 2 : ''}_${this.skin}`)
          .setScale(k)
          .setDepth(30),
      );
    const { fire, pierce } = this.f.fx;
    this.marbles.forEach((m, i) => {
      m.setTint(fire ? 0xffa25c : pierce ? 0xa8ffc8 : 0xffffff);
      m.setScale(fire ? k * 1.25 : k);
      const b = live[i];
      if (!b || !b.live) return m.setVisible(false);
      m.setVisible(true).setPosition(this.px(b.x), this.py(b.y));
    });
  }

  private onEvent(e: Ev) {
    switch (e.t) {
      case 'hit':
        this.refreshBrick(e.r, e.c);
        break;
      case 'break': {
        const x = this.px(e.c + 0.5);
        const y = this.py(e.r + 0.5);
        Sfx.play('break', { rate: 0.9 + Math.random() * 0.25 });
        burst(
          this,
          x,
          y,
          DEF.atlas,
          8,
          {
            speed: { min: 120, max: 360 },
            rotate: { min: 0, max: 360 },
            tint: [0xffffff, 0xffc93c],
          },
          420,
          'chip',
        );
        if (e.kind === 'mob') {
          Sfx.play('squeak', { rate: 0.9 + Math.random() * 0.3 });
          this.puff(x, y);
        }
        floatText(this, x, y, e.kind === 'mob' ? '+20' : '+10', { size: 26, color: '#FFC93C' });
        this.syncBricks(false);
        break;
      }
      case 'boom': {
        const x = this.px(e.c + 0.5);
        const y = this.py(e.r + 0.5);
        Sfx.play('boom');
        vibrate(40);
        const ring = this.add.image(x, y, 'fx-ring').setDepth(60).setTint(0xffc93c).setScale(0.4);
        this.tweens.add({
          targets: ring,
          scale: 3.4,
          alpha: 0,
          duration: 380,
          onComplete: () => ring.destroy(),
        });
        burst(
          this,
          x,
          y,
          'fx-star',
          18,
          { tint: [0xff5e3a, 0xffc93c, 0xffffff], speed: { min: 200, max: 520 } },
          500,
        );
        this.cameras.main.shake(180, 0.006);
        break;
      }
      case 'zap': {
        Sfx.play('zap', { volume: 0.7 });
        const horiz = e.kind === 'rowz';
        const bolt = this.add
          .image(
            horiz ? this.px(COLS / 2) : this.px(e.c + 0.5),
            horiz ? this.py(e.r + 0.5) : this.py(ROWS / 2),
            DEF.atlas,
            'bolt_h',
          )
          .setDepth(55)
          .setAngle(horiz ? 0 : 90);
        bolt.setScale((this.cs * (horiz ? COLS : ROWS)) / 128, 1.4);
        this.tweens.add({
          targets: bolt,
          alpha: 0,
          scaleY: 0.2,
          duration: 260,
          onComplete: () => bolt.destroy(),
        });
        break;
      }
      case 'plus': {
        const x = this.px(e.c + 0.5);
        const y = this.py(e.r + 0.5);
        Sfx.play('plus');
        floatText(this, x, y - 20, '+1', { size: 40, color: '#7FD1F2' });
        this.syncBricks(false);
        break;
      }
      case 'land':
        if (e.first) {
          const x = this.px(Math.max(0.5, Math.min(COLS - 0.5, e.x)));
          this.tweens.add({ targets: [this.sling], x, duration: 200, ease: 'Quad.Out' });
          this.placeCount(x);
        }
        if (Math.random() < 0.35)
          Sfx.play('land', { rate: 0.9 + Math.random() * 0.3, volume: 0.6 });
        break;
      case 'turnEnd':
        this.endTurn();
        break;
      case 'block':
        this.spark(e.r, e.c);
        break;
      case 'pickup':
        this.syncBricks(false);
        this.bar?.flyIn(e.kind as ItemKind, this.px(e.c + 0.5), this.py(e.r + 0.5));
        break;
      case 'blast': {
        const x = this.px(e.c + 0.5);
        const y = this.py(e.r + 0.5);
        Sfx.play('boom');
        vibrate([50, 30, 80]);
        this.cameras.main.shake(260, 0.012);
        const ring = this.add.image(x, y, 'fx-ring').setDepth(60).setTint(0xff8a2c).setScale(0.5);
        this.tweens.add({
          targets: ring,
          scale: 5,
          alpha: 0,
          duration: 460,
          onComplete: () => ring.destroy(),
        });
        burst(this, x, y, 'fx-star', 30, {
          tint: [0xff5e3a, 0xffc93c, 0xffffff],
          speed: { min: 220, max: 640 },
        });
        break;
      }
      case 'swallow': {
        Sfx.play('gulp', { volume: 0.6 });
        const b = this.f.grid[e.r]?.[e.c];
        const v = b && this.views.get(b.id);
        if (b && v) this.tuneMob(b, v);
        break;
      }
      case 'wellClose':
      case 'split':
      case 'drop':
        this.syncBricks(false);
        break;
      case 'crumble':
        burst(this, this.px(e.c + 0.5), this.py(e.r + 0.5), 'fx-star', 7, {
          tint: [0xc9d6e8, 0x8d9bb0],
        });
        break;
      case 'frozen': {
        const fw = this.cs * COLS;
        const ice = this.add
          .rectangle(this.fx0 + fw / 2, this.py(ROWS / 2), fw, this.cs * ROWS, 0x9fe8ff, 0.45)
          .setDepth(45);
        this.tweens.add({ targets: ice, alpha: 0, duration: 900, onComplete: () => ice.destroy() });
        toast(this, t('kan.m.frozen'), 1400);
        break;
      }
      case 'alarmRing':
        Sfx.play('alarm');
        this.cameras.main.shake(260, 0.007);
        toast(this, t('kan.m.alarm'), 1700);
        break;
      case 'heal':
        for (const [r, c] of e.cells)
          floatText(this, this.px(c + 0.5), this.py(r + 0.5), '+', { size: 40, color: '#7BF2A8' });
        break;
      case 'bossHit':
        this.onBossHit(e.blocked, e.r, e.c);
        break;
      case 'bossPhase':
        Sfx.play('roar');
        this.cameras.main.shake(300, 0.01);
        toast(this, t('mon.angry'), 1500);
        this.refreshBoss();
        this.bossHop();
        break;
      case 'bossAct':
        this.bossHop();
        if (e.act === 'rage') {
          Sfx.play('roar');
          toast(this, t('kan.m.raging'), 2200);
        } else if (e.act === 'heal')
          floatText(this, this.bossV!.c.x, this.bossV!.c.y, '+', { size: 70, color: '#7BF2A8' });
        // 扔出来、召出来的东西：从 Boss 身上飞到落点
        for (const [r, c] of e.cells) {
          const from = this.bossV!.c;
          const dot = this.add.image(from.x, from.y, 'fx-star').setDepth(58).setTint(0xffe14d);
          this.tweens.add({
            targets: dot,
            x: this.px(c + 0.5),
            y: this.py(r + 0.5),
            angle: 360,
            duration: 280,
            onComplete: () => dot.destroy(),
          });
        }
        break;
      case 'bossMove': {
        const b = this.f.boss!;
        const { x, y } = this.bossAt({ ...b, r: e.r, c: e.c });
        const v = this.bossV!;
        if (e.teleport) {
          this.puff(v.c.x, v.c.y, 1.8);
          v.c.setPosition(x, y).setScale(0);
          this.tweens.add({ targets: v.c, scale: 1, duration: 340, ease: 'Back.Out' });
          this.puff(x, y, 1.8);
        } else {
          this.tweens.add({ targets: v.c, x, y, duration: 300, ease: 'Quad.InOut' });
          this.tweens.add({
            targets: v.img,
            angle: (e.c - e.fc) * 360,
            duration: 300,
            onComplete: () => v.img.setAngle(0),
          });
        }
        break;
      }
      default:
        break;
    }
  }

  private puff(x: number, y: number, k = 1) {
    burst(this, x, y, 'fx-dust', Math.round(8 * k), {
      speed: { min: 60, max: 220 * k },
      scale: { start: 1.1 * k, end: 0 },
      tint: [0xffffff, 0xd8c8ff],
    });
  }

  /** 打在盾、钢板上：火花 + 叮一声（限频，几十颗弹珠一起打也不吵）。 */
  private spark(r: number, c: number) {
    if (this.time.now - this.lastBlock < 90) return;
    this.lastBlock = this.time.now;
    Sfx.play('block', { rate: 0.9 + Math.random() * 0.3, volume: 0.5 });
    burst(this, this.px(c + 0.5), this.py(r + 0.95), 'fx-star', 4, {
      tint: [0xdffcff, 0xffffff],
      speed: { min: 80, max: 240 },
    });
  }

  private onBossHit(blocked: boolean, r: number, c: number) {
    const v = this.bossV;
    const b = this.f.boss;
    if (!v || !b) return;
    if (blocked) return this.spark(r, c);
    if (this.time.now - this.lastBlock > 70) {
      this.lastBlock = this.time.now;
      Sfx.play('bosshit', { rate: 0.9 + Math.random() * 0.25, volume: 0.6 });
      v.img.setTintFill(0xffffff);
      this.time.delayedCall(45, () => v.img.clearTint());
      this.refreshBoss();
    }
  }

  private endTurn() {
    this.marbles.forEach((m) => m.setVisible(false));
    this.recallBtn.setVisible(false);
    if (this.f.state !== 'won') Sfx.play('drop', { volume: 0.6 });
    this.syncBricks(true);
    this.time.delayedCall(10, () => {
      this.placeSling();
      this.refreshHud();
      if (this.f.state === 'won') this.win();
      else if (this.f.state === 'lost') this.lose();
    });
  }

  // ───────────────────────── 结束、道具

  private win() {
    this.ended = true;
    if (this.bossV) {
      this.bossV.guard.setVisible(false);
      this.bossV.next.setVisible(false);
      this.refreshBoss();
      bossDown(this, this.bossV.c, this.cs, () => {
        if (this.stageN === MAX_STAGE) toast(this, t('mon.champion'), 4000);
        this.finish();
      });
      return;
    }
    Sfx.play('star');
    this.cameras.main.flash(220, 255, 240, 180);
    this.time.delayedCall(600, () => this.finish());
  }

  private lose() {
    this.ended = true;
    this.cameras.main.shake(300, 0.01);
    vibrate([40, 60, 40]);
    if (this.race) {
      this.race.finish(this.f.finalScore());
      return;
    }
    this.time.delayedCall(600, () => {
      if (sdkReady() && this.revives < MAX_REVIVES)
        showRevive(this, {
          title: t('kancha.lost'),
          body: t('kancha.reviveBody'),
          level: this.revives + 1,
          onRevive: () => this.doRevive(),
          onGiveUp: () => this.finish(),
        });
      else this.finish();
    });
  }

  private doRevive() {
    this.revives++;
    const cleared = this.f.revive();
    for (const [r, c] of cleared) {
      const x = this.px(c + 0.5);
      const y = this.py(r + 0.5);
      burst(
        this,
        x,
        y,
        'fx-star',
        5,
        { tint: [0xffc93c, 0xffffff], speed: { min: 100, max: 300 } },
        400,
      );
    }
    Sfx.play('boom');
    this.cameras.main.flash(200, 255, 230, 160);
    this.syncBricks(false);
    this.ended = false;
    this.refreshHud();
  }

  private async buyJar() {
    if (this.jars >= MAX_JARS || this.f.state !== 'aim' || this.ended || this.card) return;
    this.takeOver();
    this.aimG.clear();
    const r = await spend('extra_moves');
    if (r !== 'ok') {
      if (r === 'error') toast(this, spendError());
      return;
    }
    Sfx.play('sun_spend');
    this.jars++;
    this.f.addBalls(JAR_BALLS);
    const jar = this.add
      .image(this.sling.x, this.sling.y - 120, DEF.atlas, 'jar')
      .setDepth(700)
      .setScale(0);
    this.tweens.add({
      targets: jar,
      scale: 1.5,
      duration: 260,
      ease: 'Back.Out',
      yoyo: true,
      hold: 300,
      onComplete: () => jar.destroy(),
    });
    floatText(this, this.sling.x, this.sling.y - 60, `+${JAR_BALLS}`, {
      size: 44,
      color: '#7FD1F2',
    });
    this.refreshHud();
  }

  private finish() {
    this.ended = true;
    const won = this.f.state === 'won';
    if (this.endless && this.f.score > loadProgress('kancha', MAX_STAGE).best)
      toast(this, t('common.new_best'));
    showResult(this, {
      gameId: DEF.gameId,
      stage: this.stageN,
      endless: this.endless,
      won,
      stars: this.f.stars(),
      score: this.f.finalScore(),
      maxStage: MAX_STAGE,
      reason: won ? undefined : t('kancha.lost'),
    });
  }
}
