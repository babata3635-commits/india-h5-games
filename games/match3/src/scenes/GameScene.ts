import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, confetti, fadeIn, floatText, goto, hitStop } from '../../../_kit/src/fx';
import {
  ambient,
  bigWin,
  comboBanner,
  comboEdge,
  flyTo,
  impact,
  loseFx,
  punch,
  ring,
  vignette,
} from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { getParty } from '../../../_kit/src/party';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { bindPause } from '../../../_kit/src/scenes';
import {
  payEntry,
  sdkReady,
  spend,
  SunSDK,
  type SunItem,
  spendError,
  canSkip,
} from '../../../_kit/src/sdk';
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
import {
  Board,
  TILE_NAMES,
  makeRng,
  type Blast,
  type Goal,
  type Pos,
  type Step,
  type Tile,
  type TurnResult,
} from '../logic/board';
import { LEVELS, clearedCount, loadProgress, recordWin } from '../levels';

const CELL = 92;
const TILE_SCALE = 0.7;
/** 六种图块的主色：消除时的花瓣、光环按它染色 */
const TILE_TINT = [0xf02d2d, 0xff9f1c, 0xffc21a, 0x3fb04a, 0x2d7bea, 0x7b3fc9];
/** 每 10 关换一套厨房背景：白天 → 黄昏 → 夜晚 */
export const bgKey = (level: number) => `bg_board_${Math.floor((level - 1) / 10) % 3}`;
const MAX_EXTRA_MOVES = 3;

interface TileView {
  box: Phaser.GameObjects.Container;
  img: Phaser.GameObjects.Image;
  ov?: Phaser.GameObjects.Image;
  tile: Tile;
}

interface GoalView {
  goal: Goal;
  text: Phaser.GameObjects.Text;
  icon: Phaser.GameObjects.Image;
  done: boolean;
}

export class GameScene extends Phaser.Scene {
  private board!: Board;
  private levelId = 1;
  private ox = 0;
  private oy = 0;
  private views = new Map<number, TileView>();
  private jellyViews = new Map<number, Phaser.GameObjects.Image>();
  private crateViews = new Map<number, Phaser.GameObjects.Image>();
  private tileLayer!: Phaser.GameObjects.Container;
  private fxLayer!: Phaser.GameObjects.Container;
  private selRing!: Phaser.GameObjects.Image;
  private selected: Pos | null = null;
  private dragFrom: { pos: Pos; x: number; y: number } | null = null;
  private busy = true;
  private ended = false;
  private hintViews: Phaser.GameObjects.GameObject[] = [];
  private idleTimer?: Phaser.Time.TimerEvent;
  private shownScore = 0;
  /** 本次尝试已买过几次 +5 步（上限见 content/economy/prices.json 的 limits.perRun） */
  private movesBought = 0;

  private movesText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private scoreBar!: Phaser.GameObjects.Image;
  private edge!: ReturnType<typeof comboEdge>;
  private barW = 0;
  private barStars: Phaser.GameObjects.Image[] = [];
  private goalViews: GoalView[] = [];
  private chips: Array<ReturnType<typeof itemChip>> = [];
  private openPause!: () => void;
  /** 好友限时比分：同一关、同一个种子，比分数 */
  private race: RaceCtl | null = null;

  constructor() {
    super('Game');
  }

  create(data: { level?: number; party?: boolean }) {
    if (!data?.party) payEntry(this, { level: data?.level });
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    this.race = null;
    const raceSeed = data?.party ? getParty()?.raceSeed : null;
    // 比分：从第 4 关往后按种子挑一关（步数多、目标清楚），大家同一关同一盘
    this.levelId =
      raceSeed != null
        ? Math.min(LEVELS.length, 4 + ((raceSeed >>> 0) % Math.max(1, LEVELS.length - 4)))
        : Phaser.Math.Clamp(data?.level ?? 1, 1, LEVELS.length);
    const level = LEVELS[this.levelId - 1]!;
    this.board = new Board(
      level,
      makeRng(raceSeed != null ? raceSeed >>> 0 : (Date.now() ^ (this.levelId * 7919)) >>> 0),
    );
    if (raceSeed != null)
      this.race = startRace(this, { barY: 56, onStop: () => (this.ended = true) });
    this.views.clear();
    this.jellyViews.clear();
    this.crateViews.clear();
    this.goalViews = [];
    this.chips = [];
    this.barStars = [];
    this.hintViews = [];
    this.selected = null;
    this.dragFrom = null;
    this.busy = true;
    this.ended = false;
    this.shownScore = 0;
    this.movesBought = 0;

    this.add.image(W / 2, H / 2, bgKey(this.levelId)).setDisplaySize(W, H);
    const night = bgKey(this.levelId) !== 'bg_board_0';
    ambient(this, 'dust', { count: 14, depth: 45, colors: [night ? 0xffd9a0 : 0xfff4dc] });
    if (night)
      ambient(this, 'fireflies', {
        area: { x: 0, y: 40, width: W, height: 240 },
        count: 8,
        depth: 1,
      });
    else ambient(this, 'petals', { count: 6, depth: 45, colors: [0xff9f1c, 0xffc21a, 0xf2542d] });
    vignette(this, { strength: 0.18 });
    this.edge = comboEdge(this, 0);

    const bw = this.board.cols * CELL;
    const bh = this.board.rows * CELL;
    const hudBottom = 334;
    const chipsTop = H - 210;
    this.ox = (W - bw) / 2;
    this.oy = hudBottom + Math.max(16, (chipsTop - hudBottom - bh) / 2);

    this.buildBoard(bw, bh);
    this.buildHud(level.id);
    this.buildChips();
    this.bindInput();
    this.openPause = bindPause(
      this,
      { home: 'Menu', restart: () => this.scene.start('Game', { level: this.levelId }) },
      false,
    );
    this.showIntro();
  }

