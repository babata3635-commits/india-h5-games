/**
 * 7×9 棋盘的画面（剧情棋盘和好友对战共用）：格子、物品 / 生成器 / 包装盒 / 锁格的显示，
 * 拖拽手感（拿起放大 + 阴影、跟手、可合成目标高亮、松手吸附、非法弹回），以及把逻辑层的
 * BoardEvent 播成动画（合成三段式、生成器弧线出货、拆盒、解锁、卖出、交单飞走……）。
 *
 * 逻辑不在这里：拖完 / 点完由 hooks 交给场景调逻辑层，场景再把返回的事件交给 play()。
 */
import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { floatText } from '../../../_kit/src/fx';
import { flash, glowPulse, impact, isReducedMotion, ring, shake } from '../../../_kit/src/fx2';
import { label } from '../../../_kit/src/ui';
import { COLS, ROWS, CELLS, type Board, type Cell } from '../logic/board';
import { maxTier, type ChainId } from '../logic/items';
import { ATLAS, CHAIN_COLOR, GOLD_N, itemName } from './art';

export interface GenView {
  charges: number;
  max: number;
  /** 冷却中：剩余比例 1 → 0 */
  cooling: boolean;
  frac: number;
  text: string;
}

export interface BoardModel {
  board: Board;
  gen(cell: number): GenView | null;
  /** 订单正要的格子 */
  needed(): Map<number, number>;
}

type XY = { x: number; y: number };

export interface BoardHooks {
  /** 点了一格（没拖动） */
  onTap(cell: number): void;
  /** 拖完：调逻辑层，返回事件（null = 不合法，弹回） */
  onDrag(from: number, to: number): Array<{ t: string }> | null;
  /** 拖到棋盘外松手（比如布袋按钮上）：返回事件；null = 弹回 */
  onDropOut?(from: number, x: number, y: number): Array<{ t: string }> | null;
  /** 拖动开始 / 结束（藏起信息条等） */
  onDragState?(dragging: boolean, cell: number): void;
  /** 各种东西飞来飞去的端点 */
  pos?(what: 'bag' | 'inbox' | 'order' | 'coins' | 'energy', slot?: number): XY | null;
  /** 合成完成（发现新物品、教程推进） */
  onMerged?(chain: ChainId, tier: number, cell: number): void;
}

interface View {
  c: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
  sig: string;
  kind: 'item' | 'gen' | 'wrap' | 'lock';
  tick?: Phaser.GameObjects.Image;
  genG?: Phaser.GameObjects.Graphics;
  genTx?: Phaser.GameObjects.Text;
  genBadge?: Phaser.GameObjects.Container;
  breath?: Phaser.Tweens.Tween;
}

const sigOf = (c: Cell) =>
  !c ? '' : c.k === 'gen' ? `gen:${c.chain}:${c.level}` : `${c.k}:${c.chain}:${c.tier}`;

export class BoardView {
  readonly cs: number;
  readonly x0: number;
  readonly y0: number;
  private views: Array<View | null> = [];
  private tiles: Phaser.GameObjects.Image[] = [];
  private his: Phaser.GameObjects.Image[] = [];
  private sel = -1;
  private selG: Phaser.GameObjects.Graphics;
  private hoverG: Phaser.GameObjects.Graphics;
  private shadow: Phaser.GameObjects.Ellipse;
  private zone: Phaser.GameObjects.Zone;
  private down: { cell: number; x: number; y: number } | null = null;
  private drag: { cell: number; v: View; dx: number; dy: number; targets: number[] } | null = null;
  private hover = -1;
  private hoverGlow: (() => void) | null = null;
  private combo = 0;
  private lastMerge = 0;
  private wiggles: Phaser.Tweens.Tween[] = [];
  enabled = true;

