// 安卓 App（Google Play 上的 TWA 套壳）识别。
//
// App 打开的起始网址是 https://sunqq.app/?app=android；从 App 里点开的深链接没有这个参数，但
// document.referrer 是 android-app://app.sunqq/。识别到后记在 sessionStorage（不用 localStorage：
// TWA 和手机上的 Chrome 共用存储，记在 localStorage 会让用户以后在浏览器里也被当成 App）。
//
// App 内隐藏竞猜类游戏（Prediction），避免 Google Play 按赌博类内容审核：
// - <html data-app="android">：layout 里的内联脚本在页面渲染前就设上，globals.css 据此把指向竞猜游戏的
//   链接和标了 data-wager 的元素藏起来（首屏不会闪一下）；
// - useInApp()（lib/use-in-app.ts）：组件里过滤列表用（首帧和服务端一样是 false，挂载后才变 true，不会有 hydration 不一致）；
// - AppShellGuard：竞猜游戏页在 App 里直接跳回首页。
import { allGames, type GameDefinition } from "@/data/games";

export const APP_PACKAGE = "app.sunqq";
const KEY = "sunqq:app";

/** 在页面渲染前执行的内联脚本（字符串），放在 <head> 里。 */
export const APP_SHELL_SCRIPT = `(function(){try{var s=sessionStorage,k=${JSON.stringify(KEY)},q=new URLSearchParams(location.search).get("app");if(q==="android"||document.referrer.indexOf("android-app://${APP_PACKAGE}")===0)s.setItem(k,"android");if(s.getItem(k)==="android")document.documentElement.setAttribute("data-app","android")}catch(e){}})()`;

export const isWager = (g: Pick<GameDefinition, "category">) => g.category === "Prediction";

/** App 里不展示的游戏 slug（竞猜类）。 */
export const APP_HIDDEN_SLUGS = allGames.filter(isWager).map((g) => g.slug);

/** 在 App 里去掉竞猜类，网页上原样返回。 */
export function forShell<T extends Pick<GameDefinition, "category">>(list: T[], inApp: boolean): T[] {
  return inApp ? list.filter((g) => !isWager(g)) : list;
}

/** globals 之外额外注入的 CSS：藏起指向竞猜游戏的链接（首页、详情页推荐、搜索、轮播等都靠它兜底）。 */
export const APP_SHELL_CSS = [
  `html[data-app="android"] [data-wager]`,
  ...APP_HIDDEN_SLUGS.flatMap((s) => [`html[data-app="android"] a[href$="/game/${s}"]`, `html[data-app="android"] a[href*="/game/${s}?"]`]),
].join(",") + "{display:none!important}";
