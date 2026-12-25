import Phaser from 'phaser';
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
  /** false = 不在 window.top 上听按下/松开（防止大厅里的点击穿进游戏）。默认 true。 */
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

function loadFont(name: keyof typeof FONT_FILES | string): Promise<void> {
  const known = fontJobs.get(name);
  if (known) return known;
  const spec = FONT_FILES[name];
  const url = spec && Object.entries(fontUrls).find(([p]) => p.includes(spec[1]))?.[1];
  const job =
    !spec || !url || typeof FontFace === 'undefined'
      ? Promise.resolve()
      : new FontFace(spec[0], `url(${url}) format("woff2")`, { weight: spec[2] }).load().then(
          (face) => void document.fonts.add(face),
          () => undefined,
        );
  fontJobs.set(name, job);
  return job;
}

/**
 * 加载内容组的字体（OFL）。和引擎启动、资源下载同时进行，不再挡在前面。
 * 印地语字体（84KB）只在界面是印地语时才下载；之后切到印地语时再补。
 */
export function loadFonts(lang = getLang()): Promise<unknown> {
  const names = ['mark', 'display', 'latin', ...(lang === 'hi' ? ['hi'] : [])];
  return Promise.allSettled(names.map(loadFont));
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
    // windowEvents 默认 true：Phaser 会在 window.top（同源的大厅）上听按下/松开，
    // 大厅里的点击会被当成游戏里的点击。游戏可以用 def.windowEvents=false 关掉。
    input: { activePointers: 2, windowEvents: def.windowEvents ?? true },
    scene: def.scenes,
  });
  Sfx.attach(game);
  hd?.attach(game);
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
