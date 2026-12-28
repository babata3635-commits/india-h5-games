/**
 * Bazaar Jodi 对局：集市货物牌层层堆叠，点拿得到的牌进底部 7 格货槽，三张同类消除。
 *
 * 画面只“照着逻辑播动画”：每个操作调 Bazaar 的方法拿到事件列表（Ev[]），
 * 牌的目标位置永远由逻辑状态算出来（spotOf），动画只是把牌从当前位置送过去。
 * 消除时那三张牌要先飞到货槽、亮一下、聚拢再爆开，这段时间它们在逻辑里已经没了，
 * 画面用 pending 记着它们原来的位置（trayOrder），其余的牌等爆开后再让位。
 *
 * 布局（720 宽，高 1280–1664）：顶部 HUD → 关卡挂牌 → 地毯上的牌堆 → （篮子 / 推车）→ 货槽 → 道具栏。
 */
import Phaser from 'phaser';
import { burst, fadeIn, floatText, hitStop } from '../../../_kit/src/fx';
import {
  comboBanner,
  comboEdge,
  flash,
  flyTo,
  glowPulse,
  impact,
  isReducedMotion,
  loseFx,
  pressFx,
  punch,
  ring,
  shake,
  sparkleTrail,
  vignette,
} from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { startRace, type RaceCtl } from '../../../_kit/src/race';
import { bindPause } from '../../../_kit/src/scenes';
import { payEntry, priceOf, sdkReady, spend, spendError, canGet } from '../../../_kit/src/sdk';
import { loadProgress } from '../../../_kit/src/stageui';
import { loadJSON, saveJSON } from '../../../_kit/src/storage';
import { fmtBig, mixSeed } from '../../../_kit/src/td';
import { iconButton, itemTag, label, sunPill } from '../../../_kit/src/ui';
import { Sfx } from '../../../_kit/src/audio';
import { COMBO_WINDOW, TRAY_CAP, Bazaar, type BazaarSave, type Ev } from '../logic/board';
import { makeStage, refill, stageSeed, startEndless } from '../logic/stage';
import {
  FREE_UNDOS,
  PER_RUN,
  SUN_ITEM,
  freeCount,
  grantWelcome,
  starsFor,
  takeFree,
  type PaidTool,
  type Stockable,
  type Tool,
} from './items';
import { PANEL_DEPTH, showEnd, showGift, showRevive, showTeach, type TeachKind } from './panels';
import {
  ATLAS,
  HALF,
  LIFT,
  TileView,
  addAmbience,
  addBazaarBg,
  bgIndex,
  sfx,
  tapSfx,
} from './view';

/** 一个位置：坐标、缩放、层级。 */
interface Spot {
  x: number;
  y: number;
  s: number;
  d: number;
}

/** 已经在逻辑里消掉、画面上还没爆开的一组。 */
interface Pending {
  ids: number[];
  /** 消除前紧挨在这组前后的牌（画面按它们定位，-1 = 没有） */
  before: number;
  after: number;
  index: number;
  magnet: boolean;
}

/** 中途退出的存档（带账号前缀，见 storage.ts）。 */
interface RunSave {
  v: 1;
  stage: number;
  endless: boolean;
  attempt: number;
  uses: Record<Stockable, number>;
  undos: number;
  aids: number;
  revives: number;
  cart: boolean;
  game: BazaarSave;
}
const RUN_KEY = 'bazaar:run';
const TEACH_KEY = 'bazaar:teach';

/** 牌飞进货槽的时长。 */
const FLY_MS = 300;
/** 三消“预备”一拍（发光聚拢）。 */
const PREP_MS = 110;

const TOOL_FRAME: Record<Tool, string> = {
  magnet: 'b_magnet',
  shuffle: 'b_shuffle',
  out: 'b_out',
  undo: 'b_undo',
};

interface ToolButton {
  tool: Tool | 'revive';
  c: Phaser.GameObjects.Container;
  icon: Phaser.GameObjects.Image;
  off: Phaser.GameObjects.Image;
  badge: Phaser.GameObjects.Image;
  badgeTx: Phaser.GameObjects.Text;
  price: Phaser.GameObjects.Container;
  priceTx: Phaser.GameObjects.Text;
  enabled: boolean;
}

export class GameScene extends Phaser.Scene {
  g!: Bazaar;
  stageN = 1;
  endless = false;
  private party = false;
  private race: RaceCtl | null = null;
  private attempt = 1;
  private fresh = false;
  private restored = false;

  readonly views = new Map<number, TileView>();
  private oy = 0;
  private bs = 0.6;
  private bx = 0;
  private by = 0;
  private bandOn = false;
  private bandIn = true;
  private bandS = 0.6;
  private bandBottom = 0;
  private cart = false;
  private trayTop = 0;
  private barY = 0;

  private pending: Pending[] = [];
  private flights = 0;
  private ended = false;
  /** 弹窗开着、开局动画中：不接受点牌 */
  private locked = true;
  private queued: Tool | null = null;

  private uses: Record<Stockable, number> = { magnet: 0, shuffle: 0, out: 0, revive: 0 };
  private undos = FREE_UNDOS;
  /** 用过几次道具（复活算 2 次），决定星级 */
  private aids = 0;
  private revives = 0;

  // HUD
  private scoreTx!: Phaser.GameObjects.Text;
  private scoreShown = 0;
  private coinIcon!: Phaser.GameObjects.Image;
  private starIcons: Phaser.GameObjects.Image[] = [];
  private starsShown = 3;
  private leftTx!: Phaser.GameObjects.Text;
  private signTx!: Phaser.GameObjects.Text;
  private bestTx: Phaser.GameObjects.Text | null = null;
  private tray!: Phaser.GameObjects.Image;
  private warn!: Phaser.GameObjects.Image;
  private warnSlot!: Phaser.GameObjects.Image;
  private warnOn = false;
  private buttons: ToolButton[] = [];
  private edge!: ReturnType<typeof comboEdge>;
  private basketArt: Phaser.GameObjects.GameObject[] = [];
  private basketBadges: { img: Phaser.GameObjects.Image; tx: Phaser.GameObjects.Text }[] = [];
  private cartImg: Phaser.GameObjects.Image | null = null;
  private magnetIcon: Phaser.GameObjects.Image | null = null;
  private tutorial: (() => void) | null = null;

  constructor() {
    super('Game');
  }

  init(data: { stage?: number; endless?: boolean; party?: boolean; fresh?: boolean }) {
    this.party = !!data.party;
    this.race = null;
    this.endless = !!data.endless || this.party;
    this.stageN = Math.max(1, Math.floor(data.stage ?? 1));
    this.fresh = !!data.fresh;
    const k = `bazaar:try:${this.endless ? 'e' : this.stageN}`;
    this.attempt = (Number(sessionStorage.getItem(k)) || 0) + 1;
    sessionStorage.setItem(k, String(this.attempt));
    this.views.clear();
    this.pending = [];
    this.flights = 0;
    this.ended = false;
    this.locked = true;
    this.queued = null;
    this.uses = { magnet: 0, shuffle: 0, out: 0, revive: 0 };
    this.undos = FREE_UNDOS;
    this.aids = 0;
    this.revives = 0;
    this.cart = false;
    this.restored = false;
    this.buttons = [];
    this.starIcons = [];
    this.starsShown = 3;
    this.basketArt = [];
    this.basketBadges = [];
    this.cartImg = null;
    this.magnetIcon = null;
    this.tutorial = null;
    this.bestTx = null;
    this.warnOn = false;
  }

