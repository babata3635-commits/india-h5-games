import Phaser from 'phaser';
import { Sfx } from './audio';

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
}

const fontUrls = import.meta.glob<string>('../../../content/art/fonts/*.woff2', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** 加载内容组的字体（OFL）。最多等 2.5 秒，超时就用系统字体继续。 */
async function loadFonts() {
  if (typeof FontFace === 'undefined') return;
  const want: Array<[string, string, string]> = [
    ['Sun Mark', 'SunMark', '100 900'], // ☀ → 阳光货币符号
    ['Baloo 2', 'Baloo2-Variable', '400 800'],
    ['Noto Sans', 'NotoSans-Variable.latin', '400 700'],
    ['Noto Sans Devanagari', 'NotoSansDevanagari-Variable', '400 700'],
  ];
  const jobs = want.map(async ([family, file, weight]) => {
    const url = Object.entries(fontUrls).find(([p]) => p.includes(file))?.[1];
    if (!url) return;
    const face = new FontFace(family, `url(${url}) format("woff2")`, { weight });
    document.fonts.add(await face.load());
  });
  await Promise.race([Promise.allSettled(jobs), new Promise((r) => window.setTimeout(r, 2500))]);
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

export async function startGame(def: GameDef) {
  await loadFonts();
  const size = designSize(def);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: def.backgroundColor,
    width: size.width,
    height: size.height,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    render: { antialias: true, powerPreference: 'high-performance' },
    input: { activePointers: 2 },
    scene: def.scenes,
  });
  Sfx.attach(game);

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
