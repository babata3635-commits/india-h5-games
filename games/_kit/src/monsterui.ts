import Phaser from 'phaser';
import { Sfx, vibrate } from './audio';
import { burst, confetti, INK } from './fx';
import { num, t } from './i18n';
import { fmtBig } from './td';
import { dim, fitWidth, label, makePanel, popIn } from './ui';

/** 打怪闯关共用的界面：攒道具的道具栏（按秒冷却）、Boss 血条、出场卡、小徽标。 */

type Frame = [atlas: string, frame: string];

// ───────────────────────── 道具栏

export interface PowerItem<K extends string> {
  kind: K;
  icon: Frame;
  /** 冷却几秒：威力越大越长，最长 20。 */
  cooldown: number;
}
export interface PowerBarOpts<K extends string> {
  x: number;
  y: number;
  size?: number;
  gap?: number;
  items: PowerItem<K>[];
  count: (k: K) => number;
  /** 点了一个能用的道具。真的用掉之后由游戏调 used(k) 起冷却。 */
  onPick: (k: K) => void;
  /** 冷却之外，现在让不让用（比如弹珠还在飞）。 */
  enabled: () => boolean;
  /** 这个道具的效果正开着（按钮发光）。 */
  active?: (k: K) => boolean;
}

export type PowerBar<K extends string> = ReturnType<typeof powerBar<K>>;

export function powerBar<K extends string>(scene: Phaser.Scene, o: PowerBarOpts<K>) {
  const size = o.size ?? 80;
  const step = size + (o.gap ?? 10);
  const x0 = o.x - (step * (o.items.length - 1)) / 2;
  const slots = o.items.map((it, i) => {
    const c = scene.add.container(x0 + i * step, o.y).setDepth(500);
    const bg = scene.add.graphics();
    const img = scene.add.image(0, 0, it.icon[0], it.icon[1]);
    const base = (size * 1.02) / img.width;
    img.setScale(base);
    const sweep = scene.add.graphics();
    const secs = label(scene, 0, 0, '', { size: Math.round(size * 0.38) });
    const badge = scene.add.graphics();
    const cnt = label(scene, size * 0.36, size * 0.34, '', { size: 24, strokeThickness: 5 });
    c.add([bg, img, sweep, secs, badge, cnt]);
    c.setSize(size + 6, size + 14).setInteractive({ useHandCursor: true });
    const s = { it, c, bg, img, base, sweep, secs, badge, cnt, left: 0, shown: -1, sel: false };
    c.on('pointerup', (_p: unknown, _x: number, _y: number, e?: Phaser.Types.Input.EventData) => {
      e?.stopPropagation();
      if (s.left > 0 || o.count(it.kind) <= 0 || !o.enabled()) {
        scene.tweens.add({ targets: img, angle: { from: -8, to: 0 }, duration: 160 });
        return;
      }
      Sfx.play('ui_click');
      scene.tweens.add({
        targets: c,
        scale: { from: 0.86, to: 1 },
        duration: 200,
        ease: 'Back.Out',
      });
      o.onPick(it.kind);
    });
    return s;
  });
  type Slot = (typeof slots)[number];
  const drawBg = (s: Slot) => {
    const on = s.sel || o.active?.(s.it.kind);
    const r = size / 2;
    s.bg.clear();
    if (on) s.bg.fillStyle(0xffe14d, 0.45).fillCircle(0, 0, r + 8);
    s.bg.fillStyle(0x140c28, 0.78).fillCircle(0, 0, r);
    s.bg.lineStyle(4, on ? 0xffe14d : 0xffc93c, on ? 1 : 0.7).strokeCircle(0, 0, r);
  };
  const refresh = () => {
    for (const s of slots) {
      const n = o.count(s.it.kind);
      drawBg(s);
      s.img.setAlpha(n > 0 ? (o.enabled() || s.left > 0 ? 1 : 0.6) : 0.28);
      s.badge.clear();
      if (n > 0) s.badge.fillStyle(0xe84a7f, 1).fillCircle(size * 0.36, size * 0.34, 17);
      s.cnt.setText(n > 0 ? num(n) : '');
      if (n > s.shown && s.shown >= 0)
        scene.tweens.add({
          targets: s.img,
          scale: { from: s.base * 1.45, to: s.base },
          duration: 320,
          ease: 'Back.Out',
        });
      s.shown = n;
    }
  };
  // 冷却跟着场景走：暂停（弹窗、切后台）时不走
  const tick = (_time: number, delta: number) => {
    for (const s of slots) {
      if (s.left <= 0) continue;
      s.left = Math.max(0, s.left - delta / 1000);
      s.sweep.clear();
      if (s.left <= 0) {
        s.secs.setText('');
        if (o.count(s.it.kind) > 0) {
          Sfx.play('item', { volume: 0.5 });
          scene.tweens.add({
            targets: s.c,
            scale: { from: 1.2, to: 1 },
            duration: 300,
            ease: 'Back.Out',
          });
        }
        continue;
      }
      const k = s.left / s.it.cooldown;
      s.sweep
        .fillStyle(0x05020f, 0.68)
        .slice(0, 0, size / 2 - 1, -Math.PI / 2 - Math.PI * 2 * k, -Math.PI / 2)
        .fillPath();
      const text = String(Math.ceil(s.left));
      if (s.secs.text !== text) s.secs.setText(text);
    }
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, tick);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
    scene.events.off(Phaser.Scenes.Events.UPDATE, tick),
  );
  refresh();
  const slot = (k: K) => slots.find((s) => s.it.kind === k);
  return {
    refresh,
    /** 用掉了一个：起冷却。 */
    used(k: K) {
      const s = slot(k);
      if (s) s.left = s.it.cooldown;
      refresh();
    },
    cooling: (k: K) => (slot(k)?.left ?? 0) > 0,
    /** 救急（卡死、步数用完）时让攒着的道具马上能用。 */
    ready() {
      for (const s of slots) {
        s.left = 0;
        s.sweep.clear();
        s.secs.setText('');
        if (o.count(s.it.kind) > 0)
          scene.tweens.add({ targets: s.c, scale: 1.18, duration: 220, yoyo: true, repeat: 3 });
      }
      refresh();
    },
    select(k: K | null) {
      for (const s of slots) s.sel = s.it.kind === k;
      refresh();
    },
    /** 道具从 (x,y) 飞进道具栏。 */
    flyIn(k: K, x: number, y: number) {
      const s = slot(k);
      if (!s) return;
      const img = scene.add.image(x, y, s.it.icon[0], s.it.icon[1]).setDepth(720).setScale(0.4);
      scene.tweens.chain({
        targets: img,
        tweens: [
          { scale: 1.25, y: y - 40, duration: 200, ease: 'Back.Out' },
          { x: s.c.x, y: s.c.y, scale: s.base, duration: 380, ease: 'Cubic.In' },
        ],
        onComplete: () => {
          img.destroy();
          Sfx.play('item');
          refresh();
        },
      });
    },
  };
}

