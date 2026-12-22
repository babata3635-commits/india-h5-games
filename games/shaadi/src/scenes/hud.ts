/**
 * 顶部资源条：等级（经验环）· 体力（带回复倒计时）· 金币 · 星星。场景页和棋盘共用。
 * 数字不会立刻跳：set() 之后由 flyTo 的到达回调 bump()，或者 delay 毫秒后自己滚动过去。
 */
import Phaser from 'phaser';
import { punch } from '../../../_kit/src/fx2';
import { num, t } from '../../../_kit/src/i18n';
import { label } from '../../../_kit/src/ui';
import { ENERGY_MAX } from '../logic/economy';
import { game, clock } from '../state';
import { ATLAS, GOLD_N, rollNumber } from './art';

export type Res = 'energy' | 'coins' | 'stars' | 'xp';

interface Pill {
  c: Phaser.GameObjects.Container;
  icon: Phaser.GameObjects.Image;
  tx: Phaser.GameObjects.Text;
  shown: number;
  w: number;
}

export class Hud {
  readonly c: Phaser.GameObjects.Container;
  private pills = {} as Record<'energy' | 'coins' | 'stars', Pill>;
  private lvTx!: Phaser.GameObjects.Text;
  private xpRing!: Phaser.GameObjects.Graphics;
  private xpShown = 0;
  private lvShown = 0;
  private timer!: Phaser.GameObjects.Text;
  private badge!: Phaser.GameObjects.Container;

  constructor(
    private scene: Phaser.Scene,
    y: number,
    o: { left?: number; onEnergy?: () => void; onLevel?: () => void } = {},
  ) {
    const W = scene.scale.width;
    this.c = scene.add.container(0, y).setDepth(700);
    const left = o.left ?? 96;
    // 等级徽章
    const bx = left + 34;
    const badge = scene.add.container(bx, 0);
    const bg = scene.add.graphics();
    bg.fillStyle(0x1d2b53, 0.3).fillEllipse(3, 34, 70, 18);
    bg.fillStyle(0x1d2b53, 1).fillCircle(0, 0, 38);
    bg.fillStyle(0x3a2a6e, 1).fillCircle(0, 0, 35);
    this.xpRing = scene.add.graphics();
    const ic = scene.add.image(0, -2, ATLAS, 'ic_xp').setScale(0.66);
    this.lvTx = label(scene, 0, 2, '1', { size: 30, color: '#FFFFFF', strokeThickness: 6 });
    badge.add([bg, this.xpRing, ic, this.lvTx]);
    badge.setSize(80, 80).setInteractive({ useHandCursor: true });
    badge.on('pointerup', () => o.onLevel?.());
    this.badge = badge;
    this.c.add(badge);

    const right = W - 16;
    const pw = Math.min(150, (right - (bx + 46)) / 3 - 10);
    const xs = [0, 1, 2].map((i) => bx + 46 + 22 + i * (pw + 12) + pw / 2);
    this.pills.energy = this.pill(xs[0]!, pw, 'ic_bolt');
    this.pills.coins = this.pill(xs[1]!, pw, 'ic_coin');
    this.pills.stars = this.pill(xs[2]!, pw, 'ic_star');
    this.timer = label(scene, xs[0]! + 8, 36, '', {
      size: 19,
      color: '#FFF4DC',
      strokeThickness: 4,
    });
    this.c.add(this.timer);
    // 体力加号
    const plus = scene.add.container(xs[0]! + pw / 2 - 4, 0);
    const pg = scene.add.graphics();
    pg.fillStyle(0x1d2b53, 1).fillCircle(0, 0, 15);
    pg.fillStyle(0x5bba47, 1).fillCircle(0, 0, 12.5);
    pg.fillStyle(0xffffff, 1).fillRect(-6, -2, 12, 4).fillRect(-2, -6, 4, 12);
    plus.add(pg);
    this.c.add(plus);
    const ep = this.pills.energy.c;
    ep.setSize(pw + 30, 60).setInteractive({ useHandCursor: true });
    ep.on('pointerup', () => o.onEnergy?.());
    this.sync(false);
  }

