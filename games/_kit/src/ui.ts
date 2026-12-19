import Phaser from 'phaser';
import { Sfx } from './audio';
import { FONT, INK } from './fx';
import { num, t } from './i18n';
import { SunSDK, priceOf, sdkReady, type SunItem } from './sdk';

export const UI = 'ui';

export interface TextOpts {
  size?: number;
  color?: string;
  stroke?: string | false;
  strokeThickness?: number;
  align?: 'left' | 'center' | 'right';
  wrap?: number;
  maxWidth?: number;
}

/** 统一字体的文字。浅色字默认带深蓝描边，放在任何背景上都看得清。 */
export function label(scene: Phaser.Scene, x: number, y: number, str: string, o: TextOpts = {}) {
  const size = o.size ?? 36;
  const color = o.color ?? '#ffffff';
  const stroke = o.stroke === false ? undefined : (o.stroke ?? (color === INK ? undefined : INK));
  const tx = scene.add
    .text(x, y, str, {
      fontFamily: FONT,
      fontSize: `${size}px`,
      fontStyle: 'bold',
      color,
      align: o.align ?? 'center',
      ...(stroke
        ? { stroke, strokeThickness: o.strokeThickness ?? Math.max(4, Math.round(size / 8)) }
        : {}),
      ...(o.wrap ? { wordWrap: { width: o.wrap } } : {}),
    })
    .setOrigin(0.5);
  if (o.maxWidth) fitWidth(tx, o.maxWidth);
  return tx;
}

/** 文字太长就整体缩小（印地语比英语长 20–40%）。 */
export function fitWidth(tx: Phaser.GameObjects.Text, maxW: number) {
  tx.setScale(1);
  if (tx.width > maxW) tx.setScale(maxW / tx.width);
  return tx;
}

/** plain = 灰色的次要按钮（“不用了”“重试”），仍然可以点 */
export type ButtonStyle = 'primary' | 'secondary' | 'plain';

export interface ButtonOpts {
  width?: number;
  height?: number;
  style?: ButtonStyle;
  fontSize?: number;
  /** ui 图集里的图标帧，画在文字左边 */
  icon?: string;
  /** 显示 ☀ 价格（放在文字右边） */
  price?: number;
}

/** 胶囊按钮（ui 图集九宫格）：按下回弹 + 点击音效。 */
export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  onClick: () => void,
  o: ButtonOpts = {},
) {
  const w = o.width ?? 360;
  const h = o.height ?? 100;
  const s = h / 96;
  const style = o.style ?? 'primary';
  const bg = scene.add
    .nineslice(
      0,
      0,
      UI,
      style === 'plain' ? 'btn_disabled' : `btn_${style}`,
      w / s,
      96,
      48,
      48,
      0,
      0,
    )
    .setScale(s);
  const btn = scene.add.container(x, y, [bg]);

  const fontSize = o.fontSize ?? Math.round(h * 0.42);
  const color = style === 'secondary' ? '#ffffff' : INK;
  const parts: Array<Phaser.GameObjects.Image | Phaser.GameObjects.Text> = [];
  if (o.icon) {
    const ic = scene.add.image(0, 0, UI, o.icon);
    ic.setScale((h * 0.62) / ic.height);
    parts.push(ic);
  }
  const tx = scene.add
    .text(0, 0, text, { fontFamily: FONT, fontSize: `${fontSize}px`, fontStyle: 'bold', color })
    .setOrigin(0.5);
  if (text) parts.push(tx);
  let priceTx: Phaser.GameObjects.Text | undefined;
  if (o.price !== undefined) {
    const sun = scene.add.image(0, 0, UI, 'sun_mark');
    sun.setScale((h * 0.5) / sun.height);
    priceTx = scene.add
      .text(0, 0, num(o.price), {
        fontFamily: FONT,
        fontSize: `${fontSize}px`,
        fontStyle: 'bold',
        color,
      })
      .setOrigin(0.5);
    parts.push(sun, priceTx);
  }
  // 横向排布并整体居中；太宽就缩小
  const gap = 10;
  const total = parts.reduce((a, p) => a + p.displayWidth, 0) + gap * (parts.length - 1);
  const k = Math.min(1, (w - 56) / total);
  let cx = (-total * k) / 2;
  for (const p of parts) {
    p.setScale(p.scaleX * k, p.scaleY * k);
    p.setPosition(cx + p.displayWidth / 2, -4 * s);
    cx += p.displayWidth + gap * k;
  }
  btn.add(parts);

  btn.setSize(w, h);
  btn.setInteractive({ useHandCursor: true });
  let enabled = true;
  let down = false;
  btn.on('pointerdown', () => {
    if (!enabled) return;
    down = true;
    scene.tweens.add({ targets: btn, scale: 0.93, duration: 70, ease: 'Quad.Out' });
  });
  const release = () => {
    down = false;
    scene.tweens.add({ targets: btn, scale: 1, duration: 220, ease: 'Back.Out' });
  };
  btn.on('pointerout', () => down && release());
  btn.on('pointerup', () => {
    if (!enabled || !down) return;
    release();
    Sfx.play('ui_click');
    onClick();
  });

  return Object.assign(btn, {
    label: tx,
    setEnabled(v: boolean) {
      enabled = v;
      btn.setAlpha(v ? 1 : 0.5);
      return btn;
    },
  });
}
export type GameButton = ReturnType<typeof makeButton>;

