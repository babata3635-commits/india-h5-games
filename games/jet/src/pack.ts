/**
 * 不进首次加载的一包素材（一张图集 + 几张背景）：在后台下载，要用时还没下完就等一下。
 *
 * - 下载失败（网络断了）不卡死：调用方用别的图顶上，30 秒后再试。
 * - 用常驻的空场景下载：普通场景的加载器在切场景时会被清掉。
 */
import Phaser from 'phaser';

export interface LazyPack {
  /** 这一包的图都在了。 */
  ready(game: Phaser.Game): boolean;
  /** 下过一次但失败了：这一局用别的图顶上。 */
  failed(): boolean;
  /** 开始（或接着）下载；done 在下完或失败时调用（已经好了就马上调）。 */
  load(game: Phaser.Game, done?: () => void): void;
}

/** 失败后多久才再试（期间直接用别的图顶上，不再让玩家等）。 */
const RETRY_MS = 30_000;

export function makeLazyPack(o: {
  /** 图集的 key */
  key: string;
  image: string;
  atlas: string;
  /** 单张图：key → 地址 */
  images: Record<string, string>;
  /** 用来下载的常驻场景的 key（每包一个） */
  loader: string;
}): LazyPack {
  const keys = Object.keys(o.images);
  let state: 'idle' | 'loading' | 'failed' = 'idle';
  let failedAt = 0;
  const waiters: (() => void)[] = [];

  const ready = (game: Phaser.Game) =>
    game.textures.exists(o.key) && keys.every((k) => game.textures.exists(k));

  const finish = (game: Phaser.Game) => {
    state = ready(game) ? 'idle' : 'failed';
    if (state === 'failed') failedAt = Date.now();
    for (const w of waiters.splice(0)) w();
  };

  const load = (game: Phaser.Game, done?: () => void) => {
    if (ready(game)) {
      done?.();
      return;
    }
    if (state === 'failed' && Date.now() - failedAt < RETRY_MS) {
      done?.();
      return;
    }
    if (done) waiters.push(done);
    if (state === 'loading') return;
    state = 'loading';
    const scene = game.scene.getScene(o.loader) ?? game.scene.add(o.loader, {}, true);
    if (!scene) return finish(game);
    const go = (s: Phaser.Scene) => {
      if (!s.textures.exists(o.key)) s.load.atlas(o.key, o.image, o.atlas);
      for (const [key, url] of Object.entries(o.images))
        if (!s.textures.exists(key)) s.load.image(key, url);
      s.load.once(Phaser.Loader.Events.COMPLETE, () => finish(game));
      if (!s.load.isLoading()) s.load.start();
    };
    if (scene.sys.isActive()) go(scene);
    else scene.events.once(Phaser.Scenes.Events.CREATE, () => go(scene));
  };

  return { ready, failed: () => state === 'failed', load };
}

/** `../assets/x/bg_1.webp` → `bg_1` */
export function byName(urls: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(urls).map(([p, u]) => [p.split('/').pop()!.replace('.webp', ''), u]),
  );
}
