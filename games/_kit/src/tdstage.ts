import Phaser from 'phaser';
import { Sfx, vibrate } from './audio';
import { t } from './i18n';
import { INK } from './fx';
import { loadJSON, saveJSON } from './storage';
import type { ItemBag } from './td';
import { label, toast } from './ui';

/**
 * 两款塔防 100 关版共用的画面件：第二章素材后台加载、道具按钮栏（数量 + 冷却）、
 * Boss 大血条、新怪介绍卡、每段一种光线的背景。数值和规则都在各自的 logic 里。
 */

// ───────────────────────── 第二章素材

/** 第几关起开始在后台下第二章的素材（第 51 关才用到）。 */
export const PREFETCH_FROM = 44;
const RETRY_MS = 30_000;

export interface Chapter2 {
  atlas: string;
  bg: string;
  ready: (game: Phaser.Game) => boolean;
  /** 在后台下载；done 在下完或失败时调用（已经好了就马上调）。 */
  load: (game: Phaser.Game, done?: () => void) => void;
}

/**
 * 第二章的图集和背景不进首次加载：玩到第 44 关起在后台下。到第 51 关还没下完就等它；
 * 下载失败用第一章的图顶上，游戏照样能玩。用常驻的空场景下载（普通场景切走时加载器会被清掉）。
 */
export function makeChapter2(o: {
  atlas: string;
  image: string;
  json: string;
  bg: string;
  bgImage: string;
}): Chapter2 {
  const LOADER = `Ch2Loader_${o.atlas}`;
  let state: 'idle' | 'loading' | 'failed' = 'idle';
  let failedAt = 0;
  const waiters: (() => void)[] = [];
  const ready = (game: Phaser.Game) => game.textures.exists(o.atlas) && game.textures.exists(o.bg);
  const finish = (game: Phaser.Game) => {
    state = ready(game) ? 'idle' : 'failed';
    if (state === 'failed') failedAt = Date.now();
    for (const w of waiters.splice(0)) w();
  };
  return {
    atlas: o.atlas,
    bg: o.bg,
    ready,
    load(game, done) {
      if (ready(game) || (state === 'failed' && Date.now() - failedAt < RETRY_MS)) {
        done?.();
        return;
      }
      if (done) waiters.push(done);
      if (state === 'loading') return;
      state = 'loading';
      const scene = game.scene.getScene(LOADER) ?? game.scene.add(LOADER, {}, true);
      if (!scene) return finish(game);
      const go = (s: Phaser.Scene) => {
        if (!s.textures.exists(o.atlas)) s.load.atlas(o.atlas, o.image, o.json);
        if (!s.textures.exists(o.bg)) s.load.image(o.bg, o.bgImage);
        s.load.once(Phaser.Loader.Events.COMPLETE, () => finish(game));
        if (!s.load.isLoading()) s.load.start();
      };
      if (scene.sys.isActive()) go(scene);
      else scene.events.once(Phaser.Scenes.Events.CREATE, () => go(scene));
    },
  };
}

/** 等第二章素材时的画面。 */
export function showChapterLoading(scene: Phaser.Scene) {
  const { width: W, height: H } = scene.scale;
  scene.add.rectangle(0, 0, W, H, 0x101a36, 1).setOrigin(0);
  const tx = label(scene, W / 2, H / 2, t('td.loadingChapter'), { size: 40, maxWidth: W - 100 });
  scene.tweens.add({ targets: tx, alpha: 0.4, duration: 600, yoyo: true, repeat: -1 });
}

/** 颜色相乘（和 setTint 一样的算法），给背景上下补的色块用。 */
export function mulColor(a: number, b: number) {
  const ch = (s: number) => Math.round((((a >> s) & 255) * ((b >> s) & 255)) / 255) << s;
  return ch(16) | ch(8) | ch(0);
}

// ───────────────────────── 第一次见到的提示

/** 这台设备上第一次遇到 key 时返回 true（之后都是 false）。 */
export function firstTime(gameId: string, key: string) {
  const store = `${gameId}:seen`;
  const seen = loadJSON<Record<string, 1>>(store, {});
  if (seen[key]) return false;
  saveJSON(store, { ...seen, [key]: 1 });
  return true;
}

