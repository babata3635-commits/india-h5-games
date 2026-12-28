import Phaser from 'phaser';
import { loadProgress, type StageGameDef } from '../../_kit/src/stageui';
import { label } from '../../_kit/src/ui';
import { LATE } from './late';
import { ENDLESS_FROM, MAX_STAGE } from './logic/stage';

export const DEF: StageGameDef = {
  gameId: 'kancha',
  atlas: 'kancha',
  bg: 'bg_kancha',
  menuBg: 'bg_kancha_menu',
  title: ['Kancha', 'Blast'],
  endlessFrom: ENDLESS_FROM,
  maxStage: MAX_STAGE,
  tint: 0x10081c,
  party: true,
  showcase(scene: Phaser.Scene, y: number) {
    // 怪物和后半段的图在后台下：老玩家马上下，新玩家等菜单稳了再下，不抢首屏
    const next = loadProgress('kancha', MAX_STAGE).cleared + 1;
    scene.time.delayedCall(next > 3 ? 200 : 3000, () => LATE.prefetch(scene.game, next));
    // 环境动画：巷子上空的串灯一闪一闪（灯泡位置来自 content/art/pipeline/menu-bg/kancha.py），几粒光尘慢慢往上飘
    const BULBS = [
      [21, 488],
      [52, 496],
      [82, 502],
      [113, 505],
      [144, 505],
      [175, 503],
      [206, 498],
      [237, 491],
      [268, 482],
      [298, 470],
      [329, 455],
      [391, 457],
      [422, 473],
      [452, 486],
      [483, 497],
      [514, 505],
      [545, 510],
      [576, 513],
      [607, 514],
      [638, 511],
      [668, 506],
      [699, 498],
    ];
    const lights = scene.add.container(0, 0);
    scene.children.moveTo(lights, 2); // 紧贴背景，压在标题后面
    const warm = [0xffd166, 0xff7aa8, 0x7cf0e0, 0xffb04a];
    BULBS.forEach(([bx, by], i) => {
      const g = scene.add
        .image(bx!, by!, 'kancha', 'dot')
        .setScale(1.8)
        .setTint(warm[(i + 1) % 4]!)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.15);
      lights.add(g);
      scene.tweens.add({
        targets: g,
        alpha: 0.85,
        scale: 2.3,
        duration: 500 + (i % 5) * 140,
        delay: (i * 233) % 1400,
        yoyo: true,
        repeat: -1,
        repeatDelay: 600 + (i % 3) * 400,
        ease: 'Sine.InOut',
      });
    });
    scene.time.addEvent({
      delay: 420,
      loop: true,
      callback: () => {
        const m = scene.add
          .image(
            Phaser.Math.Between(20, scene.scale.width - 20),
            scene.scale.height - 560,
            'kancha',
            'dot',
          )
          .setTint(0xffe7a0)
          .setScale(Phaser.Math.FloatBetween(0.4, 0.9))
          .setAlpha(0);
        lights.add(m);
        scene.tweens.add({
          targets: m,
          y: m.y - Phaser.Math.Between(180, 320),
          x: m.x + Phaser.Math.Between(-40, 40),
          alpha: { from: 0.8, to: 0 },
          duration: 3200,
          onComplete: () => m.destroy(),
        });
      },
    });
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
