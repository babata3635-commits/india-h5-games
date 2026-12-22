/**
 * fx2.ts 的演示页（不进任何游戏的产物）。
 *  - 手动看：底部一排按钮，点哪个放哪个。
 *  - 自动截图：window.fx2demo.run(name) 触发，特效到"最上镜"的那一刻会把循环停住，
 *    并把 window.__fxShot 设成 name；截完调 window.fx2demo.resume()。
 * URL 参数：?canvas=1 用 Canvas 渲染器（看 loseFx 的降级）；?q=1 锁定全量粒子；?menu=0 藏按钮；
 *          ?reduce=1 打开"减少动效"。
 */
import Phaser from 'phaser';
import { FONT, INK, PALETTE, floatText, hitStop, makeFxTextures } from '../src/fx';
import * as fx2 from '../src/fx2';

const qs = new URLSearchParams(location.search);
const W = 720;
const H = Math.round(Math.min(1560, Math.max(1280, (720 * innerHeight) / innerWidth)));

declare global {
  interface Window {
    __fxShot?: string;
    __fxReady?: boolean;
    fx2demo: {
      names: string[];
      run(name: string): void;
      resume(): void;
      reset(): void;
      perf: typeof fx2.fxPerf;
      game: Phaser.Game;
      listeners(): Record<string, number>;
    };
  }
}

type Tile = Phaser.GameObjects.Image;

class Demo extends Phaser.Scene {
  tiles: Tile[] = [];
  counter!: Phaser.GameObjects.Text;
  coin!: Phaser.GameObjects.Image;
  coins = 0;
  edge?: ReturnType<typeof fx2.comboEdge>;

  constructor() {
    super('Demo');
  }

  create() {
    makeFxTextures(this);
    this.makeArt();
    this.coins = 0;
    this.edge = undefined;
    this.add.image(0, 0, 'demo-bg').setOrigin(0).setDisplaySize(W, H);
    // 远景的小房子剪影，给环境动画一个参照
    const g = this.add.graphics();
    g.fillStyle(0x3b2f6b, 0.55);
    for (let i = 0; i < 7; i++) {
      const bw = 90 + ((i * 37) % 50);
      const bh = 120 + ((i * 53) % 110);
      g.fillRoundedRect(i * 108 - 20, 330 - bh, bw, bh + 40, { tl: 14, tr: 14, bl: 0, br: 0 });
    }
    // 舞台：一块带金边的布
    const sx = 60;
    const sy = 400;
    const sw = W - 120;
    const sh = 640;
    g.fillStyle(0x1d2b53, 0.25).fillRoundedRect(sx + 6, sy + 12, sw, sh, 36);
    g.fillStyle(0x8c2f4f, 1).fillRoundedRect(sx, sy, sw, sh, 36);
    g.lineStyle(5, 0xffc93c, 1).strokeRoundedRect(sx + 12, sy + 12, sw - 24, sh - 24, 26);
    g.fillStyle(0xfff4dc, 1).fillRoundedRect(sx + 24, sy + 24, sw - 48, sh - 48, 18);

    this.tiles = [];
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 4; c++) {
        const i = (r * 4 + c * 3 + r) % PALETTE.length;
        const t = this.add
          .image(150 + c * 140, 500 + r * 142, `demo-tile-${i}`)
          .setData('color', PALETTE[i]);
        this.tiles.push(t);
        fx2.pressFx(t, () => this.merge(t));
        // 闲置呼吸，相位错开
        this.tweens.add({
          targets: t,
          scale: 1.025,
          duration: 1200 + ((r * 4 + c) % 5) * 130,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
          delay: (r * 4 + c) * 90,
        });
      }

    // 计数器
    this.add
      .rectangle(W - 130, 70, 200, 64, 0x1d2b53, 0.55)
      .setStrokeStyle(4, 0xffc93c)
      .setDepth(900);
    this.coin = this.add.image(W - 200, 70, 'fx-coin').setDepth(901);
    this.counter = this.add
      .text(W - 110, 70, '0', {
        fontFamily: FONT,
        fontSize: '40px',
        fontStyle: 'bold',
        color: '#FFF4DC',
        stroke: INK,
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(901);
    window.__fxReady = true;
  }

  makeArt() {
    const tex = this.textures;
    if (!tex.exists('demo-bg')) {
      const c = tex.createCanvas('demo-bg', 16, 256)!;
      const ctx = c.getContext();
      const gr = ctx.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, '#3a2f7a');
      gr.addColorStop(0.3, '#b0528a');
      gr.addColorStop(0.55, '#f08a4b');
      gr.addColorStop(1, '#7a3b52');
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, 16, 256);
      c.refresh();
    }
    PALETTE.forEach((col, i) => {
      const key = `demo-tile-${i}`;
      if (tex.exists(key)) return;
      const c = tex.createCanvas(key, 120, 124)!;
      const ctx = c.getContext();
      const hexs = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
      const rr = (x: number, y: number, w: number, h: number, r: number) => {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
      };
      ctx.fillStyle = 'rgba(29,43,83,.22)';
      ctx.beginPath();
      ctx.ellipse(60, 112, 46, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      const gr = ctx.createLinearGradient(10, 6, 110, 106);
      gr.addColorStop(0, '#fff3c0');
      gr.addColorStop(0.3, hexs(col));
      gr.addColorStop(1, '#5b2a6e');
      rr(8, 6, 104, 100, 26);
      ctx.fillStyle = hexs(col);
      ctx.fill();
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = gr;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 5;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.beginPath();
      ctx.ellipse(40, 30, 22, 10, -0.5, 0, Math.PI * 2);
      ctx.fill();
      c.refresh();
    });
  }

