import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { showHand } from '../../../_kit/src/autostart';
import { burst, fadeIn, floatText, FONT, INK } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import {
  SunSDK,
  adsLeft,
  adsOn,
  canGet,
  isAdItem,
  payEntry,
  sdkReady,
  spendError,
  spendVia,
} from '../../../_kit/src/sdk';
import { loadProgress, showResult, showRevive } from '../../../_kit/src/stageui';
import { fmtBig, mixSeed } from '../../../_kit/src/td';
import { iconButton, itemChip, label, sunPill, toast } from '../../../_kit/src/ui';
import {
  BOSSES,
  CRATE_GIVES,
  DT,
  GOLD_SECS,
  H,
  MAX_BOMBS,
  SUPER_SECS,
  TRAP_HALF,
  SUPERS,
  W,
  World,
  type Ev,
  type EnemyKind,
  type PickupKind,
} from '../logic/world';
import {
  CH2_FROM,
  chapterOf,
  LATE_FREE_STAGES,
  makeEndless,
  makeStage,
  MAX_STAGE,
  tune,
} from '../logic/stage';
import { LATE, lateFailed, lateReady, loadLate } from '../late';
import { loadSpace, PREFETCH_FROM, SPACE, spaceFailed, spaceReady } from '../space';
import { loadJSON, saveJSON } from '../../../_kit/src/storage';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { DEMO_SECS, DRAG_MIN, RealPlay } from '../autostart';
import { DEF } from '../def';
import { goldAsk, markGoldAsked, selectedShip, shipLook, type ShipLook } from '../ships';
import { unlockPrompt } from '../shipPicker';

const A = DEF.atlas;
const MAX_REVIVES = 2;
/** 每局最多拿几次补给箱（花 Sun 和看视频合计；送的不算，开局就在手里）。 */
const MAX_CRATES = 3;
/** 看广告换道具：前 10 关难度不动，之后敌机血量乘这个数 */
const AD_EASY_STAGES = 10;
const AD_HP = 1.15;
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
  rock: 50,
  shard: 16,
  warp: 40,
  kite: 36,
  zapper: 40,
};
/** 后台下载的图（第二章 jet2、头两关用不到的 jet1b）下载失败时，用首包里的哪张图顶上。 */
const FALLBACK: Record<string, string> = {
  boss_pankha: 'boss_chimney',
  boss_genset: 'boss_chimney',
  boss_tanker: 'boss_chimney',
  boss_kabaad: 'boss_chimney',
  e_carrier: 'e_gunner',
  e_tank: 'e_gunner',
  e_spinner: 'e_zig',
  e_mine: 'e_puff',
  e_kite: 'e_diver',
  s_rock: 'e_mine',
  s_shard: 'chip',
  s_warp: 'e_diver',
  s_zapper: 'e_spinner',
  trap_emitter: 'mine',
  boss_raavan: 'boss_kabaad',
  boss_satellite: 'boss_genset',
  boss_comet: 'boss_pankha',
  boss_ufo: 'boss_tanker',
  boss_golem: 'boss_kabaad',
  boss_grahan: 'boss_chimney',
  pod_laser: 'pod_spark',
  pod_bijli: 'pod_spark',
  pod_drone: 'pod_rocket',
  b_laser: 'b_stream',
  b_orb: 'b_spark',
  k_w_laser: 'k_w_spark',
  k_w_bijli: 'k_w_chakri',
  k_w_drone: 'k_w_rocket',
  k_bomb2: 'k_bomb',
  anaar2: 'anaar',
  drone: 'muzzle',
  wing: 'jet',
  sx_orb: 'sx_twin',
  sx_beam: 'beam',
  sx_sun: 'beam',
  sx_hole: 'fx_blast',
};
/** 大道具第一次出现时的介绍：记在本地，每档只介绍一次。 */
const SEEN_KEY = 'jet:superSeen';
const TAP_KEY = 'jet:superTap';
const EB_ART_R = { small: 10, round: 15, big: 23 } as const;
const PICK_FRAME: Record<PickupKind, string> = {
  p: 'k_p',
  w_spark: 'k_w_spark',
  w_chakri: 'k_w_chakri',
  w_rocket: 'k_w_rocket',
  w_laser: 'k_w_laser',
  w_bijli: 'k_w_bijli',
  w_drone: 'k_w_drone',
  gem: 'gem',
  heart: 'k_heart',
  bomb: 'k_bomb',
  super: 'k_super_0',
  gold: 'pu_garuda',
};

/** 这次打开累计操控了多久（跨局累计） */
const realPlay = new RealPlay();

type StartData = {
  stage?: number;
  endless?: boolean;
  party?: boolean;
  /** 从广告进来自动开的局 */ auto?: boolean;
};
type Img = Phaser.GameObjects.Image;
/** 图在哪张图集：[图集 key, 帧名]。 */
type Tex = readonly [string, string];

