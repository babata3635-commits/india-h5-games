"use client";
// 商家广告统计（sun-api src/promo-stats.ts、docs/contracts/promo-stats.md）：
// 广告显示出来时报一次展示（同一页面里同一条只报一次），点广告时先经过 sun-api 的 /v1/go 计点击，
// 再跳到商家链接（自动带 utm 和点击 ID）。统计 ID 是本机随机生成的，不是登录凭据，和账号无关。
// 没有服务端（本地钱包）时不统计，链接直接是商家链接。
import { SUN_API } from "@/lib/server-wallet";
import { firePixel, type PartnerPixel } from "@/lib/partner-pixel";

export type PromoPlacement = "popup" | "bar" | "side" | "video" | "badge";
const KEY = "k24_pv";
let mem = "";

export function viewerId(): string {
  if (mem) return mem;
  try {
    mem = localStorage.getItem(KEY) || "";
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(mem)) {
      mem = `p${crypto.randomUUID().replace(/-/g, "")}`;
      localStorage.setItem(KEY, mem);
    }
  } catch {
    mem ||= `p${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  }
  return mem;
}

/** 点广告要打开的地址：经 /v1/go 计点击再跳商家。没链接返回空。 */
export function promoHref(placement: PromoPlacement, id: string, link: string): string {
  if (!link) return "";
  if (!SUN_API) return link;
  const q = new URLSearchParams({ p: placement, c: id, v: viewerId() });
  return `${SUN_API}/v1/go?${q}`;
}

const sent = new Set<string>();
const queue: { p: PromoPlacement; c: string }[] = [];
let timer = 0;
let hooked = false;

function flush() {
  timer = 0;
  if (!queue.length || !SUN_API) return;
  const items = queue.splice(0, 10);
  void fetch(`${SUN_API}/v1/promo/seen`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ v: viewerId(), items }),
    keepalive: true,
  }).catch(() => { /* 统计失败不影响广告 */ });
  if (queue.length) timer = window.setTimeout(flush, 300);
}

/**
 * 广告显示出来了（视频不用报，服务端开始播放时自己记）。scope 区分不同的页面/弹窗：
 * 同一个 scope 里同一条只报一次（轮播转回来不再算），换一个 scope（重新进游戏页、又弹一次）再算。
 */
export function reportSeen(placement: Exclude<PromoPlacement, "video">, id: string, scope: string, pixel?: PartnerPixel) {
  if (!SUN_API || typeof window === "undefined") return;
  const k = `${scope}|${placement}|${id}`;
  if (sent.has(k)) return;
  sent.add(k);
  firePixel("view", { placement, id }, pixel);
  queue.push({ p: placement, c: id });
  if (!hooked) {
    hooked = true;
    // 页面关掉/切走前把攒着的报掉（keepalive 让请求在页面关掉后也能发完）
    window.addEventListener("pagehide", () => { while (queue.length) flush(); });
  }
  if (!timer) timer = window.setTimeout(flush, 1500);
}

/** 视频开始放了：发商家的像素（同一次观看只发一次；我们自己的统计由服务端记） */
export function videoPlaying(id: string, watch: string, pixel?: PartnerPixel) {
  const k = `video|${watch}`;
  if (sent.has(k)) return;
  sent.add(k);
  firePixel("view", { placement: "video", id }, pixel);
}

/** 点了广告：发商家的像素（我们自己的统计在 /v1/go 里记） */
export const reportTap = (placement: PromoPlacement, id: string, pixel?: PartnerPixel) => firePixel("click", { placement, id }, pixel);

/** 新的 scope 名（每次进游戏页、每次弹窗用一个） */
export const newScope = () => Math.random().toString(36).slice(2);