  // ───────────────────────── 搭建

  private cellXY(r: number, c: number) {
    return { x: this.ox + c * CELL + CELL / 2, y: this.oy + r * CELL + CELL / 2 };
  }
  private k(p: Pos) {
    return p.r * 16 + p.c;
  }

  private buildBoard(bw: number, bh: number) {
    const b = this.board;
    // 棋盘底板
    this.add
      .image(this.ox + bw / 2, this.oy + bh / 2 + 6, 'match3', 'board_tray')
      .setDisplaySize(bw + 56, bh + 68);
    for (let r = 0; r < b.rows; r++)
      for (let c = 0; c < b.cols; c++) {
        const cl = b.cells[r]![c]!;
        if (cl.hole) continue;
        const { x, y } = this.cellXY(r, c);
        this.add
          .image(x, y, 'match3', (r + c) % 2 ? 'cell_dark' : 'cell_light')
          .setDisplaySize(CELL - 2, CELL - 2);
        if (cl.jelly) {
          this.jellyViews.set(
            this.k({ r, c }),
            this.add.image(x, y, 'match3', 'jelly').setDisplaySize(CELL - 4, CELL - 4),
          );
        }
      }
    this.tileLayer = this.add.container(0, 0);
    const mask = this.make.graphics({}, false);
    mask.fillStyle(0xffffff).fillRect(this.ox - 8, this.oy - 4, bw + 16, bh + 12);
    this.tileLayer.setMask(mask.createGeometryMask());
    for (let r = 0; r < b.rows; r++)
      for (let c = 0; c < b.cols; c++) {
        const cl = b.cells[r]![c]!;
        const { x, y } = this.cellXY(r, c);
        if (cl.tile) this.makeView(cl.tile, x, y);
        if (cl.crate > 0) {
          this.crateViews.set(
            this.k({ r, c }),
            this.add.image(x, y, 'match3', `crate_${cl.crate}`).setDisplaySize(CELL - 4, CELL - 4),
          );
        }
      }
    this.selRing = this.add
      .image(0, 0, 'match3', 'sel_ring')
      .setDisplaySize(CELL + 6, CELL + 6)
      .setVisible(false);
    this.tweens.add({ targets: this.selRing, alpha: 0.5, duration: 350, yoyo: true, repeat: -1 });
    this.fxLayer = this.add.container(0, 0).setDepth(50);
  }

  private makeView(tile: Tile, x: number, y: number): TileView {
    const frame = tile.special === 'rainbow' ? 'tile_rainbow' : `tile_${TILE_NAMES[tile.color]}`;
    const img = this.add.image(0, 0, 'match3', frame).setScale(TILE_SCALE);
    const box = this.add.container(x, y, [img]);
    const v: TileView = { box, img, tile };
    this.tileLayer.add(box);
    this.views.set(tile.id, v);
    this.applySpecial(v, tile);
    return v;
  }