/** 帧名 → 图集：第二章的图在 jet2，头两关用不到的在 jet1b（下好了才用，没下好一层层退回首包里的图）。 */
function texOf(scene: Phaser.Scene, frame: string): Tex {
  const t = scene.textures;
  for (let f: string | undefined = frame, i = 0; f && i < 4; f = FALLBACK[f], i++) {
    if (t.exists(SPACE) && t.get(SPACE).has(f)) return [SPACE, f];
    if (t.exists(LATE) && t.get(LATE).has(f)) return [LATE, f];
    if (t.get(A).has(f)) return [A, f];
  }
  return [A, 'chip'];
}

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
    const [key, fr] = texOf(this.scene, frame);
    im = this.free.pop() ?? this.scene.add.image(0, 0, key, fr).setDepth(this.depth);
    im.setTexture(key, fr).setVisible(true).setAlpha(1).setAngle(0).setScale(1).clearTint();
    this.live.set(id, im);
    return [im, true];
  }
  /** 同一个对象换图（光柱预警 → 开火）。 */
  setFrame(im: Img, frame: string) {
    const [key, fr] = texOf(this.scene, frame);
    if (im.texture.key !== key || im.frame.name !== fr) im.setTexture(key, fr);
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
/** 四个时段天空最底下的颜色（长屏手机底部的雾用）；后两个是太空背景 */
const HAZE = [0xf0caab, 0xa9d0e7, 0xd0745e, 0x283a7a, 0x1a1450, 0x141238];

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
  private drag: { px: number; py: number; sx: number; sy: number; moved: boolean } | null = null;
  /** 自动开局、玩家还没动手：飞机自己左右飞做示范 */
  private demo = false;
  private demoHand?: Phaser.GameObjects.Container;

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
  /** 0 = 城市上空，1 = 太空（决定背景、敌人和武器的图）。 */
  private chapter: 0 | 1 = 0;
  private drones: Img[] = [];
  private orbImgs: Img[] = [];
  private column?: Img;
  private hole?: Img;
  private superBar?: Phaser.GameObjects.Container;
  private superFill?: Phaser.GameObjects.Rectangle;
  private bombIcon!: Img;
  private zaps!: Phaser.GameObjects.Graphics;
  private zapList: { pts: number[]; big: boolean; at: number }[] = [];
  private look!: ShipLook;
  private superBtn!: Phaser.GameObjects.Container;
  private superIcon!: Img;
  private superCount!: Phaser.GameObjects.Text;
  private cdRings!: Phaser.GameObjects.Graphics;
  private trapGfx!: Phaser.GameObjects.Graphics;
  private trapImgs = new Map<number, Img[]>();
  private goldRing!: Phaser.GameObjects.Graphics;
  /** 这一局试驾过黄金战机。 */
  private tried = false;
  private trail?: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor() {
    super('Game');
  }

  init(data: StartData) {
    this.demo = !!data.auto;
    this.demoHand = undefined;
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
    this.chapter = this.endless ? 0 : chapterOf(this.stageN);
    this.drones = [];
    this.orbImgs = [];
    this.column = undefined;
    this.hole = undefined;
    this.superBar = undefined;
    this.superFill = undefined;
    this.zapList = [];
    this.trapImgs = new Map();
    this.trail = undefined;
    this.tried = false;
  }

  create(data: StartData) {
    // 第二章（和第 50 关的大 Boss）的图不在首包：快到了就在后台下，真到了还没下完就先等一下
    if (!this.endless && this.stageN >= PREFETCH_FROM) loadSpace(this.game);
    const needSpace = !this.endless && this.stageN >= CH2_FROM - 1;
    if (needSpace && !spaceReady(this.game) && !spaceFailed()) {
      this.waitForPack(loadSpace, data);
      return;
    }
    // 头两关用不到的图（后面的 Boss、敌机、天空）进菜单后才在后台下：第 3 关起要是还没下完也等一下
    loadLate(this.game);
    const needLate = this.endless || this.party || this.stageN > LATE_FREE_STAGES;
    if (needLate && !lateReady(this.game) && !lateFailed()) {
      this.waitForPack(loadLate, data);
      return;
    }
    if (!this.party && !this.demo) payEntry(this, { level: this.stageN });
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
    // 看广告换道具开着时：第 11 关起敌机血量 ×1.15（tools/adkit.ts 10 4 1.15 看通过率）。
    tune.hp = adsOn() && !this.endless && this.stageN > AD_EASY_STAGES ? AD_HP : 1;
    // 好友对战统一用卡车彩绘机
    const ship = this.party ? 'truck' : selectedShip();
    this.look = shipLook(ship);
    this.w = this.endless
      ? new World(null, makeEndless(mixSeed(seed, 41)), ship)
      : new World(makeStage(this.stageN), null, ship);

    // 天空：每关换一个时段；两层云往下滚，营造往前飞的感觉。
    // 第二章换成太空：第 51–75 关地球轨道，第 76–100 关接近月球，云换成两层星星
    const SH = this.scale.height;
    const space = this.chapter === 1 && this.textures.exists('bg_space_0');
    const sky = space ? (this.stageN <= 75 ? 4 : 5) : this.endless ? 3 : (this.stageN - 1) % 4;
    this.add
      .image(
        W / 2,
        0,
        // 傍晚、夜晚的天空是后台下的：万一下载失败，用正午的顶上
        space
          ? `bg_space_${sky - 4}`
          : this.textures.exists(`bg_jet_${sky}`)
            ? `bg_jet_${sky}`
            : 'bg_jet_1',
      )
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
        .tileSprite(0, 0, W, SH, space ? `stars_${i}` : `clouds_${i}`)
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

    this.zaps = this.add.graphics().setDepth(19).setBlendMode(Phaser.BlendModes.ADD);
    this.trapGfx = this.add.graphics().setDepth(12);

    this.buildShip();
    this.buildHud();
    this.bindInput();
    this.syncAll();
    if (this.demo) this.showDemo();
    else if (this.stageN === 1 && !this.endless)
      this.time.delayedCall(400, () => toast(this, t('jet.tutorial'), 4200));
    if (this.stageN === CH2_FROM && !this.endless) {
      this.time.delayedCall(300, () => this.banner(t('jet.ch2'), '#7FF2FF'));
      this.time.delayedCall(2300, () => toast(this, t('jet.ch2Tip'), 4200));
    }
    if (this.stageN === MAX_STAGE && !this.endless)
      this.time.delayedCall(300, () => this.banner(t('jet.finalStage'), '#FFC93C'));
  }

  /** 后台下载的图还没下完：显示“加载中”，下完（或失败）后重开这一关。 */
  private waitForPack(load: (game: Phaser.Game, done: () => void) => void, data: StartData) {
    this.ended = true;
    const SH = this.scale.height;
    this.add.rectangle(0, 0, W, SH, 0x05061a).setOrigin(0);
    const txt = label(this, W / 2, SH / 2 + 90, t('common.loading'), {
      size: 34,
      color: '#FFFFFF',
    });
    const jet = this.add.image(W / 2, SH / 2 - 20, A, 'jet').setScale(0.9);
    this.tweens.add({
      targets: jet,
      y: SH / 2 - 50,
      duration: 600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    this.tweens.add({ targets: txt, alpha: 0.4, duration: 500, yoyo: true, repeat: -1 });
    load(this.game, () => {
      if (this.sys.isActive()) this.scene.restart(data);
    });
  }

  // ───────────────────────── 主角

  private buildShip() {
    this.pods = [-50, 50, -34, 34].map((dx, i) =>
      this.add
        .image(dx, i < 2 ? 22 : 4, A, 'pod_spark')
        .setScale(0.8)
        .setVisible(false),
    );
    this.shipImg = this.add.image(0, 0, A, this.look.body).setScale(0.82);
    this.shield = this.add.image(0, 4, A, 'shield').setScale(0.82).setVisible(false);
    this.ship = this.add
      .container(this.w.player.x, this.w.player.y, [...this.pods, this.shipImg, this.shield])
      .setDepth(20);
    this.goldRing = this.add.graphics().setDepth(21);
    this.applyLook(this.look);
    this.refreshPods();
  }

  /** 换外观（开局、变身黄金战机、变回来）：机身、尾焰、拖尾。 */
  private applyLook(look: ShipLook) {
    this.look = look;
    this.shipImg.setFrame(look.body);
    this.tweens.killTweensOf(this.flames);
    for (const f of this.flames) f.destroy();
    this.flames = look.nozzles.map((n) => {
      const f = this.add
        .image(n.x, n.y, A, look.flame(0))
        .setScale(0.55 * n.k, 0.7 * n.k)
        .setOrigin(0.5, 0);
      this.tweens.add({ targets: f, scaleY: 0.95 * n.k, duration: 70, yoyo: true, repeat: -1 });
      return f;
    });
    // 尾焰在机身下面
    this.ship.addAt(this.flames, 0);
    this.trail?.destroy();
    this.trail = look.trail
      ? this.add
          .particles(0, 0, A, {
            frame: look.trail,
            lifespan: 600,
            speedY: { min: 120, max: 220 },
            speedX: { min: -40, max: 40 },
            scale: { start: 1, end: 0.2 },
            alpha: { start: 0.9, end: 0 },
            rotate: { min: -40, max: 40 },
            frequency: 70,
          })
          .setDepth(19)
      : undefined;
  }

  /** 变身 / 变回：白闪一下 + 金色爆环。 */
  private morph(look: ShipLook) {
    this.applyLook(look);
    this.shipImg.setFrame(look.flash);
    this.time.delayedCall(110, () => this.shipImg.setFrame(this.look.body));
    const p = this.w.player;
    const ring = this.add
      .image(p.x, p.y, A, 'fx_garuda_morph')
      .setDepth(22)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.4);
    this.tweens.add({
      targets: ring,
      scale: 1.6,
      alpha: 0,
      duration: 450,
      onComplete: () => ring.destroy(),
    });
  }

  private refreshPods() {
    const { type, level } = this.w.weapon;
    const key = `${type}${level}`;
    if (key === this.lastWeapon) return;
    this.lastWeapon = key;
    const [pk, fr] = texOf(this, `pod_${type}`);
    this.pods.forEach((p, i) => {
      p.setTexture(pk, fr).setVisible(level >= (i < 2 ? 4 : 7));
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
    for (let i = 0; i < this.w.maxHp; i++)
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
    // 大道具剩余时间：武器名下面一条会缩短的彩条
    const sbBg = this.add
      .rectangle(0, 0, 200, 14, 0x1d2b53, 0.8)
      .setOrigin(0, 0.5)
      .setStrokeStyle(3, 0xffffff, 0.8);
    this.superFill = this.add.rectangle(2, 0, 196, 8, 0xffc93c).setOrigin(0, 0.5);
    this.superBar = this.add
      .container(30, 158, [sbBg, this.superFill])
      .setDepth(600)
      .setVisible(false);

    // 烟花筒（炸弹）按钮：左下角
    const g = this.add.graphics();
    g.fillStyle(0x1d2b53, 0.78).fillCircle(0, 0, 54);
    g.lineStyle(5, 0xffffff, 0.7).strokeCircle(0, 0, 54);
    const [bk, bf] = texOf(this, this.chapter ? 'anaar2' : 'anaar');
    const icon = (this.bombIcon = this.add.image(0, -4, bk, bf).setScale(1.2));
    this.bombCount = label(this, 34, 34, '', { size: 30, color: '#FFC93C' });
    this.bombBtn = this.add
      .container(78, this.scale.height - 92, [g, icon, this.bombCount])
      .setSize(116, 116)
      .setDepth(600);
    this.bombBtn.setInteractive({ useHandCursor: true });
    this.bombBtn.on('pointerdown', () => this.tapBomb());

    // 大道具按钮：炸弹上面，攒着有才出现；转圈的是冷却
    const sg = this.add.graphics();
    sg.fillStyle(0x1d2b53, 0.78).fillCircle(0, 0, 50);
    sg.lineStyle(5, 0xffc93c, 0.9).strokeCircle(0, 0, 50);
    const [sk, sf] = texOf(this, 'k_super_0');
    this.superIcon = this.add.image(0, -2, sk, sf).setScale(0.95);
    this.superCount = label(this, 32, 32, '', { size: 28, color: '#FFC93C' });
    this.superBtn = this.add
      .container(78, this.scale.height - 226, [sg, this.superIcon, this.superCount])
      .setSize(108, 108)
      .setDepth(600)
      .setVisible(false);
    this.superBtn.setInteractive({ useHandCursor: true });
    this.superBtn.on('pointerdown', () => this.tapSuper());
    this.cdRings = this.add.graphics().setDepth(601);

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
      w.superT > 0
        ? `★ ${t(`jet.super.${w.superTier}`)}`
        : `${t(`jet.w.${w.weapon.type}`)} ${w.weapon.level >= 8 ? 'MAX' : `Lv ${w.weapon.level}`}`,
    );
    if (this.superBar && this.superFill) {
      this.superBar.setVisible(w.superT > 0);
      if (w.superT > 0) this.superFill.width = 196 * (w.superT / SUPER_SECS);
    }
    this.bombCount.setText(`×${w.bombs}`);
    this.bombBtn.setAlpha(w.bombs > 0 && w.bombCd <= 0 ? 1 : 0.6);
    // 大道具按钮：图标用攒着的最高档，冷却时半透明
    const has = w.supers.length > 0;
    this.superBtn.setVisible(has || w.superCdT > 0);
    if (has) {
      const top = Math.max(...w.supers);
      const [k, f] = texOf(this, `k_super_${top}`);
      if (this.superIcon.frame.name !== f) this.superIcon.setTexture(k, f);
    }
    this.superCount.setText(has ? `×${w.supers.length}` : '');
    this.superBtn.setAlpha(w.canSuper() ? 1 : 0.6);
    const g = this.cdRings;
    g.clear();
    const ring = (x: number, y: number, r: number, left: number, max: number) => {
      if (left <= 0) return;
      const a0 = -Math.PI / 2;
      g.lineStyle(8, 0xffffff, 0.9);
      g.beginPath();
      g.arc(x, y, r, a0, a0 + Math.PI * 2 * (1 - left / max), false);
      g.strokePath();
    };
    ring(this.bombBtn.x, this.bombBtn.y, 58, w.bombCd, w.bombCdMax);
    if (this.superBtn.visible) ring(this.superBtn.x, this.superBtn.y, 54, w.superCdT, w.superCdMax);
    // 装不下就先灰掉：还能看视频时按视频给的个数算，免得看完了却拿不满
    const most = isAdItem('extra_moves') && adsLeft() > 0 ? CRATE_GIVES.ad : CRATE_GIVES.sun;
    this.crateChip?.setEnabled(this.crates < MAX_CRATES && w.bombs + most <= MAX_BOMBS);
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
        this.drag = { px: p.x, py: p.y, sx: this.w.player.x, sy: this.w.player.y, moved: false };
      },
    );
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.drag || !p.isDown) return;
      if (!this.drag.moved) {
        const far = Math.hypot(p.x - this.drag.px, p.y - this.drag.py) >= DRAG_MIN;
        this.drag.moved = far;
        if (far) this.takeOver();
        else if (this.demo) return; // 碰了一下：示范接着放
      }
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
        if ((kx || ky) && !this.drag) {
          this.takeOver();
          this.target = { x: this.w.player.x + kx * 40, y: this.w.player.y + ky * 40 };
        } else if (!this.drag && this.target) this.target = null;
      });
    }
  }

  /** 自动开局的示范：飞机跟着一只手左右飞，配一句怎么玩。 */
  private showDemo() {
    this.demoHand = showHand(this, W / 2, H - 130, 'jet.tutorial', H * 0.42);
  }

  /** 玩家第一次真的动手：收起示范，从现在起才算开了一局（向大厅报开局、扣开局费）。 */
  private takeOver() {
    // 挂在整个游戏上，不跟着这一局：过关、回菜单后还在也算待着
    if (realPlay.act()) {
      const { events, loop } = this.game;
      const tick = () => {
        if (!realPlay.tick(loop.rawDelta / 1000)) return;
        events.off('step', tick);
        SunSDK.reportStep('real');
      };
      events.on('step', tick);
    }
    if (!this.demo) return;
    this.demo = false;
    this.demoHand?.destroy();
    this.demoHand = undefined;
    payEntry(this, { level: this.stageN, live: true });
  }

  /** 这一步飞机往哪飞：示范时左右来回，否则听玩家的。 */
  private steer() {
    if (!this.demo) return this.target;
    const x = W / 2 + Math.sin(this.w.time * 1.8) * 190;
    this.demoHand?.setX(this.w.player.x);
    return { x, y: H - 240 };
  }

  // ───────────────────────── 每帧

  override update(_t: number, delta: number) {
    const dtReal = Math.min(0.1, delta / 1000);
    for (let i = 0; i < this.clouds.length; i++)
      this.clouds[i]!.tilePositionY -= dtReal * (i ? 55 : 22);
    if (this.frozen || this.ended) return;
    if (this.demo && this.w.time >= DEMO_SECS) {
      this.scene.restart({ stage: this.stageN, auto: true } satisfies StartData);
      return;
    }
    // 真的在操控：拖着飞机飞，或按着方向键
    // 用真实时间算：delta 在进游戏后的头 120 帧被 Phaser 压到最多 1/60 秒，手机掉帧时会少算一大半
    if (this.target && !this.demo && realPlay.add(this.game.loop.rawDelta / 1000))
      SunSDK.reportStep('real');
    this.acc += dtReal;
    let steps = 0;
    while (this.acc >= DT && steps < 6) {
      this.acc -= DT;
      steps++;
      for (const e of this.w.step(this.steer())) this.onEvent(e);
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
    this.flames.forEach((f) => f.setFrame(this.look.flame(Math.floor(now / 60) % 2 ? 0 : 1)));
    this.trail?.setPosition(w.player.x, w.player.y + 60);
    // 试驾还剩多久：绕着飞机的金圈，最后 3 秒闪
    this.goldRing.clear();
    if (w.goldT > 0 && !(w.goldT < 3 && Math.floor(now / 140) % 2))
      this.goldRing
        .lineStyle(5, 0xffd24a, 0.85)
        .beginPath()
        .arc(
          w.player.x,
          w.player.y,
          78,
          -Math.PI / 2,
          -Math.PI / 2 + (w.goldT / GOLD_SECS) * Math.PI * 2,
        )
        .strokePath();

    // 敌人
    this.enemies.begin();
    for (const e of w.enemies) {
      const boss = e.kind === 'boss' && w.boss?.id === e.id ? w.boss : null;
      const frame = boss ? `boss_${boss.arche}` : `${this.chapter ? 's' : 'e'}_${e.kind}`;
      const [im, fresh] = this.enemies.get(e.id, frame);
      // Boss 图 260px 对应半径 96；第 50 关和第 100 关的大图是 340px
      const artR = boss ? (im.width > 300 ? 126 : 96) : ART_R[e.kind as Exclude<EnemyKind, 'boss'>];
      if (fresh) im.setScale((e.r * (boss ? 1.08 : 1.25)) / artR);
      im.setPosition(e.x, e.y);
      if (e.kind === 'diver') im.setRotation(e.angle - Math.PI / 2);
      else if (e.kind === 'kite') im.setRotation(e.angle);
      else if (e.kind === 'spinner' || e.kind === 'mine') im.setRotation(e.age * 1.6);
      else if (e.kind === 'rock' || e.kind === 'shard')
        im.setRotation(e.age * (e.kind === 'rock' ? 1.1 : 4));
      else if (boss?.arche === 'grahan') im.setRotation(Math.sin(e.age * 0.8) * 0.08);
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
        b.kind === 'sx'
          ? b.skin
          : b.kind === 'spark'
            ? b.r > 7
              ? this.look.spark2
              : this.look.spark
            : b.kind === 'chakri'
              ? 'b_chakri'
              : b.kind === 'rocket'
                ? 'b_rocket'
                : b.kind === 'laser'
                  ? 'b_laser'
                  : b.kind === 'orb'
                    ? 'b_orb'
                    : 'b_stream';
      const [im, fresh] = this.bullets.get(b.id, frame);
      if (fresh)
        im.setScale(
          b.kind === 'chakri' || frame === 'b_chakri'
            ? b.r / 7.5
            : b.kind === 'laser'
              ? b.r / 6
              : 0.9,
        );
      if (fresh) {
        // 别的武器按飞机整体染色（火花子弹每架飞机有自己的图）
        if (this.look.tint !== null && b.kind !== 'spark' && b.kind !== 'sx')
          im.setTint(this.look.tint);
        else im.clearTint();
      }
      im.setPosition(b.x, b.y);
      if (frame === 'b_chakri' || frame === 'sx_shell') im.setRotation(now / 60);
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
      const sup = p.kind === 'super';
      const frame = sup
        ? `k_super_${Math.max(0, w.stage.superTier)}`
        : p.kind === 'bomb' && this.chapter
          ? 'k_bomb2'
          : PICK_FRAME[p.kind];
      const [im, fresh] = this.pickups.get(p.id, frame);
      if (fresh) im.setScale(p.kind === 'gem' ? 1 : 0.95);
      im.setPosition(p.x, p.y + Math.sin(now / 200 + p.id) * 4);
      if (p.kind === 'gem') im.setRotation(Math.sin(now / 300 + p.id) * 0.4);
      // 大道具宝箱：一直一胀一缩，带点摇晃，老远就看得到
      if (p.kind === 'gold') im.setScale(1.35 + Math.sin(now / 130) * 0.12);
      if (sup)
        im.setScale(1.3 + Math.sin(now / 130) * 0.12).setRotation(Math.sin(now / 180) * 0.15);
    }
    this.pickups.end();

    // 光柱：预警时是虚线框，开了之后是红白光柱
    this.beams.begin();
    for (const b of w.beams) {
      const [im] = this.beams.get(b.id, b.on ? 'beam' : 'warn');
      this.beams.setFrame(im, b.on ? 'beam' : 'warn');
      im.setOrigin(0.5, 0)
        .setPosition(b.x, b.y)
        .setDisplaySize(b.w * (b.on ? 1.15 : 1), this.scale.height - b.y);
      im.setAlpha(b.on ? 0.85 + Math.sin(now / 30) * 0.15 : 0.5 + Math.sin(now / 70) * 0.35);
    }
    this.beams.end();
    this.syncTraps(now);

    this.syncSuper(now);
    this.refreshPods();
    this.refreshHud();
  }

  /** 小陷阱：高压电线（两根电线杆夹着缺口）、激光门（两头发射器，亮 / 预警 / 灭三种样子）。 */
  private syncTraps(now: number) {
    const g = this.trapGfx;
    g.clear();
    const live = new Set<number>();
    for (const tr of this.w.traps) {
      live.add(tr.id);
      let ims = this.trapImgs.get(tr.id);
      if (!ims) {
        const frame = tr.kind === 'wire' ? 'trap_pole' : 'trap_emitter';
        const [k, f] = texOf(this, frame);
        ims = [0, 1].map(() => this.add.image(0, 0, k, f).setDepth(13));
        this.trapImgs.set(tr.id, ims);
      }
      if (tr.kind === 'wire') {
        const l = tr.gx - tr.gw / 2;
        const r = tr.gx + tr.gw / 2;
        ims[0]!.setPosition(l, tr.y);
        ims[1]!.setPosition(r, tr.y);
        // 电线：两段，带一点抖动的电光
        const sag = (x0: number, x1: number) => {
          for (const [wd, c, a] of [
            [10, 0x7ff2ff, 0.35 + Math.sin(now / 40) * 0.15],
            [4, 0x2a2f45, 1],
            [2, 0xfff7a8, 0.8],
          ] as const) {
            g.lineStyle(wd, c, a);
            g.beginPath();
            g.moveTo(x0, tr.y - 6);
            for (let i = 1; i <= 8; i++) {
              const x = x0 + ((x1 - x0) * i) / 8;
              g.lineTo(
                x,
                tr.y -
                  6 +
                  Math.sin((i / 8) * Math.PI) * 6 +
                  (wd === 2 ? Math.sin(now / 25 + i) * 2 : 0),
              );
            }
            g.strokePath();
          }
        };
        sag(-10, l);
        sag(r, W + 10);
      } else {
        ims[0]!.setPosition(18, tr.y);
        ims[1]!.setPosition(W - 18, tr.y);
        if (tr.on) {
          g.fillStyle(0xff4e6a, 0.45).fillRect(0, tr.y - TRAP_HALF - 6, W, TRAP_HALF * 2 + 12);
          g.fillStyle(0xffd0d8, 0.95).fillRect(0, tr.y - 4, W, 8);
        } else if (tr.warn) {
          g.fillStyle(0xff4e6a, 0.25 + Math.sin(now / 35) * 0.2).fillRect(0, tr.y - 3, W, 6);
        } else {
          g.lineStyle(2, 0xff8a9a, 0.35);
          for (let x = 40; x < W - 40; x += 28) g.lineBetween(x, tr.y, x + 12, tr.y);
        }
      }
    }
    for (const [id, ims] of this.trapImgs)
      if (!live.has(id)) {
        ims.forEach((im) => im.destroy());
        this.trapImgs.delete(id);
      }
  }

  /** drone 武器的小无人机、大道具的环绕物 / 僚机 / 光柱 / 黑洞、闪电。 */
  private syncSuper(now: number) {
    const w = this.w;
    const pool = (list: Img[], n: number, frame: string, depth: number) => {
      const [key, fr] = texOf(this, frame);
      while (list.length < n) list.push(this.add.image(0, 0, key, fr).setDepth(depth));
      list.forEach((im, i) => {
        im.setVisible(i < n);
        if (i < n && (im.texture.key !== key || im.frame.name !== fr)) im.setTexture(key, fr);
      });
      return list;
    };
    pool(this.drones, w.drones.length, 'drone', 21).forEach((im, i) => {
      const d = w.drones[i];
      if (d) im.setPosition(d.x, d.y).setRotation(Math.sin(now / 150 + i) * 0.2);
    });
    const tier = w.superT > 0 ? w.superTier : -1;
    const id = tier >= 0 ? SUPERS[tier]!.id : '';
    const orbFrame = id === 'squad' ? 'wing' : 'b_chakri';
    pool(this.orbImgs, w.orbs.length, orbFrame, 21).forEach((im, i) => {
      const o = w.orbs[i];
      if (!o) return;
      im.setPosition(o.x, o.y);
      if (id === 'squad') im.setScale(0.9).setRotation(0);
      else im.setScale(2.4).setRotation(now / 50);
    });
    // 光柱：从飞机头顶一直通到屏幕顶
    if (w.column) {
      const frame = id === 'sunbeam' ? 'sx_sun' : 'sx_beam';
      const [key, fr] = texOf(this, frame);
      if (!this.column) this.column = this.add.image(0, 0, key, fr).setOrigin(0.5, 1).setDepth(18);
      if (this.column.frame.name !== fr) this.column.setTexture(key, fr);
      const top = -20;
      const y = w.player.y - 50;
      this.column
        .setVisible(true)
        .setPosition(w.column.x, y)
        .setDisplaySize(w.column.w * (1.05 + Math.sin(now / 40) * 0.06), y - top)
        .setAlpha(0.85 + Math.sin(now / 55) * 0.12);
    } else this.column?.setVisible(false);
    if (w.hole) {
      const [key, fr] = texOf(this, 'sx_hole');
      if (!this.hole) this.hole = this.add.image(0, 0, key, fr).setDepth(17);
      this.hole
        .setVisible(true)
        .setPosition(w.hole.x, w.hole.y)
        .setScale((w.hole.r * 2.2) / 200)
        .setRotation(-now / 160);
    } else this.hole?.setVisible(false);

    // 闪电：每条留 140ms，越来越淡；画两层（外面一圈彩色光、里面白芯）
    const g = this.zaps;
    g.clear();
    this.zapList = this.zapList.filter((z) => now - z.at < 140);
    for (const z of this.zapList) {
      const k = 1 - (now - z.at) / 140;
      const col = z.big ? 0xffe14d : 0x7ff2ff;
      for (const [width, c, a] of [
        [z.big ? 16 : 10, col, 0.45 * k],
        [z.big ? 5 : 3, 0xffffff, k],
      ] as const) {
        g.lineStyle(width, c, a);
        g.beginPath();
        g.moveTo(z.pts[0]!, z.pts[1]!);
        for (let i = 2; i < z.pts.length; i += 2) g.lineTo(z.pts[i]!, z.pts[i + 1]!);
        g.strokePath();
      }
    }
  }

  /** 把一段直线折成闪电的锯齿。 */
  private jag(pts: number[]) {
    const out = [pts[0]!, pts[1]!];
    for (let i = 2; i < pts.length; i += 2) {
      const x0 = out[out.length - 2]!;
      const y0 = out[out.length - 1]!;
      const x1 = pts[i]!;
      const y1 = pts[i + 1]!;
      const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 60));
      for (let k = 1; k < n; k++) {
        const f = k / n;
        out.push(
          x0 + (x1 - x0) * f + Phaser.Math.Between(-18, 18),
          y0 + (y1 - y0) * f + Phaser.Math.Between(-10, 10),
        );
      }
      out.push(x1, y1);
    }
    return out;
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
        this.shipImg.setFrame(this.look.flash);
        this.time.delayedCall(90, () => this.shipImg.setFrame(this.look.body));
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
        this.cameras.main.shake(e.mini ? 500 : 900, e.mini ? 0.006 : 0.012);
        if (e.final) this.banner(t('jet.finalBoss'), '#FF4E6A');
        break;
      }
      case 'zap':
        this.zapList.push({ pts: this.jag(e.pts), big: e.big, at: this.time.now });
        if (e.big) {
          Sfx.play('beam', { volume: 0.35, rate: 1.4 + Math.random() * 0.3 });
          this.cameras.main.flash(60, 255, 250, 200);
        } else if (++this.shotSfx % 3 === 0) Sfx.play('shoot', { volume: 0.25, rate: 1.5 });
        break;
      case 'blast': {
        Sfx.play('boom', { volume: 0.7, rate: 1.1 });
        const im = this.add.image(e.x, e.y, A, 'fx_blast').setDepth(44).setScale(0.3);
        this.tweens.add({
          targets: im,
          scale: (e.r * 2.2) / 160,
          alpha: 0,
          duration: 380,
          ease: 'Quad.Out',
          onComplete: () => im.destroy(),
        });
        burst(
          this,
          e.x,
          e.y,
          'fx-star',
          14,
          { tint: [0xffe14d, 0xe84a7f, 0x7fd1f2], speed: { min: 200, max: 600 }, lifespan: 500 },
          44,
        );
        this.cameras.main.shake(120, 0.005);
        break;
      }
      case 'superOn':
        this.superOn(e.tier);
        break;
      case 'goldOn':
        this.tried = true;
        Sfx.play('power');
        this.cameras.main.flash(180, 255, 215, 90);
        this.banner(t('jet.goldOn'), '#FFE14D');
        this.morph(shipLook('garuda'));
        break;
      case 'goldOff':
        this.morph(shipLook(this.w.ship));
        floatText(this, this.w.player.x, this.w.player.y - 90, t('jet.goldOff'), {
          size: 28,
          color: '#FFF4DC',
        });
        break;
      case 'superStock':
        this.tweens.add({ targets: this.superBtn, scale: 1.25, duration: 140, yoyo: true });
        if (!loadJSON<boolean>(TAP_KEY, false)) {
          saveJSON(TAP_KEY, true);
          toast(this, t('jet.superTap'), 3600);
        }
        break;
      case 'trap':
        Sfx.play('beam');
        floatText(this, W / 2, 150, t(e.kind === 'wire' ? 'jet.trapWire' : 'jet.trapGate'), {
          size: 30,
          color: '#FF6B6B',
        });
        break;
      case 'superOff':
        floatText(this, this.w.player.x, this.w.player.y - 90, t('jet.superOff'), {
          size: 28,
          color: '#FFF4DC',
        });
        break;
      case 'blink': {
        const im = this.enemies.peek(e.id);
        if (im) {
          im.setScale(im.scaleX * 0.2);
          this.tweens.add({ targets: im, scale: im.scaleX * 5, duration: 220, ease: 'Back.Out' });
        }
        const ring = this.add
          .image(e.x, e.y, 'fx-ring')
          .setDepth(15)
          .setTint(0xb06cff)
          .setScale(1.6);
        this.tweens.add({
          targets: ring,
          scale: 0.2,
          alpha: 0,
          duration: 260,
          onComplete: () => ring.destroy(),
        });
        Sfx.play('dash', { volume: 0.4, rate: 1.4 });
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

  /** 吃到大道具：大字报名字，第一次见到这一档再弹一句说明。 */
  private superOn(tier: number) {
    Sfx.play('power');
    Sfx.play('star', { volume: 0.6 });
    vibrate([20, 30, 40]);
    this.cameras.main.flash(220, 255, 240, 160);
    const p = this.w.player;
    for (let i = 0; i < 3; i++) {
      const ring = this.add
        .image(p.x, p.y, 'fx-ring')
        .setDepth(25)
        .setTint([0xffc93c, 0xe84a7f, 0x7ff2ff][i]!)
        .setScale(0.4);
      this.tweens.add({
        targets: ring,
        scale: 5 + i,
        alpha: 0,
        delay: i * 90,
        duration: 520,
        onComplete: () => ring.destroy(),
      });
    }
    this.banner(t(`jet.super.${tier}`), '#FFE14D');
    const seen = loadJSON<number[]>(SEEN_KEY, []);
    if (!seen.includes(tier)) {
      saveJSON(SEEN_KEY, [...seen, tier]);
      this.time.delayedCall(900, () => toast(this, t(`jet.superTip.${tier}`), 3600));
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
      .image(x, y - 40, this.bombIcon.texture.key, this.bombIcon.frame.name)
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
    for (let i = 0; i < (mini ? 4 : this.stageN === MAX_STAGE && !this.endless ? 16 : 8); i++)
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

  private tapSuper() {
    if (this.ended || this.frozen) return;
    this.takeOver();
    if (this.w.useSuper())
      this.tweens.add({ targets: this.superBtn, scale: 0.85, duration: 80, yoyo: true });
  }

  private tapBomb() {
    if (this.ended || this.frozen) return;
    this.takeOver();
    if (this.w.bombs > 0) {
      if (!this.w.useBomb()) return;
      this.tweens.add({ targets: this.bombBtn, scale: 0.85, duration: 80, yoyo: true });
    } else if (sdkReady() && !this.race) void this.buyCrate();
    else toast(this, t(this.chapter ? 'jet.noBombs2' : 'jet.noBombs'));
  }

  private async buyCrate() {
    if (this.crates >= MAX_CRATES || this.ended || this.frozen) return;
    this.takeOver();
    // 等大厅确认扣费时把对局停住，免得玩家在弹窗后面被打
    this.frozen = true;
    const { r, via } = await spendVia('extra_moves', undefined, CRATE_GIVES);
    this.frozen = false;
    this.acc = 0;
    if (r !== 'ok') {
      if (r === 'error') toast(this, spendError('extra_moves'));
      return;
    }
    Sfx.play('sun_spend');
    this.crates++;
    const got = via === 'ad' ? CRATE_GIVES.ad : CRATE_GIVES.sun;
    this.w.addBombs(got);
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
    floatText(this, this.bombBtn.x + 40, this.bombBtn.y - 80, `+${got}`, {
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
    // 「看广告永久拥有」：只在真能看广告时提示，一共两次
    const ask =
      this.party || !isAdItem('unlock')
        ? null
        : goldAsk({ trial: this.tried, won, stage: this.endless ? 0 : this.stageN });
    if (ask) markGoldAsked(ask);
    showResult(this, {
      extra: ask
        ? {
            label: t('jet.goldKeep'),
            onClick: (done) => unlockPrompt(this, 'garuda', done),
          }
        : undefined,
      gameId: DEF.gameId,
      stage: this.stageN,
      maxStage: MAX_STAGE,
      endless: this.endless,
      won,
      stars: won ? this.w.stars() : 0,
      score,
      reason: won ? undefined : t('jet.lost'),
    });
  }
}
