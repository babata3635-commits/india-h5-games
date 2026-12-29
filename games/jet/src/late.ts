/**
 * 头两关用不到的第一章素材：后面的四个小 Boss、第 3 关以后才出的五种敌机、傍晚和夜晚两张天空。
 * 单独一张图集 jet1b + 两张背景（约 100KB），不进首次加载：从广告点进来的新玩家，到菜单、打第一关都用不到它们。
 *
 * - 菜单一出来就在后台下，正常情况下玩家还没点开始就下完了。
 * - 第 3 关起（和无尽、好友对战）开局前要是还没下完，先等它下完（显示“加载中”），不会卡死。
 * - 下载失败（网络断了）就用首包里的图顶上（GameScene 的 FALLBACK），游戏照样能玩，30 秒后再试。
 */
import image from '../assets/late/jet1b.webp?url';
import atlasUrl from '../assets/late/jet1b.json?url';
import { byName, makeLazyPack } from './pack';

const bgs = import.meta.glob<string>('../assets/late/bg_*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

export const LATE = 'jet1b';

const pack = makeLazyPack({
  key: LATE,
  image,
  atlas: atlasUrl,
  images: byName(bgs),
  loader: 'JetLateLoader',
});

export const lateReady = pack.ready;
export const lateFailed = pack.failed;
export const loadLate = pack.load;
