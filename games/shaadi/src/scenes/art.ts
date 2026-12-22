/**
 * Shaadi Sajao 画面层的公共小件：配色、名字、面板（mehndi 花边 + 金色内描边）、圆形按钮、角标、
 * 物品图、人物对白。规范见 content/art/style-guide-v2.md（UI / 动效节奏）。
 */
import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { FONT, INK } from '../../../_kit/src/fx';
import { pressFx, ring } from '../../../_kit/src/fx2';
import { t } from '../../../_kit/src/i18n';
import { dim, label, makePanel, popIn, iconButton } from '../../../_kit/src/ui';
import type { ChainId } from '../logic/items';
import { maxTier } from '../logic/items';
import type { PersonId } from '../logic/orders';

export const ATLAS = 'shaadi';
export const MAROON = 0x7a1f3d;
export const MAROON_D = 0x4a0f26;
export const GOLD_N = 0xffc93c;
export const SAFFRON = 0xff9f1c;
export const CREAM_N = 0xfff4dc;
export const GREEN_N = 0x5bba47;
export const PINK_N = 0xe84a7f;

/** 每条链的主色（合成粒子 / 光环用） */
export const CHAIN_COLOR: Record<ChainId, number> = {
  phool: 0xff9f1c,
  mithai: 0xf2a65a,
  roshni: 0xffd23f,
  kapda: 0xe84a7f,
  mehendi: 0x5bba47,
  baaja: 0x1fa398,
  gehna: 0x9b5de5,
  rasoi: 0xf2542d,
  coin: 0xffc93c,
  bolt: 0x7fd1f2,
};

// ───────── 名字 ─────────

export const itemName = (chain: ChainId, tier: number) => t(`shaadi.chain.${chain}.${tier}`);
export const genName = (chain: ChainId) => t(`shaadi.gen.${chain}`);
export const chainName = (chain: ChainId) => t(`shaadi.chainName.${chain}`);
export const personName = (p: PersonId | string) => t(`shaadi.person.${p}`);
export const decorName = (id: string) => t(`shaadi.decor.${id}`);
export const chapterName = (n: number) => t(`shaadi.chapter.${n}`);
export const placeName = (n: number) => t(`shaadi.place.${n}`);
export const tierText = (chain: ChainId, tier: number) =>
  t('shaadi.tier', { n: tier, max: maxTier(chain) });

// ───────── 文字 ─────────

/** 深色字（面板上），不描边 */
export function ink(
  scene: Phaser.Scene,
  x: number,
  y: number,
  s: string,
  size = 30,
  color = INK,
  maxWidth?: number,
) {
  const tx = label(scene, x, y, s, { size, color, stroke: false, maxWidth });
  // 长句子先折成两三行，实在放不下再缩小（比整行缩成蚂蚁字好读）
  if (maxWidth && tx.scale < 0.86 && s.includes(' ') && !s.includes('\n')) {
    tx.setScale(1).setWordWrapWidth(maxWidth, true).setLineSpacing(4);
    if (tx.height > size * 3.6) tx.setScale(Math.max(0.6, (size * 3.6) / tx.height));
  }
  return tx;
}

/** 一个整数从旧值滚到新值（计数器跳动） */
export function rollNumber(
  scene: Phaser.Scene,
  tx: Phaser.GameObjects.Text,
  from: number,
  to: number,
  fmt: (n: number) => string,
  ms = 420,
) {
  const key = '__roll';
  (tx.getData(key) as Phaser.Tweens.Tween | undefined)?.stop();
  if (from === to) {
    tx.setText(fmt(to));
    return;
  }
  const tw = scene.tweens.addCounter({
    from,
    to,
    duration: ms,
    ease: 'Cubic.Out',
    onUpdate: (tw2) => tx.setText(fmt(Math.round(tw2.getValue() ?? to))),
    onComplete: () => tx.setText(fmt(to)),
  });
  tx.setData(key, tw);
}

// ───────── 面板 ─────────

