import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, fadeIn, floatText, hitStop } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { getParty } from '../../../_kit/src/party';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { payEntry, sdkReady, spend } from '../../../_kit/src/sdk';
import { fmtBig, mixSeed } from '../../../_kit/src/td';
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
import {
  audioButtons,
  iconButton,
  itemChip,
  label,
  makeButton,
  sunPill,
  toast,
} from '../../../_kit/src/ui';
import { Battle, cellOf, colOf, rowOf, type BattleEvent, type Pest } from '../logic/battle';
import {
  CELLS,
  COLS,
  COST,
  CRATE_WATER,
  FORMS,
  HEARTS,
  MAX_LEVEL,
  REROLL_COST,
  ROWS,
  TRAY,
  type PlantId,
} from '../logic/defs';
import { ENDLESS_FROM, makeStage } from '../logic/stage';
import { DEF } from '../def';

/** 和 content/art/pipeline/td/art.py 里的菜园网格一致（背景坐标）。 */
const GX = 84;
const GY = 236;
const CW = 88;
const RH = 112;
const MAX_REVIVES = 2;
const MAX_CRATES = 3;

interface PestView {
  img: Phaser.GameObjects.Image;
  big: boolean;
  fly: boolean;
  hopUntil: number;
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
        : Phaser.Math.Clamp(data.stage ?? save.cleared + 1, 1, 999);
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
    // 好友比分：所有人同一个种子、工坊等级都按 0 算，公平
    this.logic = new Battle(makeStage(this.stageN), {
      levels: this.party ? [] : save.levels,
      seed: this.party ? raceSeed! >>> 0 : mixSeed(this.stageN, Date.now() & 0xffff),
      unlockStage: this.party ? ENDLESS_FROM + 1 : save.cleared + 1,
      endlessAnchor: this.endless ? this.stageN : undefined,
    });
  }

  create() {
    if (!this.party) payEntry(this, { level: this.stageN });
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    this.oy = Math.round(Math.min(120, (H - 1280) / 2));
    this.add.rectangle(0, 0, W, this.oy + 2, 0x7fd1f2).setOrigin(0);
    this.add.rectangle(0, this.oy + 1270, W, H, 0x6aae50).setOrigin(0);
    this.add.image(W / 2, this.oy, 'bg_bagh').setOrigin(0.5, 0);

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
      audioButtons(this, 141, 58, 72, 'right');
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
    this.rerollBtn = makeButton(this, W / 2 - 40, by, '000000', () => this.reroll(), {
      width: 250,
      height: 96,
      style: 'secondary',
      fontSize: 30,
      icon: 'reroll',
    });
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
    this.refreshHud();
    if (this.stageN <= 2 && !this.endless)
      this.time.delayedCall(700, () => toast(this, t('bagh.tutorial'), 5200));
  }

  override update(_t: number, delta: number) {
    if (this.ended) return;
    const dt = Math.min(0.1, delta / 1000) * this.speed;
    for (const e of this.logic.step(dt)) this.onEvent(e);
    this.syncPests();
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
      if (!this.dragMoved) this.showInfo(from);
      return;
    }
    const r = this.logic.drag(from, to);
    this.placePlant(from);
    this.placePlant(to, r === 'merge');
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
      if (r === 'error') toast(this, t('spend.error'));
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
      case 'spawn': {
        const big = e.type === 'stag';
        const img = this.add
          .image(GX + 7.6 * CW, this.rowY(e.row) - 10, DEF.atlas, `x_${e.type}`)
          .setDepth(20 + e.row);
        img.setScale(big ? 0.85 : e.type === 'larva' ? 0.8 : 0.82);
        this.pests.set(e.id, { img, big, fly: e.type === 'moth', hopUntil: 0 });
        if (big) {
          img.setScale(0);
          this.tweens.add({ targets: img, scale: 0.85, duration: 500, ease: 'Back.Out' });
        }
        break;
      }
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
            e.type === 'stag' ? 30 : 7,
            {
              tint: [0xffffff, 0x7fd1f2],
              speed: { min: 60, max: e.type === 'stag' ? 500 : 200 },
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
          if (e.type === 'stag') this.cameras.main.shake(300, 0.01);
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
        waveBanner(this, e.boss ? t('td.bossComing') : text, e.boss);
        Sfx.play(e.boss ? 'boss' : 'wave');
        break;
      }
      case 'waveClear':
        break;
      case 'won':
        this.finish(true);
        break;
      case 'lost':
        this.finish(false);
        break;
    }
  }

  private syncPests() {
    const now = this.logic.time;
    this.bars.clear();
    for (const p of this.logic.pests) {
      const v = this.pests.get(p.id);
      if (!v) continue;
      const frozen = now < p.frozenUntil;
      const x = GX + p.x * CW + (v.big ? 60 : 34);
      let y = this.rowY(p.row) - (v.big ? 30 : 10);
      if (v.fly) y -= 26 + Math.sin(now * 6 + p.id) * 8;
      else if (!frozen && p.biting < 0) y -= Math.abs(Math.sin(now * 10 + p.id)) * 5;
      if (this.time.now < v.hopUntil)
        y -= 50 * Math.sin(((v.hopUntil - this.time.now) / (380 / this.speed)) * Math.PI);
      v.img.setPosition(x, y);
      if (p.biting >= 0 && !frozen) {
        v.img.setAngle(Math.sin(now * 30) * 6);
        const pl = this.plants[p.biting];
        if (pl && Math.random() < 0.05)
          Sfx.play('chew', { volume: 0.15, rate: 1 + Math.random() * 0.3 });
      } else if (!v.fly) v.img.setAngle(0);
      this.lastPos.set(p.id, { x, y });
      this.tintPest(p, v, frozen);
      if (p.hp < p.maxHp) this.drawBar(x, y - (v.big ? 70 : 42), v.big ? 100 : 54, p.hp / p.maxHp);
    }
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
    else if (p.dots.length) v.img.setTint(0xffb08a);
    else if (now < p.slowUntil) v.img.setTint(0xa8e4ff);
    else if (now < p.vulnUntil) v.img.setTint(0xffe08a);
    else v.img.clearTint();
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
    this.rerollBtn.label.setText(`${t('bagh.reroll')} ${REROLL_COST}`);
    this.rerollBtn.setEnabled(this.logic.water >= REROLL_COST);
    this.cards.forEach((c, i) =>
      c.setAlpha(this.logic.water >= COST[this.logic.tray[i]!] ? 1 : 0.55),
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
    this.hearts.forEach((h) => h.setFrame('heart'));
    floatText(this, this.scale.width / 2, this.scale.height * 0.4, t('common.revived'), {
      size: 72,
      color: '#5BBA47',
    });
  }
}