/** 新怪介绍卡：从左边滑进来，停几秒自己走，不挡操作。 */
export function introCard(
  scene: Phaser.Scene,
  y: number,
  o: { key: string; frame: string; title: string; body: string },
) {
  const { width: W } = scene.scale;
  const w = 600;
  const g = scene.add.graphics();
  g.fillStyle(0x1d2b53, 0.94).fillRoundedRect(-w / 2, -64, w, 128, 28);
  g.lineStyle(5, 0xffc93c, 1).strokeRoundedRect(-w / 2, -64, w, 128, 28);
  const img = scene.add.image(-w / 2 + 72, 0, o.key, o.frame);
  img.setScale(Math.min(104 / img.width, 104 / img.height));
  const tag = label(scene, -w / 2 + 140, -36, `${t('td.newEnemy')}  ${o.title}`, {
    size: 30,
    color: '#FFC93C',
    maxWidth: w - 170,
  }).setOrigin(0, 0.5);
  const body = label(scene, -w / 2 + 140, 18, o.body, {
    size: 25,
    color: '#FFF4DC',
    wrap: w - 170,
  })
    .setOrigin(0, 0.5)
    .setAlign('left');
  if (body.height > 74) body.setScale(74 / body.height);
  const c = scene.add.container(-W, y, [g, img, tag, body]).setDepth(690);
  scene.tweens.add({ targets: img, angle: 6, duration: 260, yoyo: true, repeat: 7 });
  scene.tweens.add({ targets: c, x: W / 2, duration: 380, ease: 'Back.Out' });
  scene.tweens.add({
    targets: c,
    x: W * 2,
    delay: 4600,
    duration: 300,
    ease: 'Cubic.In',
    onComplete: () => c.destroy(),
  });
  return c;
}

/**
 * 新手提示排队：介绍卡和道具说明一个接一个出，不叠在一起，也避开开波的横幅；
 * 陷阱提示等不得，马上出，正在显示的介绍卡让位。
 */
export class Tips {
  private freeAt: number;
  private card?: Phaser.GameObjects.Container;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly alive: () => boolean,
  ) {
    this.freeAt = scene.time.now + 1500;
  }

  private queue(ms: number, show: () => void) {
    const now = this.scene.time.now;
    const wait = Math.max(0, this.freeAt - now);
    this.freeAt = now + wait + ms;
    this.scene.time.delayedCall(wait, () => {
      if (this.alive()) show();
    });
  }

  intro(y: number, o: Parameters<typeof introCard>[2]) {
    this.queue(5200, () => (this.card = introCard(this.scene, y, o)));
  }

  /** 不急的一句话（道具说明）。 */
  line(text: string, ms: number) {
    this.queue(ms + 400, () => toast(this.scene, text, ms));
  }

  /** 马上要看的一句话（陷阱）。 */
  now(text: string, ms: number) {
    this.freeAt = Math.max(this.freeAt, this.scene.time.now + ms + 400);
    if (this.card?.active) {
      this.scene.tweens.killTweensOf(this.card);
      this.card.destroy();
    }
    toast(this.scene, text, ms);
  }
}

// ───────────────────────── Boss 血条

/** 顶部一条 Boss 大血条：名字、阶段刻度（66% / 33%），狂暴时红框。 */
export class BossBar {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly name: Phaser.GameObjects.Text;
  private readonly box: Phaser.GameObjects.Container;
  private shown = -1;
  private readonly w = 420;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.g = scene.add.graphics();
    this.name = label(scene, 0, -24, '', { size: 26, color: '#FFFFFF' });
    this.box = scene.add.container(x, y, [this.g, this.name]).setDepth(505).setVisible(false);
  }

  show(name: string, k: number, enraged: boolean) {
    const kk = Math.max(0, Math.min(1, k));
    if (this.name.text !== name) {
      this.name.setText(name);
      this.name.setColor(enraged ? '#FF9A8A' : '#FFFFFF');
      this.shown = -1;
    }
    this.box.setVisible(true);
    if (Math.abs(kk - this.shown) < 0.002) return;
    this.shown = kk;
    const { w } = this;
    this.g.clear();
    this.g.fillStyle(INK_N, 0.92).fillRoundedRect(-w / 2 - 5, -9, w + 10, 26, 13);
    this.g.fillStyle(0x4a1a2a, 1).fillRoundedRect(-w / 2, -4, w, 16, 8);
    if (kk > 0.02)
      this.g.fillStyle(enraged ? 0xff4a2a : 0xe8456b, 1).fillRoundedRect(-w / 2, -4, w * kk, 16, 8);
    this.g.fillStyle(0xffffff, 0.35).fillRoundedRect(-w / 2 + 4, -2, Math.max(0, w * kk - 8), 4, 2);
    for (const m of [0.33, 0.66]) this.g.fillStyle(INK_N, 0.8).fillRect(-w / 2 + w * m, -4, 3, 16);
  }

  hide() {
    this.box.setVisible(false);
    this.shown = -1;
  }
}
const INK_N = Phaser.Display.Color.HexStringToColor(INK).color;

