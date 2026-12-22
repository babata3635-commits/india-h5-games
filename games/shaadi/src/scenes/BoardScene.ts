/**
 * 合成棋盘：bg_board 的地毯上 7×9 格，顶部三张订单，底部道具栏（布袋 / 魔法棒 / 剪刀 / 闹钟 / 礼物箱），
 * 选中物品时信息条（名字、级数、下一级预览、合成链、卖出）。新手引导前三步在这里。
 */
import Phaser from 'phaser';
import { payEntry } from '../../../_kit/src/sdk';
import { Sfx } from '../../../_kit/src/audio';
import { fadeIn, floatText, goto } from '../../../_kit/src/fx';
import { comboBanner, ring, vignette } from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { bindPause } from '../../../_kit/src/scenes';
import { iconButton, label, spendButton, toast } from '../../../_kit/src/ui';
import { CENTER, CELLS, type Cell } from '../logic/board';
import { BAG_MAX } from '../logic/economy';
import type { GameEvent } from '../logic/game';
import { CHAINS, isResource, maxTier, sellPrice, type ChainId } from '../logic/items';
import { REROLL_FREE_MS } from '../logic/orders';
import { buySun, clock, game, markDirty, sunLeft, sunShown } from '../state';
import {
  ATLAS,
  GOLD_N,
  MAROON,
  genName,
  ink,
  itemImage,
  itemName,
  popup,
  roundButton,
  tierText,
  type RoundBtn,
} from './art';
import { LAYOUT } from './assets';
import { BoardView, type BoardViewEvent } from './boardview';
import { Finger } from './finger';
import { Hud } from './hud';
import { OrderView } from './orderview';
import { chainPopup, energyPopup, genCoolPopup, levelUpPopup, toolShop } from './popups';
import { flyEvents, flyRes } from './rewards';

const BOARD_EVENTS = new Set([
  'move',
  'swap',
  'merge',
  'unwrap',
  'spawn',
  'genUse',
  'genEmpty',
  'genReady',
  'sell',
  'collect',
  'bagIn',
  'bagOut',
  'wand',
  'split',
  'take',
]);

type Tool = 'wand' | 'scissors' | 'clock';

let boardPaid = false;

export class BoardScene extends Phaser.Scene {
  private view!: BoardView;
  private orders!: OrderView;
  private hud!: Hud;
  private finger!: Finger;
  private tools = {} as Record<Tool | 'bag' | 'inbox', RoundBtn>;
  private armed: Tool | null = null;
  private info!: Phaser.GameObjects.Container;
  private infoY = 0;
  private lastAct = 0;
  private modal = 0;
  private sellArmed = 0;

  constructor() {
    super('Board');
  }

