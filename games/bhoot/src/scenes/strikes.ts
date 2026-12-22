import Phaser from 'phaser';
import { flash, ring, shake } from '../../../_kit/src/fx2';
import type { Pt } from '../logic/world';
import { A, type Img } from './common';

const ADD = Phaser.BlendModes.ADD;

/**
 * 战斗特效：全部用常驻发射器 + 回收的贴图，后期满屏也不会每帧新建对象。
 * 坐标都是屏幕坐标（逻辑 y + oy，由调用方换算）。
 */
export class Strikes {
  private free: Img[] = [];
  private live = 0;
  private sparks: Phaser.GameObjects.Particles.ParticleEmitter;
  private stars: Phaser.GameObjects.Particles.ParticleEmitter;
  private smoke: Phaser.GameObjects.Particles.ParticleEmitter;
  private embers: Phaser.GameObjects.Particles.ParticleEmitter;
  private frost: Phaser.GameObjects.Particles.ParticleEmitter;
  private salt: Phaser.GameObjects.Particles.ParticleEmitter;
  private cloth: Phaser.GameObjects.Particles.ParticleEmitter;
  private shards: Phaser.GameObjects.Particles.ParticleEmitter;
  private numbers: Array<{ tx: Phaser.GameObjects.Text; busy: boolean }> = [];
  private bigAt = 0;

  constructor(private scene: Phaser.Scene) {
    const mk = (
      tex: string,
      depth: number,
      cfg: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig,
      max = 60,
    ) =>
      scene.add
        .particles(0, 0, tex, { emitting: false, maxAliveParticles: max, ...cfg })
        .setDepth(depth);
    this.sparks = mk(
      'fx-sparkle',
      46,
      {
        speed: { min: 80, max: 260 },
        lifespan: { min: 160, max: 320 },
        scale: { start: 0.55, end: 0 },
        rotate: { min: 0, max: 360 },
        blendMode: 'ADD',
      },
      70,
    );
    this.stars = mk('fx-star', 47, {
      speed: { min: 120, max: 420 },
      lifespan: { min: 300, max: 620 },
      scale: { start: 0.8, end: 0 },
      rotate: { min: 0, max: 360 },
      gravityY: 500,
      tint: [0xffc93c, 0xfff4dc, 0xff9f1c],
    });
    this.smoke = mk('fx-steam', 19, {
      speed: { min: 20, max: 110 },
      lifespan: { min: 380, max: 700 },
      scale: { start: 0.5, end: 1.3 },
      alpha: { start: 0.55, end: 0 },
      tint: 0xcfc4ff,
    });
    this.embers = mk(
      'fx-soft',
      45,
      {
        speed: { min: 60, max: 300 },
        lifespan: { min: 260, max: 560 },
        scale: { start: 0.24, end: 0 },
        tint: [0xffd257, 0xff8a1c, 0xff4a1c],
        gravityY: -160,
        blendMode: 'ADD',
      },
      80,
    );
    this.frost = mk(A, 45, {
      frame: 'freeze_shard',
      speed: { min: 120, max: 380 },
      lifespan: { min: 300, max: 560 },
      scale: { start: 0.7, end: 0.1 },
      rotate: { min: 0, max: 360 },
      gravityY: 500,
    });
    this.salt = mk('fx-soft', 28, {
      speedY: { min: -260, max: -80 },
      speedX: { min: -60, max: 60 },
      lifespan: 420,
      scale: { start: 0.12, end: 0 },
      gravityY: 500,
    });
    this.cloth = mk(
      A,
      44,
      {
        frame: 'cloth_bit',
        speed: { min: 90, max: 260 },
        lifespan: 620,
        scale: { start: 0.8, end: 0.3 },
        alpha: { start: 1, end: 0 },
        rotate: { min: 0, max: 360 },
        gravityY: 420,
      },
      40,
    );
    this.shards = mk(
      A,
      44,
      {
        frame: 'matka_shard',
        speed: { min: 140, max: 340 },
        lifespan: 620,
        scale: { start: 0.8, end: 0.4 },
        rotate: { min: 0, max: 360 },
        gravityY: 900,
      },
      40,
    );
  }

