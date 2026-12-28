import Phaser from 'phaser';
import { Sfx } from './audio';
import { FONT, INK } from './fx';
import { num, t } from './i18n';
import {
  SunSDK,
  canGet,
  freeLeft,
  isAdItem,
  onItemsChange,
  priceOf,
  sdkReady,
  sunLeft,
  type SunItem,
} from './sdk';
import { isMax, setMax } from './max';
import { reportPanelCorner } from './panelcorner';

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
  /** 不显示价格，改显示一个小标签（「Free」「▶ Ad」）。有它时 price 不画 */
  tag?: ItemTag;
}

/** 看广告换道具：按钮上代替价格的标签。free = 这一局送的还没用完；ad = 看一条广告拿 */
export type ItemTag = { kind: 'free'; left: number } | { kind: 'ad' };

/** 这个道具按钮上该显示什么：花 Sun 的返回 undefined（照旧显示价格） */
export function itemTag(item: SunItem): ItemTag | undefined {
  if (!isAdItem(item)) return undefined;
  const left = freeLeft(item);
  if (left > 0) return { kind: 'free', left };
  // 还能花 Sun 买：按钮上照旧标价格，看视频的选项在确认弹窗里
  return sunLeft(item) > 0 ? undefined : { kind: 'ad' };
}

