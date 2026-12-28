import Phaser from 'phaser';
import { burst } from '../../_kit/src/fx';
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
    // 投流第一屏：大 Boss 带一队小兵压过来，主角在下面开火，Boss 掉血、被打爆、再满血回来，一直循环
    const W = scene.scale.width;
    const H = scene.scale.height;
    // 可用高度：标题下面到选关面板上沿（stageui 里 panelY - 115）
    const top = 300;
    const panelTop = H - 615;
    const k = Phaser.Math.Clamp((panelTop - top) / 590, 0.55, 1.1);
    const by = top + 178 * k;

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

    // 小兵：左右各两只，错开相位晃
    const foes: [string, number, number][] = [
      ['e_puff', -190, 70],
      ['e_zig', 190, 70],
      ['e_gunner', -285, -40],
      ['e_diver', 285, -40],
    ];
    foes.forEach(([f, dx, dy], i) => {
      const x = W / 2 + dx * k;
      const e = scene.add
        .image(x, by + dy * k, 'jet', f)
        .setScale(0)
        .setDepth(2);
      if (dx > 0 && f === 'e_diver') e.setFlipX(true);
      scene.tweens.add({
        targets: e,
        scale: 0.95 * k,
        delay: 500 + i * 110,
        duration: 360,
        ease: 'Back.Out',
      });
      scene.tweens.add({
        targets: e,
        y: e.y - 18 * k,
        x: x + (dx > 0 ? -12 : 12),
        angle: dx > 0 ? -6 : 6,
        duration: 900 + i * 170,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
      // 小兵也偶尔往下吐子弹
      scene.time.addEvent({
        delay: 1500 + i * 230,
        startAt: i * 300,
        loop: true,
        callback: () => shoot(e.x, e.y + 40 * k, 0, 'eb_small'),
      });
    });

    // Boss：从天上砸下来，然后上下浮动、左右慢慢摆
    const boss = scene.add
      .image(W / 2, by - 420, 'jet', 'boss_chimney')
      .setScale(1.35 * k)
      .setDepth(3);
    scene.tweens.add({
      targets: boss,
      y: by,
      duration: 650,
      ease: 'Back.Out',
      onComplete: () => {
        scene.cameras.main.shake(160, 0.006);
        scene.tweens.add({
          targets: boss,
          y: by - 12 * k,
          duration: 1300,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
        });
        scene.tweens.add({
          targets: boss,
          x: W / 2 + 22 * k,
          duration: 2100,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
        });
      },
    });
    // 烟囱冒烟
    scene.time.addEvent({
      delay: 260,
      loop: true,
      callback: () => {
        const s = scene.add
          .image(boss.x + Phaser.Math.Between(-70, 70) * k, boss.y - 130 * k, 'jet', 'smoke')
          .setScale(0.5 * k)
          .setAlpha(0.75)
          .setDepth(2);
        scene.tweens.add({
          targets: s,
          y: s.y - 40 * k,
          x: s.x + Phaser.Math.Between(-20, 20),
          scale: 1.1 * k,
          alpha: 0,
          duration: 800,
          onComplete: () => s.destroy(),
        });
      },
    });

    // 血条：被打就掉，打空了 Boss 炸一下再满血
    const barW = 300 * k;
    const barY = by + 182 * k; // 血条挂在 Boss 脚下，不压标题
    const bar = scene.add.graphics().setDepth(4);
    let hp = 1;
    const drawBar = () => {
      const bx = boss.x - barW / 2;
      bar.clear();
      bar.fillStyle(0x1a1036, 0.85).fillRoundedRect(bx - 4, barY - 4, barW + 8, 22, 11);
      bar.fillStyle(0xff3b5c, 1).fillRoundedRect(bx, barY, Math.max(14, barW * hp), 14, 7);
      bar
        .fillStyle(0xffffff, 0.35)
        .fillRoundedRect(bx + 4, barY + 2, Math.max(6, barW * hp - 8), 4, 2);
    };
    drawBar();
    scene.events.on('update', drawBar);
    scene.events.once('shutdown', () => scene.events.off('update', drawBar));

    function shoot(x: number, y: number, dx: number, frame = 'eb_round') {
      const b = scene.add
        .image(x, y, 'jet', frame)
        .setScale(0.9 * k)
        .setDepth(2);
      scene.tweens.add({
        targets: b,
        y: y + 300 * k,
        x: x + dx,
        alpha: 0,
        duration: 1000,
        onComplete: () => b.destroy(),
      });
    }
    // Boss 每隔一会儿扇形开火
    scene.time.addEvent({
      delay: 1700,
      startAt: 600,
      loop: true,
      callback: () => {
        for (let i = -2; i <= 2; i++) shoot(boss.x + i * 30 * k, boss.y + 110 * k, i * 110 * k);
      },
    });

    // 主角
    const jy = panelTop - 105 * k;
    const jet = scene.add
      .image(W / 2, H + 120, 'jet', 'jet')
      .setScale(0.85 * k)
      .setDepth(5);
    const flame = scene.add
      .image(W / 2, H + 190, 'jet', 'flame_0')
      .setScale(0.8 * k)
      .setDepth(4);
    scene.tweens.add({ targets: jet, y: jy, duration: 700, delay: 200, ease: 'Back.Out' });
    picker = shipPicker(scene, jet, flame, jy, k);
    scene.events.once('shutdown', () => (picker = null));
    scene.tweens.add({
      targets: flame,
      y: jy + 70 * k,
      duration: 700,
      delay: 200,
      ease: 'Back.Out',
    });
    scene.tweens.add({ targets: flame, scaleY: 1.2 * k, duration: 90, yoyo: true, repeat: -1 });
    scene.tweens.add({
      targets: [jet, flame],
      x: '+=70',
      duration: 1500,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
      delay: 900,
    });
    let dying = false;
    scene.time.addEvent({
      delay: 130,
      startAt: -800,
      loop: true,
      callback: () => {
        for (const dx of [-16, 16]) {
          const b = scene.add
            .image(
              jet.x + dx * k,
              jet.y - 60 * k,
              'jet',
              shipLook(picker?.shown() ?? 'truck').spark,
            )
            .setScale(0.85 * k)
            .setDepth(4);
          scene.tweens.add({
            targets: b,
            y: boss.y + 80 * k,
            x: boss.x + dx * 2 * k + (jet.x - boss.x) * 0.3,
            duration: 300,
            onComplete: () => {
              b.destroy();
              if (dying) return;
              const m = scene.add
                .image(b.x, b.y, 'jet', 'muzzle')
                .setScale(0.7 * k)
                .setDepth(4);
              scene.tweens.add({
                targets: m,
                scale: 0,
                alpha: 0,
                duration: 160,
                onComplete: () => m.destroy(),
              });
              // 挨打只泛一下红，不整只变白
              boss.setTint(0xffb0a0);
              scene.time.delayedCall(50, () => boss.clearTint());
              hp -= 0.022;
              if (hp <= 0) blowUp();
            },
          });
        }
      },
    });
    // 打空血：Boss 闪白炸开、震屏，再满血回来
    function blowUp() {
      dying = true;
      hp = 0;
      scene.cameras.main.shake(260, 0.012);
      boss.setTintFill(0xffffff);
      scene.time.delayedCall(90, () => boss.clearTint());
      for (let i = 0; i < 6; i++)
        scene.time.delayedCall(i * 70, () =>
          burst(
            scene,
            boss.x + Phaser.Math.Between(-90, 90) * k,
            boss.y + Phaser.Math.Between(-70, 70) * k,
            'jet',
            6,
            { scale: { start: 1.2 * k, end: 0 }, lifespan: 600 },
            6,
            'smoke',
          ),
        );
      burst(
        scene,
        boss.x,
        boss.y,
        'jet',
        18,
        { scale: { start: 1 * k, end: 0 }, speed: { min: 200, max: 520 } },
        6,
        'chip',
      );
      scene.tweens.add({ targets: boss, scale: 1.5 * k, duration: 120, yoyo: true });
      scene.time.delayedCall(700, () => {
        scene.tweens.addCounter({
          from: 0,
          to: 1,
          duration: 600,
          onUpdate: (tw) => (hp = tw.getValue() ?? 1),
          onComplete: () => (dying = false),
        });
      });
    }
  },
};
