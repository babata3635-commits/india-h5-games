import Phaser from 'phaser';
import './nineslice-fix';
import { Sfx } from './audio';
import { enableGraphicsBake } from './bake';
import { fillScreen } from './fill';
import { prepareHd, webglAvailable } from './hd';
import { getLang } from './i18n';
import { SunSDK, initSdk } from './sdk';

export interface GameDef {
  gameId: string;
  title: string;
  /** 竖屏设计分辨率（宽固定，高度随屏幕比例伸长，长屏手机无黑边） */
  portrait: { width: number; height: number };
  /** 横屏设计分辨率；不提供则电脑上也用竖屏画面居中显示 */
  landscape?: { width: number; height: number };
  backgroundColor: string;
  scenes: Phaser.Types.Scenes.SceneType[];
  /** 窗口大小变化时可以安全重开的场景（菜单、结算等） */
  resizable?: string[];
  /** true = 让 Phaser 在 window.top（大厅）上也听按下/松开。默认不听：大厅里的点击会穿进游戏。 */
  windowEvents?: boolean;
  /**
   * 高画质档：贴图键 → 2 倍图地址（见 hd.ts）。给了就在高配手机/高分屏电脑上自动按屏幕真实像素画，
   * 并在进游戏后后台换成 2 倍美术。不给则和以前完全一样。
   */
  hd?: Record<string, string>;
}

const fontUrls = import.meta.glob<string>('../../../content/art/fonts/*.woff2', {
  eager: true,
  query: '?url',
  import: 'default',
});

const FONT_FILES: Record<string, [family: string, file: string, weight: string]> = {
  mark: ['Sun Mark', 'SunMark', '100 900'], // ☀ → 阳光货币符号
  display: ['Baloo 2', 'Baloo2-Variable', '400 800'],
  latin: ['Noto Sans', 'NotoSans-Variable.latin', '400 700'],
  hi: ['Noto Sans Devanagari', 'NotoSansDevanagari-Variable', '400 700'],
};
const fontJobs = new Map<string, Promise<void>>();

const bundled = (file: string) => Object.entries(fontUrls).find(([p]) => p.includes(file))?.[1];

function addFace(
  family: string,
  url: string,
  weight: string,
  unicodeRange?: string,
): Promise<void> {
  return new FontFace(
    family,
    `url(${url}) format("woff2")`,
    unicodeRange ? { weight, unicodeRange } : { weight },
  )
    .load()
    .then((face) => void document.fonts.add(face));
}

/**
 * 大厅自己已经在用 Baloo 2（拆成拉丁、天城文两份放在 /fonts/ 下，见 apps/lobby/app/globals.css）。
 * 游戏嵌在大厅里时直接用那两份：进游戏页时浏览器多半已经下好了，不用再下一份 151KB 的整字体。
 * 两份没覆盖到的三十来个符号（− › ‰ ™ 等）用游戏自带的一小份补上，三份合起来和整字体的字形完全一样。
 * unicodeRange 要和大厅 CSS 里写的一致。不在大厅里（本地开发、单独打开）或任何一份没下到：用自带的整字体。
 */
const LOBBY_BALOO: Record<'latin' | 'deva', [url: string, range: string]> = {
  latin: [
    '/fonts/Baloo2-latin.woff2',
    'U+0020-007E,U+00A0-00FF,U+2013-2014,U+2018-201D,U+2022,U+2026,U+20B9,U+2190-2193',
  ],
  deva: ['/fonts/Baloo2-deva.woff2', 'U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+25CC,U+A8E0-A8FF'],
};
const BALOO_EXTRA_RANGE =
  'U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2007-200B,U+2010,U+2012,U+2015,U+201E,U+2020-2021,U+2030,U+2032-2033,U+2039-203A,U+2044,U+2122,U+2212,U+2215';
const inLobby = () =>
  typeof location !== 'undefined' &&
  /^https?:$/.test(location.protocol) &&
  location.pathname.startsWith('/games/');

