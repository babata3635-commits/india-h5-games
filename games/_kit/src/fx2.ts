/**
 * 精品特效库 v2（美术规范见 content/art/style-guide-v2.md 的"5. 特效""6. 动效节奏"）。
 *
 * 和 fx.ts 的关系：fx.ts 是老接口（burst / floatText / confetti …），保持不动；
 * 这里是新加的一层，全部用运行时生成的贴图，不占首包。贴图由 makeFxTextures 顺带生成
 * （老游戏的 Boot 不用改），每个函数自己也会兜底调用 ensureFx2Textures。
 *
 * 三条公共约定：
 *  1. 粒子预算：同屏估算 ≤ 300 颗；帧率持续 < 40 时新特效的粒子数自动减半（见 fxPerf）。
 *  2. "减少动效"开关（isReducedMotion / setReducedMotion）：震屏、下沉、摆动关闭，闪屏减弱。
 *  3. 清理：所有常驻对象、update / resize 监听在场景 shutdown 时自动收掉；
 *     返回的 stop / destroy 可以提前手动收。
 */
import Phaser from 'phaser';
import { FONT, INK, INK_N, PALETTE, burst, confetti } from './fx';
import { loadJSON, saveJSON } from './storage';

type Scene = Phaser.Scene;
type XY = { x: number; y: number };
/** 有位置、能缩放的显示对象（Image / Sprite / Text / Container …） */
export type FxTarget = Phaser.GameObjects.GameObject &
  Phaser.GameObjects.Components.Transform &
  Phaser.GameObjects.Components.Depth &
  Phaser.GameObjects.Components.Visible;

export interface FxHandle {
  destroy(): void;
}

/* ------------------------------------------------------------------ */
/* 减少动效开关                                                         */
/* ------------------------------------------------------------------ */

const MOTION_KEY = 'khelo:reduce-motion';
let reduced: boolean | null = null;

/** 玩家是否开了"减少动效"。没设置过时跟随系统的 prefers-reduced-motion。 */
export function isReducedMotion(): boolean {
  if (reduced === null) {
    let sys = false;
    try {
      sys = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    } catch {
      /* 忽略 */
    }
    reduced = loadJSON<boolean>(MOTION_KEY, sys);
  }
  return reduced;
}

/** 设置页的开关调这个；存 localStorage（和静音键一样走 kit 的 storage）。 */
export function setReducedMotion(on: boolean) {
  reduced = on;
  saveJSON(MOTION_KEY, on);
}

/* ------------------------------------------------------------------ */
/* 性能：粒子预算 + 帧率监测                                             */
/* ------------------------------------------------------------------ */

const BUDGET = 300;
const LOW_FPS = 40;
const perf = {
  quality: 1 as 1 | 0.5,
  locked: false,
  fps: 60,
  low: 0,
  high: 0,
  live: [] as Array<{ n: number; until: number }>,
};
const watched = new WeakSet<Phaser.Game>();

function watchFps(game: Phaser.Game) {
  if (watched.has(game)) return;
  watched.add(game);
  let frames = 0;
  let t0 = performance.now();
  let prev = t0;
  // 用真实时间算，不用 Phaser 传进来的 delta：那个是平滑 / 封顶过的，卡的时候反而显示 60
  const step = () => {
    const now = performance.now();
    const gap = now - prev;
    prev = now;
    // 切后台回来的那一帧不算，重新开始统计
    if (gap > 400) {
      frames = 0;
      t0 = now;
      return;
    }
    frames++;
    if (now - t0 < 500) return;
    perf.fps = (frames * 1000) / (now - t0);
    frames = 0;
    t0 = now;
    if (perf.locked) return;
    if (perf.fps < LOW_FPS) {
      perf.high = 0;
      // 连续 2 秒都低才降档，避免加载时的一次卡顿误判
      if (++perf.low >= 4) perf.quality = 0.5;
    } else {
      perf.low = 0;
      // 连续 8 秒稳在 55 以上才升回去
      if (perf.fps > 55 && ++perf.high >= 16) perf.quality = 1;
    }
  };
  game.events.on(Phaser.Core.Events.STEP, step);
  game.events.once(Phaser.Core.Events.DESTROY, () =>
    game.events.off(Phaser.Core.Events.STEP, step),
  );
}

function liveCount() {
  const now = performance.now();
  perf.live = perf.live.filter((r) => r.until > now);
  return perf.live.reduce((s, r) => s + r.n, 0);
}

/** 申请一次性粒子：按档位打折、按剩余预算截断，返回实际可以放的颗数（可能是 0）。 */
function reserve(want: number, lifeMs: number): number {
  const n = Math.min(Math.ceil(want * perf.quality), Math.max(0, BUDGET - liveCount()));
  if (n > 0) perf.live.push({ n, until: performance.now() + lifeMs });
  return n;
}

/** 常驻发射器（环境粒子、拖尾）占用预算，销毁时归还。 */
function hold(want: number): { n: number; release: () => void } {
  const n = Math.min(Math.ceil(want * perf.quality), Math.max(0, BUDGET - liveCount()));
  const rec = { n, until: Infinity };
  if (n > 0) perf.live.push(rec);
  return { n, release: () => void (rec.until = 0) };
}

/** 性能状态（调试面板 / 演示页用）。 */
export const fxPerf = {
  /** 当前粒子档位：1 = 全量，0.5 = 减半 */
  get quality() {
    return perf.quality;
  },
  /** 最近半秒的平均帧率 */
  get fps() {
    return perf.fps;
  },
  /** 估算的同屏粒子数 */
  get particles() {
    return liveCount();
  },
  budget: BUDGET,
  /** 锁定档位（传 null 恢复自动）。设置页的"省电模式"或截图时用。 */
  lock(q: 1 | 0.5 | null) {
    perf.locked = q !== null;
    if (q !== null) perf.quality = q;
    perf.low = perf.high = 0;
  },
};

/* ------------------------------------------------------------------ */
/* 场景生命周期：shutdown 时统一清理                                      */
/* ------------------------------------------------------------------ */

const disposers = new WeakMap<Scene, Set<() => void>>();

/** 登记一个清理函数，场景 shutdown / destroy 时执行；返回"取消登记"。 */
function track(scene: Scene, fn: () => void): () => void {
  let set = disposers.get(scene);
  if (!set) {
    const s = new Set<() => void>();
    set = s;
    disposers.set(scene, s);
    const run = () => {
      const all = [...s];
      s.clear();
      for (const f of all) {
        try {
          f();
        } catch {
          /* 对象可能已被 Phaser 先销毁 */
        }
      }
    };
    // 场景实例会被重复使用，这个监听整个生命周期只挂一次
    scene.events.on(Phaser.Scenes.Events.SHUTDOWN, run);
    scene.events.on(Phaser.Scenes.Events.DESTROY, run);
  }
  set.add(fn);
  return () => void set.delete(fn);
}

/** 每帧回调（scene.events 的监听不会随 shutdown 自动移除，所以要登记）。 */
function onUpdate(scene: Scene, fn: (time: number, delta: number) => void): () => void {
  scene.events.on(Phaser.Scenes.Events.UPDATE, fn);
  let done = false;
  const off = () => {
    if (done) return;
    done = true;
    scene.events.off(Phaser.Scenes.Events.UPDATE, fn);
    un();
  };
  const un = track(scene, off);
  return off;
}

/** 窗口尺寸变化回调（ScaleManager 是全局的，必须手动摘）。 */
function onResize(scene: Scene, fn: () => void): () => void {
  scene.scale.on(Phaser.Scale.Events.RESIZE, fn);
  let done = false;
  const off = () => {
    if (done) return;
    done = true;
    scene.scale.off(Phaser.Scale.Events.RESIZE, fn);
    un();
  };
  const un = track(scene, off);
  return off;
}

/**
 * 把 objs 放到 target 的正下方：同一个 depth，显示列表里排在它前面。
 * （不能用 depth - 0.001：物体和它的底板经常是同一个 depth，那样光晕会掉到底板后面。）
 */
function under(target: FxTarget, objs: Array<Phaser.GameObjects.GameObject>) {
  const list = target.scene.children;
  for (const o of objs) {
    (o as unknown as Phaser.GameObjects.Components.Depth).setDepth(target.depth);
    if (list.exists(target)) list.moveBelow(o, target);
  }
}

function prep(scene: Scene) {
  ensureFx2Textures(scene);
  watchFps(scene.game);
}

/* ------------------------------------------------------------------ */
/* 运行时贴图                                                           */
/* ------------------------------------------------------------------ */

