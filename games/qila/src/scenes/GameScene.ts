import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, floatText, fadeIn, hitStop } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { getParty } from '../../../_kit/src/party';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { adsOn, canGet, payEntry, sdkReady, spend, spendError } from '../../../_kit/src/sdk';
import { fmtBig, MAX_STAGE, mixSeed } from '../../../_kit/src/td';
import {
  BossBar,
  ItemBar,
  Tips,
  PREFETCH_FROM,
  firstTime,
  mobTexture,
  showChapterLoading,
  stageBackdrop,
  weather,
} from '../../../_kit/src/tdstage';
import {
  coinPill,
  loadSave,
  mergeFx,
  showResult,
  showRevive,
  speedButton,
  traitOf,
  waveBanner,
  type OutcomeOpts,
} from '../../../_kit/src/tdui';
import { iconButton, itemChip, label, makeButton, sunPill, toast } from '../../../_kit/src/ui';
import { Battle, type BattleEvent, type Enemy, type Trap } from '../logic/battle';
import {
  COLS,
  CRATE_COINS,
  FORMS,
  HEARTS,
  MAX_LEVEL,
  SLOTS,
  type BossId,
  type DropId,
  type EnemyId,
  type WeaponId,
  bossAt,
} from '../logic/defs';
import { ENDLESS_FROM, makeStage, tune } from '../logic/stage';
import { CH2 } from '../chapter2';
import { DEF } from '../def';

/** 和 content/art/pipeline/td/art.py 里的 QPATH 一致（背景坐标）。 */
const PATH: Array<[number, number]> = [
  [-60, 236],
  [590, 236],
  [590, 412],
  [130, 412],
  [130, 588],
  [360, 588],
  [360, 690],
];
const SLOT_X0 = 104;
const SLOT_Y0 = 790;
const SLOT_STEP = 124;
const MAX_REVIVES = 2;
const MAX_CRATES = 3;
/** 看广告换道具：前 10 关难度不动，之后怪物血量乘这个数 */
const AD_EASY_STAGES = 10;
const AD_HP = 1.5;
/** Boss 关本来就难，看广告模式只加一点 */
const AD_HP_BOSS = 1.2;
/** 右边一列放道具按钮（路的右侧空地），多了往里折 */
const ITEM_SPOTS: Array<[number, number]> = [
  [672, 640],
  [672, 552],
  [672, 464],
  [672, 376],
  [672, 288],
  [584, 640],
  [584, 552],
  [496, 640],
];
/** 第二章素材没下来时的替身 */
const FALLBACK: Record<string, string> = {
  e_kite: 'e_runner',
  e_bomber: 'e_grunt',
  e_thief: 'e_runner',
  e_fogger: 'e_healer',
  e_dholak: 'e_healer',
  b_kohra: 'b_ret',
  b_garaj: 'b_pathar',
  b_ghanghor: 'b_aandhi',
};
/** 画面大小和走路快慢（每秒几帧），没写的用默认 */
const MOB_SCALE: Partial<Record<EnemyId, number>> = {
  swarm: 0.6,
  brute: 0.95,
  boss: 0.76,
  decoy: 0.7,
};
const MOB_STEP: Partial<Record<EnemyId, number>> = { swarm: 12, runner: 11, brute: 5, boss: 5 };

interface EnemyView {
  img: Phaser.GameObjects.Image;
  ice?: Phaser.GameObjects.Image;
  fog?: Phaser.GameObjects.Image;
  flip: boolean;
  big: boolean;
  type: EnemyId;
  /** 帧名前缀，后面接 _0 _1 _2 */
  base: string;
  /** 放技能的姿势保持到几时（对局时间） */
  castUntil: number;
}

/** 路径上的点：pos 0..1 按长度均匀分布。 */
class Path {
  private lens: number[] = [0];
  readonly total: number;
  constructor(
    private pts: Array<[number, number]>,
    private oy: number,
  ) {
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1]!;
      const [bx, by] = pts[i]!;
      this.lens.push(this.lens[i - 1]! + Math.hypot(bx - ax, by - ay));
    }
    this.total = this.lens[this.lens.length - 1]!;
  }
  at(pos: number): { x: number; y: number; dx: number } {
    const d = Phaser.Math.Clamp(pos, 0, 1) * this.total;
    let i = 1;
    while (i < this.lens.length - 1 && this.lens[i]! < d) i++;
    const [ax, ay] = this.pts[i - 1]!;
    const [bx, by] = this.pts[i]!;
    const seg = this.lens[i]! - this.lens[i - 1]!;
    const k = seg ? (d - this.lens[i - 1]!) / seg : 0;
    return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k + this.oy, dx: Math.sign(bx - ax) };
  }
}

export class GameScene extends Phaser.Scene {
  private logic!: Battle;
  private path!: Path;
  private oy = 0;
  private stageN = 1;
  private endless = false;
  private speed = 1;
  private ended = false;
  private revives = 0;
  private towers: (Phaser.GameObjects.Image | null)[] = [];
  private stuns: (Phaser.GameObjects.Image | null)[] = [];
  private highlights: Phaser.GameObjects.Image[] = [];
  private enemies = new Map<number, EnemyView>();
  private lastPos = new Map<number, { x: number; y: number }>();
  private bars!: Phaser.GameObjects.Graphics;
  private zaps!: Phaser.GameObjects.Graphics;
  private hearts: Phaser.GameObjects.Image[] = [];
  private coins!: ReturnType<typeof coinPill>;
  private summonBtn!: ReturnType<typeof makeButton>;
  private crateChip?: ReturnType<typeof itemChip>;
  private waveText!: Phaser.GameObjects.Text;
  private dragFrom = -1;
  private dragMoved = false;
  private fxCount = 0;
  private dropViews = new Map<number, Phaser.GameObjects.Image>();
  private trapViews = new Map<number, Phaser.GameObjects.GameObject[]>();
  /** Boss 标出来要劈的格子，按 Boss 的 id */
  private strikeMarks = new Map<number, Phaser.GameObjects.Image[]>();
  private bags: Phaser.GameObjects.Image[] = [];
  private itemBar!: ItemBar<DropId>;
  private bossBar!: BossBar;
  private met = new Set<string>();
  private tips!: Tips;
  /** 第二章素材还在下，这一局先不开始 */
  private waiting = false;
  private openPause!: () => void;
  /** 好友比分：同一张图、同一串无尽波次，限时比击杀 */
  private party = false;
  private race: RaceCtl | null = null;

  constructor() {
    super('Game');
  }