let balooFull: Promise<void> | undefined;
/** 自带的整份 Baloo 2（151KB）。只下一次。 */
function loadBalooFull(): Promise<void> {
  const [family, file, weight] = FONT_FILES.display!;
  const url = bundled(file);
  balooFull ??= url ? addFace(family, url, weight).catch(() => undefined) : Promise.resolve();
  return balooFull;
}

function loadBalooPart(part: 'latin' | 'deva'): Promise<void> {
  const [family, , weight] = FONT_FILES.display!;
  const extra = bundled('Baloo2-extra');
  if (!inLobby() || !extra) return loadBalooFull();
  const [url, range] = LOBBY_BALOO[part];
  const jobs = [addFace(family, url, weight, range)];
  if (part === 'latin') jobs.push(addFace(family, extra, weight, BALOO_EXTRA_RANGE));
  return Promise.all(jobs).then(
    () => undefined,
    () => loadBalooFull(),
  );
}

function loadFont(name: keyof typeof FONT_FILES | string): Promise<void> {
  const known = fontJobs.get(name);
  if (known) return known;
  const spec = FONT_FILES[name];
  const url = spec && bundled(spec[1]);
  let job: Promise<void>;
  if (typeof FontFace === 'undefined') job = Promise.resolve();
  else if (name === 'display') job = loadBalooPart('latin');
  else if (name === 'display-hi') job = loadBalooPart('deva');
  else
    job = !spec || !url ? Promise.resolve() : addFace(spec[0], url, spec[2]).catch(() => undefined);
  fontJobs.set(name, job);
  return job;
}

/**
 * 加载内容组的字体（OFL）。和引擎启动、资源下载同时进行，不再挡在前面。
 * 印地语字体只在界面是印地语时才下载；之后切到印地语时再补。
 */
export function loadFonts(lang = getLang()): Promise<unknown> {
  const names = ['mark', 'display', 'latin', ...(lang === 'hi' ? ['display-hi', 'hi'] : [])];
  // 英语/Hinglish 界面偶尔也会出现天城文（比如印地语的名字）：Baloo 2 的天城文那份（114KB）照样下，
  // 但等菜单出来以后（loadLateFonts），不和开局要用的图抢网速；10 秒兜底，给不走公共加载场景的情况
  if (lang !== 'hi') setTimeout(loadLateFonts, 10_000);
  return Promise.allSettled(names.map(loadFont));
}

/** 菜单出来以后调：把不急用的字体补上（见 loadFonts 里的说明）。印地语界面一开始就全下了，这里什么都不做。 */
export function loadLateFonts() {
  void loadFont('display-hi');
}

let fontsReady: Promise<unknown> = Promise.resolve();
/** Boot 场景进菜单前等它（最多 2.5 秒，超时就用系统字体继续）。 */
export function whenFontsReady(maxMs = 2500) {
  return Promise.race([fontsReady, new Promise((r) => window.setTimeout(r, maxMs))]);
}

export function designSize(def: GameDef) {
  const { innerWidth: w, innerHeight: h } = window;
  const clamp = (v: number, min: number, max: number) =>
    Math.round(Math.min(max, Math.max(min, v)));
  if (h >= w || !def.landscape) {
    const base = def.portrait;
    return {
      width: base.width,
      height: clamp((base.width * h) / w, base.height, base.height * 1.3),
    };
  }
  const base = def.landscape;
  return {
    width: clamp((base.height * w) / h, base.width * 0.8, base.width * 1.35),
    height: base.height,
  };
}

/**
 * 玩家退出游戏（大厅移除 iframe）时马上释放显存和解码后的声音。
 * 不主动释放的话浏览器要过很久才回收，连着玩几款内存会一直往上涨，小内存手机可能闪退。
 * 不销毁场景：场景的 shutdown 里有结算逻辑，不该在离开页面时触发。
 */
