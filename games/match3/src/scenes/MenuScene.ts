import Phaser from 'phaser';
import { Sfx } from '../../../_kit/src/audio';
import { fadeIn, goto } from '../../../_kit/src/fx';
import { ambient, punch, ring, vignette } from '../../../_kit/src/fx2';
import { t } from '../../../_kit/src/i18n';
import { label, makeButton, audioButtons, moreGamesPill } from '../../../_kit/src/ui';
import { TILE_NAMES } from '../logic/board';
import { LEVELS, loadProgress } from '../levels';
import { roomFromUrl } from '../../../_kit/src/party';
import { autoJoin, openFriendsBattle } from '../../../_kit/src/partyui';
import { bgKey } from './GameScene';

const STEP = 132;

/** 主页 = 关卡地图：一条弯弯的小路，第 1 关在最下面，往上走。拖动滚动，点节点开始。 */
export class MenuScene extends Phaser.Scene {
  constructor() {
    super('Menu');
  }

  create() {
    // 点邀请链接进来：直接进房间
    if (autoJoin(this, roomFromUrl())) return;
    const { width: W, height: H } = this.scale;
    fadeIn(this);
    const prog = loadProgress();
    const current = Math.min(prog.unlocked, LEVELS.length);
    this.add.image(W / 2, H / 2, bgKey(current)).setDisplaySize(W, H);
    ambient(this, 'dust', { count: 12, depth: 45 });
    ambient(this, 'petals', { count: 5, depth: 45, colors: [0xff9f1c, 0xffc21a, 0xf2542d] });
    vignette(this, { strength: 0.16 });

    // 地图区域（露在桌布上）
    const top = 322;
    const bottom = H - 176;
    const viewH = bottom - top;
    const n = LEVELS.length;
    const mapH = (n - 1) * STEP + 200;
    const map = this.add.container(0, 0);
    const mask = this.make.graphics({}, false);
    mask.fillStyle(0xffffff).fillRoundedRect(34, top, W - 68, viewH, 24);
    map.setMask(mask.createGeometryMask());
    const nodeXY = (i: number) => ({
      x: W / 2 + Math.sin(i * 0.82) * 200,
      y: mapH - 100 - i * STEP,
    });

    // 小路：一串圆点，走过的是金色
    const path = this.add.graphics();
    map.add(path);
    for (let i = 0; i < n - 1; i++) {
      const a = nodeXY(i);
      const b = nodeXY(i + 1);
      const walked = i + 2 <= prog.unlocked;
      for (let k = 1; k < 6; k++) {
        const u = k / 6;
        path
          .fillStyle(0x1d2b53, 0.35)
          .fillCircle(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u + 3, 9);
        path
          .fillStyle(walked ? 0xffc93c : 0xfff4dc, walked ? 1 : 0.5)
          .fillCircle(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, 8);
      }
    }
    // 每 10 关一块"第几章"的小牌子，路边点缀图块
    LEVELS.forEach((lv, i) => {
      const { x, y } = nodeXY(i);
      if (i % 3 === 1) {
        const side = x > W / 2 ? -1 : 1;
        const deco = this.add
          .image(x + side * 190, y + 20, 'match3', `tile_${TILE_NAMES[i % TILE_NAMES.length]}`)
          .setScale(0.5)
          .setAngle(side * 10)
          .setAlpha(0.9);
        map.add(deco);
        this.tweens.add({
          targets: deco,
          y: deco.y - 10,
          angle: -side * 6,
          duration: 1400 + (i % 5) * 160,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
        });
      }
      const unlocked = lv.id <= prog.unlocked;
      const stars = prog.stars[lv.id] ?? 0;
      const isNow = lv.id === current && stars === 0;
      const node = this.add.container(x, y);
      node.add(
        this.add.image(0, 0, 'match3', !unlocked ? 'node_lock' : isNow ? 'node_now' : 'node_done'),
      );
      if (unlocked) {
        node.add(
          label(this, 0, -8, String(lv.id), { size: 46, color: '#FFFFFF', strokeThickness: 8 }),
        );
        if (!isNow)
          for (let s = 0; s < 3; s++)
            node.add(
              this.add.image(
                (s - 1) * 30,
                50 - (s === 1 ? 0 : 6),
                'match3',
                s < stars ? 'mstar' : 'mstar_off',
              ),
            );
      }
      if (lv.difficulty === 'hard' || lv.difficulty === 'super_hard')
        node.add(
          label(this, 44, -44, lv.difficulty === 'hard' ? '🌶' : '🌶🌶', { size: 26, stroke: false }),
        );
      map.add(node);
      if (isNow)
        this.tweens.add({
          targets: node,
          scale: 1.1,
          duration: 600,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
        });
      node.setData('level', unlocked ? lv.id : 0);
      node.setName('node');
    });

    // 滚动：拖动 + 惯性 + 滚轮；初始把当前关放在视野中间偏下
    const minY = top - (mapH - viewH);
    const maxY = top;
    const clampY = (y: number) => Phaser.Math.Clamp(y, Math.min(minY, maxY), maxY);
    map.y = clampY(top + viewH * 0.62 - nodeXY(current - 1).y);
    let drag: { y: number; mapY: number; moved: number } | null = null;
    let vel = 0;
    const inView = (p: Phaser.Input.Pointer) => p.y > top && p.y < bottom;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!inView(p)) return;
      drag = { y: p.y, mapY: map.y, moved: 0 };
      vel = 0;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!drag || !p.isDown) return;
      const next = clampY(drag.mapY + (p.y - drag.y));
      vel = next - map.y;
      drag.moved = Math.max(drag.moved, Math.abs(p.y - drag.y));
      map.y = next;
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      const d = drag;
      drag = null;
      if (!d || d.moved > 14 || !inView(p)) return;
      vel = 0;
      for (const o of map.list) {
        if (o.name !== 'node') continue;
        const node = o as Phaser.GameObjects.Container;
        if (Phaser.Math.Distance.Between(p.x, p.y, node.x, node.y + map.y) > 58) continue;
        const level = node.getData('level') as number;
        if (!level) {
          Sfx.play('invalid');
          this.tweens.add({ targets: node, x: node.x + 8, duration: 50, yoyo: true, repeat: 2 });
          return;
        }
        Sfx.play('ui_click');
        punch(node, 0.2, 160);
        ring(this, node.x, node.y + map.y, { color: 0xffe14d, from: 30, to: 110, ms: 360 });
        goto(this, 'Game', { level });
        return;
      }
    });
    this.input.on('wheel', (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      map.y = clampY(map.y - dy * 0.6);
    });
    this.events.on('update', () => {
      if (drag || Math.abs(vel) < 0.3) return;
      map.y = clampY(map.y + vel);
      vel *= 0.93;
    });

    // 标题：Logo 弹入，轻轻摆
    const logo = this.add.image(W / 2, 176, 'match3', 'logo').setScale(0);
    this.tweens.add({ targets: logo, scale: 0.82, duration: 550, ease: 'Back.Out' });
    this.tweens.add({
      targets: logo,
      angle: { from: -1.5, to: 1.5 },
      duration: 2600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    makeButton(
      this,
      W / 2 - 110,
      H - 92,
      t('common.level', { level: current, n: current }),
      () => goto(this, 'Game', { level: current }),
      {
        width: 380,
        height: 116,
        icon: 'btn_play',
      },
    );
    // 好友对战：同一盘面限时比分
    makeButton(this, W / 2 + 205, H - 92, `⚔ ${t('party.battle')}`, () => openFriendsBattle(this), {
      width: 230,
      height: 116,
      fontSize: 26,
    });

    moreGamesPill(this, 20, 50);
    audioButtons(this, W - 62, 50, 76);
  }
}
