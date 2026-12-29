/**
 * 第二章（太空）的素材：单独一张图集 jet2 + 两张太空背景 + 两层星空，不进首次加载。
 *
 * - 玩家打到第 44 关起（或存档已经过了 44 关），在后台悄悄下载（约 200KB），不占加载条。
 * - 万一打到第 50 关 / 第 51 关时还没下完，开局前等它下完（显示“加载中”），不会卡死。
 * - 下载失败（网络断了）就用第一章的图顶上（frameOf 会退回），游戏照样能玩。
 */
import image from '../assets/space/jet2.webp?url';
import atlasUrl from '../assets/space/jet2.json?url';
import { byName, makeLazyPack } from './pack';

const bgs = import.meta.glob<string>('../assets/space/{bg,stars}_*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

export const SPACE = 'jet2';
/** 第几关起开始在后台下第二章的素材。 */
export const PREFETCH_FROM = 44;

const pack = makeLazyPack({
  key: SPACE,
  image,
  atlas: atlasUrl,
  images: byName(bgs),
  loader: 'JetSpaceLoader',
});

export const spaceReady = pack.ready;
/** 下过一次但失败了：这一局用第一章的图顶上。 */
export const spaceFailed = pack.failed;
/** 开始（或接着）下载；done 在下完或失败时调用（已经好了就马上调）。 */
export const loadSpace = pack.load;
