/** 高画质档（hd.ts）里不碰画面的判断：哪些设备准许自动开、什么样的帧率算撑不住。 */

export interface DeviceInfo {
  ua: string;
  /** WebGL 报的显卡名；浏览器不给就是空串 */
  gpu: string;
  /** navigator.deviceMemory（GB，最多报 8；苹果和 Firefox 不给） */
  memory?: number;
  touchPoints: number;
  screenW: number;
  screenH: number;
}

/** 旗舰安卓显卡：骁龙 8 系（2022 年起）、天玑 9 系、三星 Exynos 旗舰。中端型号（Adreno 6xx/71x/72x、Mali-G6xx…）不在内 */
const ANDROID_GPU =
  /Adreno[^\d]*(73\d|74\d|75\d|8[2-4]\d)\b|(Mali|Immortalis)-G(710|715|720|725|925)\b|Xclipse 9[4-9]0\b/i;
/** 独立显卡和苹果 M 系芯片；核显、软件渲染不在内 */
const DESKTOP_GPU = /Apple M\d|\b(RTX|GTX)\b|Radeon (RX|Pro)/i;
/**
 * iPhone 不报型号，只能看屏幕尺寸。这些尺寸只有 14 Pro 及以后的机型用。
 * 390×844（12、13、14 共用）分不出来，按较老的 12 对待，不自动开。
 */
const IPHONE_SCREENS = new Set(['393x852', '402x874', '420x912', '430x932', '440x956']);

/** 能确认是高端机才返回 true。认不出来的一律 false：宁可少开，不让普通手机卡住或发烫 */
export function isKnownHighEnd(d: DeviceInfo): boolean {
  if (/iPhone/.test(d.ua)) {
    const w = Math.min(d.screenW, d.screenH);
    const h = Math.max(d.screenW, d.screenH);
    return IPHONE_SCREENS.has(`${w}x${h}`);
  }
  if (/Android/.test(d.ua)) return (d.memory ?? 0) >= 8 && ANDROID_GPU.test(d.gpu);
  // iPad 会自称 Mac，但有触摸屏；其他带触摸的未知设备也不开
  if (/iPad|Mobile/.test(d.ua) || (/Macintosh/.test(d.ua) && d.touchPoints > 1)) return false;
  return (d.memory ?? 8) >= 8 && DESKTOP_GPU.test(d.gpu);
}

/** 严重卡顿：最近至少 1 秒平均每帧超过 45ms（低于约 22 帧）。只有一两帧特别长（切后台、弹窗）不算 */
export function isSevere(recent: readonly number[]): boolean {
  const sum = recent.reduce((a, b) => a + b, 0);
  return recent.length >= 3 && sum >= 1000 && sum / recent.length > 45;
}
