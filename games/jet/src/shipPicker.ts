/**
 * 主页选飞机：主角飞机左右各停着另外两架，点哪架换哪架，下面是名牌。没解锁的也完整显示，名牌上带锁。
 * 点没解锁的 Garuda（飞机本身、名牌，或者选着它点开始）弹出「看广告解锁新型战机」，看完当场解锁并选中。
 * Titli 过第 10 关自动解锁。
 */
import Phaser from 'phaser';
import { burst } from '../../_kit/src/fx';
import { t } from '../../_kit/src/i18n';
import { isAdItem, sdkReady, spend, spendError } from '../../_kit/src/sdk';
import {
  dim,
  fitWidth,
  iconButton,
  label,
  makeButton,
  makePanel,
  popIn,
  toast,
} from '../../_kit/src/ui';
import { Sfx } from '../../_kit/src/audio';
import { SHIPS, SHIP_IDS, type ShipId } from './logic/world';
import { isUnlocked, markAdUnlocked, selectShip, selectedShip, shipLook } from './ships';

const A = 'jet';

export interface Picker {
  /** 现在展示的是哪架。 */
  shown: () => ShipId;
  /** 展示的那架没解锁：弹解锁提示，返回 false。 */
  ensure: () => boolean;
}

export function shipPicker(
  scene: Phaser.Scene,
  jet: Phaser.GameObjects.Image,
  flame: Phaser.GameObjects.Image,
  y: number,
  k: number,
): Picker {
  const W = scene.scale.width;
  let cur: ShipId = selectedShip();
  const pill = scene.add.graphics().setDepth(6);
  const name = label(scene, W / 2, 0, '', { size: 28, color: '#FFFFFF' }).setDepth(7);
  const lock = scene.add.image(0, 0, A, 'ui_lock').setScale(0.6).setDepth(7);
  // 名牌在飞机下面、选关面板上面（面板上沿 = y + 122k）
  const py = y + 88 * k;

  // 黄金战机三道尾焰：中间那道是主页原来的，两边再补两道，跟着它走
  const sides = [-1, 1].map((d) => ({ d, im: scene.add.image(0, 0, A, 'flame_0').setDepth(4) }));
  const follow = () => {
    for (const { d, im } of sides)
      im.setVisible(cur === 'garuda')
        .setPosition(jet.x + d * 14 * k, flame.y - 4 * k)
        .setScale(flame.scaleX * 0.8, flame.scaleY * 0.8);
  };
  scene.events.on('update', follow);
  scene.events.once('shutdown', () => scene.events.off('update', follow));

  let trail: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  const show = () => {
    const look = shipLook(cur);
    trail?.destroy();
    trail = look.trail
      ? scene.add
          .particles(0, 0, A, {
            frame: look.trail,
            follow: jet,
            followOffset: { x: 0, y: 60 * k },
            lifespan: 700,
            speedY: { min: 100, max: 200 },
            speedX: { min: -40, max: 40 },
            scale: { start: k, end: 0.2 * k },
            alpha: { start: 0.9, end: 0 },
            frequency: 80,
          })
          .setDepth(4)
      : null;
    jet.setFrame(look.body);
    flame.setFrame(look.flame(0));
    for (const { im } of sides) im.setFrame(look.flame(0));
    const open = isUnlocked(cur);
    const u = SHIPS[cur].unlock;
    const tag = open
      ? ''
      : u === 'ad'
        ? `  ${t('jet.shipAdTag')}`
        : `  ${t('jet.shipStageTag', { n: u })}`;
    name.setText(t(`jet.ship.${cur}`) + tag).setPosition(W / 2 + (open ? 0 : 14), py);
    fitWidth(name, 430);
    const w = Math.max(260, name.displayWidth + (open ? 60 : 90));
    pill.clear();
    pill.fillStyle(0x1d2b53, 0.85).fillRoundedRect(W / 2 - w / 2, py - 21, w, 42, 21);
    pill
      .lineStyle(3, u === 'ad' ? 0xffc93c : 0xffffff, 0.8)
      .strokeRoundedRect(W / 2 - w / 2, py - 21, w, 42, 21);
    lock.setVisible(!open).setPosition(W / 2 - name.displayWidth / 2 - 6, py);
    if (open) selectShip(cur);
    paintBays();
    jet.setAlpha(1);
  };
  const step = (d: number) => {
    const i = SHIP_IDS.indexOf(cur);
    cur = SHIP_IDS[(i + d + SHIP_IDS.length) % SHIP_IDS.length]!;
    show();
    toast(scene, t(`jet.shipTip.${cur}`), 1800);
    for (const { im } of bays)
      scene.tweens.add({
        targets: im,
        scale: { from: 0.22, to: 0.36 },
        duration: 240,
        ease: 'Back.Out',
      });
    scene.tweens.add({
      targets: jet,
      scale: { from: 0.6 * k, to: 0.85 * k },
      duration: 260,
      ease: 'Back.Out',
    });
  };
  // 左右各停一架别的飞机，点哪架换哪架。不用箭头：下面选关卡和开始按钮已经是绿色箭头，会分不清
  // 停机位在名牌上沿之上，矮屏手机上名牌长也不会叠在一起
  const bayY = Math.min(y, py - 21 - 8 - 36);
  const bays = [-1, 1].map((d) => {
    const plate = scene.add.graphics();
    const im = scene.add.image(0, 0, A, 'jet').setScale(0.36);
    const bayLock = scene.add.image(26, 25, A, 'ui_lock').setScale(0.5);
    const box = scene.add
      .container(W / 2 + d * 180, bayY, [plate, im, bayLock])
      .setDepth(7)
      .setAlpha(0)
      .setSize(116, 116)
      .setInteractive({ useHandCursor: true });
    box.on('pointerup', () => {
      Sfx.play('tap');
      step(d);
    });
    return { d, plate, im, bayLock, box };
  });
  const paintBays = () => {
    for (const { d, plate, im, bayLock } of bays) {
      const id = SHIP_IDS[(SHIP_IDS.indexOf(cur) + d + SHIP_IDS.length) % SHIP_IDS.length]!;
      im.setFrame(shipLook(id).body);
      bayLock.setVisible(!isUnlocked(id));
      plate.clear();
      plate.fillStyle(0x1d2b53, 0.5).fillCircle(0, 0, 36);
      plate.lineStyle(3, 0xffffff, 0.9).strokeCircle(0, 0, 36);
    }
  };
  // 轻轻一胀一缩，看得出能点
  scene.tweens.add({
    targets: bays.map((b) => b.box),
    scale: 1.07,
    duration: 900,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.InOut',
  });
  // 等主角飞上来再出现
  scene.tweens.add({ targets: bays.map((b) => b.box), alpha: 1, delay: 700, duration: 300 });

  const ensure = () => {
    if (isUnlocked(cur)) return true;
    const u = SHIPS[cur].unlock;
    if (u === 'ad') unlockPrompt(scene, cur, () => show());
    else toast(scene, t('jet.shipStage', { n: u }), 2200);
    return false;
  };
  jet.setInteractive({ useHandCursor: true }).on('pointerup', () => void ensure());
  pill.setInteractive(
    new Phaser.Geom.Rectangle(W / 2 - 150, py - 26, 300, 52),
    Phaser.Geom.Rectangle.Contains,
  );
  pill.on('pointerup', () => void ensure());
  // Garuda 每 3 秒轻扇一下翅膀
  scene.time.addEvent({
    delay: 3000,
    loop: true,
    callback: () => {
      if (cur !== 'garuda' || !jet.active) return;
      scene.tweens.add({
        targets: jet,
        scaleX: jet.scaleY * 1.06,
        duration: 150,
        yoyo: true,
        ease: 'Sine.InOut',
      });
    },
  });
  show();
  return { shown: () => cur, ensure };
}

