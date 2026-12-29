import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { fadeIn, floatText, goto, INK } from '../../../_kit/src/fx';
import {
  ambient,
  bigWin,
  comboBanner,
  flash,
  flyTo,
  isReducedMotion,
  loseFx,
  ring,
  shake,
  vignette,
  type AmbientKind,
} from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { bindPause } from '../../../_kit/src/scenes';
import { payEntry, sdkReady, spend, SunSDK, spendError, canSkip } from '../../../_kit/src/sdk';
import { showRevive } from '../../../_kit/src/stageui';
import { fmtBig } from '../../../_kit/src/td';
import { waveBanner } from '../../../_kit/src/tdui';
import {
  dim,
  iconButton,
  itemChip,
  label,
  makeButton,
  makePanel,
  popIn,
  spendButton,
  cornerButton,
  sunPill,
  toast,
} from '../../../_kit/src/ui';
import { loadoutOf, settle, settleEndless } from '../logic/karkhana';
import {
  EVOS,
  MAHAS,
  SKILL_IDS,
  SKILLS,
  type CardId,
  type EvoId,
  type MahaId,
  type MergeId,
} from '../logic/skills';
import {
  chapterOf,
  makeEndless,
  makeStage,
  MAX_STAGE,
  traitIdOf,
  type ChapterId,
} from '../logic/stage';
import {
  CART_MAX,
  CART_MIN,
  DT,
  STORE_IDS,
  SUN_PACKS,
  W,
  WALL_Y,
  World,
  type Boss,
  type Ev,
  type Ghost,
  type GhostKind,
  type ItemId,
  type StoreId,
} from '../logic/world';
import { loadSave, recordBest, recordMerge, storeSave } from '../store';
import {
  A,
  addChapterBg,
  ART_K,
  ART_R,
  AU,
  roundButton,
  sfx,
  type Img,
  type RoundButton,
} from './common';
import { MAX_SUN_REROLL, mergeCeremony, PickPanel } from './pick';
import { Strikes } from './strikes';

const MAX_REVIVES = 2;
/** Sun 补给箱 / 护墙每局各最多几次。 */
const MAX_CRATES = 3;
const DRAG_GAIN = 1.25;
const CART_S = 0.86;
const BAR_W = 660;
const ADD = Phaser.BlendModes.ADD;
const D = {
  pool: 6,
  shadow: 8,
  elite: 9,
  ghost: 10,
  fog: 20,
  salt: 7,
  bullet: 24,
  orb: 25,
  buddy: 26,
  wall: 30,
  crystal: 29,
  cart: 40,
  drop: 42,
  hud: 600,
} as const;
/** 四章的环境粒子（萤火虫之外再加一种）。 */
const AMBIENT: Record<ChapterId, AmbientKind> = {
  gali: 'dust',
  imli: 'petals',
  talab: 'steam',
  haveli: 'dust',
  mela: 'lights',
};
/** 命中火星的颜色按伤害来源。 */
const HIT_TINT: Partial<Record<string, number>> = {
  bullet: 0xffd98a,
  seed: 0xffc04a,
  bijli: 0xc9b6ff,
  thunder: 0xe0d4ff,
  jugnu: 0xd8ff7a,
  swarm: 0xd8ff7a,
  crystal: 0xd6f6ff,
  hail: 0xbfeeff,
  lance: 0xe9ff9a,
  beam: 0xfff0b0,
  gilli: 0xff9a5a,
};
const DOT = new Set(['burn', 'poison', 'salt', 'pool', 'beam']);

/** 按 id 同步的精灵池：逻辑里没了就回收。 */
class Pool {
  readonly live = new Map<number, Img>();
  private free: Img[] = [];
  private seen = new Set<number>();
  constructor(
    private scene: Phaser.Scene,
    private depth: number,
    private atlas = A,
  ) {}
  begin() {
    this.seen.clear();
  }
  get(id: number, frame: string): [Img, boolean] {
    this.seen.add(id);
    const cur = this.live.get(id);
    if (cur) return [cur, false];
    const im = this.free.pop() ?? this.scene.add.image(0, 0, this.atlas, frame);
    im.setTexture(this.atlas, frame)
      .setDepth(this.depth)
      .setVisible(true)
      .setAlpha(1)
      .setAngle(0)
      .setScale(1)
      .setOrigin(0.5)
      .setFlipX(false)
      .setBlendMode(Phaser.BlendModes.NORMAL)
      .clearTint();
    this.live.set(id, im);
    return [im, true];
  }
  end() {
    for (const [id, im] of this.live) {
      if (this.seen.has(id)) continue;
      this.live.delete(id);
      im.setVisible(false);
      this.free.push(im);
    }
  }
}

/** 一只鬼的画面：身体 + 影子，状态图（冰、火、盾、精英光圈）用到才建。 */
interface View {
  im: Img;
  shadow: Img;
  extra: Partial<Record<'ice' | 'fire' | 'aegis' | 'ring', Img>>;
  flash: number;
  hurt: number;
  frame: string;
  scale: number;
}

/** Bhoot Bhagao 对局。逻辑全在 World，这里只负责输入、画面、音效和 Sun 道具。 */
export class GameScene extends Phaser.Scene {
  private w!: World;
  private stageN = 1;
  private endless = false;
  private party = false;
  private race: RaceCtl | null = null;
  private chapter: ChapterId = 'gali';
  /** 长屏手机：画面比 1280 高，多出来的部分放在上面。屏幕 y = 逻辑 y + oy。 */
  private oy = 0;
  private SH = 1280;
  private acc = 0;
  private slow = 0;
  private ended = false;
  private frozen = false;
  private revives = 0;
  private crates = 0;
  private kavachs = 0;
  private sunRerolls = 0;
  private merges: MergeId[] = [];
  private target: number | null = null;
  private drag: { px: number; sx: number } | null = null;
  private panel: PickPanel | null = null;
  private ceremony = false;
  private queue: MergeId[] = [];

  private fx!: Strikes;
  private views = new Map<number, View>();
  private freeViews: View[] = [];
  private bullets!: Pool;
  private spits!: Pool;
  private orbs!: Pool;
  private clouds!: Pool;
  private pools!: Pool;
  private fogs!: Pool;
  private patakhas!: Pool;
  private kites!: Pool;
  private jugnus!: Pool;
  private drops!: Pool;
  private dropGlow!: Pool;
  private rockets!: Pool;
  private hails!: Pool;
  private beams!: Pool;
  private sweeps = new Map<number, Phaser.GameObjects.Container>();
  private hpBars!: Phaser.GameObjects.Graphics;
  private strings!: Phaser.GameObjects.Graphics;

  private cart!: Phaser.GameObjects.Container;
  private barrel!: Img;
  private kid!: Img;
  private ult!: Img;
  private cartGlow!: Img;
  private recoil = 0;
  private cracks: Img[] = [];
  private salt: Img[] = [];
  private crystals: Img[] = [];
  private dome!: Phaser.GameObjects.Graphics;
  private tintLayer!: Phaser.GameObjects.Rectangle;
  private dhol?: Img;

  private xpBar!: Phaser.GameObjects.Graphics;
  private xpShown = 0;
  private lvText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private waveText!: Phaser.GameObjects.Text;
  private wallBar!: Phaser.GameObjects.Graphics;
  private wallShown = 1;
  private wallTx!: Phaser.GameObjects.Text;
  private bossBar?: Phaser.GameObjects.Container;
  /** 最近几次道具名飘字的时刻，用来错行。 */
  private itemTexts: number[] = [];
  private bossFill?: Phaser.GameObjects.Rectangle;
  private btns = {} as Record<StoreId, RoundButton>;
  private crateChip?: ReturnType<typeof itemChip>;
  private build!: Phaser.GameObjects.Container;
  private buildKey = '';
  private lowWarnAt = 0;
  private combo = 0;
  private comboAt = 0;
  private dmgAt = 0;
  private bossDmg = 0;
  private bossDmgAt = 0;
  private hint?: Phaser.GameObjects.Container;

  constructor() {
    super('Game');
  }

  init(data: { stage?: number; endless?: boolean; party?: boolean }) {
    this.party = !!data.party;
    this.race = null;
    this.endless = !!data.endless || this.party;
    this.stageN = Math.max(1, Math.min(MAX_STAGE, Math.floor(data.stage ?? 1)));
    this.acc = this.slow = this.recoil = 0;
    this.ended = this.frozen = this.ceremony = false;
    this.revives = this.crates = this.kavachs = this.sunRerolls = 0;
    this.merges = [];
    this.queue = [];
    this.target = null;
    this.drag = null;
    this.panel = null;
    this.views = new Map();
    this.freeViews = [];
    this.sweeps = new Map();
    this.cracks = [];
    this.salt = [];
    this.crystals = [];
    this.dhol = undefined;
    this.bossBar = undefined;
    this.itemTexts = [];
    this.crateChip = undefined;
    this.buildKey = '';
    this.combo = this.comboAt = this.lowWarnAt = this.dmgAt = this.bossDmg = this.bossDmgAt = 0;
    this.xpShown = 0;
    this.wallShown = 1;
    this.hint = undefined;
  }

