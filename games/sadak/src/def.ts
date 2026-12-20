import Phaser from 'phaser';
import { type StageGameDef } from '../../_kit/src/stageui';
import { ENDLESS_FROM } from './logic/stage';

export const DEF: StageGameDef = {
  gameId: 'sadak',
  atlas: 'sadak',
  bg: 'bg_fields',
  title: ['Sadak', 'Rush'],
  party: true,
  endlessFrom: ENDLESS_FROM,
  tint: 0x10204a,
  showcase(scene: Phaser.Scene, y: number) {
    // 一段往远处收窄的公路，主角摩托压弯超过一辆彩绘卡车
    const W = scene.scale.width;
    const g = scene.add.graphics();
    const top = y - 105;
    const bot = y + 125;
    g.fillStyle(0x4a4f63, 1).fillPoints(
      [
        { x: W / 2 - 30, y: top },
        { x: W / 2 + 30, y: top },
        { x: W / 2 + 230, y: bot },
        { x: W / 2 - 230, y: bot },
      ],
      true,
    );
    for (let i = 0; i < 6; i++) {
      const t0 = i / 6;
      const t1 = t0 + 0.07;
      const yy0 = top + (bot - top) * t0 * t0;
      const yy1 = top + (bot - top) * t1 * t1;
      g.fillStyle(0xffffff, 0.9).fillRect(W / 2 - 3 - t0 * 6, yy0, 6 + t0 * 12, yy1 - yy0);
    }
    const truck = scene.add
      .image(W / 2 + 70, y + 10, 'sadak', 'truck')
      .setScale(0.42)
      .setOrigin(0.5, 1);
    scene.tweens.add({
      targets: truck,
      y: y - 15,
      scale: 0.34,
      duration: 2200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    const bike = scene.add
      .image(W / 2 - 90, y + 125, 'sadak', 'bike0_l')
      .setScale(0.62)
      .setOrigin(0.5, 1);
    scene.tweens.add({
      targets: bike,
      x: W / 2 - 30,
      angle: 6,
      duration: 1100,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
  },
};
