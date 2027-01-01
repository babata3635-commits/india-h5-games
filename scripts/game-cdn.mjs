/**
 * 游戏文件走另一条线路（CDN）。说明见 docs/integration/game-cdn.md。
 *
 * 只换程序、图片、声音这些带哈希名的文件；游戏的 index.html 仍在大厅自己的域名下，
 * 所以存档、和大厅的通信、广告链接、像素都不变。
 * 游戏里的图片、声音按"程序文件所在的地址"去找（Vite base './'），所以入口程序换了地址，其余文件自动跟着走。
 */

/** 开了 CDN 以后，仍走大厅自己线路的游戏（哪款在 CDN 上有问题就先写进来）。其余全部走 CDN。 */
export const CDN_SKIP = [];

/** 这款游戏走不走 CDN（前提是开了 CDN） */
export const usesCdn = (slug) => !CDN_SKIP.includes(slug);

/** 这么久还没从 CDN 下完任何一个文件，就退回大厅自己的线路 */
export const CDN_TIMEOUT_MS = 10_000;

/**
 * 读构建变量 NEXT_PUBLIC_GAME_CDN，返回 CDN 的源（https://xxx），没开返回 ''。
 * Pages 的预览构建不走 CDN：CDN 是从正式站取文件的，预览里改过的文件正式站上还没有。
 */
export function cdnOrigin(env) {
  const raw = (env.NEXT_PUBLIC_GAME_CDN ?? '').trim();
  if (!raw) return '';
  if (env.CF_PAGES_BRANCH && env.CF_PAGES_BRANCH !== 'main') return '';
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`NEXT_PUBLIC_GAME_CDN is not a URL: ${raw}`);
  }
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username)
    throw new Error(`NEXT_PUBLIC_GAME_CDN must look like https://cdn.example.com, got: ${raw}`);
  return url.origin;
}

const ENTRY = /\s*<script type="module"[^>]*\ssrc="(\.\.?\/[^"]+)"[^>]*><\/script>/g;
const PRELOAD = /\s*<link rel="modulepreload"[^>]*\shref="(\.\.?\/[^"]+)"[^>]*>/g;

/**
 * 改写游戏的 index.html：入口程序和引擎从 CDN 加载。
 * 加载失败，或 CDN 一直没反应，就带上 nocdn=1 重开这个 iframe，全部改走自己的线路；
 * 这次会话里记住，不会每次都先试一遍坏的线路。
 */
export function rewriteIndexForCdn(html, origin, slug) {
  const entries = [...html.matchAll(ENTRY)].map((m) => m[1]);
  const preloads = [...html.matchAll(PRELOAD)].map((m) => m[1]);
  if (entries.length !== 1 || !html.includes('</body>'))
    throw new Error(`[game-cdn] ${slug}: unexpected index.html, cannot switch it to the CDN`);
  const base = `${origin}/games/${slug}/`;
  const loader = `<script>(function(){
var D=document,L=location,K="k24_nocdn",C=${JSON.stringify(base)},q=new URLSearchParams(L.search),own=q.has("nocdn"),done=false;
try{own=own||sessionStorage.getItem(K)==="1"}catch(e){}
var B=own?new URL("./",L.href).href:C;
function back(){if(own||done)return;done=true;try{sessionStorage.setItem(K,"1")}catch(e){}q.set("nocdn","1");L.replace(L.pathname+"?"+q+L.hash)}
${JSON.stringify(preloads)}.forEach(function(p){var l=D.createElement("link");l.rel="modulepreload";l.crossOrigin="";l.href=new URL(p,B).href;D.head.appendChild(l)});
var s=D.createElement("script");s.type="module";s.crossOrigin="";s.src=new URL(${JSON.stringify(entries[0])},B).href;
s.onload=function(){done=true};s.onerror=back;
if(!own)setTimeout(function(){if(!performance.getEntriesByType("resource").some(function(e){return e.name.indexOf(C.split("/games/")[0]+"/")===0&&e.responseEnd>0}))back()},${CDN_TIMEOUT_MS});
D.body.appendChild(s)})();</script>`;
  return html
    .replace(ENTRY, '')
    .replace(PRELOAD, '')
    .replace('</body>', () => `${loader}\n  </body>`);
}
