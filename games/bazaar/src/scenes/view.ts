/**
 * Bazaar Jodi 的画面零件：牌（TileView）、背景（含长屏补砖墙）、环境动画、音效小工具。
 * 对位数字都来自 games/bazaar/assets/README.md。
 */
import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { ambient, isReducedMotion } from '../../../_kit/src/fx2';

export const ATLAS = 'bazaar';
/** 小怪、陷阱叠加图（后台下载，见 extra.ts）。 */
export const FOES_ATLAS = 'foes';

/** 牌身用哪套图：第二章（夜晚庙会）换深紫星空的牌。开局时设，离开对局时换回来。 */
export const SKIN = { atlas: ATLAS, face: 'tile', back: 'tile_back' };
export function setSkin(night: boolean, scene: Phaser.Scene) {
  const ok = night && scene.textures.exists('mela');
  SKIN.atlas = ok ? 'mela' : ATLAS;
  SKIN.face = ok ? 'tile_n' : 'tile';
  SKIN.back = ok ? 'tile_back_n' : 'tile_back';
}
/** 本游戏音效的资源 key 前缀（见 BootScene）。 */
export const SFX_PREFIX = 'bz_';

/** 牌面 120×120，下方 12px 是厚度；半格 = 62px（牌面 120 + 4px 缝）。 */
export const FACE = 120;
export const HALF = 62;
/** 每高一层往上抬几像素（原尺寸），叠起来有厚度感。 */
export const LIFT = 5;
/** 货物在牌面上的缩放（规范 0.78–0.82）。 */
export const ITEM_SCALE = 0.8;
/** 被压住的牌：tile_mask 的透明度。 */
export const MASK_ALPHA = 0.42;

const A_THEMES = new Set(['spice', 'sweets', 'bangles', 'toys', 'flowers', 'fruits']);
/** 货物在哪张图集里。 */
export function itemAtlas(kind: string) {
  return A_THEMES.has(kind.split('_')[0]!) ? 'items_a' : 'items_b';
}

/** 播本游戏的音效（rate 用半音算：semi=12 是高八度）。 */
export function sfx(key: string, o: { volume?: number; semi?: number; rate?: number } = {}) {
  const rate = o.rate ?? 2 ** ((o.semi ?? 0) / 12);
  Sfx.play(SFX_PREFIX + key, { volume: o.volume ?? 0.8, rate });
}

/** 点牌音效：三个变体随机 + ±1 半音。 */
export function tapSfx() {
  sfx(`tap_${Math.floor(Math.random() * 3)}`, { semi: (Math.random() - 0.5) * 2, volume: 0.7 });
}

/** 主题 → 背景（每 10 关一个主题；大关一律用节庆背景）。 */
const THEME_BG: Record<string, number> = {
  spice: 0,
  toys: 0,
  fruits: 0,
  kitchen: 0,
  sweets: 1,
  pottery: 1,
  chai: 1,
  bangles: 2,
  textiles: 2,
  music: 2,
  flowers: 3,
  festival: 3,
};
export function bgIndex(theme: string, boss: boolean) {
  return boss ? 3 : (THEME_BG[theme] ?? 0);
}

/**
 * 一块牌：阴影 + 牌身/盖布背面 + 货物 + 金框 + 冰 + 锁 + 压暗遮罩。
 * 容器的原点在牌面中心；容器缩放 = 当前位置的缩放（棋盘、篮子、推车、货槽各不相同）。
 */
export class TileView extends Phaser.GameObjects.Container {
  readonly id: number;
  readonly shadow: Phaser.GameObjects.Image;
  readonly base: Phaser.GameObjects.Image;
  readonly item: Phaser.GameObjects.Image;
  readonly dark: Phaser.GameObjects.Image;
  private goldFrame: Phaser.GameObjects.Image | null = null;
  private glint: Phaser.GameObjects.Image | null = null;
  private iceImg: Phaser.GameObjects.Image | null = null;
  private lockImg: Phaser.GameObjects.Image | null = null;
  private lockTx: Phaser.GameObjects.Text | null = null;
  private leafImg: Phaser.GameObjects.Image | null = null;
  private fakeImg: Phaser.GameObjects.Image | null = null;
  private fuseImg: Phaser.GameObjects.Image | null = null;
  private fuseTx: Phaser.GameObjects.Text | null = null;
  kind = '';
  faceUp = false;
  covered = false;
  /** 正在做的位移动画（新的位移会顶掉旧的）。 */
  moving: Phaser.Tweens.Tween | null = null;
  /** 解除 pressFx 的函数（只有能拿的牌才挂）。 */
  unpress: (() => void) | null = null;

