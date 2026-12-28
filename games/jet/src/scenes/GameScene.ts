import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, fadeIn, floatText, FONT, INK } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { adsOn, canGet, payEntry, sdkReady, spend, spendError } from '../../../_kit/src/sdk';
import { loadProgress, showResult, showRevive } from '../../../_kit/src/stageui';
import { fmtBig, mixSeed } from '../../../_kit/src/td';
import { iconButton, itemChip, label, sunPill, toast } from '../../../_kit/src/ui';
import {
  BOSSES,
  DT,
  H,
  MAX_BOMBS,
  MAX_HP,
  W,
  World,
  type Ev,
  type EnemyKind,
  type PickupKind,
} from '../logic/world';
import { makeEndless, makeStage, tune } from '../logic/stage';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { DEF } from '../def';

const A = DEF.atlas;
const MAX_REVIVES = 2;
/** 每局最多买几次 +2 烟花筒。 */
const MAX_CRATES = 3;
/** 看广告换道具：前 10 关难度不动，之后敌机血量乘这个数 */
const AD_EASY_STAGES = 10;
const AD_HP = 1.15;
const CRATE_BOMBS = 2;
/** 手指拖动 → 飞机移动的倍数（略大于 1，手指不用挪太远）。 */
const DRAG_GAIN = 1.25;
const BOSS_BAR_W = 380;

/** 敌人图的“画面半径”：图宽的这个比例对应逻辑半径 r。 */
const ART_R: Record<Exclude<EnemyKind, 'boss'>, number> = {
  puff: 30,
  zig: 30,
  gunner: 40,
  diver: 34,
  spinner: 44,
  tank: 66,
  mine: 30,
  carrier: 72,
};
const EB_ART_R = { small: 10, round: 15, big: 23 } as const;
const PICK_FRAME: Record<PickupKind, string> = {
  p: 'k_p',
  w_spark: 'k_w_spark',
  w_chakri: 'k_w_chakri',
  w_rocket: 'k_w_rocket',
  gem: 'gem',
  heart: 'k_heart',
  bomb: 'k_bomb',
};

type Img = Phaser.GameObjects.Image;

/** 按 id 同步精灵的小池子：逻辑里消失的对象自动回收。 */
class SpritePool {
  private live = new Map<number, Img>();
  private free: Img[] = [];
  private seen = new Set<number>();
  constructor(
    private scene: Phaser.Scene,
    private depth: number,
  ) {}
  begin() {
    this.seen.clear();
  }
  get(id: number, frame: string): [Img, boolean] {
    this.seen.add(id);
    let im = this.live.get(id);
    if (im) return [im, false];
    im = this.free.pop() ?? this.scene.add.image(0, 0, A, frame).setDepth(this.depth);
    im.setFrame(frame).setVisible(true).setAlpha(1).setAngle(0).clearTint();
    this.live.set(id, im);
    return [im, true];
  }
  peek(id: number) {
    return this.live.get(id);
  }
  end(onRemove?: (id: number, im: Img) => void) {
    for (const [id, im] of this.live) {
      if (this.seen.has(id)) continue;
      this.live.delete(id);
      onRemove?.(id, im);
      im.setVisible(false);
      this.free.push(im);
    }
  }
}

/** Jugaad Jet 对局：拖动飞行、自动射击、Boss 战、Sun 道具。 */
/** 四个时段天空最底下的颜色（长屏手机底部的雾用） */
const HAZE = [0xf0caab, 0xa9d0e7, 0xd0745e, 0x283a7a];

export class GameScene extends Phaser.Scene {
  private w!: World;
  private stageN = 1;
  private endless = false;
  /** 好友限时比分：大家打同一个种子的无尽模式 */
  private party = false;
  private race: RaceCtl | null = null;
  private acc = 0;
  private ended = false;
  private frozen = false;
  private revives = 0;
  private crates = 0;
  private target: { x: number; y: number } | null = null;
  private drag: { px: number; py: number; sx: number; sy: number } | null = null;

  private ship!: Phaser.GameObjects.Container;
  private shipImg!: Img;
  private flames: Img[] = [];
  private pods: Img[] = [];
  private shield!: Img;
  private clouds: Phaser.GameObjects.TileSprite[] = [];