  /** 三段式合成：预备 → 爆发 → 余韵 */
  merge(t: Tile) {
    const color = t.getData('color') as number;
    const stop = fx2.glowPulse(t, { color, ms: 300 });
    this.time.delayedCall(80, () => {
      stop();
      hitStop(this, 60);
      fx2.impact(this, t.x, t.y, { color });
      floatText(this, t.x, t.y - 40, '+50', { color: '#FFC93C' });
      fx2.flyTo(this, t, this.coin, {
        count: 6,
        onEach: () => {
          this.counter.setText(String(++this.coins));
          fx2.punch(this.counter);
          fx2.punch(this.coin, 0.3);
        },
      });
    });
  }
}

const game = new Phaser.Game({
  type: qs.get('canvas') ? Phaser.CANVAS : Phaser.AUTO,
  parent: 'game',
  width: W,
  height: H,
  backgroundColor: '#1d2b53',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [Demo],
});
if (qs.get('q')) fx2.fxPerf.lock(1);
if (qs.has('reduce')) fx2.setReducedMotion(qs.get('reduce') === '1');

const scene = () => game.scene.getScene('Demo') as Demo;

/** 到 ms 这一刻（场景时间）把循环停住，等截图 */
function shot(name: string, ms: number) {
  const s = scene();
  // 用 tween 计时而不是 scene.time：Phaser 的 tween 走真实时间，Clock 走平滑后的 delta，
  // 在帧率很低的机器（比如无 GPU 的沙箱）上两者会差好几倍
  s.tweens.addCounter({
    duration: ms,
    onComplete: () => {
      game.events.once(Phaser.Core.Events.POST_RENDER, () => {
        if (qs.get('freeze') !== '0') game.loop.sleep();
        window.__fxShot = name;
      });
    },
  });
}

