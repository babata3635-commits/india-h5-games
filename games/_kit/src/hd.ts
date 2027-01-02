import Phaser from 'phaser';
import uiHd from '../../../content/art/ui/hd/ui.webp?url';
import { isKnownHighEnd, isSevere } from './hdrules';
import { LOGO } from './levelstate';

/**
 * 高画质档（先给克朗棋、Bhoot Bhagao 试水，GameDef.hd 打开）。
 *
 * 为什么要做：游戏按 720 宽的设计尺寸画，画布也只有 720 像素宽。iPhone 14、小米 14 这类手机屏幕
 * 横向有 1170–1200 个物理像素，浏览器把 720 的画面放大 1.6 倍贴上去，线条和字都是糊的。
 * 高画质档做三件事，玩法、布局、坐标一点不变：
 *  1. 画布按屏幕真实像素画（最多 1.6 倍）。各游戏仍然用 720 宽的坐标，换算只在最底层的 WebGL 调用里做
 *     （见 wrapContext：视口、裁剪框乘倍数；离屏渲染目标照旧）；
 *  2. 文字按同样倍数排版，不再是放大的小字；
 *  3. 进到游戏以后再在后台下载 2 倍美术（assets/hd/），下好一张换一张。帧坐标和 1 倍图集完全一致，
 *     换的只是贴图内容，所以第一次打开要下载的东西一点没变。
 *
 * 怎么决定开不开（原则：宁可少开，不让普通手机卡住或发烫）：
 *  - 只有能确认是高端机的才会自动开（见 hdrules.ts）；认不出来的一律普通画质，也不下载高清素材；
 *  - 屏幕像素本来就不比画面多的（普通 1080p 电脑、低分屏手机）开了也看不出，不开；
 *  - 准许的机器第一次进菜单时先按普通画质量 2.5 秒帧率，稳在 60（或 120）帧才升，然后一直盯着：
 *    连续两段（每段 3 秒）低于约 48 帧就退回；严重卡顿（1 秒内平均低于约 22 帧）马上退回。30 天内不再试；
 *  - 开着高画质时异常退出（卡死、闪退），下次进来所有游戏都用普通画质，30 天内不自动开；
 *  - 高刷屏开高画质时限到 60 帧左右，不让显卡又画得多又画得勤；
 *  - 暂停面板里有 HD 开关：自动 / 开 / 关。手动开的也受严重卡顿和卡死两条保护。
 *
 * 调试：window.__hd.state()；地址加 ?hd=1 / ?hd=0 等于手动选开 / 关（记在这台设备上），?hd=auto 恢复自动。
 */

export type GfxPref = 'auto' | 'high' | 'normal';
type Verdict = { tier: 'high' | 'normal'; at: number };

/** 画布最多按设计尺寸的几倍画。1.6 覆盖 iPhone 14 / 小米 14（约 1.63–1.67），再高看不出区别，每帧要多画的像素却按平方涨 */
const MAX_SCALE = 1.6;
/** 屏幕像素至少是画面的这么多倍才值得开 */
const MIN_GAIN = 1.2;
/** 画布像素上限（iOS 对单个画布有面积限制，也防止超大屏电脑画太多） */
const MAX_PIXELS = 4_200_000;
const PROBE_DELAY_MS = 1200;
const PROBE_MS = 2500;
const WINDOW_MS = 3000;
/** 平均每帧超过这么多毫秒（低于约 48 帧）算这一段卡 */
const SLOW_MEAN_MS = 21;
/** 超过 25ms 的帧占比超过这个也算卡 */
const SLOW_JANK = 0.12;
/** 测试阶段：普通画质下要稳到这个程度才升档 */
const PROBE_MEAN_MS = 18.5;
const PROBE_JANK = 0.05;
const BAD_WINDOWS = 2;
const GOOD_WINDOWS_TO_REMEMBER = 4;
const NORMAL_TTL = 30 * 864e5;
const HIGH_TTL = 14 * 864e5;
/** 整张背景不在屏幕上多久后换回 1 倍 */
const IDLE_RELEASE_MS = 8000;
/** 屏幕刷新比这还快（约 105Hz 以上）的，开高画质时限帧 */
const FAST_SCREEN_MS = 9.5;
/** 限帧时两帧至少隔这么久：120Hz 屏正好隔一帧画一次（16.7ms），144Hz 约 72 帧 */
const LIMIT_MS = 13;
const PREF_KEY = 'khelo:gfx';
/** 高画质开着、页面在前台时留着这个记号，正常离开会删掉。进来时还在 = 上次卡死或闪退了 */
const liveKey = (gameId: string) => `khelo:gfx:live:${gameId}`;
const CRASH_KEY = 'khelo:gfx:crash';
const verdictKey = (gameId: string) => `khelo:gfx:${gameId}`;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, v);
  } catch {
    // 无痕模式等写不进去：只影响下次要不要重新测
  }
}