  private enemies!: SpritePool;
  private bullets!: SpritePool;
  private ebullets!: SpritePool;
  private pickups!: SpritePool;
  private beams!: SpritePool;
  private glows = new Map<number, Img>();
  private flashAt = new Map<number, number>();
  private dmgAcc = 0;
  private dmgAt = 0;

  private hearts: Img[] = [];
  private scoreText!: Phaser.GameObjects.Text;
  private weaponText!: Phaser.GameObjects.Text;
  private bombBtn!: Phaser.GameObjects.Container;
  private bombCount!: Phaser.GameObjects.Text;
  private crateChip?: ReturnType<typeof itemChip>;
  private bossBar?: Phaser.GameObjects.Container;
  private bossFill?: Phaser.GameObjects.Rectangle;
  private shotSfx = 0;
  private lastWeapon = '';

  constructor() {
    super('Game');
  }

  init(data: { stage?: number; endless?: boolean; party?: boolean }) {
    this.party = !!data.party;
    this.race = null;
    this.endless = !!data.endless || this.party;
    this.stageN = Math.max(1, Math.floor(data.stage ?? 1));
    this.acc = 0;
    this.ended = false;
    this.frozen = false;
    this.revives = 0;
    this.crates = 0;
    this.target = null;
    this.drag = null;
    this.flames = [];
    this.pods = [];
    this.clouds = [];
    this.hearts = [];
    this.glows = new Map();
    this.flashAt = new Map();
    this.bossBar = undefined;
    this.lastWeapon = '';
  }

  create() {
    if (!this.party) payEntry(this, { level: this.stageN });
    fadeIn(this);
    if (this.party)
      this.race = startRace(this, {
        barY: 40,
        onStop: () => {
          this.ended = true;
          this.drag = null;
          this.target = null;
        },
      });
    const seed = this.race ? this.race.seed & 0xffffff : Date.now() & 0xffffff;
    // 看广告换道具开着时：每局送 1 个烟花箱，第 11 关起敌机血量 ×1.15。
    // 机器人演算（tools/adkit.ts 10 4 1.15）：带上送的烟花箱，一次通过率 会玩 94% / 新手 76%。
    tune.hp = adsOn() && !this.endless && this.stageN > AD_EASY_STAGES ? AD_HP : 1;
    this.w = this.endless
      ? new World(null, makeEndless(mixSeed(seed, 41)))
      : new World(makeStage(this.stageN));

    // 天空：每关换一个时段；两层云往下滚，营造往前飞的感觉
    const SH = this.scale.height;
    const sky = this.endless ? 3 : (this.stageN - 1) % 4;
    this.add
      .image(W / 2, 0, `bg_jet_${sky}`)
      .setOrigin(0.5, 0)
      .setDisplaySize(W, SH);
    // 长屏手机：对局场地还是 1280 高，天空铺到底。敌机和子弹飞出场地时被一层雾盖住，不会突然消失
    if (SH > H) {
      const haze = HAZE[sky]!;
      const g = this.add.graphics().setDepth(31);
      g.fillGradientStyle(haze, haze, haze, haze, 0, 0, 0.95, 0.95).fillRect(0, H - 60, W, 90);
      g.fillStyle(haze, 0.95).fillRect(0, H + 30, W, SH - H - 30);
    }
    for (let i = 0; i < 2; i++) {
      const c = this.add
        .tileSprite(0, 0, W, SH, `clouds_${i}`)
        .setOrigin(0)
        .setTileScale(2)
        .setDepth(1 + i * 0.5);
      if (sky === 3) c.setTint(0x8090c0);
      this.clouds.push(c);
    }

    this.enemies = new SpritePool(this, 10);
    this.pickups = new SpritePool(this, 14);
    this.bullets = new SpritePool(this, 16);
    this.beams = new SpritePool(this, 18);
    this.ebullets = new SpritePool(this, 30);

    this.buildShip();
    this.buildHud();
    this.bindInput();
    this.syncAll();
    if (this.stageN === 1 && !this.endless)
      this.time.delayedCall(400, () => toast(this, t('jet.tutorial'), 4200));
  }

  // ───────────────────────── 主角

