import Phaser from 'phaser';
import { Sfx, vibrate } from '../../../_kit/src/audio';
import { burst, fadeIn, floatText, INK_N } from '../../../_kit/src/fx';
import {
  ambient,
  flyTo,
  glowPulse,
  impact,
  loseFx,
  punch,
  ring,
  shake,
  vignette,
  type AmbientHandle,
} from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { startRace, raceToast, type RaceCtl } from '../../../_kit/src/race';
import { bindPause } from '../../../_kit/src/scenes';
import { sdkReady, spend } from '../../../_kit/src/sdk';
import { loadProgress, showResult, showRevive } from '../../../_kit/src/stageui';
import { mixSeed } from '../../../_kit/src/td';
import { iconButton, itemChip, label, sunPill, toast } from '../../../_kit/src/ui';
import { DEF } from '../def';
import { DX4, DX8, DY4, DY8, HILL, POND, RIVER, ROCK, TREE } from '../logic/map';
import {
  ENDLESS_FROM,
  endlessParams,
  raceParams,
  stageParams,
  stageSeed,
  type StageParams,
} from '../logic/stage';
import {
  BACK,
  HOME,
  OUT,
  SERVING,
  STUCK,
  World,
  type Card,
  type GameEvent,
  type Inventory,
  type Reason,
  type Site,
} from '../logic/world';

/** 一格在世界容器里的边长（容器整体再缩放到屏幕）。 */
const C = 64;
const A = 'gaon';
const KIND_COLOR = [0x3fa7e0, 0xff9f1c, 0xe84a7f, 0x5bba47, 0x8e5bd6];
const MAX_REVIVES = 2;
const MAX_BRICK_PACKS = 3;
const MAX_SHIELDS = 2;
const HUD_TOP = 196;
const BAR_H = 250;

type Tool = 'road' | 'erase' | 'bridge' | 'stone' | 'dam' | 'chaupal' | 'cart' | 'axe';
const TOOLS: { id: Tool; inv?: keyof Inventory; icon: string }[] = [
  { id: 'road', inv: 'bricks', icon: 'card_bricks' },
  { id: 'erase', icon: 'card_erase' },
  { id: 'bridge', inv: 'bridges', icon: 'card_bridge' },
  { id: 'stone', inv: 'stones', icon: 'card_stone' },
  { id: 'dam', inv: 'dams', icon: 'dam' },
  { id: 'chaupal', inv: 'chaupals', icon: 'chaupal' },
  { id: 'cart', inv: 'carts', icon: 'cart' },
  { id: 'axe', inv: 'axes', icon: 'card_axe' },
];
const CARD_ICON: Record<Card['id'], string> = {
  bricks: 'card_bricks',
  bridge: 'card_bridge',
  stone: 'card_stone',
  cart: 'cart',
  chaupal: 'chaupal',
  site: 'card_site',
  axe: 'card_axe',
  dam: 'dam',
};

interface ToolView {
  c: Phaser.GameObjects.Container;
  badge: Phaser.GameObjects.Text;
  ringG: Phaser.GameObjects.Graphics;
}

interface SiteView {
  img: Phaser.GameObjects.Image;
  icons: Phaser.GameObjects.Image[];
  ring: Phaser.GameObjects.Graphics;
  stopGlow: (() => void) | null;
  shown: number;
  lamp?: Phaser.GameObjects.Image;
}

/** Gaon Raste 对局：画路、村民、需求、季风、节庆、每周选卡、Sun 道具。 */
export class GameScene extends Phaser.Scene {
  private w!: World;
  private P!: StageParams;
  private stageN = 1;
  private endless = false;
  private party = false;
  private race: RaceCtl | null = null;
  private ended = false;
  private speed = 1;
  private tool: Tool = 'road';

  // 世界容器和各层
  private world!: Phaser.GameObjects.Container;
  private ground!: Phaser.GameObjects.RenderTexture;
  private roadG!: Phaser.GameObjects.Graphics;
  private floodG!: Phaser.GameObjects.Graphics;
  private objs!: Phaser.GameObjects.Container;
  private top!: Phaser.GameObjects.Container;
  private fog!: Phaser.GameObjects.Graphics;
  private hintG!: Phaser.GameObjects.Graphics;
  private dimmer!: Phaser.GameObjects.Rectangle;
  private area = { x: 0, y: 0, w: 0, h: 0 };
  private k = 1;

  private trees = new Map<number, Phaser.GameObjects.Image>();
  private houses = new Map<number, Phaser.GameObjects.Image>();
  private sites = new Map<number, SiteView>();
  private vils = new Map<number, Phaser.GameObjects.Image>();
  private lotImgs = new Map<number, Phaser.GameObjects.Image>();
  private bridgeImgs: Phaser.GameObjects.Image[] = [];
  private extraImgs: Phaser.GameObjects.Image[] = [];
  private cartImgs: Phaser.GameObjects.Image[] = [];
  private waves: Phaser.GameObjects.Image[] = [];
  private roadsDirty = true;

  // HUD
  private dayText!: Phaser.GameObjects.Text;
  private goalText!: Phaser.GameObjects.Text;
  private scoreText!: Phaser.GameObjects.Text;
  private dial!: Phaser.GameObjects.Graphics;
  private sunIcon!: Phaser.GameObjects.Image;
  private status!: Phaser.GameObjects.Text;
  private toolViews = new Map<Tool, ToolView>();
  private undoBtn!: Phaser.GameObjects.Image;
  private speedBtn!: Phaser.GameObjects.Container;
  private brickChip?: ReturnType<typeof itemChip>;
  private shieldChip?: ReturnType<typeof itemChip>;
  private brickPacks = 0;
  private shields = 0;
  private revives = 0;
  /** 正在等扣费结果：对局停住，也不接受第二次购买 */
  private buying = false;

  // 输入
  private drag: { cell: number; from: number; moved: boolean; x: number; y: number } | null = null;
  private lastDeny = 0;
  private strokeN = 0;
  private preview: number[] = [];
  private infoUntil = 0;

  // 天气 / 节庆
  private clouds: Phaser.GameObjects.Image[] = [];
  private rain?: Phaser.GameObjects.Particles.ParticleEmitter;
  private rainSnd?: Phaser.Sound.BaseSound;
  private bunting?: AmbientHandle;
  private nightTint!: Phaser.GameObjects.Rectangle;
  private cardLayer?: Phaser.GameObjects.Container;
  private warnBlink = 0;

  constructor() {
    super('Game');
  }

  init(data: { stage?: number; endless?: boolean; party?: boolean }) {
    this.party = !!data.party;
    this.endless = !!data.endless || this.party;
    this.stageN = Math.max(1, Math.floor(data.stage ?? 1));
    this.race = null;
    this.ended = false;
    this.speed = 1;
    this.tool = 'road';
    this.brickPacks = 0;
    this.shields = 0;
    this.revives = 0;
    this.buying = false;
    this.trees = new Map();
    this.houses = new Map();
    this.sites = new Map();
    this.vils = new Map();
    this.lotImgs = new Map();
    this.bridgeImgs = [];
    this.extraImgs = [];
    this.cartImgs = [];
    this.waves = [];
    this.clouds = [];
    this.toolViews = new Map();
    this.drag = null;
    this.preview = [];
    this.roadsDirty = true;
    this.rain = undefined;
    this.rainSnd = undefined;
    this.bunting = undefined;
    this.cardLayer = undefined;
  }

  create() {
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    this.add
      .image(W / 2, H / 2, 'bg_gaon')
      .setDisplaySize(Math.max(W, (H * 720) / 1280), Math.max(H, (W * 1280) / 720));

    if (this.party) this.race = startRace(this, { onStop: () => (this.ended = true) });
    const k = `gaon:try:${this.endless ? 'e' : this.stageN}`;
    const attempt = (Number(sessionStorage.getItem(k)) || 0) + 1;
    sessionStorage.setItem(k, String(attempt));
    if (this.race) {
      const seed = mixSeed(this.race.seed & 0xffffff, 1);
      this.P = raceParams(seed);
      this.w = World.create(this.P, seed);
    } else if (this.endless) {
      const seed = mixSeed(Date.now() & 0xffffff, attempt);
      this.P = endlessParams(seed);
      this.w = World.create(this.P, seed);
    } else {
      this.P = stageParams(this.stageN);
      this.w = World.create(this.P, stageSeed(this.stageN, attempt));
    }

    this.area = { x: 14, y: HUD_TOP + 6, w: W - 28, h: H - HUD_TOP - BAR_H - 10 };
    this.buildWorld();
    this.fitWorld(false);
    this.buildHud();
    this.buildToolbar();
    this.bindInput();
    // 雨声是循环音：中途退出 / 重开也要停
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.rainSnd?.destroy());

    // 近景：两角垂下的树枝花环；四角压暗；光尘 + 花瓣
    this.add
      .image(-20, HUD_TOP - 40, 'gaon_near')
      .setOrigin(0, 0)
      .setScale(0.9)
      .setDepth(60);
    this.add
      .image(W + 20, HUD_TOP - 40, 'gaon_near')
      .setOrigin(0, 0)
      .setScale(-0.9, 0.9)
      .setDepth(60);
    vignette(this, { strength: 0.2, depth: 58 });
    const ar = { x: this.area.x, y: this.area.y, width: this.area.w, height: this.area.h };
    ambient(this, 'dust', { area: ar, count: 18, depth: 57 });
    ambient(this, 'petals', {
      area: ar,
      count: 6,
      depth: 57,
      colors: [0xff9f1c, 0xffc93c, 0xf7a8c8],
    });

