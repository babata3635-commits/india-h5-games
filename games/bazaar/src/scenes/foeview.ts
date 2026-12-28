/**
 * 小怪和 Boss 的画面。逻辑（board.ts）只说谁在哪、干了什么；这里负责把它们画出来、跟着牌走、播进场退场。
 *
 * - 猴子蹲在牌上、山羊趴在两块牌上：每帧追着脚下那块牌的位置（缓动着追，所以“跳到另一块牌”自然就有动画）。
 * - 乌鸦停在牌堆左上方的空中，头上的数字 = 还有几步扔叶子。
 * - 老鼠蹲在货槽里牌的后面，占一格，头上的数字 = 还待几步。
 * - Boss 站在右上角，下面是血条（剩几组）和出招倒计时（还有几步）。
 */
import Phaser from 'phaser';
import { isReducedMotion, punch, ring } from '../../../_kit/src/fx2';
import { burst } from '../../../_kit/src/fx';
import { label } from '../../../_kit/src/ui';
import type { Bazaar, Foe } from '../logic/board';
import type { BossId, FoeKind } from '../logic/geo';
import { CH2_BOSSES } from '../logic/foes';
import { ATLAS, FOES_ATLAS, type TileView, sfx } from './view';

export interface FoeHost {
  scene: Phaser.Scene;
  g: Bazaar;
  views: Map<number, TileView>;
  oy: number;
  /** 货槽第 i 格的中心。 */
  trayPos(i: number): { x: number; y: number };
  /** 货槽里现在画着几张牌（含还没爆开的组）。 */
  trayLen(): number;
  tapFoe(uid: number): void;
  /** 乌鸦停在哪一侧（Boss 在右上角时停左边）。 */
  crowSide: 1 | -1;
}

interface FoeSprite {
  uid: number;
  kind: FoeKind;
  c: Phaser.GameObjects.Container;
  img: Phaser.GameObjects.Image;
  badge: Phaser.GameObjects.Container | null;
  badgeTx: Phaser.GameObjects.Text | null;
  /** 正在退场（不再跟随位置）。 */
  leaving: boolean;
  /** 第二帧（跳/飞/跑）一直显示到这个时间。 */
  actUntil: number;
  bornAt: number;
}

/** 小怪图的大小（相对牌的缩放）和原点。 */
const LOOK: Record<FoeKind, { k: number; ox: number; oy: number }> = {
  bandar: { k: 0.8, ox: 0.5, oy: 0.86 },
  kauwa: { k: 0.66, ox: 0.5, oy: 0.6 },
  chuha: { k: 0.62, ox: 0.5, oy: 0.75 },
  bakri: { k: 0.92, ox: 0.47, oy: 0.72 },
};

/** 没下到小怪图集时的替身颜色。 */
const FALLBACK_TINT: Record<FoeKind, number> = {
  bandar: 0x9a5a2e,
  kauwa: 0x2a3150,
  chuha: 0x9ca2b8,
  bakri: 0xf4f0e6,
};

export function foeArt(scene: Phaser.Scene) {
  return scene.textures.exists(FOES_ATLAS);
}

export class FoeLayer {
  private sprites = new Map<number, FoeSprite>();
  private h: FoeHost;
  /** 刚走的小怪最后站在哪（掉的道具从那儿飞出来）。 */
  private last = new Map<number, { x: number; y: number }>();

  constructor(h: FoeHost) {
    this.h = h;
  }

  private get s() {
    return this.h.scene;
  }

  /** 开局 / 读档：在场的小怪直接画上（不播进场）。 */
  sync() {
    for (const f of this.h.g.foes)
      if (f.state === 'here' && !this.sprites.has(f.uid)) this.make(f, 'start');
  }

  has(uid: number) {
    return this.sprites.has(uid);
  }