  private buildShip() {
    this.flames = [-14, 14].map((dx) =>
      this.add.image(dx, 82, A, 'flame_0').setScale(0.55, 0.7).setOrigin(0.5, 0),
    );
    this.pods = [-50, 50, -34, 34].map((dx, i) =>
      this.add
        .image(dx, i < 2 ? 22 : 4, A, 'pod_spark')
        .setScale(0.8)
        .setVisible(false),
    );
    this.shipImg = this.add.image(0, 0, A, 'jet').setScale(0.82);
    this.shield = this.add.image(0, 4, A, 'shield').setScale(0.82).setVisible(false);
    this.ship = this.add
      .container(this.w.player.x, this.w.player.y, [
        ...this.flames,
        ...this.pods,
        this.shipImg,
        this.shield,
      ])
      .setDepth(20);
    this.tweens.add({
      targets: this.flames,
      scaleY: 0.95,
      duration: 70,
      yoyo: true,
      repeat: -1,
    });
    this.refreshPods();
  }

  private refreshPods() {
    const { type, level } = this.w.weapon;
    const key = `${type}${level}`;
    if (key === this.lastWeapon) return;
    this.lastWeapon = key;
    this.pods.forEach((p, i) => {
      p.setFrame(`pod_${type}`).setVisible(level >= (i < 2 ? 4 : 7));
    });
  }

  // ───────────────────────── HUD

  private buildHud() {
    // 好友比分：顶部一行给比分条，不能暂停、不用 Sun 道具
    if (!this.race) {
      const open = bindPause(this, {
        home: 'Menu',
        restart: () =>
          this.scene.restart(this.endless ? { endless: true } : { stage: this.stageN }),
      });
      iconButton(this, 56, 58, 'btn_pause', open, 72).setDepth(600);
      sunPill(this, W - 236, 58);
      label(
        this,
        110,
        44,
        this.endless ? t('td.endless') : t('td.stage', { n: num(this.stageN) }),
        { size: 30, color: '#FFF4DC' },
      )
        .setOrigin(0, 0.5)
        .setDepth(600);
    }
    for (let i = 0; i < MAX_HP; i++)
      this.hearts.push(
        this.add
          .image(130 + i * 44, 84, A, 'heart_ui')
          .setScale(0.8)
          .setDepth(600),
      );
    this.scoreText = label(this, W - 30, 124, '', { size: 30, color: '#FFFFFF' })
      .setOrigin(1, 0.5)
      .setDepth(600);
    this.weaponText = label(this, 30, 124, '', { size: 26, color: '#FFC93C' })
      .setOrigin(0, 0.5)
      .setDepth(600);

    // 烟花筒（炸弹）按钮：左下角
    const g = this.add.graphics();
    g.fillStyle(0x1d2b53, 0.78).fillCircle(0, 0, 54);
    g.lineStyle(5, 0xffffff, 0.7).strokeCircle(0, 0, 54);
    const icon = this.add.image(0, -4, A, 'anaar').setScale(1.2);
    this.bombCount = label(this, 34, 34, '', { size: 30, color: '#FFC93C' });
    this.bombBtn = this.add
      .container(78, this.scale.height - 92, [g, icon, this.bombCount])
      .setSize(116, 116)
      .setDepth(600);
    this.bombBtn.setInteractive({ useHandCursor: true });
    this.bombBtn.on('pointerdown', () => this.tapBomb());

    if (sdkReady() && !this.race)
      this.crateChip = itemChip(
        this,
        W - 78,
        this.scale.height - 100,
        'extra_moves',
        undefined,
        () => void this.buyCrate(),
        88,
      ).setDepth(600);
    this.refreshHud();
  }

  private refreshHud() {
    const w = this.w;
    this.hearts.forEach((h, i) => h.setFrame(i < w.player.hp ? 'heart_ui' : 'heart_empty'));
    this.scoreText.setText(`${t('common.score')}: ${fmtBig(w.score)}`);
    this.race?.report(w.score);
    this.weaponText.setText(
      `${t(`jet.w.${w.weapon.type}`)} ${w.weapon.level >= 8 ? 'MAX' : `Lv ${w.weapon.level}`}`,
    );
    this.bombCount.setText(`×${w.bombs}`);
    this.bombBtn.setAlpha(w.bombs > 0 ? 1 : 0.6);
    this.crateChip?.setEnabled(this.crates < MAX_CRATES && w.bombs < MAX_BOMBS);
    if (w.boss && this.bossFill)
      this.bossFill.width = BOSS_BAR_W * Math.max(0, w.boss.hp / w.boss.maxHp);
  }