/** 光环贴图里圆环峰值所在的半径（贴图 256×256） */
const RING_R = 104;
const RING_KEYS = [
  ['fx-ring-thin', 7],
  ['fx-ring-mid', 16],
  ['fx-ring-thick', 34],
] as const;

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const mix = (a: number, b: number, t: number) => {
  const A = Phaser.Display.Color.IntegerToColor(a);
  const B = Phaser.Display.Color.IntegerToColor(b);
  const c = Phaser.Display.Color.Interpolate.ColorWithColor(A, B, 100, t * 100);
  return Phaser.Display.Color.GetColor(c.r, c.g, c.b);
};
/** 亮面往暖黄偏、暗面往紫偏（规范 1：暗面不加黑） */
const lighten = (c: number, t = 0.45) => mix(c, 0xfff1b8, t);
const darken = (c: number, t = 0.4) => mix(c, 0x5b2a6e, t);

/**
 * 生成 v2 用到的贴图。makeFxTextures 会顺带调用；重复调用没有开销。
 * fx-soft / fx-halo / fx-ring-thin|mid|thick / fx-rays / fx-vignette / fx-edge / fx-streak / fx-sparkle /
 * fx-petal / fx-steam / fx-flag-0..7 / fx-bulb / fx-star2 / fx-star2-empty / fx-coin
 */
