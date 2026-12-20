import Phaser from 'phaser';
import { type StageGameDef } from '../../_kit/src/stageui';
import { label } from '../../_kit/src/ui';
import { ENDLESS_FROM } from './logic/stage';

export const DEF: StageGameDef = {
  gameId: 'kancha',
  atlas: 'kancha',
  bg: 'bg_kancha',
  title: ['Kancha', 'Blast'],
  endlessFrom: ENDLESS_FROM,
  tint: 0x10081c,
  party: true,
  showcase(scene: Phaser.Scene, y: number) {
    // 一面小砖墙 + 一串弹珠从弹弓飞出去
    const W = scene.scale.width;
    const nums = [12, 7, 25, 3, 18];
    nums.forEach((n, i) => {
      const x = W / 2 + (i - 2) * 100;
      const yy = y - 70 + (i % 2) * 20;
      const b = scene.add
        .image(x, yy, 'kancha', `brick_${Math.min(5, Math.floor(n / 5))}`)
        .setScale(0);
      const tx = label(scene, x, yy, String(n), { size: 40, color: '#FFFFFF' }).setScale(0);
      scene.tweens.add({
        targets: [b, tx],
        scale: 1,
        delay: 150 + i * 80,
        duration: 360,
        ease: 'Back.Out',
      });
    });
    scene.add.image(W / 2, y + 110, 'kancha', 'sling').setScale(0.9);
    for (let i = 0; i < 6; i++) {
      const m = scene.add.image(W / 2, y + 80, 'kancha', `marble_${i}`).setScale(0.9);
      scene.tweens.add({
        targets: m,
        x: W / 2 + (i - 2.5) * 70,
        y: y - 10,
        duration: 700,
        delay: 400 + i * 120,
        repeat: -1,
        repeatDelay: 900,
        ease: 'Quad.Out',
        onRepeat: () => m.setPosition(W / 2, y + 80),
      });
    }
  },
};