  init(data: { stage?: number; endless?: boolean; party?: boolean }) {
    const save = loadSave(DEF.gameId);
    const raceSeed = data.party ? getParty()?.raceSeed : null;
    this.party = raceSeed != null;
    this.race = null;
    this.endless = !!data.endless || this.party;
    this.stageN = this.party
      ? ENDLESS_FROM
      : this.endless
        ? Math.max(ENDLESS_FROM, save.cleared)
        : Phaser.Math.Clamp(data.stage ?? save.cleared + 1, 1, MAX_STAGE);
    this.ended = false;
    this.revives = 0;
    this.towers = new Array(SLOTS).fill(null);
    this.stuns = new Array(SLOTS).fill(null);
    this.enemies.clear();
    this.lastPos.clear();
    this.hearts = [];
    this.dragFrom = -1;
    this.highlights = [];
    this.dragMoved = false;
    this.speed = 1;
    this.crateChip = undefined;
    this.fxCount = 0;
    this.dropViews.clear();
    this.trapViews.clear();
    this.strikeMarks.clear();
    this.bags = [];
    this.met.clear();
    this.waiting = false;
    // 看广告换道具开着时：每局送 1 个补给箱，第 11 关起怪物血量 ×1.5（好友比分不动）。
    // 机器人演算（tools/adkit.ts 300 3 6 1.5）：带上送的补给箱，一次通过率 会玩 78% / 新手 74%。
    tune.hp =
      adsOn() && !this.party && this.stageN > AD_EASY_STAGES
        ? !this.endless && bossAt(this.stageN)
          ? AD_HP_BOSS
          : AD_HP
        : 1;
    // 好友比分：所有人同一个种子、工坊等级都按 0 算，公平
    this.logic = new Battle(makeStage(this.stageN), {
      levels: this.party ? [] : save.levels,
      seed: this.party ? raceSeed! >>> 0 : mixSeed(this.stageN, Date.now() & 0xffff),
      unlockStage: this.party ? ENDLESS_FROM + 1 : save.cleared + 1,
      endlessAnchor: this.endless ? this.stageN : undefined,
    });
  }

  create() {
    const stage = this.logic.stage;
    const late = stage.chapter === 2;
    if (late && !CH2.ready(this.game) && !this.registry.get('ch2Tried')) {
      // 第二章素材还没下完：等它；下载失败就用第一章的图顶上，照样能玩
      this.waiting = true;
      showChapterLoading(this);
      const again = { stage: this.stageN, endless: this.endless && !this.party, party: this.party };
      let left = false;
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => (left = true));
      CH2.load(this.game, () => {
        if (left) return;
        this.registry.set('ch2Tried', true);
        this.scene.restart(again);
      });
      return;
    }
    this.registry.remove('ch2Tried');
    if (!late && this.stageN >= PREFETCH_FROM) CH2.load(this.game);
    if (!this.party) payEntry(this, { level: this.stageN });
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    this.oy = Math.round((H - 1280) / 2);
    const night = late && CH2.ready(this.game);
    stageBackdrop(this, {
      key: night ? CH2.bg : DEF.bg,
      oy: this.oy,
      band: stage.band,
      top: night ? 0x121a3e : 0x80d1f1,
      bottom: night ? 0x252e4b : 0xc98a52,
    });
    if (night) weather(this, 'rain');
    const barTop = Math.min(H - 140, this.oy + 1140);
    this.add.rectangle(0, barTop, W, H - barTop, 0x3a2a3a, 1).setOrigin(0);
    this.add.rectangle(0, barTop, W, 6, 0x1d2b53, 0.6).setOrigin(0);
    this.path = new Path(PATH, this.oy);

    // 炮位
    for (let s = 0; s < SLOTS; s++) {
      const { x, y } = this.slotXY(s);
      this.add.image(x, y, DEF.atlas, 'slot');
      const hl = this.add.image(x, y, DEF.atlas, 'slot_hi').setVisible(false).setDepth(2);
      this.highlights.push(hl);
      const zone = this.add
        .zone(x, y, SLOT_STEP, SLOT_STEP)
        .setInteractive({ useHandCursor: true });
      zone.on('pointerdown', (p: Phaser.Input.Pointer) => this.startDrag(s, p));
    }
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.moveDrag(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.endDrag(p));

    this.bars = this.add.graphics().setDepth(40);
    this.zaps = this.add.graphics().setDepth(45);

    // HUD
    if (this.party) {
      // 顶部一行归比分条；不能暂停、不用 Sun 道具
      this.openPause = () => undefined;
      this.race = startRace(this, { onStop: () => (this.ended = true) });
    } else {
      this.openPause = bindPause(this, {
        home: 'Menu',
        restart: () =>
          this.scene.restart(this.endless ? { endless: true } : { stage: this.stageN }),
      });
      iconButton(this, 56, 58, 'btn_pause', () => this.openPause(), 72);
    }
    this.coins = coinPill(
      this,
      this.party ? W - 250 : 104,
      this.party ? 132 : 58,
      [DEF.atlas, 'coin'],
      this.logic.coins,
    );
    if (!this.party) sunPill(this, W - 236, 58);
    for (let i = 0; i < HEARTS; i++)
      this.hearts.push(this.add.image(46 + i * 48, 132, DEF.atlas, 'heart').setDepth(500));
    this.waveText = label(this, W / 2 + 60, 132, '', { size: 32, color: '#FFFFFF' }).setDepth(500);
    label(
      this,
      W - 20,
      132,
      this.party ? '' : this.endless ? t('td.endless') : t('td.stage', { n: num(this.stageN) }),
      {
        size: 30,
        color: '#FFC93C',
      },
    )
      .setOrigin(1, 0.5)
      .setDepth(500);