  create() {
    if (!this.party) payEntry(this, { level: this.stageN });
    this.SH = this.scale.height;
    this.oy = this.SH - 1280;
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
    this.w = this.endless
      ? new World(null, {
          endless: makeEndless(seed, this.party ? 'party' : 'endless'),
          cardSeed: seed,
        })
      : new World(makeStage(this.stageN), { loadout: loadoutOf(loadSave()), cardSeed: seed });
    this.chapter = this.endless ? 'mela' : chapterOf(this.stageN);

    addChapterBg(this, this.chapter, 0.92);
    ambient(this, 'fireflies', { depth: 5, count: 12 });
    ambient(this, AMBIENT[this.chapter], { depth: 5 });
    vignette(this, { depth: 21, strength: 0.2 });
    this.tintLayer = this.add.rectangle(0, 0, W, this.SH, 0x3a7bd5, 0).setOrigin(0).setDepth(22);

    this.fx = new Strikes(this);
    this.bullets = new Pool(this, D.bullet);
    this.spits = new Pool(this, D.bullet - 1);
    this.orbs = new Pool(this, D.orb);
    this.clouds = new Pool(this, D.pool);
    this.pools = new Pool(this, D.pool - 0.5);
    this.fogs = new Pool(this, D.fog);
    this.patakhas = new Pool(this, 27);
    this.kites = new Pool(this, 28);
    this.jugnus = new Pool(this, 41);
    this.dropGlow = new Pool(this, D.drop - 0.5);
    this.drops = new Pool(this, D.drop, AU);
    this.rockets = new Pool(this, 44);
    this.hails = new Pool(this, 44);
    this.beams = new Pool(this, 43);
    this.hpBars = this.add.graphics().setDepth(19);
    this.strings = this.add.graphics().setDepth(27.5);

    this.buildWall();
    this.buildCart();
    this.buildHud();
    this.bindInput();
    this.sync(0);
    this.intro();
  }

  // ───────────────────────── 墙和炮车

  private buildWall() {
    const y = 1048 + this.oy;
    this.add.image(0, y, A, 'wall').setOrigin(0).setDepth(D.wall);
    for (let i = 1; i <= 3; i++)
      this.cracks.push(
        this.add
          .image(0, y, A, `wall_crack_${i}`)
          .setOrigin(0)
          .setDepth(D.wall + 0.1)
          .setVisible(false),
      );
    // 墙头油灯：火苗闪
    for (let i = 0; i < 5; i++) {
      const x = 48 + i * 156;
      const glow = this.add
        .image(x, y - 12, 'fx-soft')
        .setTint(0xffa63c)
        .setBlendMode(ADD)
        .setAlpha(0.5)
        .setScale(0.8)
        .setDepth(D.wall + 0.2);
      this.add
        .image(x, y - 4, A, 'diya')
        .setScale(0.72)
        .setDepth(D.wall + 0.3);
      this.tweens.add({
        targets: glow,
        alpha: 0.25,
        scale: 0.65,
        duration: 340 + i * 57,
        yoyo: true,
        repeat: -1,
      });
    }
    for (let i = 0; i < 3; i++)
      this.salt.push(
        this.add
          .image(i * 240, 0, A, 'salt_line')
          .setOrigin(0, 0.5)
          .setDepth(D.salt)
          .setVisible(false),
      );
    this.dome = this.add.graphics().setDepth(D.wall + 6);
  }

