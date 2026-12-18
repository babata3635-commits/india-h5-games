import Phaser from 'phaser';

export const FONT = '"Baloo 2","Nunito","Trebuchet MS","Segoe UI",system-ui,sans-serif';

/** 运行时生成的小贴图：粒子、光晕等。在 BootScene 里调用一次。 */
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
    [0, 'rgba(255,236,200,.9)'],
    [0.6, 'rgba(240,190,130,.5)'],
    [1, 'rgba(240,190,130,0)'],
  ]);
  radial('fx-glow', 512, [
    [0, 'rgba(255,250,210,.95)'],
    [0.25, 'rgba(255,220,120,.55)'],
    [1, 'rgba(255,200,80,0)'],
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
}

/** 竖向渐变天空贴图。 */
export function makeSkyTexture(scene: Phaser.Scene, key: string, colors: string[], h: number) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const c = scene.textures.createCanvas(key, 16, h)!;
  const ctx = c.getContext();
  const g = ctx.createLinearGradient(0, 0, 0, h);
  colors.forEach((col, i) =>
    g.addColorStop(colors.length === 1 ? 0 : i / (colors.length - 1), col),
  );
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, h);
  c.refresh();
}

/** 带淡出过场地切换场景。 */
export function goto(scene: Phaser.Scene, key: string, data?: object, ms = 260) {
  if (scene.data.get('leaving')) return;
  scene.data.set('leaving', true);
  scene.input.enabled = false;
  scene.cameras.main.fadeOut(ms, 26, 15, 43);
  scene.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
    scene.scene.start(key, data);
  });
}

export function fadeIn(scene: Phaser.Scene, ms = 300) {
  scene.data.set('leaving', false);
  scene.input.enabled = true;
  scene.cameras.main.fadeIn(ms, 26, 15, 43);
}

/** 弹出一行飘字（+50、Revived! 等）。 */
export function floatText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  color = '#fff3b0',
  size = 40,
) {
  const tx = scene.add
    .text(x, y, text, {
      fontFamily: FONT,
      fontSize: `${size}px`,
      fontStyle: 'bold',
      color,
      stroke: '#5a2a00',
      strokeThickness: 6,
    })
    .setOrigin(0.5)
    .setDepth(900)
    .setScale(0.4);
  scene.tweens.add({ targets: tx, scale: 1, duration: 180, ease: 'Back.Out' });
  scene.tweens.add({
    targets: tx,
    y: y - 90,
    alpha: 0,
    delay: 250,
    duration: 550,
    ease: 'Cubic.In',
    onComplete: () => tx.destroy(),
  });
  return tx;
}

export function formatSun(n: number) {
  return n.toLocaleString('en-US');
}