  private applySpecial(v: TileView, tile: Tile) {
    v.tile = tile;
    if (tile.special === 'rainbow') {
      v.img.setFrame('tile_rainbow');
      if (!this.tweens.isTweening(v.img))
        this.tweens.add({ targets: v.img, angle: 360, duration: 5000, repeat: -1 });
      return;
    }
    if (tile.special === 'none' || v.ov) return;
    const frame =
      tile.special === 'h' ? 'ov_line_h' : tile.special === 'v' ? 'ov_line_v' : 'ov_bomb';
    v.ov = this.add.image(0, 0, 'match3', frame).setScale(TILE_SCALE);
    v.box.add(v.ov);
    this.tweens.add({
      targets: v.ov,
      alpha: 0.55,
      scale: TILE_SCALE * 1.06,
      duration: 520,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
  }

  private buildHud(levelId: number) {
    const { width: W } = this.scale;
    const b = this.board;
    // 好友比分：顶部一行给比分条，不能暂停、不用 Sun 道具
    if (!this.race) {
      sunPill(this, 20, 50);
      label(this, W / 2, 50, t('common.level', { level: levelId, n: levelId }), { size: 40 });
      iconButton(this, W - 58, 50, 'btn_pause', () => this.openPause(), 72);
    }

    const card = this.add.container(W / 2, 196);
    card.add(this.add.image(0, 6, 'match3', 'hud_card'));
    // 步数
    card.add(
      label(this, -262, -70, t('match3.movesLeft'), {
        size: 24,
        color: '#5a6690',
        stroke: false,
        maxWidth: 130,
      }),
    );
    this.movesText = label(this, -262, -14, String(b.movesLeft), { size: 84, color: '#1D2B53' });
    card.add(this.movesText);
    // 目标
    card.add(label(this, 60, -70, t('match3.goal'), { size: 24, color: '#5a6690', stroke: false }));
    const n = b.goals.length;
    b.goals.forEach((goal, i) => {
      const gx = 60 + (i - (n - 1) / 2) * 150;
      let icon: Phaser.GameObjects.Image;
      if (goal.type === 'collect')
        icon = this.add.image(gx - 34, -14, 'match3', `tile_${goal.tile}`);
      else if (goal.type === 'jelly') icon = this.add.image(gx - 34, -14, 'match3', 'jelly');
      else if (goal.type === 'crate') icon = this.add.image(gx - 34, -14, 'match3', 'crate_1');
      else icon = this.add.image(gx - 44, -14, 'ui', 'star');
      icon.setDisplaySize(60, 60);
      const text = label(this, gx + 2, -14, '', { size: 38, color: '#1D2B53' }).setOrigin(0, 0.5);
      card.add([icon, text]);
      this.goalViews.push({ goal, text, icon, done: false });
    });
    // 分数条 + 三颗星
    this.barW = 400;
    const bx = -90;
    const by = 62;
    const track = this.add.image(bx + this.barW / 2, by, 'match3', 'bar_track');
    this.scoreBar = this.add.image(bx, by, 'match3', 'bar_fill').setOrigin(0, 0.5);
    card.add([track, this.scoreBar]);
    const max = b.level.stars[2] * 1.08;
    b.level.stars.forEach((s) => {
      const st = this.add
        .image(bx + (s / max) * this.barW, by - 2, 'ui', 'star_empty')
        .setScale(0.42);
      card.add(st);
      this.barStars.push(st);
    });
    this.scoreText = label(this, -262, 62, '0', { size: 36, color: '#F2542D', stroke: false });
    card.add(this.scoreText);
    this.refreshHud(true);
  }

  private refreshHud(instant = false) {
    const b = this.board;
    this.movesText.setText(String(b.movesLeft));
    this.movesText.setColor(b.movesLeft <= 3 ? '#F2542D' : '#1D2B53');
    for (const g of this.goalViews) {
      const left = b.goalRemaining(g.goal);
      g.text.setText(left === 0 ? '✓' : num(left));
      g.text.setColor(left === 0 ? '#3c9b2e' : '#1D2B53');
      if (left === 0 && !g.done) {
        g.done = true;
        if (!instant) {
          punch(g.icon, 0.3);
          const m = g.icon.getWorldTransformMatrix();
          ring(this, m.tx, m.ty, { color: 0x5bba47, from: 20, to: 80, ms: 420, depth: 60 });
          Sfx.play('sun_gain', { volume: 0.5 });
        }
      }
    }
    const from = this.shownScore;
    const to = b.score;
    this.race?.report(to);
    this.shownScore = to;
    const max = b.level.stars[2] * 1.08;
    const apply = (v: number) => {
      this.scoreText.setText(num(v));
      this.scoreBar.setCrop(0, 0, Math.max(1, Math.min(1, v / max) * this.barW), 20);
      b.level.stars.forEach((s, i) => {
        const st = this.barStars[i]!;
        if (v >= s && st.frame.name !== 'star') {
          st.setFrame('star');
          if (!instant) {
            punch(st, 0.6);
            const m = st.getWorldTransformMatrix();
            ring(this, m.tx, m.ty, { color: 0xffc93c, from: 10, to: 60, ms: 380, depth: 60 });
            Sfx.play('sun_gain', { volume: 0.45, rate: 1.1 + i * 0.15 });
          }
        }
      });
    };
    if (instant || from === to) apply(to);
    else
      this.tweens.addCounter({
        from,
        to,
        duration: 350,
        onUpdate: (tw) => apply(tw.getValue() ?? to),
        onComplete: () => apply(to),
      });
  }

  private buildChips() {
    const { width: W, height: H } = this.scale;
    if (!sdkReady() || this.race) return;
    const y = H - 128;
    const mk = (i: number, item: SunItem, fn: () => void) => {
      const chip = itemChip(this, W / 2 + (i - 1) * 190, y, item, this.levelId, () => {
        if (this.busy || this.ended) return;
        fn();
      });
      this.chips.push(chip);
    };
    mk(0, 'extra_moves', () => {
      if (this.movesBought < MAX_EXTRA_MOVES) void this.buyMoves();
    });
    mk(1, 'hint', () => void this.buyHint());
    mk(2, 'skip_level', () => void this.buySkip());
  }

  // ───────────────────────── 开场 / 教学

  private goalText(g: Goal) {
    switch (g.type) {
      case 'score':
        return t('match3.goals.score', { target: num(g.target) });
      case 'collect':
        return t('match3.goals.collect', { count: g.count, tile: t(`match3.tiles.${g.tile}`) });
      case 'jelly':
        return t('match3.goals.jelly');
      case 'crate':
        return t('match3.goals.crate');
    }
  }

  private showIntro() {
    const { width: W, height: H } = this.scale;
    const lv = this.board.level;
    const shade = dim(this, 0.45).setDepth(200);
    const card = this.add.container(W / 2, H / 2).setDepth(201);
    const lines = lv.goals.map((g) => this.goalText(g));
    const tut = lv.tutorial ? t(lv.tutorial) : '';
    const body = label(this, 0, 0, lines.join('\n'), { size: 40, color: '#1D2B53', wrap: 520 });
    const tutTx = tut
      ? label(this, 0, 0, tut, { size: 30, color: '#5a6690', stroke: false, wrap: 520 })
      : null;
    const h = 190 + body.height + (tutTx ? tutTx.height + 30 : 0);
    card.add(makePanel(this, 620, h));
    card.add(
      label(this, 0, -h / 2 + 62, t('common.level', { level: lv.id, n: lv.id }), {
        size: 54,
        color: '#F2542D',
        stroke: false,
      }),
    );
    body.setY(-h / 2 + 120 + body.height / 2);
    card.add(body);
    if (tutTx) {
      tutTx.setY(body.y + body.height / 2 + 24 + tutTx.height / 2);
      card.add(tutTx);
    }
    popIn(this, card);
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      this.tweens.add({
        targets: [card, shade],
        alpha: 0,
        duration: 180,
        onComplete: () => {
          card.destroy();
          shade.destroy();
          this.busy = false;
          if (lv.tutorial === 'match3.tut.swap') this.showHint(this.board.findMove(), true);
          this.armIdle();
        },
      });
    };
    shade.on('pointerup', close);
    this.time.delayedCall(tut ? 3600 : 2000, close);
  }

  /** 前几关：发呆 9 秒就轻轻晃一下可以走的一步（不花 Sun）。 */
  private armIdle() {
    this.idleTimer?.remove();
    if (this.levelId > 5) return;
    this.idleTimer = this.time.delayedCall(9000, () => {
      if (!this.busy && !this.ended && this.hintViews.length === 0)
        this.showHint(this.board.findMove(), false);
    });
  }

  private clearHint() {
    this.hintViews.forEach((o) => o.destroy());
    this.hintViews = [];
  }

  private showHint(move: [Pos, Pos] | null, withHand: boolean) {
    this.clearHint();
    if (!move) return;
    for (const p of move) {
      const { x, y } = this.cellXY(p.r, p.c);
      const glow = this.add
        .image(x, y, 'match3', 'hint_glow')
        .setDisplaySize(CELL + 14, CELL + 14)
        .setDepth(40);
      this.tweens.add({ targets: glow, alpha: 0.25, duration: 420, yoyo: true, repeat: -1 });
      this.hintViews.push(glow);
    }
    const a = this.cellXY(move[0].r, move[0].c);
    const b2 = this.cellXY(move[1].r, move[1].c);
    if (withHand) {
      const hand = label(this, a.x + 20, a.y + 40, '👆', { size: 72, stroke: false }).setDepth(41);
      this.tweens.add({
        targets: hand,
        x: b2.x + 20,
        y: b2.y + 40,
        duration: 700,
        repeatDelay: 350,
        repeat: -1,
        ease: 'Sine.InOut',
      });
      this.hintViews.push(hand);
    } else {
      for (const p of move) {
        const v = this.viewAt(p);
        if (v)
          this.tweens.add({
            targets: v.box,
            angle: { from: -8, to: 8 },
            duration: 90,
            yoyo: true,
            repeat: 3,
            onComplete: () => v.box.setAngle(0),
          });
      }
    }
  }

  // ───────────────────────── 输入

  private viewAt(p: Pos) {
    const tile = this.board.tileAt(p.r, p.c);
    return tile ? this.views.get(tile.id) : undefined;
  }

  private posAt(x: number, y: number): Pos | null {
    const c = Math.floor((x - this.ox) / CELL);
    const r = Math.floor((y - this.oy) / CELL);
    return this.board.inside(r, c) && this.board.tileAt(r, c) ? { r, c } : null;
  }

  private select(p: Pos | null) {
    this.selected = p;
    if (!p) {
      this.selRing.setVisible(false);
      return;
    }
    const { x, y } = this.cellXY(p.r, p.c);
    this.selRing.setPosition(x, y).setVisible(true);
    const v = this.viewAt(p);
    if (v) punch(v.box, 0.14, 180);
  }

  private bindInput() {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.busy || this.ended) return;
      const pos = this.posAt(p.x, p.y);
      if (!pos) return;
      const sel = this.selected;
      if (sel && this.board.adjacent(sel, pos)) {
        this.select(null);
        void this.trySwap(sel, pos);
        return;
      }
      this.select(pos);
      this.dragFrom = { pos, x: p.x, y: p.y };
      Sfx.play('ui_click', { volume: 0.3, rate: 1.4 });
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const d = this.dragFrom;
      if (!d || this.busy || !p.isDown) return;
      const dx = p.x - d.x;
      const dy = p.y - d.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < CELL * 0.32) return;
      const to =
        Math.abs(dx) > Math.abs(dy)
          ? { r: d.pos.r, c: d.pos.c + Math.sign(dx) }
          : { r: d.pos.r + Math.sign(dy), c: d.pos.c };
      this.dragFrom = null;
      this.select(null);
      if (this.board.inside(to.r, to.c) && this.board.tileAt(to.r, to.c))
        void this.trySwap(d.pos, to);
    });
    this.input.on('pointerup', () => (this.dragFrom = null));
    this.input.keyboard?.on('keydown-ESC', () => this.openPause());
  }

  // ───────────────────────── 回合

  private wait(ms: number) {
    return new Promise<void>((res) => this.time.delayedCall(ms, () => res()));
  }

  private moveView(v: TileView, to: Pos, ms: number, ease = 'Quad.Out') {
    const { x, y } = this.cellXY(to.r, to.c);
    this.tweens.add({ targets: v.box, x, y, duration: ms, ease });
  }

  private async trySwap(a: Pos, b: Pos) {
    if (this.busy || this.ended) return;
    this.busy = true;
    this.clearHint();
    this.idleTimer?.remove();
    const va = this.viewAt(a);
    const vb = this.viewAt(b);
    const res = this.board.swap(a, b);
    if (va) this.moveView(va, b, 130);
    if (vb) this.moveView(vb, a, 130);
    Sfx.play('swap');
    await this.wait(140);
    if (!res) {
      if (va) this.moveView(va, a, 130);
      if (vb) this.moveView(vb, b, 130);
      Sfx.play('invalid');
      vibrate(20);
      await this.wait(140);
      this.busy = false;
      this.armIdle();
      return;
    }
    this.refreshHud();
    await this.play(res);
    await this.afterTurn();
  }

  private async afterTurn() {
    const b = this.board;
    if (this.race && (b.isWon() || b.movesLeft <= 0)) {
      // 比分：过关时剩下的步数照样换成分数，然后交卷等别人
      this.ended = true;
      if (b.isWon() && b.movesLeft > 0) {
        const res = b.finale();
        this.refreshHud();
        await this.play(res);
      }
      this.race.finish(b.score);
      return;
    }
    if (b.isWon()) {
      await this.win();
      return;
    }
    if (b.movesLeft <= 0) {
      this.ended = true;
      const fx = loseFx(this, { ms: 700 });
      await this.wait(850);
      fx.restore(240);
      await this.wait(260);
      this.showFail();
      return;
    }
    this.busy = false;
    this.armIdle();
  }

  private async play(res: TurnResult) {
    for (const step of res.steps) await this.playStep(step);
    this.edge.update(0);
    if (res.shuffled) {
      toast(this, t('match3.noMoves'), 1400);
      // 洗牌：颜色变了，刷新贴图并转一圈
      for (const v of this.views.values()) {
        if (v.tile.special === 'none') {
          v.img.setFrame(`tile_${TILE_NAMES[v.tile.color]}`);
          this.tweens.add({
            targets: v.box,
            angle: 360,
            duration: 380,
            onComplete: () => v.box.setAngle(0),
          });
        }
      }
      await this.wait(420);
    }
  }

  private beam(b: Blast) {
    const { x, y } = this.cellXY(b.at.r, b.at.c);
    const bw = this.board.cols * CELL;
    const bh = this.board.rows * CELL;
    if (b.kind === 'h' || b.kind === 'v') {
      const horizontal = b.kind === 'h';
      const r = this.add.rectangle(
        horizontal ? this.ox + bw / 2 : x,
        horizontal ? y : this.oy + bh / 2,
        horizontal ? bw + 40 : CELL * 0.7,
        horizontal ? CELL * 0.7 : bh + 40,
        0xfff2a0,
        0.95,
      );
      this.fxLayer.add(r);
      r.setScale(horizontal ? 0.1 : 1, horizontal ? 1 : 0.1);
      this.tweens.add({ targets: r, scaleX: 1, scaleY: 1, duration: 120, ease: 'Quad.Out' });
      this.tweens.add({
        targets: r,
        alpha: 0,
        [horizontal ? 'scaleY' : 'scaleX']: 0.1,
        delay: 120,
        duration: 220,
        onComplete: () => r.destroy(),
      });
    } else if (b.kind === 'bomb' || b.kind === 'big' || b.kind === 'all') {
      const ring = this.add.image(x, y, 'fx-ring').setScale(0.3).setTint(0xffc93c);
      this.fxLayer.add(ring);
      const s = b.kind === 'bomb' ? 4.2 : b.kind === 'big' ? 6 : 12;
      this.tweens.add({
        targets: ring,
        scale: s,
        alpha: 0,
        duration: 420,
        ease: 'Quad.Out',
        onComplete: () => ring.destroy(),
      });
      impact(this, x, y, { color: 0xffc93c, power: b.kind === 'bomb' ? 1.3 : 2, depth: 60 });
      if (b.kind !== 'bomb') hitStop(this, 80);
    } else if (b.kind === 'rainbow') {
      const g = this.add.graphics();
      this.fxLayer.add(g);
      g.lineStyle(7, 0xfff2a0, 0.95);
      for (const p of b.targets ?? []) {
        const q = this.cellXY(p.r, p.c);
        g.lineBetween(x, y, q.x, q.y);
      }
      this.tweens.add({ targets: g, alpha: 0, duration: 380, onComplete: () => g.destroy() });
    }
  }

  private async playStep(step: Step) {
    // 就地变身
    for (const cv of step.converted) {
      const v = this.views.get(cv.tile.id);
      if (v) {
        this.applySpecial(v, cv.tile);
        this.tweens.add({ targets: v.box, scale: 1.25, duration: 110, yoyo: true });
      }
    }
    if (step.converted.length) {
      Sfx.play('special');
      await this.wait(320);
    }

    // 爆炸特效
    step.blasts.forEach((b) => this.beam(b));
    if (step.blasts.length) {
      Sfx.play('special', { rate: 1 + Math.min(0.4, step.depth * 0.06) });
      vibrate(30);
    } else if (step.groups.length) {
      Sfx.play(step.depth >= 3 ? 'combo' : 'match', {
        rate: 1 + Math.min(0.5, (step.depth - 1) * 0.1),
      });
    }

    // 消除：预备（一组一起鼓起来）→ 爆发（光环 + 花瓣）→ 余韵（飘字、飞向目标）
    const doomed = step.cleared
      .map((cl) => this.views.get(cl.tile.id))
      .filter((v): v is TileView => !!v);
    if (doomed.length) {
      for (const v of doomed) {
        this.tweens.killTweensOf(v.box);
        this.tweens.add({ targets: v.box, scale: 1.16, duration: 80, ease: 'Quad.Out' });
      }
      await this.wait(80);
    }
    step.groups.forEach((g, gi) => {
      const cx = g.cells.reduce((a, p) => a + p.c, 0) / g.cells.length;
      const cy = g.cells.reduce((a, p) => a + p.r, 0) / g.cells.length;
      impact(this, this.ox + cx * CELL + CELL / 2, this.oy + cy * CELL + CELL / 2, {
        color: TILE_TINT[g.color] ?? 0xffc93c,
        power: Math.min(1.6, 0.5 + g.cells.length * 0.12 + step.depth * 0.08),
        depth: 55,
        noShake: gi > 0 || (g.cells.length < 4 && step.depth < 3),
      });
    });
    const collectIcons = new Map<number, GoalView>();
    for (const gv of this.goalViews)
      if (gv.goal.type === 'collect' && !gv.done)
        collectIcons.set(TILE_NAMES.indexOf(gv.goal.tile), gv);
    let flown = 0;
    for (const cl of step.cleared) {
      const v = this.views.get(cl.tile.id);
      if (!v) continue;
      this.views.delete(cl.tile.id);
      const { x, y } = this.cellXY(cl.at.r, cl.at.c);
      this.tweens.add({
        targets: v.box,
        scale: 0,
        angle: 40,
        duration: 170,
        ease: 'Cubic.In',
        onComplete: () => v.box.destroy(),
      });
      burst(
        this,
        x,
        y,
        'match3',
        5,
        {
          tint: TILE_TINT[cl.tile.color] ?? 0xffc93c,
          speed: { min: 90, max: 260 },
          lifespan: 420,
          scale: { start: 0.7, end: 0 },
          rotate: { min: 0, max: 360 },
          gravityY: 500,
        },
        56,
        'fx_petal',
      );
      // 收集目标：图块飞到上方的目标图标
      const gv = collectIcons.get(cl.tile.color);
      if (gv && flown < 8) {
        flown += 1;
        const m = gv.icon.getWorldTransformMatrix();
        flyTo(
          this,
          { x, y },
          { x: m.tx, y: m.ty },
          {
            texture: 'match3',
            frame: `tile_${TILE_NAMES[cl.tile.color]}`,
            count: 1,
            size: 56,
            ms: 480,
            depth: 70,
            onEach: () => punch(gv.icon, 0.18, 160),
          },
        );
      }
    }
    for (const p of step.jelly) {
      const jv = this.jellyViews.get(this.k(p));
      if (jv) {
        this.jellyViews.delete(this.k(p));
        this.tweens.add({
          targets: jv,
          alpha: 0,
          scale: jv.scale * 1.3,
          duration: 260,
          onComplete: () => jv.destroy(),
        });
        const q = this.cellXY(p.r, p.c);
        ring(this, q.x, q.y, { color: 0xf2609c, from: 24, to: 70, ms: 340, depth: 54 });
      }
    }
    for (const cr of step.crates) {
      const cv = this.crateViews.get(this.k(cr.at));
      if (!cv) continue;
      const { x, y } = this.cellXY(cr.at.r, cr.at.c);
      if (cr.hp <= 0) {
        this.crateViews.delete(this.k(cr.at));
        cv.destroy();
        burst(
          this,
          x,
          y,
          'fx-confetti',
          10,
          {
            tint: [0x8a5a3c, 0xb98352, 0x5e3b25],
            speed: { min: 120, max: 380 },
            gravityY: 900,
            rotate: { min: 0, max: 360 },
          },
          60,
        );
      } else {
        cv.setFrame(`crate_${cr.hp}`);
        this.tweens.add({
          targets: cv,
          angle: { from: -7, to: 7 },
          duration: 50,
          yoyo: true,
          repeat: 2,
          onComplete: () => cv.setAngle(0),
        });
      }
    }
    if (step.crates.length) Sfx.play('crate_break', { volume: 0.7 });

    // 分数飘字
    for (const g of step.groups) {
      const cx = g.cells.reduce((a, p) => a + p.c, 0) / g.cells.length;
      const cy = g.cells.reduce((a, p) => a + p.r, 0) / g.cells.length;
      floatText(
        this,
        this.ox + cx * CELL + CELL / 2,
        this.oy + cy * CELL + CELL / 2,
        `+${g.score}`,
        {
          size: 34 + Math.min(20, step.depth * 4),
          color: '#FFF4DC',
          rise: 60,
          hold: 250,
        },
      );
    }
    // 连锁：连击字越来越大、屏幕边缘越来越暖；第 4 层起再加一句夸奖
    if (step.depth >= 2 && step.groups.length + step.blasts.length > 0) {
      comboBanner(this, step.depth, { y: this.oy - 34, label: t('match3.combo') });
      this.edge.update(step.depth);
    }
    const praise = ['', '', '', '', 'great', 'amazing', 'masala'][Math.min(6, step.depth)];
    if (praise) {
      const { width: W } = this.scale;
      floatText(this, W / 2, this.oy + 90, t(`match3.praise.${praise}`), {
        size: 64,
        color: '#FFC93C',
        hold: 600,
      });
    }
    this.refreshHud();
    await this.wait(210);

    // 新特殊块登场
    for (const cr of step.created) {
      const { x, y } = this.cellXY(cr.at.r, cr.at.c);
      const v = this.makeView(cr.tile, x, y);
      v.box.setScale(0);
      this.tweens.add({ targets: v.box, scale: 1, duration: 240, ease: 'Back.Out' });
      ring(this, x, y, { color: 0xfff2a0, from: 16, to: 96, ms: 420, depth: 58 });
      burst(
        this,
        x,
        y,
        'fx-star',
        6,
        { tint: 0xffc93c, speed: { min: 80, max: 240 }, lifespan: 380 },
        60,
      );
    }

    // 下落
    let longest = 0;
    for (const f of step.falls) {
      let v = this.views.get(f.tile.id);
      const dest = this.cellXY(f.to.r, f.to.c);
      let dist: number;
      if (!v) {
        const startRow = -1 - (f.spawnIndex ?? 0);
        v = this.makeView(f.tile, dest.x, this.oy + startRow * CELL + CELL / 2);
        dist = f.to.r - startRow;
      } else {
        dist = Math.max(1, Math.abs(dest.y - v.box.y) / CELL);
      }
      const ms = 110 + dist * 62;
      longest = Math.max(longest, ms);
      const box = v.box;
      this.tweens.add({
        targets: box,
        x: dest.x,
        y: dest.y,
        duration: ms,
        ease: 'Quad.In',
        onComplete: () => {
          box.setScale(1.1, 0.9);
          this.tweens.add({ targets: box, scaleX: 1, scaleY: 1, duration: 140, ease: 'Back.Out' });
        },
      });
    }
    if (step.falls.length) await this.wait(longest + 90);
  }

  // ───────────────────────── Sun 道具

  private async buyMoves() {
    this.busy = true;
    const r = await spend('extra_moves', this.levelId);
    if (r === 'ok') this.grantMoves();
    else if (r === 'error') toast(this, spendError());
    this.busy = false;
  }

  private grantMoves() {
    this.movesBought += 1;
    if (this.movesBought >= MAX_EXTRA_MOVES) this.chips[0]?.setEnabled(false);
    this.board.addMoves(5);
    this.refreshHud();
    Sfx.play('sun_spend');
    floatText(this, 98, 190, '+5', { size: 72, color: '#7B4FC9' });
    punch(this.movesText, 0.4);
  }

  private async buyHint() {
    this.busy = true;
    const r = await spend('hint', this.levelId);
    if (r === 'ok') {
      Sfx.play('sun_spend');
      this.showHint(this.board.bestMove(), true);
    } else if (r === 'error') toast(this, spendError());
    this.busy = false;
  }

  private async buySkip() {
    if (!canSkip(this.levelId, (n) => loadProgress().stars[n])) {
      toast(this, t('spend.skipNeedStar'));
      return;
    }
    this.busy = true;
    const r = await spend('skip_level', this.levelId);
    if (r === 'ok') {
      Sfx.play('sun_spend');
      this.ended = true;
      recordWin(this.levelId, 0); // 跳过的关没有星，下一关就不能再跳
      SunSDK.reportProgress({
        level: this.levelId,
        score: this.board.score,
        cleared: clearedCount(),
      });
      goto(this, this.levelId < LEVELS.length ? 'Game' : 'Menu', { level: this.levelId + 1 });
      return;
    }
    if (r === 'error') toast(this, spendError());
    this.busy = false;
  }

  // ───────────────────────── 结束

  private async win() {
    this.ended = true;
    this.busy = true;
    const { width: W, height: H } = this.scale;
    Sfx.play('win');
    confetti(this, 60);
    floatText(this, W / 2, H * 0.42, t('gameover.levelComplete'), {
      size: 68,
      color: '#FFC93C',
      hold: 900,
    });
    await this.wait(900);
    if (this.board.movesLeft > 0) {
      const res = this.board.finale();
      this.refreshHud();
      await this.play(res);
    }
    const stars = this.board.stars();
    recordWin(this.levelId, stars);
    SunSDK.reportProgress({
      level: this.levelId,
      score: this.board.score,
      cleared: clearedCount(),
    });
    SunSDK.gameOver({
      level: this.levelId,
      score: this.board.score,
      cleared: clearedCount(),
      won: true,
    });
    await this.wait(250);

    dim(this, 0.55).setDepth(300);
    const panel = this.add.container(W / 2, H / 2).setDepth(301);
    panel.add(makePanel(this, 600, 640));
    panel.add(
      label(this, 0, -236, t('gameover.levelComplete'), {
        size: 54,
        color: '#1D2B53',
        maxWidth: 520,
      }),
    );
    panel.add(label(this, 0, 36, t('common.score'), { size: 28, color: '#5a6690', stroke: false }));
    panel.add(
      label(this, 0, 88, num(this.board.score), { size: 80, color: '#F2542D', stroke: false }),
    );
    const last = this.levelId >= LEVELS.length;
    panel.add(
      makeButton(
        this,
        0,
        206,
        last ? t('common.home') : t('common.next_level'),
        () => goto(this, last ? 'Menu' : 'Game', { level: this.levelId + 1 }),
        { width: 440, height: 110, icon: last ? 'btn_home' : 'btn_play' },
      ),
    );
    panel.add(
      cornerButton(this, 'left2', 600, -320, 'btn_retry', () =>
        goto(this, 'Game', { level: this.levelId }),
      ),
    );
    panel.add(cornerButton(this, 'left', 600, -320, 'btn_home', () => goto(this, 'Menu')));
    popIn(this, panel);
    this.time.delayedCall(260, () =>
      bigWin(this, {
        stars,
        x: W / 2,
        y: H / 2 - 96,
        size: 104,
        depth: 305,
        onStar: (i) => Sfx.play('sun_gain', { volume: 0.6, rate: 1 + i * 0.18 }),
      }),
    );
  }

  private showFail() {
    const { width: W, height: H } = this.scale;
    Sfx.play('lose', { volume: 0.6 });
    const shade = dim(this, 0.55).setDepth(300);
    const panel = this.add.container(W / 2, H / 2).setDepth(301);
    const canSpend = sdkReady();
    const ph = canSpend ? 660 : 420;
    panel.add(makePanel(this, 600, ph));
    panel.add(
      label(this, 0, -ph / 2 + 80, t('gameover.levelFailed'), {
        size: 56,
        color: '#1D2B53',
        maxWidth: 520,
      }),
    );
    const left = this.board.goals
      .filter((g) => this.board.goalRemaining(g) > 0)
      .map((g) => this.goalText(g))
      .join('\n');
    panel.add(
      label(this, 0, -ph / 2 + 170, left, { size: 30, color: '#5a6690', stroke: false, wrap: 500 }),
    );
    let y = -ph / 2 + 290;
    let busy = false;
    const close = () => {
      shade.destroy();
      panel.destroy();
    };
    // 真正放弃这一局时才上报结束（买了 +5 步还会继续玩）
    const leave = (key: string) => {
      SunSDK.gameOver({
        level: this.levelId,
        score: this.board.score,
        cleared: clearedCount(),
        won: false,
      });
      goto(this, key, { level: this.levelId });
    };
    if (canSpend && this.movesBought < MAX_EXTRA_MOVES) {
      const more = spendButton(
        this,
        0,
        y,
        'extra_moves',
        this.levelId,
        () => {
          if (busy) return;
          busy = true;
          void spend('extra_moves', this.levelId).then((r) => {
            busy = false;
            if (r === 'ok') {
              close();
              this.ended = false;
              this.grantMoves();
              this.busy = false;
              this.armIdle();
            } else if (r === 'error') toast(this, spendError());
          });
        },
        { width: 480, height: 110 },
      );
      panel.add(more);
      this.tweens.add({
        targets: more,
        scale: 1.04,
        duration: 500,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
      y += 124;
    }
    if (canSpend) {
      panel.add(
        spendButton(
          this,
          0,
          y,
          'skip_level',
          this.levelId,
          () => {
            if (busy) return;
            busy = true;
            void this.buySkip().then(() => (busy = false));
          },
          { width: 480, height: 92, style: 'secondary' },
        ),
      );
      y += 124;
    }
    panel.add(
      makeButton(this, 0, y, t('common.retry'), () => leave('Game'), {
        width: 480,
        height: 92,
        style: canSpend ? 'plain' : 'primary',
        icon: 'btn_retry',
      }),
    );
    panel.add(cornerButton(this, 'left', 600, -ph / 2, 'btn_home', () => leave('Menu')));
    popIn(this, panel);
  }
}