// ───────────────────────── 道具栏

interface Slot<T> {
  type: T;
  box: Phaser.GameObjects.Container;
  icon: Phaser.GameObjects.Image;
  badge: Phaser.GameObjects.Text;
  pie: Phaser.GameObjects.Graphics;
  secs: Phaser.GameObjects.Text;
  drawn: number;
  ready: boolean;
}

/**
 * 道具栏：捡到的道具按种类排成圆按钮，右下角数量；点一下用一个，按钮上转圈显示冷却和剩几秒。
 * 用了也没效果的时候（没敌人、满心）不让用，说明原因，不浪费。
 */
export class ItemBar<T extends string> {
  private readonly slots: Slot<T>[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly o: {
      atlas: string;
      bag: ItemBag<T>;
      now: () => number;
      state: (type: T) => 'ok' | 'none' | 'cd' | 'wait';
      use: (type: T) => boolean;
      /** 第 i 个按钮放哪。 */
      spot: (i: number) => { x: number; y: number };
      /** 按钮半径。 */
      r: number;
      name: (type: T) => string;
      hint: (type: T) => string;
      enabled: () => boolean;
    },
  ) {}

  /** 这种道具的按钮在哪（捡到的道具飞过去用）；还没有就先建出来。 */
  spotOf(type: T) {
    const s = this.ensure(type);
    return { x: s.box.x, y: s.box.y };
  }

  /** 捡到的道具飞到了：按钮跳一下。 */
  bump(type: T) {
    const s = this.ensure(type);
    this.scene.tweens.add({ targets: s.box, scale: 1.25, duration: 110, yoyo: true });
  }

  private ensure(type: T) {
    const had = this.slots.find((s) => s.type === type);
    if (had) return had;
    const { scene } = this;
    const { r } = this.o;
    const { x, y } = this.o.spot(this.slots.length);
    const back = scene.add.graphics();
    back.fillStyle(0x1d2b53, 0.88).fillCircle(0, 0, r);
    back.lineStyle(4, 0xffc93c, 1).strokeCircle(0, 0, r - 1);
    const icon = scene.add.image(0, 0, this.o.atlas, `d_${type}`);
    icon.setScale((r * 1.9) / icon.width);
    const pie = scene.add.graphics();
    const secs = label(scene, 0, 0, '', { size: Math.round(r * 0.72), color: '#FFFFFF' });
    const badge = label(scene, r * 0.66, r * 0.66, '', { size: Math.round(r * 0.66) });
    const box = scene.add.container(x, y, [back, icon, pie, secs, badge]).setDepth(520);
    box.setSize(r * 2 + 6, r * 2 + 6).setInteractive({ useHandCursor: true });
    box.on('pointerdown', () => this.press(slot));
    const slot: Slot<T> = { type, box, icon, badge, pie, secs, drawn: -1, ready: false };
    this.slots.push(slot);
    return slot;
  }

  private press(s: Slot<T>) {
    if (!this.o.enabled()) return;
    const { scene } = this;
    const st = this.o.state(s.type);
    if (st === 'ok' && this.o.use(s.type)) {
      Sfx.play('ui_click');
      vibrate(15);
      scene.tweens.add({ targets: s.box, scale: 0.8, duration: 70, yoyo: true });
      return;
    }
    scene.tweens.add({ targets: s.icon, angle: { from: -10, to: 10 }, duration: 60, yoyo: true });
    s.icon.setAngle(0);
    if (st === 'cd') {
      const n = Math.ceil(this.o.bag.left(s.type, this.o.now()));
      toast(scene, t('td.itemCd', { n }), 1200);
    } else toast(scene, `${this.o.name(s.type)}: ${this.o.hint(s.type)}`, 2200);
  }