  /** 从池里拿一张图放一次补间就收回。满了（> 110 张在飞）就不放，保证帧率。 */
  shot(
    tex: string,
    frame: string | undefined,
    x: number,
    y: number,
    o: {
      depth?: number;
      scale?: number;
      sx?: number;
      sy?: number;
      to?: number;
      toX?: number;
      toY?: number;
      alpha?: number;
      ms?: number;
      delay?: number;
      angle?: number;
      spin?: number;
      tint?: number;
      add?: boolean;
      dx?: number;
      dy?: number;
      ox?: number;
      oy?: number;
      ease?: string;
    },
  ) {
    if (this.live > 110) return;
    this.live++;
    const im = (this.free.pop() ?? this.scene.add.image(0, 0, tex))
      .setTexture(tex, frame)
      .setPosition(x, y)
      .setOrigin(o.ox ?? 0.5, o.oy ?? 0.5)
      .setDepth(o.depth ?? 45)
      .setAlpha(o.alpha ?? 1)
      .setAngle(o.angle ?? 0)
      .setScale(o.sx ?? o.scale ?? 1, o.sy ?? o.scale ?? 1)
      .setBlendMode(o.add ? ADD : Phaser.BlendModes.NORMAL)
      .setVisible(true);
    if (o.tint === undefined) im.clearTint();
    else im.setTint(o.tint);
    const s0 = o.scale ?? 1;
    this.scene.tweens.add({
      targets: im,
      alpha: 0,
      scaleX: o.toX ?? o.to ?? o.sx ?? s0,
      scaleY: o.toY ?? o.to ?? o.sy ?? s0,
      x: x + (o.dx ?? 0),
      y: y + (o.dy ?? 0),
      angle: (o.angle ?? 0) + (o.spin ?? 0),
      delay: o.delay ?? 0,
      duration: o.ms ?? 260,
      ease: o.ease ?? 'Quad.Out',
      onComplete: () => {
        im.setVisible(false);
        this.live--;
        this.free.push(im);
      },
    });
  }

  private wave(x: number, y: number, r: number, color: number, ms = 300, depth = 44) {
    this.shot('fx-ring-mid', undefined, x, y, {
      scale: (r * 0.3) / 104,
      to: r / 104,
      tint: color,
      ms,
      depth,
    });
  }

  hit(x: number, y: number, crit: boolean, tint: number) {
    this.sparks.setParticleTint(tint);
    this.sparks.emitParticleAt(x, y, crit ? 6 : 2);
    if (crit)
      this.shot('fx-sparkle', undefined, x, y, {
        scale: 1.8,
        to: 0.4,
        spin: 90,
        ms: 180,
        add: true,
        tint: 0xffe08a,
      });
  }

  /** 伤害数字（回收 14 个 Text，忙不过来就不冒）。 */
  number(x: number, y: number, s: string, color: string, size: number) {
    let n = this.numbers.find((q) => !q.busy);
    if (!n) {
      if (this.numbers.length >= 14) return;
      n = {
        busy: false,
        tx: this.scene.add
          .text(0, 0, '', {
            fontFamily: '"Baloo 2", "Noto Sans", sans-serif',
            fontStyle: 'bold',
            fontSize: '34px',
            stroke: '#1D2B53',
            strokeThickness: 6,
          })
          .setOrigin(0.5)
          .setDepth(60),
      };
      this.numbers.push(n);
    }
    const q = n;
    q.busy = true;
    q.tx.setText(s).setColor(color).setPosition(x, y).setAlpha(1).setVisible(true);
    const k = size / 34;
    q.tx.setScale(k * 1.5);
    this.scene.tweens.add({ targets: q.tx, scale: k, duration: 120, ease: 'Quad.Out' });
    this.scene.tweens.add({
      targets: q.tx,
      y: y - 58,
      alpha: 0,
      delay: 160,
      duration: 420,
      ease: 'Quad.In',
      onComplete: () => {
        q.busy = false;
        q.tx.setVisible(false);
      },
    });
  }