const demos: Record<string, [ms: number, run: (s: Demo) => void]> = {
  ring: [
    170,
    (s) => {
      fx2.ring(s, 180, 250, { color: 0xffffff, from: 20, to: 110 });
      fx2.ring(s, 360, 250, { color: 0xffc93c, from: 30, to: 140, width: 44, add: true });
      fx2.ring(s, 560, 250, { color: 0x7fd1f2, from: 10, to: 100, width: 6 });
      fx2.ring(s, 220, 640, { color: 0xe84a7f, from: 30, to: 130, width: 20 });
      fx2.ring(s, 500, 780, { color: 0x1fa398, from: 40, to: 150, width: 46 });
      fx2.ring(s, 360, 1130, { color: 0xfff4dc, from: 30, to: 120, add: true });
    },
  ],
  glowPulse: [
    60,
    (s) => {
      fx2.glowPulse(s.tiles[1]!, { color: 0xffe08a });
      fx2.glowPulse(s.tiles[6]!, { color: 0x7fd1f2 });
      fx2.glowPulse(s.tiles[9]!, { color: 0xe84a7f });
      fx2.glowPulse(s.coin, { color: 0xffc93c, scale: 2.4 });
    },
  ],
  flyTo: [
    1000,
    (s) => {
      fx2.flyTo(s, s.tiles[9]!, s.coin, {
        count: 12,
        onEach: () => {
          s.counter.setText(String(++s.coins));
          fx2.punch(s.counter);
        },
      });
    },
  ],
  impact: [
    150,
    (s) => {
      fx2.impact(s, s.tiles[5]!.x, s.tiles[5]!.y, { color: 0xe84a7f });
      fx2.impact(s, s.tiles[10]!.x, s.tiles[10]!.y, { color: 0x1fa398, power: 1.5, noShake: true });
      fx2.impact(s, 360, 240, { color: 0xffc93c, power: 0.7, noShake: true });
    },
  ],
  shake: [90, (s) => fx2.shake(s, { intensity: 18, ms: 400 })],
  flash: [50, (s) => fx2.flash(s, { color: 0xfff4dc, alpha: 0.7, ms: 260 })],
  streak: [
    95,
    (s) => {
      fx2.streak(s, 100, 300, 620, 180, { color: 0xffc93c });
      fx2.streak(s, s.tiles[0]!.x, s.tiles[0]!.y, s.tiles[15]!.x, s.tiles[15]!.y, {
        color: 0xe84a7f,
        width: 30,
      });
      fx2.streak(s, 620, 1120, 120, 1180, { color: 0x7fd1f2, width: 14 });
    },
  ],
  sparkleTrail: [
    900,
    (s) => {
      const a = s.add.image(100, 300, 'fx-coin').setDepth(700).setScale(1.2);
      const b = s.add.image(620, 1180, 'fx-star2').setDepth(700).setScale(0.6);
      fx2.sparkleTrail(a, { color: 0xffc93c });
      fx2.sparkleTrail(b, { color: 0xe84a7f, rate: 40 });
      s.tweens.add({ targets: a, x: 620, duration: 1100, ease: 'Sine.InOut' });
      s.tweens.add({ targets: a, y: 180, duration: 550, yoyo: true, ease: 'Sine.Out' });
      s.tweens.add({ targets: b, x: 120, duration: 1100, ease: 'Sine.InOut' });
      s.tweens.add({ targets: b, y: 1100, duration: 550, yoyo: true, ease: 'Sine.Out' });
    },
  ],
  combo2: [330, (s) => combo(s, 2)],
  combo4: [330, (s) => combo(s, 4)],
  combo5: [330, (s) => combo(s, 5)],
  combo8: [330, (s) => combo(s, 8)],
  combo10: [330, (s) => combo(s, 10)],
  combo15: [330, (s) => combo(s, 15)],
  vignette: [50, (s) => void fx2.vignette(s, { strength: 0.25 })],
  dust: [300, (s) => void fx2.ambient(s, 'dust', { count: 40 })],
  petals: [300, (s) => void fx2.ambient(s, 'petals')],
  fireflies: [
    700,
    (s) =>
      void fx2.ambient(s, 'fireflies', { area: { x: 0, y: 0, width: W, height: 380 }, count: 14 }),
  ],
  bunting: [
    400,
    (s) => {
      fx2.ambient(s, 'bunting', { area: { x: -10, y: 130, width: W + 20, height: 0 } });
      fx2.ambient(s, 'bunting', { area: { x: 120, y: 1090, width: 480, height: 0 }, count: 7 });
    },
  ],
  lights: [
    500,
    (s) => {
      fx2.ambient(s, 'lights', { area: { x: -10, y: 150, width: W + 20, height: 0 } });
      fx2.ambient(s, 'lights', { area: { x: 60, y: 372, width: W - 120, height: 0 }, count: 12 });
    },
  ],
  steam: [
    300,
    (s) => {
      fx2.ambient(s, 'steam', { area: { x: 150, y: 1060, width: 130, height: 180 } });
      fx2.ambient(s, 'steam', { area: { x: 440, y: 1100, width: 90, height: 130 }, count: 6 });
    },
  ],
  scene: [
    900,
    (s) => {
      // 一个"完整场景"的搭配：彩旗 + 灯串 + 光尘 + 花瓣 + 压暗
      fx2.ambient(s, 'bunting', { area: { x: -10, y: 120, width: W + 20, height: 0 } });
      fx2.ambient(s, 'lights', { area: { x: 60, y: 372, width: W - 120, height: 0 }, count: 12 });
      fx2.ambient(s, 'dust');
      fx2.ambient(s, 'petals', { count: 10 });
      fx2.ambient(s, 'fireflies', { area: { x: 0, y: 160, width: W, height: 200 } });
      fx2.vignette(s);
    },
  ],
  bigWin1: [2100, (s) => void fx2.bigWin(s, { stars: 1, y: 300 })],
  bigWin3: [
    1750,
    (s) => {
      fx2.vignette(s, { strength: 0.3 });
      fx2.bigWin(s, { stars: 3, y: 300, onStar: (i) => console.log('star', i) });
    },
  ],
  bigWinMid: [1150, (s) => void fx2.bigWin(s, { stars: 3, y: 300 })],
  lose: [1000, (s) => void fx2.loseFx(s)],
};

function combo(s: Demo, n: number) {
  s.edge ??= fx2.comboEdge(s);
  s.edge.update(n);
  fx2.comboBanner(s, n, { y: 280 });
}

const menu = document.getElementById('menu')!;
if (qs.get('menu') === '0') menu.classList.add('hidden');
const addBtn = (label: string, fn: () => void) => {
  const b = document.createElement('button');
  b.textContent = label;
  b.addEventListener('click', fn);
  menu.appendChild(b);
};

window.fx2demo = {
  names: Object.keys(demos),
  run(name) {
    const d = demos[name];
    if (!d) throw new Error(`no demo ${name}`);
    window.__fxShot = undefined;
    d[1](scene());
    shot(name, d[0]);
  },
  resume() {
    game.loop.wake();
  },
  reset() {
    window.__fxReady = false;
    game.loop.wake();
    scene().scene.restart();
  },
  perf: fx2.fxPerf,
  game,
  /** 检查泄漏用：场景和 ScaleManager 上还挂着多少监听 */
  listeners() {
    const s = scene();
    return {
      update: s.events.listenerCount('update'),
      resize: s.scale.listenerCount('resize'),
      tweens: s.tweens.getTweens().length,
      objects: s.children.length,
    };
  },
};
for (const name of Object.keys(demos))
  addBtn(name, () => {
    qs.set('freeze', '0');
    window.fx2demo.run(name);
  });
addBtn('⟲ reset', () => window.fx2demo.reset());
addBtn('reduce motion', () => fx2.setReducedMotion(!fx2.isReducedMotion()));
