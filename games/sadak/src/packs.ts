/**
 * 不进首次加载的素材（Sadak 是投流游戏，要秒开）：
 * - x：第 2–5 章的道具、陷阱、小怪、Boss（图集 sadakx，约 120KB）。进第一局后在后台悄悄下。
 * - p2：第 51 关起的新画风（图集 sadak2 + 四张远景，约 270KB）。打到第 PREFETCH_FROM 关起（或存档已经过了）在后台下。
 *
 * 开局时这一关要的包还没下完，就显示“加载中”等它（GameScene.waitPacks），不会卡死；
 * 下载失败（断网）就用首包里的图顶上（frameOf 会退回），游戏照样能玩，过 RETRY_MS 再试。
 * 用常驻的空场景下载：普通场景的加载器在切场景时会被清掉。参照 games/jet/src/space.ts。
 */
import Phaser from 'phaser';
import xImage from '../assets/x/sadakx.webp?url';
import xAtlas from '../assets/x/sadakx.json?url';
import p2Image from '../assets/p2/sadak2.webp?url';
import p2Atlas from '../assets/p2/sadak2.json?url';

const p2Bgs = import.meta.glob<string>('../assets/p2/bg_*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

export type PackId = 'x' | 'p2';
interface Pack {
  atlas: string;
  image: string;
  json: string;
  images: [string, string][];
}
export const PACKS: Record<PackId, Pack> = {
  x: { atlas: 'sadakx', image: xImage, json: xAtlas, images: [] },
  p2: {
    atlas: 'sadak2',
    image: p2Image,
    json: p2Atlas,
    images: Object.entries(p2Bgs).map(([p, u]) => [p.split('/').pop()!.replace('.webp', ''), u]),
  },
};
/** 图集查找顺序（frameOf 用）。 */
export const ATLASES = ['sadak', 'sadakx', 'sadak2'] as const;

const LOADER = 'SadakPackLoader';
const RETRY_MS = 30_000;
const state: Record<PackId, 'idle' | 'loading' | 'failed'> = { x: 'idle', p2: 'idle' };
const failedAt: Record<PackId, number> = { x: 0, p2: 0 };
const waiters: Record<PackId, (() => void)[]> = { x: [], p2: [] };

export function packReady(game: Phaser.Game, id: PackId) {
  const p = PACKS[id];
  return game.textures.exists(p.atlas) && p.images.every(([k]) => game.textures.exists(k));
}
/** 下过但失败了（这一局用首包的图顶上）。 */
export function packFailed(id: PackId) {
  return state[id] === 'failed';
}

/** 开始（或接着）下载；done 在下完或失败时调用（已经好了就马上调）。 */
export function loadPack(game: Phaser.Game, id: PackId, done?: () => void) {
  if (packReady(game, id)) return done?.();
  if (state[id] === 'failed' && Date.now() - failedAt[id] < RETRY_MS) return done?.();
  if (done) waiters[id].push(done);
  if (state[id] === 'loading') return;
  state[id] = 'loading';
  if (!game.scene.getScene(LOADER)) game.scene.add(LOADER, {}, true);
  const go = (s: Phaser.Scene) => {
    const p = PACKS[id];
    if (!s.textures.exists(p.atlas)) s.load.atlas(p.atlas, p.image, p.json);
    for (const [k, u] of p.images) if (!s.textures.exists(k)) s.load.image(k, u);
    const onDone = () => {
      // 同一个加载器可能一次下两个包：另一个包先完事时这个可能还在下
      if (!packReady(game, id) && s.load.isLoading()) return;
      s.load.off(Phaser.Loader.Events.COMPLETE, onDone);
      finish(game, id);
    };
    s.load.on(Phaser.Loader.Events.COMPLETE, onDone);
    if (!s.load.isLoading()) s.load.start();
  };
  // 在场景更新途中（比如 delayedCall 里）加场景，Phaser 会排到下一帧、add 返回 null，所以等它真的在跑了再下
  const tryGo = (left: number) => {
    const s = game.scene.getScene(LOADER);
    if (s?.sys.isActive()) return go(s);
    if (left <= 0) return finish(game, id);
    game.events.once(Phaser.Core.Events.POST_STEP, () => tryGo(left - 1));
  };
  tryGo(120);
}

function finish(game: Phaser.Game, id: PackId) {
  if (!packReady(game, id)) {
    state[id] = 'failed';
    failedAt[id] = Date.now();
  } else state[id] = 'idle';
  for (const w of waiters[id].splice(0)) w();
}
