import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, fadeIn, floatText, hitStop } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { getParty } from '../../../_kit/src/party';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { payEntry, sdkReady, spend, spendError } from '../../../_kit/src/sdk';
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
import { Battle, cellOf, colOf, rowOf, type BattleEvent, type Pest } from '../logic/battle';
import {
  CELLS,
  COLS,
  COST,
  CRATE_WATER,
  FORMS,
  HEARTS,
  MAX_LEVEL,
  PEST,
  REROLL_COST,
  ROWS,
  TRAY,
  type DropId,
  type PestId,
  type PlantId,
  type TrapKind,
} from '../logic/defs';
import { ENDLESS_FROM, makeStage } from '../logic/stage';
import { CH2 } from '../chapter2';
import { DEF } from '../def';

/** 和 content/art/pipeline/td/art.py 里的菜园网格一致（背景坐标）。 */
const GX = 84;
const GY = 236;
const CW = 88;
const RH = 112;
const MAX_REVIVES = 2;
const MAX_CRATES = 3;
/** 第二章素材没下来时的替身 */
const FALLBACK: Record<string, string> = {
  e_parrot: 'e_moth',
  e_mole: 'e_beetle',
  e_stink: 'e_beetle',
  e_termite: 'e_cater',
  e_mite: 'e_larva',
  e_frostbug: 'e_beetle',
  e_leafcut: 'e_hopper',
  b_surang: 'b_stag',
  b_pala: 'b_ghonga',
  b_deemak: 'b_tiddi',
};
/** 脚底在图里的高度（没写的 0.885） */
const FOOT: Partial<Record<PestId, number>> = { aphid: 0.86, mite: 0.86, larva: 0.875 };
/** 走路每秒几帧（没写的 8） */
const STEP: Partial<Record<PestId, number>> = {
  locust: 12,
  snail: 4,
  cater: 6,
  moth: 14,
  parrot: 12,
};
const BOSS_SCALE = 0.76;

interface PestView {
  img: Phaser.GameObjects.Image;
  big: boolean;
  hopUntil: number;
  type: PestId;
  /** 图集名和帧名前缀（后面接 _0 _1 _2） */
  key: string;
  base: string;
  k: number;
  castUntil: number;
  /** 画面上的位置：Boss 冲锋、换行时滑过去，不瞬移 */
  x: number;
  y: number;
}

type Drag = { kind: 'seed'; index: number } | { kind: 'plant'; cell: number } | null;

export class GameScene extends Phaser.Scene {
  private logic!: Battle;
  private oy = 0;
  private stageN = 1;
  private endless = false;
  private speed = 1;
  private ended = false;
  private revives = 0;
  private plants: (Phaser.GameObjects.Image | null)[] = [];
  private tiles: Phaser.GameObjects.Image[] = [];
  private pests = new Map<number, PestView>();
  private lastPos = new Map<number, { x: number; y: number }>();
  private warns: Phaser.GameObjects.Container[] = [];
  private cards: Phaser.GameObjects.Container[] = [];
  private bars!: Phaser.GameObjects.Graphics;
  private hearts: Phaser.GameObjects.Image[] = [];
  private water!: ReturnType<typeof coinPill>;
  private rerollBtn!: ReturnType<typeof makeButton>;
  private shovelBtn!: Phaser.GameObjects.Container;
  private crateChip?: ReturnType<typeof itemChip>;
  private waveText!: Phaser.GameObjects.Text;
  private ghost?: Phaser.GameObjects.Image;
  private drag: Drag = null;
  private dragMoved = false;
  private shovel = false;
  private fxCount = 0;
  private dropViews = new Map<number, Phaser.GameObjects.Image>();
  private trapViews = new Map<number, Phaser.GameObjects.Image>();
  /** 每格的状态图：红圈预警、黏液、冰霜。按逻辑状态每帧对一遍 */
  private marks: (Phaser.GameObjects.Image | null)[] = [];
  private slimes: (Phaser.GameObjects.Image | null)[] = [];
  private frosts: (Phaser.GameObjects.Image | null)[] = [];
  private itemBar!: ItemBar<DropId>;
  private bossBar!: BossBar;
  private met = new Set<string>();
  private tips!: Tips;
  /** 道具按钮那一行（种子盘和底栏中间），新虫介绍也在这里出 */
  private itemY = 0;
  /** 第二章素材还在下，这一局先不开始 */
  private waiting = false;
  /** 刚点的是陷阱，松手时不弹作物说明 */
  private tapped = false;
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
    this.plants = new Array(CELLS).fill(null);
    this.tiles = [];
    this.pests.clear();
    this.lastPos.clear();
    this.warns = [];
    this.cards = [];
    this.hearts = [];
    this.drag = null;
    this.shovel = false;
    this.fxCount = 0;
    this.speed = 1;
    this.dragMoved = false;
    this.ghost = undefined;
    this.crateChip = undefined;
    this.dropViews.clear();
    this.trapViews.clear();
    this.marks = new Array(CELLS).fill(null);
    this.slimes = new Array(CELLS).fill(null);
    this.frosts = new Array(CELLS).fill(null);
    this.met.clear();
    this.waiting = false;
    this.tapped = false;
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
    this.oy = Math.round(Math.min(120, (H - 1280) / 2));
    const dusk = late && CH2.ready(this.game);
    stageBackdrop(this, {
      key: dusk ? CH2.bg : DEF.bg,
      oy: this.oy,
      band: stage.band,
      top: dusk ? 0x5d3a7a : 0x81d2f2,
      bottom: dusk ? 0x56713f : 0x69ad4d,
    });
    if (dusk) weather(this, 'petal');