  constructor(
    private scene: Phaser.Scene,
    private model: BoardModel,
    rect: { x: number; y: number; w: number; h: number },
    private hooks: BoardHooks,
  ) {
    this.cs = Math.floor(Math.min(rect.w / COLS, rect.h / ROWS));
    this.x0 = Math.round(rect.x + (rect.w - this.cs * COLS) / 2);
    this.y0 = Math.round(rect.y + (rect.h - this.cs * ROWS) / 2);
    const cs = this.cs;
    for (let i = 0; i < CELLS; i++) {
      const p = this.xy(i);
      const tile = scene.add.image(p.x, p.y, ATLAS, 'cell').setDepth(10);
      tile.setScale((cs - 3) / 124);
      // 棋盘格：隔一格稍暗一点，读得出格子
      if ((Math.floor(i / COLS) + (i % COLS)) % 2) tile.setTint(0xf3e0c8);
      this.tiles.push(tile);
      const hi = scene.add.image(p.x, p.y, ATLAS, 'cell_hi').setDepth(11).setVisible(false);
      hi.setScale((cs + 2) / 128);
      this.his.push(hi);
      this.views.push(null);
    }
    this.selG = scene.add.graphics().setDepth(19);
    this.hoverG = scene.add.graphics().setDepth(12);
    this.shadow = scene.add.ellipse(0, 0, cs * 0.8, cs * 0.26, 0x1d2b53, 0.28).setDepth(598);
    this.shadow.setVisible(false);
    this.zone = scene.add
      .zone(this.x0, this.y0, cs * COLS, cs * ROWS)
      .setOrigin(0)
      .setDepth(9)
      .setInteractive();
    this.zone.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p));
    scene.input.on('pointermove', this.onMove, this);
    scene.input.on('pointerup', this.onUp, this);
    scene.input.on('pointerupoutside', this.onUp, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.input.off('pointermove', this.onMove, this);
      scene.input.off('pointerup', this.onUp, this);
      scene.input.off('pointerupoutside', this.onUp, this);
    });
    scene.tweens.add({
      targets: this.selG,
      alpha: 0.55,
      duration: 520,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    this.sync();
  }

  // ───────── 坐标 ─────────

  xy(i: number): XY {
    return {
      x: this.x0 + (i % COLS) * this.cs + this.cs / 2,
      y: this.y0 + Math.floor(i / COLS) * this.cs + this.cs / 2,
    };
  }

  cellAt(x: number, y: number): number {
    const c = Math.floor((x - this.x0) / this.cs);
    const r = Math.floor((y - this.y0) / this.cs);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return -1;
    return r * COLS + c;
  }

  get bounds() {
    return { x: this.x0, y: this.y0, w: this.cs * COLS, h: this.cs * ROWS };
  }

  get selected() {
    return this.sel;
  }

  viewOf(i: number) {
    return this.views[i]?.c ?? null;
  }

  // ───────── 显示 ─────────

  private depthOf(i: number) {
    return 20 + Math.floor(i / COLS) * 0.5;
  }

  /** 按棋盘内容建一格的显示 */
  private build(i: number): View | null {
    const cell = this.model.board.cells[i] ?? null;
    if (!cell) return null;
    const s = this.scene;
    const cs = this.cs;
    const p = this.xy(i);
    const c = s.add.container(p.x, p.y).setDepth(this.depthOf(i));
    let sprite: Phaser.GameObjects.Image;
    const v: View = { c, sprite: null!, sig: sigOf(cell), kind: cell.k };
    if (cell.k === 'gen') {
      const base = s.add.ellipse(0, cs * 0.34, cs * 0.78, cs * 0.2, 0x1d2b53, 0.22);
      sprite = s.add.image(0, -2, ATLAS, `gen_${cell.chain}`);
      sprite.setScale((cs * 0.98) / 152);
      v.genG = s.add.graphics();
      v.genTx = label(s, 0, 4, '', { size: Math.round(cs * 0.22), color: '#FFFFFF' });
      const badge = s.add.container(cs * 0.3, cs * 0.32);
      const bg = s.add.graphics();
      bg.fillStyle(0x1d2b53, 1).fillRoundedRect(-17, -13, 34, 26, 13);
      bg.fillStyle(0x5bba47, 1).fillRoundedRect(-15, -11, 30, 22, 11);
      const btx = label(s, 0, -1, '', { size: 17, color: '#FFFFFF', strokeThickness: 3 });
      badge.add([bg, btx]);
      badge.setData('tx', btx);
      const lv = label(s, -cs * 0.3, -cs * 0.34, `${cell.level}`, {
        size: 17,
        color: '#FFE27A',
        strokeThickness: 4,
      });
      v.genBadge = badge;
      c.add([base, sprite, v.genG, v.genTx, badge, lv]);
    } else if (cell.k === 'wrap') {
      sprite = s.add.image(0, 0, ATLAS, 'wrap');
      sprite.setScale((cs * 0.9) / 128);
      c.add(sprite);
    } else {
      const shadow = s.add.ellipse(0, cs * 0.33, cs * 0.6, cs * 0.14, 0x1d2b53, 0.16);
      sprite = s.add.image(0, -1, ATLAS, `${cell.chain}_${cell.tier}`);
      sprite.setScale((cs * 0.92) / 128);
      c.add([shadow, sprite]);
      if (cell.k === 'lock') {
        sprite.setAlpha(0.85);
        const lk = s.add.image(0, 0, ATLAS, 'lock').setScale((cs - 2) / 124);
        c.add(lk);
      } else {
        const tick = s.add.image(cs * 0.31, -cs * 0.3, ATLAS, 'tick').setScale(0.5);
        tick.setVisible(false);
        c.add(tick);
        v.tick = tick;
      }
    }
    v.sprite = sprite;
    // 闲置呼吸（±2%，相位错开）
    if (cell.k !== 'lock' && !isReducedMotion()) {
      const k = sprite.scale;
      v.breath = s.tweens.add({
        targets: sprite,
        scaleX: k * 1.025,
        scaleY: k * 0.98,
        duration: 1100 + Math.random() * 700,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
        delay: Math.random() * 1200,
      });
    }
    return v;
  }

  private kill(v: View | null) {
    if (!v) return;
    v.breath?.stop();
    v.c.destroy();
  }

  /** 让每格的显示跟棋盘内容一致（不播动画） */
  sync() {
    const b = this.model.board;
    for (let i = 0; i < CELLS; i++) {
      const v = this.views[i];
      const sig = sigOf(b.cells[i] ?? null);
      if ((v?.sig ?? '') === sig) continue;
      this.kill(v ?? null);
      this.views[i] = this.build(i);
    }
    this.refresh();
  }

  /** 生成器的次数 / 冷却、订单打勾 */
  refresh() {
    const need = this.model.needed();
    for (let i = 0; i < CELLS; i++) {
      const v = this.views[i];
      if (!v) continue;
      if (v.tick) {
        const on = need.has(i);
        if (on && !v.tick.visible) {
          v.tick.setVisible(true).setScale(0);
          this.scene.tweens.add({ targets: v.tick, scale: 0.5, duration: 260, ease: 'Back.Out' });
        } else if (!on) v.tick.setVisible(false);
      }
      if (v.kind === 'gen') this.drawGen(i, v);
    }
    this.drawSel();
  }

  private drawGen(i: number, v: View) {
    const info = this.model.gen(i);
    const g = v.genG!;
    g.clear();
    if (!info) return;
    const r = this.cs * 0.36;
    const btx = v.genBadge!.getData('tx') as Phaser.GameObjects.Text;
    if (info.cooling) {
      v.sprite.setTint(0x9a8fb0);
      g.fillStyle(0x1d2b53, 0.55).fillCircle(0, 0, r);
      g.lineStyle(6, 0x1d2b53, 0.6).strokeCircle(0, 0, r);
      g.lineStyle(6, 0x7fd1f2, 1);
      g.beginPath();
      g.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - info.frac));
      g.strokePath();
      v.genTx!.setText(info.text).setVisible(true);
      v.genBadge!.setVisible(false);
    } else {
      v.sprite.clearTint();
      v.genTx!.setVisible(false);
      v.genBadge!.setVisible(true);
      btx.setText(String(info.charges));
    }
  }

  private drawSel() {
    const g = this.selG.clear();
    if (this.sel < 0 || !this.views[this.sel]) return;
    const p = this.xy(this.sel);
    const h = this.cs / 2 - 1;
    g.lineStyle(5, 0xffffff, 1).strokeRoundedRect(p.x - h, p.y - h, h * 2, h * 2, 16);
    g.lineStyle(3, GOLD_N, 1).strokeRoundedRect(p.x - h + 4, p.y - h + 4, h * 2 - 8, h * 2 - 8, 13);
  }

  select(i: number) {
    this.sel = i;
    this.drawSel();
    const v = i >= 0 ? this.views[i] : null;
    if (v) {
      this.scene.tweens.add({
        targets: v.c,
        scale: { from: 0.9, to: 1 },
        duration: 260,
        ease: 'Back.Out',
      });
    }
  }

  // ───────── 拖拽 ─────────

  private onDown(p: Phaser.Input.Pointer) {
    if (!this.enabled || this.drag) return;
    const cell = this.cellAt(p.worldX, p.worldY);
    if (cell < 0) return;
    this.stopWiggle();
    this.down = { cell, x: p.worldX, y: p.worldY };
    const v = this.views[cell];
    if (v) this.scene.tweens.add({ targets: v.c, scale: 0.92, duration: 70, ease: 'Quad.Out' });
  }

  private onMove(p: Phaser.Input.Pointer) {
    if (!this.enabled) return;
    if (this.down && !this.drag) {
      if (Math.hypot(p.worldX - this.down.x, p.worldY - this.down.y) < 12) return;
      const cell = this.down.cell;
      const c = this.model.board.cells[cell];
      if (!c || (c.k !== 'item' && c.k !== 'gen')) return;
      const v = this.views[cell];
      if (!v) return;
      this.startDrag(cell, v, p);
    }
    if (this.drag) this.follow(p);
  }

  private startDrag(cell: number, v: View, p: Phaser.Input.Pointer) {
    const s = this.scene;
    const targets = this.model.board.mergeTargets(cell);
    this.drag = { cell, v, dx: v.c.x - p.worldX, dy: v.c.y - p.worldY, targets };
    s.tweens.killTweensOf(v.c);
    v.c.setDepth(600);
    s.tweens.add({ targets: v.c, scale: 1.18, duration: 120, ease: 'Back.Out' });
    this.shadow.setVisible(true).setAlpha(0.28);
    for (const t of targets) {
      const hi = this.his[t]!.setVisible(true).setAlpha(0.6);
      s.tweens.add({
        targets: hi,
        alpha: 1,
        duration: 380,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    }
    Sfx.play('pick', { volume: 0.6, detune: (Math.random() - 0.5) * 200 });
    this.select(-1);
    this.hooks.onDragState?.(true, cell);
  }

  private follow(p: Phaser.Input.Pointer) {
    const d = this.drag!;
    // 往手指上方偏一点，手指不挡住物品
    const lift = Math.min(28, Math.max(0, d.dy + 10));
    const x = p.worldX + d.dx * 0.5;
    const y = p.worldY + d.dy * 0.5 - lift;
    d.v.c.setPosition(x, y);
    this.shadow.setPosition(x + 6, y + this.cs * 0.48);
    const over = this.cellAt(x, y);
    if (over === this.hover) return;
    this.hover = over;
    this.hoverGlow?.();
    this.hoverGlow = null;
    this.hoverG.clear();
    if (over < 0 || over === d.cell) return;
    const q = this.xy(over);
    const h = this.cs / 2 - 2;
    if (d.targets.includes(over)) {
      const tv = this.views[over];
      if (tv) {
        this.hoverGlow = glowPulse(tv.sprite, {
          color: CHAIN_COLOR[this.model.board.cells[over]!.chain] ?? GOLD_N,
          scale: 1.5,
          ms: 500,
        });
        this.scene.tweens.add({ targets: tv.c, scale: 1.1, duration: 120, ease: 'Back.Out' });
        const prev = tv;
        const off = this.hoverGlow;
        this.hoverGlow = () => {
          off();
          this.scene.tweens.add({ targets: prev.c, scale: 1, duration: 120 });
        };
      }
    } else {
      this.hoverG.lineStyle(4, 0xffffff, 0.7).strokeRoundedRect(q.x - h, q.y - h, h * 2, h * 2, 14);
    }
  }

  private endDragVisuals() {
    for (const hi of this.his) {
      if (!hi.visible) continue;
      this.scene.tweens.killTweensOf(hi);
      hi.setVisible(false);
    }
    this.hoverGlow?.();
    this.hoverGlow = null;
    this.hoverG.clear();
    this.hover = -1;
    this.scene.tweens.add({
      targets: this.shadow,
      alpha: 0,
      duration: 120,
      onComplete: () => this.shadow.setVisible(false),
    });
  }

  private onUp(p: Phaser.Input.Pointer) {
    const down = this.down;
    this.down = null;
    if (this.drag) {
      const d = this.drag;
      this.drag = null;
      this.endDragVisuals();
      this.hooks.onDragState?.(false, d.cell);
      const x = d.v.c.x;
      const y = d.v.c.y;
      const to = this.cellAt(x, y);
      let ev: Array<{ t: string }> | null = null;
      if (to < 0) ev = this.hooks.onDropOut?.(d.cell, p.worldX, p.worldY) ?? null;
      else if (to !== d.cell) ev = this.hooks.onDrag(d.cell, to);
      if (ev) {
        this.play(ev as BoardViewEvent[]);
        Sfx.play('drop', { volume: 0.5 });
      } else {
        // 弹回
        if (to >= 0 && to !== d.cell) {
          Sfx.play('error', { volume: 0.5 });
          this.shakeView(d.v);
        }
        this.snap(d.cell, d.v);
        if (to === d.cell) this.hooks.onTap(d.cell);
      }
      return;
    }
    if (!down) return;
    const v = this.views[down.cell];
    if (v) this.scene.tweens.add({ targets: v.c, scale: 1, duration: 200, ease: 'Back.Out' });
    if (this.enabled) this.hooks.onTap(down.cell);
  }

  private snap(cell: number, v: View) {
    const p = this.xy(cell);
    this.scene.tweens.killTweensOf(v.c);
    this.scene.tweens.add({
      targets: v.c,
      x: p.x,
      y: p.y,
      scale: 1,
      duration: 260,
      ease: 'Back.Out',
      onComplete: () => v.c.setDepth(this.depthOf(cell)),
    });
  }

  private shakeView(v: View) {
    this.scene.tweens.add({
      targets: v.sprite,
      angle: { from: -10, to: 10 },
      duration: 60,
      yoyo: true,
      repeat: 2,
      onComplete: () => v.sprite.setAngle(0),
    });
  }

  /** 不能用的时候轻晃一下某格 */
  nudge(cell: number) {
    const v = this.views[cell];
    if (v) this.shakeView(v);
  }

  /** 发呆提示：两格轻轻晃 */
  wiggle(a: number, b: number) {
    this.stopWiggle();
    for (const i of [a, b]) {
      const v = this.views[i];
      if (!v) continue;
      this.wiggles.push(
        this.scene.tweens.add({
          targets: v.sprite,
          angle: { from: -7, to: 7 },
          duration: 140,
          yoyo: true,
          repeat: 3,
          repeatDelay: 40,
          onComplete: () => v.sprite.setAngle(0),
        }),
      );
      ring(this.scene, v.c.x, v.c.y, { color: 0xffffff, from: 20, to: this.cs * 0.7, ms: 520 });
    }
  }

  stopWiggle() {
    for (const w of this.wiggles) {
      w.stop();
      const target = w.targets[0] as Phaser.GameObjects.Image | undefined;
      target?.setAngle?.(0);
    }
    this.wiggles = [];
  }

  // ───────── 事件动画 ─────────

  private landAt(v: View, i: number, from: XY, ms = 380, arc = 0.35) {
    const s = this.scene;
    const to = this.xy(i);
    v.c.setPosition(from.x, from.y).setScale(0.35).setDepth(650);
    const mx = (from.x + to.x) / 2;
    const my = Math.min(from.y, to.y) - Math.abs(to.x - from.x) * arc - 40;
    const curve = new Phaser.Curves.QuadraticBezier(
      new Phaser.Math.Vector2(from.x, from.y),
      new Phaser.Math.Vector2(mx, my),
      new Phaser.Math.Vector2(to.x, to.y),
    );
    const o = { k: 0 };
    s.tweens.add({
      targets: o,
      k: 1,
      duration: ms,
      ease: 'Cubic.Out',
      onUpdate: () => {
        const pt = curve.getPoint(o.k);
        v.c.setPosition(pt.x, pt.y);
        v.c.setScale(0.35 + 0.75 * o.k);
      },
      onComplete: () => {
        v.c.setDepth(this.depthOf(i)).setPosition(to.x, to.y);
        s.tweens.add({
          targets: v.c,
          scaleX: { from: 1.18, to: 1 },
          scaleY: { from: 0.86, to: 1 },
          duration: 240,
          ease: 'Back.Out',
        });
        ring(s, to.x, to.y + this.cs * 0.2, {
          color: 0xffffff,
          from: 10,
          to: this.cs * 0.55,
          ms: 300,
          width: 5,
        });
      },
    });
  }

  private flyAway(v: View, to: XY | null, ms = 420, then?: () => void) {
    const s = this.scene;
    s.tweens.killTweensOf(v.c);
    v.breath?.stop();
    v.c.setDepth(650);
    if (!to) {
      s.tweens.add({
        targets: v.c,
        scale: 0,
        alpha: 0,
        duration: 220,
        ease: 'Cubic.In',
        onComplete: () => {
          v.c.destroy();
          then?.();
        },
      });
      return;
    }
    s.tweens.add({ targets: v.c, scale: 1.2, duration: 90, ease: 'Quad.Out' });
    s.tweens.add({
      targets: v.c,
      x: to.x,
      y: to.y,
      scale: 0.45,
      delay: 90,
      duration: ms,
      ease: 'Cubic.In',
      onComplete: () => {
        v.c.destroy();
        then?.();
      },
    });
  }

  /** 播一串事件（逻辑已经改好棋盘，这里只管动画），最后对齐显示 */
  play(events: BoardViewEvent[]) {
    const s = this.scene;
    for (const e of events) {
      switch (e.t) {
        case 'move': {
          const v = this.views[e.from] ?? null;
          this.views[e.from] = null;
          this.kill(this.views[e.to] ?? null);
          this.views[e.to] = v;
          if (v) this.snap(e.to, v);
          break;
        }
        case 'swap': {
          const va = this.views[e.a] ?? null;
          const vb = this.views[e.b] ?? null;
          this.views[e.a] = vb;
          this.views[e.b] = va;
          if (va) this.snap(e.b, va);
          if (vb) {
            vb.c.setDepth(590);
            this.snap(e.a, vb);
          }
          Sfx.play('swap', { volume: 0.6 });
          break;
        }
        case 'merge':
          this.playMerge(e);
          break;
        case 'unwrap': {
          const v = this.views[e.cell];
          const p = this.xy(e.cell);
          this.views[e.cell] = null;
          if (v) {
            s.tweens.add({
              targets: v.c,
              angle: { from: -12, to: 12 },
              duration: 55,
              yoyo: true,
              repeat: 2,
            });
            s.tweens.add({
              targets: v.c,
              scale: 1.3,
              alpha: 0,
              delay: 200,
              duration: 200,
              ease: 'Cubic.In',
              onComplete: () => this.kill(v),
            });
          }
          s.time.delayedCall(260, () => {
            const nv = this.build(e.cell);
            this.kill(this.views[e.cell] ?? null);
            this.views[e.cell] = nv;
            if (nv) {
              nv.c.setScale(0);
              s.tweens.add({ targets: nv.c, scale: 1, duration: 320, ease: 'Back.Out' });
            }
            impact(s, p.x, p.y, { color: 0xe84a7f, power: 0.55, noShake: true });
            this.refresh();
          });
          Sfx.play('unwrap', { volume: 0.7 });
          break;
        }
        case 'spawn': {
          const nv = this.build(e.cell);
          this.kill(this.views[e.cell] ?? null);
          this.views[e.cell] = nv;
          if (!nv) break;
          let from: XY | null = null;
          if (e.from >= 0) {
            from = this.xy(e.from);
            const gv = this.views[e.from];
            if (gv) {
              s.tweens.add({
                targets: gv.sprite,
                scaleY: { from: gv.sprite.scaleY * 0.82, to: gv.sprite.scaleY },
                scaleX: { from: gv.sprite.scaleX * 1.12, to: gv.sprite.scaleX },
                duration: 240,
                ease: 'Back.Out',
              });
            }
          } else {
            const key =
              e.src === 'bag'
                ? 'bag'
                : e.src === 'order'
                  ? 'order'
                  : e.src === 'gift'
                    ? 'inbox'
                    : null;
            from = key ? (this.hooks.pos?.(key) ?? null) : null;
            if (e.src === 'unlock' || e.kind === 'gen') from = null;
          }
          if (from) this.landAt(nv, e.cell, from);
          else {
            nv.c.setScale(0);
            s.tweens.add({ targets: nv.c, scale: 1, duration: 360, ease: 'Back.Out' });
            const p = this.xy(e.cell);
            ring(s, p.x, p.y, { color: GOLD_N, from: 10, to: this.cs, ms: 420 });
          }
          if (e.surprise) {
            s.time.delayedCall(380, () => {
              const p = this.xy(e.cell);
              floatText(s, p.x, p.y - 30, '✨', { size: 34 });
            });
          }
          Sfx.play('spawn', { volume: 0.55, detune: (Math.random() - 0.5) * 240 });
          break;
        }
        case 'genUse':
        case 'genEmpty':
          break;
        case 'genReady': {
          const p = this.xy(e.cell);
          ring(s, p.x, p.y, { color: 0x7fd1f2, from: 16, to: this.cs * 0.8, ms: 520 });
          const v = this.views[e.cell];
          if (v)
            s.tweens.add({
              targets: v.c,
              scale: { from: 1.15, to: 1 },
              duration: 300,
              ease: 'Back.Out',
            });
          break;
        }
        case 'sell': {
          const v = this.views[e.cell];
          this.views[e.cell] = null;
          if (v) {
            const p = this.xy(e.cell);
            impact(s, p.x, p.y, { color: GOLD_N, power: 0.4, noShake: true });
            this.flyAway(v, null);
          }
          Sfx.play('sell', { volume: 0.7 });
          break;
        }
        case 'collect': {
          const v = this.views[e.cell];
          this.views[e.cell] = null;
          if (v) {
            const p = this.xy(e.cell);
            ring(s, p.x, p.y, {
              color: e.chain === 'bolt' ? 0x7fd1f2 : GOLD_N,
              from: 16,
              to: this.cs,
              ms: 400,
            });
            this.flyAway(v, null);
          }
          break;
        }
        case 'bagIn': {
          const v = this.views[e.cell];
          this.views[e.cell] = null;
          if (v) this.flyAway(v, this.hooks.pos?.('bag') ?? null, 300);
          Sfx.play('pick', { volume: 0.6, rate: 0.85 });
          break;
        }
        case 'bagOut': {
          const nv = this.build(e.cell);
          this.kill(this.views[e.cell] ?? null);
          this.views[e.cell] = nv;
          const from = this.hooks.pos?.('bag');
          if (nv && from) this.landAt(nv, e.cell, from);
          Sfx.play('spawn', { volume: 0.5 });
          break;
        }
        case 'wand': {
          const p = this.xy(e.cell);
          const old = this.views[e.cell];
          if (old) {
            s.tweens.add({
              targets: old.c,
              angle: 360,
              scale: 0.2,
              duration: 260,
              ease: 'Cubic.In',
              onComplete: () => this.kill(old),
            });
          }
          this.views[e.cell] = null;
          s.time.delayedCall(240, () => {
            const nv = this.build(e.cell);
            this.kill(this.views[e.cell] ?? null);
            this.views[e.cell] = nv;
            if (nv) {
              nv.c.setScale(0);
              s.tweens.add({ targets: nv.c, scale: 1, duration: 380, ease: 'Back.Out' });
            }
            impact(s, p.x, p.y, { color: 0x9b5de5, power: 1.1 });
            floatText(s, p.x, p.y - 40, itemName(e.chain, e.tier), { size: 30, color: '#E7D2FF' });
            this.refresh();
          });
          Sfx.play('wand', { volume: 0.8 });
          break;
        }
        case 'split': {
          const p = this.xy(e.cell);
          const old = this.views[e.cell];
          this.kill(old ?? null);
          this.views[e.cell] = this.build(e.cell);
          const nv = this.build(e.to);
          this.kill(this.views[e.to] ?? null);
          this.views[e.to] = nv;
          if (nv) this.landAt(nv, e.to, p, 320, 0.2);
          const v1 = this.views[e.cell];
          if (v1)
            s.tweens.add({
              targets: v1.c,
              scale: { from: 1.3, to: 1 },
              duration: 260,
              ease: 'Back.Out',
            });
          ring(s, p.x, p.y, { color: 0x1fa398, from: 10, to: this.cs, ms: 380 });
          Sfx.play('scissors', { volume: 0.8 });
          break;
        }
        case 'take': {
          const v = this.views[e.cell];
          this.views[e.cell] = null;
          if (v) this.flyAway(v, this.hooks.pos?.('order', e.slot) ?? null, 420);
          break;
        }
        default:
          break;
      }
    }
    // 不在动画里的格子立刻对齐（比如逻辑层顺手改了别的格）
    const b = this.model.board;
    for (let i = 0; i < CELLS; i++) {
      const v = this.views[i];
      const sig = sigOf(b.cells[i] ?? null);
      if (!v && sig === '') continue;
      if (v && v.sig === sig) continue;
      // 合成 / 拆盒中途的格子由动画自己补
      if (pendingCells.has(i)) continue;
      this.kill(v ?? null);
      this.views[i] = this.build(i);
    }
    pendingCells.clear();
    this.refresh();
  }

  private playMerge(e: Extract<BoardViewEvent, { t: 'merge' }>) {
    const s = this.scene;
    const p = this.xy(e.to);
    const vf = this.views[e.from];
    const vt = this.views[e.to];
    this.views[e.from] = null;
    this.views[e.to] = null;
    pendingCells.add(e.to);
    const color = CHAIN_COLOR[e.chain] ?? GOLD_N;
    const big = e.tier >= 5;
    const top = e.tier >= maxTier(e.chain);
    // 预备：被拖的飞进目标，目标微微放大
    if (vf) {
      s.tweens.killTweensOf(vf.c);
      s.tweens.add({
        targets: vf.c,
        x: p.x,
        y: p.y,
        scale: 0.7,
        duration: 90,
        ease: 'Quad.In',
        onComplete: () => this.kill(vf),
      });
    }
    if (vt) {
      s.tweens.killTweensOf(vt.c);
      s.tweens.add({ targets: vt.c, scale: 1.14, duration: 80, ease: 'Quad.Out' });
    }
    const now = s.time.now;
    this.combo = now - this.lastMerge < 2600 ? this.combo + 1 : 0;
    this.lastMerge = now;
    s.time.delayedCall(95, () => {
      this.kill(vt ?? null);
      const nv = this.build(e.to);
      this.kill(this.views[e.to] ?? null);
      this.views[e.to] = nv;
      if (nv) {
        nv.c.setScale(0.4);
        s.tweens.add({
          targets: nv.c,
          scale: { from: 0.4, to: 1 },
          duration: big ? 420 : 320,
          ease: 'Back.Out',
          easeParams: [big ? 3 : 2.2],
        });
      }
      // 爆发：闪白 + 粒子 + 光环 + 轻震
      impact(s, p.x, p.y, {
        color,
        power: Math.min(2, 0.55 + e.tier * 0.17),
        noShake: e.tier < 4,
      });
      if (e.unlocked) {
        ring(s, p.x, p.y, {
          color: 0xffffff,
          from: this.cs * 0.3,
          to: this.cs * 1.4,
          ms: 480,
          width: 10,
        });
        Sfx.play('unlock', { volume: 0.8 });
      }
      if (big) {
        const rays = s.add.image(p.x, p.y, 'fx-rays').setDepth(19).setTint(color).setAlpha(0);
        rays.setScale((this.cs * 2.4) / Math.max(1, rays.width));
        s.tweens.add({ targets: rays, alpha: 0.75, duration: 160, yoyo: true, hold: 360 });
        s.tweens.add({
          targets: rays,
          angle: 90,
          duration: 900,
          onComplete: () => rays.destroy(),
        });
        if (!isReducedMotion()) shake(s, { intensity: top ? 9 : 6, ms: 220 });
        vibrate(top ? [20, 40, 30] : 18);
      }
      if (top) {
        flash(s, { color: 0xfff4dc, alpha: 0.5, ms: 200 });
      }
      // 合成音效：三个变体轮换，连续合成音高逐级升
      const key = big ? 'merge_big' : (['merge', 'merge2', 'merge3'] as const)[this.combo % 3]!;
      const rate =
        Math.min(1.5, 1 + this.combo * 0.06) * (big ? 1 : 1 + (Math.random() - 0.5) * 0.04);
      Sfx.play(key, { volume: 0.8, rate });
      this.hooks.onMerged?.(e.chain, e.tier, e.to);
      pendingCells.delete(e.to);
      this.refresh();
    });
  }

  /** 现在棋盘上 cell 的显示对象（教程手指、发光用） */
  world(i: number): XY {
    return this.xy(i);
  }

  get comboCount() {
    return this.combo;
  }
}

const pendingCells = new Set<number>();

/** 画面层关心的事件（逻辑层 BoardEvent + 交单拿走） */
export type BoardViewEvent =
  | import('../logic/board').BoardEvent
  | { t: 'take'; slot: number; cell: number; chain: ChainId; tier: number };

export const ROWS_N = ROWS;