    for (const e of this.w.drainEvents()) this.onEvent(e, true);
    this.refreshAll();
    this.tutorial();
  }

  // ═════════════════════════════════════════ 世界

  private buildWorld() {
    const { w: MW, h: MH } = this.w.s.map;
    this.world = this.add.container(0, 0).setDepth(10);
    this.ground = this.add.renderTexture(0, 0, MW * C, MH * C).setOrigin(0);
    this.bakeGround();
    this.floodG = this.add.graphics();
    this.roadG = this.add.graphics();
    this.hintG = this.add.graphics();
    this.objs = this.add.container(0, 0);
    this.top = this.add.container(0, 0);
    this.fog = this.add.graphics();
    this.world.add([
      this.ground,
      this.floodG,
      this.roadG,
      this.hintG,
      this.objs,
      this.top,
      this.fog,
    ]);
    this.dimmer = this.add.rectangle(0, 0, 10, 10, 0x000000, 0).setOrigin(0).setDepth(11);
    this.nightTint = this.add
      .rectangle(0, 0, this.scale.width, this.scale.height, 0x1d2b53, 0)
      .setOrigin(0)
      .setDepth(55);

    // 树和水面闪光（树可以被砍，所以是单独的对象）
    const terr = this.w.s.map.terrain;
    const rnd = new Phaser.Math.RandomDataGenerator([String(this.P.seed)]);
    for (let c = 0; c < terr.length; c++) {
      const { x, y } = this.cxy(c);
      if (terr[c] === TREE) {
        const f = `tree_${rnd.between(0, 2)}`;
        const near = this.isNearRiver(c);
        const img = this.add
          .image(x + rnd.between(-6, 6), y + C * 0.42, A, near && rnd.frac() < 0.6 ? 'tree_3' : f)
          .setOrigin(0.5, 0.92)
          .setScale(0.62 + rnd.frac() * 0.12);
        if (rnd.frac() < 0.5) img.setFlipX(true);
        this.objs.add(img);
        this.trees.set(c, img);
        this.tweens.add({
          targets: img,
          angle: { from: -1.4, to: 1.4 },
          duration: 2200 + rnd.between(0, 1400),
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
          delay: rnd.between(0, 1500),
        });
      } else if ((terr[c] === RIVER || terr[c] === POND) && rnd.frac() < 0.35) {
        const wv = this.add.image(x, y, A, 'wave').setScale(0.4).setAlpha(0);
        this.world.addAt(wv, 1);
        this.waves.push(wv);
        this.tweens.add({
          targets: wv,
          alpha: { from: 0, to: 0.7 },
          x: x + 10,
          duration: 1400 + rnd.between(0, 1200),
          yoyo: true,
          repeat: -1,
          delay: rnd.between(0, 2000),
          ease: 'Sine.InOut',
        });
      }
    }
  }

  private isNearRiver(c: number) {
    const { w: MW, terrain } = this.w.s.map;
    const x = c % MW;
    const y = (c - x) / MW;
    for (let d = 0; d < 8; d++) {
      const n = (y + DY8[d]!) * MW + x + DX8[d]!;
      if (terrain[n] === RIVER) return true;
    }
    return false;
  }

  /** 地面只画一次：草地、河岸和水面、池塘、山坡、石头、零星草丛。 */
  private bakeGround() {
    const { w: MW, h: MH, terrain } = this.w.s.map;
    const grass = this.make.tileSprite(
      { x: 0, y: 0, width: MW * C, height: MH * C, key: 'gaon_grass' },
      false,
    );
    grass.setOrigin(0).setTileScale(0.75);
    this.ground.draw(grass);
    grass.destroy();

    const g = this.make.graphics({}, false);
    const water = (
      kind: number,
      rBank: number,
      rWater: number,
      bank: number,
      deep: number,
      shallow: number,
      edge = 0.25,
    ) => {
      const pass = (r: number, col: number, alpha: number) => {
        g.fillStyle(col, alpha);
        for (let c = 0; c < terrain.length; c++) {
          if (terrain[c] !== kind) continue;
          const { x, y } = this.cxy(c);
          g.fillCircle(x, y, r);
          for (let d = 0; d < 4; d++) {
            const nx = (c % MW) + DX4[d]!;
            const ny = Math.floor(c / MW) + DY4[d]!;
            if (nx < 0 || ny < 0 || nx >= MW || ny >= MH) {
              // 河流到地图边：一直画出去
              if (d === 0) g.fillRect(x - r, y - C, r * 2, C);
              if (d === 2) g.fillRect(x - r, y, r * 2, C);
              if (d === 1) g.fillRect(x, y - r, C, r * 2);
              if (d === 3) g.fillRect(x - C, y - r, C, r * 2);
              continue;
            }
            if (terrain[ny * MW + nx] !== kind) continue;
            if (d === 1) g.fillRect(x, y - r, C, r * 2);
            if (d === 2) g.fillRect(x - r, y, r * 2, C);
          }
        }
      };
      pass(rBank + 4, 0x1d2b53, edge);
      pass(rBank, bank, 1);
      pass(rWater, deep, 1);
      pass(rWater * 0.62, shallow, 0.55);
    };
    // 山坡：一片连起来的浅橄榄色高地（左上亮、右下暗），上面零星几座小丘
    water(HILL, C * 0.6, C * 0.46, 0x9cb85c, 0xadc46a, 0xcad888, 0.08);
    water(RIVER, C * 0.64, C * 0.52, 0xd9c08a, 0x3f9fd8, 0x7fd1f2);
    water(POND, C * 0.56, C * 0.44, 0xc9b27a, 0x2f8fb0, 0x6fc6d8);
    this.ground.draw(g);
    g.destroy();

    const rnd = new Phaser.Math.RandomDataGenerator([`${this.P.seed}g`]);
    const stamp = (frame: string, x: number, y: number, s: number, flip = false) => {
      const img = this.make.image({ x, y, key: A, frame }, false).setScale(flip ? -s : s, s);
      this.ground.draw(img);
      img.destroy();
    };
    for (let c = 0; c < terrain.length; c++) {
      const { x, y } = this.cxy(c);
      const tt = terrain[c];
      if (tt === HILL && rnd.frac() < 0.32)
        stamp('hill', x + rnd.between(-8, 8), y + 4, 0.42 + rnd.frac() * 0.16, rnd.frac() < 0.5);
      else if (tt === ROCK) stamp(`rock_${rnd.between(0, 1)}`, x, y, 0.6, rnd.frac() < 0.5);
      else if (tt === POND && rnd.frac() < 0.5)
        stamp('lily', x + rnd.between(-12, 12), y + rnd.between(-10, 10), 0.7);
      else if (tt === 0 && rnd.frac() < 0.16)
        stamp(`tuft_${rnd.between(0, 2)}`, x + rnd.between(-18, 18), y + rnd.between(-18, 18), 0.7);
    }
  }

  /** 把当前开放范围放进屏幕上的地图区。 */
  private fitWorld(anim: boolean) {
    const r = this.w.rect;
    const rw = (r.x1 - r.x0 + 1) * C;
    const rh = (r.y1 - r.y0 + 1) * C;
    const k = Math.min(this.area.w / rw, this.area.h / rh, 1.3);
    const x = this.area.x + (this.area.w - rw * k) / 2 - r.x0 * C * k;
    const y = this.area.y + (this.area.h - rh * k) / 2 - r.y0 * C * k;
    this.k = k;
    if (anim)
      this.tweens.add({ targets: this.world, x, y, scale: k, duration: 1200, ease: 'Cubic.InOut' });
    else this.world.setPosition(x, y).setScale(k);
    this.drawFog();
  }

  private drawFog() {
    const { w: MW, h: MH } = this.w.s.map;
    const r = this.w.rect;
    const f = this.fog.clear();
    const X0 = r.x0 * C;
    const Y0 = r.y0 * C;
    const X1 = (r.x1 + 1) * C;
    const Y1 = (r.y1 + 1) * C;
    const pad = C * 8;
    f.fillStyle(0x24401c, 0.62);
    f.fillRect(-pad, -pad, MW * C + pad * 2, Y0 + pad);
    f.fillRect(-pad, Y1, MW * C + pad * 2, MH * C - Y1 + pad);
    f.fillRect(-pad, Y0, X0 + pad, Y1 - Y0);
    f.fillRect(X1, Y0, MW * C - X1 + pad, Y1 - Y0);
    // 手绘感的边界：奶油色虚线 + 角上的小木桩
    f.lineStyle(3, 0xfff4dc, 0.75);
    const dash = (ax: number, ay: number, bx: number, by: number) => {
      const len = Math.hypot(bx - ax, by - ay);
      const n = Math.floor(len / 18);
      for (let i = 0; i < n; i += 2) {
        f.lineBetween(
          ax + ((bx - ax) * i) / n,
          ay + ((by - ay) * i) / n,
          ax + ((bx - ax) * (i + 1)) / n,
          ay + ((by - ay) * (i + 1)) / n,
        );
      }
    };
    dash(X0, Y0, X1, Y0);
    dash(X1, Y0, X1, Y1);
    dash(X1, Y1, X0, Y1);
    dash(X0, Y1, X0, Y0);
  }

  private cxy(cell: number) {
    const MW = this.w.s.map.w;
    const x = cell % MW;
    return { x: (x + 0.5) * C, y: ((cell - x) / MW + 0.5) * C };
  }

  /** 世界坐标 → 屏幕坐标（给特效用）。 */
  private scr(x: number, y: number) {
    return { x: this.world.x + x * this.world.scale, y: this.world.y + y * this.world.scale };
  }

  private cellAt(px: number, py: number) {
    const s = this.world.scale;
    const gx = Math.floor((px - this.world.x) / s / C);
    const gy = Math.floor((py - this.world.y) / s / C);
    const { w: MW, h: MH } = this.w.s.map;
    if (gx < 0 || gy < 0 || gx >= MW || gy >= MH) return -1;
    return gy * MW + gx;
  }

  // ═════════════════════════════════════════ 画路

  private drawRoads() {
    this.roadsDirty = false;
    const { road, map } = this.w.s;
    const MW = map.w;
    const g = this.roadG.clear();
    const segs: [number, number, number, number, boolean][] = [];
    const nodes: [number, number, number][] = [];
    for (let c = 0; c < road.length; c++) {
      const r = road[c]!;
      if (!r) continue;
      const a = this.cxy(c);
      if (r !== 3) nodes.push([a.x, a.y, r]);
      const x = c % MW;
      for (let d = 1; d <= 4; d++) {
        // 只看一半方向（右上、右、右下、下），避免重复
        const nx = x + DX8[d]!;
        const ny = (c - x) / MW + DY8[d]!;
        if (nx < 0 || nx >= MW || ny >= map.h) continue;
        const n = ny * MW + nx;
        if (!road[n] || !this.w.linkOk(c, n, d)) continue;
        if (r === 3 && road[n] === 3) continue;
        const b = this.cxy(n);
        segs.push([a.x, a.y, b.x, b.y, r === 2 && road[n] === 2]);
      }
    }
    // 建筑到门口的小院坝
    const stubs: [number, number, number, number][] = [];
    for (const b of [...this.w.s.houses, ...this.w.s.sites]) {
      const a = this.cxy(b.cell);
      const d = this.cxy(b.door);
      stubs.push([
        a.x,
        a.y,
        (a.x + d.x) / 2 + (d.x - a.x) * 0.15,
        (a.y + d.y) / 2 + (d.y - a.y) * 0.15,
      ]);
    }
    const stroke = (w: number, col: number, alpha: number, only?: (s: boolean) => boolean) => {
      g.lineStyle(w, col, alpha);
      for (const s of segs) if (!only || only(s[4])) g.lineBetween(s[0], s[1], s[2], s[3]);
      g.fillStyle(col, alpha);
      for (const n of nodes) if (!only || only(n[2] === 2)) g.fillCircle(n[0], n[1], w / 2);
    };
    // 院坝
    g.lineStyle(C * 0.42, 0xc99a5a, 0.55);
    for (const s of stubs) g.lineBetween(s[0], s[1], s[2], s[3]);
    stroke(C * 0.62, 0x6a4326, 0.5);
    stroke(C * 0.54, 0xb98250, 1);
    stroke(C * 0.44, 0xd9a66a, 1);
    stroke(C * 0.16, 0xebc48e, 0.75);
    // 石板路：灰白石块 + 缝
    stroke(C * 0.48, 0xb9b4c2, 1, (s) => s);
    g.lineStyle(2, 0x7f7a90, 0.6);
    for (const s of segs) {
      if (!s[4]) continue;
      for (let i = 1; i < 4; i++) {
        const x = s[0] + ((s[2] - s[0]) * i) / 4;
        const y = s[1] + ((s[3] - s[1]) * i) / 4;
        const len = Math.hypot(s[2] - s[0], s[3] - s[1]);
        const nx = (-(s[3] - s[1]) / len) * C * 0.2;
        const ny = ((s[2] - s[0]) / len) * C * 0.2;
        g.lineBetween(x - nx, y - ny, x + nx, y + ny);
      }
    }
    stroke(C * 0.12, 0xe6e2ee, 0.6, (s) => s);
    // 牛车道：两侧细细的黄线
    for (let i = 0; i < this.w.s.carts.length; i++) {
      const lane = this.w.cartLane(i);
      g.lineStyle(C * 0.08, 0xffc93c, 0.8);
      for (let j = 1; j < lane.length; j++) {
        const a = this.cxy(lane[j - 1]!);
        const b = this.cxy(lane[j]!);
        g.lineBetween(a.x, a.y, b.x, b.y);
      }
    }
    // 门口没接路的：一个虚线小圈提示
    for (const b of [...this.w.s.houses, ...this.w.s.sites]) {
      if (road[b.door]) continue;
      const d = this.cxy(b.door);
      g.lineStyle(3, 0xfff4dc, 0.85);
      for (let i = 0; i < 8; i += 2)
        g.beginPath()
          .arc(d.x, d.y, C * 0.22, (i * Math.PI) / 4, ((i + 1) * Math.PI) / 4)
          .strokePath();
    }
    this.syncBridges();
    this.syncExtras();
  }

  private syncBridges() {
    this.bridgeImgs.forEach((i) => i.destroy());
    this.bridgeImgs = [];
    for (const b of this.w.s.bridges) {
      for (const c of b.cells) {
        const p = this.cxy(c);
        const img = this.add
          .image(p.x, p.y, A, 'bridge')
          .setScale(0.72)
          .setAngle(b.horiz ? 0 : 90);
        this.world.addAt(img, this.world.getIndex(this.roadG) + 1);
        this.bridgeImgs.push(img);
      }
      for (const end of [b.a, b.b]) {
        const p = this.cxy(end);
        const off = b.horiz ? (end === b.a ? 1 : -1) : 0;
        const offy = b.horiz ? 0 : end === b.a ? 1 : -1;
        const sx = b.horiz ? 0 : C * 0.36;
        const sy = b.horiz ? C * 0.36 : 0;
        for (const s of [-1, 1]) {
          const img = this.add
            .image(p.x + off * C * 0.5 + s * sx, p.y + offy * C * 0.5 + s * sy, A, 'post')
            .setOrigin(0.5, 0.9)
            .setScale(0.55);
          this.objs.add(img);
          this.bridgeImgs.push(img);
        }
      }
    }
  }

  /** 堤坝、歇脚亭、三轮车。 */
  private syncExtras() {
    this.extraImgs.forEach((i) => i.destroy());
    this.extraImgs = [];
    const { dam, chaupals } = this.w.s;
    for (let c = 0; c < dam.length; c++) {
      if (!dam[c]) continue;
      const p = this.cxy(c);
      const img = this.add
        .image(p.x, p.y + C * 0.3, A, 'dam')
        .setOrigin(0.5, 0.9)
        .setScale(0.5);
      this.objs.add(img);
      this.extraImgs.push(img);
    }
    for (const c of chaupals) {
      const p = this.cxy(c);
      const img = this.add
        .image(p.x, p.y + C * 0.36, A, 'chaupal')
        .setOrigin(0.5, 0.92)
        .setScale(0.55);
      this.objs.add(img);
      this.extraImgs.push(img);
    }
    while (this.cartImgs.length < this.w.s.carts.length) {
      const img = this.add.image(0, 0, A, 'cart').setOrigin(0.5, 0.85).setScale(0.48);
      this.objs.add(img);
      this.cartImgs.push(img);
    }
    while (this.cartImgs.length > this.w.s.carts.length) this.cartImgs.pop()!.destroy();
  }

  // ═════════════════════════════════════════ 建筑、村民

  private addHouse(id: number, pop: boolean) {
    const h = this.w.s.houses[id]!;
    const p = this.cxy(h.cell);
    const img = this.add
      .image(p.x, p.y + C * 0.42, A, `house_${h.color}`)
      .setOrigin(0.5, 0.92)
      .setScale(0.6);
    this.objs.add(img);
    this.houses.set(id, img);
    this.dropLot(h.cell);
    this.tweens.add({
      targets: img,
      scaleY: { from: 0.6, to: 0.612 },
      duration: 1600 + (id % 5) * 230,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    if (pop) this.popBuilding(img, h.color, 0.6);
    this.roadsDirty = true;
  }

  private addSite(id: number, pop: boolean) {
    const s = this.w.s.sites[id]!;
    const p = this.cxy(s.cell);
    const img = this.add
      .image(p.x, p.y + C * 0.44, A, `site_${s.color}`)
      .setOrigin(0.5, 0.9)
      .setScale(0.64);
    this.objs.add(img);
    const ringG = this.add.graphics();
    this.top.add(ringG);
    this.sites.set(id, { img, icons: [], ring: ringG, stopGlow: null, shown: 0 });
    this.dropLot(s.cell);
    if (pop) this.popBuilding(img, s.color, 0.64);
    this.roadsDirty = true;
  }

  private popBuilding(img: Phaser.GameObjects.Image, color: number, sc: number) {
    img.setScale(0);
    this.tweens.add({ targets: img, scale: sc, duration: 420, ease: 'Back.Out', delay: 120 });
    const q = this.scr(img.x, img.y - C * 0.3);
    ring(this, q.x, q.y, { color: KIND_COLOR[color], from: 10, to: 60 * this.k, depth: 40 });
    burst(
      this,
      q.x,
      q.y,
      'fx-star',
      8,
      { tint: [KIND_COLOR[color]!, 0xfff4dc], speed: { min: 60, max: 180 } },
      420,
    );
    Sfx.play('build', { volume: 0.6 });
  }

  private dropLot(cell: number) {
    const l = this.lotImgs.get(cell);
    if (!l) return;
    this.lotImgs.delete(cell);
    this.tweens.add({
      targets: l,
      alpha: 0,
      scale: 0.3,
      duration: 250,
      onComplete: () => l.destroy(),
    });
  }

  private syncLots() {
    for (const p of this.w.lots()) {
      if (this.lotImgs.has(p.cell)) continue;
      const q = this.cxy(p.cell);
      const img = this.add
        .image(q.x, q.y + C * 0.1, A, 'lot')
        .setScale(0.7)
        .setAlpha(0);
      this.objs.add(img);
      this.tweens.add({ targets: img, alpha: 0.9, duration: 500 });
      // 小牌子：以后是什么颜色的
      img.setTint(0xffffff);
      const dot = this.add
        .circle(q.x + C * 0.26, q.y - C * 0.16, C * 0.08, KIND_COLOR[p.color]!, 0.9)
        .setStrokeStyle(2, INK_N);
      this.objs.add(dot);
      img.once('destroy', () => dot.destroy());
      this.lotImgs.set(p.cell, img);
    }
  }

  private syncVillagers(dt: number) {
    for (const v of this.w.s.villagers) {
      let img = this.vils.get(v.id);
      if (v.st === HOME) {
        if (img?.visible) {
          this.tweens.add({
            targets: img,
            alpha: 0,
            duration: 150,
            onComplete: () => img!.setVisible(false),
          });
          img.setData('hiding', true);
        }
        continue;
      }
      if (!img) {
        img = this.add
          .image(0, 0, A, `vil_${v.color}_${v.id % 2}`)
          .setOrigin(0.5, 0.92)
          .setScale(0.5);
        this.objs.add(img);
        this.vils.set(v.id, img);
      }
      if (!img.visible || img.getData('hiding')) {
        img.setData('hiding', false);
        this.tweens.killTweensOf(img);
        img.setVisible(true).setAlpha(0);
        this.tweens.add({ targets: img, alpha: 1, duration: 160 });
      }
      const walking = v.st === OUT || v.st === BACK;
      const ph = (img.getData('ph') ?? Math.random() * 6) + (walking ? dt * 14 : 0);
      img.setData('ph', ph);
      const bob = walking ? Math.abs(Math.sin(ph)) * 3.5 : 0;
      img.setPosition(v.x * C, v.y * C + C * 0.18 - bob);
      if (Math.abs(v.fx) > 0.2) img.setFlipX(v.fx < 0);
      img.setAngle(walking ? Math.sin(ph) * 4 : 0);
      img.setAlpha(v.st === STUCK ? 0.6 : img.alpha);
      if (v.st === SERVING && !img.getData('served')) {
        img.setData('served', true);
        this.tweens.add({ targets: img, y: img.y - 8, duration: 120, yoyo: true });
      } else if (v.st !== SERVING) img.setData('served', false);
    }
  }

  /** 需求小图标、倒计时圈。 */
  private syncSites() {
    const now = this.time.now;
    for (const s of this.w.s.sites) {
      const v = this.sites.get(s.id);
      if (!v) continue;
      const p = this.cxy(s.cell);
      if (v.shown !== s.demand) {
        while (v.icons.length < s.demand) {
          const img = this.add.image(p.x, p.y - C * 1.05, A, `icon_${s.color}`).setScale(0);
          this.top.add(img);
          v.icons.push(img);
          this.tweens.add({ targets: img, scale: 0.36, duration: 260, ease: 'Back.Out' });
        }
        while (v.icons.length > s.demand) {
          const img = v.icons.pop()!;
          this.tweens.add({
            targets: img,
            scale: 0,
            y: img.y - 16,
            alpha: 0,
            duration: 200,
            ease: 'Cubic.In',
            onComplete: () => img.destroy(),
          });
        }
        v.shown = s.demand;
        // 两行：一行最多 3 个，排成小弧
        v.icons.forEach((img, i) => {
          const row = Math.floor(i / 3);
          const n = Math.min(3, v.icons.length - row * 3);
          const col = i % 3;
          const x = p.x + (col - (n - 1) / 2) * C * 0.34;
          const y = p.y - C * 1.05 - row * C * 0.34 + Math.abs(col - (n - 1) / 2) * 3;
          this.tweens.add({ targets: img, x, y, duration: 160 });
        });
      }
      const g = v.ring.clear();
      const total = this.w.countdownOf(s);
      if (s.cd > 0) {
        const f = Math.min(1, s.cd / total);
        const col = Phaser.Display.Color.Interpolate.ColorWithColor(
          Phaser.Display.Color.ValueToColor(0xffc93c),
          Phaser.Display.Color.ValueToColor(0xe84a7f),
          100,
          Math.floor(f * 100),
        );
        const c = Phaser.Display.Color.GetColor(col.r, col.g, col.b);
        const R = C * 0.72;
        const pulse = 1 + (f > 0.66 ? Math.sin(now / 90) * 0.05 : 0);
        g.lineStyle(C * 0.16, 0x1d2b53, 0.35).strokeCircle(p.x, p.y, R * pulse);
        g.lineStyle(C * 0.11, c, 1);
        g.beginPath()
          .arc(p.x, p.y, R * pulse, -Math.PI / 2, -Math.PI / 2 + (1 - f) * Math.PI * 2, false)
          .strokePath();
        if (!v.stopGlow) v.stopGlow = glowPulse(v.img, { color: 0xffc93c, scale: 1.4, ms: 900 });
        if (f > 0.66 && Math.floor(now / 500) !== v.img.getData('tk')) {
          v.img.setData('tk', Math.floor(now / 500));
          Sfx.play('tick', { volume: 0.3 + f * 0.3, rate: 1 + f * 0.2 });
        }
      } else if (v.stopGlow) {
        v.stopGlow();
        v.stopGlow = null;
      }
    }
  }

  // ═════════════════════════════════════════ HUD

  private buildHud() {
    const { width: W } = this.scale;
    if (!this.race) {
      const open = bindPause(this, {
        home: 'Menu',
        restart: () =>
          this.scene.restart(this.endless ? { endless: true } : { stage: this.stageN }),
      });
      iconButton(this, 56, 58, 'btn_pause', open, 72).setDepth(80);
      sunPill(this, W - 236, 58).setDepth(80);
      label(
        this,
        110,
        58,
        this.endless ? t('td.endless') : t('td.stage', { n: num(this.stageN) }),
        {
          size: 32,
          color: '#FFF4DC',
        },
      )
        .setOrigin(0, 0.5)
        .setDepth(80);
    }
    // 信息板：昼夜表盘 + 天数/目标 + 分数
    const py = 148;
    const panel = this.add.graphics().setDepth(78);
    panel.fillStyle(0x1d2b53, 0.3).fillRoundedRect(20, py - 46, W - 40, 96, 26);
    panel.fillStyle(0xfff4dc, 1).fillRoundedRect(20, py - 52, W - 40, 96, 26);
    panel.lineStyle(5, 0x1d2b53, 1).strokeRoundedRect(20, py - 52, W - 40, 96, 26);
    panel.lineStyle(2, 0xffc93c, 1).strokeRoundedRect(28, py - 44, W - 56, 80, 20);
    this.dial = this.add.graphics().setDepth(79);
    this.sunIcon = this.add.image(78, py, A, 'sun').setScale(0.42).setDepth(80);
    this.dayText = label(this, 128, py - 16, '', { size: 30, color: '#1D2B53', stroke: false })
      .setOrigin(0, 0.5)
      .setDepth(80);
    this.goalText = label(this, 128, py + 18, '', { size: 22, color: '#5a6690', stroke: false })
      .setOrigin(0, 0.5)
      .setDepth(80);
    this.status = label(this, W / 2 + 70, py, '', {
      size: 24,
      color: '#2F8FB0',
      stroke: false,
    }).setDepth(80);
    this.scoreText = label(this, W - 48, py, '', { size: 40, color: '#1D2B53', stroke: false })
      .setOrigin(1, 0.5)
      .setDepth(80);
  }

  private refreshHud() {
    const w = this.w;
    const goal = this.P.goal;
    this.dayText.setText(
      goal.kind === 'days'
        ? `${t('gaon.day', { n: num(Math.min(w.day, goal.days)) })} / ${num(goal.days)}`
        : t('gaon.day', { n: num(w.day) }),
    );
    this.goalText.setText(
      goal.kind === 'serve'
        ? t('gaon.goalServe', { n: num(w.s.served), m: num(goal.count) })
        : goal.kind === 'days'
          ? t('gaon.goalDays')
          : this.race
            ? t('gaon.goalRace')
            : `${t('common.best')}: ${num(Math.max(loadProgress('gaon').best, w.score))}`,
    );
    this.scoreText.setText(num(w.score));
    this.race?.report(w.score);
    const m = w.s.monsoon;
    const mela = w.s.mela;
    this.status.setText(
      m.active
        ? m.shielded
          ? t('gaon.held')
          : t('gaon.monsoon')
        : mela.active
          ? t('gaon.mela')
          : m.warned
            ? t('gaon.cloudsComing')
            : '',
    );
    this.status.setColor(mela.active ? '#E84A7F' : '#2F8FB0');
    for (const [id, v] of this.toolViews) {
      const def = TOOLS.find((x) => x.id === id)!;
      if (!def.inv) continue;
      const n = w.inv[def.inv];
      v.badge.setText(num(n));
      const show = id === 'road' || n > 0 || this.tool === id;
      v.c.setAlpha(show ? 1 : 0.35);
    }
    this.undoBtn.setAlpha(w.canUndo ? 1 : 0.4);
    this.brickChip?.setEnabled(this.brickPacks < MAX_BRICK_PACKS && !this.ended);
    this.shieldChip?.setEnabled(
      this.shields < MAX_SHIELDS && !this.ended && !w.s.monsoon.shield && !!this.P.monsoonFirst,
    );
  }

  private drawDial() {
    // 表盘：一段半圆弧，太阳沿弧走过一天；最后 15% 是傍晚
    const p = this.w.dayProgress;
    const g = this.dial.clear();
    const cx = 78;
    const cy = 156;
    const R = 34;
    g.lineStyle(6, 0xe8dcc0, 1).beginPath().arc(cx, cy, R, Math.PI, 0).strokePath();
    g.lineStyle(6, p > 0.85 ? 0xff9f1c : 0xffc93c, 1)
      .beginPath()
      .arc(cx, cy, R, Math.PI, Math.PI + p * Math.PI)
      .strokePath();
    const a = Math.PI + p * Math.PI;
    this.sunIcon.setPosition(cx + Math.cos(a) * R, cy + Math.sin(a) * R).setAngle(p * 180);
    this.sunIcon.setTint(p > 0.85 ? 0xffb070 : 0xffffff);
    // 黄昏压一点暖色暗角，黎明恢复
    const dusk = p > 0.82 ? (p - 0.82) / 0.18 : p < 0.05 ? 1 - p / 0.05 : 0;
    this.nightTint.setFillStyle(0x3a2a6e, dusk * 0.16);
  }

  // ═════════════════════════════════════════ 工具栏

  private buildToolbar() {
    const { width: W, height: H } = this.scale;
    const y = H - 96;
    const bar = this.add.graphics().setDepth(70);
    bar.fillStyle(0x1d2b53, 0.35).fillRoundedRect(10, y - 76, W - 20, 162, 34);
    bar.fillStyle(0xfff4dc, 1).fillRoundedRect(10, y - 82, W - 20, 160, 34);
    bar.lineStyle(5, 0x1d2b53, 1).strokeRoundedRect(10, y - 82, W - 20, 160, 34);
    bar.lineStyle(2, 0xffc93c, 1).strokeRoundedRect(20, y - 72, W - 40, 140, 26);
    // mehndi 小点花边
    for (let i = 0; i < 22; i++)
      bar.fillStyle(0xe8a33c, 0.8).fillCircle(40 + i * ((W - 80) / 21), y - 66, 2.2);
    const gap = (W - 40) / TOOLS.length;
    TOOLS.forEach((def, i) => {
      const x = 20 + gap * (i + 0.5);
      const ringG = this.add.graphics();
      const base = this.add.circle(0, 0, 36, 0xf2e4cf).setStrokeStyle(4, INK_N);
      const icon = this.add.image(0, -2, A, def.icon);
      icon.setScale(56 / Math.max(icon.width, icon.height));
      const badge = label(this, 26, 26, '', { size: 22, color: '#FFFFFF', strokeThickness: 5 });
      const name = label(this, 0, 54, t(`gaon.tool.${def.id}`), {
        size: 17,
        color: '#5a6690',
        stroke: false,
        maxWidth: gap - 4,
      });
      const c = this.add
        .container(x, y - 10, [ringG, base, icon, badge, name])
        .setDepth(72)
        .setSize(gap, 110);
      c.setInteractive({ useHandCursor: true });
      c.on('pointerdown', () => {
        this.tweens.add({ targets: c, scale: 0.92, duration: 60, yoyo: true });
        this.pickTool(def.id);
      });
      this.toolViews.set(def.id, { c, badge, ringG });
    });
    // 上面一排：撤销、速度、Sun 道具
    const ry = H - BAR_H + 20;
    this.undoBtn = this.add.image(54, ry, A, 'card_erase').setVisible(false);
    const undo = this.roundBtn(54, ry, '↶', () => this.doUndo());
    this.undoBtn = undo;
    this.speedBtn = this.add.container(126, ry).setDepth(72);
    const sb = this.add.circle(0, 0, 30, 0xfff4dc).setStrokeStyle(4, INK_N);
    const st = label(this, 0, 0, '1×', { size: 26, color: '#1D2B53', stroke: false });
    this.speedBtn.add([sb, st]).setSize(64, 64).setInteractive({ useHandCursor: true });
    this.speedBtn.on('pointerdown', () => {
      this.speed = this.speed === 1 ? 2 : 1;
      st.setText(`${this.speed}×`);
      punch(this.speedBtn, 0.2);
      Sfx.play('ui_click');
    });
    if (sdkReady() && !this.race) {
      this.brickChip = itemChip(
        this,
        W - 70,
        ry - 6,
        'extra_moves',
        undefined,
        () => void this.buyBricks(),
        56,
      );
      this.brickChip.setDepth(72);
      if (this.P.monsoonFirst) {
        this.shieldChip = itemChip(
          this,
          W - 196,
          ry - 6,
          'shield',
          undefined,
          () => void this.buyShield(),
          56,
        );
        this.shieldChip.setDepth(72);
      }
    }
    this.pickTool('road', true);
  }

  private roundBtn(x: number, y: number, txt: string, fn: () => void) {
    const c = this.add.container(x, y).setDepth(72);
    const b = this.add.circle(0, 0, 30, 0xfff4dc).setStrokeStyle(4, INK_N);
    const l = label(this, 0, -2, txt, { size: 36, color: '#1D2B53', stroke: false });
    c.add([b, l]).setSize(64, 64).setInteractive({ useHandCursor: true });
    c.on('pointerdown', () => {
      punch(c, 0.2);
      fn();
    });
    return c as unknown as Phaser.GameObjects.Image;
  }

  private pickTool(id: Tool, silent = false) {
    const def = TOOLS.find((x) => x.id === id)!;
    if (def.inv && id !== 'road' && this.w.inv[def.inv] <= 0) {
      if (!silent) {
        Sfx.play('deny', { volume: 0.5 });
        toast(this, t('gaon.noItem'), 1400);
      }
      return;
    }
    this.tool = id;
    for (const [tid, v] of this.toolViews) {
      const g = v.ringG.clear();
      if (tid === id) {
        g.lineStyle(6, 0xffc93c, 1).strokeCircle(0, 0, 43);
        g.lineStyle(2, 0x1d2b53, 1).strokeCircle(0, 0, 47);
        this.tweens.add({
          targets: v.c,
          y: this.scale.height - 112,
          duration: 160,
          ease: 'Back.Out',
        });
      } else {
        this.tweens.add({ targets: v.c, y: this.scale.height - 106, duration: 160 });
      }
    }
    if (!silent) {
      Sfx.play('ui_click');
      const hint = t(`gaon.hint.${id}`);
      if (id !== 'road') toast(this, hint, 1600);
    }
  }

  // ═════════════════════════════════════════ 输入

  private bindInput() {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.ended || this.cardLayer || p.y < this.area.y || p.y > this.area.y + this.area.h)
        return;
      const cell = this.cellAt(p.x, p.y);
      if (cell < 0) return;
      this.drag = { cell, from: cell, moved: false, x: p.x, y: p.y };
      this.strokeN = 0;
      if (this.tool === 'road' || this.tool === 'erase' || this.tool === 'stone') {
        this.w.beginStroke();
        this.applyCell(cell, true);
      }
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      const d = this.drag;
      if (!d || !p.isDown) return;
      if (Math.hypot(p.x - d.x, p.y - d.y) > 10) d.moved = true;
      const cell = this.cellAt(p.x, p.y);
      if (cell < 0 || cell === d.cell) {
        if (this.tool === 'bridge' || this.tool === 'cart') this.updatePreview(p);
        return;
      }
      if (this.tool === 'road' || this.tool === 'erase' || this.tool === 'stone') {
        // 拖得快会跳格：按 8 向一步一步补上
        for (const c of this.walk(d.cell, cell)) this.applyCell(c, false);
      }
      d.cell = cell;
      if (this.tool === 'bridge' || this.tool === 'cart') this.updatePreview(p);
    });
    const up = (p: Phaser.Input.Pointer) => {
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      this.hintG.clear();
      if (this.tool === 'road' || this.tool === 'erase' || this.tool === 'stone') {
        this.w.endStroke();
        if (!d.moved && this.tool === 'road') this.tapInfo(d.from);
      } else this.release(d, p);
      this.refreshHud();
    };
    this.input.on('pointerup', up);
    this.input.on('pointerupoutside', up);
    this.input.keyboard?.on('keydown-Z', () => this.doUndo());
    this.input.keyboard?.on('keydown-SPACE', () => this.speedBtn.emit('pointerdown'));
  }

  /** a → b 之间按 8 向逐格走过的格（不含 a）。 */
  private walk(a: number, b: number) {
    const MW = this.w.s.map.w;
    let x = a % MW;
    let y = (a - x) / MW;
    const bx = b % MW;
    const by = (b - bx) / MW;
    const out: number[] = [];
    let guard = 40;
    while ((x !== bx || y !== by) && guard-- > 0) {
      x += Math.sign(bx - x);
      y += Math.sign(by - y);
      out.push(y * MW + x);
    }
    return out;
  }

  private applyCell(cell: number, first: boolean) {
    const w = this.w;
    let r: { ok: boolean; reason?: Reason };
    if (this.tool === 'road') {
      if (w.roadAt(cell) || w.houseAt(cell) || w.siteAt(cell)) return;
      r = w.addRoad(cell);
    } else if (this.tool === 'erase') {
      if (!w.roadAt(cell) && !w.s.dam[cell] && !w.s.chaupals.includes(cell)) return;
      r = w.erase(cell);
    } else {
      if (w.roadAt(cell) !== 1) return;
      r = w.upgradeRoad(cell);
    }
    if (r.ok) {
      this.strokeN++;
      const p = this.cxy(cell);
      const q = this.scr(p.x, p.y);
      if (this.tool === 'erase') {
        Sfx.play('erase', { volume: 0.5, rate: 0.9 + Math.random() * 0.2 });
        burst(
          this,
          q.x,
          q.y,
          'fx-dot',
          5,
          { tint: [0xd9a66a, 0xb98250], speed: { min: 40, max: 120 } },
          300,
        );
        this.flyBricks(q, 1, true);
      } else {
        // 一笔里越画越高一点点，像在哼歌
        const semis = Math.min(7, this.strokeN * 0.5);
        Sfx.play(this.tool === 'stone' ? 'stone' : 'road', {
          volume: 0.55,
          rate: Math.pow(2, semis / 12) * (0.97 + Math.random() * 0.06),
        });
        burst(
          this,
          q.x,
          q.y + 6,
          'fx-dot',
          4,
          { tint: [0xd9a66a, 0xebc48e], speed: { min: 30, max: 90 } },
          260,
        );
      }
      this.roadsDirty = true;
    } else if (r.reason) {
      this.deny(cell, r.reason, first);
    }
  }

  private deny(cell: number, reason: Reason, loud: boolean) {
    const now = this.time.now;
    if (now - this.lastDeny < 450 && !loud) return;
    this.lastDeny = now;
    Sfx.play('deny', { volume: 0.45 });
    const p = this.cxy(cell);
    const x = this.add.image(p.x, p.y, 'fx-ring').setTint(0xe84a7f).setScale(0.2).setAlpha(0.9);
    this.top.add(x);
    this.tweens.add({
      targets: x,
      scale: 0.5,
      alpha: 0,
      duration: 380,
      onComplete: () => x.destroy(),
    });
    if (reason === 'noBricks') {
      const v = this.toolViews.get('road')!;
      punch(v.c, 0.3);
      this.tweens.add({ targets: v.c, x: v.c.x + 6, duration: 50, yoyo: true, repeat: 3 });
      if (this.brickChip) punch(this.brickChip, 0.3);
      toast(this, t('gaon.why.noBricks'), 1400);
    } else if (
      ['terrain', 'building', 'reserved', 'shape', 'noPath', 'tooLong', 'useless'].includes(reason)
    ) {
      toast(this, t(`gaon.why.${reason}`), 1300);
    }
  }

  private flyBricks(from: { x: number; y: number }, n: number, back: boolean) {
    const v = this.toolViews.get('road')!;
    flyTo(this, back ? from : { x: v.c.x, y: v.c.y }, back ? v.c : from, {
      texture: A,
      frame: 'card_bricks',
      count: Math.min(n, 6),
      size: 28,
      depth: 85,
      ms: 380,
      onEach: () => punch(v.c, 0.12),
    });
  }

  /** 架桥 / 牛车道：拖动时预览。 */
  private updatePreview(p: Phaser.Input.Pointer) {
    const d = this.drag!;
    const g = this.hintG.clear();
    this.preview = [];
    if (this.tool === 'bridge') {
      const span = this.bridgeSpan(d.from, p);
      if (!span) return;
      for (const c of span.cells) {
        const q = this.cxy(c);
        g.fillStyle(0xffc93c, 0.45).fillRoundedRect(
          q.x - C * 0.42,
          q.y - C * 0.42,
          C * 0.84,
          C * 0.84,
          10,
        );
      }
      const q = this.cxy(span.to);
      g.lineStyle(4, 0xffc93c, 1).strokeCircle(q.x, q.y, C * 0.3);
      this.preview = [span.to];
    } else {
      const b = this.cellAt(p.x, p.y);
      if (b < 0 || !this.w.roadAt(d.from) || !this.w.roadAt(b) || b === d.from) return;
      const r = this.w.route(d.from, b);
      if (!r) return;
      g.lineStyle(C * 0.18, r.cells.length > 13 ? 0xe84a7f : 0xffc93c, 0.8);
      for (let i = 1; i < r.cells.length; i++) {
        const a1 = this.cxy(r.cells[i - 1]!);
        const b1 = this.cxy(r.cells[i]!);
        g.lineBetween(a1.x, a1.y, b1.x, b1.y);
      }
      this.preview = [b];
    }
  }

  private bridgeSpan(from: number, p: Phaser.Input.Pointer) {
    const d = this.drag!;
    const dx = p.x - d.x;
    const dy = p.y - d.y;
    if (Math.hypot(dx, dy) < 14) {
      // 还没拖：试四个方向，有就用第一个
      for (let i = 0; i < 4; i++) {
        const s = this.w.bridgeFrom(from, i);
        if (s) return s;
      }
      return null;
    }
    const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
    return this.w.bridgeFrom(from, dir);
  }

  private release(d: { from: number; moved: boolean }, p: Phaser.Input.Pointer) {
    const w = this.w;
    const cell = d.from;
    const at = this.cxy(cell);
    const q = this.scr(at.x, at.y);
    let r: { ok: boolean; reason?: Reason } = { ok: false, reason: 'nothing' };
    if (this.tool === 'bridge') {
      const span = this.bridgeSpan(cell, p);
      if (!span) r = { ok: false, reason: 'shape' };
      else {
        r = w.addBridge(cell, span.to);
        if (r.ok) {
          Sfx.play('bridge');
          for (const c of span.cells) {
            const z = this.cxy(c);
            const s = this.scr(z.x, z.y);
            ring(this, s.x, s.y, { color: 0xffc93c, from: 6, to: 40 * this.k, depth: 40 });
          }
        }
      }
    } else if (this.tool === 'cart') {
      const b = this.preview[0];
      r = b === undefined ? { ok: false, reason: 'noPath' } : w.addCart(cell, b);
      if (r.ok) Sfx.play('build');
    } else if (this.tool === 'dam') r = w.addDam(cell);
    else if (this.tool === 'chaupal') r = w.addChaupal(cell);
    else if (this.tool === 'axe') {
      r = w.cutTree(cell);
      if (r.ok) {
        const tr = this.trees.get(cell);
        this.trees.delete(cell);
        Sfx.play('stone', { rate: 0.7 });
        if (tr) {
          this.tweens.killTweensOf(tr);
          this.tweens.add({
            targets: tr,
            angle: 80,
            alpha: 0,
            duration: 520,
            ease: 'Cubic.In',
            onComplete: () => tr.destroy(),
          });
        }
        burst(
          this,
          q.x,
          q.y,
          'fx-dot',
          10,
          { tint: [0x4e9f3d, 0x8a5a34], speed: { min: 60, max: 200 } },
          500,
        );
      }
    }
    if (r.ok) {
      if (this.tool !== 'bridge' && this.tool !== 'axe') {
        Sfx.play('build', { volume: 0.5 });
        ring(this, q.x, q.y, { color: 0xffc93c, from: 8, to: 50 * this.k, depth: 40 });
      }
      this.roadsDirty = true;
      const def = TOOLS.find((x) => x.id === this.tool)!;
      if (def.inv && w.inv[def.inv] <= 0) this.pickTool('road', true);
    } else if (r.reason && r.reason !== 'nothing') this.deny(cell, r.reason, true);
    else if (!d.moved) this.tapInfo(cell);
  }

  /** 点目的地：高亮会来办事的人家和路线、显示多少秒。 */
  private tapInfo(cell: number) {
    const s = this.w.siteAt(cell) ?? this.w.siteAt(this.doorOwner(cell));
    if (!s) return;
    const info = this.w.siteInfo(s.id);
    const g = this.hintG.clear();
    this.infoUntil = this.time.now + 2400;
    if (!info.length) {
      toast(this, t('gaon.noRoute'), 1600);
      return;
    }
    g.lineStyle(C * 0.12, KIND_COLOR[s.color]!, 0.9);
    for (const r of info.slice(0, 4)) {
      for (let i = 1; i < r.cells.length; i++) {
        const a = this.cxy(r.cells[i - 1]!);
        const b = this.cxy(r.cells[i]!);
        g.lineBetween(a.x, a.y, b.x, b.y);
      }
    }
    const best = info[0]!;
    const p = this.cxy(s.cell);
    const q = this.scr(p.x, p.y);
    floatText(this, q.x, q.y - 50, t('gaon.secs', { n: best.time.toFixed(1) }), {
      size: 28,
      color: '#FFF4DC',
    });
  }

  private doorOwner(cell: number) {
    for (const s of this.w.s.sites) if (s.door === cell) return s.cell;
    return -1;
  }

  private doUndo() {
    if (this.ended || !this.w.undo()) return;
    Sfx.play('erase', { volume: 0.5 });
    this.roadsDirty = true;
    this.syncTreesFromTerrain();
    this.refreshHud();
  }

  private syncTreesFromTerrain() {
    // 撤销砍树：树回来了
    const terr = this.w.s.map.terrain;
    for (let c = 0; c < terr.length; c++) {
      if (terr[c] === TREE && !this.trees.has(c)) {
        const p = this.cxy(c);
        const img = this.add
          .image(p.x, p.y + C * 0.42, A, 'tree_0')
          .setOrigin(0.5, 0.92)
          .setScale(0.64);
        this.objs.add(img);
        this.trees.set(c, img);
      }
    }
  }

  // ═════════════════════════════════════════ 主循环

  override update(_t: number, dms: number) {
    const dt = Math.min(dms / 1000, 0.1);
    if (!this.ended && !this.cardLayer && !this.buying && this.w.state === 'play') {
      const evs = this.w.step(dt * this.speed);
      for (const e of evs) this.onEvent(e, false);
    }
    if (this.roadsDirty) this.drawRoads();
    this.syncVillagers(dt * this.speed);
    this.syncSites();
    this.syncCarts();
    this.drawDial();
    if (this.infoUntil && this.time.now > this.infoUntil && !this.drag) {
      this.infoUntil = 0;
      this.hintG.clear();
    }
    if (this.w.s.monsoon.warned && !this.w.s.monsoon.active) this.drawFloodWarn();
    this.objs.sort('y');
    this.refreshHudLight();
  }

  private hudTick = 0;
  private refreshHudLight() {
    if (++this.hudTick % 10 === 0) this.refreshHud();
  }

  private syncCarts() {
    this.cartImgs.forEach((img, i) => {
      const v = this.w.cartView(i);
      if (!v) return img.setVisible(false);
      img.setVisible(true).setPosition(v.x * C, v.y * C + C * 0.2);
      if (Math.abs(v.fx) > 0.2) img.setFlipX(v.fx < 0);
    });
  }

  private onEvent(e: GameEvent, initial: boolean) {
    switch (e.type) {
      case 'houseAdded':
        this.addHouse(e.house, !initial);
        break;
      case 'siteAdded':
        this.addSite(e.site, !initial);
        break;
      case 'mapExpand':
        if (!initial) {
          Sfx.play('expand');
          this.banner(t('gaon.expand'), 0x5bba47);
        }
        this.fitWorld(!initial);
        this.syncLots();
        break;
      case 'dayStart':
        this.syncLots();
        if (!initial && e.day > 1) {
          Sfx.play('day');
          this.banner(t('gaon.day', { n: num(e.day) }), 0xffc93c);
          const { width: W } = this.scale;
          this.flyBricks({ x: W / 2, y: this.area.y + 60 }, Math.ceil(e.bricks / 2), false);
        }
        break;
      case 'itemGranted':
        if (!initial && e.item !== 'bricks') toast(this, t(`gaon.got.${e.item}`, { n: e.n }), 1600);
        break;
      case 'demandSpawned':
        if (!initial) Sfx.play('demand', { volume: 0.35, rate: 0.95 + Math.random() * 0.1 });
        break;
      case 'served':
        this.onServed(e.site, e.points);
        break;
      case 'countdownStart': {
        Sfx.play('warn', { volume: 0.5 });
        const s = this.w.s.sites[e.site]!;
        const p = this.cxy(s.cell);
        const q = this.scr(p.x, p.y);
        ring(this, q.x, q.y, { color: 0xffc93c, from: 20, to: 90 * this.k, depth: 40 });
        break;
      }
      case 'siteFailed':
        this.onFailed(e.site);
        break;
      case 'siteAngry': {
        const s = this.w.s.sites[e.site]!;
        const p = this.cxy(s.cell);
        const q = this.scr(p.x, p.y);
        Sfx.play('fail', { volume: 0.5 });
        floatText(this, q.x, q.y - 40, `-${e.penalty}`, { size: 36, color: '#E84A7F' });
        raceToast(this, t('gaon.angry'));
        break;
      }
      case 'weekReward':
        this.time.delayedCall(300, () => this.showCards(e.options));
        break;
      case 'monsoonWarn':
        this.monsoonWarn(e.shielded);
        break;
      case 'monsoonStart':
        this.monsoonStart(e.shielded);
        break;
      case 'monsoonEnd':
        this.monsoonEnd();
        break;
      case 'melaStart':
        this.melaStart(e.color);
        break;
      case 'melaEnd':
        this.melaEnd(e.bricks);
        break;
      case 'won':
        this.onWon();
        break;
      default:
        break;
    }
  }

  private onServed(siteId: number, points: number) {
    const s = this.w.s.sites[siteId]!;
    const v = this.sites.get(siteId);
    const p = this.cxy(s.cell);
    const q = this.scr(p.x, p.y - C * 0.5);
    const semis = [0, 2, 4, 7, 9][s.color]! + (Math.random() * 2 - 1);
    Sfx.play('served', { volume: 0.5, rate: Math.pow(2, semis / 12) });
    if (v) punch(v.img, 0.08, 180);
    burst(
      this,
      q.x,
      q.y,
      'fx-star',
      points > 1 ? 8 : 4,
      { tint: [KIND_COLOR[s.color]!, 0xfff4dc, 0xffc93c], speed: { min: 50, max: 150 } },
      380,
    );
    floatText(this, q.x, q.y - 20, `+${points}`, {
      size: points > 1 ? 34 : 28,
      color: points > 1 ? '#FFC93C' : '#FFF4DC',
    });
    flyTo(this, q, this.scoreText, {
      texture: 'fx-star',
      count: 1,
      size: 22,
      ms: 520,
      depth: 85,
      onEach: () => punch(this.scoreText, 0.1),
    });
  }

  private banner(text: string, color: number) {
    const { width: W } = this.scale;
    const y = this.area.y + 70;
    const bg = this.add
      .rectangle(W / 2, y, W, 76, 0x1d2b53, 0.55)
      .setDepth(90)
      .setScale(1, 0);
    const tx = label(this, W / 2, y, text, {
      size: 44,
      color: '#' + color.toString(16).padStart(6, '0'),
    })
      .setDepth(91)
      .setScale(0);
    this.tweens.add({ targets: bg, scaleY: 1, duration: 200, ease: 'Cubic.Out' });
    this.tweens.add({ targets: tx, scale: 1, duration: 300, ease: 'Back.Out' });
    this.tweens.add({
      targets: [bg, tx],
      alpha: 0,
      delay: 1300,
      duration: 300,
      onComplete: () => {
        bg.destroy();
        tx.destroy();
      },
    });
  }

  // ═════════════════════════════════════════ 每周选卡

  private showCards(opts: Card[]) {
    if (this.ended || this.cardLayer) return;
    const { width: W, height: H } = this.scale;
    Sfx.play('card');
    const layer = this.add.container(0, 0).setDepth(300);
    this.cardLayer = layer;
    const dimR = this.add.rectangle(0, 0, W, H, 0x101a36, 0.6).setOrigin(0).setInteractive();
    layer.add(dimR);
    const title = label(
      this,
      W / 2,
      H / 2 - 300,
      t('gaon.weekTitle', { n: num(Math.floor((this.w.day - 1) / 3)) }),
      { size: 48, color: '#FFC93C' },
    );
    const sub = label(this, W / 2, H / 2 - 244, t('gaon.weekSub'), {
      size: 26,
      color: '#FFF4DC',
      wrap: W - 100,
    });
    layer.add([title, sub]);
    const n = opts.length;
    opts.forEach((card, i) => {
      const x = W / 2 + (i - (n - 1) / 2) * 226;
      const c = this.add.container(x, H / 2 + 20);
      const bgc = this.add.image(0, 0, A, 'card_bg').setScale(0.98);
      const iconKey =
        card.id === 'site' && card.color !== undefined ? `site_${card.color}` : CARD_ICON[card.id];
      const ic = this.add.image(0, -50, A, iconKey);
      ic.setScale(120 / Math.max(ic.width, ic.height));
      const name = label(
        this,
        0,
        50,
        card.id === 'site' ? t(`gaon.site.${card.color}`) : t(`gaon.card.${card.id}`),
        {
          size: 28,
          color: '#1D2B53',
          stroke: false,
          maxWidth: 190,
        },
      );
      const amt = label(
        this,
        0,
        92,
        card.id === 'site' ? t('gaon.newSite') : `×${num(card.amount)}`,
        {
          size: card.id === 'site' ? 20 : 36,
          color: '#C8643A',
          stroke: false,
          maxWidth: 190,
        },
      );
      const desc = label(this, 0, 132, t(`gaon.cardDesc.${card.id}`), {
        size: 17,
        color: '#5a6690',
        stroke: false,
        wrap: 180,
      });
      c.add([bgc, ic, name, amt, desc]);
      c.setSize(214, 312).setInteractive({ useHandCursor: true });
      c.setScale(0).setAngle((i - 1) * 4);
      this.tweens.add({
        targets: c,
        scale: 1,
        angle: 0,
        duration: 380,
        delay: 120 + i * 110,
        ease: 'Back.Out',
      });
      this.tweens.add({
        targets: ic,
        y: -58,
        duration: 1100,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
        delay: i * 200,
      });
      c.on('pointerdown', () => this.chooseCard(i, c));
      layer.add(c);
    });
  }

  private chooseCard(i: number, c: Phaser.GameObjects.Container) {
    if (!this.cardLayer) return;
    const layer = this.cardLayer;
    this.w.chooseReward(i);
    Sfx.play('pick');
    impact(this, c.x, c.y, { power: 0.8, noShake: true, depth: 310 });
    this.tweens.add({
      targets: c,
      scale: 1.12,
      duration: 160,
      yoyo: true,
      onComplete: () =>
        this.tweens.add({
          targets: layer,
          alpha: 0,
          duration: 220,
          onComplete: () => {
            layer.destroy();
            this.cardLayer = undefined;
          },
        }),
    });
    for (const e of this.w.drainEvents()) this.onEvent(e, false);
    this.roadsDirty = true;
    this.refreshHud();
  }

  // ═════════════════════════════════════════ 季风、节庆

  private monsoonWarn(shielded: boolean) {
    Sfx.play('thunder', { volume: 0.35 });
    this.banner(shielded ? t('gaon.held') : t('gaon.cloudsComing'), 0x7fd1f2);
    const { width: W } = this.scale;
    for (let i = 0; i < 3; i++) {
      const cl = this.add
        .image(-200 - i * 160, this.area.y + 30 + i * 26, A, 'cloud')
        .setDepth(56)
        .setAlpha(0.85)
        .setScale(0.9 - i * 0.1);
      this.clouds.push(cl);
      this.tweens.add({
        targets: cl,
        x: 120 + i * 230,
        duration: 4000 + i * 600,
        ease: 'Sine.Out',
      });
      this.tweens.add({
        targets: cl,
        y: cl.y + 8,
        duration: 2200,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    }
    void W;
  }

  private drawFloodWarn() {
    this.warnBlink += 1;
    if (this.warnBlink % 4) return;
    const g = this.floodG.clear();
    if (this.w.s.monsoon.shield) return;
    const a = 0.18 + Math.abs(Math.sin(this.time.now / 300)) * 0.25;
    this.blobs(g, this.w.floodCells(), C * 0.46, 0x3f9fd8, a);
  }

  /** 一组格子画成连在一起的圆润水面（相邻格用矩形连上）。 */
  private blobs(
    g: Phaser.GameObjects.Graphics,
    cells: number[],
    r: number,
    col: number,
    alpha: number,
  ) {
    const set = new Set(cells);
    const MW = this.w.s.map.w;
    g.fillStyle(col, alpha);
    for (const c of cells) {
      const p = this.cxy(c);
      g.fillCircle(p.x, p.y, r);
      if ((c + 1) % MW && set.has(c + 1)) g.fillRect(p.x, p.y - r, C, r * 2);
      if (set.has(c + MW)) g.fillRect(p.x - r, p.y, r * 2, C);
    }
  }

  private monsoonStart(shielded: boolean) {
    Sfx.play('thunder', { volume: 0.7 });
    shake(this, { intensity: 0.004, ms: 400 });
    this.cameras.main.flash(180, 220, 230, 255);
    const { width: W } = this.scale;
    const g = this.floodG.clear();
    if (!shielded) {
      this.blobs(g, this.w.floodCells(), C * 0.58, 0x2f8fc8, 0.35);
      this.blobs(g, this.w.floodCells(), C * 0.5, 0x5fb4e0, 0.7);
      this.blobs(g, this.w.floodCells(), C * 0.26, 0xa8dcf5, 0.45);
      this.floodG.setAlpha(0);
      this.tweens.add({ targets: this.floodG, alpha: 1, duration: 900 });
    } else this.banner(t('gaon.held'), 0x7fd1f2);
    if (!this.textures.exists('gaon-drop')) {
      const d = this.make.graphics({}, false);
      d.fillStyle(0xcfe8ff, 1).fillRoundedRect(0, 0, 3, 18, 1.5);
      d.generateTexture('gaon-drop', 3, 18);
      d.destroy();
    }
    this.rain = this.add
      .particles(0, 0, 'gaon-drop', {
        x: { min: -40, max: W + 40 },
        y: this.area.y - 20,
        speedY: { min: 700, max: 900 },
        speedX: -120,
        rotate: 8,
        lifespan: 900,
        quantity: 2,
        frequency: 24,
        alpha: { start: 0.6, end: 0.1 },
      })
      .setDepth(56);
    this.rainSnd = this.sound.get('rain') ?? undefined;
    try {
      this.rainSnd = this.sound.add('rain', { loop: true, volume: 0.25 });
      this.rainSnd.play();
    } catch {
      /* 没有声音也能玩 */
    }
    this.roadsDirty = true;
  }

  private monsoonEnd() {
    this.rain?.stop();
    this.time.delayedCall(1000, () => this.rain?.destroy());
    this.rainSnd?.stop();
    this.tweens.add({
      targets: this.floodG,
      alpha: 0,
      duration: 900,
      onComplete: () => this.floodG.clear().setAlpha(1),
    });
    for (const cl of this.clouds)
      this.tweens.add({
        targets: cl,
        x: this.scale.width + 300,
        alpha: 0,
        duration: 2400,
        onComplete: () => cl.destroy(),
      });
    this.clouds = [];
    this.banner(t('gaon.sunBack'), 0xffc93c);
    Sfx.play('day', { volume: 0.5 });
  }

  private melaStart(color: number) {
    Sfx.play('mela');
    this.banner(t('gaon.melaStart', { place: t(`gaon.site.${color}`) }), KIND_COLOR[color]!);
    const { width: W } = this.scale;
    this.bunting = ambient(this, 'bunting', {
      area: { x: 0, y: this.area.y + 6, width: W, height: 60 },
      depth: 57,
    });
    for (const [id, v] of this.sites) {
      if (this.w.s.sites[id]!.color !== color) continue;
      const lamp = this.add.image(v.img.x + C * 0.5, v.img.y - C * 1.3, A, 'lamp').setScale(0.45);
      this.top.add(lamp);
      this.tweens.add({
        targets: lamp,
        angle: { from: -6, to: 6 },
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
      v.lamp = lamp;
    }
  }

  private melaEnd(bricks: number) {
    this.bunting?.destroy();
    this.bunting = undefined;
    for (const v of this.sites.values()) {
      v.lamp?.destroy();
      v.lamp = undefined;
    }
    if (bricks > 0) {
      toast(this, t('gaon.melaEnd', { n: num(bricks) }), 1800);
      const { width: W } = this.scale;
      this.flyBricks({ x: W / 2, y: this.area.y + 80 }, bricks, false);
    }
  }

  // ═════════════════════════════════════════ 结束、Sun 道具

  private onFailed(siteId: number) {
    this.ended = true;
    const s = this.w.s.sites[siteId]!;
    const v = this.sites.get(siteId);
    Sfx.play('fail');
    vibrate([40, 60, 40]);
    if (v) {
      this.tweens.add({
        targets: v.img,
        angle: { from: -4, to: 4 },
        duration: 70,
        yoyo: true,
        repeat: 5,
      });
      const p = this.cxy(s.cell);
      const q = this.scr(p.x, p.y);
      ring(this, q.x, q.y, { color: 0xe84a7f, from: 20, to: 120 * this.k, depth: 40 });
    }
    this.time.delayedCall(700, () => {
      if (sdkReady() && !this.race && this.revives < MAX_REVIVES) this.offerRevive(s);
      else this.finish(false);
    });
  }

  private offerRevive(s: Site) {
    showRevive(this, {
      title: t('gaon.failTitle', { place: t(`gaon.site.${s.color}`) }),
      body: t('gaon.reviveBody'),
      level: this.revives + 1,
      onRevive: () => this.doRevive(),
      onGiveUp: () => this.finish(false),
    });
  }

  private doRevive() {
    this.revives++;
    if (!this.w.revive()) return this.finish(false);
    for (const e of this.w.drainEvents()) this.onEvent(e, false);
    Sfx.play('revive');
    this.cameras.main.flash(260, 255, 244, 220);
    for (const v of this.sites.values()) {
      const q = this.scr(v.img.x, v.img.y - C * 0.4);
      burst(
        this,
        q.x,
        q.y,
        'fx-star',
        6,
        { tint: [0xfff4dc, 0xffc93c], speed: { min: 60, max: 200 } },
        420,
      );
    }
    this.ended = false;
    this.refreshHud();
  }

  private async buyBricks() {
    if (this.buying || this.brickPacks >= MAX_BRICK_PACKS || this.ended) return;
    this.buying = true;
    const r = await spend('extra_moves');
    this.buying = false;
    if (r === 'ok') {
      this.brickPacks++;
      this.w.extraRoads();
      Sfx.play('sun_spend');
      const { width: W } = this.scale;
      this.flyBricks({ x: W - 70, y: this.scale.height - BAR_H }, 6, false);
      this.refreshHud();
    } else if (r === 'error') toast(this, t('spend.error'));
  }

  private async buyShield() {
    if (this.buying || this.shields >= MAX_SHIELDS || this.ended || this.w.s.monsoon.shield) return;
    this.buying = true;
    const r = await spend('shield');
    this.buying = false;
    if (r === 'ok' && this.w.monsoonShield()) {
      this.shields++;
      Sfx.play('sun_spend');
      this.banner(t('gaon.shieldOn'), 0x7fd1f2);
      this.refreshHud();
    } else if (r === 'error') toast(this, t('spend.error'));
  }

  private onWon() {
    this.ended = true;
    Sfx.play('win', { volume: 0.7 });
    // 村民都蹦一下
    for (const img of [...this.houses.values(), ...[...this.sites.values()].map((v) => v.img)]) {
      this.tweens.add({
        targets: img,
        y: img.y - 10,
        duration: 160,
        yoyo: true,
        delay: Math.random() * 300,
      });
      const q = this.scr(img.x, img.y - C * 0.5);
      this.time.delayedCall(Math.random() * 500, () =>
        burst(
          this,
          q.x,
          q.y,
          'fx-star',
          5,
          { tint: [0xffc93c, 0xfff4dc], speed: { min: 60, max: 180 } },
          400,
        ),
      );
    }
    this.time.delayedCall(1100, () => this.finish(true));
  }

  private finish(won: boolean) {
    this.ended = true;
    this.rainSnd?.stop();
    if (this.race) {
      this.race.finish(this.w.score);
      return;
    }
    let restore: (() => void) | null = null;
    if (!won) restore = loseFx(this, { amount: 0.6 }).restore;
    this.time.delayedCall(won ? 0 : 700, () => {
      restore?.();
      showResult(this, {
        gameId: DEF.gameId,
        stage: this.stageN,
        endless: this.endless,
        won,
        stars: won ? this.w.stars : 0,
        score: this.w.score,
        reason: won ? undefined : t('gaon.failReason'),
      });
    });
  }

  // ═════════════════════════════════════════ 新手引导

  private tutorial() {
    if (this.endless) return;
    const seen = loadProgress('gaon').stars[this.stageN - 1];
    if (this.stageN === 1 && !seen) {
      this.time.delayedCall(500, () => toast(this, t('gaon.tut1'), 4200));
      this.time.delayedCall(5000, () => !this.ended && toast(this, t('gaon.tut2'), 3600));
      // 手指示意：从第一户人家的门口拖到井的门口
      const h = this.w.s.houses[0];
      const s = this.w.s.sites[0];
      if (h && s) {
        const a = this.cxy(h.door);
        const b = this.cxy(s.door);
        const pa = this.scr(a.x, a.y);
        const pb = this.scr(b.x, b.y);
        const dot = this.add
          .circle(pa.x, pa.y, 18, 0xffffff, 0.85)
          .setStrokeStyle(4, INK_N)
          .setDepth(95);
        this.tweens.add({
          targets: dot,
          x: pb.x,
          y: pb.y,
          duration: 1400,
          repeat: 3,
          repeatDelay: 400,
          ease: 'Cubic.InOut',
          onComplete: () => dot.destroy(),
        });
        this.input.once('pointerdown', () => dot.destroy());
      }
    } else if (this.P.river && this.stageN === ENDLESS_FROM - 6 && !seen) {
      this.time.delayedCall(600, () => toast(this, t('gaon.tutBridge'), 3600));
    } else if (this.P.monsoonFirst && this.stageN === 6 && !seen) {
      this.time.delayedCall(600, () => toast(this, t('gaon.tutMonsoon'), 3600));
    }
  }

  private refreshAll() {
    this.syncLots();
    this.drawRoads();
    this.refreshHud();
  }
}
