import Phaser from 'phaser';
import { type StageGameDef } from '../../_kit/src/stageui';
import { ENDLESS_FROM, MAX_STAGE } from './logic/stage';
import { shipLook } from './ships';
import { shipPicker, type Picker } from './shipPicker';

/** 主页的选飞机控件（showcase 里建，canPlay 里用）。 */
let picker: Picker | null = null;

export const DEF: StageGameDef = {
  gameId: 'jet',
  atlas: 'jet',
  bg: 'bg_jet_1',
  menuBg: 'bg_jet_menu',
  title: ['Jugaad', 'Jet'],
  party: true,
  endlessFrom: ENDLESS_FROM,
  maxStage: MAX_STAGE,
  tagline: 'bottom',
  tint: 0x0e2a5a,
  // 选着还没解锁的飞机点开始：弹解锁提示，不开局
  canPlay: () => picker?.ensure() ?? true,
  showcase(scene: Phaser.Scene) {
    // 投流第一屏：重装 Boss 带一队小兵压阵，主角在下面开火
    const W = scene.scale.width;
    const H = scene.scale.height;
    // 可用高度：标题下面到选关面板上沿（stageui 里 panelY - 115）
    const top = 340; // 标题牌的丝带到 364，Boss 的烟囱可以插到丝带后面一点
    const panelTop = H - 615;
    const k = Phaser.Math.Clamp((panelTop - top) / 590, 0.55, 1.1);
    const by = top + 222 * k;

    // 环境动画（规范 v2：每个场景至少 2 种）：远处的云慢慢飘，两只风筝在楼顶上空晃
    for (let i = 0; i < 3; i++) {
      const c = scene.add
        .image(Phaser.Math.Between(0, W), 360 + i * 230, 'jet', 'cloud')
        .setScale(0.5 + i * 0.18)
        .setAlpha(0.5)
        .setDepth(0);
      scene.children.moveTo(c, 2); // 紧贴背景（背景图和底色是前两个），压在标题后面
      const drift = () => {
        scene.tweens.add({
          targets: c,
          x: W + 160,
          duration: ((W + 160 - c.x) / (14 + i * 6)) * 1000,
          onComplete: () => {
            c.x = -160;
            drift();
          },
        });
      };
      drift();
    }
    if (!scene.textures.exists('menu_kite')) {
      const g = scene.make.graphics({}, false);
      g.fillStyle(0x1d2b53).fillPoints(
        [
          { x: 22, y: 0 },
          { x: 44, y: 26 },
          { x: 22, y: 60 },
          { x: 0, y: 26 },
        ],
        true,
      );
      g.fillStyle(0xff5d8f).fillPoints(
        [
          { x: 22, y: 4 },
          { x: 40, y: 26 },
          { x: 22, y: 26 },
          { x: 4, y: 26 },
        ],
        true,
      );
      g.fillStyle(0xffd166).fillPoints(
        [
          { x: 4, y: 26 },
          { x: 22, y: 26 },
          { x: 22, y: 55 },
        ],
        true,
      );
      g.fillStyle(0xd94c78).fillPoints(
        [
          { x: 22, y: 26 },
          { x: 40, y: 26 },
          { x: 22, y: 55 },
        ],
        true,
      );
      g.generateTexture('menu_kite', 44, 60);
      g.destroy();
    }
    [
      [48, H - 680, 0xffffff],
      [W - 48, H - 740, 0x7cf0e0],
    ].forEach(([kx, ky, tint], i) => {
      const k = scene.add.image(kx!, ky!, 'menu_kite').setScale(0.55).setTint(tint!);
      scene.children.moveTo(k, 2);
      scene.tweens.add({
        targets: k,
        x: kx! + (i ? -26 : 26),
        y: ky! - 30,
        angle: i ? -14 : 14,
        duration: 1800 + i * 500,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    });

    // 12-28 用户：动态不要太强。去掉了震屏、Boss 砸下来、血条和连环爆炸，只留慢慢浮动、冒烟和稀疏的对射
    // 小兵：左右各两只排成编队，各自轻轻上下浮
    const foes: [string, number, number][] = [
      ['e_puff', -200, 80],
      ['e_zig', 200, 80],
      ['e_gunner', -268, -50],
      ['e_diver', 268, -50],
    ];
    foes.forEach(([f, dx, dy], i) => {
      const x = W / 2 + dx * k;
      const y = by + dy * k;
      const e = scene.add
        .image(x, y - 30 * k, 'jet', f)
        .setScale(1.1 * k)
        .setAlpha(0)
        .setDepth(2);
      scene.tweens.add({
        targets: e,
        y,
        alpha: 1,
        delay: 300 + i * 120,
        duration: 600,
        ease: 'Sine.Out',
      });
      scene.tweens.add({
        targets: e,
        y: y - 10 * k,
        duration: 1700 + i * 230,
        delay: 900 + i * 120,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    });

    // Boss：淡入落位，然后慢慢上下浮
    const boss = scene.add
      .image(W / 2, by - 40 * k, 'jet', 'boss_chimney')
      .setScale(1.45 * k)
      .setAlpha(0)
      .setDepth(3);
    scene.tweens.add({
      targets: boss,
      y: by,
      alpha: 1,
      duration: 800,
      ease: 'Sine.Out',
      onComplete: () =>
        scene.tweens.add({
          targets: boss,
          y: by - 9 * k,
          duration: 2400,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
        }),
    });
    // 排烟塔冒烟（慢、淡）
    scene.time.addEvent({
      delay: 520,
      loop: true,
      callback: () => {
        const s = scene.add
          .image(boss.x + Phaser.Math.RND.pick([-68, 0, 68]) * k, boss.y - 150 * k, 'jet', 'smoke')
          .setScale(0.45 * k)
          .setAlpha(0.5)
          .setDepth(2);
        scene.tweens.add({
          targets: s,
          y: s.y - 50 * k,
          scale: 1 * k,
          alpha: 0,
          duration: 1500,
          onComplete: () => s.destroy(),
        });
      },
    });

    function shoot(x: number, y: number, dx: number, frame = 'eb_round') {
      const b = scene.add
        .image(x, y, 'jet', frame)
        .setScale(0.8 * k)
        .setDepth(2);
      scene.tweens.add({
        targets: b,
        y: y + 260 * k,
        x: x + dx,
        alpha: 0,
        duration: 1600,
        onComplete: () => b.destroy(),
      });
    }
    // Boss 隔一会儿慢慢打出三发
    scene.time.addEvent({
      delay: 2600,
      startAt: 400,
      loop: true,
      callback: () => {
        for (let i = -1; i <= 1; i++) shoot(boss.x + i * 34 * k, boss.y + 150 * k, i * 70 * k);
      },
    });

    // 主角：从下面飞上来，左右轻轻晃，稀疏地往上打火花
    const jy = panelTop - 122 * k;
    const jet = scene.add
      .image(W / 2, H + 120, 'jet', 'jet')
      .setScale(0.85 * k)
      .setDepth(5);
    const flame = scene.add
      .image(W / 2, H + 190, 'jet', 'flame_0')
      .setScale(0.8 * k)
      .setDepth(4);
    scene.tweens.add({ targets: [jet], y: jy, duration: 900, delay: 200, ease: 'Sine.Out' });
    picker = shipPicker(scene, jet, flame, jy, k);
    scene.events.once('shutdown', () => (picker = null));
    scene.tweens.add({
      targets: flame,
      y: jy + 70 * k,
      duration: 900,
      delay: 200,
      ease: 'Sine.Out',
    });
    scene.tweens.add({ targets: flame, scaleY: 1.1 * k, duration: 140, yoyo: true, repeat: -1 });
    scene.tweens.add({
      targets: [jet, flame],
      x: '+=46',
      duration: 2600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
      delay: 1100,
    });
    scene.time.addEvent({
      delay: 420,
      startAt: -1200,
      loop: true,
      callback: () => {
        for (const dx of [-14, 14]) {
          const b = scene.add
            .image(
              jet.x + dx * k,
              jet.y - 60 * k,
              'jet',
              shipLook(picker?.shown() ?? 'truck').spark,
            )
            .setScale(0.8 * k)
            .setDepth(4);
          scene.tweens.add({
            targets: b,
            y: boss.y + 120 * k,
            duration: 520,
            onComplete: () => {
              b.destroy();
              // 打在护盾上闪一下
              const m = scene.add
                .image(b.x, b.y, 'jet', 'muzzle')
                .setScale(0.5 * k)
                .setAlpha(0.9)
                .setDepth(4);
              scene.tweens.add({
                targets: m,
                scale: 0,
                alpha: 0,
                duration: 220,
                onComplete: () => m.destroy(),
              });
            },
          });
        }
      },
    });
  },
};