  constructor(scene: Phaser.Scene, id: number) {
    super(scene, 0, 0);
    this.id = id;
    this.shadow = scene.add.image(0, 10, ATLAS, 'shadow');
    this.base = scene.add.image(0, 6, SKIN.atlas, SKIN.face);
    this.item = scene.add.image(0, 0, 'items_a', 'spice_01').setScale(ITEM_SCALE);
    this.dark = scene.add.image(0, 6, ATLAS, 'tile_mask').setAlpha(0);
    this.add([this.shadow, this.base, this.item, this.dark]);
    this.setSize(FACE, FACE);
    scene.add.existing(this);
  }

  /** 正面朝上画 kind；kind 为 null 画盖布背面。 */
  setFace(kind: string | null) {
    if (kind === null) {
      this.faceUp = false;
      this.base.setTexture(SKIN.atlas, SKIN.back);
      this.fakeImg?.setVisible(false);
      this.item.setVisible(false);
      this.goldFrame?.setVisible(false);
      this.glint?.setVisible(false);
      return this;
    }
    this.faceUp = true;
    this.kind = kind;
    this.base.setTexture(SKIN.atlas, SKIN.face);
    this.item.setTexture(itemAtlas(kind), kind).setVisible(true);
    this.fakeImg?.setVisible(true);
    this.goldFrame?.setVisible(true);
    this.glint?.setVisible(true);
    return this;
  }

  /** 被压住：叠深色遮罩（animate 时淡入淡出）。 */
  setCovered(on: boolean, animate = false) {
    if (on === this.covered && !animate) {
      this.dark.setAlpha(on ? MASK_ALPHA : 0);
      return this;
    }
    this.covered = on;
    const to = on ? MASK_ALPHA : 0;
    if (animate) {
      this.scene.tweens.killTweensOf(this.dark);
      this.scene.tweens.add({ targets: this.dark, alpha: to, duration: 260, ease: 'Sine.Out' });
    } else this.dark.setAlpha(to);
    return this;
  }

  setGold(on: boolean) {
    if (!on || this.goldFrame) return this;
    this.goldFrame = this.scene.add.image(0, 6, ATLAS, 'tile_gold');
    // 金牌隔一会儿闪一下光
    this.glint = this.scene.add
      .image(-34, -36, ATLAS, 'fx_star')
      .setScale(0)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.addAt([this.goldFrame, this.glint], this.getIndex(this.item) + 1);
    if (!isReducedMotion())
      this.scene.tweens.add({
        targets: this.glint,
        scale: { from: 0, to: 0.9 },
        angle: { from: 0, to: 90 },
        duration: 420,
        yoyo: true,
        repeat: -1,
        repeatDelay: 1600 + Math.random() * 1400,
        delay: Math.random() * 1500,
        ease: 'Sine.InOut',
      });
    if (!this.faceUp) {
      this.goldFrame.setVisible(false);
      this.glint.setVisible(false);
    }
    return this;
  }

  /** 冰：'ice' 完整、'crack' 敲过一下、'none' 没有。 */
  setIce(state: 'ice' | 'crack' | 'none') {
    if (state === 'none') {
      this.iceImg?.destroy();
      this.iceImg = null;
      return this;
    }
    if (!this.iceImg) {
      this.iceImg = this.scene.add.image(0, 6, ATLAS, 'ice');
      this.addAt(this.iceImg, this.getIndex(this.dark));
    }
    this.iceImg.setFrame(state === 'ice' ? 'ice' : 'ice_crack');
    return this;
  }

  /** 叶子 / 煤灰盖在牌上（null 去掉）。 */
  setLeaf(kind: 'leaf' | 'soot' | null) {
    if (!kind || !this.scene.textures.exists(FOES_ATLAS)) {
      this.leafImg?.destroy();
      this.leafImg = null;
      return this;
    }
    if (!this.leafImg) {
      this.leafImg = this.scene.add.image(0, 2, FOES_ATLAS, 'ov_leaf');
      this.addAt(this.leafImg, this.getIndex(this.dark));
    }
    this.leafImg.setFrame(kind === 'leaf' ? 'ov_leaf' : 'ov_soot');
    return this;
  }

  get leaf() {
    return this.leafImg;
  }