  private pill(x: number, w: number, frame: string): Pill {
    const s = this.scene;
    const c = s.add.container(x, 0);
    const g = s.add.graphics();
    g.fillStyle(0x1d2b53, 0.9).fillRoundedRect(-w / 2, -22, w, 44, 22);
    g.fillStyle(0x4a0f26, 0.92).fillRoundedRect(-w / 2 + 3, -19, w - 6, 38, 19);
    g.lineStyle(2, GOLD_N, 0.75).strokeRoundedRect(-w / 2 + 3, -19, w - 6, 38, 19);
    g.fillStyle(0xffffff, 0.12).fillRoundedRect(-w / 2 + 14, -16, w - 28, 12, 6);
    const icon = s.add.image(-w / 2 + 4, 0, ATLAS, frame);
    icon.setScale(52 / Math.max(icon.width, icon.height));
    const tx = label(s, 10, -1, '0', { size: 26, color: '#FFFFFF', strokeThickness: 5 });
    c.add([g, icon, tx]);
    this.c.add(c);
    return { c, icon, tx, shown: -1, w };
  }

  /** 飞行物的目标（图标的世界坐标） */
  target(r: Res): { x: number; y: number } {
    if (r === 'xp') return { x: this.c.x + this.badge.x, y: this.c.y + this.badge.y };
    const p = this.pills[r];
    return { x: this.c.x + p.c.x + p.icon.x, y: this.c.y + p.c.y };
  }

  icon(r: Res): Phaser.GameObjects.GameObject & { x: number; y: number } {
    return r === 'xp' ? this.badge : this.pills[r].icon;
  }

  /** 让某个计数器（立即或 delay 后）滚到当前值 */
  sync(animate = true, only?: Res, delay = 0) {
    const g = game();
    const run = () => {
      const vals: Record<'energy' | 'coins' | 'stars', number> = {
        energy: g.energy,
        coins: g.coins,
        stars: g.stars,
      };
      for (const k of ['energy', 'coins', 'stars'] as const) {
        if (only && only !== k) continue;
        const p = this.pills[k];
        const v = vals[k];
        if (p.shown === v) continue;
        const fmt = (n: number) => num(n);
        if (animate && p.shown >= 0) {
          rollNumber(this.scene, p.tx, p.shown, v, fmt);
          punch(p.icon, 0.3);
        } else p.tx.setText(fmt(v));
        p.shown = v;
        p.tx.setScale(1);
        if (p.tx.width > p.w - 40) p.tx.setScale((p.w - 40) / p.tx.width);
      }
      if (!only || only === 'xp') {
        if (this.lvShown && g.level !== this.lvShown && animate) punch(this.badge, 0.3);
        this.lvShown = g.level;
        this.lvTx.setText(String(g.level));
        const k = g.xp / g.xpNeed();
        if (animate) {
          this.scene.tweens.addCounter({
            from: this.xpShown,
            to: k,
            duration: 500,
            ease: 'Cubic.Out',
            onUpdate: (tw) => this.drawXp(tw.getValue() ?? k),
          });
        } else this.drawXp(k);
        this.xpShown = k;
      }
    };
    if (delay > 0) this.scene.time.delayedCall(delay, run);
    else run();
  }

  private drawXp(k: number) {
    const g = this.xpRing.clear();
    g.lineStyle(6, 0x1d2b53, 0.8).strokeCircle(0, 0, 32);
    if (k > 0.005) {
      g.lineStyle(6, 0x7fd1f2, 1);
      g.beginPath();
      g.arc(0, 0, 32, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, k));
      g.strokePath();
    }
  }

  /** 每秒：体力倒计时 */
  tick(now: number) {
    const g = game();
    const ms = g.nextEnergyIn(now);
    this.timer.setText(ms > 0 ? clock(ms) : g.energy >= ENERGY_MAX ? t('shaadi.full') : '');
    if (this.pills.energy.shown !== g.energy) this.sync(true, 'energy');
  }
}