// ───────────────────────── Boss 血条

export interface BossBarState {
  hp: number;
  max: number;
  /** 下一个动作的图标，和还有几步。 */
  intent?: Frame | null;
  timer?: number;
}

export function bossBar(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  name: string,
  s0: BossBarState,
) {
  const c = scene.add.container(x, y).setDepth(60);
  const g = scene.add.graphics();
  const bw = w - 78;
  const title = label(scene, bw / 2, -24, name, { size: 25, color: '#FFE14D' });
  fitWidth(title, bw);
  const hpText = label(scene, bw / 2, 9, '', { size: 23, strokeThickness: 5 });
  const icon = scene.add.image(w - 34, -4, '__DEFAULT').setVisible(false);
  const timer = label(scene, w - 12, 20, '', { size: 26, strokeThickness: 6 });
  c.add([g, title, hpText, icon, timer]);
  const st = { shown: s0.hp / s0.max };
  let cur = s0;
  const draw = () => {
    const k = Math.max(0, cur.hp / cur.max);
    g.clear();
    g.fillStyle(0x12091c, 0.85).fillRoundedRect(0, -7, bw, 32, 16);
    if (st.shown > 0.02)
      g.fillStyle(0xffffff, 0.85).fillRoundedRect(4, -3, (bw - 8) * st.shown, 24, 12);
    if (k > 0)
      g.fillStyle(k > 0.5 ? 0xe8304e : k > 0.25 ? 0xff7a2c : 0xffc21c, 1).fillRoundedRect(
        4,
        -3,
        Math.max(20, (bw - 8) * k),
        24,
        12,
      );
    g.lineStyle(3, 0xffc93c, 1).strokeRoundedRect(0, -7, bw, 32, 16);
  };
  const set = (s: BossBarState) => {
    const hit = s.hp < cur.hp;
    const soon = s.timer !== undefined && s.timer <= 1;
    cur = s;
    hpText.setText(`${fmtBig(Math.max(0, s.hp))} / ${fmtBig(s.max)}`);
    if (s.intent) icon.setTexture(s.intent[0], s.intent[1]).setVisible(true);
    else icon.setVisible(false);
    scene.tweens.killTweensOf(icon);
    icon.setScale(1);
    if (s.intent && soon)
      scene.tweens.add({ targets: icon, scale: 1.2, duration: 260, yoyo: true, repeat: -1 });
    timer.setText(s.intent && s.timer ? num(s.timer) : '').setColor(soon ? '#FF8A8A' : '#FFFFFF');
    draw();
    if (hit || st.shown > s.hp / s.max)
      scene.tweens.add({ targets: st, shown: s.hp / s.max, duration: 420, onUpdate: draw });
    else st.shown = s.hp / s.max;
  };
  set(s0);
  return { c, set };
}

// ───────────────────────── 出场卡