/** 圆形图标按钮（暂停、主页、声音等）。 */
export function iconButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  frame: string,
  onClick: () => void,
  size = 84,
) {
  const img = scene.add.image(x, y, UI, frame);
  const base = size / img.height;
  img.setScale(base);
  img.setInteractive({ useHandCursor: true });
  // 触控区域比图标大一圈
  if (img.input)
    img.input.hitArea = new Phaser.Geom.Circle(img.width / 2, img.height / 2, img.width * 0.7);
  img.on('pointerdown', () =>
    scene.tweens.add({ targets: img, scale: base * 0.88, duration: 60, ease: 'Quad.Out' }),
  );
  const release = () =>
    scene.tweens.add({ targets: img, scale: base, duration: 200, ease: 'Back.Out' });
  img.on('pointerout', release);
  img.on('pointerup', () => {
    release();
    Sfx.play('ui_click');
    onClick();
  });
  return img;
}

export function soundButton(scene: Phaser.Scene, x: number, y: number, size = 84) {
  const b = iconButton(
    scene,
    x,
    y,
    Sfx.muted ? 'btn_sound_off' : 'btn_sound_on',
    () => b.setFrame(Sfx.toggleMute() ? 'btn_sound_off' : 'btn_sound_on'),
    size,
  );
  return b;
}

/** 奶油色面板（九宫格）。 */
export function makePanel(scene: Phaser.Scene, w: number, h: number) {
  return scene.add.nineslice(0, 0, UI, 'panel', w, h, 44, 44, 44, 44);
}

/** 全屏半透明遮罩，挡住下面的点击。 */
export function dim(scene: Phaser.Scene, alpha = 0.6) {
  const { width: W, height: H } = scene.scale;
  const r = scene.add.rectangle(0, 0, W, H, 0x101a36, alpha).setOrigin(0).setInteractive();
  r.setAlpha(0);
  scene.tweens.add({ targets: r, alpha: 1, duration: 180 });
  return r;
}

export function popIn(scene: Phaser.Scene, target: Phaser.GameObjects.Container, delay = 0) {
  target.setScale(0.6).setAlpha(0);
  scene.tweens.add({ targets: target, scale: 1, alpha: 1, delay, duration: 300, ease: 'Back.Out' });
}

/** Sun 余额胶囊：自动跟随余额变化。SDK 不可用时隐藏。 */
export function sunPill(scene: Phaser.Scene, x: number, y: number) {
  const bg = scene.add.image(0, 0, UI, 'pill_balance').setOrigin(0, 0.5);
  const sun = scene.add.image(34, 0, UI, 'sun_mark').setScale(0.56);
  const tx = scene.add
    .text(72, -2, '', { fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: '#FFF4DC' })
    .setOrigin(0, 0.5);
  const c = scene.add.container(x, y, [bg, sun, tx]).setDepth(500);
  let shown = -1;
  const set = (b: number) => {
    if (shown >= 0 && b !== shown) {
      scene.tweens.add({ targets: sun, scale: 0.75, duration: 120, yoyo: true });
      const from = shown;
      scene.tweens.addCounter({
        from,
        to: b,
        duration: 500,
        onUpdate: (tw) => tx.setText(num(tw.getValue() ?? b)),
        onComplete: () => tx.setText(num(b)),
      });
    } else tx.setText(num(b));
    shown = b;
    fitWidth(tx, 150);
  };
  if (sdkReady()) set(SunSDK.getBalance());
  else c.setVisible(false);
  const off = SunSDK.onBalance(set);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
  return c;
}

