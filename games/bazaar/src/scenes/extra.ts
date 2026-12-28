/**
 * 不进首次加载的素材：
 * - foes：小怪、第一章 Boss、陷阱叠加、掉落道具（约 270KB）。第 7 关起才用到，第 4 关起在后台下。
 * - mela：第二章（夜晚庙会，第 51 关起）的 Boss、牌面、两张背景（约 330KB）。第 44 关起在后台下。
 *
 * 开局时还没下完就等它（显示“加载中”）；下载失败就用替身顶上（小怪画成圆点、第二章用第一章的图），照样能玩。
 * 用常驻的空场景下载：普通场景的加载器在切场景时会被清掉。
 */
import Phaser from 'phaser';
import foesImage from '../../assets/foes.webp?url';
import foesJson from '../../assets/foes.json?url';
import melaImage from '../../assets/mela/mela.webp?url';
import melaJson from '../../assets/mela/mela.json?url';
import { CH2_FROM, CH2_PREFETCH } from '../logic/foes';

const melaBgs = import.meta.glob<string>('../../assets/mela/bg_mela_*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

export const FOES = 'foes';
export const MELA = 'mela';
/** 第几关起用到小怪图集。 */
export const FOES_FROM = 7;

type Pack = 'foes' | 'mela';
const LOADER = 'BazaarExtraLoader';
const RETRY_MS = 30_000;
const state: Record<Pack, { s: 'idle' | 'loading' | 'failed'; at: number; wait: (() => void)[] }> =
  {
    foes: { s: 'idle', at: 0, wait: [] },
    mela: { s: 'idle', at: 0, wait: [] },
  };

const MELA_BG = Object.keys(melaBgs).map((p) => p.split('/').pop()!.replace('.webp', ''));

export function ready(game: Phaser.Game, p: Pack) {
  if (p === 'foes') return game.textures.exists(FOES);
  return game.textures.exists(MELA) && MELA_BG.every((k) => game.textures.exists(k));
}

/** 这一关要哪些包。 */
export function packsFor(stage: number, endless: boolean): Pack[] {
  if (endless) return [];
  const out: Pack[] = [];
  if (stage >= FOES_FROM) out.push('foes');
  if (stage >= CH2_FROM) out.push('mela');
  return out;
}

/** 开局时调：该提前下的在后台下（第 1–3 关不下，别和首次加载抢网速）。 */
export function prefetch(game: Phaser.Game, cleared: number) {
  if (cleared + 1 >= FOES_FROM - 3) load(game, 'foes');
  if (cleared + 1 >= CH2_PREFETCH) load(game, 'mela');
}

/** 等这些包下完（或失败）。都好了马上回调。 */
export function need(game: Phaser.Game, packs: Pack[], done: () => void) {
  let left = packs.length;
  if (!left) return done();
  for (const p of packs)
    load(game, p, () => {
      if (--left === 0) done();
    });
}

function load(game: Phaser.Game, p: Pack, done?: () => void) {
  const st = state[p];
  if (ready(game, p)) return done?.();
  if (st.s === 'failed' && Date.now() - st.at < RETRY_MS) return done?.();
  if (done) st.wait.push(done);
  if (st.s === 'loading') return;
  st.s = 'loading';
  const scene = game.scene.getScene(LOADER) ?? game.scene.add(LOADER, {}, true);
  if (!scene) return finish(game, p);
  const go = (s: Phaser.Scene) => {
    if (p === 'foes') {
      if (!s.textures.exists(FOES)) s.load.atlas(FOES, foesImage, foesJson);
    } else {
      if (!s.textures.exists(MELA)) s.load.atlas(MELA, melaImage, melaJson);
      for (const [path, url] of Object.entries(melaBgs)) {
        const key = path.split('/').pop()!.replace('.webp', '');
        if (!s.textures.exists(key)) s.load.image(key, url);
      }
    }
    const onDone = () => {
      s.load.off(Phaser.Loader.Events.COMPLETE, onDone);
      // 两个包可能同一批下完：都查一遍
      for (const q of ['foes', 'mela'] as Pack[]) if (state[q].s === 'loading') finish(game, q);
    };
    s.load.on(Phaser.Loader.Events.COMPLETE, onDone);
    if (!s.load.isLoading()) s.load.start();
  };
  if (scene.sys.isActive()) go(scene);
  else scene.events.once(Phaser.Scenes.Events.CREATE, () => go(scene));
}

function finish(game: Phaser.Game, p: Pack) {
  const st = state[p];
  st.s = ready(game, p) ? 'idle' : 'failed';
  if (st.s === 'failed') st.at = Date.now();
  for (const w of st.wait.splice(0)) w();
}