  private buildCart() {
    this.cartGlow = this.add
      .image(0, 0, 'fx-soft')
      .setTint(0xff8a2a)
      .setBlendMode(ADD)
      .setScale(2.4)
      .setVisible(false);
    this.kid = this.add.image(-62, -4, A, 'chhotu').setScale(0.92);
    this.barrel = this.add.image(0, -22, A, 'barrel_0').setOrigin(0.5, 0.788);
    this.ult = this.add.image(0, -66, A, 'cannon_ult').setVisible(false);
    const body = this.add.image(0, 0, A, 'cart');
    this.cart = this.add
      .container(this.w.cart.x, this.w.cart.y + this.oy, [
        this.cartGlow,
        this.kid,
        this.barrel,
        this.ult,
        body,
      ])
      .setScale(CART_S)
      .setDepth(D.cart);
    this.tweens.add({
      targets: this.kid,
      scaleY: 0.96,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
  }

  // ───────────────────────── HUD

  private buildHud() {
    if (!this.race) {
      const open = bindPause(this, {
        home: 'Menu',
        restart: () =>
          this.scene.restart(this.endless ? { endless: true } : { stage: this.stageN }),
      });
      iconButton(this, 48, 50, 'btn_pause', open, 68).setDepth(D.hud);
      sunPill(this, W - 232, 50).setDepth(D.hud);
      label(this, 94, 36, this.endless ? t('td.endless') : t('td.stage', { n: num(this.stageN) }), {
        size: 30,
        color: '#FFF4DC',
        maxWidth: 190,
      })
        .setOrigin(0, 0.5)
        .setDepth(D.hud);
      this.waveText = label(this, 94, 68, '', { size: 23, color: '#D9D2FF' });
      this.scoreText = label(this, 390, 50, '0', { size: 36, color: '#FFFFFF' });
    } else {
      this.waveText = label(this, 60, 150, '', { size: 23, color: '#D9D2FF' });
      this.scoreText = label(this, W - 70, 150, '0', { size: 30, color: '#FFFFFF' });
    }
    this.waveText.setOrigin(0, 0.5).setDepth(D.hud);
    this.scoreText.setDepth(D.hud);

    // 经验条：左边等级徽章
    this.xpBar = this.add.graphics().setDepth(D.hud);
    this.add
      .image(36, 110, AU, 'xp_ui')
      .setScale(1.05)
      .setDepth(D.hud + 2);
    this.lvText = label(this, 60, 126, '1', { size: 24, color: '#FFFFFF' }).setDepth(D.hud + 3);
    this.build = this.add.container(0, this.race ? 190 : 156).setDepth(D.hud);

    // 墙血条：贴在墙面上
    this.wallBar = this.add.graphics().setDepth(D.wall + 1);
    this.wallTx = label(this, W - 16, 1128 + this.oy, '', { size: 22, color: '#FFFFFF' })
      .setOrigin(1, 0.5)
      .setDepth(D.wall + 2);

    // 道具栏
    const y = this.SH - 56;
    const xs = [66, 178, 290, 402];
    STORE_IDS.forEach((id, i) => {
      this.btns[id] = roundButton(this, xs[i]!, y, `it_${id}`, 86, () => this.tapItem(id)).setDepth(
        D.hud,
      );
    });
    if (sdkReady() && !this.race)
      this.crateChip = itemChip(
        this,
        W - 72,
        y - 14,
        'extra_moves',
        undefined,
        () => void this.buyCrate(),
        70,
      ).setDepth(D.hud);
  }

  private refreshHud(dt: number) {
    const w = this.w;
    const k = Math.min(1, dt * 10);
    // 经验条平滑追
    const xp = Math.min(1, w.xp / Math.max(1, w.xpNeed));
    this.xpShown = xp < this.xpShown - 0.02 ? xp : this.xpShown + (xp - this.xpShown) * k;
    const g = this.xpBar.clear();
    const bx = 34;
    g.fillStyle(0x120c30, 0.75).fillRoundedRect(bx, 98, BAR_W, 24, 12);
    const pw = BAR_W * this.xpShown;
    if (pw > 12) {
      g.fillStyle(0x6fd62a, 1).fillRoundedRect(bx, 98, pw, 24, 12);
      g.fillStyle(0xd8ff8a, 0.75).fillRoundedRect(bx + 4, 101, Math.max(4, pw - 8), 7, 3.5);
    }
    g.lineStyle(3, 0xffc93c, 0.95).strokeRoundedRect(bx, 98, BAR_W, 24, 12);
    this.setText(this.lvText, `${w.level + 1}`);
    this.setText(this.scoreText, num(w.score));
    this.race?.report(w.score);
    const wn = this.endless
      ? t('td.waveN', { n: num(Math.max(1, w.wave)) })
      : t('td.waveOf', { n: num(Math.max(1, w.wave)), m: num(w.waveTotal) });
    this.setText(this.waveText, wn);

    // 墙
    const f = Math.max(0, w.wall / w.wallMax);
    this.wallShown += (f - this.wallShown) * k;
    const wb = this.wallBar.clear();
    const y = 1119 + this.oy;
    wb.fillStyle(0x1d1440, 0.9).fillRoundedRect(14, y, W - 28, 18, 9);
    if (this.wallShown > f + 0.004)
      wb.fillStyle(0xffffff, 0.85).fillRoundedRect(17, y + 3, (W - 34) * this.wallShown, 12, 6);
    if (f > 0.02)
      wb.fillStyle(f > 0.5 ? 0x5bd06a : f > 0.25 ? 0xffb02e : 0xff4e5e, 1).fillRoundedRect(
        17,
        y + 3,
        (W - 34) * f,
        12,
        6,
      );
    wb.lineStyle(3, 0xffe2a0, 0.9).strokeRoundedRect(14, y, W - 28, 18, 9);
    this.setText(this.wallTx, `${num(Math.ceil(f * 100))}%`);
    this.cracks.forEach((c, i) => c.setVisible(f < [0.75, 0.5, 0.25][i]!));

    for (const id of STORE_IDS)
      this.btns[id].count(w.items[id], !!this.crateChip && this.canBuy(id));
    this.crateChip?.setEnabled(this.crates < MAX_CRATES);
    if (w.boss && this.bossFill) this.bossFill.width = 480 * Math.max(0, w.boss.hp / w.boss.maxHp);
    this.refreshBuild();
  }

  private setText(tx: Phaser.GameObjects.Text, s: string) {
    if (tx.text !== s) tx.setText(s);
  }

  /** 左上一排小图标：现在的构筑。合成后材料收起，只显示合成品。 */
  private refreshBuild() {
    const b = this.w.build;
    const hide = new Set<string>();
    const ids: string[] = [];
    for (const m of Object.keys(b.maha) as MahaId[]) {
      ids.push(m);
      hide.add(MAHAS[m].a).add(MAHAS[m].b);
      hide.add(EVOS[MAHAS[m].a].a).add(EVOS[MAHAS[m].b].a);
    }
    for (const e of Object.keys(b.evo) as EvoId[]) {
      hide.add(EVOS[e].a);
      if (!hide.has(e)) ids.push(e);
    }
    for (const s of SKILL_IDS)
      if (this.w.lv(s) > 0 && SKILLS[s].max > 0 && !hide.has(s)) ids.push(s);
    const key = ids.map((i) => `${i}${this.w.lv(i as never) || ''}`).join();
    if (key === this.buildKey) return;
    this.buildKey = key;
    this.build.removeAll(true);
    const step = Math.min(50, (W - 60) / Math.max(1, ids.length));
    ids.forEach((id, i) => {
      const im = this.add.image(40 + i * step, 0, AU, `sk_${id}`);
      const big = id in MAHAS ? 54 : id in EVOS ? 48 : 42;
      im.setScale(big / im.height);
      this.build.add(im);
      const lv = id in SKILLS ? this.w.lv(id as never) : 0;
      if (lv)
        this.build.add(
          label(this, 54 + i * step, 15, `${lv}`, {
            size: 18,
            color: lv >= 5 ? '#FFC93C' : '#FFFFFF',
            strokeThickness: 4,
          }),
        );
    });
  }

  private showBossBar(b: Boss) {
    this.bossBar?.destroy();
    const bg = this.add.rectangle(0, 0, 494, 26, 0x1d1440, 0.92).setStrokeStyle(4, 0xffc93c, 1);
    this.bossFill = this.add
      .rectangle(-240, 0, 480, 16, b.mini ? 0xff9f1c : 0xff3f6a)
      .setOrigin(0, 0.5);
    const face = this.add.image(-278, 0, A, `boss_${b.arche}`);
    face.setScale(84 / face.height);
    const name = label(this, 0, -30, t(`bhoot.boss.${b.arche}`), { size: 27, color: '#FFE08A' });
    this.bossBar = this.add
      .container(W / 2 + 24, this.race ? 262 : 230, [bg, this.bossFill, name, face])
      .setDepth(D.hud)
      .setScale(0);
    this.tweens.add({ targets: this.bossBar, scale: 1, duration: 340, ease: 'Back.Out' });
  }

  // ───────────────────────── 开场和教学

  private intro() {
    if (this.party) return;
    if (!this.endless) {
      waveBanner(
        this,
        `${t('td.stage', { n: num(this.stageN) })} · ${t(`bhoot.trait.${traitIdOf(this.stageN)}.n`)}`,
        false,
      );
    }
    if (this.stageN !== 1 || this.endless) return;
    // 第 1 关：手指左右拖的演示，动过炮车就收起
    const y = 940 + this.oy;
    const bg = this.add.graphics();
    bg.fillStyle(0x1a1444, 0.86).fillRoundedRect(-310, -58, 620, 116, 30);
    bg.lineStyle(4, 0xffc93c, 1).strokeRoundedRect(-310, -58, 620, 116, 30);
    const tx = label(this, 0, -18, t('bhoot.tutorial'), { size: 28, wrap: 580, maxWidth: 580 });
    tx.setPosition(0, -14);
    const hand = this.add.text(0, 38, '👆', { fontSize: '48px' }).setOrigin(0.5, 0.2);
    this.hint = this.add.container(W / 2, y, [bg, tx, hand]).setDepth(D.hud + 5);
    this.tweens.add({
      targets: hand,
      x: { from: -150, to: 150 },
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    this.time.delayedCall(9000, () => this.hideHint());
  }

  private hideHint() {
    const h = this.hint;
    if (!h) return;
    this.hint = undefined;
    this.tweens.add({ targets: h, alpha: 0, duration: 250, onComplete: () => h.destroy() });
  }

  // ───────────────────────── 输入

  private bindInput() {
    this.input.on(
      'pointerdown',
      (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        if (over.length || this.ended || this.panel || this.ceremony) return;
        this.drag = { px: p.x, sx: this.target ?? this.w.cart.x };
      },
    );
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.drag || !p.isDown) return;
      const x = this.drag.sx + (p.x - this.drag.px) * DRAG_GAIN;
      this.target = Phaser.Math.Clamp(x, CART_MIN, CART_MAX);
      // 拖过头了：把起点跟着挪，往回拖立刻有反应
      if (x !== this.target) this.drag = { px: p.x, sx: this.target };
      if (Math.abs(p.x - this.drag.px) > 30) this.hideHint();
    });
    const up = () => {
      this.drag = null;
      this.target = null;
    };
    this.input.on('pointerup', up);
    this.input.on('pointerupoutside', up);
    const keys = this.input.keyboard?.addKeys('A,D,LEFT,RIGHT') as
      Record<string, Phaser.Input.Keyboard.Key> | undefined;
    if (keys) {
      const tick = () => {
        const k = +(keys.D!.isDown || keys.RIGHT!.isDown) - +(keys.A!.isDown || keys.LEFT!.isDown);
        if (this.drag) return;
        this.target = k ? this.w.cart.x + k * 60 : null;
        if (k) this.hideHint();
      };
      this.events.on('update', tick);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.events.off('update', tick));
    }
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      const i = ['1', '2', '3', '4'].indexOf(e.key);
      if (i >= 0 && !this.panel && !this.ceremony && this.w.state === 'play')
        this.tapItem(STORE_IDS[i]!);
    });
  }

  // ───────────────────────── 每帧

  override update(_t: number, delta: number) {
    const real = Math.min(0.1, delta / 1000);
    this.panel?.update(real);
    if (this.frozen || this.ended) return;
    if (this.slow > 0) this.slow -= real;
    this.acc += real * (this.slow > 0 ? 0.3 : 1);
    let steps = 0;
    while (this.acc >= DT && steps < 6) {
      this.acc -= DT;
      steps++;
      for (const e of this.w.step(this.target)) this.onEvent(e);
      if (this.w.state !== 'play') break;
    }
    if (steps >= 6) this.acc = 0;
    if (this.combo && this.time.now - this.comboAt > 1800) this.combo = 0;
    this.sync(real);
    this.flow();
  }

  /** 选卡 / 合成演出的先后：先演完合成，再开（或再出一批）卡。 */
  private flow() {
    if (this.panel || this.ceremony || this.ended) return;
    const id = this.queue.shift();
    if (id) {
      this.ceremony = true;
      this.merges.push(id);
      mergeCeremony(this, id, {
        first: recordMerge(id),
        fast: !!this.race,
        onDone: () => {
          this.ceremony = false;
          this.refreshHud(0);
        },
      });
      return;
    }
    if (this.w.state !== 'pick') return;
    this.drag = null;
    this.target = null;
    this.hideHint();
    this.panel = new PickPanel(this, this.w, {
      race: !!this.race,
      sunRerolls: () => this.sunRerolls,
      onSunReroll: () => this.sunRerolls++,
      onPick: (c) => {
        this.panel = null;
        this.acc = 0;
        this.kid.setFrame('chhotu_cheer');
        this.time.delayedCall(600, () => this.kid.setFrame('chhotu'));
        if (!c.evo && !c.maha)
          floatText(this, this.cart.x, this.cart.y - 130, t(`bhoot.sk.${c.id as CardId}.n`), {
            size: 34,
            color: '#FFC93C',
            depth: 61,
          });
      },
    });
  }

  private sync(dt: number) {
    const w = this.w;
    const oy = this.oy;
    const now = this.time.now;

    // 炮车
    this.cart.setPosition(w.cart.x, w.cart.y + oy);
    this.recoil = Math.max(0, this.recoil - dt * 9);
    const bf = `barrel_${w.barrel}`;
    if (this.barrel.frame.name !== bf) this.barrel.setFrame(bf);
    this.barrel.setRotation(w.aim + Math.PI / 2).setY(-22 + this.recoil * 9);
    this.barrel.setTint(w.jam > 0 ? 0x8888aa : 0xffffff);
    this.barrel.setX(w.jam > 0 ? Math.sin(now / 20) * 3 : 0);
    this.cartGlow.setVisible(w.joshT > 0).setAlpha(0.55 + Math.sin(now / 60) * 0.25);

    this.syncGhosts(now, dt);

    // 子弹
    this.bullets.begin();
    for (const b of w.bullets) {
      const frame =
        b.look === 'gilli'
          ? 'gilli_ball'
          : b.look === 'crystal'
            ? 'freeze_shard'
            : b.look === 'big'
              ? 'b_mirchi_big'
              : b.look === 'fire' && b.seed
                ? 'b_seed'
                : `b_${b.look}`;
      const [im, fresh] = this.bullets.get(b.id, frame);
      if (fresh) {
        if (b.ball) im.setScale((b.r * 2.3) / 84);
        else if (b.look === 'crystal') im.setScale(0.85);
        else im.setScale(b.seed ? 0.8 : 0.72);
        if (b.seed && b.look === 'fire') im.setTint(0xff8a3a);
      }
      im.setPosition(b.x, b.y + oy);
      im.setRotation(b.ball ? now / 90 : b.angle + Math.PI / 2);
      if (b.ball && Math.random() < 0.5) this.fx.ember(b.x, b.y + oy);
      else if (b.look === 'fire' && !b.seed && Math.random() < 0.12)
        this.fx.ember(b.x, b.y + 16 + oy);
    }
    this.bullets.end();

    this.spits.begin();
    for (const s of w.spits) {
      const [im, fresh] = this.spits.get(s.id, `sp_${s.kind}`);
      if (fresh) im.setScale(0.9);
      const lift = s.kind === 'pod' ? Math.sin(Math.PI * s.p) * 46 : 0;
      im.setPosition(s.x, s.y - lift + oy);
      if (s.kind === 'pin' || s.kind === 'pod') im.setRotation(now / 130);
      else if (s.kind === 'bolt') im.setRotation(Math.atan2(s.vy, s.vx) - Math.PI / 2);
      else
        im.setScale(0.9 + Math.sin(now / 90 + s.id) * 0.06, 0.9 - Math.sin(now / 90 + s.id) * 0.06);
    }
    this.spits.end();

    this.orbs.begin();
    for (const o of w.orbs) {
      const [im] = this.orbs.get(o.id, 'xp');
      im.setPosition(o.x, o.y + oy).setScale(0.7 + Math.sin(now / 80 + o.id) * 0.12);
    }
    this.orbs.end();

    this.clouds.begin();
    for (const c of w.clouds) {
      const [im] = this.clouds.get(c.id, 'garlic_cloud');
      im.setPosition(c.x, c.y + oy)
        .setScale((c.r * 2.1 * (1 + Math.sin(now / 240 + c.id) * 0.05)) / 128)
        .setAlpha(Math.min(0.62, c.life * 0.8))
        .setAngle(Math.sin(now / 500 + c.id) * 8);
    }
    this.clouds.end();
    this.pools.begin();
    for (const p of w.pools) {
      const [im] = this.pools.get(p.id, 'chutney');
      const grow = Math.min(1, (p.dur - p.life) * 5);
      const s = (p.r * 2.25) / 220;
      im.setPosition(p.x, p.y + oy)
        .setScale(s * grow * (1 + Math.sin(now / 150) * 0.03), s * grow)
        .setAlpha(Math.min(1, p.life * 1.6));
      if (Math.random() < 0.12)
        this.fx.smokeAt(p.x + Phaser.Math.Between(-60, 60) * s, p.y - 10 + oy, 1);
    }
    this.pools.end();
    this.fogs.begin();
    for (const f of w.fogs) {
      const [im] = this.fogs.get(f.id, 'fog');
      im.setPosition(f.x + Math.sin(now / 900 + f.id) * 14, f.y + oy)
        .setScale((f.r * 2.5) / 320, (f.r * 2.2) / 220)
        .setAlpha(Math.min(0.82, f.life * 0.8));
    }
    this.fogs.end();

    // 伙伴
    this.strings.clear();
    this.kites.begin();
    for (const k of w.kites) {
      const [im, fresh] = this.kites.get(k.id, 'patang');
      if (fresh) im.setScale(0.62);
      const ky = k.y + oy + Math.sin(now / 420 + k.id) * 8;
      im.setPosition(k.x, ky).setAngle(Math.sin(now / 520 + k.id * 2) * 14);
      this.strings.lineStyle(2, 0xffffff, 0.35);
      this.strings.lineBetween(k.x, ky + 26, w.cart.x + 40, w.cart.y - 10 + oy);
    }
    this.kites.end();
    this.jugnus.begin();
    for (const j of w.jugnus) {
      const [im] = this.jugnus.get(j.id, 'jugnu');
      im.setPosition(j.x, j.y + oy).setScale(0.62 + Math.sin(now / 45 + j.id) * 0.05);
    }
    this.jugnus.end();
    this.patakhas.begin();
    for (const p of w.patakhas) {
      const [im, fresh] = this.patakhas.get(p.id, 'patakha');
      if (fresh) im.setScale(0.7);
      im.setPosition(p.x, p.y - Math.sin(Math.PI * p.p) * 40 + oy).setRotation(now / 110);
    }
    this.patakhas.end();

    // 掉落
    this.drops.begin();
    this.dropGlow.begin();
    for (const d of w.drops) {
      const chest = d.kind === 'chest';
      const [im] = this.drops.get(d.id, chest ? 'chest' : `it_${d.kind}`);
      im.setPosition(d.x, d.y + oy).setScale(
        (chest ? 0.72 : 0.6) * (1 + Math.sin(now / 160 + d.id) * 0.05),
      );
      const [gl, fresh] = this.dropGlow.get(d.id, 'xp');
      if (fresh)
        gl.setTexture('fx-rays')
          .setBlendMode(ADD)
          .setTint(chest ? 0xffc93c : 0xfff0b0);
      gl.setPosition(d.x, d.y + oy)
        .setScale(chest ? 0.42 : 0.28)
        .setRotation(now / 700)
        .setAlpha(0.8);
    }
    this.drops.end();
    this.dropGlow.end();

    // 终极：火箭、冰雹、光炮、横扫
    this.rockets.begin();
    for (const r of w.rockets) {
      const [im, fresh] = this.rockets.get(r.id, 'rocket');
      const y = r.y + oy;
      if (fresh)
        im.setScale(0.62)
          .setData('y', y - 1)
          .setData('x', r.x);
      const ox = im.getData('x') as number;
      const py = im.getData('y') as number;
      if (Math.abs(r.x - ox) + Math.abs(y - py) > 0.5)
        im.setRotation(Math.atan2(y - py, r.x - ox) + Math.PI / 2);
      im.setData('x', r.x).setData('y', y).setPosition(r.x, y);
      this.fx.ember(r.x, y + 10);
    }
    this.rockets.end();
    this.hails.begin();
    for (const h of w.hails) {
      const [im, fresh] = this.hails.get(h.id, 'hail');
      if (fresh) im.setScale(0.7);
      im.setPosition(h.x, h.y + oy);
    }
    this.hails.end();
    this.syncBeams(now);
    this.syncSweeps(now);

    // 场地状态
    const salt = w.salt;
    this.salt.forEach((s, i) => {
      s.setVisible(!!salt);
      if (salt) s.setPosition(i * 240, salt.y + oy).setScale(1, salt.h / 46);
    });
    if (salt && Math.random() < 0.06) this.fx.saltAt(Math.random() * W, salt.y + oy);
    if (this.crystals.length && w.crystalT <= 0) {
      for (const c of this.crystals.splice(0))
        this.tweens.add({
          targets: c,
          scaleY: 0,
          duration: 180,
          onComplete: () => c.destroy(),
        });
    }
    this.syncOverlay(now, dt);
    if (w.lv('dhol') > 0) {
      this.dhol ??= this.add
        .image(0, 0, A, 'dhol')
        .setScale(0.56)
        .setDepth(D.cart + 0.5);
      const side = w.cart.x > W - 150 ? -96 : 96;
      this.dhol.setPosition(w.cart.x + side, w.cart.y + 14 + oy);
    }
    this.refreshHud(dt);
  }

  /** 全屏氛围：冰冻泛蓝、双倍火力泛橙、雷暴变暗、护墙罩子。 */
  private syncOverlay(now: number, dt: number) {
    const w = this.w;
    const [c, a] =
      w.freezeT > 0
        ? [0x7fd8ff, 0.2]
        : w.stormT > 0
          ? [0x131a52, 0.34]
          : w.joshT > 0
            ? [0xff7a1c, 0.08 + Math.sin(now / 90) * 0.03]
            : w.melaT > 0
              ? [0xff5fb0, 0.08]
              : [this.tintLayer.fillColor, 0];
    this.tintLayer.fillColor = c;
    this.tintLayer.fillAlpha += (a - this.tintLayer.fillAlpha) * Math.min(1, dt * 8);
    const g = this.dome.clear();
    if (w.kavachT > 0 || w.invuln > 0.05) {
      const left = Math.max(w.kavachT, w.invuln);
      const al =
        Math.min(1, left) *
        (0.65 + Math.sin(now / 130) * 0.15) *
        (left < 1.2 && now % 240 < 120 ? 0.4 : 1);
      const y = WALL_Y - 40 + this.oy;
      for (let i = 0; i < 4; i++) {
        g.lineStyle(9 - i * 2, i % 2 ? 0xffffff : 0x6fe6ff, al * (0.9 - i * 0.15));
        g.beginPath();
        g.arc(W / 2, y + 900 - i * 7, 940, -Math.PI / 2 - 0.42, -Math.PI / 2 + 0.42);
        g.strokePath();
      }
      g.fillStyle(0x6fe6ff, al * 0.14).fillRect(0, y, W, 62);
    }
  }

  private syncBeams(now: number) {
    const w = this.w;
    this.beams.begin();
    let ult = false;
    for (const b of w.beams) {
      const [im, fresh] = this.beams.get(b.id, 'lance');
      const y = w.cart.y - 60 + this.oy;
      if (fresh) im.setOrigin(0.5, 1).setBlendMode(ADD);
      const h = (y + 30) / 512;
      if (!b.big) {
        im.setPosition(b.x, y).setScale((b.w * 1.4) / 96, h);
        im.setAlpha(Math.min(1, b.life / Math.max(0.01, b.dur)));
        continue;
      }
      ult = true;
      if (b.charge > 0) {
        // 蓄力：一条细线越来越亮
        im.setPosition(b.x, y).setScale(0.12 + Math.random() * 0.05, h);
        im.setAlpha(0.35 + Math.random() * 0.3);
      } else {
        const end = Math.min(1, b.life * 5);
        im.setPosition(b.x + Math.sin(now / 13) * 3, y);
        im.setScale(((b.w * 1.75) / 96) * end * (1 + Math.sin(now / 24) * 0.07), h).setAlpha(1);
        if (!isReducedMotion()) shake(this, { intensity: 0.003, ms: 60 });
        if (Math.random() < 0.6)
          this.fx.ember(b.x + Phaser.Math.Between(-b.w / 2, b.w / 2), Math.random() * y);
      }
    }
    this.beams.end();
    this.ult.setVisible(ult);
    this.barrel.setVisible(!ult);
  }

  private syncSweeps(now: number) {
    const seen = new Set<number>();
    for (const s of this.w.sweeps) {
      seen.add(s.id);
      let c = this.sweeps.get(s.id);
      if (!c) {
        c = this.add.container(0, 0).setDepth(42.5);
        if (s.kind === 'jungle') {
          const band = this.add
            .image(W / 2, 0, 'fx-soft')
            .setDisplaySize(W * 1.7, s.h * 2.6)
            .setTint(0xa8ff4a)
            .setBlendMode(ADD)
            .setAlpha(0.7);
          c.add(band);
          for (let i = 0; i < 26; i++)
            c.add(
              this.add
                .image((i / 25) * W, 0, A, 'jugnu')
                .setScale(0.55 + (i % 3) * 0.14)
                .setData('i', i),
            );
        } else {
          for (let i = 0; i < 12; i++)
            c.add(
              this.add
                .image(i * 65 + 4, 0, A, 'crystal')
                .setOrigin(0.5, 0.8)
                .setScale(0.95, 0.8 + (i % 3) * 0.24)
                .setData('i', i),
            );
        }
        this.sweeps.set(s.id, c);
      }
      c.setY(s.y + this.oy).setAlpha(Math.min(1, s.life * 4));
      if (s.kind === 'jungle')
        for (const o of c.list as Img[]) {
          const i = o.getData('i') as number | undefined;
          if (i === undefined) continue;
          o.setPosition(
            (i / 25) * W + Math.sin(now / 130 + i * 2.1) * 26,
            Math.sin(now / 110 + i * 1.7) * s.h * 0.5,
          );
        }
      else if (Math.random() < 0.5) this.fx.frostAt(Math.random() * W, s.y - 20 + this.oy, 1);
    }
    for (const [id, c] of this.sweeps)
      if (!seen.has(id)) {
        this.sweeps.delete(id);
        c.destroy();
      }
  }

  // ───────────────────────── 小鬼

  private viewOf(g: Ghost): View {
    let v = this.views.get(g.id);
    if (v) return v;
    v = this.freeViews.pop() ?? {
      im: this.add.image(0, 0, A, 'g_chhota'),
      shadow: this.add.image(0, 0, 'fx-soft').setTint(0x1a0f3a).setDepth(D.shadow),
      extra: {},
      flash: 0,
      hurt: 0,
      frame: '',
      scale: 1,
    };
    v.im.setVisible(true).setAlpha(1).setAngle(0).setFlipX(false).clearTint();
    v.shadow.setVisible(true);
    v.flash = v.hurt = 0;
    v.frame = '';
    v.scale = (g.r * ART_K) / ART_R[g.kind];
    v.im.setOrigin(0.5, g.kind === 'lamboo' ? 0.6 : 0.5);
    this.views.set(g.id, v);
    return v;
  }

  private extra(v: View, k: keyof View['extra'], on: boolean, frame: string): Img | null {
    let im = v.extra[k];
    if (!on) {
      im?.setVisible(false);
      return null;
    }
    im ??= v.extra[k] = this.add.image(0, 0, A, frame);
    return im.setVisible(true);
  }

  private baseFrame(g: Ghost) {
    if (g.kind === 'boss') return `boss_${(g as Boss).arche}`;
    if (g.kind === 'matka' && !g.armored) return 'g_matka_bare';
    return `g_${g.kind}`;
  }

  private syncGhosts(now: number, dt: number) {
    const w = this.w;
    const iced = w.freezeT > 0;
    const bars = this.hpBars.clear();
    const seen = new Set<number>();
    for (const g of w.ghosts) {
      if (g.dead) continue;
      seen.add(g.id);
      const v = this.viewOf(g);
      const boss = g.kind === 'boss';
      const still = g.frozen > 0 || (iced && !boss) || g.stun > 0;
      const base = this.baseFrame(g);
      const frame = v.hurt > now || g.stun > 0 ? `${base}_hit` : base;
      if (frame !== v.frame) v.im.setFrame((v.frame = frame));

      // 活着的感觉：上下浮动 + 挤压 + 顺着移动方向歪一点；啃墙时往前一顶一顶
      const ph = g.id * 1.7;
      const bob = still ? 0 : Math.sin(g.age * (g.kind === 'ullu' ? 9 : 4) + ph);
      const lunge = g.biting && !still ? Math.max(0, Math.sin(g.age * 9)) * 9 : 0;
      const act = boss ? (g as Boss).act : 'idle';
      const wind = act === 'windup' ? Math.sin(now / 22) * 5 : 0;
      const y = g.y + this.oy;
      v.im.setPosition(g.x + wind, y + bob * (boss ? 6 : 4) + lunge);
      const sq = bob * 0.035 + (act === 'windup' ? 0.09 : 0);
      const s = v.scale;
      v.im.setScale(s * (1 + sq), s * (1 - sq));
      const tilt = still ? 0 : Phaser.Math.Clamp(g.vx * 0.035, -13, 13);
      v.im.angle += (tilt - v.im.angle) * Math.min(1, dt * 10);
      if (g.kind === 'jhaadu') v.im.setFlipX(g.vx > 0);
      const depth = D.ghost + Phaser.Math.Clamp(g.y, 0, 1100) * 0.007 + (boss ? 0.5 : 0);
      v.im.setDepth(depth);
      // 从雾里慢慢显形；躲在雾巨人的雾里就淡掉
      const show = boss ? 1 : Phaser.Math.Clamp((g.y + 50) / 110, 0, 1);
      v.im.setAlpha(show * (g.hidden ? 0.4 : 1));
      v.shadow
        .setPosition(g.x, y + g.r * 1.35)
        .setScale((g.r * 3) / 128, (g.r * 1.05) / 128)
        .setAlpha(0.6 * show);

      // Boss 个头大，整块刷白太晃眼，只染一层红
      if (v.flash > now) {
        if (boss) v.im.setTint(0xff9d9d);
        else v.im.setTintFill(0xffffff);
      } else if (still && g.stun <= 0) v.im.setTint(0x9fdcff);
      else if (g.slowT > 0) v.im.setTint(0xb8e0ff);
      else if (g.poison > 0) v.im.setTint(0xb6f29a);
      else if (g.burn > 0) v.im.setTint(0xffc9a0);
      else v.im.clearTint();

      const ice = this.extra(v, 'ice', still && g.stun <= 0, 'ice_crust');
      ice
        ?.setPosition(g.x, y)
        .setScale((g.r * 3.1) / 122)
        .setAlpha(0.82)
        .setDepth(depth + 0.01);
      const fire = this.extra(v, 'fire', g.burn > 0, 'fire_0');
      fire
        ?.setFrame(`fire_${(Math.floor(now / 70) + g.id) % 4}`)
        .setOrigin(0.5, 0.9)
        .setPosition(g.x + g.r * 0.5, y - g.r * 0.35)
        .setScale((g.r * 1.75) / 84)
        .setDepth(depth + 0.02);
      const ae = this.extra(v, 'aegis', g.shield > 0, 'aegis');
      ae?.setPosition(g.x, y)
        .setScale(((g.r * 1.7) / 74) * (1 + Math.sin(now / 160 + ph) * 0.04))
        .setAlpha(0.8)
        .setDepth(depth + 0.03);
      const el = this.extra(v, 'ring', g.elite, 'elite_ring');
      el?.setPosition(g.x, y + g.r * 1.1)
        .setScale(((g.r * 3.4) / 192) * (1 + Math.sin(now / 200) * 0.06))
        .setDepth(D.elite);

      if (!boss && g.hp < g.maxHp && (g.elite || g.maxHp > w.dmg * 5)) {
        const bw = g.r * 2.2;
        const by = y - g.r * (g.kind === 'lamboo' ? 3 : 1.95);
        bars.fillStyle(0x1d1440, 0.85).fillRect(g.x - bw / 2 - 2, by - 2, bw + 4, 10);
        bars.fillStyle(g.elite ? 0xffc93c : 0xff5a78, 1);
        bars.fillRect(g.x - bw / 2, by, bw * Math.max(0, g.hp / g.maxHp), 6);
      }
    }
    for (const [id, v] of this.views) {
      if (seen.has(id)) continue;
      this.views.delete(id);
      v.im.setVisible(false);
      v.shadow.setVisible(false);
      for (const e of Object.values(v.extra)) e?.setVisible(false);
      this.freeViews.push(v);
    }
  }

  // ───────────────────────── 事件 → 音效和特效

  private onEvent(e: Ev) {
    const oy = this.oy;
    const fx = this.fx;
    switch (e.t) {
      case 'wave':
        if (e.kind === 'horde') {
          waveBanner(this, t('bhoot.horde'), true);
          sfx('giggle', 500);
        } else if (e.kind === 'elite') {
          waveBanner(this, t('bhoot.elite'), false);
          sfx('warn', 500, 0.6);
        }
        break;
      case 'segment':
        if (e.n > 0) waveBanner(this, t('bhoot.segment', { n: num(e.n + 1) }), false);
        break;
      case 'spawn':
        if (e.elite) sfx('giggle', 900, 0.7);
        break;
      case 'shoot': {
        this.recoil = 1;
        sfx('shoot', 90, 0.22, 3);
        const x = e.x + Math.cos(e.angle) * 62;
        const y = this.w.cart.y - 20 + Math.sin(e.angle) * 88 + oy;
        fx.shot(A, 'muzzle', x, y, {
          scale: 0.45,
          to: 0.75,
          angle: Math.random() * 360,
          ms: 80,
          depth: 41,
        });
        break;
      }
      case 'hit':
        this.onHit(e);
        break;
      case 'kill':
        this.onKill(e);
        break;
      case 'ignite':
        sfx('fire', 160, 0.3);
        break;
      case 'freeze': {
        sfx('freeze', 140, 0.5);
        const v = this.views.get(e.id);
        if (v) fx.frostAt(v.im.x, v.im.y, 5);
        break;
      }
      case 'chain':
        fx.bolt(e.pts, oy);
        sfx('zap', 90, 0.4);
        break;
      case 'thunder':
        fx.thunder(e.x, e.y, e.r, oy);
        sfx('thunder', 160, 0.7);
        break;
      case 'shatter':
        sfx('shatter', 100, 0.6);
        break;
      case 'explode':
        fx.explode(e.x, e.y + oy, e.r, e.src);
        if (e.src === 'aatish') sfx('boom', 90, 0.6);
        else if (e.src !== 'thunder' && e.src !== 'shatter') sfx('boom', 110, 0.4);
        break;
      case 'tadka':
        fx.tadka(e.x, e.y + oy, e.fire);
        sfx('crit', 90, 0.5);
        break;
      case 'split':
        break;
      case 'bounce':
        if (e.ball) {
          fx.hit(e.x, e.y + oy, true, 0xffc04a);
          sfx('hit', 60, 0.5, 3);
        }
        break;
      case 'pool':
        sfx('spit', 80, 0.7);
        ring(this, e.x, e.y + oy, { color: 0xa8e04a, to: e.r, ms: 300, depth: 23 });
        break;
      case 'lance':
        fx.lance(e.x, this.w.cart.y - 60 + oy, e.w);
        sfx('beam', 120, 0.45);
        break;
      case 'gilli':
        sfx('rocket', 120, 0.5);
        break;
      case 'crystals':
        this.raiseCrystals(e.y);
        break;
      case 'mahaCast':
        this.onMaha(e.id);
        break;
      case 'rocket':
        sfx('rocket', 110, 0.4);
        break;
      case 'beam':
        sfx('beam', 0, 0.8);
        break;
      case 'sweep':
        sfx(e.kind === 'kila' ? 'crystal' : 'shock', 0, 0.8);
        break;
      case 'throw':
        break;
      case 'shock':
        fx.shock(e.x, e.y + oy, e.reach, e.salted);
        sfx('shock', 100, 0.6);
        if (this.dhol)
          this.tweens.add({ targets: this.dhol, scale: 0.72, duration: 90, yoyo: true });
        break;
      case 'potBreak':
        fx.pot(e.x, e.y - 20 + oy);
        sfx('pot', 60, 0.7);
        break;
      case 'burst':
        ring(this, e.x, e.y + oy, { color: 0xffa04a, to: 110, ms: 260, depth: 18 });
        break;
      case 'shield':
        sfx('shield', 300, 0.3);
        break;
      case 'shieldBreak': {
        const v = this.views.get(e.id);
        if (v) ring(this, v.im.x, v.im.y, { color: 0x9fe4ff, to: 70, ms: 200, depth: 18 });
        break;
      }
      case 'spit':
        sfx('spit', 150, 0.5);
        break;
      case 'spitPop':
        fx.hit(e.x, e.y + oy, true, 0xb6f27a);
        break;
      case 'bite': {
        fx.hit(e.x, WALL_Y + oy, false, 0xffb27a);
        break;
      }
      case 'wallHit':
        this.onWallHit(e.src, e.x);
        break;
      case 'wallBlock':
        ring(this, e.x, WALL_Y - 20 + oy, { color: 0x6fe6ff, to: 80, ms: 220, depth: 37 });
        sfx('shield', 200, 0.35);
        break;
      case 'wallHeal':
        sfx('heal', 400, 0.6);
        floatText(
          this,
          W / 2,
          WALL_Y + 20 + oy,
          `+${num(Math.ceil((e.amount / this.w.wallMax) * 100))}%`,
          {
            size: 40,
            color: '#8CF29A',
            depth: 61,
          },
        );
        break;
      case 'xp':
        sfx('xp', 70, 0.25, 3);
        break;
      case 'levelup':
        if (!e.again) {
          Sfx.play('levelup');
          ring(this, this.cart.x, this.cart.y - 20, {
            color: 0xffe08a,
            to: 260,
            ms: 420,
            depth: 62,
          });
        }
        break;
      case 'evolve':
        this.queue.push(e.id);
        break;
      case 'ascend':
        this.queue.push(e.id);
        break;
      case 'drop':
        sfx('item', 150, 0.4);
        break;
      case 'chest':
        this.openChest(e.x, e.y + oy, e.items);
        break;
      case 'item':
        if (e.count > 0 && e.from !== 'chest') this.itemArrive(e.id as StoreId);
        else if (e.from === 'drop') this.instantLabel(e.id);
        break;
      case 'itemUse':
        this.onItemUse(e.id);
        break;
      case 'bossWarn':
        sfx('warn', 0, 0.8);
        waveBanner(this, t('td.bossComing'), true);
        flash(this, { color: 0xff3050, alpha: 0.25, ms: 500, depth: 590 });
        break;
      case 'bossIn':
        sfx('boss', 0, 0.9);
        if (this.w.boss) this.showBossBar(this.w.boss);
        break;
      case 'bossPhase':
        sfx('boss', 0, 0.6);
        fx.big(0.009, 260);
        {
          const v = this.views.get(e.id);
          if (v) {
            ring(this, v.im.x, v.im.y, { color: 0xff5a8a, to: 260, ms: 460, depth: 20 });
            fx.smokeAt(v.im.x, v.im.y, 12);
          }
        }
        break;
      case 'bossCast': {
        sfx('warn', 0, 0.6);
        // 落点预警：红圈慢慢收紧
        const y = WALL_Y - 40 + oy;
        const c = this.add.image(e.x, y, 'fx-ring-mid').setTint(0xff3b5c).setDepth(23);
        c.setScale(1.7, 0.62);
        this.tweens.add({
          targets: c,
          scaleX: 0.9,
          scaleY: 0.33,
          alpha: { from: 0.3, to: 1 },
          duration: e.dur * 1000,
          onComplete: () => c.destroy(),
        });
        break;
      }
      case 'quake':
        sfx('quake', 0, 0.9);
        shake(this, { intensity: 0.016, ms: 420 });
        vibrate(70);
        ring(this, e.x, e.y + oy, { color: 0xffc9a0, to: 330, ms: 460, depth: 23 });
        fx.smokeAt(e.x, e.y + oy, 14);
        break;
      case 'jam':
        floatText(this, this.cart.x, this.cart.y - 120, t('bhoot.jam'), {
          size: 40,
          color: '#FF8A9A',
          depth: 61,
        });
        break;
      case 'teleport':
        fx.smokeAt(e.fx, e.fy + oy, 12);
        fx.smokeAt(e.tx, e.ty + oy, 12);
        sfx('giggle', 0, 0.6);
        break;
      case 'bossDown':
        this.onBossDown(e.x, e.y + oy, e.mini);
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

  private onHit(e: Extract<Ev, { t: 'hit' }>) {
    const now = this.time.now;
    const v = this.views.get(e.id);
    const dot = DOT.has(e.src);
    const y = e.y + this.oy;
    if (v && !dot) {
      if (now - v.flash > 90) v.flash = now + 45;
      v.hurt = now + 170;
    }
    if (!dot) {
      this.fx.hit(e.x, y, e.crit, HIT_TINT[e.src] ?? 0xffffff);
      if (e.crit) sfx('crit', 80, 0.35);
      else sfx('hit', 45, 0.22, 3);
    }
    if (this.w.boss?.id === e.id) {
      // Boss：伤害攒一攒再冒一个大数字
      this.bossDmg += e.dmg;
      if (now - this.bossDmgAt > 240) {
        this.bossDmgAt = now;
        this.fx.number(
          e.x + Phaser.Math.Between(-70, 70),
          y - 40,
          fmtBig(Math.round(this.bossDmg)),
          '#FFE14D',
          38,
        );
        this.bossDmg = 0;
      }
      return;
    }
    const gap = e.crit ? 60 : dot ? 260 : 110;
    if (now - this.dmgAt < gap || e.dmg < 1) return;
    this.dmgAt = now;
    this.fx.number(
      e.x + Phaser.Math.Between(-14, 14),
      y - 26,
      fmtBig(Math.round(e.dmg)),
      e.crit
        ? '#FF9F1C'
        : e.src === 'burn'
          ? '#FFB27A'
          : e.src === 'poison' || e.src === 'pool'
            ? '#B6F27A'
            : '#FFFFFF',
      e.crit ? 38 : 24,
    );
  }

  private onKill(e: Extract<Ev, { t: 'kill' }>) {
    const v = this.views.get(e.id);
    const big = e.elite || e.kind === 'lamboo' || e.kind === 'gubbara';
    if (e.kind !== 'boss')
      this.fx.poof(
        e.x,
        e.y + this.oy,
        e.r,
        `g_${e.kind === 'matka' ? 'matka_bare' : (e.kind as GhostKind)}_hit`,
        v?.scale ?? 0.6,
        !!v?.im.flipX,
        big,
      );
    if (big) {
      sfx('kill_big', 80, 0.6);
      if (e.elite) this.fx.big(0.007, 200);
    } else sfx('pop', 45, 0.45, 3, 0.12);
    if (e.src === 'end') return;
    // 连杀：每 25 只一次横幅
    this.comboAt = this.time.now;
    this.combo++;
    if (this.combo >= 25 && this.combo % 25 === 0)
      comboBanner(this, this.combo, {
        y: this.SH * 0.36,
        depth: 590,
        label: t('bhoot.combo'),
      });
  }

  private onWallHit(src: string, x: number) {
    const heavy = src === 'slam' || src === 'pound';
    sfx('wallhit', 140, heavy ? 0.9 : 0.5, 3);
    if (heavy) return;
    this.fx.big(0.004, 110);
    if (x > 0) this.fx.smokeAt(x, WALL_Y + 10 + this.oy, 2);
    const now = this.time.now;
    if (this.w.wall / this.w.wallMax < 0.25 && now - this.lowWarnAt > 5000) {
      this.lowWarnAt = now;
      Sfx.play('wall_low');
      vibrate(60);
      flash(this, { color: 0xff2040, alpha: 0.28, ms: 420, depth: 590 });
      floatText(this, W / 2, WALL_Y - 70 + this.oy, t('bhoot.wallLow'), {
        size: 40,
        color: '#FF6A7A',
        hold: 700,
        depth: 61,
      });
    }
  }

  private raiseCrystals(y: number) {
    sfx('crystal', 200, 0.7);
    for (const c of this.crystals.splice(0)) c.destroy();
    for (let i = 0; i < 12; i++) {
      const c = this.add
        .image(28 + i * 60 + Phaser.Math.Between(-8, 8), WALL_Y + 4 + this.oy, A, 'crystal')
        .setOrigin(0.5, 1)
        .setDepth(D.crystal)
        .setScale(0.75, 0);
      this.crystals.push(c);
      this.tweens.add({
        targets: c,
        scaleY: 0.62 + (i % 3) * 0.2,
        delay: i * 14,
        duration: 200,
        ease: 'Back.Out',
      });
    }
    this.fx.big(0.004, 140);
    void y;
  }

  /** 终极每次发动：报一声名字，让玩家知道是自己合成出来的。 */
  private onMaha(id: MahaId) {
    const y = this.SH * 0.3;
    const im = this.add.image(-160, y, AU, `sk_${id}`).setDepth(595).setScale(0.62);
    const tx = label(this, -160, y, t(`bhoot.sk.${id}.n`), { size: 40, color: '#FFB8F0' })
      .setOrigin(0, 0.5)
      .setDepth(595);
    const w = tx.width + 120;
    this.tweens.add({ targets: im, x: W / 2 - w / 2 + 50, duration: 240, ease: 'Back.Out' });
    this.tweens.add({ targets: tx, x: W / 2 - w / 2 + 112, duration: 240, ease: 'Back.Out' });
    this.tweens.add({
      targets: [im, tx],
      alpha: 0,
      x: '+=140',
      delay: 850,
      duration: 220,
      onComplete: () => {
        im.destroy();
        tx.destroy();
      },
    });
    if (id === 'barfani') sfx('thunder', 0, 0.7);
    else if (id === 'mela') sfx('star', 0, 0.6);
  }

  private onBossDown(x: number, y: number, mini: boolean) {
    sfx('kill_big', 0, 1);
    vibrate([60, 40, 90]);
    this.slow = 0.7;
    flash(this, { color: 0xffffff, alpha: 0.7, ms: 300, depth: 590 });
    shake(this, { intensity: 0.014, ms: 520 });
    for (let i = 0; i < (mini ? 5 : 9); i++)
      this.time.delayedCall(i * 95, () => {
        const px = x + Phaser.Math.Between(-90, 90);
        const py = y + Phaser.Math.Between(-90, 90);
        this.fx.explode(px, py, 90, 'aatish');
        this.fx.smokeAt(px, py, 5);
        sfx('boom', 60, 0.6);
      });
    this.fx.starsAt(x, y, 30);
    const bar = this.bossBar;
    this.bossBar = undefined;
    this.bossFill = undefined;
    if (bar)
      this.tweens.add({ targets: bar, alpha: 0, duration: 400, onComplete: () => bar.destroy() });
    waveBanner(this, t('bhoot.bossDown'), false);
  }

  // ───────────────────────── 局内道具和 Sun

  private openChest(x: number, y: number, items: ItemId[]) {
    sfx('chest', 0, 0.8);
    const c = this.add
      .image(x, y - 60, AU, 'chest_open')
      .setDepth(62)
      .setScale(0);
    this.tweens.add({ targets: c, scale: 0.9, duration: 220, ease: 'Back.Out' });
    this.tweens.add({
      targets: c,
      alpha: 0,
      delay: 900,
      duration: 250,
      onComplete: () => c.destroy(),
    });
    this.fx.starsAt(x, y - 70, 12);
    items.forEach((id, i) =>
      this.time.delayedCall(180 + i * 160, () => {
        const store = (STORE_IDS as readonly ItemId[]).includes(id);
        const im = this.add
          .image(x, y - 70, AU, `it_${id}`)
          .setDepth(63)
          .setScale(0.3);
        const px = Phaser.Math.Clamp(x + (i - (items.length - 1) / 2) * 90, 60, W - 60);
        this.tweens.add({
          targets: im,
          x: px,
          y: y - 170,
          scale: 0.75,
          duration: 260,
          ease: 'Back.Out',
        });
        this.time.delayedCall(420, () => {
          const b = store ? this.btns[id as StoreId] : null;
          if (!store) this.instantLabel(id);
          this.tweens.add({
            targets: im,
            x: b ? b.x : px,
            y: b ? b.y : y - 210,
            scale: 0.3,
            alpha: b ? 1 : 0,
            duration: 330,
            ease: 'Cubic.In',
            onComplete: () => {
              im.destroy();
              if (b) this.itemArrive(id as StoreId);
            },
          });
        });
      }),
    );
  }

  private itemArrive(id: StoreId) {
    const b = this.btns[id];
    if (!b) return;
    sfx('item', 80, 0.6);
    ring(this, b.x, b.y, { color: 0xffe08a, to: 74, ms: 300, depth: D.hud + 1 });
  }

  private instantLabel(id: ItemId) {
    floatText(this, this.cart.x, this.cart.y - 130, t(`bhoot.it.${id}`), {
      size: 36,
      color: '#8CF29A',
      hold: 420,
      depth: 61,
    });
  }

  private canBuy(id: StoreId) {
    return id === 'kavach' ? this.kavachs < MAX_CRATES : this.crates < MAX_CRATES;
  }

  private tapItem(id: StoreId) {
    if (this.ended || this.frozen || this.panel || this.ceremony) return;
    if (this.w.items[id] > 0) {
      this.w.useItem(id);
      return;
    }
    if (this.crateChip && this.canBuy(id)) {
      if (id === 'kavach') void this.buyShield();
      else void this.buyCrate();
    } else {
      toast(this, t('bhoot.noItem'));
      this.tweens.add({ targets: this.btns[id], angle: 8, duration: 50, yoyo: true, repeat: 3 });
    }
  }

  private onItemUse(id: ItemId) {
    const { SH } = this;
    if (id === 'ladi') {
      Sfx.play('bomb');
      vibrate([30, 40, 60]);
      this.fx.bomb(W, SH);
    } else if (id === 'barf') {
      Sfx.play('freeze');
      flash(this, { color: 0xbfeeff, alpha: 0.6, ms: 360, depth: 590 });
      ring(this, W / 2, SH * 0.5, { color: 0x9fe4ff, from: 60, to: 800, ms: 600, depth: 58 });
      for (let i = 0; i < 8; i++)
        this.fx.frostAt(Phaser.Math.Between(40, W - 40), Phaser.Math.Between(200, SH * 0.75), 4);
    } else if (id === 'kavach') {
      Sfx.play('shield');
      ring(this, W / 2, WALL_Y + this.oy, { color: 0x6fe6ff, to: 420, ms: 460, depth: 58 });
    } else if (id === 'josh') {
      Sfx.play('josh');
      ring(this, this.cart.x, this.cart.y, { color: 0xff8a2a, to: 240, ms: 420, depth: 58 });
      this.kid.setFrame('chhotu_cheer');
      this.time.delayedCall(1200, () => this.kid.setFrame('chhotu'));
    } else if (id === 'chai') sfx('heal', 0, 0.6);
    else if (id === 'chumbak') sfx('xp', 0, 0.8);
    if ((STORE_IDS as readonly ItemId[]).includes(id))
      // 连着用几样时字往下错开
      floatText(this, W / 2, SH * 0.62 + this.itemTextSlot() * 62, t(`bhoot.it.${id}`), {
        size: 52,
        color: '#FFE08A',
        hold: 380,
        depth: 61,
      });
  }

  private itemTextSlot() {
    const now = this.time.now;
    this.itemTexts = this.itemTexts.filter((at) => now - at < 900);
    this.itemTexts.push(now);
    return (this.itemTexts.length - 1) % 4;
  }

  /** 等大厅确认扣费时把对局停住，免得玩家在弹窗后面被打。 */
  private async pay(item: 'extra_moves' | 'shield') {
    if (this.ended || this.frozen || this.panel || this.ceremony) return false;
    this.frozen = true;
    const r = await spend(item);
    this.frozen = false;
    this.acc = 0;
    if (r === 'error') toast(this, spendError());
    if (r === 'ok') Sfx.play('sun_spend');
    return r === 'ok';
  }

  private async buyCrate() {
    if (this.crates >= MAX_CRATES || !(await this.pay('extra_moves'))) return;
    this.crates++;
    this.w.addPack(SUN_PACKS.extra_moves);
    this.openChest(W - 150, this.SH - 140, ['ladi', 'barf', 'josh']);
    this.sync(0);
  }

  private async buyShield() {
    if (this.kavachs >= MAX_CRATES || !(await this.pay('shield'))) return;
    this.kavachs++;
    this.w.addPack(SUN_PACKS.shield);
    this.itemArrive('kavach');
    this.sync(0);
  }

  // ───────────────────────── 结束

  private win() {
    this.ended = true;
    this.drag = null;
    this.target = null;
    this.kid.setFrame('chhotu_cheer');
    this.tweens.add({ targets: this.cart, y: '-=26', duration: 180, yoyo: true, repeat: 3 });
    this.time.delayedCall(1000, () => this.finish());
  }

  private lose() {
    this.ended = true;
    this.drag = null;
    this.target = null;
    vibrate([40, 60, 40]);
    shake(this, { intensity: 0.02, ms: 500 });
    sfx('quake', 0, 0.8);
    for (let i = 0; i < 7; i++) this.fx.smokeAt(60 + i * 100, WALL_Y + 20 + this.oy, 5);
    if (this.race) {
      this.race.finish(this.w.finalScore());
      return;
    }
    this.time.delayedCall(700, () => {
      if (sdkReady() && this.revives < MAX_REVIVES)
        showRevive(this, {
          title: t('bhoot.lost'),
          body: t('bhoot.reviveBody'),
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
    Sfx.play('revive');
    flash(this, { color: 0xfff0c0, alpha: 0.6, ms: 360, depth: 590 });
    ring(this, W / 2, WALL_Y + this.oy, { color: 0x8cf29a, to: 460, ms: 600, depth: 58 });
    this.ended = false;
    this.acc = 0;
  }

  private finish() {
    this.ended = true;
    const w = this.w;
    const won = w.state === 'won' && !this.endless;
    const score = w.finalScore();
    const save = loadSave();
    const stars = won ? w.stars() : 0;
    const gold = this.endless
      ? settleEndless(save, w.segment, w.wave)
      : settle(save, this.stageN, won, stars, w.progress());
    storeSave(save);
    const best = this.endless && recordBest(score);
    const level = this.endless ? Math.max(1, save.cleared) : this.stageN;
    SunSDK.reportProgress({ level, score, cleared: save.cleared });
    // 闯关报输赢（大厅记进这一局，算真实通过率），和 _kit showResult 一致；无尽模式没有输赢
    SunSDK.gameOver({
      level,
      score,
      cleared: save.cleared,
      ...(this.endless ? {} : { won }),
    });
    Sfx.play(won || best ? 'run_win' : 'run_lose', { volume: 0.8 });
    if (!won && !best) loseFx(this);

    const H = this.SH;
    dim(this, 0.62).setDepth(800);
    const panel = this.add.container(W / 2, H / 2 + 20).setDepth(801);
    const ph = 820;
    // 跳关按钮放在面板里：面板往下加长一截
    const canBuySkip = !won && !this.endless && this.stageN <= save.cleared + 1 && sdkReady();
    const extra = canBuySkip ? 100 : 0;
    panel.y -= extra / 2;
    panel.add(makePanel(this, 640, ph + extra).setY(extra / 2));
    const title = this.endless ? 'td.endlessOver' : won ? 'td.stageClear' : 'td.failed';
    panel.add(
      label(this, 0, -ph / 2 + 74, t(title), {
        size: 56,
        color: INK,
        stroke: false,
        maxWidth: 560,
      }),
    );
    // 过关时星星后面有一大团发光的光芒（bigWin，叠加混合），压在米色面板上会把附近的字冲白：
    // 关卡名、三个数字、合成那行字放到光芒上面一层
    const over = this.add.container(panel.x, panel.y).setDepth(803);
    over.add(
      label(
        this,
        0,
        -ph / 2 + 130,
        this.endless
          ? t('td.wavesSurvived', { n: num(w.wave) })
          : `${t('td.stage', { n: num(this.stageN) })} · ${t(`bhoot.trait.${traitIdOf(this.stageN)}.n`)}`,
        { size: 28, color: '#5a6690', stroke: false, maxWidth: 560 },
      ),
    );
    if (best)
      panel.add(
        label(this, 0, -ph / 2 + 206, t('common.new_best'), {
          size: 46,
          color: '#3F9E33',
          stroke: false,
        }),
      );
    else if (!won)
      panel.add(
        label(this, 0, -ph / 2 + 206, t('bhoot.tip'), {
          size: 27,
          color: '#5a6690',
          stroke: false,
          wrap: 540,
        }),
      );

    // 三个数字：得分、赶走的鬼、金币
    const row = -ph / 2 + 322;
    (
      [
        [t('common.score'), num(score)],
        [t('bhoot.kills'), num(w.kills)],
        [t('bhoot.gold'), `+${fmtBig(gold)}`],
      ] as const
    ).forEach(([k, v], i) => {
      const x = (i - 1) * 196;
      const g = this.add.graphics();
      g.fillStyle(0xffe6b0, 1).fillRoundedRect(x - 90, row - 46, 180, 92, 20);
      over.add(g);
      over.add(
        label(this, x, row - 24, k, { size: 23, color: '#7a5a2a', stroke: false, maxWidth: 164 }),
      );
      over.add(
        label(this, x, row + 14, v, { size: 36, color: '#D9481C', stroke: false, maxWidth: 164 }),
      );
    });

    // 这局的合成成果
    const my = row + 128;
    over.add(
      label(
        this,
        0,
        my - 54,
        this.merges.length ? t('bhoot.merged', { n: num(this.merges.length) }) : t('bhoot.noMerge'),
        { size: 27, color: '#7B4FC9', stroke: false, maxWidth: 560 },
      ),
    );
    this.merges.slice(-6).forEach((id, i, a) => {
      const im = this.add.image((i - (a.length - 1) / 2) * 92, my + 16, AU, `sk_${id}`);
      im.setScale(0);
      panel.add(im);
      this.tweens.add({
        targets: im,
        scale: (id in MAHAS ? 98 : 82) / im.height,
        delay: 500 + i * 110,
        duration: 280,
        ease: 'Back.Out',
      });
    });

    const by = my + 138;
    const again = () =>
      goto(this, 'Game', this.endless ? { endless: true } : { stage: this.stageN });
    const next = this.stageN + 1;
    if (won && next <= MAX_STAGE)
      panel.add(
        makeButton(this, 0, by, t('common.next_level'), () => goto(this, 'Game', { stage: next }), {
          width: 440,
          height: 104,
          icon: 'btn_play',
        }),
      );
    else
      panel.add(
        makeButton(this, 0, by, t('common.retry'), again, {
          width: 440,
          height: 104,
          icon: 'btn_retry',
        }),
      );
    panel.add(
      makeButton(this, 0, by + 106, t('td.workshop'), () => goto(this, 'Workshop'), {
        width: 300,
        height: 84,
        style: 'secondary',
        fontSize: 30,
      }),
    );
    panel.add(
      cornerButton(this, 'left', 640, -ph / 2, 'btn_home', () =>
        goto(this, 'Menu', { stage: Math.min(MAX_STAGE, save.cleared + 1) }),
      ),
    );
    if (won) panel.add(cornerButton(this, 'left2', 640, -ph / 2, 'btn_retry', again));
    if (canBuySkip)
      panel.add(
        spendButton(
          this,
          0,
          by + 206,
          'skip_level',
          this.stageN,
          () => {
            if (!canSkip(this.stageN, (n) => save.stars[n - 1])) {
              toast(this, t('spend.skipNeedStar'));
              return;
            }
            void spend('skip_level', this.stageN).then((r) => {
              if (r === 'error') toast(this, spendError());
              if (r !== 'ok') return;
              Sfx.play('sun_spend');
              const s = loadSave();
              settle(s, this.stageN, true, 0, 1); // 跳过的关没有星，下一关就不能再跳
              storeSave(s);
              if (next <= MAX_STAGE) goto(this, 'Game', { stage: next });
              else goto(this, 'Menu');
            });
          },
          { width: 440, height: 88, fontSize: 30, style: 'secondary' },
        ),
      );
    popIn(this, panel);
    popIn(this, over);
    if (won)
      bigWin(this, {
        stars,
        total: 3,
        x: W / 2,
        y: H / 2 + 20 - ph / 2 + 206,
        size: 84,
        depth: 802,
        onStar: (i) => Sfx.play('star', { rate: 1 + i * 0.12 }),
      });
    if (gold > 0)
      this.time.delayedCall(700, () =>
        flyTo(
          this,
          { x: W / 2, y: H / 2 },
          { x: W / 2 + 196, y: H / 2 + 20 + row },
          { count: 8, depth: 805 },
        ),
      );
  }

  /** 自动化测试用 */
  get debug() {
    return { world: this.w, rerollsLeft: MAX_SUN_REROLL - this.sunRerolls };
  }
}
