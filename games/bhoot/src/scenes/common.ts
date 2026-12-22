import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { label, UI } from '../../../_kit/src/ui';
import type { GhostKind } from '../logic/world';
import type { ChapterId } from '../logic/stage';

export const A = 'bhoot';
export const AU = 'bhoot_ui';
export type Img = Phaser.GameObjects.Image;

/** 图里身体的半径（像素）：画面缩放 = 逻辑半径 × ART_K / 这个值。 */
export const ART_R: Record<GhostKind, number> = {
  chhota: 50,
  chotli: 44,
  matka: 54,
  lamboo: 62,
  jhaadu: 60,
  gubbara: 72,
  lalten: 58,
  thooki: 58,
  ullu: 38,
  boss: 150,
};
export const ART_K = 1.42;

/** 每章的主题色：蒙版、标题、卡片强调色。 */
export const CH_TINT: Record<ChapterId, number> = {
  gali: 0xff9f5a,
  imli: 0x7fb8ff,
  talab: 0x5fe0d0,
  haveli: 0xb58cff,
  mela: 0xff7fc0,
};

/** 背景铺满整屏（手机越长画面越高，按高度等比放大、左右裁掉一点）+ 顶部前景。 */
export function addChapterBg(scene: Phaser.Scene, ch: ChapterId, fgAlpha = 1) {
  const { width: W, height: H } = scene.scale;
  const bg = scene.add.image(W / 2, H, `bg_bhoot_${ch}`).setOrigin(0.5, 1);
  bg.setScale(Math.max(W / bg.width, H / bg.height));
  const fg = scene.add
    .image(W / 2, 0, `fg_${ch}`)
    .setOrigin(0.5, 0)
    .setDepth(4)
    .setAlpha(fgAlpha);
  fg.setScale(W / fg.width);
  // 前景轻轻摆：彩旗、树叶"活着"
  scene.tweens.add({
    targets: fg,
    scaleY: fg.scaleY * 1.035,
    duration: 2600,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.InOut',
  });
  return { bg, fg };
}

/** 圆形的 AU 图集按钮：图标 + 右下角角标。 */
export function roundButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  frame: string,
  size: number,
  onTap: () => void,
) {
  const g = scene.add.graphics();
  const r = size / 2;
  g.fillStyle(0x0c1230, 0.55).fillCircle(0, 4, r + 2);
  g.fillStyle(0x2b2f6e, 0.95).fillCircle(0, 0, r);
  g.fillStyle(0xffffff, 0.12).fillEllipse(0, -r * 0.42, r * 1.35, r * 0.8);
  g.lineStyle(4, 0xffc93c, 0.95).strokeCircle(0, 0, r);
  g.lineStyle(2, 0x7a4a12, 0.8).strokeCircle(0, 0, r - 4);
  const icon = scene.add.image(0, 0, AU, frame);
  icon.setScale((size * 0.8) / Math.max(icon.width, icon.height));
  const badge = scene.add.graphics();
  const tx = label(scene, r * 0.68, r * 0.66, '', { size: 26, color: '#FFFFFF' });
  const sun = scene.add
    .image(r * 0.68, r * 0.66, UI, 'sun_mark')
    .setScale(0.36)
    .setVisible(false);
  const c = scene.add.container(x, y, [g, icon, badge, sun, tx]);
  c.setSize(size + 14, size + 14).setInteractive({ useHandCursor: true });
  const back = () => scene.tweens.add({ targets: c, scale: 1, duration: 200, ease: 'Back.Out' });
  let down = false;
  c.on('pointerdown', () => {
    down = true;
    scene.tweens.add({ targets: c, scale: 0.9, duration: 60 });
  });
  c.on('pointerout', () => {
    if (down) back();
    down = false;
  });
  c.on('pointerup', () => {
    if (!down) return;
    down = false;
    back();
    onTap();
  });
  let shown = '';
  return Object.assign(c, {
    icon,
    /** 数量角标；buy = 没有了但可以花 Sun 补（显示太阳）。 */
    count(n: number, buy: boolean) {
      const key = `${n}${buy}`;
      if (key === shown) return;
      const up = shown !== '' && n > parseInt(shown, 10);
      shown = key;
      badge.clear();
      badge.fillStyle(n > 0 ? 0xe84a7f : 0x1d2b53, 1).fillCircle(r * 0.68, r * 0.68, 19);
      badge.lineStyle(3, 0xffffff, 0.95).strokeCircle(r * 0.68, r * 0.68, 19);
      tx.setText(n > 0 ? `${n}` : '').setVisible(n > 0);
      sun.setVisible(n <= 0 && buy);
      badge.setVisible(n > 0 || buy);
      icon.setAlpha(n > 0 ? 1 : 0.55);
      if (up)
        scene.tweens.add({ targets: icon, scale: icon.scale * 1.35, duration: 120, yoyo: true });
    },
  });
}
export type RoundButton = ReturnType<typeof roundButton>;

/** 同一个音效限频 + 变体（shoot/shoot2/shoot3 …），免得几十只鬼同时挨打时糊成一片。 */
const lastAt = new Map<string, number>();
export function sfx(key: string, gap = 0, volume = 0.8, variants = 1, spread = 0.06) {
  const now = performance.now();
  if (now - (lastAt.get(key) ?? -1e9) < gap) return;
  lastAt.set(key, now);
  const v = variants > 1 ? 1 + Math.floor(Math.random() * variants) : 1;
  Sfx.play(v > 1 ? `${key}${v}` : key, { volume, rate: 1 + (Math.random() * 2 - 1) * spread });
}