/** 「看广告解锁新型战机」弹窗。 */
export function unlockPrompt(scene: Phaser.Scene, id: ShipId, done: () => void) {
  const W = scene.scale.width;
  const H = scene.scale.height;
  const shade = dim(scene, 0.7).setDepth(900);
  const box = scene.add.container(W / 2, H / 2).setDepth(901);
  box.add(makePanel(scene, 600, 640));
  let maskG: Phaser.GameObjects.Graphics | undefined;
  const close = () => {
    maskG?.destroy();
    shade.destroy();
    box.destroy();
  };
  box.add(
    label(scene, 0, -270, t('jet.unlockTitle'), { size: 40, color: '#1D2B53', stroke: false }),
  );
  // 大图：深蓝圆角卡 + 金边，背后金光慢慢转（ADD），飞机放大、略歪，撒几片金羽（美术线程的拼法，省掉 16KB 整图）
  const cy = -110;
  const rays = scene.add.graphics({ x: 0, y: cy }).setBlendMode(Phaser.BlendModes.ADD);
  rays.fillStyle(0xffc93c, 0.22);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    rays.fillTriangle(
      0,
      0,
      Math.cos(a - 0.12) * 230,
      Math.sin(a - 0.12) * 230,
      Math.cos(a + 0.12) * 230,
      Math.sin(a + 0.12) * 230,
    );
  }
  const bg = scene.add.graphics({ x: 0, y: cy });
  bg.fillStyle(0x1b2a63, 1).fillRoundedRect(-200, -120, 400, 240, 26);
  bg.lineStyle(6, 0xf2b632, 1).strokeRoundedRect(-200, -120, 400, 240, 26);
  const mask = (maskG = scene.make.graphics({}, false));
  box.add([bg, rays]);
  scene.tweens.add({ targets: rays, angle: 360, duration: 20000, repeat: -1 });
  // 光只留在卡里
  mask.fillStyle(0xffffff).fillRoundedRect(W / 2 - 197, H / 2 + cy - 117, 394, 234, 24);
  rays.setMask(mask.createGeometryMask());
  if (scene.textures.get(A).has(`fx_${id}`)) {
    for (const [fx, fy, fa] of [
      [-150, -70, 30],
      [140, -60, -40],
      [-130, 70, 80],
      [160, 60, 10],
      [-60, 95, -20],
    ] as [number, number, number][]) {
      box.add(
        scene.add
          .image(fx, cy + fy, A, `fx_${id}`)
          .setAngle(fa)
          .setScale(1.3)
          .setAlpha(0.85),
      );
    }
  }
  const art = scene.add.image(0, cy, A, shipLook(id).body).setScale(1.25).setAngle(-10);
  box.add(art);
  scene.tweens.add({
    targets: art,
    y: cy - 6,
    duration: 1100,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.InOut',
  });
  box.add(label(scene, 0, 30, t(`jet.ship.${id}`), { size: 36, color: '#E0309A', stroke: false }));
  box.add(
    label(scene, 0, 92, t(`jet.shipTip.${id}`), {
      size: 24,
      color: '#5a6690',
      stroke: false,
      wrap: 500,
    }),
  );
  let busy = false;
  const btn = makeButton(
    scene,
    0,
    190,
    t('jet.unlockBtn'),
    () => {
      if (busy) return;
      if (!sdkReady() || !isAdItem('unlock')) {
        toast(scene, t('jet.adNone'), 2600);
        return;
      }
      busy = true;
      void spend('unlock').then((r) => {
        busy = false;
        if (r === 'ok') {
          markAdUnlocked(id);
          selectShip(id);
          close();
          done();
          Sfx.play('power');
          burst(
            scene,
            W / 2,
            H / 2,
            'fx-star',
            30,
            { tint: [0xffe14d, 0xffc93c, 0xffffff], speed: { min: 200, max: 640 }, lifespan: 700 },
            950,
          );
          toast(scene, t('jet.unlocked', { name: t(`jet.ship.${id}`) }), 2600);
        } else if (r === 'error') toast(scene, spendError('unlock'), 2600);
      });
    },
    { width: 460, height: 104, fontSize: 32 },
  );
  box.add(btn);
  // 关闭放左上角：从结算面板打开时，右上角挂着大厅的活动金蛋，会盖住按钮
  box.add(iconButton(scene, -270, -290, 'btn_close', close, 64));
  popIn(scene, box);
}
