import Phaser from 'phaser';
import { FONT } from './fx';
import { Sfx } from './sfx';

export interface ButtonOptions {
  width?: number;
  height?: number;
  /** 主色（十六进制数字），默认橙黄色 */
  color?: number;
  textColor?: string;
  fontSize?: number;
  icon?: string;
}

function shade(color: number, f: number) {
  const c = Phaser.Display.Color.IntegerToColor(color);
  const m = (v: number) => Phaser.Math.Clamp(Math.round(v * f), 0, 255);
  return Phaser.Display.Color.GetColor(m(c.red), m(c.green), m(c.blue));
}

/** 圆角果冻按钮：有阴影、高光、按下回弹和点击音效。 */
export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  label: string,
  onClick: () => void,
  opts: ButtonOptions = {},
) {
  const w = opts.width ?? 360;
  const h = opts.height ?? 104;
  const color = opts.color ?? 0xffb300;
  const r = Math.min(h / 2, 36);

  const g = scene.add.graphics();
  g.fillStyle(0x000000, 0.25).fillRoundedRect(-w / 2, -h / 2 + 12, w, h, r);
  g.fillStyle(shade(color, 0.62), 1).fillRoundedRect(-w / 2, -h / 2 + 8, w, h, r);
  g.fillStyle(color, 1).fillRoundedRect(-w / 2, -h / 2, w, h, r);
  g.fillStyle(0xffffff, 0.28).fillRoundedRect(-w / 2 + 10, -h / 2 + 8, w - 20, h * 0.38, r * 0.7);

  const text = scene.add
    .text(0, -2, (opts.icon ? `${opts.icon} ` : '') + label, {
      fontFamily: FONT,
      fontSize: `${opts.fontSize ?? 44}px`,
      fontStyle: 'bold',
      color: opts.textColor ?? '#4a2500',
    })
    .setOrigin(0.5);
  // 文字太长就缩小，保证不溢出按钮
  const maxW = w - 48;
  if (text.width > maxW) text.setScale(maxW / text.width);

  const btn = scene.add.container(x, y, [g, text]);
  btn.setSize(w, h + 12);
  btn.setInteractive({ useHandCursor: true });
  let enabled = true;

  btn.on('pointerdown', () => {
    if (!enabled) return;
    scene.tweens.add({ targets: btn, scale: 0.93, duration: 70, ease: 'Quad.Out' });
  });
  const release = () =>
    scene.tweens.add({ targets: btn, scale: 1, duration: 220, ease: 'Back.Out' });
  btn.on('pointerout', release);
  btn.on('pointerup', () => {
    if (!enabled) return;
    release();
    Sfx.unlock();
    Sfx.play('click');
    onClick();
  });

  return Object.assign(btn, {
    label: text,
    setEnabled(v: boolean) {
      enabled = v;
      btn.setAlpha(v ? 1 : 0.55);
      return btn;
    },
  });
}

export type GameButton = ReturnType<typeof makeButton>;

/** 半透明圆角面板。 */
export function makePanel(scene: Phaser.Scene, w: number, h: number, color = 0x2a1740) {
  const g = scene.add.graphics();
  g.fillStyle(0x000000, 0.3).fillRoundedRect(-w / 2, -h / 2 + 14, w, h, 44);
  g.fillStyle(color, 0.97).fillRoundedRect(-w / 2, -h / 2, w, h, 44);
  g.lineStyle(6, 0xffc857, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, 44);
  g.fillStyle(0xffffff, 0.06).fillRoundedRect(-w / 2 + 12, -h / 2 + 12, w - 24, h * 0.3, 34);
  return g;
}

/** 弹出动画：从小到大带回弹。 */
export function popIn(scene: Phaser.Scene, target: Phaser.GameObjects.Container, delay = 0) {
  target.setScale(0.6).setAlpha(0);
  scene.tweens.add({ targets: target, scale: 1, alpha: 1, delay, duration: 320, ease: 'Back.Out' });
}