  update() {
    for (const s of this.slots) {
      const n = this.o.bag.count(s.type);
      const now = this.o.now();
      const share = this.o.bag.share(s.type, now);
      const txt = n > 0 ? `×${n}` : '';
      if (s.badge.text !== txt) s.badge.setText(txt);
      // 冷却转圈：变化够大才重画
      if (Math.abs(share - s.drawn) > 0.012 || (share === 0) !== (s.drawn === 0)) {
        s.drawn = share;
        s.pie.clear();
        if (share > 0) {
          const from = Phaser.Math.DegToRad(-90);
          s.pie.fillStyle(0x0b1230, 0.74);
          s.pie.slice(0, 0, this.o.r - 3, from, from - share * Math.PI * 2, true);
          s.pie.fillPath();
        }
      }
      const left = share > 0 ? String(Math.ceil(this.o.bag.left(s.type, now))) : '';
      if (s.secs.text !== left) s.secs.setText(left);
      s.icon.setAlpha(n > 0 || share > 0 ? 1 : 0.35);
      const ready = n > 0 && share === 0;
      if (ready && !s.ready)
        this.scene.tweens.add({ targets: s.box, scale: 1.14, duration: 130, yoyo: true });
      s.ready = ready;
    }
  }
}

// ───────────────────────── 背景光线、天气、小怪贴图

/** 每 10 关换一种光线：第一章清晨到黄昏，第二章入夜到血月。下标 = 第几段（0–9）。 */
const BAND_LIGHT = [
  0xffffff, 0xfff6e0, 0xffecd0, 0xffdcd4, 0xf6c8d8, 0xffffff, 0xd4dcff, 0xe8d4ff, 0xc0e6ec,
  0xffc0c0,
];

/** 对局背景：图 + 上下补色，按段染色。top/bottom 是背景图上下边缘的颜色。 */
export function stageBackdrop(
  scene: Phaser.Scene,
  o: { key: string; oy: number; band: number; top: number; bottom: number },
) {
  const { width: W, height: H } = scene.scale;
  const light = BAND_LIGHT[o.band] ?? 0xffffff;
  scene.add.rectangle(0, 0, W, o.oy + 2, mulColor(o.top, light)).setOrigin(0);
  scene.add.rectangle(0, o.oy + 1270, W, H, mulColor(o.bottom, light)).setOrigin(0);
  scene.add
    .image(W / 2, o.oy, o.key)
    .setOrigin(0.5, 0)
    .setTint(light);
}

/** 第二章的天气：城堡下小雨，农场飘花瓣。粒子很少，不影响流畅度。 */
export function weather(scene: Phaser.Scene, kind: 'rain' | 'petal') {
  const { width: W, height: H } = scene.scale;
  const rain = kind === 'rain';
  scene.add
    .particles(0, 0, 'fx-dot', {
      x: { min: -40, max: W + 160 },
      y: -20,
      lifespan: rain ? 900 : 9000,
      speedY: rain ? H * 1.1 : { min: H * 0.1, max: H * 0.16 },
      speedX: rain ? -120 : { min: -40, max: 10 },
      scaleX: rain ? 0.08 : 0.35,
      scaleY: rain ? 1.5 : 0.22,
      rotate: rain ? 6 : { min: 0, max: 360 },
      alpha: rain ? 0.35 : 0.7,
      tint: rain ? 0xbfd8ff : [0xffb3c8, 0xffd9e4, 0xffcf9a],
      frequency: rain ? 45 : 700,
      maxAliveParticles: rain ? 24 : 14,
    })
    .setDepth(rain ? 46 : 5);
}

/** 找一只怪的贴图：第一章图集 → 第二章图集 → 第二章没下完时的替身。返回图集名和帧名前缀。 */
export function mobTexture(
  scene: Phaser.Scene,
  atlas: string,
  atlas2: string,
  base: string,
  fallback: string,
) {
  for (const key of [atlas, atlas2])
    if (scene.textures.exists(key) && scene.textures.get(key).has(`${base}_0`))
      return { key, base };
  return { key: atlas, base: fallback };
}
