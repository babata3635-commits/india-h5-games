// <head> 里的抢跑脚本：页面 HTML 一到就去拿后台公开配置（/v1/promo），拿到后马上加载 Meta 像素并发 PageView，
// 不等大厅自己的脚本下载、运行完（中低端手机上那要一两秒；广告点进来的人这段时间走掉的话，Meta 连 PageView 都收不到）。
//
// 和 lib/track.ts 的分工：这里只做 loadMeta() 同样的初始化 + 这一页的 PageView，并在 window.__k24pv 记下已经发过的路径；
// track.ts 发现 fbq 已经在了就不再初始化，trackPage 看到 __k24pv 是同一页就不重复发。其余事件（ViewContent 等）、
// Google、TikTok 仍由 track.ts 发。
// 拿到的配置放在 window.__k24promo（Promise），lib/promo.ts 的 loadPromo 直接用，不再请求第二次。
const API = (process.env.NEXT_PUBLIC_SUN_API ?? "").replace(/\/$/, "");

export const EARLY_PROMO_SCRIPT = !API
  ? ""
  : `(function(){try{var W=window;W.__k24promo=fetch(${JSON.stringify(`${API}/v1/promo`)}).then(function(r){return r.ok?r.json():null}).catch(function(){return null});W.__k24promo.then(function(p){try{var t=p&&p.tracking;if(!t||!t.enabled||!/^\\d{6,20}$/.test(t.metaPixelId||"")||W.fbq)return;var n=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};n.push=n;n.loaded=true;n.version="2.0";n.queue=[];W.fbq=n;W._fbq=W._fbq||n;var s=document.createElement("script");s.async=true;s.src="https://connect.facebook.net/en_US/fbevents.js";document.head.appendChild(s);n("set","autoConfig",false,t.metaPixelId);n("init",t.metaPixelId);n("track","PageView");W.__k24pv=location.pathname}catch(e){}})}catch(e){}})();`;