  /** 小鬼消散："噗"一团烟 + 几片布 + 一缕小魂往上飘。 */
  poof(x: number, y: number, r: number, frame: string, scale: number, flip: boolean, big: boolean) {
    this.shot(A, frame, x, y, {
      scale,
      toX: scale * 1.5,
      toY: scale * 0.2,
      alpha: 0.95,
      ms: 150,
      depth: 17,
      tint: 0xffffff,
      spin: flip ? 12 : -12,
    });
    for (let i = 0; i < 4; i++)
      this.shot(A, `puff_${i}`, x, y - i * 5, {
        scale: (r * 2.6) / 128,
        to: (r * (3.1 + i * 0.25)) / 128,
        delay: i * 60,
        ms: 110 + (i === 3 ? 140 : 0),
        alpha: i ? 0.9 : 1,
        depth: 18 + i * 0.1,
      });
    this.stars.emitParticleAt(x, y, big ? 14 : 4);
    this.cloth.emitParticleAt(x, y, big ? 6 : 2);
    if (big) {
      this.wave(x, y, r * 3.4, 0xffe9a8, 380);
      this.smoke.emitParticleAt(x, y, 8);
    }
  }

  pot(x: number, y: number) {
    this.shards.emitParticleAt(x, y, 9);
    this.wave(x, y, 70, 0xffb27a, 220);
  }