  /** 小怪现在画在哪（掉道具、扔叶子从这里飞出）。 */
  pos(uid: number): { x: number; y: number } | null {
    const sp = this.sprites.get(uid);
    if (!sp) return this.last.get(uid) ?? null;
    return { x: sp.c.x, y: sp.c.y - 40 * sp.c.scaleY };
  }

  private make(f: Foe, by: 'start' | 'boss' | 'hole', from?: { x: number; y: number }) {
    const s = this.s;
    const art = foeArt(s);
    const look = LOOK[f.kind];
    const img = art
      ? s.add.image(0, 0, FOES_ATLAS, `${f.kind}_0`).setOrigin(look.ox, look.oy)
      : s.add.image(0, 0, 'fx-soft').setTint(FALLBACK_TINT[f.kind]).setScale(1.4);
    const c = s.add.container(0, 0, [img]);
    // 点的范围：图的大小（Phaser 给容器的点击坐标会先加上半个宽高）
    const w = art ? img.width : 120;
    const hgt = art ? img.height : 120;
    c.setSize(w, hgt);
    c.setInteractive(
      new Phaser.Geom.Rectangle(w * (0.5 - look.ox), hgt * (0.5 - look.oy), w, hgt),
      Phaser.Geom.Rectangle.Contains,
    );
    c.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      punch(c, 0.12, 160);
      this.h.tapFoe(f.uid);
    });
    let badge: Phaser.GameObjects.Container | null = null;
    let badgeTx: Phaser.GameObjects.Text | null = null;
    if (f.kind !== 'bandar') {
      const bx = w * (1 - look.ox) - 26;
      const by = -hgt * look.oy + 22;
      const bg = art
        ? s.add.image(0, 0, FOES_ATLAS, 'timer_badge').setScale(0.9)
        : s.add.circle(0, 0, 24, 0x7b4fc9);
      badgeTx = label(s, 0, -1, '', { size: 30, color: '#FFF4DC' });
      badge = s.add.container(bx, by, [bg, badgeTx]);
      c.add(badge);
    }
    const sp: FoeSprite = {
      uid: f.uid,
      kind: f.kind,
      c,
      img,
      badge,
      badgeTx,
      leaving: false,
      actUntil: 0,
      bornAt: s.time.now,
    };
    this.sprites.set(f.uid, sp);
    const to = this.target(f);
    if (by === 'start' && !from) {
      c.setPosition(to.x, to.y).setScale(0);
      s.tweens.add({ targets: c, scale: to.s, duration: 320, ease: 'Back.Out', delay: 150 });
    } else {
      const W = s.scale.width;
      const start =
        from ??
        (f.kind === 'kauwa'
          ? { x: this.h.crowSide > 0 ? W + 90 : -90, y: this.h.oy + 120 }
          : f.kind === 'chuha'
            ? { x: -60, y: to.y }
            : f.kind === 'bakri'
              ? { x: to.x < W / 2 ? -150 : W + 150, y: to.y }
              : { x: to.x, y: -120 });
      c.setPosition(start.x, start.y).setScale(to.s);
      sp.actUntil = s.time.now + 700;
      sfx(f.kind === 'chuha' ? 'tap_2' : 'slot', {
        semi: f.kind === 'chuha' ? 9 : -4,
        volume: 0.6,
      });
    }
    c.setDepth(to.d);
    this.badge(sp, f);
    // 偶尔做个小动作（猴子挠头蹦一下、乌鸦扑扇、老鼠抖胡子、山羊嚼两口）
    if (!isReducedMotion())
      s.time.addEvent({
        delay: 2200 + Math.random() * 1600,
        loop: true,
        callback: () => {
          if (!c.active || sp.leaving) return;
          sp.actUntil = s.time.now + (f.kind === 'bakri' ? 900 : 380);
        },
      });
    return sp;
  }

  /** 这只小怪该在哪（不含动画）。 */
  private target(f: Foe): { x: number; y: number; s: number; d: number } {
    const look = LOOK[f.kind];
    const W = this.s.scale.width;
    if (f.kind === 'bandar' || f.kind === 'bakri') {
      const a = this.h.views.get(f.on);
      const b = f.kind === 'bakri' ? this.h.views.get(f.on2) : a;
      if (a && b) {
        const sc = (a.scaleX + b.scaleX) / 2;
        return {
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2 + (f.kind === 'bakri' ? 30 : 22) * sc,
          s: sc * look.k,
          d: Math.max(a.depth, b.depth) + 6,
        };
      }
    }
    if (f.kind === 'chuha') {
      const mice = this.h.g.foes.filter((m) => m.kind === 'chuha' && m.state === 'here');
      const i = this.h.trayLen() + Math.max(0, mice.indexOf(f));
      const p = this.h.trayPos(Math.min(6, i));
      return { x: p.x, y: p.y + 28, s: look.k, d: 2140 };
    }
    // 乌鸦：牌堆上方一侧
    const crows = this.h.g.foes.filter((m) => m.kind === 'kauwa' && m.state === 'here');
    const k = Math.max(0, crows.indexOf(f));
    const x = this.h.crowSide > 0 ? W - 88 - k * 110 : 88 + k * 110;
    return { x, y: this.h.oy + 262, s: look.k, d: 940 };
  }

  private badge(sp: FoeSprite, f: Foe) {
    if (!sp.badgeTx || !sp.badge) return;
    const n = f.kind === 'kauwa' || f.kind === 'chuha' ? f.timer : f.kind === 'bakri' ? f.life : 0;
    const was = sp.badgeTx.text;
    sp.badgeTx.setText(String(Math.max(0, n)));
    sp.badgeTx.setColor(n <= 1 && f.kind !== 'bakri' ? '#FF8A6A' : '#FFF4DC');
    if (was && was !== sp.badgeTx.text) punch(sp.badge, 0.25, 180);
  }

  /** 每次播完一串事件：数字跟着逻辑走。 */
  refresh() {
    for (const f of this.h.g.foes) {
      const sp = this.sprites.get(f.uid);
      if (sp && !sp.leaving) this.badge(sp, f);
    }
  }

  /** 每帧：跟着牌走、换帧、轻轻呼吸。 */
  update(time: number, dt: number) {
    const k = Math.min(1, dt * 0.012);
    for (const sp of this.sprites.values()) {
      if (sp.leaving) continue;
      const f = this.h.g.foes[sp.uid];
      if (!f) continue;
      const to = this.target(f);
      const c = sp.c;
      const dx = to.x - c.x;
      const dy = to.y - c.y;
      c.x += dx * k;
      c.y += dy * k;
      if (time - sp.bornAt > 480 && !this.s.tweens.isTweening(c))
        c.setScale(c.scaleX + (to.s - c.scaleX) * k);
      c.setDepth(to.d);
      const moving = Math.abs(dx) + Math.abs(dy) > 14;
      if (foeArt(this.s)) sp.img.setFrame(`${sp.kind}_${moving || time < sp.actUntil ? 1 : 0}`);
      if (sp.kind === 'kauwa') sp.img.y = Math.sin(time / 380 + sp.uid) * 6;
      else if (!moving) sp.img.setScale(1, 1 + Math.sin(time / 520 + sp.uid) * 0.025);
      if (sp.kind === 'bandar' || sp.kind === 'chuha') sp.img.setFlipX(dx < -6);
    }
  }

  /** 来了。 */
  enter(uid: number, by: 'start' | 'boss' | 'hole', from?: { x: number; y: number }) {
    const f = this.h.g.foes[uid];
    if (!f) return;
    this.sprites.get(uid)?.c.destroy();
    this.sprites.delete(uid);
    const sp = this.make(f, by, from);
    ring(this.s, sp.c.x, sp.c.y, { color: 0xffe14d, from: 10, to: 60, ms: 300, depth: 3000 });
  }

  /** 猴子跳：亮一下第二帧（位置自己追过去）。 */
  hop(uid: number) {
    const sp = this.sprites.get(uid);
    if (!sp) return;
    sp.actUntil = this.s.time.now + 500;
    sfx('tap_0', { semi: 7, volume: 0.6 });
  }

  /** 走了：赶走的往外跑/飞，被笼子抓的笼子罩下来，脚下的牌没了的蹦下去。 */
  leave(uid: number, why: 'shoo' | 'tired' | 'cage' | 'free' | 'away') {
    const sp = this.sprites.get(uid);
    if (!sp) return;
    this.last.set(uid, { x: sp.c.x, y: sp.c.y - 40 * sp.c.scaleY });
    this.sprites.delete(uid);
    sp.leaving = true;
    sp.c.disableInteractive();
    sp.badge?.setVisible(false);
    const s = this.s;
    const c = sp.c;
    const W = s.scale.width;
    if (foeArt(s)) sp.img.setFrame(`${sp.kind}_1`);
    if (why === 'cage') {
      const cage = s.add
        .image(c.x, c.y - 260, foeArt(s) ? FOES_ATLAS : ATLAS, foeArt(s) ? 'b_cage' : 'lock')
        .setDepth(c.depth + 1)
        .setScale(0.9);
      s.tweens.add({
        targets: cage,
        y: c.y - 30 * c.scaleY,
        duration: 260,
        ease: 'Bounce.Out',
        onComplete: () =>
          s.tweens.add({
            targets: [cage, c],
            scale: 0,
            alpha: 0,
            delay: 300,
            duration: 260,
            ease: 'Back.In',
            onComplete: () => {
              cage.destroy();
              c.destroy();
            },
          }),
      });
      return;
    }
    const slow = why === 'tired';
    let tx = c.x;
    let ty = c.y;
    if (sp.kind === 'kauwa') {
      tx = this.h.crowSide > 0 ? W + 120 : -120;
      ty = c.y - 260;
    } else if (sp.kind === 'chuha') {
      tx = -80;
    } else if (sp.kind === 'bakri') {
      tx = c.x < W / 2 ? -200 : W + 200;
    } else {
      tx = c.x + (c.x < W / 2 ? -1 : 1) * 160;
      ty = -140;
    }
    if (why === 'shoo') {
      burst(
        s,
        c.x,
        c.y - 30,
        ATLAS,
        7,
        { speed: { min: 80, max: 220 }, scale: { start: 0.5, end: 0 }, lifespan: 420 },
        3100,
        'fx_star',
      );
      sfx('tap_1', { semi: 5, volume: 0.6 });
    }
    sp.img.setFlipX(tx < c.x && sp.kind !== 'kauwa');
    s.tweens.add({
      targets: c,
      x: tx,
      y: ty,
      angle: why === 'shoo' && sp.kind === 'bandar' ? 25 : 0,
      duration: slow ? 1100 : 620,
      ease: sp.kind === 'bandar' ? 'Back.In' : 'Cubic.In',
      onComplete: () => c.destroy(),
    });
  }

  clear() {
    for (const sp of this.sprites.values()) sp.c.destroy();
    this.sprites.clear();
  }
}