  create() {
    if (!this.party) payEntry(this, { level: this.stageN });
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    if (this.party) this.race = startRace(this, { onStop: () => this.stopForRace() });
    this.g = this.makeGame();

    const st = this.g.stage;
    const bg = this.endless ? bgIndex(st.theme, false) : bgIndex(st.theme, st.boss);
    this.oy = addBazaarBg(this, `bg_bazaar_${bg}`).oy;
    addAmbience(this, bg, this.oy);
    vignette(this, { strength: 0.2 });
    this.edge = comboEdge(this, 0);

    // 货槽和道具栏贴底；长屏时篮子/推车那一条放在地毯和货槽之间
    this.trayTop = H - 270;
    this.barY = H - 64;
    const gap = this.trayTop - (this.oy + 1006);
    this.bandIn = gap < 170;
    this.bandS = this.bandIn ? 0.7 : Math.min(0.8, (gap - 14) / 250);
    this.bandBottom = this.bandIn ? this.oy + 976 : this.trayTop - 6;

    this.buildHud();
    this.buildTray();
    this.buildBar();
    this.layoutBoard();
    this.buildBand();
    for (const tile of this.g.tiles) if (tile.where !== 'gone') this.makeView(tile.id);
    this.dealIn(
      this.g.tiles.filter((x) => x.where !== 'gone').map((x) => x.id),
      () => {
        this.locked = false;
        this.syncInteract();
        this.afterIntro();
      },
    );
    this.refreshHud(true);
    this.refreshItems();
    this.updateWarn(true);
    (window as unknown as { __bazaar?: GameScene }).__bazaar = this;
    void W;
  }

  // ───────────────────────── 开局

  private makeGame(): Bazaar {
    if (this.race) {
      return startEndless(mixSeed(this.race.seed & 0xffffff, 0xba2a));
    }
    const run = this.fresh ? null : loadJSON<RunSave | null>(RUN_KEY, null);
    if (
      run &&
      run.v === 1 &&
      run.endless === this.endless &&
      (this.endless || run.stage === this.stageN) &&
      run.game?.state !== 'won'
    ) {
      try {
        const seed = run.game.stage.endless?.seed;
        const g = Bazaar.restore(
          run.game,
          seed !== undefined ? { refill: (w) => refill(seed, w) } : {},
        );
        this.uses = { ...this.uses, ...run.uses };
        this.undos = run.undos;
        this.aids = run.aids;
        this.revives = run.revives;
        this.cart = run.cart || g.thelaTiles().length > 0;
        this.restored = true;
        return g;
      } catch (e) {
        console.warn('[bazaar] bad run save', e);
      }
    }
    if (this.endless) return startEndless(mixSeed(Date.now() & 0xffffff, this.attempt));
    return new Bazaar(makeStage(this.stageN), { seed: stageSeed(this.stageN, this.attempt) });
  }

  private afterIntro() {
    if (this.g.state === 'lost') {
      // 上次停在失败那一刻（复活面板前退出）
      this.ended = true;
      this.time.delayedCall(200, () => this.onLose());
      return;
    }
    const steps: ((next: () => void) => void)[] = [];
    if (this.restored) this.say(t('bazaar.continue'));
    if (!this.race && grantWelcome())
      steps.push((next) =>
        showGift(
          this,
          t('bazaar.gift.title'),
          t('bazaar.gift.body'),
          ['magnet', 'shuffle', 'out', 'revive'],
          () => {
            this.refreshItems();
            next();
          },
        ),
      );
    for (const kind of this.teachKinds())
      steps.push((next) => showTeach(this, kind, this.sampleKind(), next));
    const run = (i: number) => {
      if (i >= steps.length) {
        this.locked = false;
        this.syncInteract();
        if (!this.endless && this.stageN === 1 && this.g.groups === 0) this.showTutorial();
        return;
      }
      this.locked = true;
      this.syncInteract();
      steps[i]!(() => run(i + 1));
    };
    run(0);
  }

  /** 这一局里第一次遇到的特殊牌（看过的记在本地）。 */
  private teachKinds(): TeachKind[] {
    if (this.race) return [];
    const seen = loadJSON<Record<string, boolean>>(TEACH_KEY, {});
    const has: Record<TeachKind, boolean> = {
      hidden: this.g.tiles.some((x) => x.hidden && x.where === 'board'),
      gold: this.g.tiles.some((x) => x.gold && x.where !== 'gone'),
      tokri: this.g.tiles.some((x) => x.where === 'tokri'),
      ice: this.g.tiles.some((x) => x.ice && x.where === 'board'),
      lock: this.g.tiles.some((x) => x.lock > 0 && x.where === 'board'),
    };
    const out = (['hidden', 'gold', 'tokri', 'ice', 'lock'] as TeachKind[]).filter(
      (k) => has[k] && !seen[k],
    );
    for (const k of out) seen[k] = true;
    if (out.length) saveJSON(TEACH_KEY, seen);
    return out;
  }

  private sampleKind() {
    const free = this.g.freeTiles();
    return this.g.kindId(free[0] ?? this.g.tiles.find((x) => x.where !== 'gone')?.id ?? 0);
  }