export function ensureFx2Textures(scene: Scene) {
  const tex = scene.textures;
  if (tex.exists('fx-coin')) return; // 最后一张在，说明整套都生成过了
  const make = (
    key: string,
    w: number,
    h: number,
    draw: (ctx: CanvasRenderingContext2D) => void,
  ) => {
    if (tex.exists(key)) return;
    const c = tex.createCanvas(key, w, h);
    if (!c) return;
    draw(c.getContext());
    c.refresh();
  };
  const TAU = Math.PI * 2;

  // 中性白柔光（可以染任何颜色；fx-glow 自带黄色，染冷色会发灰）
  make('fx-soft', 128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.22, 'rgba(255,255,255,.72)');
    g.addColorStop(0.55, 'rgba(255,255,255,.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });

  // 物体背后的光晕：比 fx-soft 饱满，露在物体外面的那一圈还有足够的亮度
  make('fx-halo', 128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,255,255,.9)');
    g.addColorStop(0.7, 'rgba(255,255,255,.5)');
    g.addColorStop(0.88, 'rgba(255,255,255,.14)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });

  // 三种粗细的光环：内侧拖一点余晖，外侧收得利落
  for (const [key, w] of RING_KEYS) {
    make(key, 256, 256, (ctx) => {
      const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
      const r = (px: number) => Phaser.Math.Clamp(px / 128, 0, 1);
      // 实心的环带 + 很窄的羽化边，放大后也不糊
      g.addColorStop(r(RING_R - w * 1.7), 'rgba(255,255,255,0)');
      g.addColorStop(r(RING_R - w * 0.8), 'rgba(255,255,255,.2)');
      g.addColorStop(r(RING_R - w * 0.55), 'rgba(255,255,255,.92)');
      g.addColorStop(r(RING_R), 'rgba(255,255,255,1)');
      g.addColorStop(r(RING_R + 2.5), 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
    });
  }

  // 放射光芒：长短相间的 16 道光，向外淡出
  make('fx-rays', 512, 512, (ctx) => {
    const g = ctx.createRadialGradient(256, 256, 0, 256, 256, 256);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.12, 'rgba(255,255,255,.9)');
    g.addColorStop(0.45, 'rgba(255,255,255,.42)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    const N = 16;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const half = (TAU / N) * (i % 2 === 0 ? 0.3 : 0.16);
      const len = i % 2 === 0 ? 256 : 190;
      ctx.beginPath();
      ctx.moveTo(256, 256);
      ctx.lineTo(256 + Math.cos(a - half) * len, 256 + Math.sin(a - half) * len);
      ctx.lineTo(256 + Math.cos(a + half) * len, 256 + Math.sin(a + half) * len);
      ctx.closePath();
      ctx.fill();
    }
  });

  // 四角压暗：中间全透明，角上是 Ink Navy（铺满屏幕后变成椭圆）
  make('fx-vignette', 256, 256, (ctx) => {
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 181);
    g.addColorStop(0, 'rgba(29,43,83,0)');
    g.addColorStop(0.5, 'rgba(29,43,83,0)');
    g.addColorStop(0.72, 'rgba(29,43,83,.2)');
    g.addColorStop(0.88, 'rgba(29,43,83,.58)');
    g.addColorStop(1, 'rgba(29,43,83,1)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  });

  // 屏幕边缘光（连击用）：四条边向内淡出，叠加后角上更亮
  make('fx-edge', 144, 256, (ctx) => {
    const D = 22;
    ctx.globalCompositeOperation = 'lighter';
    const side = (x0: number, y0: number, x1: number, y1: number) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, 'rgba(255,255,255,.8)');
      g.addColorStop(0.25, 'rgba(255,255,255,.32)');
      g.addColorStop(0.6, 'rgba(255,255,255,.07)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 144, 256);
    };
    side(0, 0, D, 0);
    side(144, 0, 144 - D, 0);
    side(0, 0, 0, D);
    side(0, 256, 0, 256 - D);
  });

  // 光带：左边是尾巴（淡），右边是头（亮），上下柔边
  make('fx-streak', 256, 32, (ctx) => {
    const v = ctx.createLinearGradient(0, 0, 0, 32);
    v.addColorStop(0, 'rgba(255,255,255,0)');
    v.addColorStop(0.35, 'rgba(255,255,255,.55)');
    v.addColorStop(0.5, 'rgba(255,255,255,1)');
    v.addColorStop(0.65, 'rgba(255,255,255,.55)');
    v.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, 256, 32);
    ctx.globalCompositeOperation = 'destination-in';
    const h = ctx.createLinearGradient(0, 0, 256, 0);
    h.addColorStop(0, 'rgba(0,0,0,0)');
    h.addColorStop(0.55, 'rgba(0,0,0,.55)');
    h.addColorStop(0.9, 'rgba(0,0,0,1)');
    h.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = h;
    ctx.fillRect(0, 0, 256, 32);
  });

  // 四角星屑：内凹的十字星 + 中心一点柔光
  make('fx-sparkle', 48, 48, (ctx) => {
    const g = ctx.createRadialGradient(24, 24, 0, 24, 24, 16);
    g.addColorStop(0, 'rgba(255,255,255,.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 48, 48);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(24, 1);
    ctx.quadraticCurveTo(26, 22, 47, 24);
    ctx.quadraticCurveTo(26, 26, 24, 47);
    ctx.quadraticCurveTo(22, 26, 1, 24);
    ctx.quadraticCurveTo(22, 22, 24, 1);
    ctx.fill();
  });

  // 花瓣：水滴形，左上亮右下暗，中间一条叶脉
  make('fx-petal', 32, 40, (ctx) => {
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(16, 2);
      ctx.bezierCurveTo(32, 12, 30, 32, 16, 38);
      ctx.bezierCurveTo(2, 32, 0, 12, 16, 2);
    };
    const g = ctx.createLinearGradient(4, 4, 28, 36);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.55, '#e9e2ee');
    g.addColorStop(1, '#b9a9c8');
    ctx.fillStyle = g;
    path();
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,90,140,.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(16, 8);
    ctx.quadraticCurveTo(18, 22, 16, 34);
    ctx.stroke();
  });

  // 热气：三团叠在一起的柔边圆
  make('fx-steam', 96, 96, (ctx) => {
    const blob = (x: number, y: number, r: number, a: number) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.5, `rgba(255,255,255,${a * 0.5})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 96, 96);
    };
    blob(40, 54, 34, 0.55);
    blob(60, 40, 28, 0.45);
    blob(50, 62, 26, 0.4);
  });

  // 彩旗：PALETTE 每色一面，三段明暗 + 金色上沿 + 小圆点花纹 + Ink 描边
  PALETTE.forEach((col, i) => {
    make(`fx-flag-${i}`, 60, 70, (ctx) => {
      const path = () => {
        ctx.beginPath();
        ctx.moveTo(4, 4);
        ctx.lineTo(56, 4);
        ctx.lineTo(32, 64);
        ctx.quadraticCurveTo(30, 67, 28, 64);
        ctx.closePath();
      };
      const g = ctx.createLinearGradient(6, 4, 50, 56);
      g.addColorStop(0, hex(lighten(col)));
      g.addColorStop(0.45, hex(col));
      g.addColorStop(1, hex(darken(col)));
      ctx.lineJoin = 'round';
      ctx.fillStyle = g;
      path();
      ctx.fill();
      ctx.save();
      path();
      ctx.clip();
      // 金色镶边（金色的旗用奶油色，不然看不出来）
      ctx.fillStyle = i === 0 ? '#FFF4DC' : '#FFC93C';
      ctx.fillRect(0, 4, 60, 9);
      ctx.fillStyle = 'rgba(255,255,255,.45)';
      ctx.fillRect(0, 4, 60, 3);
      // 印花小圆点
      ctx.fillStyle = 'rgba(255,244,220,.85)';
      for (const [x, y, r] of [
        [30, 26, 4.5],
        [19, 21, 2.2],
        [41, 21, 2.2],
        [30, 40, 2.6],
      ] as const) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      path();
      ctx.stroke();
    });
  });

  // 灯泡：白色玻璃泡（运行时染色）+ 深色灯头
  make('fx-bulb', 28, 40, (ctx) => {
    ctx.fillStyle = '#4a4660';
    ctx.fillRect(9, 1, 10, 9);
    ctx.fillStyle = '#2d2a44';
    ctx.fillRect(9, 4, 10, 2);
    const g = ctx.createRadialGradient(11, 20, 1, 14, 24, 14);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.7, '#fafafa');
    g.addColorStop(1, '#d9d4e4');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(14, 24, 11, 14, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(29,43,83,.75)';
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  // 结算用的大星星：金色三段渐变 + 左上高光 + Ink 粗描边；另有一张"空星"槽位
  const starPath = (ctx: CanvasRenderingContext2D, R: number, r: number) => {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? R : r;
      const a = (Math.PI * i) / 5 - Math.PI / 2;
      ctx.lineTo(64 + Math.cos(a) * rad, 66 + Math.sin(a) * rad);
    }
    ctx.closePath();
  };
  make('fx-star2', 128, 128, (ctx) => {
    ctx.lineJoin = 'round';
    starPath(ctx, 54, 26);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 12;
    ctx.stroke();
    const g = ctx.createLinearGradient(30, 14, 96, 116);
    g.addColorStop(0, '#FFF6B8');
    g.addColorStop(0.42, '#FFC93C');
    g.addColorStop(1, '#F08A1C');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.save();
    starPath(ctx, 54, 26);
    ctx.clip();
    // 右下暖色反光边
    ctx.strokeStyle = 'rgba(194,87,26,.55)';
    ctx.lineWidth = 9;
    ctx.translate(-3, -3);
    starPath(ctx, 57, 28);
    ctx.stroke();
    ctx.translate(3, 3);
    // 左上高光
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.beginPath();
    ctx.ellipse(48, 44, 22, 11, -0.6, 0, TAU);
    ctx.fill();
    ctx.restore();
  });
  make('fx-star2-empty', 128, 128, (ctx) => {
    ctx.lineJoin = 'round';
    starPath(ctx, 54, 26);
    ctx.strokeStyle = 'rgba(29,43,83,.75)';
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.fillStyle = 'rgba(58,66,110,.8)';
    ctx.fill();
    ctx.save();
    starPath(ctx, 54, 26);
    ctx.clip();
    ctx.fillStyle = 'rgba(20,28,60,.45)';
    ctx.fillRect(0, 0, 128, 52);
    ctx.restore();
  });

  // 金币（flyTo 的默认贴图）
  make('fx-coin', 64, 64, (ctx) => {
    const g = ctx.createLinearGradient(14, 8, 50, 58);
    g.addColorStop(0, '#FFF3A6');
    g.addColorStop(0.45, '#FFC93C');
    g.addColorStop(1, '#E07F12');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(32, 32, 27, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(194,87,26,.7)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(32, 32, 18, 0, TAU);
    ctx.stroke();
    // 中间的小太阳
    ctx.fillStyle = 'rgba(255,246,190,.95)';
    ctx.beginPath();
    ctx.arc(32, 32, 7, 0, TAU);
    ctx.fill();
    // 两道高光
    ctx.strokeStyle = 'rgba(255,255,255,.8)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(32, 32, 22.5, Math.PI * 1.08, Math.PI * 1.4);
    ctx.stroke();
  });
}

/* ------------------------------------------------------------------ */
/* 1. 扩散光环                                                          */
/* ------------------------------------------------------------------ */

export interface RingOpts {
  color?: number;
  /** 起始 / 结束半径（像素） */
  from?: number;
  to?: number;
  ms?: number;
  /** 结束时环的粗细（像素），内部挑最接近的一张贴图 */
  width?: number;
  depth?: number;
  /** 用加色混合（深色背景上更亮；浅色背景上会看不见，默认关） */
  add?: boolean;
  alpha?: number;
}

/** 扩散光环：一张贴图缩放 + 淡出，不重画 Graphics。 */
export function ring(scene: Scene, x: number, y: number, opts: RingOpts = {}) {
  prep(scene);
  const from = opts.from ?? 20;
  const to = opts.to ?? 120;
  const want = (opts.width ?? to * 0.14) / to;
  // 贴图自身的"粗细 / 半径"比：thin≈0.07 mid≈0.15 thick≈0.33
  const key = want < 0.1 ? RING_KEYS[0][0] : want < 0.23 ? RING_KEYS[1][0] : RING_KEYS[2][0];
  const img = scene.add
    .image(x, y, key)
    .setTint(opts.color ?? 0xffffff)
    .setDepth(opts.depth ?? 810)
    .setAlpha(opts.alpha ?? 1)
    .setScale(from / RING_R);
  if (opts.add) img.setBlendMode(Phaser.BlendModes.ADD);
  const ms = opts.ms ?? 420;
  scene.tweens.add({ targets: img, scale: to / RING_R, duration: ms, ease: 'Cubic.Out' });
  scene.tweens.add({
    targets: img,
    alpha: 0,
    duration: ms * 0.6,
    delay: ms * 0.4,
    ease: 'Quad.In',
    onComplete: () => img.destroy(),
  });
  return img;
}

/* ------------------------------------------------------------------ */
/* 2. 呼吸发光                                                          */
/* ------------------------------------------------------------------ */

export interface GlowOpts {
  color?: number;
  /** 光晕相对物体的大小，默认 1.6 */
  scale?: number;
  /** 一次呼吸（亮→暗→亮）的时长 */
  ms?: number;
  /** 最亮时的透明度 */
  alpha?: number;
}

/**
 * 给物体垫一圈跟随的光晕（色晕 + 加色光两层），呼吸闪动。返回 stop()。
 * 光晕插在显示列表里物体的正下方（同 depth），不会掉到物体所在的底板后面。
 */
export function glowPulse(target: FxTarget, opts: GlowOpts = {}): () => void {
  const scene = target.scene;
  prep(scene);
  const size = (o: FxTarget) => {
    const s = o as unknown as { displayWidth?: number; displayHeight?: number };
    return Math.max(s.displayWidth || 80, s.displayHeight || 80);
  };
  const k = opts.scale ?? 1.6;
  const peak = opts.alpha ?? 0.85;
  const color = opts.color ?? 0xffe08a;
  // 两层：底下一层普通混合的色晕（浅色背景上加色会被"吃掉"，靠它显形），
  // 上面一层加色光（深色背景上发亮）
  const base = scene.add.image(target.x, target.y, 'fx-halo').setTint(color);
  const glow = scene.add
    .image(target.x, target.y, 'fx-halo')
    .setTint(color)
    .setBlendMode(Phaser.BlendModes.ADD);
  const layers = [base, glow];
  const parent = target.parentContainer;
  if (parent) parent.addAt(layers, Math.max(0, parent.getIndex(target)));
  else under(target, layers);

  const state = { breath: 1 };
  const tween = isReducedMotion()
    ? null
    : scene.tweens.add({
        targets: state,
        breath: 0,
        duration: (opts.ms ?? 1300) / 2,
        ease: 'Sine.InOut',
        yoyo: true,
        repeat: -1,
      });
  const sync = () => {
    if (!target.active) return stop();
    const sc = ((size(target) * k) / 128) * (0.9 + 0.1 * state.breath);
    const al = peak * (0.45 + 0.55 * state.breath);
    for (const g of layers) {
      g.setPosition(target.x, target.y).setVisible(target.visible).setScale(sc);
      if (!parent) g.setDepth(target.depth);
    }
    base.setAlpha(al * 0.85);
    glow.setAlpha(al * 0.4);
  };
  sync();
  const off = onUpdate(scene, sync);
  let stopped = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    off();
    tween?.stop();
    target.off(Phaser.GameObjects.Events.DESTROY, stop);
    if (!glow.active) return;
    scene.tweens.add({
      targets: layers,
      alpha: 0,
      duration: 160,
      ease: 'Cubic.In',
      onComplete: () => layers.forEach((g) => g.destroy()),
    });
  }
  target.once(Phaser.GameObjects.Events.DESTROY, stop);
  return stop;
}

/* ------------------------------------------------------------------ */
/* 3. 金币 / 物件飞向计数器                                              */
/* ------------------------------------------------------------------ */

export interface FlyOpts {
  /** 默认 'fx-coin'（kit 自带的金币） */
  texture?: string;
  frame?: string | number;
  count?: number;
  /** 单颗飞行时长 */
  ms?: number;
  /** 弧线鼓出的程度（相对起止距离，默认 0.35；负数往另一边鼓） */
  arc?: number;
  /** 飞行物的显示大小（像素），默认 44 */
  size?: number;
  /** 相邻两颗的出发间隔，默认 55ms */
  stagger?: number;
  depth?: number;
  /** 每颗到达时调用（i 从 0 开始）：让计数器 +1 / 弹一下 / 播音效 */
  onEach?: (i: number, total: number) => void;
  onDone?: () => void;
}

/**
 * 一把金币从 from 炸开，再沿贝塞尔弧线依次飞到 to（通常是 HUD 的计数器）。
 * to 传显示对象时取到达那一刻的位置，计数器在动也能对上。
 */
export function flyTo(scene: Scene, from: XY, to: XY, opts: FlyOpts = {}) {
  prep(scene);
  const total = Phaser.Math.Clamp(Math.round(opts.count ?? 8), 1, 30);
  const ms = opts.ms ?? 620;
  const size = opts.size ?? 44;
  const depth = opts.depth ?? 930;
  const sx = from.x;
  const sy = from.y;
  let arrived = 0;
  for (let i = 0; i < total; i++) {
    const img = scene.add
      .image(sx, sy, opts.texture ?? 'fx-coin', opts.frame)
      .setDepth(depth)
      .setScale(0);
    const base = size / Math.max(img.width, img.height);
    // 第一段：从起点向四周蹦开
    const a = Math.random() * Math.PI * 2;
    const r = total === 1 ? 0 : 26 + Math.random() * 46;
    const px = sx + Math.cos(a) * r;
    const py = sy + Math.sin(a) * r * 0.8;
    const side = (opts.arc ?? 0.35) * (0.7 + Math.random() * 0.6);
    scene.tweens.add({
      targets: img,
      x: px,
      y: py,
      scale: base,
      duration: 220,
      delay: i * 18,
      ease: 'Back.Out',
      onComplete: () => {
        // 第二段：二次贝塞尔飞向目标，控制点在连线的垂直方向上
        const p = { t: 0 };
        scene.tweens.add({
          targets: p,
          t: 1,
          duration: ms,
          delay: 90 + i * (opts.stagger ?? 55),
          ease: 'Cubic.In',
          onUpdate: () => {
            const dx = to.x - px;
            const dy = to.y - py;
            const cx = px + dx * 0.4 - dy * side;
            const cy = py + dy * 0.4 + dx * side;
            const u = 1 - p.t;
            img.x = u * u * px + 2 * u * p.t * cx + p.t * p.t * to.x;
            img.y = u * u * py + 2 * u * p.t * cy + p.t * p.t * to.y;
            img.setScale(base * (1 - 0.3 * p.t));
          },
          onComplete: () => {
            img.destroy();
            const n = reserve(4, 350);
            if (n)
              burst(
                scene,
                to.x,
                to.y,
                'fx-sparkle',
                n,
                { speed: { min: 60, max: 180 }, scale: { start: 0.5, end: 0 }, lifespan: 320 },
                depth,
              );
            opts.onEach?.(arrived, total);
            if (++arrived === total) opts.onDone?.();
          },
        });
      },
    });
  }
}

/** 数字 / 图标"弹一下"（flyTo 的 onEach 里常用）。连续调用不会越弹越大。 */
export function punch(target: FxTarget, amount = 0.22, ms = 220) {
  const scene = target.scene;
  const key = 'fx2-punch';
  const base = (target.getData(key) as [number, number] | undefined) ?? [
    target.scaleX,
    target.scaleY,
  ];
  target.setData(key, base);
  scene.tweens.killTweensOf(target);
  target.setScale(base[0] * (1 + amount), base[1] * (1 + amount));
  scene.tweens.add({
    targets: target,
    scaleX: base[0],
    scaleY: base[1],
    duration: ms,
    ease: 'Back.Out',
    onComplete: () => target.setData(key, undefined),
  });
}

/* ------------------------------------------------------------------ */
/* 4. 震屏  5. 闪屏                                                     */
/* ------------------------------------------------------------------ */

/** 带衰减的震屏。intensity 是最大位移（像素）。开了"减少动效"时不震。 */
export function shake(scene: Scene, opts: { intensity?: number; ms?: number } = {}) {
  if (isReducedMotion()) return;
  const cam = scene.cameras.main;
  const px = opts.intensity ?? 8;
  const ix = px / cam.width;
  const iy = px / cam.height;
  const fx = cam.shakeEffect;
  // 正在震而且更猛，就不打断它
  if (fx.isRunning && fx.intensity.x > ix) return;
  cam.shake(opts.ms ?? 280, new Phaser.Math.Vector2(ix, iy), true, (_c: unknown, p: number) => {
    const k = (1 - p) * (1 - p);
    fx.intensity.set(ix * k, iy * k);
  });
}

/** 全屏闪白 / 闪色。开了"减少动效"时强度减半。 */
export function flash(
  scene: Scene,
  opts: { color?: number; alpha?: number; ms?: number; depth?: number } = {},
) {
  const { width: W, height: H } = scene.scale;
  const a = (opts.alpha ?? 0.55) * (isReducedMotion() ? 0.5 : 1);
  const r = scene.add
    .rectangle(W / 2, H / 2, W + 80, H + 80, opts.color ?? 0xffffff, 1)
    .setAlpha(a)
    .setScrollFactor(0)
    .setDepth(opts.depth ?? 990);
  scene.tweens.add({
    targets: r,
    alpha: 0,
    duration: opts.ms ?? 220,
    ease: 'Cubic.Out',
    onComplete: () => r.destroy(),
  });
}

/* ------------------------------------------------------------------ */
/* 6. 光带  7. 星屑拖尾                                                  */
/* ------------------------------------------------------------------ */

export interface StreakOpts {
  color?: number;
  width?: number;
  ms?: number;
  depth?: number;
}

/** 从 (x1,y1) 射向 (x2,y2) 的光带：头亮尾淡，先伸出去再变细消失；终点溅一点星屑。 */
export function streak(
  scene: Scene,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  opts: StreakOpts = {},
) {
  prep(scene);
  const color = opts.color ?? 0xfff1a8;
  const w = opts.width ?? 22;
  const ms = opts.ms ?? 300;
  const depth = opts.depth ?? 820;
  const dist = Math.max(8, Phaser.Math.Distance.Between(x1, y1, x2, y2));
  const rot = Math.atan2(y2 - y1, x2 - x1);
  const layer = (tint: number, h: number, alpha: number, add: boolean) => {
    const img = scene.add
      .image(x1, y1, 'fx-streak')
      .setOrigin(0, 0.5)
      .setRotation(rot)
      .setTint(tint)
      .setAlpha(alpha)
      .setDepth(depth);
    if (add) img.setBlendMode(Phaser.BlendModes.ADD);
    img.setDisplaySize(dist * 0.15, h);
    scene.tweens.add({
      targets: img,
      displayWidth: dist * 1.04,
      duration: ms * 0.3,
      ease: 'Cubic.Out',
    });
    scene.tweens.add({
      targets: img,
      displayHeight: h * 0.15,
      alpha: 0,
      delay: ms * 0.3,
      duration: ms * 0.7,
      ease: 'Cubic.In',
      onComplete: () => img.destroy(),
    });
  };
  // 外层彩色光用普通混合（浅色背景上加色会看不见），内芯用加色提亮
  layer(color, w * 2.2, 0.9, false);
  layer(0xffffff, w, 1, true);
  scene.time.delayedCall(ms * 0.25, () => {
    const n = reserve(7, 400);
    if (n)
      burst(
        scene,
        x2,
        y2,
        'fx-sparkle',
        n,
        {
          speed: { min: 80, max: 260 },
          scale: { start: 0.6, end: 0 },
          lifespan: 380,
          tint: [color, 0xffffff],
          blendMode: 'ADD',
        },
        depth + 1,
      );
  });
}

/**
 * 物体移动时撒星屑（静止时不撒）。返回 stop()；物体销毁时自动停。
 * rate = 每秒颗数（默认 28）。
 */
export function sparkleTrail(
  target: FxTarget,
  opts: { color?: number; rate?: number; depth?: number; texture?: string } = {},
): () => void {
  const scene = target.scene;
  prep(scene);
  const rate = opts.rate ?? 28;
  const life = 520;
  const slot = hold((rate * life) / 1000);
  const color = opts.color ?? 0xffe08a;
  const em = scene.add.particles(0, 0, opts.texture ?? 'fx-sparkle', {
    lifespan: { min: life * 0.6, max: life },
    speed: { min: 8, max: 46 },
    angle: { min: 0, max: 360 },
    gravityY: 70,
    scale: { start: 0.8, end: 0 },
    rotate: { min: 0, max: 90 },
    alpha: { start: 1, end: 0.2 },
    tint: [color, lighten(color, 0.6), 0xffffff],
    blendMode: 'ADD',
    emitting: false,
  });
  if (opts.depth !== undefined) em.setDepth(opts.depth);
  else under(target, [em]);
  const pos = () => {
    if (!target.parentContainer) return { x: target.x, y: target.y };
    const m = target.getWorldTransformMatrix();
    return { x: m.tx, y: m.ty };
  };
  let last = pos();
  let carry = 0;
  // 发射器本身不动，沿着"上一帧 → 这一帧"的连线补点，移动再快拖尾也是连续的
  const off = onUpdate(scene, (_t, delta) => {
    if (!target.active) return stop();
    const now = pos();
    const dx = now.x - last.x;
    const dy = now.y - last.y;
    if (slot.n > 0 && Math.abs(dx) + Math.abs(dy) > 0.6) {
      carry += (rate * perf.quality * delta) / 1000;
      const n = Math.min(12, Math.floor(carry));
      carry -= n;
      for (let i = 1; i <= n; i++)
        em.emitParticleAt(last.x + (dx * i) / n, last.y + (dy * i) / n, 1);
    }
    last = now;
  });
  let stopped = false;
  function stop() {
    if (stopped) return;
    stopped = true;
    off();
    slot.release();
    target.off(Phaser.GameObjects.Events.DESTROY, stop);
    if (!em.active) return;
    // 让已经撒出去的星屑自然落完再销毁
    scene.time.delayedCall(life + 60, () => em.destroy());
  }
  target.once(Phaser.GameObjects.Events.DESTROY, stop);
  return stop;
}

/* ------------------------------------------------------------------ */
/* 三段式里的"爆发"：闪光 + 光环 + 粒子 + 小震屏                          */
/* ------------------------------------------------------------------ */

export interface ImpactOpts {
  color?: number;
  /** 力度 0.5（小消除）~ 2（大合成），默认 1 */
  power?: number;
  depth?: number;
  /** 不震屏（一帧里同时爆很多个时，只让其中一个震） */
  noShake?: boolean;
}

/**
 * 消除 / 合成的"爆发"一拍：中心白闪、双层光环、彩色碎屑和星屑、小震屏。
 * 预备（放大发光 80ms）和余韵（飘字、flyTo）由游戏按自己的节奏接。
 */
export function impact(scene: Scene, x: number, y: number, opts: ImpactOpts = {}) {
  prep(scene);
  const p = opts.power ?? 1;
  const color = opts.color ?? 0xffc93c;
  const depth = opts.depth ?? 800;
  // 中心白闪
  const glow = scene.add
    .image(x, y, 'fx-soft')
    .setBlendMode(Phaser.BlendModes.ADD)
    .setTint(lighten(color, 0.7))
    .setDepth(depth)
    .setScale(0.5 * p);
  scene.tweens.add({
    targets: glow,
    scale: 2.1 * p,
    alpha: 0,
    duration: 260,
    ease: 'Cubic.Out',
    onComplete: () => glow.destroy(),
  });
  ring(scene, x, y, {
    color: lighten(color, 0.55),
    from: 18 * p,
    to: 92 * p,
    ms: 340,
    depth: depth + 2,
  });
  ring(scene, x, y, {
    color,
    from: 10 * p,
    to: 132 * p,
    ms: 520,
    width: 30 * p,
    depth: depth + 1,
    alpha: 0.85,
  });
  const n1 = reserve(Math.round(12 * p), 600);
  if (n1)
    burst(
      scene,
      x,
      y,
      'fx-dot',
      n1,
      {
        speed: { min: 140 * p, max: 380 * p },
        scale: { start: 0.55, end: 0 },
        lifespan: { min: 320, max: 560 },
        gravityY: 520,
        tint: [color, lighten(color), darken(color, 0.2)],
      },
      depth + 3,
    );
  const n2 = reserve(Math.round(7 * p), 800);
  if (n2)
    burst(
      scene,
      x,
      y,
      'fx-sparkle',
      n2,
      {
        speed: { min: 60 * p, max: 240 * p },
        scale: { start: 0.75, end: 0 },
        rotate: { min: 0, max: 90 },
        lifespan: { min: 450, max: 760 },
        gravityY: 90,
        tint: [0xffffff, lighten(color, 0.7)],
        blendMode: 'ADD',
      },
      depth + 4,
    );
  if (!opts.noShake) shake(scene, { intensity: 4 + 3 * p, ms: 180 + 60 * p });
}

/* ------------------------------------------------------------------ */
/* 8. 连击                                                              */
/* ------------------------------------------------------------------ */

/** 连击数 → 颜色：奶油 → 金 → 橙 → 朱红 → 玫红，越高越暖 */
const COMBO_STOPS: Array<[number, number]> = [
  [1, 0xfff4dc],
  [3, 0xffc93c],
  [6, 0xff9f1c],
  [10, 0xf2542d],
  [15, 0xe84a7f],
];
export function comboColor(n: number): number {
  const s = COMBO_STOPS;
  if (n <= s[0]![0]) return s[0]![1];
  for (let i = 1; i < s.length; i++) {
    const [n1, c1] = s[i]!;
    const [n0, c0] = s[i - 1]!;
    if (n <= n1) return mix(c0, c1, (n - n0) / (n1 - n0));
  }
  return s[s.length - 1]![1];
}

export interface ComboOpts {
  x?: number;
  y?: number;
  depth?: number;
  /** 文案前缀，默认 'COMBO'（印地语等由游戏传入） */
  label?: string;
}

/**
 * 连击字 "COMBO ×n"：n 越大字越大、越暖；每逢 5 的倍数加旋转光芒、光环、星星和小震屏。
 * 同一场景只保留一条，新的会顶掉旧的。
 */
export function comboBanner(scene: Scene, n: number, opts: ComboOpts = {}) {
  prep(scene);
  const { width: W, height: H } = scene.scale;
  const x = opts.x ?? W / 2;
  const y = opts.y ?? H * 0.3;
  const depth = opts.depth ?? 920;
  const big = n >= 5 && n % 5 === 0;
  const color = comboColor(n);
  const size = Math.round(Math.min(104, 44 + n * 3.6) * (big ? 1.12 : 1));

  const old = scene.data.get('fx2-combo') as Phaser.GameObjects.Container | undefined;
  if (old?.active) old.destroy();

  const box = scene.add.container(x, y).setDepth(depth);
  scene.data.set('fx2-combo', box);

  const tx = scene.add
    .text(0, 0, `${opts.label ?? 'COMBO'} ×${n}`, {
      fontFamily: FONT,
      fontSize: `${size}px`,
      fontStyle: 'bold',
      color: hex(color),
      stroke: INK,
      strokeThickness: Math.max(8, size / 5.5),
      padding: { x: 8, y: 8 },
    })
    .setOrigin(0.5)
    .setShadow(0, Math.max(3, size / 14), 'rgba(29,43,83,.55)', 0, true, false);
  // 字面上亮下暖的竖向渐变，读起来有体积
  const grad = tx.context.createLinearGradient(0, 0, 0, tx.height);
  grad.addColorStop(0.15, hex(lighten(color, 0.75)));
  grad.addColorStop(0.5, hex(color));
  grad.addColorStop(0.95, hex(mix(color, 0xc2571a, 0.45)));
  tx.setFill(grad as unknown as string);
  // 太宽就整体缩一点，不出屏
  const fit = Math.min(1, (W - 40) / tx.width);
  box.x = Phaser.Math.Clamp(x, (tx.width * fit) / 2 + 12, W - (tx.width * fit) / 2 - 12);

  if (big) {
    const rays = scene.add
      .image(0, 0, 'fx-rays')
      .setTint(lighten(color, 0.35))
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.42)
      .setScale(0.2);
    const halo = scene.add
      .image(0, 0, 'fx-soft')
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.55)
      .setScale((tx.width * fit * 1.3) / 128, (size * 2.6) / 128);
    box.add([rays, halo]);
    scene.tweens.add({
      targets: rays,
      scale: Math.max(420, tx.width * fit * 1.35) / 512,
      duration: 320,
      ease: 'Back.Out',
    });
    if (!isReducedMotion())
      scene.tweens.add({ targets: rays, angle: 70, duration: 1500, ease: 'Sine.Out' });
    ring(scene, box.x, y, {
      color,
      from: 40,
      to: Math.min(W * 0.46, 320),
      ms: 520,
      width: 9,
      alpha: 0.8,
      depth: depth - 1,
    });
    const k = reserve(18 + Math.min(n, 20), 900);
    if (k)
      burst(
        scene,
        box.x,
        y,
        'fx-star',
        k,
        {
          speed: { min: 220, max: 560 },
          scale: { start: 0.7, end: 0 },
          rotate: { min: 0, max: 360 },
          lifespan: { min: 500, max: 850 },
          gravityY: 380,
          tint: [color, 0xffc93c, 0xfff4dc],
        },
        depth - 1,
      );
    shake(scene, { intensity: 7, ms: 260 });
  } else {
    const k = reserve(6, 500);
    if (k)
      burst(
        scene,
        box.x,
        y,
        'fx-sparkle',
        k,
        {
          speed: { min: 120, max: 300 },
          scale: { start: 0.7, end: 0 },
          lifespan: 420,
          tint: [color, 0xffffff],
        },
        depth - 1,
      );
  }
  box.add(tx);

  box.setScale(0.3 * fit).setAngle(big ? -9 : -5);
  scene.tweens.add({
    targets: box,
    scale: fit,
    angle: big ? -3 : -2,
    duration: big ? 320 : 250,
    ease: 'Back.Out',
  });
  scene.tweens.add({
    targets: box,
    y: y - 46,
    alpha: 0,
    delay: big ? 950 : 620,
    duration: 230,
    ease: 'Cubic.In',
    onComplete: () => box.destroy(),
  });
  return box;
}

/**
 * 屏幕边缘随连击变暖的光晕。常驻一层，每次连击数变化调 update(n)；n=0 淡出。
 */
export function comboEdge(scene: Scene, n = 0, opts: { depth?: number } = {}) {
  prep(scene);
  const img = scene.add
    .image(0, 0, 'fx-edge')
    .setOrigin(0)
    .setScrollFactor(0)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(opts.depth ?? 885)
    .setAlpha(0);
  const fit = () => img.setDisplaySize(scene.scale.width, scene.scale.height);
  fit();
  const offResize = onResize(scene, fit);
  let level = 0;
  let pulse: Phaser.Tweens.Tween | null = null;
  const update = (k: number) => {
    if (!img.active) return;
    level = Math.max(0, k);
    const target = level === 0 ? 0 : Math.min(0.72, 0.16 + level * 0.04);
    img.setTint(comboColor(Math.max(1, level)));
    pulse?.stop();
    scene.tweens.killTweensOf(img);
    // 每次连击先亮一下再落回常亮值
    if (level > 0) img.setAlpha(Math.min(1, target + 0.15));
    pulse = scene.tweens.add({
      targets: img,
      alpha: target,
      duration: level === 0 ? 420 : 300,
      ease: 'Cubic.Out',
      onComplete: () => {
        if (level < 5 || isReducedMotion() || !img.active) return;
        // 5 连以上：边缘缓慢呼吸
        pulse = scene.tweens.add({
          targets: img,
          alpha: target * 0.72,
          duration: 520,
          ease: 'Sine.InOut',
          yoyo: true,
          repeat: -1,
        });
      },
    });
  };
  const un = track(scene, () => destroy());
  function destroy() {
    offResize();
    un();
    pulse?.stop();
    if (img.active) img.destroy();
  }
  update(n);
  return { update, destroy, image: img };
}

/* ------------------------------------------------------------------ */
/* 9. 四角压暗                                                          */
/* ------------------------------------------------------------------ */

/**
 * 四角压暗常驻层，铺满屏幕并跟随 resize。strength = 角上的不透明度（规范 0.15–0.25）。
 * 默认 depth 880：盖住游戏区，在飘字（900）和结算层之下；HUD 想不被压暗就放到更高的 depth。
 */
export function vignette(scene: Scene, opts: { strength?: number; depth?: number } = {}) {
  prep(scene);
  const img = scene.add
    .image(0, 0, 'fx-vignette')
    .setOrigin(0)
    .setScrollFactor(0)
    .setDepth(opts.depth ?? 880)
    .setAlpha(opts.strength ?? 0.22);
  const fit = () => img.setDisplaySize(scene.scale.width, scene.scale.height);
  fit();
  const offResize = onResize(scene, fit);
  const un = track(scene, () => destroy());
  function destroy() {
    offResize();
    un();
    if (img.active) img.destroy();
  }
  return {
    image: img,
    destroy,
    /** 渐变到新的强度（比如 Boss 出场时压得更暗） */
    setStrength(s: number, ms = 300) {
      if (img.active)
        scene.tweens.add({ targets: img, alpha: s, duration: ms, ease: 'Sine.InOut' });
    },
  };
}

/* ------------------------------------------------------------------ */
/* 10. 环境动画                                                         */
/* ------------------------------------------------------------------ */

export type AmbientKind = 'dust' | 'petals' | 'fireflies' | 'bunting' | 'lights' | 'steam';

export interface AmbientOpts {
  /** 作用区域，默认整屏。bunting / lights 只用它的 x、y、width（y 是绳子两端的高度） */
  area?: { x: number; y: number; width: number; height: number };
  /** 粒子 / 旗子 / 灯泡的数量，各 kind 有自己的默认值 */
  count?: number;
  depth?: number;
  /** 覆盖默认配色（单色粒子取第一个） */
  colors?: number[];
}

export interface AmbientHandle extends FxHandle {
  setVisible(v: boolean): void;
}

/** 一条下垂的绳子：返回绳上 t∈[0,1] 处的坐标和切线角度 */
function rope(a: { x: number; y: number; width: number }, swags: number, sag: number) {
  return (t: number) => {
    const u = Phaser.Math.Clamp(t, 0, 1) * swags;
    const f = Math.min(u - Math.floor(u), 1);
    const local = u >= swags ? 1 : f;
    return {
      x: a.x + a.width * Phaser.Math.Clamp(t, 0, 1),
      y: a.y + sag * 4 * local * (1 - local),
      rot: Math.atan2(sag * 4 * (1 - 2 * local), a.width / swags),
    };
  };
}

function drawRope(
  scene: Scene,
  at: (t: number) => { x: number; y: number },
  color: number,
  width: number,
) {
  // 只在创建时画一次，之后不重画
  const g = scene.add.graphics();
  g.lineStyle(width, color, 1);
  g.beginPath();
  for (let i = 0; i <= 48; i++) {
    const p = at(i / 48);
    if (i === 0) g.moveTo(p.x, p.y);
    else g.lineTo(p.x, p.y);
  }
  g.strokePath();
  return g;
}

/**
 * 环境动画（规范 3：每个场景至少 2 种）。返回 { destroy, setVisible }。
 *  - dust      光尘飘浮（加色小光点，慢慢上浮、明灭）
 *  - petals    花瓣飘落（翻转着落下）
 *  - fireflies 萤火 / 远处灯光（游走 + 闪烁）
 *  - bunting   顶部彩旗三角串（正弦摆动，相位错开）
 *  - lights    灯串（依次点亮的跑马灯）
 *  - steam     热气上升（从区域底边中间冒出）
 */
export function ambient(scene: Scene, kind: AmbientKind, opts: AmbientOpts = {}): AmbientHandle {
  prep(scene);
  const { width: W, height: H } = scene.scale;
  const a = opts.area ?? { x: 0, y: 0, width: W, height: H };
  const still = isReducedMotion();
  const objs: Array<Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Visible> = [];
  const offs: Array<() => void> = [];

  const emitter = (
    x: number,
    y: number,
    key: string,
    want: number,
    life: number,
    cfg: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig,
    depth: number,
  ) => {
    const slot = hold(want);
    offs.push(slot.release);
    if (slot.n <= 0) return;
    const em = scene.add.particles(x, y, key, {
      frequency: life / slot.n,
      // 预热：一出现就是铺满的状态，不用等粒子慢慢长出来
      advance: life,
      ...cfg,
    });
    em.setDepth(opts.depth ?? depth);
    if (still) em.timeScale = 0.35;
    objs.push(em);
  };
  // 钟形透明度：淡入 → 淡出。onEmit 给 0，否则出生那一帧是全不透明的
  const bell = (peak: number) => ({
    onEmit: () => 0,
    onUpdate: (_p: unknown, _k: string, t: number) => Math.sin(Math.PI * t) * peak,
  });

  if (kind === 'dust') {
    emitter(
      0,
      0,
      'fx-soft',
      opts.count ?? 26,
      6000,
      {
        x: { min: a.x, max: a.x + a.width },
        y: { min: a.y, max: a.y + a.height },
        lifespan: { min: 4500, max: 7500 },
        speedX: { min: -14, max: 14 },
        speedY: { min: -22, max: -5 },
        scale: { min: 0.07, max: 0.2 },
        alpha: bell(0.7),
        tint: opts.colors ?? [0xfff1c4, 0xffe08a, 0xffffff],
        blendMode: 'ADD',
      },
      40,
    );
  } else if (kind === 'petals') {
    const life = Phaser.Math.Clamp((a.height / 75) * 1000, 3000, 16000);
    emitter(
      0,
      0,
      'fx-petal',
      opts.count ?? 18,
      life,
      {
        x: { min: a.x - 20, max: a.x + a.width + 20 },
        y: a.y - 24,
        lifespan: life,
        speedY: { min: 55, max: 95 },
        speedX: { min: -34, max: 34 },
        rotate: { start: -40, end: 320 },
        scaleY: { min: 0.6, max: 1.1 },
        // 用横向缩放来回变号模拟花瓣翻面；每片的相位用它的横向速度错开
        scaleX: {
          onUpdate: (p: Phaser.GameObjects.Particles.Particle, _k: string, t: number) =>
            Math.cos(t * 16 + p.velocityX) * p.scaleY,
        },
        alpha: { onUpdate: (_p: unknown, _k: string, t: number) => Math.min(1, (1 - t) * 6) },
        tint: opts.colors ?? [0xe84a7f, 0xff9f1c, 0xffc93c, 0xf7a1c0],
      },
      860,
    );
  } else if (kind === 'steam') {
    const life = Phaser.Math.Clamp((a.height / 50) * 1000, 1200, 6000);
    emitter(
      0,
      0,
      'fx-steam',
      opts.count ?? 12,
      life,
      {
        x: { min: a.x + a.width * 0.25, max: a.x + a.width * 0.75 },
        y: a.y + a.height,
        lifespan: { min: life * 0.75, max: life },
        speedY: { min: -(a.height / life) * 1100, max: -(a.height / life) * 800 },
        speedX: { min: -10, max: 10 },
        scale: { start: (a.width / 96) * 0.5, end: (a.width / 96) * 1.25 },
        rotate: { min: 0, max: 360 },
        alpha: bell(0.3),
        tint: opts.colors?.[0] ?? 0xffffff,
      },
      60,
    );
  } else if (kind === 'fireflies') {
    const count = opts.count ?? 10;
    const colors = opts.colors ?? [0xfff3a0, 0xffe08a, 0xd8ff9a];
    const flies = Array.from({ length: count }, (_, i) => {
      const img = scene.add
        .image(0, 0, 'fx-soft')
        .setTint(colors[i % colors.length]!)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(opts.depth ?? 45);
      objs.push(img);
      return {
        img,
        bx: a.x + Math.random() * a.width,
        by: a.y + Math.random() * a.height,
        rx: 24 + Math.random() * 44,
        ry: 16 + Math.random() * 34,
        f1: 0.25 + Math.random() * 0.4,
        f2: 0.2 + Math.random() * 0.45,
        f3: 0.7 + Math.random() * 1.1,
        p: Math.random() * 7,
        s: 0.22 + Math.random() * 0.26,
      };
    });
    const tick = (time: number) => {
      const t = still ? 0 : time / 1000;
      for (const f of flies) {
        const on = Math.max(0, Math.sin(t * f.f3 + f.p * 3)) ** 2;
        f.img
          .setPosition(
            f.bx + Math.sin(t * f.f1 + f.p) * f.rx,
            f.by + Math.cos(t * f.f2 + f.p * 2) * f.ry,
          )
          .setAlpha(still ? 0.6 : 0.12 + 0.88 * on)
          .setScale(f.s * (0.8 + 0.3 * on));
      }
    };
    tick(scene.time.now);
    if (!still) offs.push(onUpdate(scene, tick));
  } else {
    // bunting / lights：一条（或几段）下垂的绳子，上面挂东西
    const swags = Math.max(1, Math.round(a.width / 380));
    const sag = Math.min(54, (a.width / swags) * 0.16);
    const at = rope(a, swags, sag);
    const depth = opts.depth ?? 870;
    if (kind === 'bunting') {
      const count = opts.count ?? Math.max(3, Math.round(a.width / 62));
      objs.push(drawRope(scene, at, 0x6b4a3a, 4).setDepth(depth));
      const order = opts.colors
        ? null
        : // 相邻旗子颜色跳着取，不出现两面相近色挨着
          [2, 0, 3, 6, 1, 4, 7, 5];
      const flags = Array.from({ length: count }, (_, i) => {
        const p = at((i + 0.5) / count);
        const img = scene.add.image(p.x, p.y - 3, 'fx-flag-0').setOrigin(0.5, 0.06);
        if (order) img.setTexture(`fx-flag-${order[i % order.length]}`);
        else img.setTexture('fx-flag-0').setTint(opts.colors![i % opts.colors!.length]!);
        const base = Phaser.Math.RadToDeg(p.rot) * 0.6;
        img.setDepth(depth + 0.1).setAngle(base);
        objs.push(img);
        return { img, base };
      });
      if (!still)
        offs.push(
          onUpdate(scene, (time) => {
            const t = time / 1000;
            flags.forEach((f, i) => {
              // 两个频率叠加：一阵一阵的风从左吹到右
              const w = Math.sin(t * 1.7 - i * 0.55) * 6 + Math.sin(t * 0.63 - i * 0.21) * 4;
              f.img.setAngle(f.base + w);
              f.img.scaleX = 1 - Math.abs(w) * 0.008;
            });
          }),
        );
    } else {
      const count = opts.count ?? Math.max(4, Math.round(a.width / 74));
      const colors = opts.colors ?? [0xffc93c, 0xe84a7f, 0x1fa398, 0xff9f1c, 0x7fd1f2];
      objs.push(drawRope(scene, at, 0x2d2a44, 3).setDepth(depth));
      const bulbs = Array.from({ length: count }, (_, i) => {
        const p = at((i + 0.5) / count);
        const col = colors[i % colors.length]!;
        const glow = scene.add
          .image(p.x, p.y + 22, 'fx-soft')
          .setTint(col)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(depth + 0.1);
        const img = scene.add
          .image(p.x, p.y - 2, 'fx-bulb')
          .setOrigin(0.5, 0)
          .setAngle(Phaser.Math.RadToDeg(p.rot) * 0.5)
          .setDepth(depth + 0.2);
        objs.push(glow, img);
        return { glow, img, col, dim: mix(col, INK_N, 0.3) };
      });
      const tick = (time: number) => {
        const t = time / 1000;
        bulbs.forEach((b, i) => {
          // 跑马灯：亮的波峰沿着绳子走，波形削尖一点，亮灭对比更明显
          const on = still ? 0.85 : Math.pow(0.5 + 0.5 * Math.sin(t * 3.2 - i * 1.05), 1.6);
          b.glow.setAlpha(0.22 + 0.74 * on).setScale(0.5 + 0.42 * on);
          b.img.setTint(mix(b.dim, lighten(b.col, 0.4), on));
        });
      };
      tick(scene.time.now);
      if (!still) offs.push(onUpdate(scene, tick));
    }
  }

  const un = track(scene, () => destroy());
  let dead = false;
  function destroy() {
    if (dead) return;
    dead = true;
    un();
    offs.forEach((f) => f());
    objs.forEach((o) => o.active && o.destroy());
  }
  return {
    destroy,
    setVisible(v: boolean) {
      objs.forEach((o) => o.active && o.setVisible(v));
    },
  };
}

/* ------------------------------------------------------------------ */
/* 11. 游戏内物件的点击反馈                                              */
/* ------------------------------------------------------------------ */

/**
 * 通用点击反馈：按下缩到 0.92，松手 Back.Out 弹回并起一圈小光环，然后调 onTap。
 * 给游戏里的物件用（图块、摊位、道具）；菜单按钮继续用 ui.ts。
 * 物件还没 setInteractive 的话会替它调一次（Container 要先 setSize）。返回"解除"函数。
 */
export function pressFx(
  target: FxTarget,
  onTap?: (pointer: Phaser.Input.Pointer) => void,
  opts: { color?: number; scale?: number; ring?: boolean } = {},
): () => void {
  const scene = target.scene;
  prep(scene);
  if (!target.input) target.setInteractive({ useHandCursor: true });
  const k = opts.scale ?? 0.92;
  let base: [number, number] | null = null;
  const down = () => {
    if (base) return;
    base = [target.scaleX, target.scaleY];
    scene.tweens.add({
      targets: target,
      scaleX: base[0] * k,
      scaleY: base[1] * k,
      duration: 70,
      ease: 'Cubic.Out',
    });
  };
  const release = () => {
    if (!base) return false;
    const b = base;
    base = null;
    scene.tweens.killTweensOf(target);
    scene.tweens.add({
      targets: target,
      scaleX: b[0],
      scaleY: b[1],
      duration: 260,
      ease: 'Back.Out',
      easeParams: [3],
    });
    return true;
  };
  const up = (pointer: Phaser.Input.Pointer) => {
    if (!release()) return;
    if (opts.ring !== false) {
      const m = target.getWorldTransformMatrix();
      const s = target as unknown as { displayWidth?: number; displayHeight?: number };
      const r = Math.max(s.displayWidth || 80, s.displayHeight || 80) / 2;
      ring(scene, m.tx, m.ty, {
        color: opts.color ?? 0xffffff,
        from: r * 0.7,
        to: r * 1.35,
        ms: 300,
        width: r * 0.14,
        depth: target.parentContainer ? 810 : target.depth + 1,
        alpha: 0.9,
      });
    }
    onTap?.(pointer);
  };
  const out = () => void release();
  target.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, down);
  target.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, up);
  target.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, out);
  return () => {
    target.off(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, down);
    target.off(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, up);
    target.off(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, out);
  };
}

/* ------------------------------------------------------------------ */
/* 12. 胜利 / 失败演出                                                  */
/* ------------------------------------------------------------------ */

export interface BigWinOpts {
  /** 拿到几颗星（0–total） */
  stars?: number;
  /** 星星槽位总数，默认 3 */
  total?: number;
  x?: number;
  y?: number;
  /** 单颗星的显示大小，默认 120 */
  size?: number;
  depth?: number;
  /** 每颗星砸到位时调用（i 从 0 开始）：播音效（音高逐级升） */
  onStar?: (i: number) => void;
  /** 全部星星落完 */
  onDone?: () => void;
  /** 不洒彩纸（结算面板自己已经洒了的话） */
  noConfetti?: boolean;
}

/**
 * 胜利演出：后方两层光芒反向旋转 + 彩纸 + 星星依次砸下（每颗带光环、星屑、小震屏）。
 * 返回 { container, destroy }；结算面板可以把内容排在它下面。
 */
export function bigWin(scene: Scene, opts: BigWinOpts = {}) {
  prep(scene);
  const { width: W, height: H } = scene.scale;
  const total = opts.total ?? 3;
  const got = Phaser.Math.Clamp(opts.stars ?? total, 0, total);
  const x = opts.x ?? W / 2;
  const y = opts.y ?? H * 0.3;
  const size = opts.size ?? 120;
  const depth = opts.depth ?? 960;
  const still = isReducedMotion();
  const box = scene.add.container(x, y).setDepth(depth);

  // 后方光芒：两层反向慢转，外加一团暖光
  const halo = scene.add
    .image(0, 0, 'fx-soft')
    .setTint(0xffd766)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0)
    .setScale((size * 5.2) / 128);
  const raysA = scene.add
    .image(0, 0, 'fx-rays')
    .setTint(0xffe08a)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0)
    .setScale(0.3);
  const raysB = scene.add
    .image(0, 0, 'fx-rays')
    .setTint(0xffb347)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(0)
    .setScale(0.3)
    .setAngle(11);
  box.add([halo, raysA, raysB]);
  const rs = (size * 5.6) / 512;
  scene.tweens.add({ targets: halo, alpha: 0.75, duration: 400, ease: 'Sine.Out' });
  scene.tweens.add({ targets: raysA, alpha: 0.8, scale: rs, duration: 450, ease: 'Back.Out' });
  scene.tweens.add({
    targets: raysB,
    alpha: 0.5,
    scale: rs * 0.78,
    duration: 520,
    ease: 'Back.Out',
  });
  if (!still) {
    scene.tweens.add({ targets: raysA, angle: 360, duration: 16000, repeat: -1 });
    scene.tweens.add({ targets: raysB, angle: 11 - 360, duration: 22000, repeat: -1 });
    scene.tweens.add({
      targets: halo,
      alpha: 0.5,
      duration: 1100,
      delay: 420,
      ease: 'Sine.InOut',
      yoyo: true,
      repeat: -1,
    });
  }

  // 星星槽位：中间那颗更大、更高，两边向外歪一点
  const gap = size * 1.08;
  const slots = Array.from({ length: total }, (_, i) => {
    const off = i - (total - 1) / 2;
    const mid = 1 - Math.min(1, Math.abs(off));
    const s = (size / 128) * (0.86 + 0.24 * mid);
    const sx = off * gap;
    const sy = Math.abs(off) * size * 0.2;
    const empty = scene.add
      .image(sx, sy, 'fx-star2-empty')
      .setScale(0)
      .setAngle(off * 12);
    box.add(empty);
    scene.tweens.add({
      targets: empty,
      scale: s,
      duration: 280,
      delay: 60 + i * 60,
      ease: 'Back.Out',
    });
    return { sx, sy, s, angle: off * 12 };
  });

  if (!opts.noConfetti) {
    const n = reserve(90, 2600);
    if (n) confetti(scene, n);
    scene.time.delayedCall(700, () => {
      const m = reserve(60, 2600);
      if (m && box.active) confetti(scene, m);
    });
  }

  for (let i = 0; i < got; i++) {
    const sl = slots[i]!;
    // 用 tween 自带的 delay 排队（tween 走真实时间，和其它动画对得上）
    const at = 420 + i * 380;
    {
      const star = scene.add
        .image(sl.sx, sl.sy - 30, 'fx-star2')
        .setScale(sl.s * 3.4)
        .setAngle(sl.angle - 50)
        .setAlpha(0);
      box.add(star);
      scene.tweens.add({ targets: star, alpha: 1, duration: 90, delay: at });
      scene.tweens.add({
        targets: star,
        y: sl.sy,
        scale: sl.s,
        angle: sl.angle,
        duration: 230,
        delay: at,
        ease: 'Cubic.In',
        onComplete: () => {
          if (!box.active) return;
          // 砸到位：压扁回弹 + 光环 + 星屑 + 小震屏
          star.setScale(sl.s * 1.28, sl.s * 0.78);
          scene.tweens.add({
            targets: star,
            scaleX: sl.s,
            scaleY: sl.s,
            duration: 360,
            ease: 'Elastic.Out',
            easeParams: [1.1, 0.5],
          });
          const wx = box.x + sl.sx;
          const wy = box.y + sl.sy;
          ring(scene, wx, wy, {
            color: 0xfff4dc,
            from: size * 0.4,
            to: size * 1.25,
            ms: 420,
            depth: depth + 1,
          });
          const n1 = reserve(14, 800);
          if (n1)
            burst(
              scene,
              wx,
              wy,
              'fx-sparkle',
              n1,
              {
                speed: { min: 160, max: 460 },
                scale: { start: 0.9, end: 0 },
                rotate: { min: 0, max: 90 },
                lifespan: { min: 420, max: 760 },
                gravityY: 260,
                tint: [0xffffff, 0xffe08a, 0xffc93c],
                blendMode: 'ADD',
              },
              depth + 2,
            );
          shake(scene, { intensity: 5 + i * 2, ms: 200 });
          opts.onStar?.(i);
          if (i === got - 1) scene.time.delayedCall(360, () => opts.onDone?.());
        },
      });
    }
  }
  if (got === 0) scene.time.delayedCall(500, () => opts.onDone?.());

  const un = track(scene, () => destroy());
  function destroy() {
    un();
    if (!box.active) return;
    scene.tweens.killTweensOf([halo, raysA, raysB]);
    box.destroy();
  }
  return { container: box, destroy };
}

export interface LoseOpts {
  /** 过渡时长，默认 900ms */
  ms?: number;
  /** 去饱和程度 0–1，默认 0.85 */
  amount?: number;
  /** 下沉像素，默认 12 */
  sink?: number;
}

/**
 * 失败演出：画面去饱和 + 轻微下沉（不用刺眼的红）。
 * WebGL 下用主相机的 postFX ColorMatrix；Canvas 渲染器下降级为半透明蓝灰遮罩。
 * 整个主相机都会变灰（包括之后弹出的结算面板），要恢复就调返回的 restore()；场景切换时自动恢复。
 */
export function loseFx(scene: Scene, opts: LoseOpts = {}) {
  const cam = scene.cameras.main;
  const { width: W, height: H } = scene.scale;
  const ms = opts.ms ?? 900;
  const amount = opts.amount ?? 0.85;
  const webgl = scene.game.renderer.type === Phaser.WEBGL;
  const cm = webgl ? cam.postFX.addColorMatrix() : null;
  // 蓝灰遮罩：WebGL 下只是轻轻压一层冷色，Canvas 下靠它来"变灰"
  const veil = scene.add
    .rectangle(W / 2, H / 2, W * 1.2, H * 1.2, 0x3a4668, 1)
    .setScrollFactor(0)
    .setDepth(895)
    .setAlpha(0);
  const st = { v: 0 };
  const z0 = cam.zoom;
  const y0 = cam.scrollY;
  const sink = isReducedMotion() ? 0 : (opts.sink ?? 12);
  const apply = () => {
    if (cm) {
      cm.saturate(-amount * st.v);
      cm.brightness(1 - 0.1 * st.v, true);
    }
    veil.setAlpha((webgl ? 0.16 : 0.5) * amount * st.v);
    // 稍微推近一点再下沉，边缘不会露底
    cam.setZoom(z0 * (1 + (sink / H) * 2.4 * st.v));
    cam.scrollY = y0 - sink * st.v;
  };
  const tw = scene.tweens.add({
    targets: st,
    v: 1,
    duration: ms,
    ease: 'Cubic.Out',
    onUpdate: apply,
  });
  let done = false;
  const un = track(scene, () => restore(0));
  function restore(outMs = 300) {
    if (done) return;
    done = true;
    un();
    tw.stop();
    const finish = () => {
      // 类型声明里 ColorMatrix 没继承 Controller（实际上继承了），转一下
      if (cm) cam.postFX?.remove(cm as unknown as Phaser.FX.Controller);
      if (veil.active) veil.destroy();
      cam.setZoom(z0);
      cam.scrollY = y0;
    };
    if (outMs <= 0 || !scene.sys.isActive()) return finish();
    scene.tweens.add({
      targets: st,
      v: 0,
      duration: outMs,
      ease: 'Cubic.Out',
      onUpdate: apply,
      onComplete: finish,
    });
  }
  return { restore };
}
