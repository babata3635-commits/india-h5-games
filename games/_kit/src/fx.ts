import Phaser from 'phaser';
import { ensureFx2Textures } from './fx2';

export const FONT =
  '"Sun Mark","Baloo 2","Noto Sans","Noto Sans Devanagari","Trebuchet MS",system-ui,sans-serif';
export const INK = '#1D2B53';
export const INK_N = 0x1d2b53;
export const CREAM = '#FFF4DC';
export const GOLD = '#FFC93C';

export const PALETTE = [
  0xffc93c, 0xff9f1c, 0xf2542d, 0x1fa398, 0x7fd1f2, 0x5bba47, 0xe84a7f, 0x7b4fc9,
];

/** 运行时生成的小贴图：粒子、光晕等。Boot 里调用一次。 */
export function makeFxTextures(scene: Phaser.Scene) {
  const tex = scene.textures;
  const radial = (key: string, size: number, stops: Array<[number, string]>) => {
    if (tex.exists(key)) return;
    const c = tex.createCanvas(key, size, size)!;
    const ctx = c.getContext();
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(([o, col]) => g.addColorStop(o, col));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    c.refresh();
  };
  radial('fx-spark', 32, [
    [0, 'rgba(255,255,255,1)'],
    [0.3, 'rgba(255,240,170,.9)'],
    [1, 'rgba(255,200,60,0)'],
  ]);
  radial('fx-dust', 48, [
    [0, 'rgba(255,244,220,.9)'],
    [0.6, 'rgba(230,200,160,.5)'],
    [1, 'rgba(230,200,160,0)'],
  ]);
  radial('fx-glow', 256, [
    [0, 'rgba(255,250,210,.95)'],
    [0.25, 'rgba(255,220,120,.55)'],
    [1, 'rgba(255,200,80,0)'],
  ]);
  radial('fx-dot', 24, [
    [0, 'rgba(255,255,255,1)'],
    [0.7, 'rgba(255,255,255,1)'],
    [1, 'rgba(255,255,255,0)'],
  ]);

  if (!tex.exists('fx-star')) {
    const s = 40;
    const c = tex.createCanvas('fx-star', s, s)!;
    const ctx = c.getContext();
    ctx.translate(s / 2, s / 2);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? s / 2 - 2 : s / 5;
      const a = (Math.PI * i) / 5 - Math.PI / 2;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.fill();
    c.refresh();
  }
  if (!tex.exists('fx-confetti')) {
    const c = tex.createCanvas('fx-confetti', 16, 10)!;
    const ctx = c.getContext();
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 16, 10);
    c.refresh();
  }
  if (!tex.exists('fx-arrow')) {
    // 教学用的箭头（朝上），白色带深蓝描边
    const c = tex.createCanvas('fx-arrow', 120, 140)!;
    const ctx = c.getContext();
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(60, 10);
    ctx.lineTo(110, 66);
    ctx.lineTo(80, 66);
    ctx.lineTo(80, 130);
    ctx.lineTo(40, 130);
    ctx.lineTo(40, 66);
    ctx.lineTo(10, 66);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#1D2B53';
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.fill();
    c.refresh();
  }
  if (!tex.exists('fx-ring')) {
    const s = 128;
    const c = tex.createCanvas('fx-ring', s, s)!;
    const ctx = c.getContext();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(s / 2, s / 2, s / 2 - 8, 0, Math.PI * 2);
    ctx.stroke();
    c.refresh();
  }
  // v2 特效库（fx2.ts）的贴图也在这里一起生成，老游戏的 Boot 不用改
  ensureFx2Textures(scene);
}

/** 带淡出过场地切换场景。 */
export function goto(scene: Phaser.Scene, key: string, data?: object, ms = 220) {
  if (scene.data.get('leaving')) return;
  scene.data.set('leaving', true);
  scene.input.enabled = false;
  scene.cameras.main.fadeOut(ms, 29, 43, 83);
  scene.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
    scene.scene.start(key, data);
  });
}

export function fadeIn(scene: Phaser.Scene, ms = 260) {
  scene.data.set('leaving', false);
  scene.input.enabled = true;
  scene.cameras.main.fadeIn(ms, 29, 43, 83);
}

/** 弹出一行飘字（+50、Perfect! 等）。 */
export function floatText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  opts: { color?: string; size?: number; rise?: number; hold?: number; depth?: number } = {},
) {
  const tx = scene.add
    .text(x, y, text, {
      fontFamily: FONT,
      fontSize: `${opts.size ?? 40}px`,
      fontStyle: 'bold',
      color: opts.color ?? '#ffffff',
      stroke: INK,
      strokeThickness: Math.max(6, (opts.size ?? 40) / 6),
    })
    .setOrigin(0.5)
    .setDepth(opts.depth ?? 900)
    .setScale(0.3);
  // 不超出屏幕左右
  const half = tx.width / 2 + 12;
  tx.x = Phaser.Math.Clamp(x, half, Math.max(half, scene.scale.width - half));
  scene.tweens.add({ targets: tx, scale: 1, duration: 200, ease: 'Back.Out' });
  scene.tweens.add({
    targets: tx,
    y: y - (opts.rise ?? 90),
    alpha: 0,
    delay: opts.hold ?? 350,
    duration: 500,
    ease: 'Cubic.In',
    onComplete: () => tx.destroy(),
  });
  return tx;
}

/** 一次性粒子爆发，放完自动销毁。 */
export function burst(
  scene: Phaser.Scene,
  x: number,
  y: number,
  texture: string,
  count: number,
  config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig = {},
  depth = 800,
  frame?: string,
) {
  const em = scene.add.particles(x, y, texture, {
    frame,
    speed: { min: 120, max: 420 },
    angle: { min: 0, max: 360 },
    scale: { start: 0.9, end: 0 },
    alpha: { start: 1, end: 0 },
    lifespan: 550,
    emitting: false,
    ...config,
  });
  em.setDepth(depth);
  em.explode(count);
  scene.time.delayedCall(((config.lifespan as number) ?? 550) + 1200, () => em.destroy());
  return em;
}

/** 彩纸庆祝：从屏幕上方洒落。 */
export function confetti(scene: Phaser.Scene, count = 80) {
  const W = scene.scale.width;
  const em = scene.add.particles(0, -20, 'fx-confetti', {
    x: { min: 0, max: W },
    speedY: { min: 250, max: 620 },
    speedX: { min: -120, max: 120 },
    rotate: { min: 0, max: 360 },
    scale: { min: 0.7, max: 1.5 },
    tint: PALETTE,
    lifespan: 2600,
    gravityY: 220,
    emitting: false,
  });
  em.setDepth(950);
  em.explode(count);
  scene.time.delayedCall(3200, () => em.destroy());
}

/** 命中停顿：短暂把时间放慢，再恢复。 */
export function hitStop(scene: Phaser.Scene, ms = 90) {
  scene.tweens.timeScale = 0.05;
  scene.time.timeScale = 0.05;
  window.setTimeout(() => {
    if (!scene.sys.isActive() && !scene.sys.isPaused()) return;
    scene.tweens.timeScale = 1;
    scene.time.timeScale = 1;
  }, ms);
}
