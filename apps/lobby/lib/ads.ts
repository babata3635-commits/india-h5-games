// 弹窗广告的频率控制（只在这台设备上计数）：两次广告至少隔 minIntervalSec 秒，每天最多 maxPerDay 次。
// 配置来自后台「运营设置」（sun-api GET /v1/promo 的 ads）。
import type { AdCreative, AdsConfig } from "@/lib/promo";

export type AdTrigger = "enter" | "over";
const LOG = "k24_ad_log";
type Log = { day: string; n: number; last: number };

const today = (now: number) => new Date(now).toISOString().slice(0, 10);

function readLog(now: number): Log {
  try {
    const v = JSON.parse(localStorage.getItem(LOG) || "null") as Log | null;
    if (v && v.day === today(now)) return v;
    return { day: today(now), n: 0, last: v?.last ?? 0 };
  } catch {
    return { day: today(now), n: 0, last: 0 };
  }
}

export function shouldShowAd(cfg: AdsConfig | null | undefined, trigger: AdTrigger, registered: boolean, now = Date.now()): boolean {
  if (!cfg || !cfg.enabled) return false;
  if (trigger === "enter" ? !cfg.onEnterGame : !cfg.onGameOver) return false;
  if (registered && !cfg.showToRegistered) return false;
  if (cfg.source === "images" ? cfg.creatives.length === 0 : !cfg.code.trim()) return false;
  const log = readLog(now);
  if (cfg.maxPerDay > 0 && log.n >= cfg.maxPerDay) return false;
  return now - log.last >= cfg.minIntervalSec * 1000;
}

export function recordAdShown(now = Date.now()) {
  const log = readLog(now);
  try { localStorage.setItem(LOG, JSON.stringify({ day: log.day, n: log.n + 1, last: now })); } catch { /* ignore */ }
}

/** 按权重随机挑一条图片广告。 */
export function pickCreative(list: AdCreative[], rand = Math.random()): AdCreative | null {
  const usable = list.filter((c) => c.enabled !== false && c.weight > 0);
  const total = usable.reduce((s, c) => s + c.weight, 0);
  if (total <= 0) return null;
  let x = rand * total;
  for (const c of usable) {
    x -= c.weight;
    if (x < 0) return c;
  }
  return usable[usable.length - 1];
}
