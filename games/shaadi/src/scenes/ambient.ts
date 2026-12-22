/**
 * 场景的环境动画（layout.json 里每章的 ambient 列表）：灯串闪、花瓣飘、火苗跳、飞鸟、蝴蝶、
 * 彩旗、灯笼呼吸、舞台光柱、舞池地砖、彩纸、星点、烟花、水晶闪光、光尘。
 * 坐标是场景坐标（720×1280），由 map() 换成屏幕坐标。返回 setVisible / destroy。
 */
import Phaser from 'phaser';
import {
  ambient,
  glowPulse,
  impact,
  isReducedMotion,
  type AmbientHandle,
} from '../../../_kit/src/fx2';
import type { Ambient } from './assets';

type XY = { x: number; y: number };

export interface AmbientCtx {
  map(x: number, y: number): XY;
  scale: number;
  /** 某件装修（id）摆上了没有、它的显示对象 */
  piece(id: string): Phaser.GameObjects.Image | null;
  /** 场景坐标 (x, y) 落在哪件已摆好的装修上（没有 = null） */
  coveredBy(x: number, y: number): string | null;
  depth: number;
}

function ensureTextures(scene: Phaser.Scene) {
  const tex = scene.textures;
  if (!tex.exists('shaadi-bird')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.lineStyle(4, 0x2d2a44, 1);
    g.beginPath();
    g.moveTo(2, 4);
    g.lineTo(14, 12);
    g.lineTo(26, 4);
    g.strokePath();
    g.generateTexture('shaadi-bird', 28, 16);
    g.destroy();
  }
  if (!tex.exists('shaadi-fly')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x1d2b53, 1).fillEllipse(9, 10, 18, 16).fillEllipse(27, 10, 18, 16);
    g.fillStyle(0xffffff, 1).fillEllipse(9, 10, 14, 12).fillEllipse(27, 10, 14, 12);
    g.fillStyle(0x1d2b53, 1).fillRect(16, 4, 4, 14);
    g.generateTexture('shaadi-fly', 36, 20);
    g.destroy();
  }
  if (!tex.exists('shaadi-cone')) {
    const c = tex.createCanvas('shaadi-cone', 160, 512)!;
    const ctx = c.getContext();
    const grd = ctx.createLinearGradient(0, 0, 0, 512);
    grd.addColorStop(0, 'rgba(255,250,220,0.95)');
    grd.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.moveTo(70, 0);
    ctx.lineTo(90, 0);
    ctx.lineTo(160, 512);
    ctx.lineTo(0, 512);
    ctx.closePath();
    ctx.fill();
    c.refresh();
  }
}

const COLORS = [0xffc93c, 0xe84a7f, 0x7fd1f2, 0x5bba47, 0xff9f1c, 0x9b5de5];

