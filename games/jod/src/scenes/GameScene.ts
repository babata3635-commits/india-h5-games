import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, fadeIn, floatText } from '../../../_kit/src/fx';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { adsOn, canGet, payEntry, sdkReady, spend, spendError } from '../../../_kit/src/sdk';
import { loadProgress, showResult, showRevive } from '../../../_kit/src/stageui';
import { fmtBig, mixSeed } from '../../../_kit/src/td';
import { addBackground, mergeFx } from '../../../_kit/src/tdui';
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
  HELD_GLUE,
  HELD_WEB,
  HONEY,
  ICE,
  Jod,
  MAX_TIER,
  STONE,
  WILD,
  pitLeft,
  type Boss,
  type Dir,
  type Goal,
  type MoveResult,
  type PickupKind,
} from '../logic/board';
import {
  ENDLESS_SIZE,
  MAX_STAGE,
  chapterOf,
  dropsAt,
  introAt,
  makeStage,
  stageSeed,
  tune,
} from '../logic/stage';
import { CH2, LATE, MON, bgOf } from '../late';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { DEF } from '../def';

const MAX_REVIVES = 2;
const MAX_BOXES = 3;
/** 看广告换道具：前 10 关难度不动，之后步数富余乘这个数 */
const AD_EASY_STAGES = 10;
const AD_PAD = 0.6;
const BOX_MOVES = 5;
const SLIDE_MS = 110;

/** 攒着用的道具和冷却秒数：威力越大冷却越长，最长 20 秒。 */
const ITEMS: PowerItem<PickupKind>[] = [
  { kind: 'clock', icon: [MON, 'i_clock'], cooldown: 6 },
  { kind: 'star', icon: [MON, 'i_star'], cooldown: 12 },
  { kind: 'bomb', icon: [MON, 'i_bomb'], cooldown: 20 },
];

/** 小怪或辣椒：垫布 + 本体，右上角是还有几步行动，下面是血点。 */
interface MobView {
  c: Phaser.GameObjects.Container;
  img: Phaser.GameObjects.Image;
  badge: ReturnType<typeof timerBadge>;
  pips: Phaser.GameObjects.Graphics;
}

interface GoalView {
  goal: Goal;
  text: Phaser.GameObjects.Text;
  icon: Phaser.GameObjects.Image;
  tick: Phaser.GameObjects.Image;
  done: boolean;
}

/** Laddu Jod 对局：滑动棋盘、合成动画、目标和步数、Sun 道具。 */
export class GameScene extends Phaser.Scene {
  private g!: Jod;
  private stageN = 1;
  private endless = false;
  private attempt = 1;
  private tiles: (Phaser.GameObjects.Image | null)[] = [];
  private blocks: (Phaser.GameObjects.Image | null)[] = [];
  private cell = 150;
  private bx = 0;
  private by = 0;
  private gap = 10;
  private animating = 0;
  private queued: Dir | null = null;
  private ended = false;
  private revives = 0;
  private boxes = 0;
  private movesText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private goalViews: GoalView[] = [];
  private boxChip?: ReturnType<typeof itemChip>;
  private seen = new Set<number>();
  private down: { x: number; y: number } | null = null;

  /** 每格现在画的是什么（和 g.cells 对账用）。 */
  private shown: number[] = [];
  private floorV: (Phaser.GameObjects.Image | null)[] = [];
  private floorShown: number[] = [];
  private heldV: (Phaser.GameObjects.Image | null)[] = [];
  private heldShown: number[] = [];
  private mobV = new Map<string, MobView>();
  private bossV?: { c: Phaser.GameObjects.Container; img: Phaser.GameObjects.Image };
  private bossHud?: ReturnType<typeof bossBar>;
  private bar?: PowerBar<PickupKind>;
  private targeting: 'star' | 'bomb' | null = null;
  private aimG!: Phaser.GameObjects.Graphics;
  private card = false;
  private ch2 = false;

  /** 好友限时比分：大家打同一个种子的无尽模式 */
  private party = false;
  private race: RaceCtl | null = null;

  constructor() {
    super('Game');
  }

  init(data: { stage?: number; endless?: boolean; party?: boolean }) {
    this.party = !!data.party;
    this.race = null;
    this.endless = !!data.endless || this.party;
    this.stageN = Math.max(1, Math.floor(data.stage ?? 1));
    // 同一关每次重来换一副新甜点（可复现）
    const k = `jod:try:${this.endless ? 'e' : this.stageN}`;
    this.attempt = (Number(sessionStorage.getItem(k)) || 0) + 1;
    sessionStorage.setItem(k, String(this.attempt));
    this.tiles = [];
    this.blocks = [];
    this.goalViews = [];
    this.ended = false;
    this.revives = 0;
    this.boxes = 0;
    this.animating = 0;
    this.queued = null;
    this.seen = new Set();
    this.shown = [];
    this.floorV = [];
    this.floorShown = [];
    this.heldV = [];
    this.heldShown = [];
    this.mobV = new Map();
    this.bossV = undefined;
    this.bossHud = undefined;
    this.bar = undefined;
    this.boxChip = undefined;
    this.targeting = null;
    this.card = false;
    this.down = null;
  }