    // 底栏
    const by = H - 72;
    this.summonBtn = makeButton(this, W / 2, by, '0000', () => this.summon(), {
      width: 330,
      height: 104,
    });
    speedButton(this, W - 70, by, (k) => (this.speed = k));
    if (sdkReady() && !this.party) {
      this.crateChip = itemChip(
        this,
        74,
        by - 14,
        'extra_moves',
        undefined,
        () => void this.buyCrate(),
        84,
      );
    }
    this.tips = new Tips(this, () => !this.ended);
    this.bossBar = new BossBar(this, W / 2, 194);
    this.itemBar = new ItemBar<DropId>(this, {
      atlas: DEF.atlas,
      bag: this.logic.bag,
      now: () => this.logic.time,
      state: (k) => this.logic.itemState(k),
      use: (k) => this.logic.useItem(k),
      spot: (i) => {
        const [x, y] = ITEM_SPOTS[i % ITEM_SPOTS.length]!;
        return { x, y: y + this.oy };
      },
      r: 38,
      name: (k) => t(`qila.item.${k}`),
      hint: (k) => t(`qila.itemDo.${k}`),
      enabled: () => !this.ended,
    });
    this.refreshHud();
    // 开局免费送两件
    this.time.delayedCall(350, () => {
      this.summon(true);
      this.time.delayedCall(220, () => this.summon(true));
    });
    if (this.stageN === 1 && !this.endless) {
      this.time.delayedCall(900, () => toast(this, t('qila.tutorial'), 4200));
    }
  }

  override update(_t: number, delta: number) {
    if (this.waiting || this.ended) return;
    const dt = Math.min(0.1, delta / 1000) * this.speed;
    const events = this.logic.step(dt);
    for (const e of events) this.onEvent(e);
    this.syncEnemies();
    this.syncTowers();
    this.itemBar.update();
    this.refreshHud();
  }

  // ───────────────────────── 布局

  private slotXY(s: number) {
    return {
      x: SLOT_X0 + (s % COLS) * 128,
      y: SLOT_Y0 + Math.floor(s / COLS) * SLOT_STEP + this.oy,
    };
  }

  private slotAt(x: number, y: number) {
    for (let s = 0; s < SLOTS; s++) {
      const p = this.slotXY(s);
      if (Math.abs(p.x - x) < 64 && Math.abs(p.y - y) < SLOT_STEP / 2) return s;
    }
    return -1;
  }

  private towerScale(level: number) {
    return 0.86 + level * 0.02;
  }

  private placeTower(s: number, pop = false) {
    this.towers[s]?.destroy();
    this.towers[s] = null;
    const tw = this.logic.slots[s];
    if (!tw) return;
    const { x, y } = this.slotXY(s);
    const img = this.add.image(x, y - 6, DEF.atlas, `w_${tw.type}_${tw.level}`).setDepth(10);
    const k = this.towerScale(tw.level);
    img.setScale(pop ? 0 : k);
    if (pop) this.tweens.add({ targets: img, scale: k, duration: 320, ease: 'Back.Out' });
    if (tw.level >= 5) {
      // 高等级的底座光环慢慢呼吸
      this.tweens.add({
        targets: img,
        scale: k * 1.04,
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
        delay: 320,
      });
    }
    this.towers[s] = img;
  }

  // ───────────────────────── 操作

  private summon(free = false) {
    if (this.ended) return;
    if (free) this.logic.coins += this.logic.summonPrice;
    if (!this.logic.emptySlots.length) {
      toast(this, t('qila.full'));
      return;
    }
    const got = this.logic.summon();
    if (!got) {
      toast(this, t('qila.needCoins'));
      return;
    }
    Sfx.play('summon', { rate: 0.95 + Math.random() * 0.1 });
    const { x, y } = this.slotXY(got.slot);
    burst(
      this,
      x,
      y,
      'fx-spark',
      10,
      { tint: [0xffc93c, 0xffffff], speed: { min: 80, max: 260 } },
      20,
    );
    this.placeTower(got.slot, true);
    this.refreshHud();
  }

  private async buyCrate() {
    if (this.ended || this.logic.crates >= MAX_CRATES) return;
    const r = await spend('extra_moves');
    if (r !== 'ok') {
      if (r === 'error') toast(this, spendError('extra_moves'));
      return;
    }
    Sfx.play('sun_spend');
    this.logic.crate();
    const { width: W, height: H } = this.scale;
    const crate = this.add
      .image(W / 2, H * 0.45, DEF.atlas, 'crate')
      .setDepth(700)
      .setScale(0);
    this.tweens.add({
      targets: crate,
      scale: 1.6,
      duration: 300,
      ease: 'Back.Out',
      yoyo: true,
      hold: 300,
      onComplete: () => crate.destroy(),
    });
    burst(
      this,
      W / 2,
      H * 0.45,
      DEF.atlas,
      16,
      { speed: { min: 200, max: 500 }, scale: { start: 0.8, end: 0.2 } },
      700,
      'coin',
    );
    floatText(this, W / 2, H * 0.4, `+${CRATE_COINS}`, { size: 60, color: '#FFC93C', depth: 710 });
    if (this.logic.crates >= MAX_CRATES) this.crateChip?.setEnabled(false);
  }

  private startDrag(s: number, p: Phaser.Input.Pointer) {
    if (this.ended || !this.logic.slots[s] || !this.towers[s] || this.logic.isNetted(s)) return;
    this.dragFrom = s;
    this.dragMoved = false;
    const img = this.towers[s]!;
    this.tweens.killTweensOf(img);
    img.setDepth(60).setScale(this.towerScale(this.logic.slots[s]!.level) * 1.12);
    img.setPosition(p.x, p.y - 30);
    Sfx.play('ui_click', { volume: 0.5 });
    for (let o = 0; o < SLOTS; o++) this.highlights[o]!.setVisible(this.logic.canMerge(s, o));
  }

  private moveDrag(p: Phaser.Input.Pointer) {
    if (this.dragFrom < 0) return;
    const img = this.towers[this.dragFrom];
    if (!img) return;
    if (Math.hypot(p.x - p.downX, p.y - p.downY) > 12) this.dragMoved = true;
    img.setPosition(p.x, p.y - 30);
  }

  private endDrag(p: Phaser.Input.Pointer) {
    const from = this.dragFrom;
    if (from < 0) return;
    this.dragFrom = -1;
    this.highlights.forEach((h) => h.setVisible(false));
    const to = this.slotAt(p.x, p.y - 30);
    if (!this.dragMoved || to < 0 || to === from) {
      this.placeTower(from);
      if (!this.dragMoved) this.showInfo(from);
      return;
    }
    const before = this.logic.slots[to] ? { ...this.logic.slots[to]! } : null;
    const r = this.logic.drag(from, to);
    this.placeTower(from);
    this.placeTower(to, r === 'merge');
    if (r === 'merge') {
      const tw = this.logic.slots[to]!;
      const { x, y } = this.slotXY(to);
      const trait = traitOf(
        FORMS[tw.type][tw.level - 2]! as unknown as Record<string, unknown>,
        FORMS[tw.type][tw.level - 1]! as unknown as Record<string, unknown>,
      );
      mergeFx(this, x, y, tw.level, MAX_LEVEL, trait);
      vibrate(tw.level >= 5 ? [20, 30, 40] : 15);
      if (tw.level >= 6) hitStop(this, 80);
    } else if (r) {
      Sfx.play('summon', { volume: 0.4, rate: 1.3 });
      if (before) this.placeTower(from);
    }
    this.refreshHud();
  }

  private showInfo(s: number) {
    const tw = this.logic.slots[s];
    if (!tw) return;
    const dmg = fmtBig(this.logic.damageOf(tw));
    const haste = this.logic.hasteOf(s);
    toast(
      this,
      `${t(`qila.unit.${tw.type}`)} LV ${tw.level} · ${t(`qila.how.${tw.type}`, { dmg })}${haste ? ` · +${Math.round(haste * 100)}%⚡` : ''}`,
      2400,
    );
  }

  // ───────────────────────── 事件 → 画面

  private onEvent(e: BattleEvent) {
    switch (e.k) {
      case 'spawn':
        this.spawnView(e);
        break;
      case 'shot':
        this.shotFx(e.slot, e.type, e.level, e.targets, e.splash);
        break;
      case 'die': {
        const v = this.enemies.get(e.id);
        const at = this.lastPos.get(e.id);
        if (at) {
          burst(
            this,
            at.x,
            at.y,
            'fx-spark',
            e.type === 'boss' ? 30 : 7,
            {
              tint: [0xffffff, 0xffc93c],
              speed: { min: 60, max: e.type === 'boss' ? 500 : 220 },
              lifespan: 380,
            },
            50,
          );
          if (this.fxCount < 80)
            floatText(this, at.x, at.y - 30, `+${e.coin}`, {
              size: 26,
              color: '#FFC93C',
              rise: 50,
              hold: 150,
              depth: 55,
            });
          if (e.type === 'boss') {
            this.cameras.main.shake(300, 0.01);
            Sfx.play('win', { volume: 0.5, rate: 1.2 });
          }
        }
        Sfx.play('die', { volume: 0.35, rate: 0.85 + Math.random() * 0.4 });
        if (v) {
          this.tweens.add({
            targets: v.img,
            scale: 0,
            alpha: 0,
            duration: 160,
            onComplete: () => v.img.destroy(),
          });
          v.ice?.destroy();
          v.fog?.destroy();
        }
        this.enemies.delete(e.id);
        break;
      }
      case 'leak': {
        this.dropView(e.id);
        Sfx.play('leak');
        vibrate(60);
        this.cameras.main.shake(260, 0.012);
        this.cameras.main.flash(140, 255, 60, 60);
        const h = this.hearts[e.hearts];
        if (h) {
          this.tweens.add({
            targets: h,
            scale: 1.6,
            duration: 120,
            yoyo: true,
            onComplete: () => h.setFrame('heart_off'),
          });
        }
        break;
      }
      case 'heal':
        for (const id of e.targets) {
          const at = this.lastPos.get(id);
          if (at && this.fxCount < 80)
            burst(
              this,
              at.x,
              at.y - 20,
              'fx-spark',
              3,
              { tint: 0x5bba47, speed: { min: 20, max: 60 }, lifespan: 500 },
              50,
            );
        }
        break;
      case 'skill':
        this.skillFx(e);
        break;
      case 'phase': {
        const at = this.lastPos.get(e.id);
        Sfx.play('boss');
        this.cameras.main.shake(400, 0.01);
        this.cameras.main.flash(180, 255, 240, 200);
        if (at) this.shockwave(at.x, at.y, 0xff6a3a, 3.4);
        break;
      }
      case 'block': {
        const at = this.lastPos.get(e.id);
        if (at && this.fxCount < 80)
          burst(this, at.x, at.y, 'fx-spark', 2, { tint: 0xcfe0ff, lifespan: 180 }, 52);
        break;
      }
      case 'guardBreak': {
        const v = this.enemies.get(e.id);
        const at = this.lastPos.get(e.id);
        if (v?.type === 'shield') v.base = 'e_shieldless';
        Sfx.play('stun', { volume: 0.4, rate: 1.4 });
        if (at) burst(this, at.x, at.y, 'fx-spark', 10, { tint: [0xc98a52, 0xffc93c] }, 52);
        break;
      }
      case 'burrow': {
        const at = this.lastPos.get(e.id);
        if (at) burst(this, at.x, at.y + 24, 'fx-dot', 8, { tint: [0xb07a45, 0xe0b070] }, 24);
        break;
      }
      case 'drop':
        this.dropFx(e.id, e.type, e.pos);
        break;
      case 'pick':
        this.pickFx(e.id, e.type, e.count);
        break;
      case 'use':
        this.useFx(e);
        break;
      case 'trapWarn':
        this.trapView(e.id);
        this.trapTip(e.kind);
        Sfx.play('wave', { volume: 0.4, rate: 1.4 });
        break;
      case 'trap':
        this.trapStart(e);
        break;
      case 'trapTap': {
        const o = this.trapViews.get(e.id)?.[0] as Phaser.GameObjects.Image | undefined;
        Sfx.play('ui_click', { rate: 1.3 });
        vibrate(10);
        if (o) {
          burst(this, o.x, o.y, 'fx-dot', 6, { tint: [0xffffff, 0xd9b38c] }, 60);
          this.tweens.add({ targets: o, angle: { from: -9, to: 9 }, duration: 60, yoyo: true });
        }
        break;
      }
      case 'trapEnd': {
        const list = this.trapViews.get(e.id) ?? [];
        this.trapViews.delete(e.id);
        this.vanish(list);
        break;
      }
      case 'wave': {
        const total = this.logic.wavesTotal;
        const text = this.endless
          ? t('td.waveN', { n: e.index + 1 })
          : t('td.waveOf', { n: e.index + 1, m: total });
        waveBanner(
          this,
          e.bossId ? this.bossName(e.bossId, !!e.enraged) : e.boss ? t('td.bossComing') : text,
          e.boss,
        );
        Sfx.play(e.boss ? 'boss' : 'wave');
        break;
      }
      case 'waveClear':
        floatText(this, this.scale.width / 2, this.oy + 690, `+${e.bonus}`, {
          size: 44,
          color: '#FFC93C',
        });
        Sfx.play('coin');
        break;
      case 'won':
        this.finish(true);
        break;
      case 'lost':
        this.finish(false);
        break;
    }
  }

  private bossName(id: BossId, enraged: boolean) {
    const name = t(`qila.boss.${id}`);
    return enraged ? t('td.enraged', { name }) : name;
  }

  /** 敌人直接从画面上拿掉（冲进城门、偷完钱跑了、复活时清场）。 */
  private dropView(id: number) {
    const v = this.enemies.get(id);
    v?.img.destroy();
    v?.ice?.destroy();
    v?.fog?.destroy();
    this.enemies.delete(id);
  }

  private spawnView(e: Extract<BattleEvent, { k: 'spawn' }>) {
    const { id, type } = e;
    const big = type === 'boss';
    const want = e.boss ? `b_${e.boss}` : type === 'decoy' ? 'b_kohra' : `e_${type}`;
    const { key, base } = mobTexture(this, DEF.atlas, CH2.atlas, want, FALLBACK[want] ?? 'e_grunt');
    const img = this.add
      .image(-120, -120, key, `${base}_0`)
      .setOrigin(0.5, big || type === 'decoy' ? 0.94 : 0.91)
      .setDepth(big ? 25 : 20);
    const k = MOB_SCALE[type] ?? 0.82;
    img.setScale(k);
    this.enemies.set(id, { img, flip: false, big, type, base, castUntil: 0 });
    if (big) {
      img.setScale(0);
      this.tweens.add({ targets: img, scale: k, duration: 500, ease: 'Back.Out' });
    } else if (e.by !== undefined) {
      img.setScale(k * 0.3);
      this.tweens.add({ targets: img, scale: k, duration: 220, ease: 'Back.Out' });
    }
    this.meet(type, key, `${base}_0`);
  }

  /** 第一次遇到一种小怪：滑进来一张介绍卡。几种一起来时排队。 */
  private meet(type: EnemyId, key: string, frame: string) {
    if (this.party || type === 'grunt' || type === 'boss' || type === 'decoy') return;
    if (this.met.has(type)) return;
    this.met.add(type);
    if (!firstTime(DEF.gameId, `e_${type}`)) return;
    this.tips.intro(this.oy + 500, {
      key,
      frame,
      title: t(`qila.enemy.${type}`),
      body: t(`qila.foe.${type}`),
    });
  }

  private syncEnemies() {
    const now = this.logic.time;
    this.bars.clear();
    let boss: Enemy | undefined;
    for (const e of this.logic.enemies) {
      const v = this.enemies.get(e.id);
      if (!v) continue;
      if (v.big) boss = e;
      const p = this.path.at(e.pos);
      const frozen = now < e.frozenUntil;
      const fly = v.type === 'kite' ? 34 + Math.sin(now * 3 + e.id) * 7 : 0;
      const casting = v.big && now < v.castUntil;
      if (!frozen) {
        const n = Math.floor(now * (MOB_STEP[v.type] ?? 8) + e.id) % 3;
        v.img.setFrame(
          e.under ? 'e_digger_under' : casting ? `${v.base}_cast` : `${v.base}_${n}`,
          false,
          false,
        );
      }
      const hop = frozen || e.under || fly ? 0 : Math.abs(Math.sin(now * 9 + e.id)) * 5;
      v.img.setPosition(p.x, p.y + 22 - hop - fly);
      // 往左走时翻过来（图画的是朝右）
      if (p.dx !== 0) v.flip = p.dx < 0;
      v.img.setFlipX(v.flip);
      const mid = p.y + 22 - fly - v.img.displayHeight * 0.45;
      this.lastPos.set(e.id, { x: p.x, y: mid });
      this.tintEnemy(e, v, frozen, mid);
      if (!v.big && !e.under)
        this.drawBar(
          e,
          p.x,
          p.y + 14 - fly - v.img.displayHeight * 0.92,
          v.type === 'brute' ? 76 : 56,
        );
    }
    if (boss?.boss)
      this.bossBar.show(this.bossName(boss.boss, boss.enraged), boss.hp / boss.maxHp, boss.enraged);
    else this.bossBar.hide();
    const wall = this.logic.barrier;
    if (!wall && this.bags.length) {
      this.vanish(this.bags);
      this.bags = [];
    }
  }

  private tintEnemy(e: Enemy, v: EnemyView, frozen: boolean, mid: number) {
    const now = this.logic.time;
    if (frozen) {
      if (!v.ice)
        v.ice = this.add
          .image(0, 0, DEF.atlas, 'ice')
          .setDepth(v.img.depth + 1)
          .setAlpha(0.85);
      v.ice.setPosition(v.img.x, mid).setScale(v.big ? 1.8 : 1);
    } else if (v.ice) {
      v.ice.destroy();
      v.ice = undefined;
    }
    const veiled = now < e.veiledUntil;
    if (veiled) {
      if (!v.fog)
        v.fog = this.add
          .image(0, 0, DEF.atlas, 'fx_fog')
          .setDepth(v.img.depth + 1)
          .setAlpha(0.8);
      v.fog
        .setPosition(v.img.x + Math.sin(now * 2 + e.id) * 6, mid + 8)
        .setScale(v.big ? 2.8 : 1.4);
    } else if (v.fog) {
      v.fog.destroy();
      v.fog = undefined;
    }
    v.img.setAlpha(v.type === 'decoy' ? 0.6 : veiled ? 0.6 : 1);
    if (now < e.hardUntil) v.img.setTint(0x9a9aa8);
    // Boss 块头大，中毒减速整只变色会很脏，只保留冰冻、石化和狂暴的颜色
    else if (v.big) v.img.setTint(e.enraged ? 0xffa898 : 0xffffff);
    else if (e.dots.length) v.img.setTint(0xb8f59a);
    else if (now < e.slowUntil) v.img.setTint(0xa8e4ff);
    else if (now < e.vulnUntil) v.img.setTint(0xe0b0ff);
    else if (now < e.hasteUntil || now < e.dashUntil) v.img.setTint(0xffd9a0);
    else v.img.clearTint();
  }

  private drawBar(e: Enemy, x: number, y: number, w: number) {
    if (e.hp >= e.maxHp) return;
    const k = Math.max(0, e.hp / e.maxHp);
    this.bars.fillStyle(0x1d2b53, 0.85).fillRoundedRect(x - w / 2 - 2, y - 5, w + 4, 10, 4);
    this.bars
      .fillStyle(k > 0.5 ? 0x5bba47 : k > 0.25 ? 0xffc93c : 0xf2542d, 1)
      .fillRoundedRect(x - w / 2, y - 3, w * k, 6, 3);
  }

  /** 武器身上的状态：震晕转星星、网里、沙暴里、加速灯。每帧按逻辑来，不用计时器。 */
  private syncTowers() {
    const now = this.logic.time;
    const josh = now < this.logic.joshUntil;
    for (let s = 0; s < SLOTS; s++) {
      const img = this.towers[s];
      const tw = this.logic.slots[s];
      const stunned = !!tw && tw.stunUntil > now;
      let st = this.stuns[s];
      if (stunned && !st) {
        const { x, y } = this.slotXY(s);
        st = this.add.image(x, y - 56, DEF.atlas, 'stun').setDepth(30);
        this.stuns[s] = st;
      } else if (!stunned && st) {
        st.destroy();
        this.stuns[s] = null;
      } else if (st) st.setAngle((now * 400) % 360);
      if (!img || !tw) continue;
      if (stunned) img.setTint(0x777788);
      else if (this.logic.isNetted(s)) img.setTint(0xa8a8a8);
      else if (this.logic.isStormed(s)) img.setTint(0xe8c890);
      else if (josh) img.setTint(Math.sin(now * 12) > 0 ? 0xffe28a : 0xffffff);
      else img.clearTint();
    }
  }

  // ───────────────────────── Boss 和小怪的技能

  /** 一圈往外扩的光。 */
  private shockwave(x: number, y: number, tint: number, size = 2.6) {
    const ring = this.add.image(x, y, DEF.atlas, 'ring').setDepth(48).setScale(0.3).setTint(tint);
    this.tweens.add({
      targets: ring,
      scale: size,
      alpha: 0,
      duration: 460,
      onComplete: () => ring.destroy(),
    });
  }

  private vanish(list: Phaser.GameObjects.GameObject[]) {
    for (const o of list) {
      this.tweens.killTweensOf(o);
      o.disableInteractive();
      this.tweens.add({ targets: o, alpha: 0, duration: 200, onComplete: () => o.destroy() });
    }
  }

  /** 闪电从天上劈到一格。 */
  private lightning(x: number, y: number) {
    const b = this.add
      .image(x, y + 20, DEF.atlas, 'fx_bolt')
      .setOrigin(0.5, 1)
      .setDepth(56)
      .setScale(1.2, 1.8);
    this.tweens.add({ targets: b, alpha: 0, duration: 320, onComplete: () => b.destroy() });
    burst(this, x, y, 'fx-spark', 10, { tint: [0xfff27a, 0xffffff], lifespan: 300 }, 56);
  }

  /** 红圈闪着提醒：这一格马上要挨一下。 */
  private markSlot(slot: number) {
    const { x, y } = this.slotXY(slot);
    const m = this.add.image(x, y, DEF.atlas, 't_mark').setDepth(12).setScale(0.95);
    this.tweens.add({ targets: m, alpha: 0.35, scale: 0.8, duration: 170, yoyo: true, repeat: -1 });
    return m;
  }

  private puff(x: number, y: number, n = 5) {
    burst(
      this,
      x,
      y,
      DEF.atlas,
      n,
      { speed: { min: 20, max: 110 }, scale: { start: 1.2, end: 0.2 }, lifespan: 700 },
      54,
      'fx_fog',
    );
  }

  private skillFx(e: Extract<BattleEvent, { k: 'skill' }>) {
    const v = this.enemies.get(e.id);
    const at = this.lastPos.get(e.id);
    if (v) v.castUntil = this.logic.time + 0.7;
    switch (e.skill) {
      case 'dash':
        if (at) burst(this, at.x, at.y + 24, 'fx-dot', 4, { tint: 0xe0b070, lifespan: 300 }, 19);
        break;
      case 'bomb': {
        if (e.slot === undefined) break;
        const to = this.slotXY(e.slot);
        const from = at ?? to;
        const b = this.add.image(from.x, from.y, DEF.atlas, 'boom').setDepth(52).setScale(0.3);
        this.tweens.add({
          targets: b,
          x: to.x,
          y: to.y - 20,
          scale: 0.9,
          duration: 220,
          onComplete: () => {
            b.destroy();
            burst(this, to.x, to.y, 'fx-spark', 10, { tint: [0xff9f1c, 0xf2542d] }, 52);
          },
        });
        Sfx.play('cannon', { volume: 0.4, rate: 1.3 });
        break;
      }
      case 'steal':
        this.dropView(e.id);
        Sfx.play('leak', { volume: 0.7, rate: 1.4 });
        vibrate(40);
        floatText(this, this.scale.width / 2, this.oy + 660, `-${e.coins ?? 0}`, {
          size: 52,
          color: '#FF6A4A',
          depth: 60,
        });
        burst(
          this,
          this.scale.width / 2,
          this.oy + 690,
          DEF.atlas,
          8,
          { scale: { start: 0.6, end: 0.1 } },
          55,
          'coin',
        );
        break;
      case 'fog':
        if (at) this.puff(at.x, at.y, 7);
        break;
      case 'roar':
        Sfx.play('stun');
        this.cameras.main.shake(250, 0.006);
        if (at) this.shockwave(at.x, at.y, 0xffb070);
        break;
      case 'summon':
        Sfx.play('summon', { rate: 0.7 });
        if (at) this.puff(at.x, at.y, 5);
        break;
      case 'stomp':
        Sfx.play('drum', { volume: 0.7, rate: 0.7 });
        this.cameras.main.shake(260, 0.008);
        if (at) this.shockwave(at.x, at.y + 50, 0xffc93c, 3.2);
        break;
      case 'harden':
        Sfx.play('stun', { rate: 0.6 });
        if (at) this.shockwave(at.x, at.y, 0xb8b8c8, 1.8);
        break;
      case 'sandstorm':
        this.sandRow(e.slots ?? [], 1400);
        Sfx.play('boss', { volume: 0.6 });
        break;
      case 'blink':
        Sfx.play('frost', { volume: 0.5, rate: 0.6 });
        for (const pos of [e.from, e.to]) {
          if (pos === undefined) continue;
          const p = this.path.at(pos);
          this.puff(p.x, p.y - 40, 8);
        }
        break;
      case 'thunderWarn':
        this.strikeMarks.set(
          e.id,
          (e.slots ?? []).map((s) => this.markSlot(s)),
        );
        Sfx.play('wave', { volume: 0.4, rate: 1.4 });
        this.trapTip('bolt');
        break;
      case 'thunder':
        this.vanish(this.strikeMarks.get(e.id) ?? []);
        this.strikeMarks.delete(e.id);
        if (e.cancelled) break;
        for (const s of e.slots ?? []) {
          const { x, y } = this.slotXY(s);
          this.lightning(x, y);
        }
        Sfx.play('bolt', { volume: 0.7, rate: 0.7 });
        this.cameras.main.flash(90, 200, 215, 255);
        break;
      case 'rain':
        for (const id of (e.targets ?? []).slice(0, 20)) {
          const p = this.lastPos.get(id);
          if (p) burst(this, p.x, p.y, 'fx-spark', 3, { tint: 0x7ae0ff, lifespan: 500 }, 50);
        }
        break;
    }
  }

  /** 沙尘横扫一排。 */
  private sandRow(slots: number[], ms: number) {
    if (!slots.length) return;
    const { y } = this.slotXY(slots[0]!);
    for (let i = 0; i < 6; i++) {
      const d = this.add
        .image(-120 - i * 130, y + (i % 2 ? 22 : -22), DEF.atlas, 'fx_sand')
        .setDepth(34)
        .setAlpha(0.85)
        .setScale(1.1);
      this.tweens.add({
        targets: d,
        x: `+=${this.scale.width + 1000}`,
        angle: 360,
        duration: ms + 500,
        onComplete: () => d.destroy(),
      });
    }
  }

  // ───────────────────────── 掉落的道具

  private dropFx(id: number, type: DropId, pos: number) {
    const p = this.path.at(pos);
    const x = Phaser.Math.Clamp(p.x, 50, this.scale.width - 50);
    const img = this.add
      .image(x, p.y - 40, DEF.atlas, `d_${type}`)
      .setDepth(58)
      .setScale(0);
    img.setInteractive({ useHandCursor: true });
    img.on('pointerdown', () => {
      if (!this.ended) this.logic.collect(id);
    });
    this.dropViews.set(id, img);
    this.tweens.add({ targets: img, scale: 1.05, duration: 260, ease: 'Back.Out' });
    this.tweens.add({
      targets: img,
      y: p.y - 58,
      duration: 480,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
      delay: 260,
    });
    Sfx.play('coin', { volume: 0.5, rate: 1.3 });
  }

  private pickFx(id: number, type: DropId, count: number) {
    const img = this.dropViews.get(id);
    this.dropViews.delete(id);
    if (!img) return;
    this.tweens.killTweensOf(img);
    img.disableInteractive().setDepth(530);
    const to = count
      ? this.itemBar.spotOf(type)
      : { x: this.party ? this.scale.width - 230 : 124, y: this.party ? 132 : 58 };
    this.tweens.add({
      targets: img,
      x: to.x,
      y: to.y,
      scale: 0.8,
      duration: 340,
      ease: 'Cubic.In',
      onComplete: () => {
        img.destroy();
        if (count) this.itemBar.bump(type);
        Sfx.play('summon', { volume: 0.35, rate: 1.5 });
      },
    });
    if (!count) return;
    if (firstTime(DEF.gameId, 'items')) this.tips.line(t('qila.itemHint'), 4200);
    else if (type !== 'dawa' && !this.met.has(type)) {
      this.met.add(type);
      if (firstTime(DEF.gameId, `d_${type}`))
        this.tips.line(`${t(`qila.item.${type}`)}: ${t(`qila.itemDo.${type}`)}`, 2800);
    }
  }

  private useFx(e: Extract<BattleEvent, { k: 'use' }>) {
    const { width: W } = this.scale;
    const gain = (n: number, x: number, y: number) => {
      floatText(this, x, y, `+${n}`, { size: 44, color: '#FFC93C', depth: 60 });
      Sfx.play('coin');
    };
    const hits = (e.targets ?? [])
      .map((id) => this.targetXY(id))
      .filter((p): p is { x: number; y: number } => !!p);
    switch (e.type) {
      case 'pouch':
        gain(e.amount ?? 0, 190, 100);
        break;
      case 'josh':
        Sfx.play('drum', { volume: 0.7, rate: 1.2 });
        for (let s = 0; s < SLOTS; s++) {
          if (!this.towers[s]) continue;
          const { x, y } = this.slotXY(s);
          burst(this, x, y, 'fx-spark', 5, { tint: [0xffc93c, 0xff9f1c], lifespan: 420 }, 20);
        }
        this.cameras.main.flash(140, 255, 210, 110);
        break;
      case 'chill':
        Sfx.play('frost', { volume: 0.8 });
        this.cameras.main.flash(160, 150, 220, 255);
        burst(
          this,
          W / 2,
          this.oy + 420,
          DEF.atlas,
          22,
          {
            x: { min: -320, max: 320 },
            y: { min: -200, max: 200 },
            speed: { min: 20, max: 80 },
            lifespan: 900,
            scale: { start: 1.3, end: 0 },
          },
          55,
          'flake',
        );
        break;
      case 'patakha': {
        const p = this.path.at(e.pos ?? 0);
        const k = ((e.radius ?? 0.08) * this.path.total * 2.4) / 128;
        const b = this.add
          .image(p.x, p.y - 30, DEF.atlas, 'boom')
          .setDepth(56)
          .setScale(0.2);
        this.tweens.add({
          targets: b,
          scale: k,
          alpha: { from: 1, to: 0 },
          duration: 480,
          onComplete: () => b.destroy(),
        });
        burst(
          this,
          p.x,
          p.y - 30,
          'fx-spark',
          26,
          {
            tint: [0xff5a3c, 0xffc93c, 0x7fd1f2, 0xff8ad0],
            speed: { min: 120, max: 460 },
            lifespan: 700,
          },
          57,
        );
        Sfx.play('cannon', { volume: 0.9, rate: 0.8 });
        this.cameras.main.shake(260, 0.01);
        vibrate(30);
        break;
      }
      case 'bijli':
        Sfx.play('bolt', { volume: 0.9, rate: 0.8 });
        this.cameras.main.flash(100, 220, 230, 255);
        for (const p of hits) this.lightning(p.x, p.y);
        if (hits.length) this.zap(hits, 6);
        break;
      case 'dawa':
        if (e.coins) gain(e.coins, 190, 180);
        else {
          this.showHearts();
          const h = this.hearts[(e.hearts ?? 1) - 1];
          if (h) {
            this.tweens.add({ targets: h, scale: 1.7, duration: 160, yoyo: true });
            burst(this, h.x, h.y, 'fx-spark', 10, { tint: 0xff7a9a }, 510);
          }
          Sfx.play('win', { volume: 0.4, rate: 1.5 });
        }
        break;
      case 'bori': {
        const p = this.path.at(e.pos ?? 0);
        for (const [dx, dy] of [
          [-20, 8],
          [22, 14],
          [0, -14],
        ] as const) {
          const b = this.add
            .image(p.x + dx, p.y + dy - 160, DEF.atlas, 'd_bori')
            .setDepth(27)
            .setScale(0.85);
          this.bags.push(b);
          this.tweens.add({ targets: b, y: p.y + dy, duration: 240, ease: 'Bounce.Out' });
        }
        Sfx.play('cannon', { volume: 0.4, rate: 0.6 });
        break;
      }
      case 'magnet':
        Sfx.play('coin', { rate: 0.8 });
        burst(
          this,
          W / 2,
          this.oy + 420,
          DEF.atlas,
          16,
          {
            x: { min: -280, max: 280 },
            y: { min: -180, max: 180 },
            speed: { min: 20, max: 120 },
            scale: { start: 0.8, end: 0.1 },
            lifespan: 800,
          },
          55,
          'coin',
        );
        floatText(this, W / 2, this.oy + 420, `×${e.amount ?? 2}`, {
          size: 64,
          color: '#FFC93C',
          depth: 60,
        });
        break;
      case 'scroll': {
        if (e.coins) gain(e.coins, 190, 100);
        const tw = e.slot === undefined ? null : this.logic.slots[e.slot];
        if (e.slot === undefined || !tw) break;
        this.placeTower(e.slot, true);
        const { x, y } = this.slotXY(e.slot);
        mergeFx(this, x, y, tw.level, MAX_LEVEL);
        break;
      }
    }
  }

  private showHearts() {
    this.hearts.forEach((h, i) => h.setFrame(i < this.logic.hearts ? 'heart' : 'heart_off'));
  }

  // ───────────────────────── 陷阱

  private trapTip(kind: Trap['kind']) {
    if (!this.party && firstTime(DEF.gameId, `t_${kind}`))
      this.tips.now(t(`qila.trap.${kind}`), 3600);
  }

  /** 预警：标出要出事的格子。 */
  private trapView(id: number) {
    const tr = this.logic.traps.find((x) => x.id === id);
    if (!tr) return;
    const slots = tr.slots ?? (tr.slot === undefined ? [] : [tr.slot]);
    this.trapViews.set(
      id,
      slots.map((s) => this.markSlot(s)),
    );
  }

  private trapStart(e: Extract<BattleEvent, { k: 'trap' }>) {
    this.vanish(this.trapViews.get(e.id) ?? []);
    const list: Phaser.GameObjects.GameObject[] = [];
    this.trapViews.set(e.id, list);
    this.trapTip(e.kind);
    switch (e.kind) {
      case 'net':
      case 'rock': {
        const { x, y } = this.slotXY(e.slot!);
        const img = this.add
          .image(x, y - 420, DEF.atlas, e.kind === 'net' ? 't_net' : 't_rock')
          .setDepth(32)
          .setInteractive({ useHandCursor: true });
        img.on('pointerdown', () => {
          if (!this.ended) this.logic.tapTrap(e.id);
        });
        this.tweens.add({
          targets: img,
          y: y - 4,
          duration: 260,
          ease: e.kind === 'net' ? 'Quad.In' : 'Bounce.Out',
        });
        list.push(img);
        // 正拖着的武器被网住：放回原位
        if (e.kind === 'net' && this.dragFrom === e.slot) {
          this.dragFrom = -1;
          this.highlights.forEach((h) => h.setVisible(false));
          this.placeTower(e.slot!);
        }
        Sfx.play(e.kind === 'net' ? 'arrow' : 'cannon', { volume: 0.6, rate: 0.7 });
        if (e.kind === 'rock') this.cameras.main.shake(140, 0.005);
        break;
      }
      case 'storm':
        this.sandRow(e.slots ?? [], (e.time ?? 5) * 500);
        this.time.delayedCall(((e.time ?? 5) * 450) / this.speed, () => {
          if (this.trapViews.has(e.id)) this.sandRow(e.slots ?? [], (e.time ?? 5) * 400);
        });
        Sfx.play('wave', { volume: 0.5, rate: 0.7 });
        break;
      case 'bolt': {
        const { x, y } = this.slotXY(e.slot!);
        this.lightning(x, y);
        Sfx.play('bolt', { volume: 0.7, rate: 0.7 });
        break;
      }
      case 'fog':
      case 'mud': {
        const a = e.a ?? 0;
        const b = e.b ?? a;
        const fog = e.kind === 'fog';
        const n = fog ? 4 : 3;
        for (let i = 0; i < n; i++) {
          const p = this.path.at(a + ((b - a) * (i + 0.5)) / n);
          const img = this.add
            .image(p.x, p.y + (fog ? -20 : 14), DEF.atlas, fog ? 't_fog' : 't_mud')
            .setDepth(fog ? 30 : 4)
            .setAlpha(0);
          this.tweens.add({ targets: img, alpha: fog ? 0.8 : 1, duration: 400 });
          if (fog)
            this.tweens.add({
              targets: img,
              x: p.x + (i % 2 ? 18 : -18),
              duration: 1600,
              yoyo: true,
              repeat: -1,
              ease: 'Sine.InOut',
            });
          list.push(img);
        }
        break;
      }
    }
  }

  private targetXY(id: number) {
    return this.lastPos.get(id);
  }

  /** 一次出手的画面：弹道飞过去，命中时爆一下。逻辑里伤害已经结算，这里只是演出。 */
  private shotFx(slot: number, type: WeaponId, level: number, targets: number[], splash?: number) {
    const from = this.slotXY(slot);
    const sy = from.y - 40;
    const tower = this.towers[slot];
    if (tower) {
      const k = this.towerScale(level);
      this.tweens.add({
        targets: tower,
        scaleX: k * 1.1,
        scaleY: k * 0.9,
        duration: 60,
        yoyo: true,
      });
    }
    if (this.fxCount > 120) return;
    const fly = (
      frame: string,
      id: number,
      ms: number,
      arc: number,
      onHit?: (x: number, y: number) => void,
      scale = 1,
    ) => {
      const to = this.targetXY(id);
      if (!to) return;
      const img = this.add.image(from.x, sy, DEF.atlas, frame).setDepth(50).setScale(scale);
      img.setRotation(Math.atan2(to.y - sy, to.x - from.x));
      this.fxCount++;
      const sx = from.x;
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: ms / this.speed,
        onUpdate: (tw) => {
          const k = tw.getValue() ?? 0;
          const cur = this.targetXY(id) ?? to;
          const x = sx + (cur.x - sx) * k;
          const y = sy + (cur.y - sy) * k - Math.sin(k * Math.PI) * arc;
          if (arc) img.setRotation(img.rotation + 0.3);
          img.setPosition(x, y);
        },
        onComplete: () => {
          this.fxCount--;
          img.destroy();
          onHit?.(img.x, img.y);
        },
      });
    };
    switch (type) {
      case 'archer': {
        Sfx.play('arrow', { volume: 0.25, rate: 0.9 + Math.random() * 0.3 });
        const frame = level >= 5 ? 'arrow_fire' : 'arrow';
        targets.forEach((id, i) =>
          this.time.delayedCall((i * 40) / this.speed, () =>
            fly(frame, id, 170, 0, (x, y) =>
              burst(
                this,
                x,
                y,
                'fx-spark',
                3,
                {
                  tint: level >= 5 ? 0xff9f1c : 0xffffff,
                  lifespan: 220,
                  speed: { min: 40, max: 140 },
                },
                52,
              ),
            ),
          ),
        );
        break;
      }
      case 'cannon': {
        Sfx.play('cannon', { volume: 0.4, rate: 0.9 + Math.random() * 0.2 });
        const frame = level >= 5 ? 'ball_fire' : 'ball';
        const r = (splash ?? 0.06) * this.path.total;
        for (const id of targets) {
          fly(frame, id, 360, 90, (x, y) => {
            const b = this.add.image(x, y, DEF.atlas, 'boom').setDepth(52).setScale(0.2);
            this.tweens.add({
              targets: b,
              scale: (r * 2) / 128,
              alpha: 0,
              duration: 320,
              onComplete: () => b.destroy(),
            });
            if (level >= 5)
              burst(
                this,
                x,
                y,
                'fx-spark',
                8,
                { tint: [0xff9f1c, 0xf2542d], lifespan: 500, speed: { min: 40, max: 180 } },
                52,
              );
            if (level >= 6) this.cameras.main.shake(80, 0.003);
          });
        }
        break;
      }
      case 'frost': {
        Sfx.play('frost', { volume: 0.25 });
        if (level >= 7) {
          // 暴风雪：全场飘雪
          burst(
            this,
            this.scale.width / 2,
            this.oy + 420,
            DEF.atlas,
            18,
            {
              x: { min: -320, max: 320 },
              y: { min: -200, max: 200 },
              speed: { min: 20, max: 80 },
              lifespan: 900,
              scale: { start: 1.2, end: 0 },
            },
            55,
            'flake',
          );
        }
        for (const id of targets.slice(0, 6))
          fly('shard', id, 200, 0, (x, y) =>
            burst(
              this,
              x,
              y,
              DEF.atlas,
              4,
              { speed: { min: 30, max: 120 }, lifespan: 350 },
              52,
              'flake',
            ),
          );
        break;
      }
      case 'bolt': {
        Sfx.play('bolt', { volume: 0.25, rate: 0.9 + Math.random() * 0.3 });
        const pts = [
          { x: from.x, y: from.y - 70 },
          ...targets
            .map((id) => this.targetXY(id))
            .filter((p): p is { x: number; y: number } => !!p),
        ];
        this.zap(pts, level);
        break;
      }
      case 'venom': {
        Sfx.play('venom', { volume: 0.3 });
        const frame = level >= 5 ? 'glob_purple' : 'glob';
        for (const id of targets)
          fly(frame, id, 300, 60, (x, y) =>
            burst(
              this,
              x,
              y,
              'fx-dot',
              8,
              {
                tint: level >= 5 ? 0x9b4fd6 : 0x5bba47,
                speed: { min: 30, max: 120 },
                lifespan: 500,
              },
              52,
            ),
          );
        break;
      }
      case 'drum': {
        Sfx.play('drum', { volume: 0.35 });
        const ring = this.add
          .image(from.x, from.y, DEF.atlas, 'ring')
          .setDepth(48)
          .setScale(0.3)
          .setAlpha(0.9);
        ring.setTint(level >= 5 ? 0xffc93c : 0xffffff);
        this.tweens.add({
          targets: ring,
          scale: 2 + level * 0.3,
          alpha: 0,
          duration: 420,
          onComplete: () => ring.destroy(),
        });
        for (const id of targets) {
          const v = this.enemies.get(id);
          if (v)
            this.tweens.add({
              targets: v.img,
              angle: { from: -8, to: 8 },
              duration: 60,
              yoyo: true,
              onComplete: () => v.img.setAngle(0),
            });
        }
        break;
      }
    }
  }

  private zap(pts: Array<{ x: number; y: number }>, level: number) {
    const g = this.zaps;
    const draw = (alpha: number) => {
      g.clear();
      for (const [w, col] of [
        [10 + level, 0x7fd1f2],
        [4, 0xfff27a],
      ] as const) {
        g.lineStyle(w, col, alpha);
        g.beginPath();
        g.moveTo(pts[0]!.x, pts[0]!.y);
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1]!;
          const b = pts[i]!;
          for (let k = 1; k <= 4; k++) {
            const x = a.x + ((b.x - a.x) * k) / 4 + (k < 4 ? Phaser.Math.Between(-14, 14) : 0);
            const y = a.y + ((b.y - a.y) * k) / 4 + (k < 4 ? Phaser.Math.Between(-14, 14) : 0);
            g.lineTo(x, y);
          }
        }
        g.strokePath();
      }
    };
    draw(1);
    for (const p of pts.slice(1))
      burst(
        this,
        p.x,
        p.y,
        'fx-spark',
        3,
        { tint: 0xfff27a, lifespan: 200, speed: { min: 40, max: 160 } },
        52,
      );
    this.tweens.addCounter({
      from: 1,
      to: 0,
      duration: 160,
      onUpdate: (tw) => draw(tw.getValue() ?? 0),
      onComplete: () => g.clear(),
    });
  }

  // ───────────────────────── HUD / 结束

  private refreshHud() {
    this.race?.report(this.logic.kills * 10 + this.logic.wavesCleared * 200);
    this.coins.set(this.logic.coins);
    const price = this.logic.summonPrice;
    this.summonBtn.label.setText(`${t('qila.summon')}  ● ${fmtBig(price)}`);
    this.summonBtn.label.setScale(1);
    if (this.summonBtn.label.width > 280)
      this.summonBtn.label.setScale(280 / this.summonBtn.label.width);
    this.summonBtn.setEnabled(this.logic.coins >= price && this.logic.emptySlots.length > 0);
    const total = this.logic.wavesTotal;
    this.waveText.setText(
      this.endless
        ? t('td.waveN', { n: this.logic.waveIndex + 1 })
        : t('td.waveOf', { n: Math.min(total, this.logic.waveIndex + 1), m: total }),
    );
  }

  private outcome(won: boolean): OutcomeOpts {
    return {
      def: DEF,
      stage: this.stageN,
      endless: this.endless,
      won,
      stars: this.logic.stars,
      progress: this.logic.progress,
      waves: this.logic.wavesCleared,
      score: this.logic.score,
      revives: this.revives,
      canRevive: sdkReady() && this.revives < MAX_REVIVES && canGet('revive'),
      onRevive: () => this.doRevive(),
      onSkip: () => undefined,
    };
  }

  private finish(won: boolean) {
    if (this.ended) return;
    this.ended = true;
    if (this.race) {
      this.race.finish(this.logic.kills * 10 + this.logic.wavesCleared * 200);
      return;
    }
    this.dragFrom = -1;
    this.highlights.forEach((h) => h.setVisible(false));
    this.time.delayedCall(won ? 500 : 650, () => {
      const o = this.outcome(won);
      if (!won && o.canRevive) showRevive(this, o);
      else showResult(this, o);
    });
  }

  private doRevive() {
    this.revives++;
    this.logic.revive();
    this.ended = false;
    for (const [id, v] of this.enemies) {
      if (!this.logic.enemies.some((e) => e.id === id)) {
        burst(this, v.img.x, v.img.y, 'fx-spark', 6, { tint: [0xffc93c, 0xffffff] }, 50);
        this.dropView(id);
      }
    }
    this.showHearts();
    floatText(this, this.scale.width / 2, this.scale.height * 0.4, t('common.revived'), {
      size: 72,
      color: '#5BBA47',
    });
  }
}
