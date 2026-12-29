// 商家自己的像素（docs/contracts/promo-stats.md「商家像素」）：后台每条广告可以填一份，
// 这条广告显示、被点击时，只发到它自己商家的像素。
// 只用图片请求，不加载商家的 JS：商家的代码碰不到玩家的账号，也不会和我们自己的像素混在一起。
// 不带玩家账号、昵称、余额；页面地址只给网站首页，不带玩家正在玩哪款游戏。
// 这个文件不依赖大厅别的代码，运营后台的「发测试」也用它。

/** 一条广告的商家像素。都可以空着 */
export type PartnerPixel = {
  /** Meta（Facebook）像素 ID，纯数字 */
  meta?: string;
  /** 展示、点击各发什么事件名，空 = 下面的默认值 */
  viewEvent?: string;
  clickEvent?: string;
  /** 附带的自定义参数，key=value，用 & 隔开 */
  params?: string;
  /** 商家给的展示 / 点击追踪网址（其他平台用） */
  viewUrl?: string;
  clickUrl?: string;
};
export type PixelKind = "view" | "click";
export const PIXEL_EVENT: Record<PixelKind, string> = { view: "SunQQAdView", click: "SunQQAdClick" };

type Ad = { placement: string; id: string };

const fill = (s: string, ad: Ad, now: number, enc: (v: string) => string) =>
  s.replace(/\{(ad_id|placement|timestamp)\}/g, (_, k: string) => enc(k === "ad_id" ? ad.id : k === "placement" ? ad.placement : String(now)));

/** 这次要请求的网址。纯函数，测试用。 */
export function pixelUrls(kind: PixelKind, ad: Ad, px: PartnerPixel | undefined, now: number, site: string): string[] {
  if (!px) return [];
  const out: string[] = [];
  if (px.meta && /^\d{6,20}$/.test(px.meta)) {
    const q = new URLSearchParams({
      id: px.meta,
      ev: (kind === "view" ? px.viewEvent : px.clickEvent) || PIXEL_EVENT[kind],
      dl: site,
      noscript: "1",
      ts: String(now),
      "cd[ad_id]": ad.id,
      "cd[placement]": ad.placement,
    });
    for (const [k, v] of new URLSearchParams(px.params ?? "")) if (k) q.set(`cd[${k}]`, fill(v, ad, now, (x) => x));
    out.push(`https://www.facebook.com/tr?${q}`);
  }
  const url = kind === "view" ? px.viewUrl : px.clickUrl;
  if (url?.startsWith("https://")) out.push(fill(url, ad, now, encodeURIComponent));
  return out;
}

const keep = new Set<HTMLImageElement>();

/** 发出去。失败（被拦截等）不管，不影响广告。 */
export function firePixel(kind: PixelKind, ad: Ad, px: PartnerPixel | undefined) {
  if (typeof window === "undefined") return;
  for (const url of pixelUrls(kind, ad, px, Date.now(), `${location.origin}/`)) {
    const img = new Image(1, 1);
    img.referrerPolicy = "origin";
    keep.add(img); // 发完之前别被浏览器回收
    img.onload = img.onerror = () => keep.delete(img);
    img.src = url;
  }
}