  /** 假货的破绽：右上角歪歪的“₹?”价签，一直轻轻抖。 */
  setFake(on: boolean) {
    if (!on || !this.scene.textures.exists(FOES_ATLAS)) {
      if (this.fakeImg) this.scene.tweens.killTweensOf(this.fakeImg);
      this.fakeImg?.destroy();
      this.fakeImg = null;
      return this;
    }
    if (this.fakeImg) return this;
    this.fakeImg = this.scene.add.image(36, -38, FOES_ATLAS, 'ov_fake').setScale(1.1);
    this.addAt(this.fakeImg, this.getIndex(this.dark));
    this.fakeImg.setVisible(this.faceUp);
    if (!isReducedMotion())
      this.scene.tweens.add({
        targets: this.fakeImg,
        angle: { from: -9, to: 9 },
        duration: 260,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    return this;
  }

  /** 鞭炮：n = 还剩几步炸（0 去掉）；armed = 已经露在最上面、正在倒数。 */
  setFuse(n: number, armed = false) {
    if (n <= 0 || !this.scene.textures.exists(FOES_ATLAS)) {
      this.fuseImg?.destroy();
      this.fuseTx?.destroy();
      this.fuseImg = null;
      this.fuseTx = null;
      return this;
    }
    if (!this.fuseImg) {
      this.fuseImg = this.scene.add.image(-36, -32, FOES_ATLAS, 'ov_fuse').setScale(1.25);
      this.fuseTx = this.scene.add
        .text(-36, -18, '', {
          fontFamily: '"Baloo 2", "Noto Sans", sans-serif',
          fontSize: '30px',
          fontStyle: 'bold',
          color: '#FFF4DC',
          stroke: '#1D2B53',
          strokeThickness: 6,
        })
        .setOrigin(0.5);
      this.add([this.fuseImg, this.fuseTx]);
    }
    this.fuseTx!.setText(String(n)).setColor(armed && n <= 2 ? '#FF6A4A' : '#FFF4DC');
    this.fuseImg.setAlpha(armed ? 1 : 0.85);
    return this;
  }

  get iced() {
    return this.iceImg;
  }

  /** 铜锁：n=0 去掉。 */
  setLock(n: number) {
    if (n <= 0) {
      this.lockImg?.destroy();
      this.lockTx?.destroy();
      this.lockImg = null;
      this.lockTx = null;
      return this;
    }
    if (!this.lockImg) {
      this.lockImg = this.scene.add.image(0, 8, ATLAS, 'lock');
      this.lockTx = this.scene.add
        .text(0, 23, '', {
          fontFamily: '"Baloo 2", "Noto Sans", sans-serif',
          fontSize: '22px',
          fontStyle: 'bold',
          color: '#5B2A0E',
        })
        .setOrigin(0.5, 0.55);
      this.addAt([this.lockImg, this.lockTx], this.getIndex(this.dark));
    }
    this.lockTx!.setText(String(n));
    return this;
  }

  get lock() {
    return this.lockImg ? { img: this.lockImg, tx: this.lockTx! } : null;
  }
}

/**
 * 背景：720×1280 原图宽度铺满、顶部对齐。屏幕更长时（最高 1664）：
 * 地毯以下的砖墙用 76px 一周期的砖纹平铺补长，底部的篮子和货槽区整段贴到屏幕底；
 * 补长量不是 76 的整数倍时，多出来的几像素放在最顶上（天空倒影一段，接缝看不出）。
 * 返回 oy = 上方补的高度（顶部 HUD 不受影响，地毯、挂牌都往下挪 oy）。
 */
export function addBazaarBg(scene: Phaser.Scene, key: string, depth = 0) {
  const { width: W, height: H } = scene.scale;
  const tex = scene.textures.get(key);
  const k = W / 720;
  const extra = Math.max(0, Math.round(H / k) - 1280);
  const period = 76;
  const tile = extra - (extra % period);
  const oy = extra - tile;
  // 上半截（天空 + 摊位 + 地毯 + 砖墙开头），砖缝对齐在 1100
  const SPLIT = 1100;
  scene.add
    .image(W / 2, oy * k, key)
    .setOrigin(0.5, 0)
    .setScale(k)
    .setDepth(depth)
    .setCrop(0, 0, 720, tile > 0 ? SPLIT : 1280);
  if (oy > 0) {
    // 顶上补的几像素：取原图最顶上一行的天色铺满
    const c = scene.textures.getPixel(360, 1, key);
    scene.add
      .rectangle(0, 0, W, oy * k + 1, c ? c.color : 0x87c6e8)
      .setOrigin(0)
      .setDepth(depth);
  }
  if (tile > 0) {
    if (!tex.has('bricks')) tex.add('bricks', 0, 160, 1040, 320, period);
    scene.add
      .tileSprite(0, (oy + SPLIT) * k, 720, tile, key, 'bricks')
      .setOrigin(0)
      .setScale(k)
      .setTilePosition(160, (SPLIT - 1040) % period)
      .setDepth(depth);
    // 下半截（砖墙 + 篮子）贴底：setCrop 不改原点，所以整张图的 y 要再往上挪 SPLIT
    scene.add
      .image(W / 2, (oy + tile) * k, key)
      .setOrigin(0.5, 0)
      .setScale(k)
      .setCrop(0, SPLIT, 720, 1280 - SPLIT)
      .setDepth(depth);
  }
  return { oy: oy * k, scale: k };
}

/** 背景的环境动画：按白天/黄昏/夜市/节庆选 2–3 种，再加飞鸟和灯笼光晕。 */
export function addAmbience(scene: Phaser.Scene, bg: number, oy: number) {
  const { width: W } = scene.scale;
  const still = isReducedMotion();
  const stage = { x: 40, y: oy + 240, width: W - 80, height: 760 };
  if (bg === 0) {
    ambient(scene, 'dust', { area: stage, count: 16, depth: 40 });
    ambient(scene, 'petals', {
      area: { x: 0, y: oy, width: W, height: 1000 },
      count: 8,
      depth: 45,
    });
  } else if (bg === 1) {
    ambient(scene, 'dust', { area: stage, count: 18, depth: 40, colors: [0xffc27a] });
    ambient(scene, 'lights', { area: { x: 0, y: oy + 104, width: W, height: 40 }, depth: 30 });
  } else if (bg === 2) {
    ambient(scene, 'lights', { area: { x: 0, y: oy + 104, width: W, height: 40 }, depth: 30 });
    ambient(scene, 'fireflies', {
      area: { x: 0, y: oy, width: W, height: 260 },
      count: 8,
      depth: 30,
    });
    ambient(scene, 'dust', { area: stage, count: 12, depth: 40, colors: [0x9fb8ff] });
  } else {
    ambient(scene, 'petals', {
      area: { x: 0, y: oy, width: W, height: 1000 },
      count: 12,
      depth: 45,
    });
    ambient(scene, 'lights', { area: { x: 0, y: oy + 104, width: W, height: 40 }, depth: 30 });
    ambient(scene, 'dust', { area: stage, count: 14, depth: 40 });
  }
  // 灯笼光晕：两盏灯笼（背景图上的位置）慢慢明灭
  for (const [x, y] of [
    [70, 150],
    [650, 160],
  ] as const) {
    const glow = scene.add
      .image(x, oy + y, ATLAS, 'amb_glow')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(31)
      .setAlpha(bg === 0 ? 0.35 : 0.7)
      .setScale(1.3);
    if (!still)
      scene.tweens.add({
        targets: glow,
        alpha: bg === 0 ? 0.15 : 0.4,
        scale: 1.15,
        duration: 900 + Math.random() * 600,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
  }
  // 白天、黄昏有飞鸟偶尔掠过天空
  if ((bg === 0 || bg === 1) && !still) {
    const fly = () => {
      if (!scene.sys.isActive()) return;
      const n = 2 + Math.floor(Math.random() * 3);
      const dir = Math.random() < 0.5 ? 1 : -1;
      const y0 = oy + 50 + Math.random() * 90;
      for (let i = 0; i < n; i++) {
        const b = scene.add
          .image(dir > 0 ? -30 - i * 34 : W + 30 + i * 34, y0 + (i % 2) * 16, ATLAS, 'amb_bird0')
          .setDepth(25)
          .setScale(0.7 + Math.random() * 0.3)
          .setFlipX(dir < 0)
          .setAlpha(bg === 0 ? 0.85 : 0.75);
        let f = 0;
        const flap = scene.time.addEvent({
          delay: 160 + i * 10,
          loop: true,
          callback: () => b.setFrame(++f % 2 ? 'amb_bird1' : 'amb_bird0'),
        });
        scene.tweens.add({
          targets: b,
          x: dir > 0 ? W + 60 : -60,
          y: b.y - 20 - Math.random() * 30,
          duration: 9000 + Math.random() * 3000,
          ease: 'Sine.InOut',
          onComplete: () => {
            flap.remove();
            b.destroy();
          },
        });
      }
      scene.time.delayedCall(9000 + Math.random() * 9000, fly);
    };
    scene.time.delayedCall(1500 + Math.random() * 3000, fly);
  }
}

/** 牌面图集里的一张“展示牌”（菜单、教学卡用）：牌 + 货物 + 阴影。 */
export function showTile(
  scene: Phaser.Scene,
  x: number,
  y: number,
  kind: string | null,
  scale = 1,
) {
  const v = new TileView(scene, -1);
  v.setFace(kind).setPosition(x, y).setScale(scale);
  return v;
}
