import Phaser from 'phaser';
import { type StageGameDef } from '../../_kit/src/stageui';
import { ENDLESS_FROM } from './logic/stage';

export const DEF: StageGameDef = {
  gameId: 'gaon',
  atlas: 'gaon',
  bg: 'bg_gaon',
  title: ['Gaon', 'Raste'],
  party: true,
  endlessFrom: ENDLESS_FROM,
  tint: 0x24401c,
  showcase(scene: Phaser.Scene, y: number) {
    // 一条弯弯的土路：左边蓝色人家，右边井，一位村民顶着水罐来回走
    const W = scene.scale.width;
    const g = scene.add.graphics();
    const pts = [
      new Phaser.Math.Vector2(W / 2 - 200, y + 40),
      new Phaser.Math.Vector2(W / 2 - 80, y + 90),
      new Phaser.Math.Vector2(W / 2 + 70, y - 10),
      new Phaser.Math.Vector2(W / 2 + 190, y + 30),
    ];
    const curve = new Phaser.Curves.Spline(pts);
    g.lineStyle(58, 0x8a5a34, 0.55);
    curve.draw(g, 64);
    g.lineStyle(44, 0xd9a66a, 1);
    curve.draw(g, 64);
    g.lineStyle(12, 0xebc48e, 0.8);
    curve.draw(g, 64);
    scene.add
      .image(W / 2 - 210, y + 20, 'gaon', 'house_0')
      .setScale(0.95)
      .setOrigin(0.5, 0.85);
    scene.add
      .image(W / 2 + 205, y + 10, 'gaon', 'site_0')
      .setScale(0.95)
      .setOrigin(0.5, 0.8);
    scene.add.image(W / 2 + 40, y - 120, 'gaon', 'tree_1').setScale(0.9);
    scene.add.image(W / 2 - 60, y + 170, 'gaon', 'tree_0').setScale(0.7);
    const v = scene.add.image(0, 0, 'gaon', 'vil_0_1').setScale(1.1).setOrigin(0.5, 0.9);
    const p = { t: 0 };
    let lastX = 0;
    scene.tweens.add({
      targets: p,
      t: 1,
      duration: 3200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
      onUpdate: () => {
        const q = curve.getPoint(0.12 + p.t * 0.76);
        v.setPosition(q.x, q.y + 6 - Math.abs(Math.sin(p.t * 40)) * 5);
        if (Math.abs(q.x - lastX) > 0.3) v.setFlipX(q.x < lastX);
        lastX = q.x;
      },
    });
    const icon = scene.add.image(W / 2 + 205, y - 110, 'gaon', 'icon_0').setScale(0.9);
    scene.tweens.add({
      targets: icon,
      y: y - 124,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
  },
};