  /** 第 1 关：三块同类的牌发光 + 箭头 + 一句提示，消掉第一组后收起。 */
  private showTutorial() {
    const free = this.g.freeTiles();
    const by = new Map<number, number[]>();
    for (const id of free) {
      const k = this.g.tile(id).kind;
      by.set(k, [...(by.get(k) ?? []), id]);
    }
    const ids = [...by.values()].find((l) => l.length >= 3)?.slice(0, 3);
    if (!ids) return;
    const stops = ids.map((id) => glowPulse(this.views.get(id)!, { color: 0xffe14d, alpha: 0.9 }));
    const first = this.views.get(ids[0]!)!;
    const arrow = this.add
      .image(first.x, first.y - 70 * this.bs - 30, 'fx-arrow')
      .setDepth(960)
      .setScale(0.5)
      .setAngle(180);
    this.tweens.add({
      targets: arrow,
      y: arrow.y - 18,
      duration: 420,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    const tip = label(this, this.scale.width / 2, this.trayTop - 72, t('bazaar.tutorial'), {
      size: 32,
      color: '#FFF4DC',
      wrap: 620,
    }).setDepth(960);
    this.tweens.add({
      targets: tip,
      scale: 1.05,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    this.tutorial = () => {
      stops.forEach((s) => s());
      arrow.destroy();
      this.tweens.add({ targets: tip, alpha: 0, duration: 250, onComplete: () => tip.destroy() });
      this.tutorial = null;
    };
  }

  // ───────────────────────── 布局

  /** 按棋盘上实际的牌算缩放和原点（开局、补波、复活放回、推车第一次出现时）。 */
  private layoutBoard() {
    const ts = this.g.tiles.filter((x) => x.where === 'board');
    this.bandOn =
      this.g.tiles.some((x) => x.where === 'tokri') || this.cart || this.g.stage.baskets > 0;
    const x0 = 62;
    const x1 = this.scale.width - 62;
    const y0 = this.oy + 270;
    const y1 = this.bandOn && this.bandIn ? this.bandBottom - 170 : this.oy + 972;
    if (!ts.length) return;
    let minX = 99;
    let maxX = -99;
    let minY = 99;
    let maxY = -99;
    let maxZ = 0;
    for (const p of ts) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x + 2);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y + 2);
      maxZ = Math.max(maxZ, p.z);
    }
    const spanW = (maxX - minX) * HALF;
    const spanH = (maxY - minY) * HALF + maxZ * LIFT + 12;
    this.bs = Math.min(0.8, (x1 - x0) / spanW, (y1 - y0) / spanH);
    const s = this.bs;
    this.bx = (x0 + x1) / 2 - ((minX + maxX) / 2) * HALF * s;
    this.by = (y0 + y1) / 2 - ((minY + maxY) / 2) * HALF * s - ((12 - maxZ * LIFT) * s) / 2;
  }

  private boardSpot(id: number): Spot {
    const p = this.g.tile(id);
    const s = this.bs;
    return {
      x: this.bx + (p.x + 1) * HALF * s,
      y: this.by + (p.y + 1) * HALF * s - p.z * LIFT * s,
      s,
      d: 100 + p.z * 20 + p.y * 0.5 + p.x * 0.01,
    };
  }

  /** 篮子 b 的中心 x。 */
  private basketX(b: number) {
    const n = Math.max(1, this.g.stage.baskets);
    if (n === 1) return 128;
    return b === 0 ? 128 : this.scale.width - 128;
  }

  private basketSpot(id: number): Spot {
    const p = this.g.tile(id);
    const stack = this.g.basketTiles(p.basket);
    const k = stack.indexOf(id);
    const j = Math.max(0, k - Math.max(0, stack.length - 4));
    const s = this.bandS;
    return {
      x: this.basketX(p.basket),
      y: this.bandBottom - 150 * s + (82 - 8 * j) * s,
      s: 0.7 * s,
      d: 501 + j,
    };
  }

  private thelaSpot(slot: number): Spot {
    const s = this.bandS;
    const col = slot % 3;
    const row = Math.floor(slot / 3);
    const left = this.scale.width / 2 - 190 * s;
    const top = this.bandBottom - 210 * s;
    return {
      x: left + [74, 170, 266][col]! * s + row * 12 * s,
      y: top + (26 - row * 50) * s,
      s: 0.8 * s,
      d: row ? 605 : 610,
    };
  }

  private traySpot(i: number): Spot {
    return { x: 10 + 62.2 + 96 * Math.min(i, 6), y: this.trayTop + 67.7, s: 0.72, d: 2100 + i };
  }

  /** 吸铁石凑的那组：牌堆中间，吸铁石正下方。 */
  private magnetSpot(id: number): Spot {
    const p = this.pending.find((q) => q.magnet && q.ids.includes(id));
    const i = p ? p.ids.indexOf(id) : 1;
    return { x: this.scale.width / 2 + (i - 1) * 84, y: this.oy + 620, s: 0.78, d: 3000 + i };
  }

  /** 货槽里的显示顺序：逻辑里的货槽 + 还没爆开的组插回原位。 */
  private trayOrder() {
    const order = this.g.tray.slice();
    for (const p of this.pending) {
      if (p.magnet) continue;
      let at = p.after >= 0 ? order.indexOf(p.after) : -1;
      if (at < 0 && p.before >= 0) {
        const b = order.indexOf(p.before);
        if (b >= 0) at = b + 1;
      }
      if (at < 0) at = Math.min(p.index, order.length);
      order.splice(at, 0, ...p.ids);
    }
    return order;
  }

  /** 这块牌现在该在哪儿（由逻辑状态决定）。 */
  private spotOf(id: number, order = this.trayOrder()): Spot {
    const i = order.indexOf(id);
    if (i >= 0) return this.traySpot(i);
    if (this.pending.some((p) => p.magnet && p.ids.includes(id))) return this.magnetSpot(id);
    const p = this.g.tile(id);
    if (p.where === 'board') return this.boardSpot(id);
    if (p.where === 'tokri') return this.basketSpot(id);
    if (p.where === 'thela') return this.thelaSpot(p.slot);
    // 已经没了（不该用到）：原地
    const v = this.views.get(id);
    return { x: v?.x ?? 0, y: v?.y ?? 0, s: v?.scaleX ?? 1, d: v?.depth ?? 0 };
  }

  // ───────────────────────── 牌

  private makeView(id: number) {
    const v = new TileView(this, id);
    const p = this.g.tile(id);
    v.setGold(p.gold);
    this.views.set(id, v);
    this.paint(id);
    const sp = this.spotOf(id);
    v.setPosition(sp.x, sp.y).setScale(sp.s).setDepth(sp.d);
    v.setInteractive();
    v.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => this.nope(id));
    return v;
  }

  /** 按逻辑状态（不带动画）画一块牌的外观。 */
  private paint(id: number) {
    const v = this.views.get(id);
    if (!v) return;
    const p = this.g.tile(id);
    v.setFace(this.g.faceUp(id) ? this.g.kindId(id) : null);
    v.setIce(p.ice ? 'ice' : v.iced && p.where === 'board' ? 'crack' : 'none');
    v.setLock(p.where === 'board' ? p.lock : 0);
    const onBoard = p.where === 'board';
    v.setCovered(onBoard && this.g.coverOf(id) > 0);
    v.shadow.setAlpha(onBoard ? Math.min(0.95, 0.5 + p.z * 0.07) : 0.55);
    v.shadow.setScale(onBoard ? 1 + Math.min(0.12, p.z * 0.015) : 1);
    // 篮子里压在底下看不见的几张
    if (p.where === 'tokri') {
      const stack = this.g.basketTiles(p.basket);
      v.setAlpha(stack.indexOf(id) >= stack.length - 4 ? 1 : 0);
    } else v.setAlpha(1);
  }

  /** 能拿的牌挂上 pressFx，其余的摘掉。 */
  private syncInteract() {
    const live = !this.locked && !this.ended;
    for (const [id, v] of this.views) {
      const ok = live && this.g.canTake(id) && !this.pending.some((p) => p.ids.includes(id));
      if (ok && !v.unpress) v.unpress = pressFx2(v, () => this.tap(id));
      else if (!ok && v.unpress) {
        v.unpress();
        v.unpress = null;
      }
    }
  }

  /** 点了拿不到的牌：轻轻晃一下（锁着的晃锁）。 */
  private nope(id: number) {
    if (this.locked || this.ended || this.g.canTake(id)) return;
    const p = this.g.tile(id);
    if (p.where === 'gone' || p.where === 'tray') return;
    const v = this.views.get(id)!;
    if (v.moving) return;
    const lock = v.lock;
    if (lock && this.g.isFree(id)) {
      this.tweens.add({
        targets: lock.img,
        angle: { from: -14, to: 14 },
        duration: 70,
        yoyo: true,
        repeat: 2,
        onComplete: () => lock.img.setAngle(0),
      });
      sfx('tap_2', { semi: -5, volume: 0.5 });
      this.say(t('bazaar.lockTip', { n: num(p.lock) }));
      return;
    }
    const x0 = v.x;
    this.tweens.add({
      targets: v,
      x: x0 + 4,
      duration: 50,
      yoyo: true,
      repeat: 1,
      onComplete: () => v.setX(x0),
    });
    sfx('tap_1', { semi: -7, volume: 0.35 });
  }

  /** 把牌送到它该在的位置。arc>0 走弧线；目标每帧重算（中途货槽变了也能对上）。 */
  private send(id: number, ms: number, arc = 0, ease = 'Cubic.InOut', onDone?: () => void) {
    const v = this.views.get(id);
    if (!v) return;
    // 先记下当前位置再停掉旧动画（旧动画被打断时不跳到终点）
    const from = { x: v.x, y: v.y, s: v.scaleX };
    v.moving?.stop();
    this.tweens.killTweensOf(v);
    v.setAngle(0);
    const st = { t: 0 };
    if (arc) v.setDepth(3000 + this.flights);
    this.flights++;
    let done = false;
    const finish = (snap: boolean) => {
      if (done) return;
      done = true;
      this.flights--;
      v.moving = null;
      if (snap && v.active) {
        const to = this.spotOf(id);
        v.setPosition(to.x, to.y).setScale(to.s).setDepth(to.d).setAngle(0);
        onDone?.();
      }
      this.runQueued();
    };
    v.moving = this.tweens.add({
      targets: st,
      t: 1,
      duration: ms,
      ease,
      onUpdate: () => {
        const to = this.spotOf(id);
        const k = st.t;
        if (arc) {
          const cx = (from.x + to.x) / 2;
          const cy = Math.min(from.y, to.y) - arc;
          const a = (1 - k) * (1 - k);
          const b = 2 * (1 - k) * k;
          const c = k * k;
          v.setPosition(a * from.x + b * cx + c * to.x, a * from.y + b * cy + c * to.y);
          v.setAngle(Math.sin(k * Math.PI) * (to.x > from.x ? 8 : -8));
        } else {
          v.setPosition(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k);
          if (!arc) v.setDepth(Math.max(v.depth, to.d));
        }
        v.setScale(from.s + (to.s - from.s) * k);
      },
      onComplete: () => finish(true),
      onStop: () => finish(false),
    });
  }

