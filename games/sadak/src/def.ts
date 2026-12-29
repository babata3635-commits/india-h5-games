import Phaser from 'phaser';
import { type StageGameDef } from '../../_kit/src/stageui';
import { ENDLESS_FROM, MAX_STAGE } from './logic/stage';

export const DEF: StageGameDef = {
  gameId: 'sadak',
  atlas: 'sadak',
  bg: 'bg_fields',
  menuBg: 'bg_sadak_menu',
  title: ['Sadak', 'Rush'],
  party: true,
  endlessFrom: ENDLESS_FROM,
  maxStage: MAX_STAGE,
  tint: 0x10204a,
  showcase(scene: Phaser.Scene, y: number) {
    // 主页背景 bg_sadak_menu 画好了一条通到地平线的公路（消失点 (W/2, 470)，半宽 22 + (y-470)*0.53，
    // 见 content/art/pipeline/menu-bg/sadak.py）。这里让车道线往下流、路边的树/路灯/里程碑一路掠过，
    // 前面一辆彩绘卡车，主角摩托在后面左右压弯。
    const W = scene.scale.width;
    const H = scene.scale.height;
    const HY = 470;
    const VX = W / 2;
    const half = (yy: number) => 22 + (yy - HY) * 0.53;
    const depthY = (z: number) => HY + z * z * (H - HY);
    const world = scene.add.container(0, 0);
    scene.children.moveTo(world, 2); // 紧贴背景，压在标题和选关面板后面

    const lanes = scene.add.graphics();
    world.add(lanes);
    const props = ['s_palm', 's_tree', 's_lamp', 's_milestone', 's_billboard_0', 's_palm', 's_hut'];
    type Prop = { im: Phaser.GameObjects.Image; z: number; side: number };
    const items: Prop[] = [];
    const spawn = (z: number, i: number) => {
      const im = scene.add.image(0, 0, 'sadak', props[i % props.length]!).setOrigin(0.5, 1);
      world.add(im);
      items.push({ im, z, side: i % 2 ? 1 : -1 });
    };
    for (let i = 0; i < 8; i++) spawn(i / 8, i);

    const truck = scene.add.image(VX + 40, y - 20, 'sadak', 'truck').setOrigin(0.5, 1);
    const bikeY = Math.min(y + 150, H - 640); // 别钻到选关面板后面
    const bike = scene.add
      .image(VX - 50, bikeY, 'sadak', 'bike0_l')
      .setOrigin(0.5, 1)
      .setScale(0.62);
    world.add([truck, bike]);
    scene.tweens.add({
      targets: bike,
      x: VX + 40,
      angle: 7,
      duration: 1200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    let t = 0;
    const tick = (_: number, dt: number) => {
      t += dt;
      const phase = (t / 700) % 1;
      lanes.clear();
      for (let i = 0; i < 9; i++) {
        const z0 = (i + phase) / 9;
        const z1 = z0 + 0.045;
        const y0 = depthY(z0);
        const y1 = depthY(Math.min(1, z1));
        const w0 = 2 + z0 * 10;
        const w1 = 2 + z1 * 10;
        lanes.fillStyle(0xfff4dc, 0.92);
        lanes.fillPoints(
          [
            { x: VX - w0 / 2, y: y0 },
            { x: VX + w0 / 2, y: y0 },
            { x: VX + w1 / 2, y: y1 },
            { x: VX - w1 / 2, y: y1 },
          ],
          true,
        );
      }
      for (const it of items) {
        it.z += dt / 5200;
        if (it.z > 1.05) it.z -= 1.05;
        const yy = depthY(it.z);
        const sc = 0.05 + it.z * 0.75;
        it.im.setPosition(VX + it.side * (half(yy) + 30 + 120 * sc), yy).setScale(sc);
        it.im.setAlpha(Math.min(1, it.z * 6));
      }
      // 远的先画，近的后画
      items.sort((a, b) => a.z - b.z).forEach((it) => world.sendToBack(it.im));
      world.sendToBack(lanes);
      // 卡车在前面一点点远去又被追上：按它的屏幕高度算大小，跟路面透视一致
      const reach = Math.sqrt((bikeY - HY) / (H - HY)); // 摩托所在的深度
      const tz = reach * (0.62 + Math.sin(t / 1600) * 0.1);
      const ty = depthY(tz);
      truck.setPosition(VX + half(ty) * 0.35, ty).setScale(0.12 + tz * 0.5);
    };
    scene.events.on('update', tick);
    scene.events.once('shutdown', () => scene.events.off('update', tick));
  },
};
