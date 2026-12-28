import Phaser from 'phaser';
import { type StageGameDef } from '../../_kit/src/stageui';
import { ENDLESS_FROM, MAX_STAGE } from './logic/stage';

export const DEF: StageGameDef = {
  gameId: 'jet',
  atlas: 'jet',
  bg: 'bg_jet_1',
  title: ['Jugaad', 'Jet'],
  party: true,
  endlessFrom: ENDLESS_FROM,
  maxStage: MAX_STAGE,
  tagline: 'bottom',
  tint: 0x0e2a5a,
  showcase(scene: Phaser.Scene, y: number) {
    // 主角从下面飞上来开火，几个雾霾机器人在上面晃，被打中冒烟
    const W = scene.scale.width;
    const foes = ['e_puff', 'e_gunner', 'e_zig'];
    foes.forEach((f, i) => {
      const x = W / 2 + (i - 1) * 190;
      const e = scene.add.image(x, y - 150, 'jet', f).setScale(0);
      scene.tweens.add({
        targets: e,
        scale: 0.9,
        delay: 200 + i * 120,
        duration: 380,
        ease: 'Back.Out',
      });
      scene.tweens.add({
        targets: e,
        y: y - 170,
        x: x + 14,
        duration: 900 + i * 150,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    });
    const jet = scene.add.image(W / 2, y + 200, 'jet', 'jet').setScale(0.8);
    const flame = scene.add.image(W / 2, y + 200 + 66, 'jet', 'flame_0').setScale(0.75);
    scene.tweens.add({ targets: [jet], y: y + 10, duration: 700, ease: 'Back.Out' });
    scene.tweens.add({ targets: [flame], y: y + 76, duration: 700, ease: 'Back.Out' });
    scene.tweens.add({ targets: flame, scaleY: 1.2, duration: 90, yoyo: true, repeat: -1 });
    scene.tweens.add({
      targets: [jet, flame],
      x: '+=40',
      duration: 1400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
      delay: 700,
    });
    scene.time.addEvent({
      delay: 140,
      loop: true,
      callback: () => {
        for (const dx of [-14, 14]) {
          const b = scene.add.image(jet.x + dx, jet.y - 50, 'jet', 'b_spark').setScale(0.8);
          scene.tweens.add({
            targets: b,
            y: y - 190,
            alpha: 0.2,
            duration: 420,
            onComplete: () => b.destroy(),
          });
        }
      },
    });
  },
};
