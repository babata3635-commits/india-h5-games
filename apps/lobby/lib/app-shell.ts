// 安卓 App（Google Play 上的 TWA 套壳）识别。
//
// App 打开的起始网址是 https://sunqq.app/?app=android；从 App 里点开的深链接没有这个参数，但
// document.referrer 是 android-app://app.sunqq/。识别到后记在 sessionStorage（不用 localStorage：
// TWA 和手机上的 Chrome 共用存储，记在 localStorage 会让用户以后在浏览器里也被当成 App）。
//
// <html data-app="android">：layout 里的内联脚本在页面渲染前就设上；组件里用 useInApp()（lib/use-in-app.ts）。

export const APP_PACKAGE = "app.sunqq";
const KEY = "sunqq:app";

/** 在页面渲染前执行的内联脚本（字符串），放在 <head> 里。 */
export const APP_SHELL_SCRIPT = `(function(){try{var s=sessionStorage,k=${JSON.stringify(KEY)},q=new URLSearchParams(location.search).get("app");if(q==="android"||document.referrer.indexOf("android-app://${APP_PACKAGE}")===0)s.setItem(k,"android");if(s.getItem(k)==="android")document.documentElement.setAttribute("data-app","android")}catch(e){}})()`;