/** mehndi 花边：一圈小点 + 四角花瓣，画在面板内侧 */
export function mehndiBorder(
  scene: Phaser.Scene,
  w: number,
  h: number,
  color = 0xd99a2b,
  inset = 26,
) {
  const g = scene.add.graphics();
  const x0 = -w / 2 + inset;
  const y0 = -h / 2 + inset;
  const x1 = w / 2 - inset;
  const y1 = h / 2 - inset;
  g.lineStyle(3, GOLD_N, 0.9).strokeRoundedRect(x0, y0, x1 - x0, y1 - y0, 18);
  g.lineStyle(1.5, color, 0.6).strokeRoundedRect(x0 + 7, y0 + 7, x1 - x0 - 14, y1 - y0 - 14, 13);
  // 点状花边
  g.fillStyle(color, 0.55);
  const dots = (ax: number, ay: number, bx: number, by: number) => {
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.floor(len / 22);
    for (let i = 1; i < n; i++) {
      const k = i / n;
      g.fillCircle(ax + (bx - ax) * k, ay + (by - ay) * k, i % 2 ? 2.2 : 3.2);
    }
  };
  dots(x0 + 30, y0 + 14, x1 - 30, y0 + 14);
  dots(x0 + 30, y1 - 14, x1 - 30, y1 - 14);
  dots(x0 + 14, y0 + 30, x0 + 14, y1 - 30);
  dots(x1 - 14, y0 + 30, x1 - 14, y1 - 30);
  // 四角的小花（五瓣）
  const flower = (cx: number, cy: number) => {
    g.fillStyle(SAFFRON, 0.9);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      g.fillCircle(cx + Math.cos(a) * 6, cy + Math.sin(a) * 6, 4.5);
    }
    g.fillStyle(0xc2571a, 1).fillCircle(cx, cy, 3.2);
  };
  flower(x0 + 4, y0 + 4);
  flower(x1 - 4, y0 + 4);
  flower(x0 + 4, y1 - 4);
  flower(x1 - 4, y1 - 4);
  return g;
}

export interface Popup {
  panel: Phaser.GameObjects.Container;
  close: (then?: () => void) => void;
  shade: Phaser.GameObjects.Rectangle;
}

/**
 * 标准弹窗：遮罩 + 奶油面板 + mehndi 花边 + 木牌标题 + 右上角关闭。
 * 内容加到 panel 里（坐标以面板中心为原点）。
 */
export function popup(
  scene: Phaser.Scene,
  w: number,
  h: number,
  title: string,
  o: { depth?: number; onClose?: () => void; noClose?: boolean; y?: number } = {},
): Popup {
  const { width: W, height: H } = scene.scale;
  const depth = o.depth ?? 1000;
  const shade = dim(scene, 0.55).setDepth(depth);
  const panel = scene.add.container(W / 2, o.y ?? H / 2).setDepth(depth + 1);
  panel.add(makePanel(scene, w, h));
  panel.add(mehndiBorder(scene, w, h));
  const board = scene.add.image(0, -h / 2 + 4, ATLAS, 'title_board');
  const tl = label(scene, 0, -h / 2 + 12, title, {
    size: 38,
    color: '#FFF4DC',
    strokeThickness: 6,
    maxWidth: 380,
  });
  panel.add([board, tl]);
  let closed = false;
  const close = (then?: () => void) => {
    if (closed) return;
    closed = true;
    scene.tweens.add({
      targets: panel,
      scale: 0.85,
      alpha: 0,
      duration: 180,
      ease: 'Cubic.In',
      onComplete: () => {
        panel.destroy();
        then?.();
      },
    });
    scene.tweens.add({
      targets: shade,
      alpha: 0,
      duration: 200,
      onComplete: () => shade.destroy(),
    });
    o.onClose?.();
  };
  if (!o.noClose) {
    panel.add(iconButton(scene, w / 2 - 26, -h / 2 + 26, 'btn_close', () => close(), 64));
    shade.on('pointerup', () => close());
  }
  popIn(scene, panel);
  Sfx.play('tap', { volume: 0.5 });
  return { panel, close, shade };
}

// ───────── 圆形按钮 ─────────

export interface RoundBtn extends Phaser.GameObjects.Container {
  setBadge(v: number | string | boolean): RoundBtn;
  setGlow(on: boolean): RoundBtn;
  setSub(s: string): RoundBtn;
  icon: Phaser.GameObjects.Image;
}

/**
 * 圆形底座 + 图标 + 下方小字 + 右上角角标（红点 / 数字）。底栏道具、主页侧边按钮共用。
 */