export function buildAmbient(scene: Phaser.Scene, list: Ambient[], ctx: AmbientCtx) {
  ensureTextures(scene);
  const still = isReducedMotion();
  const handles: AmbientHandle[] = [];
  const objs: Phaser.GameObjects.GameObject[] = [];
  const offs: Array<() => void> = [];
  const timers: Phaser.Time.TimerEvent[] = [];
  const depth = ctx.depth;
  const s = ctx.scale;
  const area = (r: [number, number, number, number]) => {
    const a = ctx.map(r[0], r[1]);
    return { x: a.x, y: a.y, width: r[2] * s, height: r[3] * s };
  };
  const rectOf = (a: Ambient): [number, number, number, number] | null => {
    if (a.rect) return a.rect;
    if (a.target) {
      const img = ctx.piece(a.target);
      if (!img) return null;
      const w = img.displayWidth / s;
      const h = img.displayHeight / s;
      const c = img.getData('scene') as XY;
      return [c.x - w / 2, c.y - h / 2, w, h];
    }
    if (a.points?.length) {
      const xs = a.points.map((p) => p[0]);
      const ys = a.points.map((p) => p[1]);
      return [
        Math.min(...xs),
        Math.min(...ys) - 20,
        Math.max(...xs) - Math.min(...xs) || 40,
        Math.max(...ys) - Math.min(...ys) + 40,
      ];
    }
    return null;
  };
  const glow = (x: number, y: number, color: number, size: number, add = false) => {
    const p = ctx.map(x, y);
    const img = scene.add.image(p.x, p.y, 'fx-soft').setTint(color).setDepth(depth);
    img.setScale((size * s) / 128);
    if (add) img.setBlendMode(Phaser.BlendModes.ADD);
    objs.push(img);
    return img;
  };

  for (const a of list) {
    // 装修件相关的效果：件没摆上就不放
    if (a.target && !ctx.piece(a.target)) continue;
    const r = rectOf(a);
    if (!r) continue;
    switch (a.type) {
      case 'petals':
        handles.push(ambient(scene, 'petals', { area: area(r), count: 12, depth: depth + 1 }));
        break;
      case 'dust':
        handles.push(ambient(scene, 'dust', { area: area(r), count: 16, depth }));
        break;
      case 'fireflies':
        handles.push(ambient(scene, 'fireflies', { area: area(r), count: 12, depth }));
        break;
      case 'confetti': {
        const ar = area(r);
        const em = scene.add.particles(0, 0, 'fx-confetti', {
          x: { min: ar.x, max: ar.x + ar.width },
          y: ar.y - 10,
          speedY: { min: 40, max: 90 },
          speedX: { min: -30, max: 30 },
          rotate: { start: 0, end: 360 },
          scale: { min: 0.6, max: 1.1 },
          tint: COLORS,
          lifespan: (ar.height / 60) * 1000,
          frequency: 420,
          alpha: { start: 0.9, end: 0 },
        });
        em.setDepth(depth);
        if (still) em.timeScale = 0.35;
        objs.push(em);
        break;
      }
      case 'bunting': {
        const mid = { x: r[0] + r[2] / 2, y: r[1] + r[3] / 2 };
        // 拱门这种画好了彩旗的件摆上以后就不再叠一串
        if (ctx.coveredBy(mid.x, mid.y)) break;
        const p0 = a.points?.[0] ?? [r[0], r[1]];
        const p1 = a.points?.[a.points.length - 1] ?? [r[0] + r[2], r[1]];
        const st = ctx.map(p0[0], p0[1]);
        handles.push(
          ambient(scene, 'bunting', {
            area: { x: st.x, y: st.y, width: (p1[0] - p0[0]) * s, height: 60 },
            depth,
          }),
        );
        break;
      }
      case 'lights':
      case 'twinkle': {
        const n = a.type === 'lights' ? Math.round(r[2] / 40) : 12;
        for (let i = 0; i < n; i++) {
          const x = r[0] + (a.type === 'lights' ? (i + 0.5) * (r[2] / n) : Math.random() * r[2]);
          const y =
            r[1] +
            (a.type === 'lights'
              ? r[3] * (0.35 + 0.3 * Math.sin((i / n) * Math.PI))
              : Math.random() * r[3]);
          const img =
            a.type === 'lights'
              ? glow(x, y, COLORS[i % COLORS.length]!, 34)
              : glow(x, y, 0xfff4c0, 22);
          if (a.type === 'twinkle')
            img
              .setTexture('fx-sparkle')
              .setTint(0xffffff)
              .setScale((26 * s) / 48);
          img.setAlpha(0.15);
          scene.tweens.add({
            targets: img,
            alpha: a.type === 'lights' ? 0.95 : 0.9,
            duration: 500 + Math.random() * 500,
            yoyo: true,
            repeat: -1,
            delay: i * 170 + Math.random() * 300,
            ease: 'Sine.InOut',
          });
        }
        break;
      }
      case 'flame': {
        const pts: Array<[number, number]> =
          a.points ??
          [0.2, 0.5, 0.8].map((k) => [r[0] + r[2] * k, r[1] + r[3] * 0.25] as [number, number]);
        for (const [x, y] of pts) {
          // 火苗属于某件装修（diya 一排）：那件没摆上就不亮
          if (!a.target && !ctx.coveredBy(x, y)) continue;
          const f = glow(x, y - 6, 0xffa53a, 46);
          f.setAlpha(0.75);
          const core = glow(x, y - 8, 0xfff1b0, 16);
          if (!still) {
            scene.tweens.add({
              targets: [f, core],
              scaleY: f.scaleY * 1.25,
              alpha: { from: 0.55, to: 0.95 },
              duration: 140 + Math.random() * 120,
              yoyo: true,
              repeat: -1,
              ease: 'Sine.InOut',
              repeatDelay: Math.random() * 80,
            });
          }
        }
        break;
      }
      case 'lanterns_glow': {
        if (a.target) {
          const img = ctx.piece(a.target)!;
          offs.push(glowPulse(img, { color: 0xffb347, scale: 1.12, ms: 1800, alpha: 0.6 }));
          if (!still)
            scene.tweens.add({
              targets: img,
              angle: { from: -1.2, to: 1.2 },
              duration: 2200,
              yoyo: true,
              repeat: -1,
              ease: 'Sine.InOut',
            });
        } else {
          for (const [x, y] of a.points ?? []) {
            const g = glow(x, y, 0xffb347, 90);
            g.setAlpha(0.35);
            scene.tweens.add({
              targets: g,
              alpha: 0.8,
              duration: 1400,
              yoyo: true,
              repeat: -1,
              ease: 'Sine.InOut',
            });
          }
        }
        break;
      }
      case 'sway': {
        const img = ctx.piece(a.target!)!;
        if (!still)
          scene.tweens.add({
            targets: img,
            angle: { from: -1.6, to: 1.6 },
            duration: 1900,
            yoyo: true,
            repeat: -1,
            ease: 'Sine.InOut',
          });
        break;
      }
      case 'crystal_glint': {
        for (let i = 0; i < 8; i++) {
          const x = r[0] + r[2] * (0.15 + Math.random() * 0.7);
          const y = r[1] + r[3] * (0.3 + Math.random() * 0.6);
          const g = glow(x, y, 0xffffff, 26);
          g.setTexture('fx-sparkle')
            .setScale((30 * s) / 48)
            .setAlpha(0);
          scene.tweens.add({
            targets: g,
            alpha: 1,
            angle: 90,
            duration: 380,
            yoyo: true,
            repeat: -1,
            repeatDelay: 900 + Math.random() * 1800,
            delay: Math.random() * 2000,
          });
        }
        break;
      }
      case 'disco_tiles': {
        for (let i = 0; i < 10; i++) {
          const x = r[0] + r[2] * (0.12 + Math.random() * 0.76);
          const y = r[1] + r[3] * (0.2 + Math.random() * 0.65);
          const g = glow(x, y, COLORS[i % COLORS.length]!, 90, true);
          g.setAlpha(0).setScale(g.scaleX, g.scaleY * 0.55);
          scene.tweens.add({
            targets: g,
            alpha: 0.7,
            duration: 300,
            yoyo: true,
            repeat: -1,
            repeatDelay: 600 + Math.random() * 1400,
            delay: Math.random() * 1500,
          });
        }
        break;
      }
      case 'spotlight_sweep': {
        for (const [k, sign] of [
          [0.22, 1],
          [0.78, -1],
        ] as const) {
          const p = ctx.map(r[0] + r[2] * k, r[1] + r[3] * 0.25);
          const cone = scene.add.image(p.x, p.y, 'shaadi-cone').setOrigin(0.5, 0).setDepth(depth);
          cone
            .setBlendMode(Phaser.BlendModes.ADD)
            .setAlpha(0.32)
            .setScale(s * 1.1, s * 1.6);
          cone.setAngle(sign * 18);
          objs.push(cone);
          if (!still)
            scene.tweens.add({
              targets: cone,
              angle: -sign * 18,
              duration: 2600,
              yoyo: true,
              repeat: -1,
              ease: 'Sine.InOut',
            });
        }
        break;
      }
      case 'fireworks': {
        const ar = area(r);
        const burst = () => {
          const x = ar.x + ar.width * (0.1 + Math.random() * 0.8);
          const y = ar.y + ar.height * (0.15 + Math.random() * 0.6);
          impact(scene, x, y, {
            color: COLORS[Math.floor(Math.random() * COLORS.length)]!,
            power: 0.7 + Math.random() * 0.4,
            noShake: true,
            depth,
          });
        };
        timers.push(
          scene.time.addEvent({
            delay: 1700,
            loop: true,
            callback: () => !still && Math.random() < 0.8 && burst(),
          }),
        );
        break;
      }
      case 'birds': {
        const fly = () => {
          const y0 = r[1] + Math.random() * r[3];
          const dir = Math.random() < 0.5 ? 1 : -1;
          const n = 2 + Math.floor(Math.random() * 3);
          for (let i = 0; i < n; i++) {
            const st = ctx.map(
              dir > 0 ? -40 - i * 36 : 760 + i * 36,
              y0 + i * 14 * (i % 2 ? 1 : -1),
            );
            const b = scene.add
              .image(st.x, st.y, 'shaadi-bird')
              .setDepth(depth)
              .setAlpha(0.8)
              .setScale(0.7 * s);
            const end = ctx.map(dir > 0 ? 780 : -60, y0 - 60);
            scene.tweens.add({
              targets: b,
              scaleY: 0.25 * s,
              duration: 180,
              yoyo: true,
              repeat: -1,
            });
            scene.tweens.add({
              targets: b,
              x: end.x - (dir > 0 ? 0 : 0),
              y: end.y,
              duration: 9000,
              onComplete: () => b.destroy(),
            });
            objs.push(b);
          }
        };
        if (!still) {
          scene.time.delayedCall(1200, fly);
          timers.push(scene.time.addEvent({ delay: 11000, loop: true, callback: fly }));
        }
        break;
      }
      case 'butterflies': {
        for (let i = 0; i < 3; i++) {
          const b = scene.add
            .image(0, 0, 'shaadi-fly')
            .setDepth(depth + 1)
            .setScale(0.8 * s);
          b.setTint([0xffc93c, 0xe84a7f, 0x7fd1f2][i]!);
          objs.push(b);
          const ph = Math.random() * 10;
          const cx = r[0] + r[2] * (0.2 + 0.3 * i);
          const cy = r[1] + r[3] * 0.5;
          const upd = (time: number) => {
            const tt = time / 1000 + ph;
            const p = ctx.map(
              cx + Math.sin(tt * 0.4) * r[2] * 0.3,
              cy + Math.sin(tt * 0.9) * r[3] * 0.3,
            );
            b.setPosition(p.x, p.y);
            b.scaleX = 0.8 * s * Math.abs(Math.sin(tt * 9));
          };
          if (!still) {
            scene.events.on(Phaser.Scenes.Events.UPDATE, upd);
            offs.push(() => scene.events.off(Phaser.Scenes.Events.UPDATE, upd));
          } else upd(0);
        }
        break;
      }
      default:
        break;
    }
  }
  let alive = true;
  const destroy = () => {
    if (!alive) return;
    alive = false;
    handles.forEach((h) => h.destroy());
    offs.forEach((f) => f());
    timers.forEach((tm) => tm.remove());
    objs.forEach((o) => o.destroy());
  };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, destroy);
  return {
    destroy,
    setVisible(v: boolean) {
      handles.forEach((h) => h.setVisible(v));
      objs.forEach((o) => (o as unknown as Phaser.GameObjects.Components.Visible).setVisible?.(v));
    },
  };
}