    for (let c = 0; c < CELLS; c++) {
      const { x, y } = this.cellXY(c);
      this.tiles.push(this.add.image(x, y, DEF.atlas, 'tile_hi').setVisible(false).setDepth(2));
    }
    for (let r = 0; r < ROWS; r++) {
      const y = this.rowY(r);
      const icon = this.add.image(0, 0, DEF.atlas, 'warn').setScale(0.9);
      const c = this.add
        .container(W - 30, y, [icon])
        .setDepth(30)
        .setVisible(false);
      this.tweens.add({ targets: icon, scale: 1.05, duration: 350, yoyo: true, repeat: -1 });
      this.warns.push(c);
    }
    const garden = this.add
      .zone(GX, GY + this.oy, COLS * CW, ROWS * RH)
      .setOrigin(0)
      .setInteractive();
    garden.on('pointerdown', (p: Phaser.Input.Pointer) => this.downGarden(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.moveDrag(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => this.endDrag(p));
    this.bars = this.add.graphics().setDepth(40);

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
    this.water = coinPill(
      this,
      this.party ? W - 250 : 104,
      this.party ? 132 : 58,
      [DEF.atlas, 'drop'],
      this.logic.water,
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

    // 种子盘
    const trayY = Math.min(H - 300, this.oy + 930);
    for (let i = 0; i < TRAY; i++) this.cards.push(this.makeCard(i, W / 2 + (i - 1) * 200, trayY));
    this.refreshCards();

    // 底栏
    const by = H - 76;
    this.rerollBtn = makeButton(
      this,
      W / 2 - 40,
      by,
      `${t('bagh.reroll')} ${REROLL_COST}`,
      () => this.reroll(),
      { width: 250, height: 96, style: 'secondary', fontSize: 30, icon: 'reroll' },
    );
    this.shovelBtn = this.makeShovel(W / 2 + 160, by);
    speedButton(this, W - 62, by, (k) => (this.speed = k));
    if (sdkReady() && !this.party)
      this.crateChip = itemChip(
        this,
        72,
        by - 14,
        'extra_moves',
        undefined,
        () => void this.buyCrate(),
        84,
      );
    this.tips = new Tips(this, () => !this.ended);
    this.bossBar = new BossBar(this, W / 2, 190);
    this.itemY = Math.round((trayY + 75 + by - 66) / 2);
    this.itemBar = new ItemBar<DropId>(this, {
      atlas: DEF.atlas,
      bag: this.logic.bag,
      now: () => this.logic.time,
      state: (k) => this.logic.itemState(k),
      use: (k) => this.logic.useItem(k),
      spot: (i) => ({ x: 72 + i * 96, y: this.itemY }),
      r: 40,
      name: (k) => t(`bagh.item.${k}`),
      hint: (k) => t(`bagh.itemDo.${k}`),
      enabled: () => !this.ended,
    });
    this.refreshHud();
    if (this.stageN <= 2 && !this.endless)
      this.time.delayedCall(700, () => toast(this, t('bagh.tutorial'), 5200));
  }

  override update(_t: number, delta: number) {
    if (this.waiting || this.ended) return;
    const dt = Math.min(0.1, delta / 1000) * this.speed;
    for (const e of this.logic.step(dt)) this.onEvent(e);
    this.syncPests();
    this.syncCells();
    this.itemBar.update();
    this.refreshHud();
  }

  // ───────────────────────── 布局

  private rowY(r: number) {
    return GY + r * RH + RH / 2 + this.oy;
  }

  private cellXY(c: number) {
    return { x: GX + colOf(c) * CW + CW / 2, y: this.rowY(rowOf(c)) };
  }

  private cellAt(x: number, y: number) {
    const c = Math.floor((x - GX) / CW);
    const r = Math.floor((y - GY - this.oy) / RH);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return -1;
    return cellOf(r, c);
  }

  private plantScale(level: number) {
    return 0.8 + level * 0.03;
  }

  private placePlant(c: number, pop = false) {
    this.plants[c]?.destroy();
    this.plants[c] = null;
    const pl = this.logic.grid[c];
    if (!pl) return;
    const { x, y } = this.cellXY(c);
    const img = this.add
      .image(x, y - 4, DEF.atlas, `p_${pl.type}_${pl.level}`)
      .setDepth(10 + rowOf(c));
    const k = this.plantScale(pl.level);
    img.setScale(pop ? 0 : k);
    if (pop) this.tweens.add({ targets: img, scale: k, duration: 320, ease: 'Back.Out' });
    // 轻轻摇摆
    this.tweens.add({
      targets: img,
      angle: { from: -2, to: 2 },
      duration: 1200 + Math.random() * 400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    this.plants[c] = img;
  }

  private makeCard(i: number, x: number, y: number) {
    const bg = this.add.image(0, 0, DEF.atlas, 'card');
    const icon = this.add.image(0, -18, DEF.atlas, 'seed_mirchi').setScale(0.95);
    const drop = this.add.image(-30, 46, DEF.atlas, 'drop').setScale(0.8);
    const cost = label(this, 2, 46, '', { size: 30, color: '#1D2B53', stroke: false }).setOrigin(
      0,
      0.5,
    );
    const c = this.add.container(x, y, [bg, icon, drop, cost]).setDepth(100).setSize(170, 150);
    c.setInteractive({ useHandCursor: true });
    c.on('pointerdown', (p: Phaser.Input.Pointer) => this.downCard(i, p));
    return c;
  }

  private refreshCards() {
    this.cards.forEach((c, i) => {
      const type = this.logic.tray[i]!;
      (c.list[1] as Phaser.GameObjects.Image).setFrame(`seed_${type}`);
      (c.list[3] as Phaser.GameObjects.Text).setText(String(COST[type]));
      c.setAlpha(this.logic.water >= COST[type] ? 1 : 0.55);
    });
  }

  private makeShovel(x: number, y: number) {
    const g = this.add.graphics();
    const tx = label(this, 0, 0, t('bagh.shovel'), { size: 28, color: '#FFFFFF' });
    const c = this.add.container(x, y, [g, tx]).setDepth(500).setSize(120, 72);
    const draw = () => {
      g.clear();
      g.fillStyle(this.shovel ? 0xf2542d : 0x1d2b53, 0.9).fillRoundedRect(-60, -36, 120, 72, 24);
      g.lineStyle(4, 0x1d2b53, 1).strokeRoundedRect(-60, -36, 120, 72, 24);
    };
    draw();
    c.setInteractive({ useHandCursor: true });
    c.on('pointerup', () => {
      this.shovel = !this.shovel;
      Sfx.play('ui_click');
      draw();
      if (this.shovel) toast(this, t('bagh.digHint'), 1400);
    });
    return Object.assign(c, { redraw: draw });
  }

  // ───────────────────────── 操作

  private downCard(i: number, p: Phaser.Input.Pointer) {
    if (this.ended) return;
    if (this.logic.trayLocked) {
      this.tweens.add({
        targets: this.cards[i]!,
        angle: { from: -4, to: 4 },
        duration: 60,
        yoyo: true,
      });
      this.cards[i]!.setAngle(0);
      return;
    }
    const type = this.logic.tray[i]!;
    if (this.logic.water < COST[type]) {
      toast(this, t('bagh.needWater'), 1200);
      return;
    }
    this.drag = { kind: 'seed', index: i };
    this.dragMoved = false;
    this.ghost = this.add
      .image(p.x, p.y - 40, DEF.atlas, `p_${type}_1`)
      .setDepth(200)
      .setAlpha(0.9);
    this.tweens.add({ targets: this.cards[i]!, scale: 0.92, duration: 80 });
    for (let c = 0; c < CELLS; c++) this.tiles[c]!.setVisible(this.logic.canPlant(i, c));
    Sfx.play('ui_click', { volume: 0.5 });
  }

  private downGarden(p: Phaser.Input.Pointer) {
    if (this.ended) return;
    const c = this.cellAt(p.x, p.y);
    // 杂草、地洞：点一下就拔 / 填。洞上的作物同时也能拖走
    this.tapped = false;
    for (const tr of [...this.logic.traps])
      if (tr.state === 'on' && tr.cell === c && c >= 0) this.tapped = this.logic.tapTrap(tr.id);
    if (c < 0 || !this.logic.grid[c] || !this.plants[c]) return;
    if (this.shovel) {
      this.logic.dig(c);
      Sfx.play('plant', { rate: 0.7 });
      const img = this.plants[c]!;
      this.plants[c] = null;
      burst(this, img.x, img.y, 'fx-dust', 8, { tint: 0x8a5a2b, speed: { min: 40, max: 160 } }, 50);
      this.tweens.add({
        targets: img,
        y: img.y + 30,
        alpha: 0,
        scale: 0.2,
        duration: 220,
        onComplete: () => img.destroy(),
      });
      this.shovel = false;
      (this.shovelBtn as unknown as { redraw: () => void }).redraw();
      return;
    }
    this.drag = { kind: 'plant', cell: c };
    this.dragMoved = false;
    const img = this.plants[c]!;
    this.tweens.killTweensOf(img);
    img
      .setAngle(0)
      .setDepth(200)
      .setScale(this.plantScale(this.logic.grid[c]!.level) * 1.12);
    for (let o = 0; o < CELLS; o++) this.tiles[o]!.setVisible(this.logic.canMerge(c, o));
  }

  private moveDrag(p: Phaser.Input.Pointer) {
    if (!this.drag) return;
    if (Math.hypot(p.x - p.downX, p.y - p.downY) > 12) this.dragMoved = true;
    if (this.drag.kind === 'seed') this.ghost?.setPosition(p.x, p.y - 40);
    else this.plants[this.drag.cell]?.setPosition(p.x, p.y - 40);
  }

  private endDrag(p: Phaser.Input.Pointer) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    this.tiles.forEach((tl) => tl.setVisible(false));
    const to = this.cellAt(p.x, p.y - 40);
    if (d.kind === 'seed') {
      this.ghost?.destroy();
      this.ghost = undefined;
      this.tweens.add({ targets: this.cards[d.index]!, scale: 1, duration: 160, ease: 'Back.Out' });
      if (!this.dragMoved) return;
      if (to < 0) return;
      if (!this.logic.canPlant(d.index, to)) {
        toast(this, t('bagh.cantPlant'), 1400);
        return;
      }
      const r = this.logic.plant(d.index, to);
      if (!r) return;
      const { x, y } = this.cellXY(to);
      burst(
        this,
        x,
        y + 20,
        'fx-dust',
        8,
        { tint: 0x8a5a2b, speed: { min: 40, max: 160 }, lifespan: 400 },
        50,
      );
      this.placePlant(to, true);
      if (r === 'merge') this.mergeDone(to);
      else Sfx.play('plant', { rate: 0.95 + Math.random() * 0.1 });
      this.refreshCards();
      const card = this.cards[d.index]!;
      card.setScale(0);
      this.tweens.add({ targets: card, scale: 1, duration: 260, ease: 'Back.Out' });
      return;
    }
    const from = d.cell;
    if (!this.dragMoved || to < 0 || to === from) {
      this.placePlant(from);
      if (!this.dragMoved && !this.tapped) this.showInfo(from);
      return;
    }
    const r = this.logic.drag(from, to);
    this.placePlant(from);
    if (r) this.placePlant(to, r === 'merge');
    if (r === 'merge') this.mergeDone(to);
    else if (r) Sfx.play('plant', { volume: 0.5, rate: 1.2 });
  }

  private mergeDone(c: number) {
    const pl = this.logic.grid[c]!;
    const { x, y } = this.cellXY(c);
    const trait = traitOf(
      FORMS[pl.type][pl.level - 2]! as unknown as Record<string, unknown>,
      FORMS[pl.type][pl.level - 1]! as unknown as Record<string, unknown>,
    );
    mergeFx(this, x, y, pl.level, MAX_LEVEL, trait);
    vibrate(pl.level >= 4 ? [20, 30, 40] : 15);
    if (pl.level >= 4) hitStop(this, 80);
  }

  private showInfo(c: number) {
    const pl = this.logic.grid[c];
    if (!pl) return;
    const dmg = fmtBig(
      pl.type === 'kaddu' ? FORMS.kaddu[pl.level - 1]!.thorns : this.logic.damageOf(pl),
    );
    toast(
      this,
      `${t(`bagh.unit.${pl.type}`)} LV ${pl.level} · ${t(`bagh.how.${pl.type}`, { dmg })}`,
      2200,
    );
  }

  private reroll() {
    if (this.ended) return;
    if (!this.logic.reroll()) {
      toast(this, t('bagh.needWater'), 1200);
      return;
    }
    Sfx.play('plant', { rate: 1.4 });
    this.cards.forEach((c, i) => {
      this.tweens.add({
        targets: c,
        scaleX: 0,
        duration: 110,
        yoyo: true,
        delay: i * 60,
        onYoyo: () => this.refreshCards(),
      });
    });
  }

  private async buyCrate() {
    if (this.ended || this.logic.crates >= MAX_CRATES) return;
    const r = await spend('extra_moves');
    if (r !== 'ok') {
      if (r === 'error') toast(this, spendError());
      return;
    }
    Sfx.play('sun_spend');
    Sfx.play('water');
    this.logic.crate();
    const { width: W, height: H } = this.scale;
    const b = this.add
      .image(W / 2, H * 0.45, DEF.atlas, 'bucket')
      .setDepth(700)
      .setScale(0);
    this.tweens.add({
      targets: b,
      scale: 1.6,
      duration: 300,
      ease: 'Back.Out',
      yoyo: true,
      hold: 300,
      onComplete: () => b.destroy(),
    });
    burst(
      this,
      W / 2,
      H * 0.45,
      DEF.atlas,
      16,
      { speed: { min: 200, max: 500 }, scale: { start: 0.9, end: 0.2 } },
      700,
      'drop',
    );
    floatText(this, W / 2, H * 0.4, `+${CRATE_WATER}`, { size: 60, color: '#7FD1F2', depth: 710 });
    if (this.logic.crates >= MAX_CRATES) this.crateChip?.setEnabled(false);
  }

  // ───────────────────────── 事件 → 画面

  private onEvent(e: BattleEvent) {
    switch (e.k) {
      case 'spawn':
        this.spawnView(e);
        break;
      case 'shot':
        this.shotFx(e.cell, e.type, e.level, e.targets);
        break;
      case 'water': {
        const { x, y } = this.cellXY(e.cell);
        Sfx.play('water', { volume: 0.4 });
        const d = this.add
          .image(x, y - 40, DEF.atlas, 'drop')
          .setDepth(600)
          .setScale(1.2);
        this.tweens.add({
          targets: d,
          x: 136,
          y: 58,
          scale: 0.6,
          duration: 600,
          ease: 'Cubic.In',
          onComplete: () => {
            d.destroy();
            this.tweens.add({ targets: this.water.icon, scale: 1.4, duration: 90, yoyo: true });
          },
        });
        floatText(this, x, y - 50, `+${e.amount}`, {
          size: 30,
          color: '#7FD1F2',
          rise: 50,
          depth: 60,
        });
        for (const h of e.healed) {
          const p = this.cellXY(h);
          burst(
            this,
            p.x,
            p.y,
            'fx-spark',
            5,
            { tint: 0x5bba47, speed: { min: 20, max: 80 }, lifespan: 500 },
            50,
          );
        }
        break;
      }
      case 'die': {
        const v = this.pests.get(e.id);
        const at = this.lastPos.get(e.id);
        if (at) {
          burst(
            this,
            at.x,
            at.y,
            'fx-spark',
            PEST[e.type].boss ? 30 : 7,
            {
              tint: [0xffffff, 0x7fd1f2],
              speed: { min: 60, max: PEST[e.type].boss ? 500 : 200 },
              lifespan: 380,
            },
            50,
          );
          if (this.fxCount < 80)
            floatText(this, at.x, at.y - 30, `+${e.drop}`, {
              size: 26,
              color: '#7FD1F2',
              rise: 50,
              hold: 150,
              depth: 55,
            });
          if (PEST[e.type].boss) this.cameras.main.shake(300, 0.01);
        }
        Sfx.play('die', { volume: 0.35, rate: 0.85 + Math.random() * 0.4 });
        if (v) {
          this.tweens.add({
            targets: v.img,
            scale: 0,
            alpha: 0,
            angle: 180,
            duration: 180,
            onComplete: () => v.img.destroy(),
          });
        }
        this.pests.delete(e.id);
        break;
      }
      case 'eaten': {
        const img = this.plants[e.cell];
        this.plants[e.cell] = null;
        const { x, y } = this.cellXY(e.cell);
        if (img)
          this.tweens.add({
            targets: img,
            scaleY: 0,
            alpha: 0,
            duration: 200,
            onComplete: () => img.destroy(),
          });
        burst(
          this,
          x,
          y,
          'fx-dust',
          10,
          { tint: [0x5bba47, 0x8a5a2b], speed: { min: 60, max: 200 } },
          50,
        );
        if (e.boom) {
          Sfx.play('boom');
          const b = this.add.image(x, y, 'fx-glow').setDepth(60).setScale(0.3).setTint(0xff9f1c);
          this.tweens.add({
            targets: b,
            scale: 1.6,
            alpha: 0,
            duration: 360,
            onComplete: () => b.destroy(),
          });
          burst(
            this,
            x,
            y,
            'fx-spark',
            24,
            { tint: [0xffc93c, 0xf2542d], speed: { min: 150, max: 420 } },
            60,
          );
          this.cameras.main.shake(200, 0.01);
        } else Sfx.play('chew', { volume: 0.5 });
        break;
      }
      case 'hop': {
        const v = this.pests.get(e.id);
        if (v) {
          v.hopUntil = this.time.now + 380 / this.speed;
          this.tweens.add({ targets: v.img, angle: -20, duration: 190 / this.speed, yoyo: true });
        }
        break;
      }
      case 'leak': {
        const v = this.pests.get(e.id);
        v?.img.destroy();
        this.pests.delete(e.id);
        Sfx.play('leak');
        vibrate(60);
        this.cameras.main.shake(260, 0.012);
        this.cameras.main.flash(140, 255, 60, 60);
        const h = this.hearts[e.hearts];
        if (h)
          this.tweens.add({
            targets: h,
            scale: 1.6,
            duration: 120,
            yoyo: true,
            onComplete: () => h.setFrame('heart_off'),
          });
        break;
      }
      case 'wave': {
        const total = this.logic.wavesTotal;
        const text = this.endless
          ? t('td.waveN', { n: e.index + 1 })
          : t('td.waveOf', { n: e.index + 1, m: total });
        const boss = e.boss && this.logic.incoming(90).find((x) => PEST[x.type].boss);
        waveBanner(
          this,
          boss
            ? this.bossName(boss.type, !this.endless && !!this.logic.stage.enraged)
            : e.boss
              ? t('td.bossComing')
              : text,
          e.boss,
        );
        Sfx.play(e.boss ? 'boss' : 'wave');
        break;
      }
      case 'waveClear':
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
          burst(this, at.x - 20, at.y, 'fx-spark', 2, { tint: 0xa8e07a, lifespan: 180 }, 52);
        break;
      }
      case 'guardBreak': {
        const v = this.pests.get(e.id);
        const at = this.lastPos.get(e.id);
        if (v && this.hasFrame(v.key, 'e_leafcutless_0')) v.base = 'e_leafcutless';
        if (at) burst(this, at.x, at.y, 'fx-spark', 10, { tint: [0x5bba47, 0xa8e07a] }, 52);
        Sfx.play('pop', { rate: 0.7 });
        break;
      }
      case 'burrow':
        this.dirt(GX + e.x * CW + 34, this.rowY(e.row) + 36, 10);
        Sfx.play('plant', { volume: 0.6, rate: 0.7 });
        break;
      case 'drop':
        this.dropFx(e.id, e.type, e.row, e.x);
        break;
      case 'pick':
        this.pickFx(e.id, e.type, e.count);
        break;
      case 'use':
        this.useFx(e);
        break;
      case 'trapWarn':
        this.trapTip(e.kind);
        Sfx.play('wave', { volume: 0.4, rate: 1.4 });
        break;
      case 'trap':
        this.trapStart(e);
        break;
      case 'trapTap': {
        const o = this.trapViews.get(e.id);
        Sfx.play('plant', { rate: 1.3 });
        vibrate(10);
        if (o) {
          this.dirt(o.x, o.y + 10, 6);
          this.tweens.add({ targets: o, angle: { from: -9, to: 9 }, duration: 60, yoyo: true });
        }
        break;
      }
      case 'trapEnd': {
        const o = this.trapViews.get(e.id);
        this.trapViews.delete(e.id);
        if (o) this.vanish(o);
        break;
      }
      case 'won':
        this.finish(true);
        break;
      case 'lost':
        this.finish(false);
        break;
    }
  }

  private hasFrame(key: string, frame: string) {
    return this.textures.get(key).has(frame);
  }

  private bossName(type: PestId, enraged: boolean) {
    const name = t(`bagh.boss.${type}`);
    return enraged ? t('td.enraged', { name }) : name;
  }

  private spawnView(e: Extract<BattleEvent, { k: 'spawn' }>) {
    const { type } = e;
    const big = !!PEST[type].boss;
    const want = `${big ? 'b' : 'e'}_${type}`;
    const { key, base } = mobTexture(
      this,
      DEF.atlas,
      CH2.atlas,
      want,
      FALLBACK[want] ?? 'e_beetle',
    );
    const x = GX + e.x * CW + (big ? 60 : 34);
    const y = this.rowY(e.row) + 42;
    const k = big ? BOSS_SCALE : 0.92;
    const img = this.add
      .image(x, y, key, `${base}_0`)
      .setOrigin(0.5, big ? 0.94 : (FOOT[type] ?? 0.885))
      .setDepth(20 + e.row);
    this.pests.set(e.id, { img, big, hopUntil: 0, type, key, base, k, castUntil: 0, x, y });
    img.setScale(big ? 0 : k * 0.4);
    this.tweens.add({ targets: img, scale: k, duration: big ? 500 : 220, ease: 'Back.Out' });
    this.meet(type, big, key, `${base}_0`);
  }

  /** 第一次遇到一种虫：滑进来一张介绍卡。几种一起来时排队。 */
  private meet(type: PestId, big: boolean, key: string, frame: string) {
    if (this.party || big || type === 'beetle' || type === 'larva' || type === 'mite') return;
    if (this.met.has(type)) return;
    this.met.add(type);
    if (!firstTime(DEF.gameId, `e_${type}`)) return;
    this.tips.intro(this.itemY, {
      key,
      frame,
      title: t(`bagh.enemy.${type}`),
      body: t(`bagh.foe.${type}`),
    });
  }

  private pestFrame(p: Pest, v: PestView) {
    const now = this.logic.time;
    if (p.under && this.hasFrame(v.key, 'e_mole_under')) return 'e_mole_under';
    if (v.big && (now < v.castUntil || now < p.shellUntil)) return `${v.base}_cast`;
    if (v.type === 'parrot' && p.peck >= 0 && this.hasFrame(v.key, 'e_parrot_peck'))
      return 'e_parrot_peck';
    return `${v.base}_${Math.floor(now * (STEP[v.type] ?? (v.big ? 5 : 8)) + p.id) % 3}`;
  }

  private syncPests() {
    const now = this.logic.time;
    this.bars.clear();
    let boss: Pest | undefined;
    const glide = Math.min(1, (this.game.loop.delta / 1000) * 10 * this.speed);
    for (const p of this.logic.pests) {
      const v = this.pests.get(p.id);
      if (!v) continue;
      if (v.big) boss = p;
      const frozen = now < p.frozenUntil;
      const tx = GX + p.x * CW + (v.big ? 60 : 34);
      const ty = this.rowY(p.row) + 42;
      v.x += (tx - v.x) * (Math.abs(tx - v.x) > 14 ? glide : 1);
      v.y += (ty - v.y) * (Math.abs(ty - v.y) > 6 ? glide : 1);
      const x = v.x;
      let y = v.y;
      if (p.flying) y -= (v.big ? 16 : 26) + Math.sin(now * 6 + p.id) * 8;
      else if (!frozen && p.biting < 0 && !p.under) y -= Math.abs(Math.sin(now * 10 + p.id)) * 4;
      if (this.time.now < v.hopUntil)
        y -= 50 * Math.sin(((v.hopUntil - this.time.now) / (380 / this.speed)) * Math.PI);
      v.img.setPosition(x, y).setDepth(20 + p.row);
      if (!frozen) v.img.setFrame(this.pestFrame(p, v), false, false);
      if (p.under && v.big) v.img.setScale(1.7);
      else if (v.big && v.img.scale > 1.2) v.img.setScale(v.k);
      if (p.biting >= 0 && !frozen) {
        v.img.setAngle(Math.sin(now * 30) * 4);
        const pl = this.plants[p.biting];
        if (pl && Math.random() < 0.05)
          Sfx.play('chew', { volume: 0.15, rate: 1 + Math.random() * 0.3 });
      } else if (this.time.now >= v.hopUntil) v.img.setAngle(0);
      const h = v.img.displayHeight;
      this.lastPos.set(p.id, { x, y: y - h * 0.42 });
      this.tintPest(p, v, frozen);
      if (p.hp < p.maxHp && !v.big && !p.under)
        this.drawBar(x, Math.max(y - h * 0.9, v.y - 92), 54, p.hp / p.maxHp);
    }
    if (boss)
      this.bossBar.show(this.bossName(boss.type, boss.enraged), boss.hp / boss.maxHp, boss.enraged);
    else this.bossBar.hide();
    // 被啃的作物显示血条
    for (let c = 0; c < CELLS; c++) {
      const pl = this.logic.grid[c];
      if (!pl || pl.hp >= pl.maxHp) continue;
      const { x, y } = this.cellXY(c);
      this.drawBar(x, y + 46, 60, pl.hp / pl.maxHp, 0x7fd1f2);
    }
    // 行尾预警
    const soon = this.logic.incoming(5);
    for (let r = 0; r < ROWS; r++) this.warns[r]!.setVisible(soon.some((s) => s.row === r));
  }

  private tintPest(p: Pest, v: PestView, frozen: boolean) {
    const now = this.logic.time;
    if (frozen) v.img.setTint(0x7fd8ff);
    else if (now < p.shellUntil) v.img.setTint(0xc8c8d8);
    // Boss 块头大，中毒减速整只变色会很脏，只保留冰冻、石化和狂暴的颜色
    else if (v.big) v.img.setTint(p.enraged ? 0xffa898 : 0xffffff);
    else if (p.dots.length) v.img.setTint(0xffb08a);
    else if (now < p.slowUntil) v.img.setTint(0xa8e4ff);
    else if (now < p.vulnUntil) v.img.setTint(0xffe08a);
    else v.img.clearTint();
  }

  /** 每格的状态：预警红圈、黏液、冰霜、作物的颜色和杂草地洞。全部按逻辑状态画，不用计时器。 */
  private syncCells() {
    const now = this.logic.time;
    const L = this.logic;
    const warned = new Set<number>();
    for (const tr of L.traps) {
      if (tr.state !== 'warn') continue;
      for (const c of tr.cells) warned.add(c);
      if (tr.kind === 'hail') for (let c = 0; c < COLS; c++) warned.add(cellOf(tr.row, c));
    }
    for (const f of L.frostWarnings) for (const c of f.cells) warned.add(c);
    const boost = now < L.boostUntil;
    for (let c = 0; c < CELLS; c++) {
      this.cellFx(this.marks, c, warned.has(c), 't_mark', 9, 0, 0.66, 1);
      this.cellFx(this.slimes, c, now < L.slimeUntil[c]!, 'fx_slime', 3, 34, 1, 0.85);
      this.cellFx(this.frosts, c, now < L.frostUntil[c]!, 't_frost', 18, 0, 1, 0.9);
      const mark = this.marks[c];
      if (mark) mark.setAlpha(0.65 + 0.35 * Math.sin(this.time.now / 70));
      const img = this.plants[c];
      if (!img || !L.grid[c]) continue;
      if (now < L.frostUntil[c]!) img.setTint(0x9fd8ff);
      else if (now < L.stunUntil[c]!) img.setTint(0x8a8a78);
      else if (L.chilled[c]) img.setTint(0xc4e6ff);
      else if (now < L.slimeUntil[c]!) img.setTint(0xd4e8a0);
      else if (boost) img.setTint(Math.sin(now * 12) > 0 ? 0xffe28a : 0xffffff);
      else img.clearTint();
    }
  }

  private cellFx(
    list: (Phaser.GameObjects.Image | null)[],
    c: number,
    on: boolean,
    frame: string,
    depth: number,
    dy: number,
    scale: number,
    alpha: number,
  ) {
    const had = list[c];
    if (on === !!had) return;
    if (had) {
      list[c] = null;
      this.vanish(had);
      return;
    }
    const { x, y } = this.cellXY(c);
    const img = this.add
      .image(x, y + dy, DEF.atlas, frame)
      .setDepth(depth)
      .setAlpha(alpha)
      .setScale(scale * 0.5);
    this.tweens.add({ targets: img, scale, duration: 180, ease: 'Back.Out' });
    list[c] = img;
  }

  // ───────────────────────── 害虫和 Boss 的技能

  private vanish(o: Phaser.GameObjects.Image) {
    this.tweens.killTweensOf(o);
    o.disableInteractive();
    this.tweens.add({ targets: o, alpha: 0, duration: 200, onComplete: () => o.destroy() });
  }

  private dirt(x: number, y: number, n: number) {
    burst(
      this,
      x,
      y,
      'fx-dust',
      n,
      { tint: [0x8a5a2b, 0xb07a45], speed: { min: 40, max: 170 }, lifespan: 420 },
      51,
    );
  }

  private shockwave(x: number, y: number, tint: number, size = 2.6) {
    const ring = this.add.image(x, y, 'fx-ring').setDepth(48).setScale(0.3).setTint(tint);
    this.tweens.add({
      targets: ring,
      scale: size,
      alpha: 0,
      duration: 460,
      onComplete: () => ring.destroy(),
    });
  }

  /** 冰雹砸一整行。 */
  private hailFx(row: number, hit: number[]) {
    Sfx.play('coco', { volume: 0.6 });
    for (let i = 0; i < 14; i++) {
      const x = GX + ((i + Math.random()) / 14) * COLS * CW;
      const y = this.rowY(row) + 10 + Math.random() * 30;
      const h = this.add
        .image(x + 60, y - 500, DEF.atlas, 't_hail')
        .setDepth(56)
        .setScale(0.8 + Math.random() * 0.5);
      this.tweens.add({
        targets: h,
        x,
        y,
        angle: 200,
        duration: 260,
        delay: Math.random() * 260,
        ease: 'Quad.In',
        onComplete: () => {
          h.destroy();
          burst(this, x, y, 'fx-spark', 2, { tint: 0xd8f2ff, lifespan: 200 }, 56);
        },
      });
    }
    for (const c of hit) this.shakePlant(c);
    this.cameras.main.shake(220, 0.007);
  }

  private shakePlant(c: number) {
    const img = this.plants[c];
    if (img && this.drag?.kind !== 'plant')
      this.tweens.add({
        targets: img,
        x: { from: img.x - 6, to: img.x },
        duration: 60,
        repeat: 2,
        yoyo: true,
        onComplete: () => img.setX(this.cellXY(c).x),
      });
  }

  private gasFx(cells: number[]) {
    for (const c of cells) {
      const { x, y } = this.cellXY(c);
      const g = this.add.image(x, y, DEF.atlas, 'fx_gas').setDepth(47).setScale(0.3).setAlpha(0.9);
      this.tweens.add({ targets: g, scale: 1.05, duration: 260, ease: 'Quad.Out' });
      this.tweens.add({
        targets: g,
        alpha: 0,
        delay: 1300 / this.speed,
        duration: 500,
        onComplete: () => g.destroy(),
      });
    }
  }

  private skillFx(e: Extract<BattleEvent, { k: 'skill' }>) {
    const v = this.pests.get(e.id);
    const at = this.lastPos.get(e.id);
    if (v && e.skill !== 'slime') v.castUntil = this.logic.time + 0.7;
    switch (e.skill) {
      case 'slime':
        break;
      case 'breed':
        if (at) burst(this, at.x, at.y, 'fx-spark', 5, { tint: 0xa8e07a, lifespan: 300 }, 50);
        break;
      case 'peck':
        Sfx.play('chew', { volume: 0.7, rate: 1.3 });
        if (e.cell !== undefined) this.shakePlant(e.cell);
        break;
      case 'gas':
        Sfx.play('puff', { volume: 0.6, rate: 0.7 });
        this.gasFx(e.cells ?? []);
        break;
      case 'spawn':
        if (at) this.dirt(at.x, at.y + 20, 6);
        break;
      case 'charge':
        Sfx.play('boss', { volume: 0.5, rate: 1.4 });
        this.cameras.main.shake(260, 0.01);
        if (at) this.dirt(at.x + 40, at.y + 40, 14);
        break;
      case 'summon':
      case 'swarm':
        Sfx.play('wave', { volume: 0.6, rate: 0.8 });
        if (at) this.shockwave(at.x, at.y, 0xffc93c);
        break;
      case 'shell':
        Sfx.play('coco', { volume: 0.6, rate: 0.6 });
        if (at) this.shockwave(at.x, at.y, 0x8ae0a0, 1.8);
        break;
      case 'shift':
        if (at) this.dirt(at.x, at.y + 50, 8);
        break;
      case 'quake':
        Sfx.play('boom', { volume: 0.7, rate: 0.7 });
        this.cameras.main.shake(420, 0.012);
        for (const c of e.cells ?? []) {
          const { x, y } = this.cellXY(c);
          this.dirt(x, y + 30, 5);
          this.shakePlant(c);
        }
        break;
      case 'frostWarn':
        this.trapTip('frost');
        Sfx.play('wind', { volume: 0.5, rate: 0.7 });
        break;
      case 'frost':
        this.frostBurst(e.cells ?? []);
        break;
      case 'hail':
        this.hailFx(e.row ?? 0, e.cells ?? []);
        break;
    }
  }

  private frostBurst(cells: number[]) {
    Sfx.play('wind', { volume: 0.7, rate: 1.4 });
    for (const c of cells) {
      const { x, y } = this.cellXY(c);
      burst(this, x, y, 'fx-spark', 6, { tint: [0xd8f2ff, 0x7fd8ff], lifespan: 400 }, 52);
    }
  }

  // ───────────────────────── 掉落的道具

  private dropFx(id: number, type: DropId, row: number, x: number) {
    const px = Phaser.Math.Clamp(GX + x * CW + 34, 60, this.scale.width - 50);
    const py = this.rowY(row);
    const img = this.add.image(px, py, DEF.atlas, `d_${type}`).setDepth(58).setScale(0);
    img.setInteractive({ useHandCursor: true });
    img.on('pointerdown', () => {
      if (!this.ended) this.logic.collect(id);
    });
    this.dropViews.set(id, img);
    this.tweens.add({ targets: img, scale: 1.05, duration: 260, ease: 'Back.Out' });
    this.tweens.add({
      targets: img,
      y: py - 18,
      duration: 480,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
      delay: 260,
    });
    Sfx.play('pop', { volume: 0.5, rate: 1.4 });
  }

  private pickFx(id: number, type: DropId, count: number) {
    const img = this.dropViews.get(id);
    this.dropViews.delete(id);
    if (!img) return;
    this.tweens.killTweensOf(img);
    img.disableInteractive().setDepth(530);
    const to = count
      ? this.itemBar.spotOf(type)
      : { x: this.water.icon.getWorldTransformMatrix().tx, y: this.party ? 132 : 58 };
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
        Sfx.play('pop', { volume: 0.4, rate: 1.6 });
      },
    });
    if (!count) return;
    if (firstTime(DEF.gameId, 'items')) this.tips.line(t('bagh.itemHint'), 4200);
    else if (type !== 'dawa' && !this.met.has(type)) {
      this.met.add(type);
      if (firstTime(DEF.gameId, `d_${type}`))
        this.tips.line(`${t(`bagh.item.${type}`)}: ${t(`bagh.itemDo.${type}`)}`, 2800);
    }
  }

  private useFx(e: Extract<BattleEvent, { k: 'use' }>) {
    const { width: W } = this.scale;
    const gain = (n: number) => {
      floatText(this, 190, 104, `+${n}`, { size: 44, color: '#7FD1F2', depth: 60 });
      Sfx.play('water');
    };
    const midY = GY + this.oy + (ROWS * RH) / 2;
    /** 一排烟从左往右扫过去。 */
    const sweep = (row: number, tint: number) => {
      for (let i = 0; i < COLS; i++) {
        const x = GX + (i + 0.5) * CW;
        const p = this.add
          .image(x, this.rowY(row), DEF.atlas, 'puff')
          .setDepth(54)
          .setTint(tint)
          .setScale(0);
        this.tweens.add({
          targets: p,
          scale: 1.7,
          alpha: { from: 0.95, to: 0 },
          delay: i * 45,
          duration: 520,
          onComplete: () => p.destroy(),
        });
      }
    };
    switch (e.type) {
      case 'bucket':
        gain(e.amount ?? 0);
        break;
      case 'khaad':
        Sfx.play('puff', { volume: 0.7 });
        for (const c of e.cells ?? []) {
          const { x, y } = this.cellXY(c);
          burst(this, x, y + 10, 'fx-spark', 5, { tint: [0x5bba47, 0xffc93c], lifespan: 500 }, 50);
        }
        break;
      case 'spray':
        Sfx.play('puff', { volume: 0.9, rate: 1.2 });
        if (e.row !== undefined) sweep(e.row, 0x9be06a);
        break;
      case 'scare': {
        Sfx.play('boss', { volume: 0.4, rate: 1.6 });
        const s = this.add
          .image(GX - 40, this.rowY(e.row ?? 2), DEF.atlas, 'd_scare')
          .setDepth(56)
          .setScale(1.6);
        this.tweens.add({
          targets: s,
          x: GX + COLS * CW,
          angle: { from: -12, to: 12 },
          duration: 520,
          ease: 'Quad.Out',
          onComplete: () => this.vanish(s),
        });
        break;
      }
      case 'rain':
        gain(e.amount ?? 0);
        burst(
          this,
          W / 2,
          this.oy + GY - 40,
          DEF.atlas,
          34,
          {
            x: { min: -300, max: 300 },
            angle: { min: 80, max: 100 },
            speed: { min: 420, max: 700 },
            lifespan: 900,
            scale: { start: 0.6, end: 0.3 },
          },
          55,
          'drop',
        );
        break;
      case 'thanda':
        Sfx.play('wind', { volume: 0.9, rate: 1.3 });
        this.cameras.main.flash(160, 150, 220, 255);
        burst(
          this,
          W / 2,
          midY,
          'fx-spark',
          30,
          {
            x: { min: -300, max: 300 },
            y: { min: -260, max: 260 },
            tint: [0xd8f2ff, 0x7fd8ff],
            speed: { min: 20, max: 80 },
            lifespan: 900,
          },
          55,
        );
        break;
      case 'dawa':
        if (e.amount) gain(e.amount);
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
      case 'golden': {
        if (e.amount) gain(e.amount);
        const pl = e.cell === undefined ? null : this.logic.grid[e.cell];
        if (e.cell === undefined || !pl) break;
        this.placePlant(e.cell, true);
        const { x, y } = this.cellXY(e.cell);
        mergeFx(this, x, y, pl.level, MAX_LEVEL);
        break;
      }
    }
  }

  private showHearts() {
    this.hearts.forEach((h, i) => h.setFrame(i < this.logic.hearts ? 'heart' : 'heart_off'));
  }

  // ───────────────────────── 陷阱

  private trapTip(kind: TrapKind) {
    if (!this.party && firstTime(DEF.gameId, `t_${kind}`))
      this.tips.now(t(`bagh.trap.${kind}`), 3600);
  }

  private trapStart(e: Extract<BattleEvent, { k: 'trap' }>) {
    this.trapTip(e.kind);
    switch (e.kind) {
      case 'weed':
      case 'hole': {
        const { x, y } = this.cellXY(e.cell!);
        const weed = e.kind === 'weed';
        const img = this.add
          .image(x, y + (weed ? 0 : 26), DEF.atlas, weed ? 't_weed' : 't_hole')
          .setDepth(weed ? 19 : 4)
          .setScale(1, 0);
        this.tweens.add({ targets: img, scaleY: 1, duration: 300, ease: 'Back.Out' });
        this.trapViews.set(e.id, img);
        this.dirt(x, y + 34, 8);
        Sfx.play('plant', { rate: 0.7 });
        break;
      }
      case 'hail':
        this.hailFx(e.row ?? 0, e.cells ?? []);
        break;
      case 'frost':
        this.frostBurst(e.cells ?? []);
        break;
      case 'wind': {
        Sfx.play('wind', { volume: 0.9, rate: 0.7 });
        const y0 = this.cards[0]!.y;
        for (let i = 0; i < 9; i++) {
          const w = this.add
            .image(-60 - i * 60, y0 - 60 + (i % 4) * 40, DEF.atlas, 'wind')
            .setDepth(120)
            .setScale(1.5)
            .setAlpha(0.9);
          this.tweens.add({
            targets: w,
            x: this.scale.width + 80,
            duration: 700,
            delay: i * 110,
            onComplete: () => w.destroy(),
          });
        }
        this.refreshCards();
        break;
      }
    }
  }

  private drawBar(x: number, y: number, w: number, k: number, col?: number) {
    const kk = Math.max(0, k);
    this.bars.fillStyle(0x1d2b53, 0.85).fillRoundedRect(x - w / 2 - 2, y - 5, w + 4, 10, 4);
    this.bars
      .fillStyle(col ?? (kk > 0.5 ? 0x5bba47 : kk > 0.25 ? 0xffc93c : 0xf2542d), 1)
      .fillRoundedRect(x - w / 2, y - 3, w * kk, 6, 3);
  }

  private shotFx(cell: number, type: PlantId, level: number, targets: number[]) {
    const from = this.cellXY(cell);
    const img = this.plants[cell];
    if (img) {
      const k = this.plantScale(level);
      this.tweens.add({
        targets: img,
        scaleX: k * 1.12,
        scaleY: k * 0.9,
        duration: 70,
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
    ) => {
      const to = this.lastPos.get(id);
      if (!to) return;
      const sx = from.x + 20;
      const sy = from.y - 24;
      const p = this.add.image(sx, sy, DEF.atlas, frame).setDepth(50);
      this.fxCount++;
      this.tweens.addCounter({
        from: 0,
        to: 1,
        duration: ms / this.speed,
        onUpdate: (tw) => {
          const k = tw.getValue() ?? 0;
          const cur = this.lastPos.get(id) ?? to;
          p.setPosition(sx + (cur.x - sx) * k, sy + (cur.y - sy) * k - Math.sin(k * Math.PI) * arc);
          if (arc) p.setRotation(p.rotation + 0.25);
        },
        onComplete: () => {
          this.fxCount--;
          p.destroy();
          onHit?.(p.x, p.y);
        },
      });
    };
    switch (type) {
      case 'mirchi': {
        Sfx.play('pop', { volume: 0.25, rate: 0.9 + Math.random() * 0.3 });
        const frame = level >= 4 ? 'seedfire' : 'seedshot';
        targets.forEach((id, i) =>
          this.time.delayedCall((i * 60) / this.speed, () =>
            fly(frame, id, 180, 0, (x, y) =>
              burst(
                this,
                x,
                y,
                'fx-spark',
                3,
                {
                  tint: level >= 4 ? 0xff9f1c : 0xf2542d,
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
      case 'pudina': {
        Sfx.play('wind', { volume: 0.25 });
        const f = FORMS.pudina[level - 1]!;
        if (f.lane) {
          const w = this.add
            .image(from.x, from.y - 10, DEF.atlas, 'wind')
            .setDepth(50)
            .setScale(1.2);
          this.tweens.add({
            targets: w,
            x: GX + COLS * CW + 30,
            alpha: 0.2,
            duration: 320 / this.speed,
            onComplete: () => w.destroy(),
          });
        } else for (const id of targets) fly('wind', id, 220, 0);
        break;
      }
      case 'nariyal': {
        Sfx.play('coco', { volume: 0.4 });
        const f = FORMS.nariyal[level - 1]!;
        for (const id of targets)
          fly('coco', id, 380, 110, (x, y) => {
            const ring = this.add
              .image(x, y + 10, 'fx-ring')
              .setDepth(52)
              .setScale(0.2)
              .setTint(0x8a5a2b);
            this.tweens.add({
              targets: ring,
              scale: (f.splash * CW) / 64,
              alpha: 0,
              duration: 300,
              onComplete: () => ring.destroy(),
            });
            burst(this, x, y, 'fx-dust', 6, { tint: 0x8a5a2b, speed: { min: 60, max: 200 } }, 52);
            if (f.side) this.cameras.main.shake(70, 0.003);
          });
        break;
      }
      case 'haldi': {
        Sfx.play('puff', { volume: 0.35 });
        const f = FORMS.haldi[level - 1]!;
        const puff = this.add
          .image(from.x, from.y, DEF.atlas, 'puff')
          .setDepth(48)
          .setTint(0xffc93c)
          .setScale(0.3);
        this.tweens.add({
          targets: puff,
          scaleX: (f.radius * CW * 2) / 64,
          scaleY: ((f.rows * 2 + 1) * RH) / 64 / 1.4,
          alpha: 0,
          duration: 420,
          onComplete: () => puff.destroy(),
        });
        burst(
          this,
          from.x,
          from.y,
          'fx-dot',
          10,
          { tint: [0xffc93c, 0xff9f1c], speed: { min: 80, max: 220 }, lifespan: 450 },
          49,
        );
        break;
      }
      default:
        break;
    }
  }

  // ───────────────────────── HUD / 结束

  private refreshHud() {
    this.race?.report(this.logic.kills * 10 + this.logic.wavesCleared * 200);
    this.water.set(this.logic.water);
    this.rerollBtn.setEnabled(this.logic.water >= REROLL_COST && !this.logic.trayLocked);
    this.cards.forEach((c, i) =>
      c.setAlpha(
        !this.logic.trayLocked && this.logic.water >= COST[this.logic.tray[i]!] ? 1 : 0.55,
      ),
    );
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
      canRevive: sdkReady() && this.revives < MAX_REVIVES,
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
    this.drag = null;
    this.ghost?.destroy();
    this.tiles.forEach((tl) => tl.setVisible(false));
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
    for (const [id, v] of this.pests) {
      if (!this.logic.pests.some((p) => p.id === id)) {
        burst(this, v.img.x, v.img.y, 'fx-spark', 6, { tint: [0xffc93c, 0xffffff] }, 50);
        v.img.destroy();
        this.pests.delete(id);
      }
    }
    this.showHearts();
    floatText(this, this.scale.width / 2, this.scale.height * 0.4, t('common.revived'), {
      size: 72,
      color: '#5BBA47',
    });
  }
}