  /** 货槽里的牌各就各位（不在飞的那些滑过去）。 */
  private layoutTray() {
    const order = this.trayOrder();
    order.forEach((id, i) => {
      const v = this.views.get(id);
      if (!v || v.moving) return;
      const to = this.traySpot(i);
      if (Math.abs(v.x - to.x) < 1 && Math.abs(v.y - to.y) < 1) {
        v.setDepth(to.d);
        return;
      }
      this.send(id, 180, 0, 'Cubic.Out');
    });
  }

  /** 开局 / 补波：牌一层层落下来。 */
  private dealIn(ids: number[], done?: () => void) {
    const still = isReducedMotion();
    const sorted = ids.slice().sort((a, b) => {
      const p = this.g.tile(a);
      const q = this.g.tile(b);
      return p.z - q.z || p.y - q.y || p.x - q.x;
    });
    const step = Math.min(14, 900 / Math.max(1, sorted.length));
    sorted.forEach((id, i) => {
      const v = this.views.get(id);
      if (!v) return;
      const to = this.spotOf(id);
      if (still) return;
      const alpha = v.alpha;
      v.setPosition(to.x, to.y - 70)
        .setScale(to.s * 0.6)
        .setAlpha(0);
      this.tweens.add({
        targets: v,
        y: to.y,
        scale: to.s,
        alpha,
        delay: 120 + i * step,
        duration: 320,
        ease: 'Back.Out',
        onStart: () => {
          if (i % 6 === 0) sfx('slot', { volume: 0.18, semi: (i % 24) / 3 });
        },
      });
    });
    this.time.delayedCall(still ? 50 : 120 + sorted.length * step + 360, () => done?.());
  }

  // ───────────────────────── 篮子、推车

  private buildBand() {
    for (const o of this.basketArt) o.destroy();
    this.basketArt = [];
    this.basketBadges = [];
    const s = this.bandS;
    const n = this.g.stage.baskets;
    for (let b = 0; b < n; b++) {
      const x = this.basketX(b);
      const top = this.bandBottom - 150 * s;
      const back = this.add
        .image(x, top, ATLAS, 'tokri_back')
        .setOrigin(0.5, 0)
        .setScale(s)
        .setDepth(500);
      const front = this.add
        .image(x, top, ATLAS, 'tokri')
        .setOrigin(0.5, 0)
        .setScale(s)
        .setDepth(515);
      const img = this.add
        .image(x - 90 * s + 140 * s, top + 90 * s, ATLAS, 'tokri_badge')
        .setScale(s * 1.05)
        .setDepth(516);
      const tx = label(this, img.x, img.y - 2, '', {
        size: Math.round((30 * s) / 0.6),
        color: '#FFF4DC',
      }).setDepth(517);
      this.basketArt.push(back, front, img, tx);
      this.basketBadges.push({ img, tx });
    }
    if (this.cart) this.showCart(false);
    this.refreshBaskets();
  }

  private refreshBaskets() {
    this.basketBadges.forEach((bb, b) => {
      const left = this.g.basketLeft(b);
      bb.tx.setText(String(left));
      bb.img.setVisible(left > 0);
      bb.tx.setVisible(left > 0);
    });
  }

  /** 推车第一次出现：地毯里放不下就先把牌堆缩一缩。 */
  private showCart(animate: boolean) {
    this.cart = true;
    if (this.cartImg) return;
    const s = this.bandS;
    const needRefit = this.bandIn && !this.bandOn;
    const img = this.add
      .image(this.scale.width / 2, this.bandBottom, ATLAS, 'thela')
      .setOrigin(0.5, 1)
      .setScale(s)
      .setDepth(600);
    // 推车上 3 张牌的位置往上挪了 84px 的底边：图的原点在底边，牌按 thelaSpot 放
    this.cartImg = img;
    if (animate) {
      img.setX(-200);
      this.tweens.add({ targets: img, x: this.scale.width / 2, duration: 420, ease: 'Cubic.Out' });
      sfx('out', { volume: 0.5, semi: -3 });
    }
    if (needRefit) {
      this.layoutBoard();
      for (const tile of this.g.tiles)
        if (tile.where === 'board') this.send(tile.id, 360, 0, 'Cubic.InOut');
    }
  }

  // ───────────────────────── HUD