function releaseOnLeave(game: Phaser.Game) {
  window.addEventListener('pagehide', (e) => {
    if (e.persisted) return; // 页面进了浏览器的后退缓存，回来还要接着玩
    game.loop.stop();
    // Phaser 在 window.top（大厅）上挂了鼠标和触摸监听，不摘掉的话整个游戏会被大厅一直引用，永远回收不了
    game.input.mouse?.stopListeners();
    game.input.touch?.stopListeners();
    const { sound, renderer } = game;
    if (sound instanceof Phaser.Sound.WebAudioSoundManager && sound.context.state !== 'closed') {
      void sound.context.close().catch(() => undefined);
    }
    game.cache.audio.entries.clear();
    if (renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) {
      renderer.gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    game.canvas.width = game.canvas.height = 1;
  });
}

/**
 * 手指 / 鼠标在画布外面松开（画布两侧的留边）也要算松手，不然拖着的东西会粘在手上。
 * 只听游戏自己这个窗口、只管松开：大厅（window.top）里的点击不归游戏管。
 * 触屏不受影响：一次触摸的事件始终发给按下时的那个元素（画布）。
 */
function releaseOutsideCanvas(game: Phaser.Game) {
  game.events.once(Phaser.Core.Events.READY, () => {
    const { mouse, touch } = game.input;
    const on = (type: string, fn?: unknown) => {
      if (typeof fn === 'function') window.addEventListener(type, fn as EventListener);
    };
    on('mouseup', mouse?.onMouseUpWindow);
    on('touchend', touch?.onTouchEndWindow);
    on('touchcancel', touch?.onTouchCancelWindow);
  });
}

export async function startGame(def: GameDef) {
  // 字体和 SDK 初始化都要走网络：一开始就发出去，和引擎启动、资源加载并行，
  // Boot 场景结束时一起等（见 scenes.ts）。以前是 字体 → 资源 → SDK 依次等。
  fontsReady = loadFonts();
  void initSdk(def.gameId);
  SunSDK.onLang((l) => void loadFonts(l));
  const size = designSize(def);
  // 自带画布时 Phaser 要明确的渲染器类型；没有 WebGL 的设备不做高画质，照旧让 Phaser 自己选
  const hd = def.hd && webglAvailable() ? prepareHd(def.gameId, def.hd) : null;
  const game = new Phaser.Game({
    type: hd ? Phaser.WEBGL : Phaser.AUTO,
    parent: 'game',
    ...(hd ? { canvas: hd.canvas } : {}),
    backgroundColor: def.backgroundColor,
    width: size.width,
    height: size.height,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    render: { antialias: true, powerPreference: 'high-performance' },
    // Phaser 默认给「对象特效」（preFX：发光、模糊…）预留二十多块画布大小的显存，每款游戏约 80MB。
    // 我们没有任何地方用 preFX，关掉不影响画面。镜头特效（postFX，见 fx2 的 loseFx）还要用，不能关。
    disablePreFX: true,
    // Phaser 自带的 windowEvents 会在 window.top（同源的大厅）上听按下/松开：大厅里任何弹窗、
    // 按钮上的点击都会被当成游戏里同一位置的点击（点弹窗的「关闭」等于点了底下的「开始」）。
    // 所以默认不开，松手改由 releaseOutsideCanvas 只在游戏自己的窗口里听。def.windowEvents=true 可改回去。
    input: { activePointers: 2, windowEvents: def.windowEvents === true },
    scene: def.scenes,
  });
  Sfx.attach(game);
  hd?.attach(game);
  if (def.windowEvents !== true) releaseOutsideCanvas(game);
  releaseOnLeave(game);
  enableGraphicsBake(game);
  fillScreen(game);

  let timer = 0;
  window.addEventListener('resize', () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      const next = designSize(def);
      const cur = game.scale.gameSize;
      if (next.width === cur.width && next.height === cur.height) return;
      for (const key of def.resizable ?? []) {
        if (game.scene.isActive(key)) {
          const scene = game.scene.getScene(key);
          game.scale.getParentBounds(); // 卡顿时 Phaser 还没量到新的屏幕大小，先量一次，免得按旧大小缩放
          game.scale.setGameSize(next.width, next.height);
          scene.scene.restart(scene.scene.settings.data);
          return;
        }
      }
    }, 200);
  });

  // 方便在控制台和自动化测试里调试
  (window as unknown as { __game?: Phaser.Game }).__game = game;
  return game;
}
