// 游戏 iframe 的地址，以及"抢跑"脚本：页面 HTML 一到就开始加载游戏，不等大厅自己的脚本下载、运行完
// （以前要等大厅脚本跑起来才设 iframe 地址，中低端手机上白等约 2 秒）。
// 抢跑脚本直接写在 iframe 后面，浏览器解析到就执行；大厅脚本跑起来后由 SunGameFrame 接手：
// 地址一样就不重设（重设会让游戏重新加载），并把这段时间游戏发来的消息（init 等）补交给 SunHost。

import type { Lang } from "@/lib/i18n";

/** 抢跑脚本留在 window 上的交接信息 */
export type EarlyFrame = {
  frame: HTMLIFrameElement;
  url: string;
  /** 大厅接手前游戏发来的 khelo24:* 消息 */
  q: unknown[];
  /** iframe 的 load 事件是否已经触发（React 接管前触发的话 onLoad 收不到） */
  loaded: boolean;
  off: () => void;
};
/** 点广告进来的新玩家跳过菜单直接开打的游戏（游戏包里要支持 auto=1，见 games/_kit/src/autostart.ts） */
const AUTO_START = ["/games/jet/", "/games/kancha/"];
/** 真实投放的点击：Meta 自动带 utm_id；其他平台看 utm_medium（paid、paid_social、cpc）。抢跑脚本里有同样的判断 */
const isAdClick = (q: URLSearchParams) => !!q.get("utm_id") || /^(paid|cpc)/i.test(q.get("utm_medium") ?? "");
const canAutoStart = (iframeUrl: string) => AUTO_START.some((p) => iframeUrl.startsWith(p));

const KEY = "__k24early";

/** 游戏 iframe 的完整地址。抢跑脚本里有一份同样的逻辑（纯 JS），改这里要同步改 earlyFrameScript。 */
export function gameFrameUrl(iframeUrl: string, origin: string, lang: Lang, search: string): URL {
  const url = new URL(iframeUrl, origin);
  url.searchParams.set("host", origin);
  url.searchParams.set("lang", lang);
  // 好友的邀请链接 /game/<slug>?room=XXXXXX：房间码交给游戏，游戏直接进房间
  const room = new URLSearchParams(search).get("room");
  if (room && /^[A-Za-z0-9]{6}$/.test(room)) url.searchParams.set("room", room.toUpperCase());
  if (canAutoStart(iframeUrl) && isAdClick(new URLSearchParams(search))) url.searchParams.set("auto", "1");
  return url;
}

/**
 * 紧跟在游戏 iframe 后面的内联脚本。语言的算法和 I18nProvider 一样：/hi 开头固定印地语，否则用上次选的，没选过是默认的 Hinglish（hl）。
 * 万一和大厅算出来的地址不一样，SunGameFrame 会按自己的地址重新加载，只是慢一点，不会出错。
 */
export function earlyFrameScript(iframeUrl: string): string {
  return `(function(){try{var s=document.currentScript,f=s&&s.previousElementSibling;if(!f||f.tagName!=="IFRAME"||f.getAttribute("src"))return;var o=location.origin,u=new URL(${JSON.stringify(iframeUrl)},o),p=location.pathname,l="hl";if(p==="/hi"||p.indexOf("/hi/")===0)l="hi";else{try{var v=localStorage.getItem("k24_lang");if(v==="hi"||v==="en")l=v}catch(e){}}u.searchParams.set("host",o);u.searchParams.set("lang",l);var g=new URLSearchParams(location.search),r=g.get("room");if(r&&/^[A-Za-z0-9]{6}$/.test(r))u.searchParams.set("room",r.toUpperCase());${canAutoStart(iframeUrl) ? `if(g.get("utm_id")||/^(paid|cpc)/i.test(g.get("utm_medium")||""))u.searchParams.set("auto","1");` : ""}var q=[],on=function(e){var d=e.data;if(e.source===f.contentWindow&&e.origin===u.origin&&d&&typeof d.type==="string"&&d.type.indexOf("khelo24:")===0&&q.length<50)q.push(d)};window.addEventListener("message",on);var st={frame:f,url:u.toString(),q:q,loaded:false,off:function(){window.removeEventListener("message",on)}};f.addEventListener("load",function(){st.loaded=true},{once:true});window.${KEY}=st;f.src=st.url}catch(e){}})();`;
}

/**
 * 大厅接手：取走抢跑脚本留下的信息（只能取一次）。这个 iframe 确实已经在加载同一个地址才返回，
 * 否则返回 null，调用方照常自己设地址。
 */
export function takeEarlyFrame(iframe: HTMLIFrameElement, url: string): EarlyFrame | null {
  const w = window as unknown as { [KEY]?: EarlyFrame };
  const st = w[KEY];
  if (!st) return null;
  delete w[KEY];
  st.off();
  return st.frame === iframe && st.url === url && iframe.getAttribute("src") === url ? st : null;
}
