/**
 * 新手引导的手指 + 提示气泡。手指是运行时画的贴图（不占图集）。
 */
import Phaser from 'phaser';
import { FONT, INK } from '../../../_kit/src/fx';
import { ring } from '../../../_kit/src/fx2';
import { GOLD_N } from './art';

const TEX = 'shaadi-finger';

function ensureTexture(scene: Phaser.Scene) {
  if (scene.textures.exists(TEX)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  // 一只指向左上的手：手掌 + 食指 + 袖口（Ink 描边、左上高光）
  const ink = 0x1d2b53;
  g.fillStyle(ink, 1);
  g.fillRoundedRect(22, 2, 30, 74, 15);
  g.fillRoundedRect(10, 52, 76, 64, 26);
  g.fillRoundedRect(20, 104, 58, 34, 10);
  g.fillStyle(0xffd8b0, 1);
  g.fillRoundedRect(26, 6, 22, 70, 11);
  g.fillRoundedRect(14, 56, 68, 56, 22);
  g.fillStyle(0xf0b98a, 1);
  g.fillRoundedRect(52, 60, 26, 48, 12);
  g.fillStyle(0xe84a7f, 1);
  g.fillRoundedRect(24, 108, 50, 26, 8);
  g.fillStyle(0xffffff, 0.55);
  g.fillRoundedRect(30, 10, 7, 40, 4);
  g.fillRoundedRect(20, 62, 10, 26, 5);
  g.lineStyle(2, 0xc98a62, 1);
  g.lineBetween(44, 64, 44, 92);
  g.lineBetween(60, 64, 60, 92);
  g.generateTexture(TEX, 96, 142);
  g.destroy();
}

export class Finger {
  private hand: Phaser.GameObjects.Image;
  private bubble: Phaser.GameObjects.Container;
  private bubbleBg: Phaser.GameObjects.Graphics;
  private bubbleTx: Phaser.GameObjects.Text;
  private tw: Phaser.Tweens.Tween[] = [];
  private timer: Phaser.Time.TimerEvent | null = null;
  key = '';

  constructor(
    private scene: Phaser.Scene,
    depth = 1500,
  ) {
    ensureTexture(scene);
    this.hand = scene.add
      .image(0, 0, TEX)
      .setOrigin(0.3, 0.02)
      .setDepth(depth + 1)
      .setVisible(false);
    this.hand.setScale(0.8);
    this.bubbleBg = scene.add.graphics();
    this.bubbleTx = scene.add
      .text(0, 0, '', {
        fontFamily: FONT,
        fontSize: '28px',
        fontStyle: 'bold',
        color: INK,
        align: 'center',
        wordWrap: { width: 460, useAdvancedWrap: true },
      })
      .setOrigin(0.5);
    this.bubble = scene.add
      .container(0, 0, [this.bubbleBg, this.bubbleTx])
      .setDepth(depth)
      .setVisible(false);
  }

  private clear() {
    this.tw.forEach((t) => t.stop());
    this.tw = [];
    this.timer?.remove();
    this.timer = null;
  }

  hide() {
    this.clear();
    this.key = '';
    this.hand.setVisible(false);
    this.bubble.setVisible(false);
  }

  /** 气泡（y 处，居中） */
  say(text: string, y: number) {
    if (!text) {
      this.bubble.setVisible(false);
      return;
    }
    const W = this.scene.scale.width;
    this.bubbleTx.setText(text);
    const w = Math.min(520, this.bubbleTx.width + 56);
    const h = this.bubbleTx.height + 34;
    const g = this.bubbleBg.clear();
    g.fillStyle(0x1d2b53, 0.3).fillRoundedRect(-w / 2 + 4, -h / 2 + 6, w, h, 22);
    g.fillStyle(0x1d2b53, 1).fillRoundedRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6, 24);
    g.fillStyle(0xfff8ea, 1).fillRoundedRect(-w / 2, -h / 2, w, h, 22);
    g.lineStyle(3, GOLD_N, 1).strokeRoundedRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 18);
    this.bubble
      .setPosition(W / 2, y)
      .setVisible(true)
      .setScale(0.8)
      .setAlpha(0);
    this.scene.tweens.add({
      targets: this.bubble,
      scale: 1,
      alpha: 1,
      duration: 260,
      ease: 'Back.Out',
    });
  }

  /** 指着 (x, y) 一下一下点 */
  tap(x: number, y: number, key: string) {
    if (this.key === key) return;
    this.clear();
    this.key = key;
    this.hand
      .setVisible(true)
      .setPosition(x + 10, y + 14)
      .setAlpha(1)
      .setAngle(-12);
    this.tw.push(
      this.scene.tweens.add({
        targets: this.hand,
        x: x + 22,
        y: y + 34,
        duration: 420,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      }),
    );
    this.timer = this.scene.time.addEvent({
      delay: 840,
      loop: true,
      callback: () =>
        ring(this.scene, x, y, { color: 0xffffff, from: 10, to: 60, ms: 420, depth: 1490 }),
    });
  }

  /** 从 a 拖到 b，循环 */
  drag(a: { x: number; y: number }, b: { x: number; y: number }, key: string) {
    if (this.key === key) return;
    this.clear();
    this.key = key;
    const h = this.hand.setVisible(true).setAngle(-12);
    const loop = () => {
      h.setPosition(a.x + 10, a.y + 14)
        .setAlpha(0)
        .setScale(0.9);
      this.tw.push(
        this.scene.tweens.chain({
          targets: h,
          tweens: [
            { alpha: 1, scale: 0.8, duration: 260 },
            { x: b.x + 10, y: b.y + 14, duration: 760, ease: 'Cubic.InOut' },
            { alpha: 0, duration: 260, delay: 200 },
          ],
          onComplete: () => {
            if (this.key === key) this.timer = this.scene.time.delayedCall(260, loop);
          },
        }) as unknown as Phaser.Tweens.Tween,
      );
    };
    loop();
  }
}