export function getPref(): GfxPref {
  const v = read(PREF_KEY);
  return v === 'high' || v === 'normal' ? v : 'auto';
}

function readVerdict(gameId: string): Verdict | null {
  try {
    const v = JSON.parse(read(verdictKey(gameId)) ?? 'null') as Verdict | null;
    if (!v || (v.tier !== 'high' && v.tier !== 'normal')) return null;
    const ttl = v.tier === 'high' ? HIGH_TTL : NORMAL_TTL;
    return Date.now() - v.at < ttl ? v : null;
  } catch {
    return null;
  }
}

/** ?hd=1 / ?hd=0 / ?hd=auto：对比和排查用，记在这台设备上 */
function prefFromUrl() {
  const q = new URLSearchParams(location.search).get('hd');
  if (q === '1') write(PREF_KEY, 'high');
  else if (q === '0') write(PREF_KEY, 'normal');
  else if (q === 'auto') write(PREF_KEY, null);
}

/** 上次开着高画质没有正常离开：记下来，手动选的「开」也收回 */
function checkCrash(gameId: string) {
  if (read(liveKey(gameId)) === null) return;
  write(liveKey(gameId), null);
  write(CRASH_KEY, String(Date.now()));
  write(PREF_KEY, null);
}
function crashedRecently() {
  const at = Number(read(CRASH_KEY));
  return at > 0 && Date.now() - at < NORMAL_TTL;
}

function gpuName(gl: WebGLRenderingContext): string {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
}

// ---------------------------------------------------------------- 画布倍数

const canvasProto = HTMLCanvasElement.prototype;
const realWidth = Object.getOwnPropertyDescriptor(canvasProto, 'width')!;
const realHeight = Object.getOwnPropertyDescriptor(canvasProto, 'height')!;

interface Surface {
  canvas: HTMLCanvasElement;
  /** Phaser 看到的画布大小（设计尺寸） */
  w: number;
  h: number;
  /** 当前倍数 */
  k: number;
  apply(): void;
}

/**
 * 给 Phaser 用的画布：Phaser 读写 width/height 时看到的永远是设计尺寸，真实像素是设计尺寸 × k。
 * WebGL 上下文创建时包一层（见 wrapContext）。
 */
function makeSurface(): Surface {
  const canvas = document.createElement('canvas');
  const s: Surface = {
    canvas,
    w: 300,
    h: 150,
    k: 1,
    apply() {
      realWidth.set!.call(canvas, Math.max(1, Math.round(s.w * s.k)));
      realHeight.set!.call(canvas, Math.max(1, Math.round(s.h * s.k)));
    },
  };
  Object.defineProperty(canvas, 'width', {
    configurable: true,
    get: () => s.w,
    set: (v: number) => {
      s.w = Math.max(1, Math.floor(v));
      s.apply();
    },
  });
  Object.defineProperty(canvas, 'height', {
    configurable: true,
    get: () => s.h,
    set: (v: number) => {
      s.h = Math.max(1, Math.floor(v));
      s.apply();
    },
  });
  const getContext = canvas.getContext.bind(canvas) as (
    id: string,
    o?: unknown,
  ) => RenderingContext | null;
  (canvas as unknown as { getContext: typeof getContext }).getContext = (id, o) => {
    const ctx = getContext(id, o);
    if (ctx && (id === 'webgl' || id === 'experimental-webgl' || id === 'webgl2')) {
      wrapContext(ctx as WebGLRenderingContext, s);
    }
    return ctx;
  };
  return s;
}