  /** 折线闪电：每段拆成两截带抖动，外层紫光 + 内层白芯。 */
  bolt(pts: Pt[], oy: number, width = 1, ms = 170) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(1, Math.min(6, Math.round(d / 110)));
      let px = a.x;
      let py = a.y;
      for (let k = 1; k <= n; k++) {
        const end = k === n;
        const j = end ? 0 : 26;
        const qx = Phaser.Math.Linear(a.x, b.x, k / n) + (Math.random() * 2 - 1) * j;
        const qy = Phaser.Math.Linear(a.y, b.y, k / n) + (Math.random() * 2 - 1) * j;
        const len = Math.hypot(qx - px, qy - py);
        const ang = (Math.atan2(qy - py, qx - px) * 180) / Math.PI;
        this.shot(A, 'bolt_seg', (px + qx) / 2, (py + qy) / 2 + oy, {
          sx: (len * 1.18) / 128,
          sy: 0.95 * width,
          toX: (len * 1.18) / 128,
          toY: 0.25 * width,
          angle: ang,
          ms,
          add: true,
          depth: 48,
        });
        px = qx;
        py = qy;
      }
      this.shot('fx-soft', undefined, b.x, b.y + oy, {
        scale: 0.8 * width,
        to: 0.2,
        tint: 0xb9a2ff,
        add: true,
        ms: ms + 40,
      });
    }
  }

  thunder(x: number, y: number, r: number, oy: number) {
    const top = { x: x + (Math.random() * 2 - 1) * 90, y: -oy - 40 };
    this.bolt([top, { x, y }], oy, 2.1, 240);
    this.shot('fx-soft', undefined, x, y + oy, {
      scale: r / 34,
      to: r / 60,
      tint: 0xcdbcff,
      add: true,
      ms: 260,
    });
    this.wave(x, y + oy, r * 1.1, 0xe5dcff, 320);
    this.sparks.setParticleTint(0xe0d0ff);
    this.sparks.emitParticleAt(x, y + oy, 10);
    this.big(0.005, 140);
  }

  /** 爆炸：火（agni / anaar / patakha）、烟花（aatish）、碎冰（shatter / hail）。 */
  explode(x: number, y: number, r: number, kind: string) {
    if (kind === 'thunder') return;
    if (kind === 'shatter' || kind === 'hail') {
      this.frost.emitParticleAt(x, y, kind === 'hail' ? 5 : 10);
      this.shot('fx-soft', undefined, x, y, {
        scale: r / 46,
        to: r / 80,
        tint: 0x9fe4ff,
        add: true,
        ms: 220,
      });
      this.wave(x, y, r, 0xbfeeff, 280);
      return;
    }
    const firework = kind === 'aatish';
    const color = firework
      ? [0xffc93c, 0xff6fae, 0x7fe3ff, 0x9bf27a, 0xc58cff][Math.floor(Math.random() * 5)]!
      : 0xff8a2a;
    this.shot('fx-soft', undefined, x, y, {
      scale: r / 34,
      to: r / 70,
      tint: color,
      add: true,
      ms: 260,
    });
    this.shot('fx-soft', undefined, x, y, {
      scale: r / 70,
      to: 0.1,
      add: true,
      ms: 160,
      depth: 46,
    });
    this.wave(x, y, r * 1.05, firework ? color : 0xffd98a, 320);
    if (firework) {
      const n = 10;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
        this.shot('fx-streak', undefined, x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3, {
          sx: 0.1,
          sy: 0.5,
          toX: 0.34,
          toY: 0.1,
          angle: (a * 180) / Math.PI,
          dx: Math.cos(a) * r * 0.8,
          dy: Math.sin(a) * r * 0.8,
          tint: color,
          add: true,
          ms: 420,
        });
      }
      this.stars.emitParticleAt(x, y, 5);
      this.big(0.004, 110);
    } else {
      this.embers.emitParticleAt(x, y, kind === 'anaar' ? 14 : 8);
      if (kind === 'anaar')
        // 火花喷泉：往上喷几道
        for (let i = -2; i <= 2; i++)
          this.shot('fx-streak', undefined, x + i * 10, y, {
            sx: 0.14,
            sy: 0.6,
            toX: 0.42,
            toY: 0.1,
            angle: -90 + i * 17,
            dx: i * r * 0.32,
            dy: -r * 1.15,
            tint: 0xffc04a,
            add: true,
            ms: 360,
          });
    }
  }

  ember(x: number, y: number) {
    this.embers.emitParticleAt(x, y, 1);
  }
  frostAt(x: number, y: number, n: number) {
    this.frost.emitParticleAt(x, y, n);
  }
  saltAt(x: number, y: number) {
    this.salt.emitParticleAt(x, y, 1);
  }
  smokeAt(x: number, y: number, n: number) {
    this.smoke.emitParticleAt(x, y, n);
  }
  starsAt(x: number, y: number, n: number) {
    this.stars.emitParticleAt(x, y, n);
  }

  /** 芥子爆开：一圈金色短线。 */
  tadka(x: number, y: number, fire: boolean) {
    this.wave(x, y, 90, fire ? 0xff9a3c : 0xffe08a, 240);
    this.shot('fx-rays', undefined, x, y, {
      scale: 0.1,
      to: 0.42,
      tint: fire ? 0xff8a2a : 0xffd257,
      add: true,
      spin: 30,
      ms: 240,
    });
  }

  shock(x: number, y: number, reach: number, salted: boolean) {
    for (let i = 0; i < (salted ? 3 : 2); i++)
      this.shot(A, 'shock_ring', x, y, {
        scale: 0.3,
        to: (reach * (1 - i * 0.12)) / 112,
        delay: i * 80,
        ms: 460,
        alpha: 0.9,
        tint: salted ? 0xe8fbff : 0xffd9a0,
        depth: 27,
      });
    this.big(salted ? 0.005 : 0.003, 160);
  }

  /** 光矛 / 光炮命中的一瞬：整列亮一下。 */
  lance(x: number, y: number, w: number) {
    this.shot(A, 'lance', x, y, {
      sx: (w * 1.7) / 96,
      sy: (y + 20) / 512,
      toX: 0.05,
      toY: (y + 20) / 512,
      oy: 1,
      ms: 300,
      add: true,
      depth: 43,
      ease: 'Cubic.In',
    });
    this.shot('fx-soft', undefined, x, y, {
      scale: 1.6,
      to: 0.3,
      tint: 0xe9ff9a,
      add: true,
      ms: 240,
    });
  }

  /** 震屏限频：同时一堆爆炸时不要一直抖。 */
  big(intensity: number, ms: number) {
    const now = this.scene.time.now;
    if (now - this.bigAt < 220) return;
    this.bigAt = now;
    shake(this.scene, { intensity, ms });
  }

  bomb(W: number, H: number) {
    flash(this.scene, { color: 0xfff0c0, alpha: 0.7, ms: 300, depth: 590 });
    shake(this.scene, { intensity: 0.014, ms: 420 });
    ring(this.scene, W / 2, H * 0.7, { color: 0xffc93c, from: 80, to: 900, ms: 620, depth: 58 });
    for (let i = 0; i < 12; i++)
      this.scene.time.delayedCall(i * 45, () =>
        this.explode(
          Phaser.Math.Between(60, W - 60),
          Phaser.Math.Between(H * 0.18, H * 0.74),
          Phaser.Math.Between(70, 120),
          'aatish',
        ),
      );
  }
}