  /** 这一关要用的图还没下好：先等，下好了重开本场景。 */
  private waitForArt() {
    if (this.endless || LATE.ready(this.game, this.stageN)) {
      if (!this.endless) LATE.prefetch(this.game, this.stageN);
      return false;
    }
    addBackground(this, bgOf(this.game, this.stageN));
    const { width: W, height: H } = this.scale;
    const tx = label(this, W / 2, H / 2, t('mon.loading'), { size: 38, wrap: W - 120 });
    const go = () =>
      LATE.wait(this.game, this.stageN, () => {
        if (!this.scene.isActive()) return;
        if (LATE.ready(this.game, this.stageN)) {
          this.scene.restart({ stage: this.stageN });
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
    if (!this.party) payEntry(this, { level: this.stageN });
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    addBackground(this, bgOf(this.game, this.endless ? 1 : this.stageN)).setY(
      Math.min(0, (H - 1280 * (W / 720)) / 2),
    );
    this.ch2 = !this.endless && chapterOf(this.stageN) === 2 && this.textures.exists(CH2);
    if (this.party) this.race = startRace(this, { onStop: () => (this.ended = true) });
    this.g = this.endless
      ? new Jod(
          null,
          this.race
            ? mixSeed(this.race.seed & 0xffffff, 1)
            : mixSeed(Date.now() & 0xffffff, this.attempt),
          ENDLESS_SIZE,
        )
      : new Jod(this.makeStage(), stageSeed(this.stageN, this.attempt));
    for (const v of this.g.cells) if (v > 0) this.seen.add(v);

    // 棋盘：居中偏下，下面留道具栏
    const n = this.g.size;
    this.gap = n === 6 ? 6 : n === 5 ? 8 : 10;
    const boardW = W - 60;
    this.cell = (boardW - this.gap * (n + 1)) / n;
    // 目标板下沿约 280，底栏留 190：棋盘放在中间
    const top = 300 + Math.max(0, (H - 300 - 190 - boardW) / 2);
    this.bx = (W - boardW) / 2;
    this.by = top;
    const bg = this.add.graphics();
    bg.fillStyle(0x1d2b53, 0.35).fillRoundedRect(
      this.bx - 4,
      this.by + 6,
      boardW + 8,
      boardW + 8,
      34,
    );
    bg.fillStyle(this.ch2 ? 0x2c4a9a : 0x8a4f28, 1).fillRoundedRect(
      this.bx - 4,
      this.by - 4,
      boardW + 8,
      boardW + 8,
      34,
    );
    bg.lineStyle(6, 0x1d2b53, 1).strokeRoundedRect(
      this.bx - 4,
      this.by - 4,
      boardW + 8,
      boardW + 8,
      34,
    );
    bg.fillStyle(this.ch2 ? 0x16285c : 0x6b3a1c, 1).fillRoundedRect(
      this.bx + 4,
      this.by + 4,
      boardW - 8,
      boardW - 8,
      26,
    );
    const k = this.cell / 150;
    for (let i = 0; i < n * n; i++) {
      const p = this.xy(i);
      this.add.image(p.x, p.y, DEF.atlas, 'cell').setScale(k).setAlpha(0.9);
    }
    for (let i = 0; i < n * n; i++) {
      this.tiles.push(null);
      this.blocks.push(null);
      this.shown.push(0);
      this.floorV.push(null);
      this.floorShown.push(0);
      this.heldV.push(null);
      this.heldShown.push(0);
    }
    this.aimG = this.add.graphics().setDepth(40);
    this.makeBoss();
    this.sync(false);

    this.buildHud();
    this.bindInput();

    this.showIntro();
  }

  /** 第一次见到的东西、Boss 出场。 */
  private showIntro() {
    if (this.endless) return;
    if (this.stageN === 1) {
      this.time.delayedCall(600, () => toast(this, t('jod.tutorial'), 4200));
      return;
    }
    const boss = this.g.boss;
    if (boss) {
      this.card = true;
      introCard(this, {
        boss: true,
        icon: this.bossFrame(boss),
        name: this.bossName(boss),
        body: `${t(`lad.intro.b_${boss.type}.d`)} ${t('lad.m.bossHint')}`,
        onClose: () => (this.card = false),
      });
      return;
    }
    const key = introAt(this.stageN);
    if (!key || loadProgress('jod', MAX_STAGE).stars[this.stageN - 1]) return;
    const own: Record<string, [string, string]> = {
      stone: [DEF.atlas, 'stone'],
      ice: [DEF.atlas, 'ice'],
      wild: [DEF.atlas, 't_wild'],
      honey: [MON, 'honey'],
      chilli: [MON, 'chilli'],
      pit: [MON, 'pit_3'],
      clock: [MON, 'i_clock'],
      star: [MON, 'i_star'],
      bomb: [MON, 'i_bomb'],
    };
    this.card = true;
    introCard(this, {
      icon: own[key] ?? [MON, `m_${key}`],
      name: t(`lad.intro.${key}.n`),
      body: t(`lad.intro.${key}.d`),
      onClose: () => (this.card = false),
    });
  }

  // ───────────────────────── Boss

  private bossName(b: Boss) {
    const name = t(`lad.intro.b_${b.type}.n`);
    return this.g.stage!.boss?.evolved ? t('lad.evo', { name }) : name;
  }
  private bossFrame(b: Boss): [string, string] {
    const mad = b.phase > 0 || b.hp < b.max * 0.35 ? 1 : 0;
    return this.g.stage!.boss?.evolved && this.textures.exists(CH2)
      ? [CH2, `b_${b.type}_e${mad}`]
      : [MON, `b_${b.type}_${mad}`];
  }

  private makeBoss() {
    const b = this.g.boss;
    if (!b) return;
    const a = this.xy(b.cells[0]!);
    const z = this.xy(b.cells[b.cells.length - 1]!);
    const x = (a.x + z.x) / 2;
    const y = (a.y + z.y) / 2;
    const size = z.x - a.x + this.cell;
    const mat = this.add.graphics();
    mat.fillStyle(0x12091c, 0.55).fillRoundedRect(-size / 2, -size / 2, size, size, 30);
    mat.lineStyle(5, 0xff5e7e, 0.9).strokeRoundedRect(-size / 2, -size / 2, size, size, 30);
    const img = this.add.image(0, 0, ...this.bossFrame(b));
    const k = (size * 0.99) / img.width;
    img.setScale(k);
    const c = this.add.container(x, y, [mat, img]).setDepth(20);
    this.bossV = { c, img };
    this.tweens.add({
      targets: img,
      scaleY: k * 1.035,
      scaleX: k * 0.985,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
  }

  private refreshBoss() {
    const b = this.g.boss;
    if (!b || !this.bossV) return;
    this.bossV.img.setTexture(...this.bossFrame(b));
    this.bossHud?.set({
      hp: b.hp,
      max: b.max,
      intent: b.intent ? [MON, `int_${b.intent}`] : null,
      timer: b.timer,
    });
  }

  // ───────────────────────── 布局

  private xy(i: number) {
    const n = this.g.size;
    const r = Math.floor(i / n);
    const c = i % n;
    return {
      x: this.bx + this.gap + c * (this.cell + this.gap) + this.cell / 2,
      y: this.by + this.gap + r * (this.cell + this.gap) + this.cell / 2,
    };
  }

  private frameOf(v: number): [string, string] {
    if (v === WILD) return [DEF.atlas, 't_wild'];
    return this.ch2 ? [CH2, `t2_${v}`] : [DEF.atlas, `t_${v}`];
  }

  /** 把第 i 格画成 v（甜点、百搭、石臼、冰）；小怪、辣椒、Boss 另外画，这里算空格。 */
  private setCell(i: number, v0: number, pop: boolean) {
    const v = v0 > 0 || v0 === WILD || v0 === STONE || v0 === ICE ? v0 : 0;
    this.shown[i] = v;
    const p = this.xy(i);
    const k = this.cell / 150;
    this.tiles[i]?.destroy();
    this.tiles[i] = null;
    this.blocks[i]?.destroy();
    this.blocks[i] = null;
    if (v === 0) return;
    const block = v === STONE || v === ICE;
    const img = block
      ? this.add.image(p.x, p.y, DEF.atlas, v === STONE ? 'stone' : 'ice').setDepth(5)
      : this.add.image(p.x, p.y, ...this.frameOf(v)).setDepth(10);
    img.setScale(pop ? 0 : k);
    if (pop) this.tweens.add({ targets: img, scale: k, duration: 160, ease: 'Back.Out' });
    if (block) this.blocks[i] = img;
    else this.tiles[i] = img;
  }

  /** 和逻辑对账：哪格画的不对就重画，小怪、网、地面、Boss 都刷新到最新。 */
  private sync(pop: boolean) {
    const k = this.cell / 150;
    this.g.cells.forEach((v0, i) => {
      const v = v0 > 0 || v0 === WILD || v0 === STONE || v0 === ICE ? v0 : 0;
      if (this.shown[i] !== v) this.setCell(i, v, pop);
      // 地面：蜂蜜、坑
      const f = this.g.floor[i] ?? 0;
      if (this.floorShown[i] !== f) {
        this.floorShown[i] = f;
        this.floorV[i]?.destroy();
        this.floorV[i] = null;
        const p = this.xy(i);
        const frame = f === HONEY ? 'honey' : pitLeft(f) ? `pit_${pitLeft(f)}` : '';
        if (frame) this.floorV[i] = this.add.image(p.x, p.y, MON, frame).setScale(k).setDepth(2);
      }
      // 蛛网、胶水
      const h = this.g.held[i] ?? 0;
      if (this.heldShown[i] !== h) {
        this.heldShown[i] = h;
        this.heldV[i]?.destroy();
        this.heldV[i] = null;
        const p = this.xy(i);
        const frame = h & HELD_WEB ? 'web' : h & HELD_GLUE ? 'glue' : '';
        if (frame) {
          const img = this.add
            .image(p.x, p.y, MON, frame)
            .setDepth(14)
            .setScale(k * 0.3);
          this.tweens.add({ targets: img, scale: k * 0.94, duration: 200, ease: 'Back.Out' });
          this.heldV[i] = img;
        }
      }
    });
    const alive = new Set<string>();
    for (const m of this.g.mobs) {
      const id = `m${m.id}`;
      alive.add(id);
      const v = this.mobView(id, `m_${m.type}`, m.at, pop);
      v.badge.set(m.every > 1 ? m.timer : undefined);
      v.pips.clear();
      for (let j = 0; j < m.max; j++)
        v.pips
          .fillStyle(j < m.hp ? 0xff4a5e : 0x2a1a3a, 1)
          .fillCircle((j - (m.max - 1) / 2) * 17, 62, 7)
          .lineStyle(2.5, 0xffffff, 0.9)
          .strokeCircle((j - (m.max - 1) / 2) * 17, 62, 7);
    }
    for (const c of this.g.chillis) {
      const id = `c${c.id}`;
      alive.add(id);
      this.mobView(id, 'chilli', c.at, pop).badge.set(c.timer);
    }
    for (const [id, v] of this.mobV)
      if (!alive.has(id)) {
        this.mobV.delete(id);
        this.tweens.killTweensOf(v.img);
        this.tweens.add({
          targets: v.c,
          scale: 0,
          angle: 120,
          duration: 220,
          onComplete: () => v.c.destroy(),
        });
      }
    this.refreshBoss();
  }

  private mobView(id: string, frame: string, at: number, pop: boolean): MobView {
    const p = this.xy(at);
    const k = this.cell / 150;
    let v = this.mobV.get(id);
    if (v) {
      if (Math.abs(v.c.x - p.x) + Math.abs(v.c.y - p.y) > 1)
        this.tweens.add({ targets: v.c, x: p.x, y: p.y, duration: 200, ease: 'Quad.InOut' });
      return v;
    }
    const img = this.add.image(0, 0, MON, frame);
    const badge = timerBadge(this, 52, -52, 20);
    const pips = this.add.graphics();
    const c = this.add
      .container(p.x, p.y, [img, pips, badge])
      .setDepth(12)
      .setScale(pop ? 0 : k);
    if (pop) this.tweens.add({ targets: c, scale: k, duration: 240, ease: 'Back.Out' });
    const idle: Record<string, object> = {
      m_chuha: { angle: { from: -3, to: 3 }, duration: 300 },
      m_makkhi: { y: -6, duration: 160 },
      m_chipkali: { scaleX: 1.04, duration: 700 },
      m_kawwa: { angle: { from: -2, to: 5 }, duration: 520 },
      m_cheenti: { x: { from: -3, to: 3 }, duration: 200 },
      m_makdi: { y: { from: -4, to: 5 }, duration: 640 },
      chilli: { scale: 1.05, duration: 260 },
    };
    this.tweens.add({
      targets: img,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
      delay: Math.random() * 300,
      ...idle[frame],
    });
    v = { c, img, badge, pips };
    this.mobV.set(id, v);
    return v;
  }

  private buildHud() {
    const { width: W } = this.scale;
    // 好友比分：顶部一行给比分条，不能暂停、不用 Sun 道具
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

    // 目标板
    const py = 200;
    const panel = this.add.graphics();
    panel.fillStyle(0x1d2b53, 0.35).fillRoundedRect(24, py - 62, W - 48, 132, 28);
    panel.fillStyle(0xfff4dc, 1).fillRoundedRect(24, py - 68, W - 48, 132, 28);
    panel.lineStyle(5, 0x1d2b53, 1).strokeRoundedRect(24, py - 68, W - 48, 132, 28);
    // 左边：步数 / 无尽是分数
    panel.fillStyle(0xe84a7f, 1).fillRoundedRect(40, py - 54, 150, 104, 22);
    label(this, 115, py - 30, this.endless ? t('common.score') : t('jod.moves'), {
      size: 24,
      color: '#FFF4DC',
    });
    this.movesText = label(this, 115, py + 14, '', { size: 50, color: '#FFFFFF' });
    this.scoreText = label(this, W - 40, this.by - 26, '', {
      size: 28,
      color: '#FFF4DC',
    }).setOrigin(1, 0.5);

    if (this.endless) {
      label(this, (W + 190) / 2, py - 2, t('jod.endlessGoal'), {
        size: 30,
        color: '#1D2B53',
        stroke: false,
        wrap: W - 260,
      });
    } else {
      const goals = this.g.stage!.goals.filter((goal) => goal.kind !== 'boss');
      const b = this.g.boss;
      if (b)
        this.bossHud = bossBar(this, 212, py + 4, W - 262, this.bossName(b), {
          hp: b.hp,
          max: b.max,
        });
      const slot = (W - 220) / goals.length;
      goals.forEach((goal, gi) => {
        const x = 210 + slot * (gi + 0.5);
        const icon = this.add
          .image(
            x - 34,
            py - 2,
            ...(goal.kind === 'make'
              ? this.frameOf(goal.tier)
              : goal.kind === 'ice'
                ? ([DEF.atlas, 'ice'] as [string, string])
                : ([MON, 'int_summon'] as [string, string])),
          )
          .setScale(goal.kind === 'mobs' ? 1.25 : 0.56);
        const text = label(this, x + 30, py - 2, '', {
          size: 38,
          color: '#1D2B53',
          stroke: false,
        }).setOrigin(0, 0.5);
        const tick = this.add
          .image(x - 6, py + 24, 'ui', 'star')
          .setScale(0)
          .setDepth(20);
        this.goalViews.push({ goal, text, icon, tick, done: false });
      });
    }

    // 底栏：补给盒
    const { height: H } = this.scale;
    const boardBottom = this.by + this.cell * this.g.size + this.gap * (this.g.size + 1);
    const barY = Math.min(H - 90, boardBottom + (H - boardBottom) / 2);
    if (sdkReady() && !this.endless) {
      this.boxChip = itemChip(
        this,
        this.dropKinds().length ? 86 : W / 2,
        barY - 16,
        'extra_moves',
        undefined,
        () => void this.buyBox(),
        88,
      );
    }
    const kinds = this.dropKinds();
    const items = ITEMS.filter((it) => kinds.includes(it.kind));
    if (items.length)
      this.bar = powerBar(this, {
        x: W / 2 + 40,
        y: barY - 8,
        size: 96,
        gap: 24,
        items,
        count: (k) => this.g.stock[k],
        enabled: () => !this.ended && !this.card && this.animating === 0,
        onPick: (k) => this.pickItem(k),
      });
    else
      label(this, 40, barY, t('jod.swipe'), { size: 24, color: '#FFF4DC' })
        .setOrigin(0, 0.5)
        .setAlpha(0.8);
    this.refreshHud();
  }

  /** 这一关小怪会掉的道具。 */
  private dropKinds(): readonly PickupKind[] {
    return this.endless ? [] : dropsAt(this.stageN).kinds;
  }

  private refreshHud() {
    this.bar?.refresh();
    this.movesText.setText(
      this.endless ? fmtBig(this.g.score) : String(Math.max(0, this.g.movesLeft)),
    );
    if (this.endless) this.movesText.setFontSize(this.g.score >= 10000 ? 34 : 44);
    else this.movesText.setColor(this.g.movesLeft <= 5 ? '#FFE14D' : '#FFFFFF');
    this.race?.report(this.g.score);
    this.scoreText.setText(
      this.endless && !this.race
        ? `${t('common.best')}: ${fmtBig(Math.max(loadProgress('jod', MAX_STAGE).best, this.g.score))}`
        : `${t('common.score')}: ${fmtBig(this.g.score)}`,
    );
    for (const v of this.goalViews) {
      const p = this.g.goalProgress(v.goal);
      v.text.setText(`${num(p.have)}/${num(p.need)}`);
      if (!v.done && p.have >= p.need) {
        v.done = true;
        v.text.setColor('#5BBA47');
        this.tweens.add({ targets: v.tick, scale: 0.34, duration: 300, ease: 'Back.Out' });
        this.tweens.add({ targets: v.icon, scale: v.icon.scale * 1.25, duration: 150, yoyo: true });
        Sfx.play('goal');
      }
    }
    this.boxChip?.setEnabled(this.boxes < MAX_BOXES && !this.ended);
  }

  // ───────────────────────── 输入

  private bindInput() {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.card) return;
      if (this.targeting) return this.drawTarget(p);
      this.down = { x: p.x, y: p.y };
    });
    const finish = (p: Phaser.Input.Pointer) => {
      if (!this.down) return;
      const dx = p.x - this.down.x;
      const dy = p.y - this.down.y;
      this.down = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 28) return;
      this.request(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 0 : 1) : dy < 0 ? 2 : 3);
    };
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (this.targeting) this.useAt(p);
      else finish(p);
    });
    // 滑得够远就不等抬手
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.targeting && p.isDown) return this.drawTarget(p);
      if (this.down && p.isDown && Math.hypot(p.x - this.down.x, p.y - this.down.y) > 70) finish(p);
    });
    const keys: Record<string, Dir> = { LEFT: 0, RIGHT: 1, UP: 2, DOWN: 3, A: 0, D: 1, W: 2, S: 3 };
    for (const [name, d] of Object.entries(keys))
      this.input.keyboard?.on(`keydown-${name}`, () => this.request(d));
  }

  private request(d: Dir) {
    if (this.ended || this.card || this.g.state !== 'play') return;
    this.setTargeting(null);
    if (this.animating > 0) {
      this.queued = d;
      return;
    }
    this.doMove(d);
  }

  // ───────────────────────── 走一步

  private doMove(d: Dir) {
    const before = this.g.best;
    const r = this.g.move(d);
    if (!r.moved) {
      const off = [
        [-8, 0],
        [8, 0],
        [0, -8],
        [0, 8],
      ][d]!;
      for (const img of this.tiles)
        if (img)
          this.tweens.add({
            targets: img,
            x: img.x + off[0]!,
            y: img.y + off[1]!,
            duration: 60,
            yoyo: true,
          });
      return;
    }
    Sfx.play('slide', { rate: 0.9 + Math.random() * 0.2 });
    this.animate(r, before);
  }

  private animate(r: MoveResult, before: number) {
    this.animating++;
    const old = this.tiles.slice();
    const next = old.slice();
    const shown = this.shown.slice();
    for (const s of r.slides) {
      const to = this.xy(s.to);
      if (s.id !== undefined) {
        // 蚂蚁、辣椒跟着滑
        const v = this.mobV.get(`m${s.id}`) ?? this.mobV.get(`c${s.id}`);
        if (v)
          this.tweens.add({
            targets: v.c,
            x: to.x,
            y: to.y,
            duration: SLIDE_MS,
            ease: 'Quad.Out',
          });
        continue;
      }
      const img = old[s.from];
      if (!img) continue;
      if (next[s.from] === img) next[s.from] = null;
      shown[s.from] = 0;
      if (!s.merged) {
        next[s.to] = img;
        shown[s.to] = s.tier;
      }
      this.tweens.add({
        targets: img,
        x: to.x,
        y: to.y,
        duration: SLIDE_MS,
        ease: 'Quad.Out',
        onComplete: () => {
          if (s.merged) img.destroy();
        },
      });
    }
    this.tiles = next;
    this.shown = shown;
    this.time.delayedCall(SLIDE_MS, () => {
      this.playEffects(r);
      if (this.g.best > before && this.g.best >= 8)
        this.banner(t('jod.newBest', { name: t(`jod.sweet.${this.g.best}`) }));
      const acts =
        r.mobActs.length ||
        r.mobMoves.length ||
        r.chilliBooms.length ||
        r.mobSpawns.length ||
        r.bossAct;
      if (acts) this.time.delayedCall(150, () => this.playActs(r));
      this.time.delayedCall(acts ? 260 : 0, () => {
        if (r.spawn && r.spawn.tier !== 0) Sfx.play(r.spawn.tier === WILD ? 'wild' : 'spawn');
        this.sync(true);
        this.refreshHud();
        this.time.delayedCall(60, () => this.settle());
      });
    });
  }

  private settle() {
    this.animating--;
    this.bar?.refresh();
    this.checkEnd();
    if (!this.ended && this.queued !== null && this.g.state === 'play') {
      const d = this.queued;
      this.queued = null;
      this.doMove(d);
    }
  }

  /** 合成和它引起的事：碎冰、打怪、打 Boss、拆辣椒、炸弹。滑动和用道具共用。 */
  private playEffects(r: MoveResult) {
    const k = this.cell / 150;
    for (const m of r.merges) {
      this.setCell(m.at, m.tier, false);
      const img = this.tiles[m.at];
      if (img) {
        img.setScale(k * 0.7);
        this.tweens.add({
          targets: img,
          scale: k * 1.18,
          duration: 110,
          yoyo: true,
          ease: 'Quad.Out',
          onComplete: () => img.setScale(k),
        });
      }
      const p = this.xy(m.at);
      const fresh = !this.seen.has(m.tier);
      this.seen.add(m.tier);
      if (m.tier >= 6 || fresh) {
        mergeFx(
          this,
          p.x,
          p.y,
          m.tier,
          MAX_TIER,
          fresh && m.tier >= 3 ? t(`jod.sweet.${m.tier}`) : undefined,
        );
        if (m.tier >= 9) vibrate(30);
      } else {
        Sfx.play('merge', { rate: 0.85 + m.tier * 0.06 });
        burst(
          this,
          p.x,
          p.y,
          'fx-star',
          6,
          { tint: [0xffc93c, 0xfff4dc], speed: { min: 80, max: 220 } },
          350,
        );
      }
      floatText(this, p.x, p.y - 30, `+${fmtBig(2 ** m.tier * 5)}`, { size: 30, color: '#FFF4DC' });
    }
    if (r.merges.some((m) => m.tier === MAX_TIER)) this.cameras.main.shake(300, 0.008);
    for (const at of r.iceBroken) this.breakIce(at);
    for (const f of r.pits) {
      const p = this.xy(f.at);
      Sfx.play('gulp');
      floatText(this, p.x, p.y, '-1', { size: 38, color: '#FF8A8A' });
    }
    for (const at of r.websCleared) this.puff(at, 0xffffff);
    for (const b of r.bombs) {
      const p = this.xy(b.at);
      Sfx.play('bossdie', { volume: 0.5, rate: 1.4 });
      vibrate([50, 30, 80]);
      this.cameras.main.shake(260, 0.012);
      const ring = this.add.image(p.x, p.y, 'fx-ring').setDepth(60).setTint(0xff8a2c).setScale(0.5);
      this.tweens.add({
        targets: ring,
        scale: 5,
        alpha: 0,
        duration: 460,
        onComplete: () => ring.destroy(),
      });
      burst(this, p.x, p.y, 'fx-star', 28, {
        tint: [0xff5e3a, 0xffc93c, 0xffffff],
        speed: { min: 200, max: 620 },
      });
      for (const at of b.stones) this.puff(at, 0xa9aebb);
    }
    // 打怪：从合成的那格飞一颗星过去，怪闪白、掉血点
    for (const h of r.mobHits) {
      const v = this.mobV.get(`m${h.id}`);
      if (!v) continue;
      v.img.setTintFill(0xffffff);
      this.time.delayedCall(80, () => v.img.active && v.img.clearTint());
      floatText(this, v.c.x, v.c.y - 20, `-${h.dmg}`, { size: 40, color: '#FF6A7E' });
      Sfx.play('bosshit', { rate: 1.2, volume: 0.5 });
    }
    for (const d of r.mobDeaths) {
      Sfx.play('squeak', { rate: 0.9 + Math.random() * 0.3 });
      this.puff(d.at, 0xffe14d);
    }
    for (const d of r.drops) {
      const p = this.xy(d.at);
      this.bar?.flyIn(d.kind, p.x, p.y);
    }
    for (const d of r.chilliDefused) this.puff(d.at, 0x7bf2a8);
    if (r.bossHit && this.bossV) {
      const v = this.bossV;
      const from = r.bossHit.from.map((at) => this.xy(at));
      for (const p of from) {
        const star = this.add.image(p.x, p.y, 'fx-star').setDepth(58).setTint(0xffe14d);
        this.tweens.add({
          targets: star,
          x: v.c.x,
          y: v.c.y,
          angle: 300,
          duration: 170,
          onComplete: () => star.destroy(),
        });
      }
      this.time.delayedCall(from.length ? 160 : 0, () => {
        Sfx.play('bosshit');
        v.img.setTintFill(0xffffff);
        this.time.delayedCall(70, () => v.img.clearTint());
        this.tweens.add({
          targets: v.c,
          scale: { from: 0.9, to: 1 },
          duration: 240,
          ease: 'Back.Out',
        });
      });
      floatText(this, v.c.x, v.c.y - 30, `-${r.bossHit.dmg}`, { size: 60, color: '#FFE14D' });
      this.refreshBoss();
    }
    if (r.bossPhase !== null && !r.bossDead) {
      Sfx.play('roar');
      this.cameras.main.shake(300, 0.01);
      toast(this, t('mon.angry'), 1500);
    }
  }

  private breakIce(at: number) {
    const p = this.xy(at);
    Sfx.play('ice');
    const crack = this.add
      .image(p.x, p.y, DEF.atlas, 'ice_crack')
      .setScale(this.cell / 150)
      .setDepth(30);
    this.tweens.add({
      targets: crack,
      alpha: 0,
      duration: 300,
      onComplete: () => crack.destroy(),
    });
    burst(
      this,
      p.x,
      p.y,
      DEF.atlas,
      10,
      { speed: { min: 160, max: 420 }, rotate: { min: 0, max: 360 } },
      500,
      'shard',
    );
    if (this.shown[at] === ICE) this.setCell(at, 0, false);
  }

  private puff(at: number, tint: number) {
    const p = this.xy(at);
    burst(this, p.x, p.y, 'fx-dust', 9, {
      tint: [tint, 0xffffff],
      speed: { min: 60, max: 240 },
      scale: { start: 1.1, end: 0 },
    });
  }

  /** 小怪扑过去干坏事、辣椒炸开、Boss 出招。 */
  private playActs(r: MoveResult) {
    for (const a of r.mobActs) {
      const v = this.mobV.get(`m${a.id}`);
      const p = this.xy(a.target);
      Sfx.play(a.kind === 'eat' ? 'gulp' : 'squeak');
      if (v)
        this.tweens.add({
          targets: v.c,
          x: v.c.x + (p.x - v.c.x) * 0.45,
          y: v.c.y + (p.y - v.c.y) * 0.45,
          duration: 100,
          yoyo: true,
        });
      if (a.kind !== 'web') {
        this.puff(a.target, 0xff8a8a);
        floatText(this, p.x, p.y, a.kind === 'eat' ? '✕' : '-1', { size: 42, color: '#FF8A8A' });
      }
    }
    for (const b of r.chilliBooms) {
      const p = this.xy(b.at);
      Sfx.play('bossdie', { volume: 0.4, rate: 1.7 });
      this.cameras.main.shake(180, 0.007);
      burst(this, p.x, p.y, 'fx-star', 18, {
        tint: [0xff2e2e, 0xff8a2c],
        speed: { min: 160, max: 460 },
      });
      for (const l of b.lowered) {
        const q = this.xy(l.at);
        floatText(this, q.x, q.y, '-1', { size: 38, color: '#FF8A8A' });
      }
    }
    const act = r.bossAct;
    if (!act || !this.bossV) return;
    const v = this.bossV;
    this.tweens.add({
      targets: v.c,
      scale: { from: 1.18, to: 1 },
      duration: 320,
      ease: 'Back.Out',
    });
    Sfx.play(act.kind === 'eat' ? 'gulp' : 'roar', { volume: 0.55, rate: 1.25 });
    if (act.kind === 'bolt') this.cameras.main.flash(120, 255, 250, 200);
    const color =
      {
        eat: 0xff8a8a,
        web: 0xffffff,
        rain: 0x7fd1f2,
        rubble: 0xbfefff,
        bolt: 0xffe14d,
        wind: 0xdff7ff,
      }[act.kind as string] ?? 0xc8a8ff;
    for (const at of act.cells) {
      const p = this.xy(at);
      if (act.kind === 'bolt') {
        const g = this.add.graphics().setDepth(70);
        g.lineStyle(9, 0xffe14d, 1).beginPath();
        g.moveTo(p.x + 30, this.by - 60);
        g.lineTo(p.x - 18, (this.by - 60 + p.y) / 2);
        g.lineTo(p.x + 16, (this.by - 60 + p.y) / 2 + 8);
        g.lineTo(p.x, p.y);
        g.strokePath();
        this.tweens.add({ targets: g, alpha: 0, duration: 260, onComplete: () => g.destroy() });
      }
      if (act.kind === 'eat') {
        const img = this.tiles[at];
        if (img) {
          this.tiles[at] = null;
          this.shown[at] = 0;
          this.tweens.add({
            targets: img.setDepth(25),
            x: v.c.x,
            y: v.c.y,
            scale: 0,
            duration: 220,
            onComplete: () => img.destroy(),
          });
        }
      } else this.puff(at, color);
    }
  }

  // ───────────────────────── 攒着的道具

  private pickItem(k: PickupKind) {
    if (this.ended || this.animating) return;
    if (k !== 'clock') {
      this.setTargeting(this.targeting === k ? null : k);
      return;
    }
    this.setTargeting(null);
    const r = this.g.useClock();
    if (!r) return;
    Sfx.play('use');
    this.bar?.used('clock');
    this.tweens.add({ targets: this.movesText, scale: 1.5, duration: 160, yoyo: true });
    floatText(this, this.movesText.x, this.movesText.y + 20, `+${r.movesAdded}`, {
      size: 48,
      color: '#7FD1F2',
    });
    this.refreshHud();
  }

  private setTargeting(k: 'star' | 'bomb' | null) {
    this.targeting = k;
    this.down = null;
    this.aimG.clear();
    this.bar?.select(k);
    if (k) toast(this, t(`lad.m.${k}`), 2200);
  }

  private cellAt(p: Phaser.Input.Pointer) {
    const n = this.g.size;
    const c = Math.floor((p.x - this.bx - this.gap / 2) / (this.cell + this.gap));
    const r = Math.floor((p.y - this.by - this.gap / 2) / (this.cell + this.gap));
    return c < 0 || r < 0 || c >= n || r >= n ? -1 : r * n + c;
  }

  private drawTarget(p: Phaser.Input.Pointer) {
    this.aimG.clear();
    const at = this.cellAt(p);
    if (at < 0 || !this.targeting) return;
    const n = this.g.size;
    const d = this.targeting === 'bomb' ? 1 : 0;
    const r0 = Math.max(0, Math.floor(at / n) - d);
    const c0 = Math.max(0, (at % n) - d);
    const r1 = Math.min(n - 1, Math.floor(at / n) + d);
    const c1 = Math.min(n - 1, (at % n) + d);
    const a = this.xy(r0 * n + c0);
    const z = this.xy(r1 * n + c1);
    const h = this.cell / 2;
    this.aimG
      .fillStyle(d ? 0xff5e3a : 0xffc93c, 0.35)
      .fillRoundedRect(a.x - h, a.y - h, z.x - a.x + 2 * h, z.y - a.y + 2 * h, 24)
      .lineStyle(6, 0xffe14d, 1)
      .strokeRoundedRect(a.x - h, a.y - h, z.x - a.x + 2 * h, z.y - a.y + 2 * h, 24);
  }

  private useAt(p: Phaser.Input.Pointer) {
    const kind = this.targeting;
    const at = this.cellAt(p);
    this.aimG.clear();
    if (!kind) return;
    // 点到棋盘外：按钮那一带不算，其他地方是取消
    if (at < 0) {
      if (p.y < this.by) this.setTargeting(null);
      return;
    }
    if (!this.g.canUse(kind, at)) {
      toast(this, t(kind === 'bomb' ? 'lad.m.noBomb' : 'lad.m.maxed'), 1400);
      return;
    }
    const r = kind === 'star' ? this.g.useStar(at) : this.g.useBomb(at);
    if (!r) return;
    this.setTargeting(null);
    this.animating++;
    Sfx.play('use');
    this.bar?.used(kind);
    this.playEffects(r);
    this.time.delayedCall(140, () => {
      this.sync(true);
      this.refreshHud();
      this.settle();
    });
  }

  private banner(text: string) {
    const { width: W } = this.scale;
    const tx = label(this, W / 2, this.by - 30, text, { size: 38, color: '#FFC93C' })
      .setDepth(700)
      .setScale(0);
    this.tweens.add({ targets: tx, scale: 1, duration: 260, ease: 'Back.Out' });
    this.tweens.add({
      targets: tx,
      alpha: 0,
      delay: 1400,
      duration: 300,
      onComplete: () => tx.destroy(),
    });
  }

  // ───────────────────────── 结束、道具

  private checkEnd() {
    const s = this.g.state;
    if (s === 'play') return;
    // 卡死或步数用完，但手里还攒着能救急的道具：提醒玩家用，冷却直接清掉
    const st = this.g.stock;
    if (s === 'out' && st.clock > 0) {
      this.queued = null;
      this.bar?.ready();
      toast(this, t('lad.m.useClock'), 3200);
      return;
    }
    if (s === 'stuck' && this.canRescue()) {
      this.queued = null;
      this.bar?.ready();
      toast(this, t('lad.m.useItem'), 3200);
      return;
    }
    this.ended = true;
    this.queued = null;
    if (s === 'won') {
      if (this.bossV) {
        bossDown(this, this.bossV.c, this.cell, () => {
          if (this.stageN === MAX_STAGE) toast(this, t('mon.champion'), 4000);
          this.finish();
        });
        return;
      }
      this.celebrate();
      return;
    }
    if (this.race) {
      if (s === 'stuck') Sfx.play('stuck');
      this.race.finish(this.g.finalScore());
      return;
    }
    this.time.delayedCall(450, () => {
      if (s === 'stuck') Sfx.play('stuck');
      if (s === 'out' && sdkReady() && this.boxes < MAX_BOXES && canGet('extra_moves'))
        this.offerMoves();
      else if (sdkReady() && this.revives < MAX_REVIVES && canGet('revive')) this.offerRevive();
      else this.finish();
    });
  }

  /** 卡死时，星星或炸弹有没有地方可用。 */
  private canRescue() {
    return (['star', 'bomb'] as const).some((k) =>
      this.g.cells.some((_, at) => this.g.canUse(k, at)),
    );
  }

  private celebrate() {
    // 剩下的步数换成分数：一步一颗星飞过
    const left = Math.min(15, Math.max(0, this.g.movesLeft));
    for (let i = 0; i < left; i++) {
      this.time.delayedCall(i * 70, () => {
        const p = this.xy(Math.floor(Math.random() * this.g.cells.length));
        burst(
          this,
          p.x,
          p.y,
          'fx-star',
          5,
          { tint: [0xffc93c], speed: { min: 80, max: 200 } },
          300,
        );
        Sfx.play('star', { rate: 1 + i * 0.03, volume: 0.5 });
      });
    }
    this.time.delayedCall(left * 70 + 500, () => this.finish());
  }

  /**
   * 看广告换道具开着时：每局送 1 个甜点盒，第 11 关起步数富余收紧到 0.6 倍。
   * 机器人演算（tools/adkit.ts 3 6 0.6）：带上送的甜点盒，一次通过率 会玩 80% / 新手 75%。
   */
  private makeStage() {
    tune.pad = adsOn() && this.stageN > AD_EASY_STAGES ? AD_PAD : 1;
    return makeStage(this.stageN);
  }

  private offerMoves() {
    showRevive(this, {
      title: t('jod.outOfMoves'),
      body: t('jod.outBody', { n: BOX_MOVES }),
      item: 'extra_moves',
      onRevive: () => this.applyBox(),
      onGiveUp: () => this.finish(),
    });
  }

  private offerRevive() {
    showRevive(this, {
      title: t('jod.stuck'),
      body: t('jod.reviveBody'),
      level: this.revives + 1,
      onRevive: () => this.doRevive(),
      onGiveUp: () => this.finish(),
    });
  }

  private doRevive() {
    this.revives++;
    const cleared = this.g.revive(this.endless ? 0 : BOX_MOVES);
    for (const i of cleared) {
      const img = this.tiles[i];
      if (!img) continue;
      this.tiles[i] = null;
      this.shown[i] = 0;
      this.puff(i, 0xffc93c);
      this.tweens.add({
        targets: img,
        scale: 0,
        angle: 90,
        duration: 260,
        delay: Math.random() * 200,
        onComplete: () => img.destroy(),
      });
    }
    this.sync(true);
    this.cameras.main.flash(200, 255, 240, 200);
    this.ended = this.g.state !== 'play';
    this.refreshHud();
    if (this.ended) this.time.delayedCall(400, () => this.checkEnd());
  }

  private async buyBox() {
    if (this.boxes >= MAX_BOXES || this.ended || this.card) return;
    const r = await spend('extra_moves');
    if (r === 'ok') {
      Sfx.play('sun_spend');
      this.applyBox();
    } else if (r === 'error') toast(this, spendError('extra_moves'));
  }

  private applyBox() {
    this.boxes++;
    this.g.addMoves(BOX_MOVES);
    this.ended = this.g.state !== 'play';
    const { width: W } = this.scale;
    const box = this.add
      .image(W / 2, this.by + 200, DEF.atlas, 'box')
      .setDepth(700)
      .setScale(0);
    this.tweens.add({
      targets: box,
      scale: 1.8,
      duration: 260,
      ease: 'Back.Out',
      yoyo: true,
      hold: 300,
      onComplete: () => box.destroy(),
    });
    this.tweens.add({ targets: this.movesText, scale: 1.4, duration: 150, yoyo: true, delay: 300 });
    this.refreshHud();
  }

  private finish() {
    this.ended = true;
    const won = this.g.state === 'won';
    showResult(this, {
      gameId: DEF.gameId,
      stage: this.stageN,
      endless: this.endless,
      won,
      stars: this.g.stars(),
      score: this.g.finalScore(),
      maxStage: MAX_STAGE,
      reason:
        this.g.state === 'stuck'
          ? t('jod.stuck')
          : this.g.state === 'out'
            ? t('jod.outOfMoves')
            : undefined,
    });
  }
}