const wrapped = new WeakSet<object>();

/**
 * 画到屏幕上（没绑离屏帧缓冲）时，把视口和裁剪框从设计坐标换成真实像素；
 * drawingBufferWidth/Height 报设计尺寸，Phaser 里所有「从下往上翻 y」的算式就都在设计坐标里算。
 * 离屏的渲染目标（烘焙、镜头特效）不受影响。
 */
function wrapContext(gl: WebGLRenderingContext, s: Surface) {
  if (wrapped.has(gl)) return;
  wrapped.add(gl);
  let onScreen = true;
  const bind = gl.bindFramebuffer.bind(gl);
  const viewport = gl.viewport.bind(gl);
  const scissor = gl.scissor.bind(gl);
  const DRAW_FRAMEBUFFER = 0x8ca9;
  const g = gl as unknown as Record<string, unknown>;
  type Rect = [number, number, number, number];
  // Phaser 设的（设计坐标里的）视口和裁剪框。切换屏幕/离屏时要按新目标重新换算：
  // 镜头特效绑离屏目标时不重设视口，默认沿用屏幕的视口（两者原本一样大）
  let vp: Rect | null = null;
  let sc: Rect | null = null;
  const put = (fn: (...r: Rect) => void, r: Rect) => {
    if (!onScreen || s.k === 1) return fn(...r);
    const kx = realWidth.get!.call(s.canvas) / s.w;
    const ky = realHeight.get!.call(s.canvas) / s.h;
    const [x, y, w, h] = r;
    const x0 = Math.round(x * kx);
    const y0 = Math.round(y * ky);
    fn(x0, y0, Math.round((x + w) * kx) - x0, Math.round((y + h) * ky) - y0);
  };
  g.bindFramebuffer = (target: number, fb: WebGLFramebuffer | null) => {
    bind(target, fb);
    if (target !== gl.FRAMEBUFFER && target !== DRAW_FRAMEBUFFER) return;
    const was = onScreen;
    onScreen = !fb;
    if (was !== onScreen && s.k !== 1) {
      if (vp) put(viewport, vp);
      if (sc) put(scissor, sc);
    }
  };
  g.viewport = (...r: Rect) => put(viewport, (vp = r));
  g.scissor = (...r: Rect) => put(scissor, (sc = r));
  Object.defineProperty(gl, 'drawingBufferWidth', { configurable: true, get: () => s.w });
  Object.defineProperty(gl, 'drawingBufferHeight', { configurable: true, get: () => s.h });
}

// ---------------------------------------------------------------- 文字

let textRes = 1;
let textPatched = false;

/** Phaser 的文字默认按 1 倍画；高画质时按画布倍数画，字边不再发虚 */
function patchText() {
  if (textPatched) return;
  textPatched = true;
  const proto = Phaser.GameObjects.Text.prototype as unknown as {
    updateText: (this: Phaser.GameObjects.Text) => Phaser.GameObjects.Text;
  };
  const update = proto.updateText;
  proto.updateText = function (this: Phaser.GameObjects.Text) {
    if (this.style && this.style.resolution !== textRes) this.style.resolution = textRes;
    return update.call(this);
  };
}

function eachText(game: Phaser.Game, fn: (t: Phaser.GameObjects.Text) => void) {
  eachObject(game, (o) => {
    if (o instanceof Phaser.GameObjects.Text) fn(o);
  });
}

// ---------------------------------------------------------------- 滚动贴图

let tilePatched = false;

