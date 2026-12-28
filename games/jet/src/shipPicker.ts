/**
 * 主页选飞机：主角飞机左右两个箭头，下面是名牌。没解锁的也完整显示，名牌上带锁。
 * 点没解锁的 Garuda（飞机本身、名牌，或者选着它点开始）弹出「看广告解锁新型战机」，看完当场解锁并选中。
 * Titli 过第 10 关自动解锁。
 */
import Phaser from 'phaser';
import { burst } from '../../_kit/src/fx';
import { t } from '../../_kit/src/i18n';
import { isAdItem, sdkReady, spend, spendError } from '../../_kit/src/sdk';
import { dim, iconButton, label, makeButton, makePanel, popIn, toast } from '../../_kit/src/ui';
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
  const note = label(scene, W / 2, 0, '', { size: 20, color: '#FFC93C' }).setDepth(7);
  const lock = scene.add.text(0, 0, '🔒', { fontSize: '26px' }).setOrigin(0.5).setDepth(7);
  const py = y + 92 * k;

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
    const open = isUnlocked(cur);
    name.setText(t(`jet.ship.${cur}`)).setPosition(W / 2 + (open ? 0 : 14), py);
    const u = SHIPS[cur].unlock;
    note
      .setText(
        open
          ? t(`jet.shipTip.${cur}`)
          : u === 'ad'
            ? t('jet.shipAd')
            : t('jet.shipStage', { n: u }),
      )
      .setPosition(W / 2, py + 34);
    const w = Math.max(260, name.width + (open ? 60 : 90));
    pill.clear();
    pill.fillStyle(0x1d2b53, 0.85).fillRoundedRect(W / 2 - w / 2, py - 23, w, 46, 23);
    pill
      .lineStyle(3, u === 'ad' ? 0xffc93c : 0xffffff, 0.8)
      .strokeRoundedRect(W / 2 - w / 2, py - 23, w, 46, 23);
    lock.setVisible(!open).setPosition(W / 2 - name.width / 2 - 6, py);
    if (open) selectShip(cur);
    jet.setAlpha(1);
  };
  const step = (d: number) => {
    const i = SHIP_IDS.indexOf(cur);
    cur = SHIP_IDS[(i + d + SHIP_IDS.length) % SHIP_IDS.length]!;
    show();
    scene.tweens.add({
      targets: jet,
      scale: { from: 0.6 * k, to: 0.85 * k },
      duration: 260,
      ease: 'Back.Out',
    });
  };
  const left = iconButton(scene, W / 2 - 165, y, 'btn_play', () => step(-1), 76).setDepth(7);
  left.setFlipX(true);
  const right = iconButton(scene, W / 2 + 165, y, 'btn_play', () => step(1), 76).setDepth(7);
  // 箭头等飞机飞上来再出现
  left.setAlpha(0);
  right.setAlpha(0);
  scene.tweens.add({ targets: [left, right], alpha: 1, delay: 700, duration: 300 });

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
  show();
  return { shown: () => cur, ensure };
}

/** 「看广告解锁新型战机」弹窗。 */
function unlockPrompt(scene: Phaser.Scene, id: ShipId, done: () => void) {
  const W = scene.scale.width;
  const H = scene.scale.height;
  const shade = dim(scene, 0.7).setDepth(900);
  const box = scene.add.container(W / 2, H / 2).setDepth(901);
  box.add(makePanel(scene, 600, 640));
  const close = () => {
    shade.destroy();
    box.destroy();
  };
  box.add(
    label(scene, 0, -270, t('jet.unlockTitle'), { size: 40, color: '#1D2B53', stroke: false }),
  );
  // 大图：美术给了 garuda_card 就用它，没有就把飞机放大，背后一圈光
  const glow = scene.add.image(0, -110, 'fx-ring').setScale(3.2).setTint(0xffc93c).setAlpha(0.5);
  box.add(glow);
  scene.tweens.add({ targets: glow, angle: 360, duration: 6000, repeat: -1 });
  const card = scene.textures.get(A).has(`${id}_card`) ? `${id}_card` : shipLook(id).body;
  const art = scene.add.image(0, -110, A, card);
  art.setScale(card.endsWith('_card') ? 1 : 1.35);
  box.add(art);
  scene.tweens.add({
    targets: art,
    y: -122,
    duration: 900,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.InOut',
  });
  box.add(label(scene, 0, 30, t(`jet.ship.${id}`), { size: 36, color: '#E0309A', stroke: false }));
  box.add(
    label(scene, 0, 82, t(`jet.shipTip.${id}`), {
      size: 24,
      color: '#5a6690',
      stroke: false,
      maxWidth: 520,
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
  box.add(iconButton(scene, 270, -290, 'btn_close', close, 64));
  popIn(scene, box);
}
