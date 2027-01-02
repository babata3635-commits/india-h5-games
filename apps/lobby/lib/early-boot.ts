// 游戏页的抢跑脚本（二）：页面 HTML 一到，就把游戏开局前必须等的几趟后台请求先发出去——
// 游客登录（已有 token 就跳过），然后同时取余额、价格、看广告换道具的设置、开一局统计。
// 以前这些要等大厅自己的脚本下载、运行完才开始，而且是"登录 → 再取其余"两趟接着来；网络慢的手机上
// 每趟一秒上下，游戏菜单就得多等两三秒。现在它们和游戏下载同时进行，大厅脚本跑起来后由钱包
// （packages/sun-sdk 的 HttpWallet，early 选项）直接用结果；任何一步失败或对不上就照常自己请求。
//
// 存储键和请求格式要和 lib/server-wallet.ts、HttpWallet 保持一致（k24_device_id、k24_sun_token、
// POST /v1/auth/guest {deviceId}）。脚本只在直接打开游戏页时执行（站内跳转时 React 不执行内联脚本）。
import type { EarlyRequests } from "@khelo/sun-sdk";

const API = (process.env.NEXT_PUBLIC_SUN_API ?? "").replace(/\/$/, "");
const KEY = "__k24boot";

export function earlyBootScript(gameId: string): string {
  if (!API || !/^[\w-]{1,40}$/.test(gameId)) return "";
  const g = JSON.stringify(gameId);
  return `(function(){try{var W=window,L=localStorage,A=${JSON.stringify(`${API}/v1`)},G=${g};
var ok=function(t){var p=(t||"").split(".");return (p[0]==="v1"&&p.length===4)||(p[0]==="v2"&&p.length===5)};
var J=function(r){return r.ok?r.json():null},N=function(){return null};
var tok=L.getItem("k24_sun_token"),T;
if(ok(tok))T=Promise.resolve(tok);else{var d=L.getItem("k24_device_id");if(!d){d=crypto.randomUUID();L.setItem("k24_device_id",d)}
T=fetch(A+"/auth/guest",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({deviceId:d})}).then(J).then(function(r){if(!r||!ok(r.token))return null;try{if(!L.getItem("k24_sun_token"))L.setItem("k24_sun_token",r.token)}catch(e){}return r.token}).catch(N)}
var R=function(m,p,b){return T.then(function(t){if(!t)return null;return fetch(A+p,{method:m,headers:{"content-type":"application/json",authorization:"Bearer "+t},body:b}).then(J)}).catch(N)};
var S=JSON.stringify({gameId:G}),o={token:T,at:Date.now(),fresh:!ok(tok),responses:{}};
o.responses["GET /wallet"]=R("GET","/wallet");
o.responses["GET /prices?gameId="+encodeURIComponent(G)]=R("GET","/prices?gameId="+encodeURIComponent(G));
o.responses["GET /item-ads?gameId="+encodeURIComponent(G)]=R("GET","/item-ads?gameId="+encodeURIComponent(G));
o.responses["POST /sessions/start "+S]=R("POST","/sessions/start",S);
W.${KEY}=o}catch(e){}})();`;
}

/** 抢跑脚本留下的请求；只给第一个来取的（钱包只建一次）。 */
export function takeEarlyBoot(): EarlyRequests | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as Record<string, EarlyRequests | undefined>;
  const early = w[KEY];
  delete w[KEY];
  return early && typeof early.at === "number" && typeof early.responses === "object" ? early : undefined;
}