/**
 * 滚动贴图（赛车远景、Jet 云层）把原图按 1 倍的帧坐标画进自己的小画布再平铺。
 * 原图换成 2 倍后坐标也要跟着放大，不然只取到左上角四分之一。平铺画布大小不变，不多占显存。
 */
function patchTileSprite() {
  if (tilePatched) return;
  tilePatched = true;
  const proto = Phaser.GameObjects.TileSprite.prototype as unknown as {
    updateTileTexture: (this: TileInternals) => void;
  };
  const update = proto.updateTileTexture;
  proto.updateTileTexture = function (this: TileInternals) {
    const frame = this.displayFrame;
    const image = frame?.source.image as HTMLImageElement;
    const r = image?.naturalWidth ? image.naturalWidth / frame.source.width : 1;
    if (r === 1) return update.call(this);
    this.displayFrame = Object.create(frame, {
      cutX: { value: frame.cutX * r },
      cutY: { value: frame.cutY * r },
      cutWidth: { value: frame.cutWidth * r },
      cutHeight: { value: frame.cutHeight * r },
    }) as Phaser.Textures.Frame;
    try {
      update.call(this);
    } finally {
      this.displayFrame = frame;
    }
  };
}

interface TileInternals {
  displayFrame: Phaser.Textures.Frame;
  displayTexture: Phaser.Textures.Texture;
  dirty: boolean;
  updateTileTexture(): void;
}

function eachObject(game: Phaser.Game, fn: (o: Phaser.GameObjects.GameObject) => void) {
  const walk = (list: Phaser.GameObjects.GameObject[]) => {
    for (const o of list) {
      fn(o);
      if (o instanceof Phaser.GameObjects.Container) walk(o.list);
    }
  };
  for (const scene of game.scene.getScenes(false)) walk(scene.children.list);
}

// ---------------------------------------------------------------- 高清贴图

interface HdTexture {
  key: string;
  url: string;
  img: HTMLImageElement | null;
  /** 已经换上去了 */
  on: boolean;
  failed: boolean;
  loading: boolean;
  /** 换的是哪个贴图对象、它原来的 1 倍图。按章节加载的游戏会把贴图删掉再重建，对象变了就要重新换 */
  tex: Phaser.Textures.Texture | null;
  original: HTMLImageElement | null;
  /** 整张背景：从什么时候起没在屏幕上（0 = 正在用） */
  idleAt: number;
}

// ---------------------------------------------------------------- 控制器

let current: HdController | null = null;

class HdController {
  pref: GfxPref;
  tier: 'high' | 'normal' = 'normal';
  /** guard = 手动开的：只防严重卡顿，不因为小掉帧退回 */
  phase: 'idle' | 'probe' | 'watch' | 'guard' | 'off' = 'idle';
  /** 屏幕能撑到的倍数（不看帧率） */
  target = 1;
  reason = '';
  private renderer: Phaser.Renderer.WebGL.WebGLRenderer | null = null;
  private pendingK: number | null = null;
  private samples: number[] = [];
  /** 最近约 1 秒的每帧用时，看有没有严重卡顿 */
  private recent: number[] = [];
  private lastNow = 0;
  private windowStart = 0;
  private bad = 0;
  private good = 0;
  private graceUntil = 0;
  private textures: HdTexture[];
  private chain: Promise<void> = Promise.resolve();
  private lastPoll = 0;
  private swapQueue: HdTexture[] = [];
  private bootDone = false;

  constructor(
    private game: Phaser.Game,
    readonly surface: Surface,
    private gameId: string,
    hd: Record<string, string>,
  ) {
    this.pref = getPref();
    this.textures = Object.entries({ ui: uiHd, ...hd }).map(([key, url]) => ({
      key: key === 'logo' ? LOGO : key, // 标题牌的文件都叫 logo.webp

      url,
      img: null,
      on: false,
      failed: false,
      loading: false,
      tex: null,
      original: null,
      idleAt: 0,
    }));
    game.events.once(Phaser.Core.Events.READY, () => this.ready());
  }