const ITEM_ICON: Record<string, string> = {
  revive: 'revive',
  skip_level: 'skip_level',
  extra_moves: 'extra_moves',
  hint: 'hint',
  reroll: 'reroll',
  shield: 'shield',
};

/** 道具按钮：图标 + 名称 + 参考价格（真实价格以大厅确认弹窗为准）。 */
export function spendButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  item: SunItem,
  level: number | undefined,
  onClick: () => void,
  o: ButtonOpts & { text?: string } = {},
) {
  return makeButton(scene, x, y, o.text ?? t(`spend.items.${item}`), onClick, {
    icon: ITEM_ICON[item],
    price: priceOf(item, level),
    width: 460,
    ...o,
  });
}

/** 方形道具图标按钮（三消底栏用）：图标 + 下方价格。 */
export function itemChip(
  scene: Phaser.Scene,
  x: number,
  y: number,
  item: SunItem,
  level: number | undefined,
  onClick: () => void,
  size = 104,
) {
  const icon = scene.add.image(0, 0, UI, ITEM_ICON[item] ?? item);
  icon.setScale(size / icon.height);
  const c = scene.add.container(x, y, [icon]);
  const price = priceOf(item, level);
  if (price !== undefined) {
    const sun = scene.add.image(0, 0, UI, 'sun_mark').setScale(0.24);
    const tx = scene.add
      .text(0, 0, num(price), {
        fontFamily: FONT,
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: INK,
        strokeThickness: 5,
      })
      .setOrigin(0, 0.5);
    const total = sun.displayWidth + 4 + tx.width;
    sun.setPosition(-total / 2 + sun.displayWidth / 2, size / 2 + 20);
    tx.setPosition(-total / 2 + sun.displayWidth + 4, size / 2 + 20);
    c.add([sun, tx]);
  }
  c.setSize(size + 16, size + 60);
  c.setInteractive({ useHandCursor: true });
  let enabled = true;
  c.on('pointerdown', () => {
    if (enabled) scene.tweens.add({ targets: c, scale: 0.9, duration: 60 });
  });
  const release = () => scene.tweens.add({ targets: c, scale: 1, duration: 200, ease: 'Back.Out' });
  c.on('pointerout', release);
  c.on('pointerup', () => {
    if (!enabled) return;
    release();
    Sfx.play('ui_click');
    onClick();
  });
  return Object.assign(c, {
    setEnabled(v: boolean) {
      enabled = v;
      c.setAlpha(v ? 1 : 0.45);
      return c;
    },
  });
}

/** 屏幕中下方的一行提示，自动消失。 */
export function toast(scene: Phaser.Scene, str: string, ms = 1800) {
  const { width: W, height: H } = scene.scale;
  const tx = label(scene, W / 2, H * 0.8, str, { size: 34, wrap: W - 120 }).setDepth(990);
  const bg = scene.add
    .rectangle(W / 2, H * 0.8, tx.width + 56, tx.height + 28, 0x101a36, 0.82)
    .setDepth(989);
  scene.tweens.add({
    targets: [tx, bg],
    alpha: 0,
    delay: ms,
    duration: 300,
    onComplete: () => {
      tx.destroy();
      bg.destroy();
    },
  });
}

/** 三颗星（结算页/关卡选择）。 */
export function starRow(
  scene: Phaser.Scene,
  x: number,
  y: number,
  earned: number,
  size = 72,
  animate = false,
) {
  const c = scene.add.container(x, y);
  for (let i = 0; i < 3; i++) {
    const on = i < earned;
    const dx = (i - 1) * size * 1.08;
    const dy = i === 1 ? -size * 0.14 : 0;
    const empty = scene.add.image(dx, dy, UI, 'star_empty');
    empty.setScale(size / empty.height);
    c.add(empty);
    if (on) {
      const st = scene.add.image(dx, dy, UI, 'star');
      const k = size / st.height;
      st.setScale(animate ? 0 : k);
      c.add(st);
      if (animate) {
        scene.tweens.add({
          targets: st,
          scale: k,
          angle: { from: -90, to: 0 },
          delay: 350 + i * 280,
          duration: 380,
          ease: 'Back.Out',
          onStart: () => Sfx.play('sun_gain', { rate: 1 + i * 0.12 }),
        });
      }
    }
  }
  return c;
}