  create() {
    // 合成棋盘没有“一局”：每次打开游戏第一次进棋盘收一次开局费
    if (!boardPaid) {
      boardPaid = true;
      payEntry(this);
    }
    const { width: W, height: H } = this.scale;
    const g = game();
    this.armed = null;
    this.modal = 0;
    this.lastAct = this.time.now;
    fadeIn(this);
    Sfx.music('music', 0.32);

    // 背景：720×1280 的 bg_board 顶对齐，长屏下面补地板色
    if (H > 1280) {
      const fill = this.add.graphics();
      fill.fillGradientStyle(0xe48b47, 0xe48b47, 0xa84a2c, 0xa84a2c, 1);
      fill.fillRect(0, 1270, W, H - 1270);
    }
    this.add
      .image(W / 2, 0, 'bg_board')
      .setOrigin(0.5, 0)
      .setScale(W / 720);
    vignette(this, { strength: 0.2, depth: 5 });
    this.ambient();

    const [sx, sy, sw, sh] = LAYOUT.board.stage;
    const k = W / 720;
    this.view = new BoardView(
      this,
      {
        board: g.board,
        gen: (cell) => {
          const info = g.genInfo(cell, Date.now());
          if (!info) return null;
          return {
            charges: info.charges,
            max: info.max,
            cooling: info.readyIn > 0,
            frac: info.readyIn / (3 * 60 * 1000),
            text: clock(info.readyIn),
          };
        },
        needed: () => g.neededCells(),
      },
      { x: sx * k + 38, y: sy * k + 46, w: sw * k - 76, h: sh * k - 92 },
      {
        onTap: (cell) => this.onTap(cell),
        onDrag: (from, to) => this.onDrag(from, to),
        onDropOut: (from, x, y) => this.onDropOut(from, x, y),
        onDragState: (on) => {
          this.touch();
          if (on) this.showInfo(-1);
        },
        pos: (what, slot) => this.posOf(what, slot),
        onMerged: (chain, tier, cell) => this.onMerged(chain, tier, cell),
      },
    );

    this.hud = new Hud(this, 46, { onEnergy: () => this.openEnergy() });
    iconButton(this, 48, 46, 'btn_home', () => this.leave(), 70).setDepth(710);

    this.orders = new OrderView(
      this,
      {
        orders: () => g.orders,
        status: (slot) => g.orderStatus(slot),
        reward: (o) => [
          { frame: 'ic_star', n: o.reward.stars },
          { frame: 'ic_coin', n: o.reward.coins },
        ],
      },
      sy * k - 96,
      {
        onDeliver: (slot) => this.deliver(slot),
        onReroll: (slot) => this.reroll(slot),
        onNeed: (slot, need) => {
          const n = g.orders[slot]?.needs[need];
          if (n) this.modalOpen(() => chainPopup(this, n.chain, n.tier));
        },
      },
    );

    this.makeToolbar();
    this.makeInfo();
    this.finger = new Finger(this);

    bindPause(this, { home: 'Menu' });
    this.time.addEvent({ delay: 1000, loop: true, callback: () => this.tick() });
    this.tick();
    this.tutorial();

    // 调试 / 自动化：window.__shaadi
    (window as unknown as { __shaadi?: object }).__shaadi = {
      scene: this,
      game: g,
      view: this.view,
      tap: (cell: number) => this.onTap(cell),
      drag: (a: number, b: number) => {
        const ev = this.onDrag(a, b);
        if (ev) this.view.play(ev as BoardViewEvent[]);
        return !!ev;
      },
      deliver: (slot: number) => this.deliver(slot),
    };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => markDirty());
  }

  // ───────── 布局 ─────────

  private ambient() {
    // 背景里的远处灯串闪一闪 + 暖色光尘（规范：每个场景至少 2 种环境动画）
    const W = this.scale.width;
    const k = W / 720;
    for (let i = 0; i < 22; i++) {
      const x = (i + 0.5) * (W / 22);
      const yA = 136 + Math.sin((i / 22) * Math.PI) * 46;
      const b = this.add
        .image(x * 1, yA * k, 'fx-soft')
        .setTint(0xffe7a0)
        .setDepth(6);
      b.setScale(0.18).setAlpha(0.2);
      this.tweens.add({
        targets: b,
        alpha: 0.85,
        duration: 600 + (i % 5) * 180,
        yoyo: true,
        repeat: -1,
        delay: i * 140,
        ease: 'Sine.InOut',
      });
    }
  }

  private toolY() {
    const H = this.scale.height;
    return H - 56 - Math.min(30, (H - 1280) / 4);
  }

  private makeToolbar() {
    const W = this.scale.width;
    const y = this.toolY();
    const bar = this.add.graphics().setDepth(690);
    bar.fillStyle(0x1d2b53, 0.35).fillRoundedRect(14, y - 50, W - 28, 100, 40);
    const xs = [0, 1, 2, 3, 4].map((i) => W / 2 + (i - 2) * Math.min(140, (W - 40) / 5));
    const mk = (key: 'bag' | Tool | 'inbox', x: number, frame: string, onClick: () => void) => {
      const b = roundButton(this, x, y, frame, '', onClick, { size: 84, iconScale: 0.7 });
      b.setDepth(700);
      this.tools[key] = b;
    };
    mk('bag', xs[0]!, 'ic_bag', () => this.openBag());
    mk('wand', xs[1]!, 'tool_wand', () => this.useTool('wand'));
    mk('scissors', xs[2]!, 'tool_scissors', () => this.useTool('scissors'));
    mk('clock', xs[3]!, 'tool_clock', () => this.useTool('clock'));
    mk('inbox', xs[4]!, 'wrap', () => this.claimInbox());
    this.refreshTools();
  }

  private refreshTools() {
    const g = game();
    this.tools.bag.setBadge(`${g.board.bag.length}/${g.board.bagCap}`);
    for (const k of ['wand', 'scissors', 'clock'] as Tool[]) {
      const n = g.tools[k];
      this.tools[k].setBadge(n > 0 ? n : '+');
      this.tools[k].icon.setAlpha(n > 0 ? 1 : 0.6);
      this.tools[k].setGlow(this.armed === k);
    }
    const inbox = this.tools.inbox;
    inbox.setBadge(g.inbox.length);
    inbox.icon.setAlpha(g.inbox.length ? 1 : 0.45);
    if (g.inbox.length && !inbox.getData('hop')) {
      inbox.setData(
        'hop',
        this.tweens.add({
          targets: inbox.icon,
          y: { from: -2, to: -14 },
          duration: 300,
          yoyo: true,
          repeat: -1,
          repeatDelay: 900,
          ease: 'Quad.Out',
        }),
      );
    } else if (!g.inbox.length && inbox.getData('hop')) {
      (inbox.getData('hop') as Phaser.Tweens.Tween).stop();
      inbox.setData('hop', null);
      inbox.icon.y = -2;
    }
  }

  // ───────── 信息条 ─────────

  private makeInfo() {
    const W = this.scale.width;
    const b = this.view.bounds;
    const top = b.y + b.h;
    this.infoY = Math.round((top + this.toolY() - 50) / 2) + 2;
    this.info = this.add
      .container(W / 2, this.infoY)
      .setDepth(695)
      .setVisible(false);
  }

  private showInfo(cell: number) {
    const c = this.info;
    c.removeAll(true);
    const g = game();
    const cl: Cell = cell >= 0 ? (g.board.cells[cell] ?? null) : null;
    if (!cl) {
      c.setVisible(false);
      return;
    }
    const W = this.scale.width;
    const w = W - 24;
    const h = Math.min(
      60,
      Math.max(48, this.toolY() - 50 - (this.view.bounds.y + this.view.bounds.h) - 6),
    );
    const bg = this.add.graphics();
    bg.fillStyle(0x1d2b53, 1).fillRoundedRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6, h / 2 + 3);
    bg.fillStyle(0xfff4dc, 1).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    bg.lineStyle(2, GOLD_N, 1).strokeRoundedRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8, h / 2 - 4);
    c.add(bg);
    let x = -w / 2 + 40;
    const icon =
      cl.k === 'gen' ? `gen_${cl.chain}` : cl.k === 'wrap' ? 'wrap' : `${cl.chain}_${cl.tier}`;
    const img = this.add.image(x, -2, ATLAS, icon);
    img.setScale((h + 6) / Math.max(img.width, img.height));
    c.add(img);
    x += 40;
    let title = '';
    let sub = '';
    if (cl.k === 'item' || cl.k === 'lock') {
      title = itemName(cl.chain, cl.tier);
      sub = tierText(cl.chain, cl.tier);
      if (cl.k === 'lock') sub = t('shaadi.info.lock');
    } else if (cl.k === 'gen') {
      const info = g.genInfo(cell, Date.now());
      title = genName(cl.chain);
      sub =
        info && info.readyIn > 0
          ? t('shaadi.gen.cooling', { t: clock(info.readyIn) })
          : t('shaadi.info.gen', { n: info?.charges ?? 0, max: info?.max ?? 0, lv: cl.level });
    } else {
      title = t('shaadi.info.wrapTitle');
      sub = t('shaadi.info.wrap');
    }
    const tt = label(this, x, -h / 4 + 2, title, {
      size: 24,
      color: '#1D2B53',
      stroke: false,
      maxWidth: 260,
    }).setOrigin(0, 0.5);
    const st = label(this, x, h / 4, sub, {
      size: 18,
      color: '#7a1f3d',
      stroke: false,
      maxWidth: 300,
    }).setOrigin(0, 0.5);
    c.add([tt, st]);
    let rx = w / 2 - 12;
    // 右侧按钮
    const pill = (text: string, color: number, onClick: () => void, frame?: string) => {
      const bw = Math.max(96, 30 + text.length * 13 + (frame ? 30 : 0));
      const b = this.add.container(rx - bw / 2, 0);
      const gg = this.add.graphics();
      gg.fillStyle(0x1d2b53, 1).fillRoundedRect(
        -bw / 2 - 2,
        -h / 2 + 5,
        bw + 4,
        h - 10,
        (h - 10) / 2,
      );
      gg.fillStyle(color, 1).fillRoundedRect(-bw / 2, -h / 2 + 7, bw, h - 14, (h - 14) / 2);
      gg.fillStyle(0xffffff, 0.3).fillRoundedRect(-bw / 2 + 8, -h / 2 + 10, bw - 16, 8, 4);
      b.add(gg);
      const tx = label(this, frame ? 14 : 0, 0, text, {
        size: 21,
        color: '#FFFFFF',
        strokeThickness: 4,
        maxWidth: bw - (frame ? 40 : 14),
      });
      b.add(tx);
      if (frame) b.add(this.add.image(-bw / 2 + 22, 0, ATLAS, frame).setScale(0.32));
      b.setSize(bw, h);
      b.setInteractive({ useHandCursor: true });
      b.on('pointerup', () => {
        this.tweens.add({
          targets: b,
          scale: { from: 0.9, to: 1 },
          duration: 200,
          ease: 'Back.Out',
        });
        onClick();
      });
      c.add(b);
      rx -= bw + 10;
      return { b, tx, gg };
    };
    if (cl.k === 'item' && !isResource(cl.chain)) {
      const price = sellPrice(cl.chain, cl.tier);
      const sp = pill(
        `${t('shaadi.sell')} +${num(price)}`,
        0xd98a1f,
        () => {
          // 高级物品卖之前再确认一次
          if (cl.tier >= 5 && this.sellArmed !== cell) {
            this.sellArmed = cell;
            sp.tx.setText(t('shaadi.sure'));
            this.time.delayedCall(2200, () => {
              if (this.sellArmed === cell) this.sellArmed = -1;
            });
            return;
          }
          this.sellArmed = -1;
          this.act(game().sell(cell));
          this.select(-1);
        },
        'ic_coin',
      );
    } else if (cl.k === 'item') {
      pill(t('shaadi.collect'), 0x3f9a2f, () => this.onTap(cell));
    }
    if (cl.k !== 'wrap' && !isResource(cl.chain)) {
      pill(t('shaadi.chainBtn'), MAROON, () =>
        this.modalOpen(() => chainPopup(this, cl.chain, cl.k === 'gen' ? 0 : cl.tier)),
      );
    }
    // 下一级预览
    if ((cl.k === 'item' || cl.k === 'lock') && cl.tier < maxTier(cl.chain) && rx > x + 290) {
      const nx = Math.min(rx - 34, x + 330);
      c.add(label(this, nx - 40, 0, '→', { size: 28, color: '#7a1f3d', stroke: false }));
      c.add(itemImage(this, nx, -2, `${cl.chain}_${cl.tier + 1}`, h + 4).setAlpha(0.9));
    }
    c.setVisible(true);
    c.setScale(1, 0.6).setAlpha(0.4);
    this.tweens.add({ targets: c, scaleY: 1, alpha: 1, duration: 180, ease: 'Back.Out' });
  }

  private select(cell: number) {
    this.view.select(cell);
    this.showInfo(cell);
  }

  // ───────── 输入 ─────────

  private touch() {
    this.lastAct = this.time.now;
    this.view.stopWiggle();
  }

  private onTap(cell: number) {
    this.touch();
    const g = game();
    const c = g.board.cells[cell] ?? null;
    if (this.armed) {
      const tool = this.armed;
      this.armed = null;
      this.refreshTools();
      if (c) return this.applyTool(tool, cell);
    }
    if (!c) return this.select(-1);
    if (c.k === 'gen') {
      this.select(cell);
      return this.tapGen(cell);
    }
    if (c.k === 'item' && isResource(c.chain) && this.view.selected === cell) {
      const r = g.collect(cell);
      if (!r.ok) {
        if (r.reason === 'max_reached') toast(this, t('shaadi.energyCap'));
        return;
      }
      this.act(r);
      this.select(-1);
      return;
    }
    if (c.k === 'wrap' || c.k === 'lock') this.view.nudge(cell);
    Sfx.play('tap', { volume: 0.4 });
    this.select(cell);
  }

  private tapGen(cell: number) {
    const g = game();
    const r = g.tapGenerator(cell, Date.now());
    if (r.ok) {
      this.act(r);
      return;
    }
    if (r.reason === 'no_energy') {
      Sfx.play('error', { volume: 0.5 });
      this.view.nudge(cell);
      this.openEnergy();
    } else if (r.reason === 'no_charges') {
      this.view.nudge(cell);
      const ch = (g.board.cells[cell] as { chain: ChainId }).chain;
      this.modalOpen(() =>
        genCoolPopup(this, ch, () => g.genInfo(cell, Date.now())?.readyIn ?? 0, {
          useClock: () => this.applyTool('clock', cell),
          buyClock: () => {
            const b = g.buyTool('clock');
            if (b.ok) {
              this.act(b);
              this.applyTool('clock', cell);
            }
          },
        }),
      );
    } else if (r.reason === 'board_full') {
      Sfx.play('error', { volume: 0.5 });
      toast(this, t('shaadi.boardFull'));
    }
  }

  private onDrag(from: number, to: number): GameEvent[] | null {
    this.touch();
    const r = game().drag(from, to);
    if (!r.ok) return null;
    this.afterEvents(r.events);
    const moved = r.events.find((e) => e.t === 'move' || e.t === 'swap' || e.t === 'merge');
    this.select(moved && moved.t !== 'swap' ? to : -1);
    if (moved?.t === 'swap') this.select(to);
    return r.events;
  }

  private onDropOut(from: number, x: number, y: number): GameEvent[] | null {
    const bag = this.tools.bag;
    if (Math.hypot(x - bag.x, y - bag.y) < 70) {
      const r = game().bagPut(from);
      if (!r.ok) {
        toast(this, r.reason === 'bag_full' ? t('shaadi.bagFull') : t('shaadi.bagNo'));
        return null;
      }
      this.afterEvents(r.events);
      this.time.delayedCall(320, () => {
        this.refreshTools();
        this.tweens.add({
          targets: bag,
          scale: { from: 1.2, to: 1 },
          duration: 260,
          ease: 'Back.Out',
        });
      });
      return r.events;
    }
    return null;
  }

  /** 逻辑操作的结果：播棋盘动画 + 资源飞行 */
  private act(r: { ok: true; events: GameEvent[] } | { ok: false; reason: string }) {
    if (!r.ok) {
      Sfx.play('error', { volume: 0.5 });
      return;
    }
    this.view.play(r.events.filter((e) => BOARD_EVENTS.has(e.t)) as BoardViewEvent[]);
    this.afterEvents(r.events);
  }

  /** 非棋盘事件：HUD、订单、升级、工具、礼物箱、任务 */
  private afterEvents(events: GameEvent[]) {
    markDirty();
    const W = this.scale.width;
    const lv = events.findIndex((e) => e.t === 'levelUp');
    const now = events.slice(0, lv < 0 ? events.length : lv);
    const later = lv < 0 ? [] : events.slice(lv);
    for (const e of now) {
      if (e.t === 'energy' && e.delta < 0) this.hud.sync(true, 'energy');
      else if (e.t === 'coins' && e.delta < 0) this.hud.sync(true, 'coins');
      else if (e.t === 'collect') {
        const p = this.view.world(e.cell);
        if (e.coins) flyRes(this, this.hud, 'coins', e.coins, p);
        if (e.energy) flyRes(this, this.hud, 'energy', e.energy, p);
      } else if (e.t === 'sell') flyRes(this, this.hud, 'coins', e.coins, this.view.world(e.cell));
      else if (e.t === 'quest' && e.progress >= e.target) {
        this.time.delayedCall(600, () => {
          Sfx.play('star', { volume: 0.6 });
          floatText(this, W / 2, this.orders.y + 120, `✔ ${t('shaadi.quests.done')}`, {
            size: 34,
            color: '#B8FF9C',
            depth: 905,
            hold: 700,
          });
        });
      }
    }
    const done = now.find((e) => e.t === 'orderDone') as
      Extract<GameEvent, { t: 'orderDone' }> | undefined;
    const newOrder = events.find((e) => e.t === 'orderNew') as
      Extract<GameEvent, { t: 'orderNew' }> | undefined;
    if (done) {
      const slot = done.slot;
      const p = this.orders.pos(slot);
      Sfx.play('deliver', { volume: 0.8 });
      this.time.delayedCall(420, () => {
        flyEvents(
          this,
          this.hud,
          now.filter((e) => e.t === 'stars' || e.t === 'coins' || e.t === 'xp'),
          p,
        );
      });
      this.orders.delivered(slot, () => {
        if (newOrder) this.orders.replace(slot, false);
        this.time.delayedCall(60, () => this.orders.refresh());
      });
    } else if (newOrder?.rerolled) {
      this.orders.replace(newOrder.slot, true);
    }
    if (now.some((e) => e.t === 'tool')) this.refreshTools();
    if (now.some((e) => e.t === 'inbox' || e.t === 'bagCap' || e.t === 'bagOut' || e.t === 'bagIn'))
      this.time.delayedCall(200, () => this.refreshTools());
    if (later.length) {
      const lu = later[0] as Extract<GameEvent, { t: 'levelUp' }>;
      this.time.delayedCall(done ? 1400 : 300, () => {
        this.modal++;
        levelUpPopup(this, lu.level, lu.gift, (p) => {
          this.modal--;
          flyEvents(this, this.hud, later, p, {
            toolTo: (tool) => {
              const b = this.tools[tool];
              return b ? { x: b.x, y: b.y } : null;
            },
            onTool: () => this.refreshTools(),
          });
          this.hud.sync(true, 'xp');
          this.refreshTools();
        });
      });
    }
    // 订单打勾 / 交付按钮
    this.time.delayedCall(done ? 0 : 120, () => this.orders.refresh());
    this.tutorial();
  }

  private onMerged(chain: ChainId, tier: number, cell: number) {
    const g = game();
    const key = `d_${chain}`;
    const p = this.view.world(cell);
    if ((g.flags[key] ?? 1) < tier) {
      g.flags[key] = tier;
      markDirty();
      // 第一次合出这一级：名字 + NEW
      this.time.delayedCall(120, () => {
        floatText(this, p.x, p.y - 50, `${t('shaadi.new')} ${itemName(chain, tier)}`, {
          size: 30,
          color: '#FFE27A',
          depth: 905,
          hold: 650,
        });
      });
    }
    const combo = this.view.comboCount + 1;
    if (combo >= 3)
      comboBanner(this, combo, {
        label: t('shaadi.combo'),
        y: this.view.bounds.y + 120,
        depth: 905,
      });
    this.orders.refresh();
    this.view.refresh();
  }

  // ───────── 订单 ─────────

  private deliver(slot: number) {
    this.touch();
    const r = game().deliver(slot);
    if (!r.ok) {
      toast(this, t('shaadi.notReady'));
      return;
    }
    this.select(-1);
    this.view.play(r.events.filter((e) => BOARD_EVENTS.has(e.t)) as BoardViewEvent[]);
    this.afterEvents(r.events);
  }

  private reroll(slot: number) {
    const g = game();
    const now = Date.now();
    const free = g.freeRerollIn(now);
    if (free <= 0) {
      const r = g.rerollOrder(slot, now);
      if (r.ok) {
        Sfx.play('swap', { volume: 0.7 });
        this.afterEvents(r.events);
      }
      return;
    }
    this.modalOpen(() => {
      const p = popup(this, 560, 440, t('shaadi.reroll.title'));
      const tx = ink(this, 0, -90, '', 28, '#1D2B53', 480);
      p.panel.add(this.add.image(0, -170, ATLAS, 'tool_swap').setScale(0.9));
      p.panel.add(tx);
      const upd = () =>
        tx.setText(t('shaadi.reroll.free', { t: clock(g.freeRerollIn(Date.now())) }));
      upd();
      const ev = this.time.addEvent({ delay: 1000, loop: true, callback: upd });
      p.panel.once(Phaser.GameObjects.Events.DESTROY, () => ev.remove());
      if (sunShown('reroll')) {
        p.panel.add(
          spendButton(
            this,
            0,
            30,
            'reroll',
            undefined,
            () => {
              void buySun(this, 'reroll', { slot }).then((events) => {
                if (!events) return;
                p.close();
                this.afterEvents(events);
              });
            },
            { text: t('shaadi.reroll.now'), width: 440, height: 92 },
          ),
        );
        p.panel.add(ink(this, 0, 92, t('shaadi.sunLeft', { n: sunLeft('reroll') }), 20, '#8a7090'));
      }
      return p;
    });
  }

  // ───────── 道具 ─────────

  private useTool(tool: Tool) {
    this.touch();
    const g = game();
    if (g.tools[tool] <= 0) {
      this.modalOpen(() =>
        toolShop(this, tool, {
          buyCoins: () => {
            if (tool === 'wand') return;
            const r = g.buyTool(tool);
            if (r.ok) {
              Sfx.play('coin', { volume: 0.6 });
              this.afterEvents(r.events);
            }
          },
          buySun: () => {
            void buySun(this, 'hint').then((ev) => {
              if (ev) {
                this.afterEvents(ev);
                floatText(this, this.tools.wand.x, this.tools.wand.y - 60, '+1', {
                  size: 34,
                  color: '#E7D2FF',
                  depth: 905,
                });
              }
            });
          },
        }),
      );
      return;
    }
    const sel = this.view.selected;
    if (sel >= 0 && g.board.cells[sel]) return this.applyTool(tool, sel);
    // 先拿起道具，再点格子
    this.armed = this.armed === tool ? null : tool;
    this.refreshTools();
    if (this.armed) toast(this, t(`shaadi.toolPick.${tool}`), 1400);
  }

  private applyTool(tool: Tool, cell: number) {
    const g = game();
    const r =
      tool === 'wand'
        ? g.useWand(cell)
        : tool === 'scissors'
          ? g.useScissors(cell)
          : g.useClock(cell, Date.now());
    if (!r.ok) {
      Sfx.play('error', { volume: 0.5 });
      this.view.nudge(cell);
      const why: Record<string, string> = {
        max_tier: 'shaadi.why.max',
        min_tier: 'shaadi.why.min',
        not_item: 'shaadi.why.item',
        not_gen: 'shaadi.why.gen',
        gen_full: 'shaadi.why.full',
        board_full: 'shaadi.boardFull',
      };
      toast(this, t(why[r.reason] ?? 'shaadi.why.item'));
      return;
    }
    const b = this.tools[tool];
    // 道具从按钮飞到格子
    const p = this.view.world(cell);
    const img = this.add.image(b.x, b.y, ATLAS, `tool_${tool}`).setDepth(900).setScale(0.6);
    this.tweens.add({
      targets: img,
      x: p.x,
      y: p.y,
      angle: tool === 'wand' ? -40 : 0,
      duration: 260,
      ease: 'Cubic.In',
      onComplete: () => {
        img.destroy();
        this.act(r);
        if (tool === 'clock') Sfx.play('energy', { volume: 0.7 });
        this.select(cell);
      },
    });
    this.refreshTools();
  }

  private claimInbox() {
    this.touch();
    const g = game();
    if (!g.inbox.length) return toast(this, t('shaadi.inboxEmpty'));
    const r = g.claimInbox(this.view.selected >= 0 ? this.view.selected : CENTER);
    if (!r.ok) return toast(this, t('shaadi.boardFull'));
    Sfx.play('unwrap', { volume: 0.6 });
    this.act(r);
  }

  private openBag() {
    this.touch();
    const g = game();
    this.modalOpen(() => {
      const cap = g.board.bagCap;
      const cols = 4;
      const rows = Math.ceil(Math.min(BAG_MAX, cap + 1) / cols);
      const H = 230 + rows * 124 + 40;
      const p = popup(this, 600, H, t('shaadi.bag.title'));
      p.panel.add(ink(this, 0, -H / 2 + 96, t('shaadi.bag.body'), 23, '#6a4a6e', 520));
      for (let i = 0; i < Math.min(BAG_MAX, cap + 1); i++) {
        const x = ((i % cols) - (cols - 1) / 2) * 124;
        const y = -H / 2 + 200 + Math.floor(i / cols) * 124;
        const slot = this.add.image(x, y, ATLAS, 'slot');
        p.panel.add(slot);
        const it = g.board.bag[i];
        if (i < cap && it) {
          const img = itemImage(this, x, y - 2, `${it.chain}_${it.tier}`, 96);
          img.setInteractive({ useHandCursor: true });
          img.on('pointerup', () => {
            const r = g.bagTake(i, this.view.selected >= 0 ? this.view.selected : CENTER);
            if (!r.ok) return toast(this, t('shaadi.boardFull'));
            p.close();
            this.act(r);
          });
          p.panel.add(img);
        } else if (i >= cap) {
          slot.setAlpha(0.6);
          const price = g.bagPrice();
          p.panel.add(label(this, x, y - 16, '+', { size: 46, color: '#FFFFFF' }));
          const tx = label(this, x, y + 26, num(price), {
            size: 20,
            color: '#FFE27A',
            strokeThickness: 4,
          });
          p.panel.add([
            tx,
            this.add.image(x - tx.width / 2 - 14, y + 26, ATLAS, 'ic_coin').setScale(0.26),
          ]);
          slot.setInteractive({ useHandCursor: true });
          slot.on('pointerup', () => {
            const r = g.buyBagSlot();
            if (!r.ok) return toast(this, t('shaadi.noCoins'));
            Sfx.play('unlock', { volume: 0.7 });
            p.close(() => this.openBag());
            this.afterEvents(r.events);
          });
        }
      }
      return p;
    });
  }

  private openEnergy() {
    const g = game();
    const bolts: number[] = [];
    g.board.cells.forEach((c, i) => c && c.k === 'item' && c.chain === 'bolt' && bolts.push(i));
    this.modalOpen(() =>
      energyPopup(this, {
        boltCells: bolts.length,
        done: (ev, from) => {
          flyEvents(this, this.hud, ev, from);
        },
        onBolts: () => {
          for (const i of bolts) {
            this.view.nudge(i);
            const p = this.view.world(i);
            ring(this, p.x, p.y, { color: 0x7fd1f2, from: 20, to: 90, ms: 600 });
          }
          if (bolts[0] !== undefined) this.select(bolts[0]);
          toast(this, t('shaadi.energy.tapBolt'));
        },
      }),
    );
  }

  /** 弹窗开着时不提示、不点按 */
  private modalOpen(open: () => unknown) {
    this.modal++;
    this.view.enabled = false;
    open();
    // 遮罩被点 / 关闭后恢复（popup 在关闭时销毁面板）
    const check = this.time.addEvent({
      delay: 150,
      loop: true,
      callback: () => {
        const anyPopup = this.children.list.some(
          (o) => (o as Phaser.GameObjects.Rectangle).depth === 1000 && o.type === 'Rectangle',
        );
        if (!anyPopup) {
          check.remove();
          this.modal = Math.max(0, this.modal - 1);
          if (!this.modal) this.view.enabled = true;
        }
      },
    });
  }

  private posOf(what: 'bag' | 'inbox' | 'order' | 'coins' | 'energy', slot?: number) {
    if (what === 'bag') return { x: this.tools.bag.x, y: this.tools.bag.y };
    if (what === 'inbox') return { x: this.tools.inbox.x, y: this.tools.inbox.y };
    if (what === 'order') return this.orders.pos(slot ?? 0);
    return this.hud.target(what);
  }

  private leave() {
    markDirty();
    goto(this, 'Menu');
  }

  // ───────── 每秒 ─────────

  private tick() {
    const g = game();
    const now = Date.now();
    const ev = g.tick(now);
    if (ev.length) {
      this.view.play(ev.filter((e) => BOARD_EVENTS.has(e.t)) as BoardViewEvent[]);
      if (ev.some((e) => e.t === 'energy')) this.hud.sync(true, 'energy');
      markDirty();
    }
    this.hud.tick(now);
    this.view.refresh();
    const free = g.freeRerollIn(now);
    this.orders.setRerollText(free > 0 ? clock(free) : t('shaadi.free'), free <= 0);
    void REROLL_FREE_MS;
    // 8 秒没操作：轻轻晃一对能合的
    if (!this.modal && this.time.now - this.lastAct > 8000 && game().flags.tut !== 1) {
      this.lastAct = this.time.now;
      const pair = g.hintPair();
      if (pair) this.view.wiggle(pair[0], pair[1]);
    }
    if (this.view.selected >= 0 && g.board.cells[this.view.selected]?.k === 'gen') {
      // 冷却文字跟着走
      this.showInfoQuiet(this.view.selected);
    }
  }

  private showInfoQuiet(cell: number) {
    const sub = this.info.list[3] as Phaser.GameObjects.Text | undefined;
    const g = game();
    const info = g.genInfo(cell, Date.now());
    const c = g.board.cells[cell];
    if (!sub || !info || !c || c.k !== 'gen') return;
    sub.setText(
      info.readyIn > 0
        ? t('shaadi.gen.cooling', { t: clock(info.readyIn) })
        : t('shaadi.info.gen', { n: info.charges, max: info.max, lv: c.level }),
    );
  }

  // ───────── 新手引导 ─────────

  private tutorial(): void {
    const g = game();
    const step = g.flags.tut ?? 0;
    const f = this.finger;
    if (!f) return;
    if (step >= 3) {
      if (step === 3 && g.stars >= g.currentTask().cost) {
        f.tap(48, 46, 'home');
        f.say(t('shaadi.tut.home'), 200);
      } else f.hide();
      return;
    }
    const sayY = this.view.bounds.y + this.view.bounds.h - 60;
    if (step <= 1 && g.stats.merges > 0) {
      g.flags.tut = 2;
      markDirty();
      return this.tutorial();
    }
    if (step <= 1) {
      // 有一对能合的花瓣：教合成
      const pair = g.hintPair();
      if (pair) {
        if (step === 0) {
          g.flags.tut = 1;
          markDirty();
        }
        f.drag(this.view.world(pair[0]), this.view.world(pair[1]), `drag${pair.join()}`);
        f.say(t('shaadi.tut.merge'), sayY);
        return;
      }
      const gen = g.board.generators().find((x) => x.gen.chain === 'phool');
      if (gen) {
        const p = this.view.world(gen.cell);
        f.tap(p.x, p.y, `gen${gen.cell}`);
        f.say(t('shaadi.tut.tap'), sayY);
      }
      return;
    }
    if (step === 2) {
      const slot = [0, 1, 2].find((s) => g.canDeliver(s));
      if (slot !== undefined) {
        const p = this.orders.pos(slot);
        f.tap(p.x, p.y + 74, `deliver${slot}`);
        f.say(t('shaadi.tut.deliver'), this.orders.y + 250);
      } else if (g.stats.delivered > 0) {
        g.flags.tut = 3;
        markDirty();
        f.hide();
        f.say(t('shaadi.tut.free'), this.orders.y + 250);
        this.time.delayedCall(3500, () => {
          if ((g.flags.tut ?? 0) === 3 && g.stars < g.currentTask().cost) f.hide();
        });
      } else {
        const pair = g.hintPair();
        if (pair) f.drag(this.view.world(pair[0]), this.view.world(pair[1]), `drag${pair.join()}`);
        else {
          const gen = g.board.generators()[0];
          if (gen) {
            const p = this.view.world(gen.cell);
            f.tap(p.x, p.y, `gen${gen.cell}`);
          }
        }
        f.say(t('shaadi.tut.order'), sayY);
      }
    }
  }
}

export { CELLS, CHAINS };