  private ready() {
    const r = this.game.renderer;
    if (!(r instanceof Phaser.Renderer.WebGL.WebGLRenderer)) {
      this.phase = 'off';
      this.reason = 'no-webgl';
      return;
    }
    this.renderer = r;
    patchText();
    patchTileSprite();
    this.measureTarget();
    window.addEventListener('pagehide', () => write(liveKey(this.gameId), null));
    document.addEventListener('visibilitychange', () => {
      this.resetSamples();
      this.graceUntil = Math.max(this.graceUntil, performance.now() + 1000);
      this.markLive();
    });
    this.game.scale.on(Phaser.Scale.Events.RESIZE, () => this.onResize());
    this.game.events.on(Phaser.Core.Events.PRE_STEP, this.preStep, this);
    this.game.events.on(Phaser.Core.Events.POST_RENDER, this.postRender, this);
    // 换了贴图内容的，显卡上下文丢失后 Phaser 会用 source.image 重建，我们换的就是它，所以自动是高清的
    this.game.scene.getScene('Boot')?.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.bootDone = true;
      this.decide();
    });
    // 已经确定要高画质的，从第一帧就按高画质画（加载画面也清楚）
    if (
      this.pref === 'high' ||
      (this.pref === 'auto' && readVerdict(this.gameId)?.tier === 'high')
    ) {
      if (this.eligible()) this.setTier('high');
    }
  }

  /** 屏幕上这块画布实际对应多少物理像素 → 应该按几倍画 */
  private measureTarget() {
    const rect = this.surface.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const css = rect.width > 0 ? rect.width : window.innerWidth;
    let k = (css * dpr) / this.surface.w;
    k = Math.min(MAX_SCALE, k, Math.sqrt(MAX_PIXELS / (this.surface.w * this.surface.h)));
    this.target = Math.max(1, Math.floor(k * 20) / 20);
  }

  private onResize() {
    this.measureTarget();
    if (this.tier === 'high') this.pendingK = this.target;
  }

  private eligible() {
    if (!this.renderer) return false;
    if (this.pref === 'high') return true;
    if (this.target < MIN_GAIN) {
      this.reason = 'screen';
      return false;
    }
    if (crashedRecently()) {
      this.reason = 'crashed';
      return false;
    }
    if (
      !isKnownHighEnd({
        ua: navigator.userAgent,
        gpu: gpuName(this.renderer.gl),
        memory: (navigator as { deviceMemory?: number }).deviceMemory,
        touchPoints: navigator.maxTouchPoints,
        screenW: screen.width,
        screenH: screen.height,
      })
    ) {
      this.reason = 'device';
      return false;
    }
    return true;
  }

  private markLive() {
    const live = this.tier === 'high' && !document.hidden;
    write(liveKey(this.gameId), live ? '1' : null);
  }

  private resetSamples() {
    this.samples = [];
    this.recent = [];
    this.windowStart = 0;
    this.lastNow = 0;
  }

  /** 高刷屏开高画质时隔帧画。直接换掉循环每帧调的函数（Phaser 只在启动时按配置选一次） */
  private limitFps(on: boolean) {
    const loop = this.game.loop as unknown as {
      hasFpsLimit: boolean;
      _limitRate: number;
      raf: { callback: (t: number) => void };
      step(t: number): void;
      stepLimitFPS(t: number): void;
    };
    if (loop.hasFpsLimit === on) return;
    loop.hasFpsLimit = on;
    loop._limitRate = on ? LIMIT_MS : 0;
    loop.raf.callback = (on ? loop.stepLimitFPS : loop.step).bind(loop);
  }

  private decide() {
    if (this.pref === 'normal') {
      this.phase = 'off';
      this.reason = 'pref';
      return;
    }
    if (this.pref === 'high') {
      this.setTier('high');
      this.startWindow('guard');
      return;
    }
    if (!this.eligible()) {
      this.phase = 'off';
      return;
    }
    const v = readVerdict(this.gameId);
    if (v?.tier === 'normal') {
      this.phase = 'off';
      this.reason = 'remembered';
      return;
    }
    if (v?.tier === 'high') {
      this.setTier('high');
      this.startWindow('watch');
      return;
    }
    this.graceUntil = performance.now() + PROBE_DELAY_MS;
    this.startWindow('probe');
  }

  private startWindow(phase: 'probe' | 'watch' | 'guard') {
    this.phase = phase;
    this.resetSamples();
  }

  private preStep() {
    if (this.pendingK !== null) {
      const k = this.pendingK;
      this.pendingK = null;
      this.applyScale(k);
    }
    // 一帧最多换一张（4096 的大图集上传一次要几十毫秒）
    const next = this.swapQueue.shift();
    if (next && this.tier === 'high') this.swap(next, true);
    if (this.tier === 'high' && this.bootDone) this.pollUsage(performance.now());
  }

  private postRender() {
    if (this.phase === 'idle' || this.phase === 'off') return;
    const now = performance.now();
    if (document.hidden || now < this.graceUntil) return this.resetSamples();
    // 自己算两次画面之间隔了多久：限帧时 loop.rawDelta 是屏幕刷新的间隔，不是画面的
    const at = this.game.loop.now;
    const d = at - this.lastNow;
    const first = !this.lastNow;
    this.lastNow = at;
    if (first) return;
    if (this.tier === 'high') {
      this.recent.push(d);
      if (isSevere(this.recent)) return this.giveUp(`severe ${Math.round(d)}ms`);
      let sum = this.recent.reduce((a, b) => a + b, 0);
      while (sum > 1500 && this.recent.length > 3) sum -= this.recent.shift()!;
    }
    if (!this.windowStart) this.windowStart = now;
    this.samples.push(Math.min(d, 250));
    const span = this.phase === 'probe' ? PROBE_MS : WINDOW_MS;
    if (now - this.windowStart < span) return;
    const n = this.samples.length;
    const mean = this.samples.reduce((a, b) => a + b, 0) / n;
    const jank = this.samples.filter((x) => x > 25).length / n;
    this.samples = [];
    this.windowStart = 0;
    if (this.tier === 'high' && mean < FAST_SCREEN_MS) this.limitFps(true);
    if (this.phase === 'guard') return;
    if (this.phase === 'probe') {
      if (mean <= PROBE_MEAN_MS && jank <= PROBE_JANK) {
        this.setTier('high');
        this.startWindow('watch');
      } else {
        this.remember('normal');
        this.phase = 'off';
        this.reason = `probe ${mean.toFixed(1)}ms`;
      }
      return;
    }
    if (mean > SLOW_MEAN_MS || jank > SLOW_JANK) {
      this.good = 0;
      if (++this.bad >= BAD_WINDOWS) this.giveUp(`slow ${mean.toFixed(1)}ms`);
    } else {
      this.bad = 0;
      if (++this.good === GOOD_WINDOWS_TO_REMEMBER) this.remember('high');
    }
  }

  /** 撑不住：退回普通画质并记住。手动开的也改回自动，免得下次进来又卡 */
  private giveUp(reason: string) {
    this.setTier('normal');
    this.remember('normal');
    if (this.pref === 'high') {
      this.pref = 'auto';
      write(PREF_KEY, null);
    }
    this.phase = 'off';
    this.reason = reason;
  }

  private remember(tier: 'high' | 'normal') {
    write(verdictKey(this.gameId), JSON.stringify({ tier, at: Date.now() } satisfies Verdict));
  }

  setTier(tier: 'high' | 'normal') {
    if (!this.renderer) return;
    this.tier = tier;
    this.bad = this.good = 0;
    this.resetSamples();
    this.markLive();
    if (tier === 'normal') this.limitFps(false);
    // 换档后头 2 秒（贴图上传、文字重排）不算帧率
    this.graceUntil = performance.now() + 2000;
    this.pendingK = tier === 'high' ? this.target : 1;
    if (tier === 'high') {
      if (this.bootDone) this.download();
    } else {
      this.swapQueue = [];
      for (const t of this.textures) if (t.on) this.swap(t, false);
    }
  }

  private applyScale(k: number) {
    const s = this.surface;
    if (k === s.k) return;
    s.k = k;
    s.apply();
    const r = this.renderer!;
    r.resize(s.w, s.h);
    textRes = k;
    eachText(this.game, (t) => {
      if (t.style.resolution !== k) t.updateText();
    });
  }

  private canDownload() {
    if (this.pref === 'high') return true;
    const c = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } })
      .connection;
    if (c?.saveData) return false;
    return !c?.effectiveType || c.effectiveType === '4g';
  }

  /** 只有一张图的贴图（整屏背景）：屏幕上用到才下载高清、换上；不再用了就换回去，省显存 */
  private isSingle(t: HdTexture) {
    return this.game.textures.exists(t.key) && this.game.textures.get(t.key).frameTotal <= 2;
  }

  /** 后台一张一张下（低优先级），不和游戏本身的资源抢网。图集一升档就下；背景等用到时再下（见 pollUsage） */
  private download() {
    if (!this.canDownload()) return;
    for (const t of this.textures) if (!this.isSingle(t)) this.want(t);
  }

  private want(t: HdTexture) {
    if (t.on || t.failed || t.loading || this.tier !== 'high' || !this.canDownload()) return;
    if (!this.game.textures.exists(t.key)) return;
    if (t.img) {
      if (!this.swapQueue.includes(t)) this.swapQueue.push(t);
      return;
    }
    t.loading = true;
    this.chain = this.chain.then(async () => {
      try {
        if (this.tier !== 'high') return;
        const img = new Image();
        img.decoding = 'async';
        (img as { fetchPriority?: string }).fetchPriority = 'low';
        img.src = t.url;
        await img.decode();
        const max = this.renderer!.getMaxTextureSize();
        if (img.naturalWidth > max || img.naturalHeight > max) {
          t.failed = true;
          return;
        }
        t.img = img;
        if (this.tier === 'high') this.swapQueue.push(t);
      } catch {
        t.failed = true;
      } finally {
        t.loading = false;
      }
    });
  }

  /** 游戏把这张贴图删了（或删了又重新加载）：之前换上的高清图已经不在了，放掉引用、从头来 */
  private dropStale(t: HdTexture) {
    if (!t.tex) return;
    if (this.game.textures.exists(t.key) && this.game.textures.get(t.key) === t.tex) return;
    t.tex = t.original = t.img = null;
    t.on = false;
    t.idleAt = 0;
  }

  /** 每秒看一次：后来才加载的图集补上高清；整张背景看是不是正显示着 */
  private pollUsage(now: number) {
    if (now - this.lastPoll < 1000) return;
    this.lastPoll = now;
    for (const t of this.textures) {
      this.dropStale(t);
      if (!this.isSingle(t)) this.want(t);
    }
    const singles = this.textures.filter((t) => this.isSingle(t));
    if (!singles.length) return;
    const used = new Set<string>();
    const walk = (list: Phaser.GameObjects.GameObject[]) => {
      for (const o of list) {
        // 滚动贴图的 texture 是它自己的小画布，原图在 displayTexture
        const { displayTexture, texture } = o as Partial<TileInternals> & {
          texture?: Phaser.Textures.Texture;
        };
        const key = (displayTexture ?? texture)?.key;
        if (key && (o as { visible?: boolean }).visible !== false) used.add(key);
        if (o instanceof Phaser.GameObjects.Container) walk(o.list);
      }
    };
    // 暂停着的场景（盖着暂停面板）也还在画，不能当成没在用
    for (const scene of this.game.scene.getScenes(false)) {
      if (scene.sys.isActive() || scene.sys.isPaused()) walk(scene.children.list);
    }
    for (const t of singles) {
      if (used.has(t.key)) {
        t.idleAt = 0;
        this.want(t);
      } else if (t.on) {
        if (!t.idleAt) t.idleAt = now;
        else if (now - t.idleAt > IDLE_RELEASE_MS) this.swap(t, false);
      }
    }
  }

  /** 换贴图内容。帧坐标按 1 倍图的宽高算 UV（比例），高清图正好 2 倍，所以 UV 不用动 */
  private swap(t: HdTexture, on: boolean) {
    this.dropStale(t);
    if (!this.game.textures.exists(t.key)) {
      t.img = null; // 下载期间游戏已经把这张贴图删了
      return;
    }
    const tex = this.game.textures.get(t.key);
    const src = tex.source[0];
    const gl = src?.glTexture;
    if (!src || !gl || on === t.on) return;
    if (!t.tex) {
      t.tex = tex;
      t.original = src.image as HTMLImageElement;
    }
    const image = on ? t.img : t.original;
    if (!image) return;
    this.renderer!.flush();
    src.image = image;
    gl.update(
      image,
      image.naturalWidth || image.width,
      image.naturalHeight || image.height,
      gl.flipY,
      gl.wrapS,
      gl.wrapT,
      gl.minFilter,
      gl.magFilter,
      gl.format,
    );
    eachObject(this.game, (o) => {
      const tile = o as unknown as TileInternals;
      if (!(o instanceof Phaser.GameObjects.TileSprite) || tile.displayTexture !== tex) return;
      tile.dirty = true;
      tile.updateTileTexture();
    });
    t.on = on;
    if (!on) t.img = null; // 退回普通画质就把高清图放掉，省内存
    this.graceUntil = performance.now() + 1000;
  }

  /** 暂停面板的开关：自动 → 开 → 关 → 自动 */
  cyclePref(): GfxPref {
    const next: GfxPref = this.pref === 'auto' ? 'high' : this.pref === 'high' ? 'normal' : 'auto';
    this.pref = next;
    write(PREF_KEY, next === 'auto' ? null : next);
    if (next === 'high') {
      this.setTier('high');
      this.startWindow('guard');
    } else if (next === 'normal') {
      this.phase = 'off';
      this.setTier('normal');
    } else {
      // 回到自动：清掉记住的结论，按当前画质重新测
      write(verdictKey(this.gameId), null);
      this.setTier('normal');
      if (this.eligible()) {
        this.graceUntil = performance.now() + PROBE_DELAY_MS;
        this.startWindow('probe');
      } else this.phase = 'off';
    }
    return next;
  }

  state() {
    return {
      pref: this.pref,
      tier: this.tier,
      phase: this.phase,
      scale: this.surface.k,
      target: this.target,
      reason: this.reason,
      canvas: [realWidth.get!.call(this.surface.canvas), realHeight.get!.call(this.surface.canvas)],
      textures: this.textures.map(
        (t) => `${t.key}:${t.on ? 'hd' : t.img ? 'ready' : t.failed ? 'failed' : '-'}`,
      ),
    };
  }
}

/** 试建一个 WebGL 上下文（马上释放）。Phaser 的设备检测要等游戏建好才能读 */
export function webglAvailable() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

/**
 * startGame 在建 Phaser.Game 之前调：返回要交给 Phaser 的画布。
 * hd：贴图键 → 2 倍图地址（ui 图集 kit 自己会加）。
 */
export function prepareHd(gameId: string, hd: Record<string, string>) {
  checkCrash(gameId);
  prefFromUrl();
  const surface = makeSurface();
  return {
    canvas: surface.canvas,
    attach(game: Phaser.Game) {
      current = new HdController(game, surface, gameId, hd);
      (window as unknown as { __hd?: unknown }).__hd = current;
    },
  };
}

/** 当前画布倍数（烘焙要按它决定贴图够不够清楚） */
export function renderScale() {
  return current?.surface.k ?? 1;
}

/** 这款游戏有没有高画质档（暂停面板据此显示开关） */
export function hdAvailable() {
  return !!current && current.reason !== 'no-webgl';
}

export function hdPref(): GfxPref {
  return current?.pref ?? getPref();
}

export function cycleHdPref(): GfxPref {
  return current ? current.cyclePref() : getPref();
}