export function roundButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  frame: string,
  text: string,
  onClick: () => void,
  o: { size?: number; atlas?: string; base?: number; iconScale?: number } = {},
): RoundBtn {
  const size = o.size ?? 92;
  const r = size / 2;
  const c = scene.add.container(x, y) as RoundBtn;
  const g = scene.add.graphics();
  // 接触阴影 + 底座（左上亮、右下暗）+ 金边 + 高光
  g.fillStyle(0x1d2b53, 0.28).fillEllipse(3, r * 0.86, size * 0.92, size * 0.3);
  g.fillStyle(0x1d2b53, 1).fillCircle(0, 0, r + 3);
  g.fillStyle(o.base ?? MAROON, 1).fillCircle(0, 0, r);
  g.fillStyle(0xffffff, 0.12).fillCircle(-r * 0.12, -r * 0.14, r * 0.8);
  g.lineStyle(3, GOLD_N, 1).strokeCircle(0, 0, r - 4);
  g.fillStyle(0xffffff, 0.35).fillEllipse(-r * 0.32, -r * 0.5, r * 0.8, r * 0.32);
  const glow = scene.add.image(0, 0, 'fx-soft').setTint(GOLD_N).setAlpha(0);
  glow.setScale((size * 1.9) / Math.max(1, glow.width));
  const icon = scene.add.image(0, -2, o.atlas ?? ATLAS, frame);
  icon.setScale(((o.iconScale ?? 0.74) * size) / Math.max(icon.width, icon.height));
  const sub = label(scene, 0, r + 4, text, { size: 21, color: '#FFF4DC', strokeThickness: 5 });
  sub.setOrigin(0.5, 0.2);
  if (!text) sub.setVisible(false);
  const badgeBg = scene.add.graphics();
  const badgeTx = label(scene, r * 0.72, -r * 0.72, '', {
    size: 20,
    color: '#FFFFFF',
    strokeThickness: 0,
  });
  c.add([glow, g, icon, sub, badgeBg, badgeTx]);
  c.icon = icon;
  c.setSize(size + 10, size + 10);
  pressFx(c, () => {
    Sfx.play('tap', { volume: 0.6 });
    onClick();
  });
  let glowTw: Phaser.Tweens.Tween | null = null;
  c.setBadge = (v) => {
    badgeBg.clear();
    badgeTx.setText('');
    if (v === false || v === 0 || v === '') return c;
    const s = v === true ? '' : String(v);
    const bw = s.length > 1 ? 18 + s.length * 10 : 30;
    badgeBg
      .fillStyle(0x1d2b53, 1)
      .fillRoundedRect(r * 0.72 - bw / 2 - 2, -r * 0.72 - 17, bw + 4, 34, 17);
    badgeBg.fillStyle(0xe63946, 1).fillRoundedRect(r * 0.72 - bw / 2, -r * 0.72 - 15, bw, 30, 15);
    if (v === true) {
      badgeBg.clear();
      badgeBg.fillStyle(0x1d2b53, 1).fillCircle(r * 0.72, -r * 0.72, 12);
      badgeBg.fillStyle(0xe63946, 1).fillCircle(r * 0.72, -r * 0.72, 9.5);
    }
    badgeTx.setText(s);
    return c;
  };
  c.setGlow = (on) => {
    glowTw?.stop();
    glowTw = null;
    if (on) {
      glow.setAlpha(0.35);
      glowTw = scene.tweens.add({
        targets: glow,
        alpha: 0.85,
        duration: 650,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    } else glow.setAlpha(0);
    return c;
  };
  c.setSub = (s) => {
    sub.setText(s).setVisible(!!s);
    return c;
  };
  return c;
}

/** 物品图（按显示边长缩放） */
export function itemImage(
  scene: Phaser.Scene,
  x: number,
  y: number,
  frame: string,
  size: number,
): Phaser.GameObjects.Image {
  const img = scene.add.image(x, y, ATLAS, frame);
  img.setScale(size / 128);
  return img;
}

/** 金色小光点：点一下 / 落地 */
export function tapRing(scene: Phaser.Scene, x: number, y: number, color = GOLD_N, size = 60) {
  ring(scene, x, y, { color, from: size * 0.3, to: size, ms: 320, width: 6, depth: 950 });
}

/** 横排：图标 + 数字（奖励列表） */
export function rewardRow(
  scene: Phaser.Scene,
  items: Array<{ frame: string; n: number | string }>,
  size = 56,
) {
  const c = scene.add.container(0, 0);
  const gap = size * 1.9;
  items.forEach((it, i) => {
    const x = (i - (items.length - 1) / 2) * gap;
    const img = scene.add.image(x, -10, ATLAS, it.frame);
    img.setScale(size / Math.max(img.width, img.height));
    const tx = label(scene, x, size * 0.55, typeof it.n === 'number' ? `×${it.n}` : it.n, {
      size: 26,
      color: '#FFFFFF',
      strokeThickness: 6,
    });
    c.add([img, tx]);
  });
  return c;
}

export const textStyle = (
  size: number,
  color = '#FFFFFF',
): Phaser.Types.GameObjects.Text.TextStyle => ({
  fontFamily: FONT,
  fontSize: `${size}px`,
  fontStyle: 'bold',
  color,
});
