// "安装到桌面"：浏览器安装弹窗的事件、当前环境判断、提示条的隐藏时间。

export type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
export type InstallEnv = "ios" | "android" | "inapp-ios" | "inapp-android";

/** 放在 <head> 里：beforeinstallprompt 可能在页面脚本加载完之前就触发，先存下来，Providers 再取。 */
export const INSTALL_CAPTURE_SCRIPT = `window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__sunqqInstall=e})`;
type W = Window & { __sunqqInstall?: InstallPromptEvent | null };
export const takeInstallPrompt = (): InstallPromptEvent | null => {
  const e = (window as W).__sunqqInstall ?? null;
  (window as W).__sunqqInstall = null; // 一个事件只能弹一次
  return e;
};

/** 按 UA 选安装步骤。Facebook、Instagram 等 App 内置浏览器装不了，要先换到系统浏览器。 */
export function installEnv(ua: string, touchPoints = 0): InstallEnv {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
  const inApp = /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|musical_ly|BytedanceWebview|Snapchat|; wv\)/.test(ua);
  return `${inApp ? "inapp-" : ""}${ios ? "ios" : "android"}` as InstallEnv;
}

/** 已经从桌面图标打开。 */
export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const KEY = "sunqq:install-hide-until";
export const installHidden = () => {
  try { return Number(localStorage.getItem(KEY) || 0) > Date.now(); } catch { return false; }
};
/** 点 ×：当天（玩家手机时间的午夜前）不再出现。 */
export const endOfToday = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
/** 装好了：一年内不再出现。 */
export const inOneYear = () => Date.now() + 365 * 86_400_000;
export const hideInstallUntil = (at: number) => {
  try { localStorage.setItem(KEY, String(at)); } catch { /* 无痕模式：只在这次隐藏 */ }
};
