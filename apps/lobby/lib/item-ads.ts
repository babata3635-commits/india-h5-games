"use client";
// 看广告换道具（docs/contracts/item-ads.md）：游戏里送的道具用完后，看一条任务大厅的视频拿一个。
// 这里只管和 sun-api 说话；视频层在 components/ItemAdModal.tsx。
import type { ItemAdRequest } from "@khelo/sun-sdk";
import { WalletError } from "@khelo/sun-sdk";
import { sunApi } from "@/lib/server-wallet";
import type { TaskVideo } from "@/lib/tasks";

export type ItemAdStart = { adId: string; video: TaskVideo; minSec: number; claimAt: number; dayLeft: number; runLeft: number };
export type ItemAdGrant = { granted: boolean; fallback?: boolean; reason?: string; waitMs?: number };

/** 这次打开页面后放不出来的视频（文件失效、被拦截插件挡住），再挑片时跳过 */
const failed = new Set<string>();

/** 开始看一条。次数用完时抛 limit；没有能放的视频时抛 none；其他（断网、功能关了）抛 error。 */
export async function startItemAd(req: ItemAdRequest): Promise<ItemAdStart> {
  try {
    return await sunApi<ItemAdStart>("POST", "/item-ads/start", { ...req, skip: [...failed] });
  } catch (e) {
    const code = e instanceof WalletError ? e.message : "";
    throw new Error(code === "DAILY_LIMIT" ? "limit" : code === "NOT_FOUND" ? "none" : "error");
  }
}

/** 这条放不出来：记下来，下次挑片跳过 */
export function markItemAdFailed(videoId: string) {
  failed.add(videoId);
}

/** 全都放不出来过一轮后清掉记录，下次从头再试（可能只是当时网络不好） */
export function resetItemAdFailed() {
  failed.clear();
}

/** 看满了领道具。videoFailed = 一条都放不出来，按后台的兜底规则白送（每局有上限）。 */
export function claimItemAd(adId: string, videoFailed = false): Promise<ItemAdGrant> {
  return sunApi<ItemAdGrant>("POST", "/item-ads/claim", { adId, failed: videoFailed });
}
