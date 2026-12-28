import Phaser from 'phaser';
import { loadProgress, type StageGameDef } from '../../_kit/src/stageui';
import { LATE } from './late';
import { ENDLESS_FROM, MAX_STAGE } from './logic/stage';

export const DEF: StageGameDef = {
  gameId: 'jod',
  atlas: 'jod',
  bg: 'bg_jod',
  title: ['Laddu', 'Jod'],
  party: true,
  endlessFrom: ENDLESS_FROM,
  maxStage: MAX_STAGE,
  tint: 0x3a1a08,
  showcase(scene: Phaser.Scene, y: number) {
    // 怪物和后半段的图在后台下：老玩家马上下，新玩家等菜单稳了再下，不抢首屏
    const next = loadProgress('jod', MAX_STAGE).cleared + 1;
    scene.time.delayedCall(next > 3 ? 200 : 3000, () => LATE.prefetch(scene.game, next));
    // 合成链：1 → 12 级甜点，两行
    const W = scene.scale.width;
    for (let i = 0; i < 12; i++) {
      const row = Math.floor(i / 6);
      const x = W / 2 + ((i % 6) - 2.5) * 104;
      const img = scene.add.image(x, y - 60 + row * 120, 'jod', `t_${i + 1}`).setScale(0);
      scene.tweens.add({
        targets: img,
        scale: 0.62,
        delay: 200 + i * 70,
        duration: 360,
        ease: 'Back.Out',
      });
      scene.tweens.add({
        targets: img,
        y: img.y - 10,
        duration: 900 + i * 60,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
        delay: i * 50,
      });
    }
  },
};