/** Boss 站在牌堆右上方：图 + 血条 + 出招倒计时。 */
export class BossView {
  readonly c: Phaser.GameObjects.Container;
  private img: Phaser.GameObjects.Image;
  private hpFill: Phaser.GameObjects.Graphics;
  private hpTx: Phaser.GameObjects.Text;
  private timerTx: Phaser.GameObjects.Text;
  private timer: Phaser.GameObjects.Container;
  private hpShown = 1;
  private atlas: string;
  private frame: string;
  private s: Phaser.Scene;
  private g: Bazaar;
  readonly id: BossId;
  private barW = 260;
  private bar: Phaser.GameObjects.Container;

  constructor(s: Phaser.Scene, g: Bazaar, x: number, y: number, scale: number) {
    this.s = s;
    this.g = g;
    const id = g.boss!.def.id;
    this.id = id;
    const ch2 = CH2_BOSSES.has(id);
    if (ch2 && s.textures.exists('mela')) {
      this.atlas = 'mela';
      this.frame = `boss_${id}`;
    } else if (s.textures.exists(FOES_ATLAS)) {
      // 第二章的图没下到：用第一章最像的那个顶上
      this.atlas = FOES_ATLAS;
      this.frame = `boss_${ch2 ? (id === 'mushak' ? 'sardar' : id === 'ullu' ? 'rani' : id === 'kathputli' ? 'jadugar' : 'thug') : id}`;
    } else {
      this.atlas = ATLAS;
      this.frame = '';
    }
    this.img = this.frame
      ? s.add.image(0, 0, this.atlas, `${this.frame}_0`).setOrigin(0.5, 0.95)
      : s.add.image(0, -80, 'fx-soft').setTint(0x5a2e9c).setScale(3);
    this.c = s.add.container(x, y, [this.img]).setDepth(930).setScale(scale);
    // 血条在 Boss 脚下（不跟着 Boss 缩放）
    const by = y + 18;
    this.bar = s.add.container(x, by).setDepth(945);
    const hasFoes = s.textures.exists(FOES_ATLAS);
    const frame = hasFoes ? s.add.image(0, 0, FOES_ATLAS, 'hp_frame').setScale(0.68) : null;
    this.barW = hasFoes ? (420 - 52) * 0.68 : 260;
    this.hpFill = s.add.graphics();
    this.hpTx = label(s, 0, -1, '', { size: 20, color: '#FFF4DC' });
    if (frame) this.bar.add(frame);
    this.bar.add([this.hpFill, this.hpTx]);
    // 出招倒计时：Boss 左脚边的小沙漏章
    const tb = hasFoes
      ? s.add.image(0, 0, FOES_ATLAS, 'timer_badge').setScale(1.1)
      : s.add.circle(0, 0, 28, 0x7b4fc9);
    this.timerTx = label(s, 0, -1, '', { size: 32, color: '#FFF4DC' });
    this.timer = s.add.container(x - 120 * scale - 30, y - 40, [tb, this.timerTx]).setDepth(946);
    this.hpShown = Math.ceil(g.left / 3) / Math.max(1, g.boss!.max);
    this.drawHp(this.hpShown);
    this.hpTx.setText(String(Math.ceil(g.left / 3)));
    this.refresh();
    if (!isReducedMotion())
      s.tweens.add({
        targets: this.img,
        scaleY: 1.03,
        scaleX: 0.985,
        duration: 1100,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
  }

  /** Boss 现在的头顶位置（技能、掉落从这里出）。 */
  get top() {
    return { x: this.c.x, y: this.c.y - 200 * this.c.scaleY };
  }

  private drawHp(frac: number) {
    const w = this.barW;
    const g = this.hpFill;
    g.clear();
    const x0 = -w / 2;
    g.fillStyle(0x3a0e1a, 1).fillRoundedRect(x0, -8, w, 16, 8);
    const f = Math.max(0, Math.min(1, frac));
    if (f > 0) {
      g.fillStyle(f > 0.5 ? 0xe0222e : f > 0.25 ? 0xff7a1a : 0xffc93c, 1);
      g.fillRoundedRect(x0, -8, Math.max(16, w * f), 16, 8);
      g.fillStyle(0xffffff, 0.35).fillRoundedRect(x0 + 4, -6, Math.max(8, w * f - 8), 5, 3);
    }
    // 阶段刻度
    const P = this.g.boss?.def.phases.length ?? 1;
    g.fillStyle(0xffe14d, 1);
    for (let i = 1; i < P; i++) g.fillRect(x0 + w * (1 - i / P) - 2, -10, 4, 20);
  }

  /** 倒计时和眩晕。 */
  refresh() {
    const b = this.g.boss;
    if (!b) return;
    const was = this.timerTx.text;
    if (b.stun > 0) {
      this.timerTx.setText('zZ').setColor('#9FE0FF');
    } else {
      this.timerTx
        .setText(String(Math.max(0, b.timer)))
        .setColor(b.timer <= 1 ? '#FF8A6A' : '#FFF4DC');
    }
    if (was && was !== this.timerTx.text) punch(this.timer, 0.2, 160);
  }

  /** 掉血。 */
  hit(hp: number, max: number) {
    const to = hp / Math.max(1, max);
    const from = this.hpShown;
    this.hpShown = to;
    this.hpTx.setText(`${hp}`);
    this.s.tweens.addCounter({
      from,
      to,
      duration: 360,
      ease: 'Cubic.Out',
      onUpdate: (tw) => this.drawHp(tw.getValue() ?? to),
    });
    this.img.setTint(0xff8a8a);
    this.s.time.delayedCall(140, () => this.img.clearTint());
    const x0 = this.c.x;
    this.s.tweens.add({
      targets: this.c,
      x: x0 + 8,
      duration: 50,
      yoyo: true,
      repeat: 2,
      onComplete: () => this.c.setX(x0),
    });
    punch(this.bar, 0.08, 160);
  }

  /** 出招：换出招帧、喊一句。 */
  cast(line: string) {
    if (this.frame) this.img.setFrame(`${this.frame}_1`);
    punch(this.c, 0.12, 260);
    this.s.time.delayedCall(1300, () => {
      if (this.frame && this.img.active) this.img.setFrame(`${this.frame}_0`);
    });
    this.bubble(line, 1300);
  }

  bubble(text: string, ms: number) {
    const s = this.s;
    const W = s.scale.width;
    const x = Math.min(W - 170, Math.max(170, this.c.x - 150));
    const y = this.c.y - 230 * this.c.scaleY;
    const hasArt = s.textures.exists(FOES_ATLAS);
    const tx = label(s, 0, -10, text, { size: 26, color: '#1D2B53', stroke: false, maxWidth: 250 });
    const bg = hasArt
      ? s.add
          .image(0, 0, FOES_ATLAS, 'bubble')
          .setScale(Math.max(0.9, (tx.width + 60) / 300), 0.9)
          .setFlipX(true)
      : s.add.rectangle(0, -10, tx.width + 40, 60, 0xfff6e2);
    const c = s.add.container(x, y, [bg, tx]).setDepth(3150).setScale(0);
    s.tweens.add({ targets: c, scale: 1, duration: 220, ease: 'Back.Out' });
    s.tweens.add({
      targets: c,
      alpha: 0,
      delay: ms,
      duration: 240,
      onComplete: () => c.destroy(),
    });
  }

  /** 进入下一阶段：变大一下、发光。 */
  phase() {
    flashRing(this.s, this.c.x, this.c.y - 100 * this.c.scaleY);
    this.s.tweens.add({
      targets: this.c,
      scale: this.c.scale * 1.12,
      duration: 200,
      yoyo: true,
      ease: 'Sine.Out',
    });
  }

  /** 被打败：往后倒、淡出。 */
  defeat() {
    if (this.frame) this.img.setFrame(`${this.frame}_1`);
    this.s.tweens.killTweensOf(this.img);
    this.s.tweens.add({
      targets: this.c,
      angle: 80,
      y: this.c.y + 40,
      alpha: 0,
      duration: 700,
      ease: 'Back.In',
    });
    this.s.tweens.add({ targets: [this.bar, this.timer], alpha: 0, duration: 400 });
  }

  /** 眩晕（被笼子关住）。 */
  stun() {
    this.img.setTint(0x9fb8ff);
    this.s.time.delayedCall(500, () => this.img.clearTint());
    this.refresh();
  }
}

function flashRing(s: Phaser.Scene, x: number, y: number) {
  ring(s, x, y, { color: 0xff4ae0, from: 30, to: 180, ms: 480, depth: 3100 });
  ring(s, x, y, { color: 0xffe14d, from: 20, to: 120, ms: 380, depth: 3100 });
}