/** 第一次遇到的小怪/陷阱/道具，或 Boss 出场：一张卡，点一下继续。 */
export function introCard(
  scene: Phaser.Scene,
  o: {
    icon: Frame;
    name: string;
    body: string;
    boss?: boolean;
    onClose: () => void;
  },
) {
  const { width: W, height: H } = scene.scale;
  const shade = dim(scene, o.boss ? 0.72 : 0.55).setDepth(780);
  const c = scene.add.container(W / 2, H / 2).setDepth(781);
  const ph = o.boss ? 620 : 470;
  c.add(makePanel(scene, 560, ph));
  const img = scene.add.image(0, -ph / 2 + (o.boss ? 210 : 165), o.icon[0], o.icon[1]);
  const size = o.boss ? 290 : 170;
  const k = size / Math.max(img.width, img.height);
  img.setScale(k);
  c.add(img);
  c.add(
    label(scene, 0, -ph / 2 + 12, t(o.boss ? 'mon.bossTag' : 'mon.newTag'), {
      size: 40,
      color: o.boss ? '#FF6A5C' : '#7BF2A8',
      strokeThickness: 9,
    }),
  );
  const ny = -ph / 2 + (o.boss ? 390 : 285);
  c.add(label(scene, 0, ny, o.name, { size: 46, color: INK, stroke: false, maxWidth: 500 }));
  c.add(
    label(scene, 0, ny + 36, o.body, {
      size: 28,
      color: '#5a6690',
      stroke: false,
      wrap: 490,
    }).setOrigin(0.5, 0),
  );
  c.add(
    label(scene, 0, ph / 2 - 34, t('mon.tapGo'), { size: 26, color: '#E84A7F', stroke: false }),
  );
  popIn(scene, c);
  scene.tweens.add({
    targets: img,
    y: img.y - 10,
    scaleY: k * 1.04,
    duration: 620,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.InOut',
  });
  Sfx.play(o.boss ? 'roar' : 'item');
  if (o.boss) {
    scene.cameras.main.shake(320, 0.008);
    vibrate([40, 40, 60]);
  }
  let open = true;
  shade.setInteractive();
  // 等一下再认点击，免得上一屏的连点把卡片直接点掉
  scene.time.delayedCall(350, () =>
    shade.once('pointerup', () => {
      if (!open) return;
      open = false;
      scene.tweens.killTweensOf(img);
      scene.tweens.add({
        targets: c,
        scale: 0.6,
        alpha: 0,
        duration: 160,
        onComplete: () => {
          c.destroy();
          shade.destroy();
          // 过一帧再放开操作：这一下点击不算瞄准/滑动
          scene.time.delayedCall(30, o.onClose);
        },
      });
    }),
  );
}

/** Boss 倒下：连环爆炸 + 彩纸，完了调 done。 */
export function bossDown(
  scene: Phaser.Scene,
  view: Phaser.GameObjects.Container,
  r: number,
  done: () => void,
) {
  scene.tweens.killTweensOf(view);
  const { x, y } = view;
  Sfx.play('bossdie');
  vibrate([60, 40, 60, 40, 120]);
  scene.tweens.add({ targets: view, x: x + 6, duration: 40, yoyo: true, repeat: 12 });
  for (let i = 0; i < 6; i++)
    scene.time.delayedCall(i * 110, () => {
      const px = x + Phaser.Math.Between(-r, r) * 0.8;
      const py = y + Phaser.Math.Between(-r, r) * 0.8;
      burst(scene, px, py, 'fx-star', 12, {
        tint: [0xffc93c, 0xff5e3a, 0xffffff],
        speed: { min: 140, max: 460 },
      });
      const ring = scene.add.image(px, py, 'fx-ring').setDepth(740).setTint(0xffe14d).setScale(0.3);
      scene.tweens.add({
        targets: ring,
        scale: 2.4,
        alpha: 0,
        duration: 340,
        onComplete: () => ring.destroy(),
      });
    });
  scene.time.delayedCall(700, () => {
    scene.cameras.main.flash(240, 255, 240, 190);
    scene.cameras.main.shake(260, 0.012);
    confetti(scene, 50);
    scene.tweens.add({
      targets: view,
      scale: 0,
      angle: 200,
      duration: 260,
      ease: 'Back.In',
      onComplete: () => view.setVisible(false),
    });
  });
  scene.time.delayedCall(1150, done);
}

/** 小圆徽标（还有几步行动）。 */
export function timerBadge(scene: Phaser.Scene, x: number, y: number, r = 16) {
  const g = scene.add.graphics();
  const tx = label(scene, 0, 0, '', { size: Math.round(r * 1.5), strokeThickness: 4 });
  const c = scene.add.container(x, y, [g, tx]).setVisible(false);
  return Object.assign(c, {
    set(n: number | undefined) {
      if (n === undefined || n <= 0) return c.setVisible(false);
      const soon = n <= 1;
      g.clear()
        .fillStyle(soon ? 0xe8304e : 0x3a2a7a, 1)
        .fillCircle(0, 0, r)
        .lineStyle(3, 0xffffff, 0.9)
        .strokeCircle(0, 0, r);
      tx.setText(num(n));
      return c.setVisible(true);
    },
  });
}