  /** Boss 血条放在底部两个按钮中间，不挡住 Boss 本身。 */
  private showBossBar(mini: boolean, arche: keyof typeof BOSSES) {
    this.bossBar?.destroy();
    const bg = this.add.rectangle(0, 0, 392, 26, 0x1d2b53, 0.85).setStrokeStyle(4, 0xffffff, 0.8);
    this.bossFill = this.add
      .rectangle(-190, 0, BOSS_BAR_W, 14, mini ? 0xff9f1c : 0xff4e6a)
      .setOrigin(0, 0.5);
    const name = label(this, 0, -30, BOSSES[arche].name, { size: 26, color: '#FFFFFF' });
    this.bossBar = this.add
      .container(W / 2, this.scale.height - 52, [bg, this.bossFill, name])
      .setDepth(600);
    this.bossBar.setScale(0);
    this.tweens.add({ targets: this.bossBar, scale: 1, duration: 320, ease: 'Back.Out' });
  }

  // ───────────────────────── 输入：手指在哪都能拖，飞机按手指的位移走（不会被手指挡住）

  private bindInput() {
    this.input.on(
      'pointerdown',
      (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        if (over.length || this.ended) return;
        this.drag = { px: p.x, py: p.y, sx: this.w.player.x, sy: this.w.player.y };
      },
    );
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.drag || !p.isDown) return;
      this.target = {
        x: this.drag.sx + (p.x - this.drag.px) * DRAG_GAIN,
        y: this.drag.sy + (p.y - this.drag.py) * DRAG_GAIN,
      };
    });
    const up = () => {
      this.drag = null;
      this.target = null;
    };
    this.input.on('pointerup', up);
    this.input.on('pointerupoutside', up);
    // 电脑：方向键 / WASD，空格放烟花筒
    const keys = this.input.keyboard?.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE') as
      Record<string, Phaser.Input.Keyboard.Key> | undefined;
    if (keys) {
      keys.SPACE!.on('down', () => this.tapBomb());
      this.events.on('update', () => {
        const kx = +(keys.D!.isDown || keys.RIGHT!.isDown) - +(keys.A!.isDown || keys.LEFT!.isDown);
        const ky = +(keys.S!.isDown || keys.DOWN!.isDown) - +(keys.W!.isDown || keys.UP!.isDown);
        if ((kx || ky) && !this.drag)
          this.target = { x: this.w.player.x + kx * 40, y: this.w.player.y + ky * 40 };
        else if (!this.drag && this.target) this.target = null;
      });
    }
  }

  // ───────────────────────── 每帧

  override update(_t: number, delta: number) {
    const dtReal = Math.min(0.1, delta / 1000);
    for (let i = 0; i < this.clouds.length; i++)
      this.clouds[i]!.tilePositionY -= dtReal * (i ? 55 : 22);
    if (this.frozen || this.ended) return;
    this.acc += dtReal;
    let steps = 0;
    while (this.acc >= DT && steps < 6) {
      this.acc -= DT;
      steps++;
      for (const e of this.w.step(this.target)) this.onEvent(e);
      if (this.w.state !== 'play') break;
    }
    if (steps >= 6) this.acc = 0;
    this.syncAll();
  }

  private syncAll() {
    const w = this.w;
    const now = this.time.now;
    // 主角
    this.ship.setPosition(w.player.x, w.player.y);
    const inv = w.invuln;
    this.shield.setVisible(inv > 0.05);
    this.shipImg.setAlpha(inv > 0 && Math.floor(now / 80) % 2 ? 0.45 : 1);
    this.flames.forEach((f) => f.setFrame(Math.floor(now / 60) % 2 ? 'flame_0' : 'flame_1'));

    // 敌人
    this.enemies.begin();
    for (const e of w.enemies) {
      const boss = e.kind === 'boss' && w.boss?.id === e.id ? w.boss : null;
      const frame = boss ? `boss_${boss.arche}` : `e_${e.kind}`;
      const [im, fresh] = this.enemies.get(e.id, frame);
      const artR = boss ? 96 : ART_R[e.kind as Exclude<EnemyKind, 'boss'>];
      if (fresh) im.setScale((e.r * (boss ? 1.08 : 1.25)) / artR);
      im.setPosition(e.x, e.y);
      if (e.kind === 'diver') im.setRotation(e.angle - Math.PI / 2);
      else if (e.kind === 'spinner' || e.kind === 'mine') im.setRotation(e.age * 1.6);
      else if (boss?.arche === 'pankha') im.setRotation(e.age * (1 + boss.phase));
      else im.setRotation(Math.sin(e.age * 3) * 0.06);
      if (boss) im.setAlpha(e.shield ? 0.75 : 1);
      const fl = this.flashAt.get(e.id);
      if (fl && now - fl > 50) {
        im.clearTint();
        this.flashAt.delete(e.id);
      }
      // 带道具的敌人：脚下一个金色光圈
      if (e.carry) {
        let gl = this.glows.get(e.id);
        if (!gl) {
          gl = this.add.image(e.x, e.y, 'fx-ring').setTint(0xffc93c).setDepth(9).setAlpha(0.8);
          this.glows.set(e.id, gl);
        }
        gl.setPosition(e.x, e.y).setScale((e.r / 40) * (1.4 + Math.sin(now / 140) * 0.15));
      }
    }
    this.enemies.end((id) => {
      this.flashAt.delete(id);
      this.glows.get(id)?.destroy();
      this.glows.delete(id);
    });
    for (const [id, gl] of this.glows)
      if (!w.enemies.some((e) => e.id === id)) {
        gl.destroy();
        this.glows.delete(id);
      }

    // 玩家子弹
    this.bullets.begin();
    for (const b of w.bullets) {
      const frame =
        b.kind === 'spark'
          ? b.r > 7
            ? 'b_spark2'
            : 'b_spark'
          : b.kind === 'chakri'
            ? 'b_chakri'
            : b.kind === 'rocket'
              ? 'b_rocket'
              : 'b_stream';
      const [im, fresh] = this.bullets.get(b.id, frame);
      if (fresh) im.setScale(b.kind === 'spark' ? 0.9 : b.kind === 'chakri' ? b.r / 7.5 : 0.9);
      im.setPosition(b.x, b.y);
      if (b.kind === 'chakri') im.setRotation(now / 60);
      else im.setRotation(Math.atan2(b.vy, b.vx) + Math.PI / 2);
    }
    this.bullets.end();

    // 敌弹
    this.ebullets.begin();
    for (const b of w.ebullets) {
      const [im, fresh] = this.ebullets.get(b.id, `eb_${b.kind}`);
      if (fresh) {
        im.setScale((b.r * 1.25) / EB_ART_R[b.kind]);
        im.setAlpha(0);
        this.tweens.add({ targets: im, alpha: 1, duration: 90 });
      }
      im.setPosition(b.x, b.y);
    }
    this.ebullets.end();

    // 道具
    this.pickups.begin();
    for (const p of w.pickups) {
      const [im, fresh] = this.pickups.get(p.id, PICK_FRAME[p.kind]);
      if (fresh) im.setScale(p.kind === 'gem' ? 1 : 0.95);
      im.setPosition(p.x, p.y + Math.sin(now / 200 + p.id) * 4);
      if (p.kind === 'gem') im.setRotation(Math.sin(now / 300 + p.id) * 0.4);
    }
    this.pickups.end();

    // 光柱：预警时是虚线框，开了之后是红白光柱
    this.beams.begin();
    for (const b of w.beams) {
      const [im] = this.beams.get(b.id, b.on ? 'beam' : 'warn');
      im.setFrame(b.on ? 'beam' : 'warn');
      im.setOrigin(0.5, 0)
        .setPosition(b.x, b.y)
        .setDisplaySize(b.w * (b.on ? 1.15 : 1), this.scale.height - b.y);
      im.setAlpha(b.on ? 0.85 + Math.sin(now / 30) * 0.15 : 0.5 + Math.sin(now / 70) * 0.35);
    }
    this.beams.end();

    this.refreshPods();
    this.refreshHud();
  }

  // ───────────────────────── 事件 → 音效和特效

  private onEvent(e: Ev) {
    switch (e.t) {
      case 'hit': {
        const im = this.enemies.peek(e.id);
        if (im && !this.flashAt.has(e.id)) {
          // 小怪整只闪白；Boss 挨打频繁，只泛一点红，免得一直白屏
          if (this.w.boss?.id === e.id) im.setTint(0xffb0b8);
          else im.setTintFill(0xffffff);
          this.flashAt.set(e.id, this.time.now);
        }
        // 打 Boss 时冒伤害数字（攒一攒再冒，不刷屏）
        if (this.w.boss?.id === e.id) {
          this.dmgAcc += e.dmg;
          if (this.time.now - this.dmgAt > 260) {
            this.dmgAt = this.time.now;
            floatText(this, e.x + Phaser.Math.Between(-60, 60), e.y, fmtBig(this.dmgAcc), {
              size: 30,
              color: '#FFE14D',
              rise: 70,
              hold: 120,
            });
            this.dmgAcc = 0;
          }
        }
        if (Math.random() < 0.25) Sfx.play('hit', { volume: 0.4, rate: 0.9 + Math.random() * 0.3 });
        break;
      }
      case 'kill':
        this.explode(e.x, e.y, e.r, e.kind);
        if (e.score && e.kind !== 'boss')
          floatText(this, e.x, e.y, `+${e.score}`, {
            size: 24 + Math.min(16, e.r / 4),
            color: '#FFF4DC',
          });
        break;
      case 'shoot':
        if (++this.shotSfx % 2 === 0)
          Sfx.play('shoot', { volume: 0.25, rate: 0.95 + Math.random() * 0.1 });
        break;
      case 'pickup':
        if (e.kind === 'gem') Sfx.play('gem', { rate: 0.95 + Math.random() * 0.15 });
        else {
          Sfx.play('pickup');
          if (e.kind === 'heart')
            floatText(this, e.x, e.y - 30, '+❤', { size: 36, color: '#E84A7F' });
          if (e.kind === 'bomb')
            floatText(this, e.x, e.y - 30, '+1', { size: 36, color: '#b08cff' });
        }
        break;
      case 'weapon':
        if (e.up) {
          Sfx.play('power');
          floatText(
            this,
            this.w.player.x,
            this.w.player.y - 90,
            e.level >= 8 ? 'MAX POWER!' : t('jet.powerUp'),
            { size: 38, color: '#FFC93C' },
          );
          const ring = this.add
            .image(this.w.player.x, this.w.player.y, 'fx-ring')
            .setDepth(25)
            .setTint(0xffc93c)
            .setScale(0.4);
          this.tweens.add({
            targets: ring,
            scale: 2.2,
            alpha: 0,
            duration: 380,
            onComplete: () => ring.destroy(),
          });
        }
        break;
      case 'playerHit':
        Sfx.play('hurt');
        vibrate(80);
        this.cameras.main.shake(220, 0.012);
        this.cameras.main.flash(160, 255, 80, 100);
        this.shipImg.setFrame('jet_flash');
        this.time.delayedCall(90, () => this.shipImg.setFrame('jet'));
        burst(
          this,
          e.x,
          e.y,
          A,
          10,
          { speed: { min: 150, max: 380 }, rotate: { min: 0, max: 360 } },
          26,
          'chip',
        );
        break;
      case 'bomb':
        this.bombFx(e.x, e.y);
        break;
      case 'revive':
        Sfx.play('power');
        this.cameras.main.flash(260, 255, 240, 180);
        break;
      case 'dash':
        Sfx.play('dash', { volume: 0.6 });
        break;
      case 'bossIn': {
        Sfx.play('boss');
        this.showBossBar(e.mini, e.arche);
        this.cameras.main.shake(500, 0.006);
        break;
      }
      case 'bossPhase': {
        Sfx.play('warn', { volume: 0.6 });
        this.cameras.main.flash(180, 255, 120, 120);
        const im = this.enemies.peek(e.id);
        if (im)
          this.tweens.add({
            targets: im,
            scale: im.scale * 1.12,
            duration: 120,
            yoyo: true,
            repeat: 2,
          });
        break;
      }
      case 'bossDown':
        this.bossDown(e.x, e.y, e.mini);
        break;
      case 'beamWarn':
        Sfx.play('warn', { volume: 0.5 });
        break;
      case 'beam':
        Sfx.play('beam');
        this.cameras.main.shake(e.dur * 1000, 0.004);
        break;
      case 'waveText':
        this.banner(
          e.text === 'warning' ? t('jet.warning') : t('jet.wave', { n: num(e.n + 1) }),
          e.text === 'warning' ? '#FF4E6A' : '#FFC93C',
        );
        if (e.text === 'warning') Sfx.play('warn');
        break;
      case 'won':
        this.win();
        break;
      case 'lost':
        this.lose();
        break;
      default:
        break;
    }
  }

  private explode(x: number, y: number, r: number, kind: EnemyKind) {
    const big = r >= 50;
    Sfx.play(big ? 'boom' : 'pop', { rate: 0.9 + Math.random() * 0.25, volume: big ? 0.8 : 0.55 });
    burst(
      this,
      x,
      y,
      'fx-star',
      big ? 22 : 9,
      {
        tint: [0xffc93c, 0xff9f1c, 0xffffff],
        speed: { min: 100, max: big ? 520 : 320 },
        lifespan: 420,
      },
      40,
    );
    burst(
      this,
      x,
      y,
      A,
      big ? 10 : 5,
      {
        speed: { min: 40, max: 140 },
        scale: { start: big ? 1.6 : 0.9, end: 2.2 },
        alpha: { start: 0.8, end: 0 },
        lifespan: 700,
      },
      12,
      'smoke',
    );
    burst(
      this,
      x,
      y,
      A,
      big ? 10 : 4,
      { speed: { min: 160, max: 420 }, rotate: { min: 0, max: 360 } },
      41,
      'chip',
    );
    const ring = this.add
      .image(x, y, 'fx-ring')
      .setDepth(42)
      .setTint(0xfff4dc)
      .setScale(r / 80);
    this.tweens.add({
      targets: ring,
      scale: r / 22,
      alpha: 0,
      duration: 300,
      onComplete: () => ring.destroy(),
    });
    if (big || kind === 'boss') this.cameras.main.shake(160, 0.006);
  }

  private bombFx(x: number, y: number) {
    Sfx.play('bomb');
    vibrate([30, 40, 60]);
    this.cameras.main.flash(300, 255, 250, 220);
    this.cameras.main.shake(450, 0.012);
    const anaar = this.add
      .image(x, y - 40, A, 'anaar')
      .setDepth(700)
      .setScale(1.4);
    this.tweens.add({
      targets: anaar,
      y: y - 260,
      scale: 0.6,
      duration: 380,
      ease: 'Quad.Out',
      onComplete: () => anaar.destroy(),
    });
    for (let i = 0; i < 3; i++) {
      const ring = this.add
        .image(x, y - 260, 'fx-ring')
        .setDepth(700)
        .setTint([0xffc93c, 0xe84a7f, 0x7fd1f2][i]!)
        .setScale(0.2);
      this.tweens.add({
        targets: ring,
        scale: 14,
        alpha: 0,
        delay: 360 + i * 110,
        duration: 650,
        onComplete: () => ring.destroy(),
      });
    }
    this.time.delayedCall(380, () =>
      burst(
        this,
        x,
        y - 260,
        'fx-star',
        60,
        {
          tint: [0xffc93c, 0xe84a7f, 0x7fd1f2, 0x5bba47, 0xffffff],
          speed: { min: 300, max: 1100 },
          lifespan: 900,
        },
        700,
      ),
    );
  }

  private bossDown(x: number, y: number, mini: boolean) {
    Sfx.play('boom');
    vibrate([60, 40, 90]);
    for (let i = 0; i < (mini ? 4 : 8); i++)
      this.time.delayedCall(i * 110, () => {
        this.explode(
          x + Phaser.Math.Between(-90, 90),
          y + Phaser.Math.Between(-80, 80),
          60,
          'tank',
        );
      });
    this.cameras.main.flash(400, 255, 255, 230);
    this.tweens.add({
      targets: this.bossBar,
      alpha: 0,
      delay: 400,
      duration: 300,
      onComplete: () => {
        this.bossBar?.destroy();
        this.bossBar = undefined;
      },
    });
    this.banner(t('jet.bossDown'), '#FFC93C');
  }

  private banner(text: string, color: string) {
    const tx = this.add
      .text(W / 2, H * 0.4, text, {
        fontFamily: FONT,
        fontSize: '84px',
        fontStyle: 'bold',
        color,
        stroke: INK,
        strokeThickness: 14,
      })
      .setOrigin(0.5)
      .setDepth(750)
      .setScale(0);
    if (tx.width > W - 60) tx.setFontSize(Math.floor((84 * (W - 60)) / tx.width));
    this.tweens.add({ targets: tx, scale: 1, duration: 260, ease: 'Back.Out' });
    this.tweens.add({ targets: tx, alpha: 0.3, duration: 180, yoyo: true, repeat: 3, delay: 300 });
    this.tweens.add({
      targets: tx,
      alpha: 0,
      scale: 1.3,
      delay: 1700,
      duration: 300,
      onComplete: () => tx.destroy(),
    });
  }

  // ───────────────────────── 烟花筒、Sun 道具

  private tapBomb() {
    if (this.ended || this.frozen) return;
    if (this.w.bombs > 0) {
      this.w.useBomb();
      this.tweens.add({ targets: this.bombBtn, scale: 0.85, duration: 80, yoyo: true });
    } else if (sdkReady() && !this.race) void this.buyCrate();
    else toast(this, t('jet.noBombs'));
  }

  private async buyCrate() {
    if (this.crates >= MAX_CRATES || this.ended || this.frozen) return;
    // 等大厅确认扣费时把对局停住，免得玩家在弹窗后面被打
    this.frozen = true;
    const r = await spend('extra_moves');
    this.frozen = false;
    this.acc = 0;
    if (r !== 'ok') {
      if (r === 'error') toast(this, spendError('extra_moves'));
      return;
    }
    Sfx.play('sun_spend');
    this.crates++;
    this.w.addBombs(CRATE_BOMBS);
    const crate = this.add
      .image(this.bombBtn.x + 60, this.bombBtn.y - 140, A, 'crate')
      .setDepth(700)
      .setScale(0);
    this.tweens.add({
      targets: crate,
      scale: 1.5,
      duration: 260,
      ease: 'Back.Out',
      yoyo: true,
      hold: 300,
      onComplete: () => crate.destroy(),
    });
    floatText(this, this.bombBtn.x + 40, this.bombBtn.y - 80, `+${CRATE_BOMBS}`, {
      size: 44,
      color: '#b08cff',
    });
    this.refreshHud();
  }

  // ───────────────────────── 结束

  private win() {
    this.ended = true;
    this.drag = null;
    this.target = null;
    Sfx.play('star');
    this.tweens.add({ targets: this.ship, y: -200, duration: 900, delay: 300, ease: 'Quad.In' });
    this.time.delayedCall(1100, () => this.finish());
  }

  private lose() {
    this.ended = true;
    this.drag = null;
    this.target = null;
    this.explode(this.w.player.x, this.w.player.y, 60, 'tank');
    this.ship.setVisible(false);
    vibrate([40, 60, 40]);
    if (this.race) {
      this.race.finish(this.w.finalScore());
      return;
    }
    this.time.delayedCall(700, () => {
      if (sdkReady() && this.revives < MAX_REVIVES && canGet('revive'))
        showRevive(this, {
          title: t('jet.lost'),
          body: t('jet.reviveBody'),
          level: this.revives + 1,
          onRevive: () => this.doRevive(),
          onGiveUp: () => this.finish(),
        });
      else this.finish();
    });
  }

  private doRevive() {
    this.revives++;
    this.w.revive();
    this.ship.setVisible(true).setScale(0);
    this.tweens.add({ targets: this.ship, scale: 1, duration: 300, ease: 'Back.Out' });
    this.ended = false;
    this.acc = 0;
    this.refreshHud();
  }

  private finish() {
    this.ended = true;
    const won = this.w.state === 'won';
    const score = this.w.finalScore();
    if (this.endless && score > loadProgress(DEF.gameId).best) toast(this, t('common.new_best'));
    showResult(this, {
      gameId: DEF.gameId,
      stage: this.stageN,
      endless: this.endless,
      won,
      stars: won ? this.w.stars() : 0,
      score,
      reason: won ? undefined : t('jet.lost'),
    });
  }
}