  private buildHud() {
    const { width: W } = this.scale;
    const D = 950;
    if (!this.race) {
      const open = bindPause(this, {
        home: 'Menu',
        restart: () =>
          this.scene.restart(
            this.endless ? { endless: true, fresh: true } : { stage: this.stageN, fresh: true },
          ),
      });
      iconButton(
        this,
        52,
        58,
        'btn_pause',
        () => {
          this.saveRun();
          open();
        },
        72,
      ).setDepth(D);
      sunPill(this, W - 236, 58);
      // 分数胶囊
      const g = this.add.graphics().setDepth(D);
      g.fillStyle(0x1d2b53, 0.62).fillRoundedRect(96, 32, 214, 54, 27);
      g.lineStyle(3, 0xffc93c, 0.8).strokeRoundedRect(96, 32, 214, 54, 27);
      this.coinIcon = this.add.image(122, 59, ATLAS, 'coin').setScale(0.62).setDepth(D);
      this.scoreTx = label(this, 152, 58, '0', { size: 32, color: '#FFF4DC' })
        .setOrigin(0, 0.5)
        .setDepth(D);
      if (!this.endless) {
        for (let i = 0; i < 3; i++)
          this.starIcons.push(
            this.add
              .image(130 + i * 36, 108, ATLAS, 'star')
              .setScale(0.36)
              .setDepth(D),
          );
      } else {
        this.bestTx = label(this, 104, 108, '', { size: 24, color: '#FFE14D' })
          .setOrigin(0, 0.5)
          .setDepth(D);
      }
      // 剩余牌数
      this.add
        .image(W - 200, 110, ATLAS, 'tile')
        .setScale(0.24)
        .setDepth(D);
      this.leftTx = label(this, W - 180, 108, '', { size: 26, color: '#FFF4DC' })
        .setOrigin(0, 0.5)
        .setDepth(D);
    } else {
      this.coinIcon = this.add.image(-100, -100, ATLAS, 'coin');
      this.scoreTx = label(this, -100, -100, '', { size: 10 });
      this.leftTx = label(this, -100, -100, '', { size: 10 });
    }
    // 关卡挂牌（大关用 boss_sign）
    const boss = !this.endless && this.g.stage.boss;
    const sy = this.oy + (boss ? 172 : 190);
    const sign = this.add
      .image(W / 2, sy, ATLAS, boss ? 'boss_sign' : 'sign')
      .setScale(boss ? 0.64 : 0.76)
      .setDepth(D - 1);
    const text = this.endless
      ? t('bazaar.waveN', { n: num(this.g.wave + 1) })
      : t('td.stage', { n: num(this.stageN) });
    this.signTx = label(this, W / 2, sy + (boss ? 21 : 0), text, {
      size: boss ? 44 : 40,
      color: '#FFF4DC',
      maxWidth: boss ? 280 : 280,
    }).setDepth(D);
    if (this.endless)
      label(this, W / 2, sy - 52, t('bazaar.rush'), { size: 24, color: '#FFE14D' }).setDepth(D);
    // 挂牌轻轻晃
    if (!isReducedMotion())
      this.tweens.add({
        targets: [sign, this.signTx],
        angle: { from: -1.2, to: 1.2 },
        duration: 2200,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
  }

  private refreshHud(instant = false) {
    const score = this.g.score;
    if (instant) {
      this.scoreShown = score;
      this.scoreTx.setText(fmtBig(score));
    } else if (score !== this.scoreShown) {
      const from = this.scoreShown;
      this.scoreShown = score;
      this.tweens.addCounter({
        from,
        to: score,
        duration: 420,
        ease: 'Cubic.Out',
        onUpdate: (tw) => this.scoreTx.setText(fmtBig(Math.round(tw.getValue() ?? score))),
      });
      punch(this.scoreTx, 0.18);
    }
    this.leftTx.setText(num(this.g.left));
    this.race?.report(score);
    if (this.bestTx)
      this.bestTx.setText(
        `${t('common.best')}: ${fmtBig(Math.max(loadProgress('bazaar').best, score))}`,
      );
    // 星级：用了道具掉星
    const stars = starsFor(this.aids);
    if (stars < this.starsShown) {
      for (let i = stars; i < this.starsShown; i++) {
        const img = this.starIcons[i];
        if (!img) continue;
        this.tweens.add({
          targets: img,
          scale: 0.5,
          duration: 120,
          yoyo: true,
          onComplete: () => img.setFrame('star_empty').setScale(0.36),
        });
      }
    }
    this.starsShown = stars;
    if (this.endless) this.signTx.setText(t('bazaar.waveN', { n: num(this.g.wave + 1) }));
  }

  // ───────────────────────── 货槽、道具栏

  private buildTray() {
    const x = 10;
    this.tray = this.add.image(x, this.trayTop, ATLAS, 'tray').setOrigin(0).setDepth(1900);
    // 警示光框盖在货槽上面（中间是空的），最后一格再垫一层红光
    this.warn = this.add
      .image(x - 20, this.trayTop - 20, ATLAS, 'tray_warn')
      .setOrigin(0)
      .setDepth(2095)
      .setAlpha(0);
    const last = this.traySpot(6);
    this.warnSlot = this.add
      .image(last.x - 2, last.y + 4, ATLAS, 'tray_slot')
      .setTint(0xff5a3c)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(2096)
      .setAlpha(0);
  }

  private updateWarn(silent = false) {
    const on = this.g.tray.length >= TRAY_CAP - 1 && this.g.state === 'play';
    if (on === this.warnOn) return;
    this.warnOn = on;
    this.tweens.killTweensOf([this.warn, this.warnSlot]);
    if (on) {
      if (!silent) sfx('warn', { volume: 0.7 });
      this.warn.setAlpha(0.5);
      this.warnSlot.setAlpha(0.15);
      this.tweens.add({
        targets: this.warn,
        alpha: 1,
        duration: 420,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
      this.tweens.add({
        targets: this.warnSlot,
        alpha: 0.55,
        duration: 420,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    } else this.tweens.add({ targets: [this.warn, this.warnSlot], alpha: 0, duration: 250 });
  }

  private buildBar() {
    const { width: W } = this.scale;
    if (this.race) {
      label(this, W / 2, this.barY, t('bazaar.raceTip'), {
        size: 28,
        color: '#FFF4DC',
        wrap: W - 80,
      }).setDepth(950);
      return;
    }
    const tools: (Tool | 'revive')[] = ['magnet', 'shuffle', 'out', 'undo', 'revive'];
    tools.forEach((tool, i) => {
      const x = W / 2 + (i - 2) * 138;
      const c = this.add.container(x, this.barY).setDepth(1950);
      const frame = tool === 'revive' ? 'b_revive' : TOOL_FRAME[tool];
      const off = this.add.image(0, 0, ATLAS, 'b_disabled').setVisible(false);
      const icon = this.add.image(0, 0, ATLAS, frame);
      const badge = this.add.image(38, 36, ATLAS, 'b_lock_badge').setScale(0.95);
      const badgeTx = label(this, 38, 34, '', { size: 24, color: '#5B2A0E', stroke: false });
      const price = this.add.container(0, 58);
      const pg = this.add.graphics();
      pg.fillStyle(0x1d2b53, 0.78).fillRoundedRect(-52, -15, 104, 30, 15);
      const sun = this.add.image(-34, 0, 'ui', 'sun_mark').setScale(0.22);
      const priceTx = label(this, -20, 0, '', {
        size: 20,
        color: '#FFE14D',
        strokeThickness: 0,
        stroke: false,
      }).setOrigin(0, 0.5);
      price.add([pg, sun, priceTx]);
      c.add([off, icon, badge, badgeTx, price]);
      c.setScale(0.86).setSize(120, 120);
      const b: ToolButton = { tool, c, icon, off, badge, badgeTx, price, priceTx, enabled: true };
      this.buttons.push(b);
      // 闲置时轻轻呼吸，错开相位
      if (!isReducedMotion())
        this.tweens.add({
          targets: icon,
          scale: 1.03,
          duration: 1300 + i * 170,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
          delay: i * 230,
        });
      pressFx2(c, () => this.onTool(b), 0.88);
    });
  }

  /** 每个道具按钮：能不能用、角标（免费次数 / 剩余撤回）、价格。 */
  private refreshItems() {
    for (const b of this.buttons) {
      let enabled = !this.ended;
      let badge: string | null = null;
      let plus = false;
      let price: string | null = null;
      if (b.tool === 'undo') {
        enabled &&= this.undos > 0 && this.g.canUndo();
        badge = String(this.undos);
      } else {
        const k = b.tool as Stockable;
        const free = freeCount(k);
        if (free > 0) badge = String(free);
        else if (itemTag(SUN_ITEM[k])?.kind === 'ad') price = `▶ ${t('spend.ad')}`;
        else if (sdkReady()) {
          const p = priceOf(SUN_ITEM[k], k === 'revive' ? this.revives + 1 : undefined);
          if (p !== undefined) price = p >= 1000 ? `${+(p / 1000).toFixed(1)}K` : String(p);
          else plus = true;
        } else plus = true;
        if (b.tool !== 'revive') {
          enabled &&= this.blockReason(b.tool) === null;
          enabled &&= this.uses[k] < PER_RUN[k];
          enabled &&= free > 0 || !sdkReady() || canGet(SUN_ITEM[k]);
        }
      }
      b.enabled = enabled || b.tool === 'revive';
      const grey = !enabled && b.tool !== 'revive';
      b.off.setVisible(grey);
      b.icon.setAlpha(grey ? 0.45 : 1).setScale(grey ? 0.84 : 1);
      if (grey) b.icon.setTint(0xb8bdd2);
      else b.icon.clearTint();
      b.badge.setFrame(plus ? 'b_plus_badge' : 'b_lock_badge').setVisible(badge !== null || plus);
      b.badgeTx.setText(badge ?? '').setVisible(badge !== null);
      b.price.setVisible(price !== null && badge === null);
      if (price) b.priceTx.setText(price);
    }
  }

  /** 道具现在为什么用不了（null = 能用）。 */
  private blockReason(tool: Tool): string | null {
    const g = this.g;
    if (g.state !== 'play') return t('bazaar.why.over');
    if (tool === 'undo') {
      if (this.undos <= 0) return t('bazaar.why.noUndos');
      return g.canUndo() ? null : t('bazaar.why.undo');
    }
    if (tool === 'magnet') return g.canMagnet() ? null : t('bazaar.why.magnet');
    if (tool === 'shuffle') return g.canShuffle() ? null : t('bazaar.why.shuffle');
    if (!g.tray.length) return t('bazaar.why.trayEmpty');
    return g.canMoveOut() ? null : t('bazaar.why.cartFull');
  }

  private onTool(b: ToolButton) {
    if (this.ended || this.locked) return;
    if (b.tool === 'revive') {
      this.say(t('bazaar.why.revive'));
      return;
    }
    if (!this.settled()) {
      this.queued = b.tool;
      return;
    }
    this.useTool(b.tool);
  }

  private runQueued() {
    if (!this.queued || !this.settled()) return;
    const q = this.queued;
    this.queued = null;
    this.time.delayedCall(0, () => this.useTool(q));
  }

  private settled() {
    return this.flights === 0 && this.pending.length === 0;
  }

  /** 自动化测试用：动画都播完了。 */
  settledForTest() {
    return this.settled() && !this.locked;
  }

  private shakeButton(tool: Tool) {
    const b = this.buttons.find((x) => x.tool === tool);
    if (!b) return;
    const x0 = b.c.x;
    this.tweens.add({
      targets: b.c,
      x: x0 + 7,
      duration: 50,
      yoyo: true,
      repeat: 2,
      onComplete: () => b.c.setX(x0),
    });
  }

  private useTool(tool: Tool) {
    if (this.ended || this.locked) return;
    const why = this.blockReason(tool);
    if (why) {
      this.shakeButton(tool);
      this.say(why);
      sfx('tap_0', { semi: -6, volume: 0.4 });
      return;
    }
    if (tool === 'undo') {
      this.undos--;
      this.play(this.g.undo());
      return;
    }
    const k = tool as PaidTool;
    if (this.uses[k] >= PER_RUN[k]) {
      this.shakeButton(tool);
      this.say(t('bazaar.why.limit'));
      return;
    }
    if (takeFree(k)) {
      this.applyTool(k);
      return;
    }
    if (!sdkReady()) {
      this.shakeButton(tool);
      this.say(t('bazaar.why.noSun'));
      return;
    }
    this.locked = true;
    this.syncInteract();
    void spend(SUN_ITEM[k]).then((r) => {
      this.locked = false;
      if (r === 'ok') {
        Sfx.play('sun_spend');
        // 等确认弹窗的时候局面不会变，但保险起见再查一次
        if (this.blockReason(tool) === null) this.applyTool(k);
      } else if (r === 'error') this.say(spendError());
      this.syncInteract();
      this.refreshItems();
    });
  }

  private applyTool(k: PaidTool) {
    this.uses[k]++;
    this.aids++;
    const b = this.buttons.find((x) => x.tool === k);
    if (b) {
      ring(this, b.c.x, b.c.y, { color: 0xffe14d, from: 40, to: 90, ms: 380, depth: 1960 });
      punch(b.c, 0.15);
    }
    if (k === 'magnet') this.play(this.g.magnet());
    else if (k === 'shuffle') this.play(this.g.shuffle());
    else this.play(this.g.moveOut());
  }

  // ───────────────────────── 点牌 → 事件 → 动画

  tap(id: number) {
    if (this.ended || this.locked) return;
    const v = this.views.get(id);
    const ev = this.g.take(id);
    if (!ev.length) return;
    if (v) this.tweens.killTweensOf(v);
    if (ev[0]!.t !== 'crack') tapSfx();
    this.play(ev);
  }

  /** 播一串事件。 */
  play(evs: Ev[]) {
    const now = this.time.now;
    const arrive = new Map<number, number>();
    let clearAt = 0;
    let endAt = now + 120;
    for (const e of evs) {
      switch (e.t) {
        case 'crack':
          this.crackFx(e.id);
          break;
        case 'move': {
          const v = this.views.get(e.id);
          if (v?.iced) this.shatterIce(v);
          v?.setLock(0);
          v?.setCovered(false);
          v?.setAlpha(1);
          v?.shadow.setAlpha(0.55);
          this.send(e.id, FLY_MS, 90 + Math.random() * 30, 'Cubic.InOut', () =>
            sfx('slot', { volume: 0.55, semi: Math.random() * 2 }),
          );
          arrive.set(e.id, now + FLY_MS);
          endAt = Math.max(endAt, now + FLY_MS + 60);
          this.tutorial?.call(this);
          break;
        }
        case 'free':
          this.freeFx(e.id);
          break;
        case 'reveal':
          this.flipTo(e.id, this.g.kinds[e.kind]!, 80);
          sfx('reveal', { volume: 0.5, semi: Math.random() * 3 });
          break;
        case 'tokri':
          this.refreshBaskets();
          for (const id of this.g.basketTiles(e.basket)) {
            this.paint(id);
            this.send(id, 200, 0, 'Cubic.Out');
          }
          if (e.top >= 0) this.flipTo(e.top, this.g.kindId(e.top), 60);
          break;
        case 'magnet':
          this.magnetFx(e.ids, e.trayIds);
          arrive.set(-1, now + 520);
          break;
        case 'clear': {
          const at = e.magnet
            ? (arrive.get(-1) ?? now)
            : Math.max(now, ...e.ids.map((id) => arrive.get(id) ?? now));
          if (!e.magnet) {
            const p: Pending = {
              ids: e.ids.slice(),
              before: this.g.tray[e.index - 1] ?? -1,
              after: this.g.tray[e.index] ?? -1,
              index: e.index,
              magnet: false,
            };
            this.pending.push(p);
            this.time.delayedCall(at - now, () => this.clearFx(e, p));
          } else {
            const p = this.pending.find((q) => q.magnet);
            this.time.delayedCall(at - now, () => this.clearFx(e, p));
          }
          clearAt = at + PREP_MS + 40;
          endAt = Math.max(endAt, clearAt + 260);
          break;
        }
        case 'unlock':
          this.time.delayedCall(Math.max(0, clearAt - now), () => this.unlockFx(e.id, e.left));
          break;
        case 'out':
          if (!this.cart) this.showCart(true);
          e.ids.forEach((id, i) =>
            this.time.delayedCall(i * 70, () => this.send(id, 380, 120, 'Cubic.InOut')),
          );
          sfx('out');
          endAt = Math.max(endAt, now + 520);
          break;
        case 'shuffle':
          this.shuffleFx(e.changes, e.solvable);
          endAt = Math.max(endAt, now + 700);
          break;
        case 'undo':
          this.undoFx(e.id, e.covered);
          endAt = Math.max(endAt, now + 360);
          break;
        case 'back':
          this.layoutBoard();
          for (const tile of this.g.tiles)
            if (tile.where === 'board') {
              this.paint(tile.id);
              const placed = e.placed.some((q) => q.id === tile.id);
              this.send(tile.id, placed ? 500 : 360, placed ? 140 : 0);
            }
          endAt = Math.max(endAt, now + 560);
          break;
        case 'revive':
          flash(this, { color: 0xfff4dc, alpha: 0.6, ms: 320 });
          sfx('unlock', { semi: 4 });
          break;
        case 'wave':
          this.time.delayedCall(Math.max(0, clearAt - now) + 260, () =>
            this.waveFx(e.wave, e.ids, e.bonus),
          );
          endAt = Math.max(endAt, clearAt + 1400);
          break;
        case 'win':
          this.ended = true;
          this.time.delayedCall(Math.max(0, endAt - now) + 250, () => this.onWin());
          break;
        case 'lose':
          this.ended = true;
          this.time.delayedCall(Math.max(0, endAt - now) + 300, () => this.onLose());
          break;
      }
    }
    // 连击断了：边缘光晕退掉
    if (this.g.sinceClear > COMBO_WINDOW) this.edge.update(0);
    this.layoutTray();
    this.syncInteract();
    this.refreshHud();
    this.refreshItems();
    this.updateWarn();
    this.saveRun();
  }

  // ───────────────────────── 单项特效

  private crackFx(id: number) {
    const v = this.views.get(id);
    if (!v) return;
    v.setIce('crack');
    punch(v, 0.08, 200);
    shake(this, { intensity: 2, ms: 120 });
    burst(
      this,
      v.x,
      v.y,
      ATLAS,
      8,
      {
        speed: { min: 90, max: 260 },
        scale: { start: 0.5, end: 0 },
        tint: [0xc9f1ff, 0xffffff],
        lifespan: 420,
      },
      3100,
      'fx_star',
    );
    sfx('ice');
  }

  private shatterIce(v: TileView) {
    v.setIce('none');
    burst(
      this,
      v.x,
      v.y,
      ATLAS,
      12,
      {
        speed: { min: 140, max: 380 },
        scale: { start: 0.6, end: 0 },
        tint: [0xc9f1ff, 0x8fd8ff, 0xffffff],
        rotate: { min: 0, max: 360 },
        lifespan: 520,
      },
      3100,
      'fx_star',
    );
    sfx('ice', { semi: 3 });
  }

  /** 露出来：遮罩淡掉、轻轻抬起再落下。 */
  private freeFx(id: number) {
    const v = this.views.get(id);
    if (!v) return;
    v.setCovered(false, true);
    v.shadow.setAlpha(Math.min(0.95, 0.5 + this.g.tile(id).z * 0.07));
    if (v.moving || isReducedMotion()) return;
    const sp = this.spotOf(id);
    this.tweens.add({
      targets: v,
      y: sp.y - 6,
      duration: 110,
      yoyo: true,
      ease: 'Sine.Out',
      delay: 60,
      onComplete: () => v.setY(sp.y),
    });
  }

  /** 翻面：横向压扁 → 换正面 → 弹开。 */
  private flipTo(id: number, kind: string, delay = 0) {
    const v = this.views.get(id);
    if (!v) return;
    const s = this.spotOf(id).s;
    this.tweens.add({
      targets: v,
      scaleX: 0,
      delay,
      duration: 120,
      ease: 'Cubic.In',
      onComplete: () => {
        v.setFace(this.g.faceUp(id) ? kind : null);
        this.tweens.add({ targets: v, scaleX: s, duration: 200, ease: 'Back.Out' });
        if (v.faceUp && !isReducedMotion())
          burst(
            this,
            v.x,
            v.y,
            ATLAS,
            5,
            {
              speed: { min: 40, max: 120 },
              scale: { start: 0.5, end: 0 },
              lifespan: 380,
              blendMode: 'ADD',
            },
            3100,
            'fx_star',
          );
      },
    });
  }

  private clearFx(e: Extract<Ev, { t: 'clear' }>, p: Pending | undefined) {
    const vs = e.ids.map((id) => this.views.get(id)).filter((v): v is TileView => !!v);
    if (!vs.length) return this.dropPending(p);
    for (const v of vs) {
      v.moving?.stop();
      v.unpress?.();
      v.unpress = null;
      v.disableInteractive();
    }
    const mid = vs[1] ?? vs[0]!;
    const mx = mid.x;
    const my = mid.y;
    // 预备：放大、发光、向中间聚拢
    for (const v of vs) {
      v.setDepth(3050);
      const glow = this.add
        .image(v.x, v.y, 'fx-soft')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xfff1b0)
        .setScale(0.6)
        .setAlpha(0)
        .setDepth(3049);
      this.tweens.add({
        targets: glow,
        alpha: 0.9,
        x: mx,
        y: my,
        duration: PREP_MS,
        onComplete: () => glow.destroy(),
      });
      this.tweens.add({
        targets: v,
        x: mx,
        y: my,
        scale: v.scaleX * 1.14,
        duration: PREP_MS,
        ease: 'Cubic.In',
      });
    }
    this.time.delayedCall(PREP_MS, () => {
      // 爆发
      const combo = e.combo;
      const power = Math.min(2, 0.85 + combo * 0.1 + (e.gold ? 0.3 : 0));
      impact(this, mx, my, {
        color: e.gold ? 0xffd34d : 0xffc93c,
        power,
        depth: 3100,
        noShake: combo < 2 && !e.gold,
      });
      for (const v of vs) {
        this.views.delete(v.id);
        v.destroy();
      }
      sfx('match', { semi: Math.min(combo, 12), volume: 0.8 });
      if (combo > 0) {
        sfx('combo', { semi: Math.min(combo, 12) - 1, volume: 0.7 });
        comboBanner(this, combo + 1, { y: this.oy + 330, label: t('bazaar.combo') });
        this.edge.update(combo + 1);
        if ((combo + 1) % 5 === 0) {
          hitStop(this, 90);
          flash(this, { color: 0xffe9a8, alpha: 0.35, ms: 260 });
        }
      }
      // 余韵：飘分 + 金币飞向分数
      floatText(this, mx, my - 30, `+${e.gained}`, {
        size: 38 + Math.min(combo, 10) * 2,
        color: combo ? '#FFE14D' : '#FFF4DC',
        depth: 3150,
      });
      const coins = 2 + Math.min(combo, 6) + e.gold * 4;
      flyTo(this, { x: mx, y: my }, this.coinIcon, {
        texture: ATLAS,
        frame: 'coin',
        count: coins,
        size: 30,
        depth: 3150,
        onEach: (i) => {
          if (i === 0 || i === coins - 1) punch(this.coinIcon, 0.25);
          if (i % 2 === 0) sfx('coin', { volume: 0.25, semi: i });
        },
      });
      if (e.gold) {
        sfx('gold');
        floatText(this, mx, my - 80, `+${e.gold * 50} ★`, {
          size: 30,
          color: '#FFD34D',
          depth: 3150,
        });
      }
      this.dropPending(p);
    });
  }

  private dropPending(p: Pending | undefined) {
    if (p) this.pending = this.pending.filter((q) => q !== p);
    if (this.magnetIcon && !this.pending.some((q) => q.magnet)) {
      const m = this.magnetIcon;
      this.magnetIcon = null;
      this.tweens.add({
        targets: m,
        scale: 0,
        alpha: 0,
        duration: 200,
        ease: 'Cubic.In',
        onComplete: () => m.destroy(),
      });
    }
    this.layoutTray();
    this.syncInteract();
    this.refreshItems();
    this.runQueued();
  }

  private unlockFx(id: number, left: number) {
    const v = this.views.get(id);
    if (!v) return;
    const lock = v.lock;
    if (!lock) return;
    if (left > 0) {
      lock.tx.setText(String(left));
      punch(lock.img, 0.3, 240);
      sfx('unlock', { volume: 0.4, semi: -4 });
      return;
    }
    // 解开：锁弹飞、转着淡出
    const m = v.getWorldTransformMatrix();
    const fly = this.add
      .image(m.tx, m.ty + 8 * v.scaleY, ATLAS, 'lock')
      .setScale(v.scaleX)
      .setDepth(3100);
    v.setLock(0);
    sfx('unlock');
    ring(this, m.tx, m.ty, { color: 0xffd34d, from: 20, to: 70, ms: 320, depth: 3099 });
    this.tweens.add({
      targets: fly,
      y: fly.y - 90,
      x: fly.x + (Math.random() < 0.5 ? -40 : 40),
      angle: 200,
      alpha: 0,
      scale: fly.scale * 1.3,
      duration: 520,
      ease: 'Cubic.Out',
      onComplete: () => fly.destroy(),
    });
    this.syncInteract();
  }

  private magnetFx(ids: number[], trayIds: number[]) {
    const { width: W } = this.scale;
    const p: Pending = { ids: [...trayIds, ...ids], before: -1, after: -1, index: 0, magnet: true };
    this.pending.push(p);
    const m = this.add
      .image(W / 2, this.oy + 500, ATLAS, 'b_magnet')
      .setScale(0)
      .setDepth(3040);
    this.magnetIcon = m;
    this.tweens.add({ targets: m, scale: 0.9, duration: 220, ease: 'Back.Out' });
    this.tweens.add({
      targets: m,
      angle: { from: -10, to: 10 },
      duration: 120,
      yoyo: true,
      repeat: 3,
    });
    sfx('magnet');
    p.ids.forEach((id, i) => {
      const v = this.views.get(id);
      if (!v) return;
      v.setLock(0).setCovered(false).setIce('none');
      v.setFace(this.g.kindId(id));
      v.unpress?.();
      v.unpress = null;
      const stop = sparkleTrail(v, { color: 0xffe14d, depth: 3040 });
      this.time.delayedCall(60 + i * 60, () => this.send(id, 380, 120, 'Cubic.InOut', stop));
    });
  }

  private shuffleFx(changes: { id: number; kind: number }[], solvable: boolean) {
    sfx('shuffle');
    const { width: W } = this.scale;
    const cy = this.by + 4 * HALF * this.bs;
    for (const c of changes) {
      const v = this.views.get(c.id);
      if (!v) continue;
      const d = Math.hypot(v.x - W / 2, v.y - cy);
      if (this.g.faceUp(c.id)) this.flipTo(c.id, this.g.kinds[c.kind]!, d * 0.6);
      else
        this.tweens.add({
          targets: v,
          angle: { from: -6, to: 6 },
          duration: 90,
          yoyo: true,
          repeat: 1,
          delay: d * 0.6,
          onComplete: () => v.setAngle(0),
        });
    }
    ring(this, W / 2, cy, { color: 0xc39bff, from: 40, to: 420, ms: 600, depth: 880 });
    if (!solvable) this.time.delayedCall(500, () => this.say(t('bazaar.unsolvable')));
  }

  private undoFx(id: number, covered: number[]) {
    sfx('undo');
    const v = this.views.get(id);
    if (v) {
      v.setInteractive();
      this.paint(id);
      this.send(id, 340, 80, 'Cubic.InOut');
    }
    for (const c of covered) this.views.get(c)?.setCovered(true, true);
    const p = this.g.tile(id);
    if (p.where === 'tokri') {
      this.refreshBaskets();
      for (const b of this.g.basketTiles(p.basket)) {
        this.paint(b);
        if (b !== id) this.send(b, 200, 0, 'Cubic.Out');
      }
    }
  }

  private waveFx(wave: number, ids: number[], bonus: number) {
    const { width: W } = this.scale;
    for (const id of ids) this.makeView(id);
    this.buildBand();
    this.layoutBoard();
    for (const id of ids) {
      const sp = this.spotOf(id);
      this.views.get(id)?.setPosition(sp.x, sp.y).setScale(sp.s).setDepth(sp.d);
    }
    this.dealIn(ids);
    const y = this.oy + 560;
    const tx = label(this, W / 2, y, t('bazaar.waveN', { n: num(wave + 1) }), {
      size: 96,
      color: '#FFE14D',
      strokeThickness: 14,
    })
      .setDepth(3200)
      .setScale(0);
    const sub = label(this, W / 2, y + 86, t('bazaar.waveBonus', { n: fmtBig(bonus) }), {
      size: 40,
      color: '#FFF4DC',
    })
      .setDepth(3200)
      .setAlpha(0);
    this.tweens.add({ targets: tx, scale: 1, duration: 340, ease: 'Back.Out' });
    this.tweens.add({ targets: sub, alpha: 1, delay: 200, duration: 250 });
    this.tweens.add({
      targets: [tx, sub],
      alpha: 0,
      delay: 1300,
      duration: 300,
      ease: 'Cubic.In',
      onComplete: () => {
        tx.destroy();
        sub.destroy();
      },
    });
    impact(this, W / 2, y, { color: 0xffe14d, power: 1.6, depth: 3190 });
    sfx('win', { volume: 0.6 });
    this.refreshHud();
    this.time.delayedCall(900, () => this.syncInteract());
  }

  // ───────────────────────── 输赢

  private onWin() {
    this.ended = true;
    this.clearRun();
    this.syncInteract();
    this.refreshItems();
    this.edge.update(0);
    const stars = starsFor(this.aids);
    this.time.delayedCall(200, () =>
      showEnd(this, {
        stage: this.stageN,
        endless: false,
        won: true,
        stars,
        score: this.g.score,
        coins: this.g.coins,
        onGifts: (got, total) =>
          showGift(
            this,
            t('bazaar.gift.starTitle', { n: num(total) }),
            t('bazaar.gift.starBody'),
            got,
            () => undefined,
          ),
      }),
    );
  }

  private onLose() {
    this.ended = true;
    this.syncInteract();
    this.refreshItems();
    this.edge.update(0);
    this.updateWarn();
    if (this.race) {
      sfx('lose', { volume: 0.6 });
      this.race.finish(this.g.score);
      return;
    }
    this.saveRun();
    sfx('lose', { volume: 0.7 });
    const fx = loseFx(this, { ms: 800 });
    const stuck = this.g.tray.length < TRAY_CAP;
    this.time.delayedCall(1000, () => {
      fx.restore(260);
      const free = freeCount('revive') > 0;
      const canPay = canGet('revive');
      if (this.revives < PER_RUN.revive && (free || canPay)) {
        this.time.delayedCall(280, () =>
          showRevive(this, {
            title: stuck ? t('bazaar.stuckTitle') : t('bazaar.fullTitle'),
            body: stuck ? t('bazaar.reviveStuck') : t('bazaar.reviveBody'),
            level: this.revives + 1,
            free,
            onRevive: () => {
              if (free) takeFree('revive');
              this.doRevive();
            },
            onGiveUp: () => this.finishLost(stuck),
          }),
        );
      } else this.time.delayedCall(280, () => this.finishLost(stuck));
    });
  }

  private doRevive() {
    this.revives++;
    this.uses.revive++;
    this.aids += 2;
    this.ended = false;
    this.play(this.g.revive());
    this.refreshItems();
  }

  private finishLost(stuck: boolean) {
    this.clearRun();
    showEnd(this, {
      stage: this.stageN,
      endless: this.endless,
      won: false,
      stars: 0,
      score: this.g.score,
      coins: this.g.coins,
      wave: this.g.wave + 1,
      reason: stuck ? t('bazaar.stuckTitle') : t('bazaar.fullTitle'),
    });
  }

  private stopForRace() {
    this.ended = true;
    this.syncInteract();
  }

  // ───────────────────────── 存档

  private saveRun() {
    if (this.race) return;
    if (this.g.state === 'won') return this.clearRun();
    const run: RunSave = {
      v: 1,
      stage: this.stageN,
      endless: this.endless,
      attempt: this.attempt,
      uses: { ...this.uses },
      undos: this.undos,
      aids: this.aids,
      revives: this.revives,
      cart: this.cart,
      game: this.g.serialize(),
    };
    saveJSON(RUN_KEY, run);
  }

  private clearRun() {
    if (!this.race) saveJSON(RUN_KEY, null);
  }

  // ───────────────────────── 杂项

  /** 货槽上方的一行提示（kit 的 toast 在屏幕 80% 处，会被货槽挡住）。 */
  say(msg: string, ms = 1700) {
    const { width: W } = this.scale;
    const old = this.data.get('say') as Phaser.GameObjects.Container | undefined;
    old?.destroy();
    const tx = label(this, 0, 0, msg, { size: 30, color: '#FFF4DC', wrap: W - 120 });
    const bg = this.add.graphics();
    const w = tx.width + 48;
    const h = tx.height + 22;
    bg.fillStyle(0x1d2b53, 0.86).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    bg.lineStyle(3, 0xffc93c, 0.7).strokeRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    const c = this.add
      .container(W / 2, this.trayTop - 44, [bg, tx])
      .setDepth(PANEL_DEPTH - 10)
      .setScale(0.7)
      .setAlpha(0);
    this.data.set('say', c);
    this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 220, ease: 'Back.Out' });
    this.tweens.add({
      targets: c,
      alpha: 0,
      delay: ms,
      duration: 260,
      ease: 'Cubic.In',
      onComplete: () => c.destroy(),
    });
  }
}

/** 牌和道具按钮的点击反馈（按下缩小、松手弹回 + 光环）。 */
function pressFx2(target: Phaser.GameObjects.Container, onTap: () => void, scale = 0.92) {
  return pressFx(target, () => onTap(), { scale, color: 0xfff4dc });
}
