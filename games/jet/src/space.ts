/**
 * 第二章（太空）的素材：单独一张图集 jet2 + 两张太空背景 + 两层星空，不进首次加载。
 *
 * - 玩家打到第 44 关起（或存档已经过了 44 关），在后台悄悄下载（约 200KB），不占加载条。
 * - 万一打到第 50 关 / 第 51 关时还没下完，开局前等它下完（显示“加载中”），不会卡死。
 * - 下载失败（网络断了）就用第一章的图顶上（frameOf 会退回），游戏照样能玩。
 *
 * 用常驻的空场景下载：普通场景的加载器在切场景时会被清掉。
 */
import Phaser from 'phaser';
import image from '../assets/space/jet2.webp?url';
import atlasUrl from '../assets/space/jet2.json?url';

const bgs = import.meta.glob<string>('../assets/space/{bg,stars}_*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

export const SPACE = 'jet2';
/** 第几关起开始在后台下第二章的素材。 */
export const PREFETCH_FROM = 44;
const LOADER = 'JetSpaceLoader';
const KEYS = Object.keys(bgs).map((p) => p.split('/').pop()!.replace('.webp', ''));

let state: 'idle' | 'loading' | 'failed' = 'idle';
let failedAt = 0;
/** 失败后多久才再试（期间直接用第一章的图顶上，不再让玩家等）。 */
const RETRY_MS = 30_000;
const waiters: (() => void)[] = [];

export function spaceReady(game: Phaser.Game) {
  return game.textures.exists(SPACE) && KEYS.every((k) => game.textures.exists(k));
}
/** 下过一次但失败了：这一局用第一章的图顶上。 */
export function spaceFailed() {
  return state === 'failed';
}

/** 开始（或接着）下载；done 在下完或失败时调用（已经好了就马上调）。 */
export function loadSpace(game: Phaser.Game, done?: () => void) {
  if (spaceReady(game)) {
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
  const scene = game.scene.getScene(LOADER) ?? game.scene.add(LOADER, {}, true);
  if (!scene) return finish(game);
  const go = (s: Phaser.Scene) => {
    if (!s.textures.exists(SPACE)) s.load.atlas(SPACE, image, atlasUrl);
    for (const [path, url] of Object.entries(bgs)) {
      const key = path.split('/').pop()!.replace('.webp', '');
      if (!s.textures.exists(key)) s.load.image(key, url);
    }
    s.load.once(Phaser.Loader.Events.COMPLETE, () => finish(game));
    if (!s.load.isLoading()) s.load.start();
  };
  if (scene.sys.isActive()) go(scene);
  else scene.events.once(Phaser.Scenes.Events.CREATE, () => go(scene));
}

function finish(game: Phaser.Game) {
  state = spaceReady(game) ? 'idle' : 'failed';
  if (state === 'failed') failedAt = Date.now();
  for (const w of waiters.splice(0)) w();
}