/** 画标签：「Free ×2」是一段字；「▶ Ad」是一个小三角加字。返回的部件从左到右排。 */
function tagParts(scene: Phaser.Scene, tag: ItemTag, fontSize: number, color: string) {
  const style = { fontFamily: FONT, fontSize: `${fontSize}px`, fontStyle: 'bold', color };
  if (tag.kind === 'free') {
    const str = tag.left > 1 ? `${t('spend.free')} ×${tag.left}` : t('spend.free');
    return [scene.add.text(0, 0, str, style).setOrigin(0.5)];
  }
  const h = fontSize * 0.72;
  const tri = scene.add
    .triangle(0, 0, 0, 0, 0, h, h * 0.9, h / 2, Phaser.Display.Color.HexStringToColor(color).color)
    .setOrigin(0.5);
  return [tri, scene.add.text(0, 0, t('spend.ad'), style).setOrigin(0.5)];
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
  const parts: Array<
    Phaser.GameObjects.Image | Phaser.GameObjects.Text | Phaser.GameObjects.Triangle
  > = [];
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
  if (o.tag) parts.push(...tagParts(scene, o.tag, fontSize, color));
  else if (o.price !== undefined) {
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
  // 触控区域比图标大一圈。圆形热区必须同时给 Circle.Contains：
  // 只换 hitArea 会沿用默认的 Rectangle.Contains，圆没有 width/height，永远判定不中。
  img.setInteractive({
    hitArea: new Phaser.Geom.Circle(img.width / 2, img.height / 2, img.width * 0.7),
    hitAreaCallback: Phaser.Geom.Circle.Contains,
    useHandCursor: true,
  });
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

/**
 * 结算面板角上的圆按钮：骑在面板的左上角（回主页）。主按钮因此能居中，不用为了给它让位置往旁边挪。
 * top = 面板上沿（相对容器）。右上角留给大厅的活动金蛋（左上角的按钮顺带把位置报给大厅，见 panelcorner.ts），
 * 所以第二颗按钮（重玩）用 'left2'，排在回主页的右边。
 */
export function cornerButton(
  scene: Phaser.Scene,
  side: 'left' | 'left2',
  panelWidth: number,
  top: number,
  frame: string,
  onClick: () => void,
) {
  const edge = panelWidth / 2 - 24;
  const x = side === 'left' ? -edge : -edge + 96;
  const b = iconButton(scene, x, top + 24, frame, onClick, 84);
  if (side === 'left') reportPanelCorner(scene, b, () => ({ x: edge, y: top + 24, size: 84 }));
  return b;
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

export function musicButton(scene: Phaser.Scene, x: number, y: number, size = 84) {
  const b = iconButton(
    scene,
    x,
    y,
    Sfx.musicOff ? 'btn_music_off' : 'btn_music_on',
    () => b.setFrame(Sfx.toggleMusic() ? 'btn_music_off' : 'btn_music_on'),
    size,
  );
  return b;
}

/**
 * 音乐 + 声音两个开关。(x, y) 是声音按钮的位置，音乐按钮放在它的 dir 方向（默认左边）。
 * 返回一个容器，可直接 setDepth / 加进面板。
 */
export function audioButtons(
  scene: Phaser.Scene,
  x: number,
  y: number,
  size = 84,
  dir: 'left' | 'right' | 'down' = 'left',
) {
  const gap = size * 1.18;
  const mx = dir === 'left' ? x - gap : dir === 'right' ? x + gap : x;
  const my = dir === 'down' ? y + gap : y;
  return scene.add.container(0, 0, [
    musicButton(scene, mx, my, size),
    soundButton(scene, x, y, size),
  ]);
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

/** 游戏主页左上角的「更多游戏」：和余额胶囊同一个样子，点了请大厅打开游戏列表。 */
export function moreGamesPill(scene: Phaser.Scene, x: number, y: number) {
  const bg = scene.add.image(0, 0, UI, 'pill_balance').setOrigin(0, 0.5);
  const grid = scene.add.graphics();
  // 四宫格图标：金色、深蓝描边，和按钮图标一个画法
  for (const [i, color] of [0xffc93c, 0xff9f1c, 0xff9f1c, 0xffc93c].entries()) {
    const gx = 15 + (i % 2) * 20;
    const gy = -19 + Math.floor(i / 2) * 20;
    grid.fillStyle(0x1d2b53).fillRoundedRect(gx - 2, gy - 2, 21, 21, 7);
    grid.fillStyle(color).fillRoundedRect(gx + 1, gy + 1, 15, 15, 4);
  }
  const tx = scene.add
    .text(66, -1, t('common.moreGames'), {
      fontFamily: FONT,
      fontSize: '30px',
      fontStyle: 'bold',
      color: '#FFF4DC',
    })
    .setOrigin(0, 0.5);
  fitWidth(tx, bg.width - 66 - 18);
  const c = scene.add.container(x, y, [bg, grid, tx]).setDepth(500);
  c.setVisible(sdkReady());
  bg.setInteractive({ useHandCursor: true });
  const press = (alpha: number) => () => c.setAlpha(alpha);
  bg.on('pointerdown', press(0.75));
  bg.on('pointerout', press(1));
  bg.on('pointerup', () => {
    c.setAlpha(1);
    Sfx.play('ui_click');
    SunSDK.openGames();
  });
  return c;
}

const ITEM_ICON: Record<string, string> = {
  revive: 'revive',
  skip_level: 'skip_level',
  extra_moves: 'extra_moves',
  hint: 'hint',
  reroll: 'reroll',
  shield: 'shield',
  unlock: 'shield',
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
    tag: itemTag(item),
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
  // 图标下面那一行：☀ 价格，或者「Free」「▶ Ad」（看广告换道具时，用掉免费的之后会换）
  let under: Phaser.GameObjects.GameObject[] = [];
  const stroke = { stroke: INK, strokeThickness: 5 };
  const drawUnder = () => {
    under.forEach((o) => o.destroy());
    under = [];
    const ty = size / 2 + 20;
    const tag = itemTag(item);
    if (tag) {
      const parts = tagParts(scene, tag, 26, '#ffffff');
      for (const p of parts) if (p instanceof Phaser.GameObjects.Text) p.setStyle(stroke);
      const total = parts.reduce((a, p) => a + p.displayWidth, 0) + 6 * (parts.length - 1);
      let cx = -total / 2;
      for (const p of parts) {
        p.setPosition(cx + p.displayWidth / 2, ty);
        cx += p.displayWidth + 6;
      }
      under = parts;
    } else {
      const price = priceOf(item, level);
      if (price === undefined) return;
      const sun = scene.add.image(0, 0, UI, 'sun_mark').setScale(0.24);
      const tx = scene.add
        .text(0, 0, num(price), {
          fontFamily: FONT,
          fontSize: '26px',
          fontStyle: 'bold',
          color: '#ffffff',
          ...stroke,
        })
        .setOrigin(0, 0.5);
      const total = sun.displayWidth + 4 + tx.width;
      sun.setPosition(-total / 2 + sun.displayWidth / 2, ty);
      tx.setPosition(-total / 2 + sun.displayWidth + 4, ty);
      under = [sun, tx];
    }
    c.add(under);
  };
  drawUnder();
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
  // 游戏说能不能用（wanted）之外，走广告的道具还要看这一局拿不拿得到（送的用完、广告次数也用完就灰掉）
  let wanted = true;
  const apply = () => {
    enabled = wanted && (!isAdItem(item) || canGet(item));
    c.setAlpha(enabled ? 1 : 0.45);
  };
  const off = onItemsChange(() => {
    if (!c.scene) return;
    drawUnder();
    apply();
  });
  c.once('destroy', off);
  apply();
  return Object.assign(c, {
    setEnabled(v: boolean) {
      wanted = v;
      apply();
      return c;
    },
  });
}

/** 每个场景当前那条提示的清理函数：新提示出来时先撤掉旧的，两行字不会叠在一起。 */
const activeToast = new WeakMap<Phaser.Scene, () => void>();

/** 屏幕中下方的一行提示，自动消失。 */
export function toast(scene: Phaser.Scene, str: string, ms = 1800) {
  activeToast.get(scene)?.();
  const { width: W, height: H } = scene.scale;
  const tx = label(scene, W / 2, H * 0.8, str, { size: 34, wrap: W - 120 }).setDepth(990);
  const bg = scene.add
    .rectangle(W / 2, H * 0.8, tx.width + 56, tx.height + 28, 0x101a36, 0.82)
    .setDepth(989);
  const drop = () => {
    tx.destroy();
    bg.destroy();
  };
  const fade = scene.tweens.add({
    targets: [tx, bg],
    alpha: 0,
    delay: ms,
    duration: 300,
    onComplete: drop,
  });
  activeToast.set(scene, () => {
    fade.remove();
    drop();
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

/**
 * 竞猜游戏的 MAX 开关：放在 Sun 余额右边的红色按钮，点一下切到 Max 版（押注翻倍）、再点切回。
 * 打开时按钮是亮红色 + 金边并呼吸发光，整个画面四周加一圈红色光框。
 * canToggle 返回 false（对局进行中）时不切换，只提示。切换后重启场景，重新读配置。
 */
export function maxToggle(
  scene: Phaser.Scene,
  gameId: string,
  o: { x?: number; y?: number; canToggle?: () => boolean } = {},
) {
  const { width: W, height: H } = scene.scale;
  const on = isMax(gameId);
  const w = 150;
  const h = 64;
  const c = scene.add.container(o.x ?? 270 + w / 2, o.y ?? 56).setDepth(500);
  const g = scene.add.graphics();
  if (on) {
    g.fillStyle(0xff2d2d, 0.45).fillRoundedRect(-w / 2 - 9, -h / 2 - 9, w + 18, h + 18, 26);
    g.fillStyle(0x1d2b53, 1).fillRoundedRect(-w / 2 - 4, -h / 2, w + 8, h + 8, 20);
    g.fillStyle(0xffc93c, 1).fillRoundedRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8, 20);
    g.fillGradientStyle(0xff5a4a, 0xff5a4a, 0xc8102e, 0xc8102e, 1).fillRoundedRect(
      -w / 2,
      -h / 2,
      w,
      h,
      17,
    );
  } else {
    g.fillStyle(0x1d2b53, 1).fillRoundedRect(-w / 2 - 3, -h / 2 + 1, w + 6, h + 6, 19);
    g.fillGradientStyle(0xd62839, 0xd62839, 0x8e0f1f, 0x8e0f1f, 1).fillRoundedRect(
      -w / 2,
      -h / 2,
      w,
      h,
      17,
    );
  }
  g.fillStyle(0xffffff, on ? 0.28 : 0.14).fillRoundedRect(
    -w / 2 + 8,
    -h / 2 + 5,
    w - 16,
    h / 2 - 8,
    10,
  );
  c.add(g);
  c.add(
    label(scene, -14, -2, 'MAX', {
      size: 36,
      color: on ? '#FFFFFF' : '#FFD9D4',
      strokeThickness: 6,
    }),
  );
  c.add(
    label(scene, 46, -2, '×2', {
      size: 28,
      color: on ? '#FFE27A' : '#FFB3AB',
      strokeThickness: 5,
    }),
  );

  if (on) {
    scene.tweens.add({
      targets: c,
      scale: 1.06,
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    // Max 版的红色氛围：顶部红色渐变 + 画面四周红色光框
    const top = scene.add.graphics().setDepth(1);
    top.fillGradientStyle(0xff1f3d, 0xff1f3d, 0xff1f3d, 0xff1f3d, 0.42, 0.42, 0, 0);
    top.fillRect(0, 0, W, 220);
    const frame = scene.add.graphics().setDepth(480);
    for (let k = 0; k < 6; k++) {
      frame.lineStyle(6, 0xff1f3d, 0.85 - k * 0.14);
      frame.strokeRect(k * 6 + 3, k * 6 + 3, W - k * 12 - 6, H - k * 12 - 6);
    }
    scene.tweens.add({
      targets: frame,
      alpha: 0.55,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  c.setSize(w + 16, h + 16);
  c.setInteractive({ useHandCursor: true });
  c.on('pointerup', () => {
    if (o.canToggle && !o.canToggle()) {
      toast(scene, t('wager.maxBusy'));
      return;
    }
    Sfx.play('ui_click');
    setMax(gameId, !on);
    const flash = scene.add
      .rectangle(0, 0, W, H, on ? 0x1d2b53 : 0xff2d2d, 0)
      .setOrigin(0)
      .setDepth(995);
    const big = label(scene, W / 2, H / 2, on ? t('wager.maxOff') : t('wager.maxOn'), {
      size: 72,
      color: on ? '#FFFFFF' : '#FFE27A',
      strokeThickness: 12,
    })
      .setDepth(996)
      .setScale(0.4);
    scene.tweens.add({ targets: flash, fillAlpha: 0.45, duration: 160 });
    scene.tweens.add({
      targets: big,
      scale: 1,
      duration: 220,
      ease: 'Back.Out',
      onComplete: () => scene.time.delayedCall(260, () => scene.scene.restart()),
    });
  });
  return c;
}
