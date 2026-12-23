"use client";
// 系统通知和全站通知（后台「人气与通知」，sun-api GET /v1/notice，约定见 docs/contracts/notice.md）。
// 系统通知（home）在首页，和人气动态共用一排：每隔 intervalSec 秒插播一条；人气动态关着时一条接一条轮着放。
// 全站通知（site）在所有页面和游戏顶部，每隔 intervalSec 秒从右往左移动过去一条，holdSec = 移动一次用的时间。
// 轮到哪条由时间算出来，同一时刻所有人看到的一样，进出页面也不会重新数。
import { useEffect, useState, useSyncExternalStore } from "react";
import { SUN_API } from "@/lib/server-wallet";

export type NoticePopup = { titleEn: string; titleHi: string; bodyEn: string; bodyHi: string; imageEn: string; imageHi: string; link: string };
export type Notice = { id: string; cutIn: boolean; textEn: string; textHi: string; holdSec: number; popup: NoticePopup | null };
export type NoticeConfig = { enabled: false } | { enabled: true; intervalSec: number; items: Notice[] };

const OFF: NoticeConfig = { enabled: false };
const POLL_MS = 180_000;

/** 此刻该放第几条、从什么时候开始放的；null = 现在是间隔。alone = 不留间隔。 */
export function noticeAt(cfg: { intervalSec: number; items: Pick<Notice, "holdSec">[] }, now: number, alone: boolean): { i: number; since: number } | null {
  const gap = alone ? 0 : cfg.intervalSec * 1000;
  const total = cfg.items.reduce((n, x) => n + gap + x.holdSec * 1000, 0);
  if (total <= 0) return null;
  let at = now % total;
  for (let i = 0; i < cfg.items.length; i++) {
    if (at < gap) return null;
    at -= gap;
    const hold = cfg.items[i]!.holdSec * 1000;
    if (at < hold) return { i, since: now - at };
    at -= hold;
  }
  return null;
}

/** 离下一次变化（出现、换条、消失）还有多少毫秒 */
export function noticeNext(cfg: { intervalSec: number; items: Pick<Notice, "holdSec">[] }, now: number, alone: boolean): number {
  const gap = alone ? 0 : cfg.intervalSec * 1000;
  const total = cfg.items.reduce((n, x) => n + gap + x.holdSec * 1000, 0);
  if (total <= 0) return 60_000;
  let left = now % total;
  for (const x of cfg.items) {
    for (const part of [gap, x.holdSec * 1000]) {
      if (left < part) return part - left;
      left -= part;
    }
  }
  return 1000;
}

/** 按语言取文字；这种语言没填就用另一种 */
export const pickLang = (lang: string, en: string, hi: string) => (lang === "hi" ? hi || en : en || hi);

/** 插播过没有：每次打开网站（标签页）同一条只插播一次，改了文字算新的一条 */
export const noticeKey = (n: Notice) => `${n.id}|${n.textEn}|${n.textHi}`;
const SEEN = "k24_notice_seen";
const seen = new Set<string>();
export function cutInSeen(n: Notice): boolean {
  const k = noticeKey(n);
  if (seen.has(k)) return true;
  try { return (JSON.parse(sessionStorage.getItem(SEEN) ?? "[]") as string[]).includes(k); } catch { return false; }
}
export function markCutIn(n: Notice) {
  const k = noticeKey(n);
  seen.add(k);
  try {
    const old = JSON.parse(sessionStorage.getItem(SEEN) ?? "[]") as string[];
    sessionStorage.setItem(SEEN, JSON.stringify([...old.filter((x) => x !== k), k].slice(-40)));
  } catch { /* 存不了就只记在内存里 */ }
}

type Both = { home: NoticeConfig; site: NoticeConfig };
const BOTH_OFF: Both = { home: OFF, site: OFF };
let last = BOTH_OFF;
let lastAt = 0;
const listeners = new Set<() => void>();
const clean = (x: NoticeConfig | undefined): NoticeConfig => (x?.enabled && Array.isArray(x.items) && x.items.length ? x : OFF);

async function pull() {
  lastAt = Date.now();
  try {
    const r = await fetch(`${SUN_API}/v1/notice`);
    if (!r.ok) return;
    const x = (await r.json()) as Partial<Both>;
    const next = { home: clean(x?.home), site: clean(x?.site) };
    if (JSON.stringify(next) === JSON.stringify(last)) return; // 没变就不触发重新渲染
    last = next;
    for (const f of listeners) f();
  } catch { /* 网络不好：沿用上一次的 */ }
}

// 页面开着时每 3 分钟重拉一次，后台新发的不用刷新页面也能看到；切到后台不拉。几处同时用也只有一个计时器。
let timer = 0;
const due = () => { if (!document.hidden && Date.now() - lastAt >= POLL_MS - 1000) void pull(); };
function subscribe(f: () => void) {
  if (!SUN_API) return () => {};
  if (!listeners.size) {
    timer = window.setInterval(due, POLL_MS);
    document.addEventListener("visibilitychange", due);
    if (Date.now() - lastAt > 60_000) void pull();
  }
  listeners.add(f);
  return () => {
    listeners.delete(f);
    if (listeners.size) return;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", due);
  };
}
export const useNoticeConfig = (where: keyof Both): NoticeConfig => useSyncExternalStore(subscribe, () => last[where], () => OFF);

export type Playing = { notice: Notice; since: number };
const NONE: Notice[] = [];

/** 现在该放哪条（null = 间隔，或没有通知）。只在要出现、换条、消失的那一刻才更新，平时不占用游戏的时间。ready = 可以开始放了。 */
export function usePlaying(cfg: NoticeConfig, alone: boolean, ready = true): Playing | null {
  const items = cfg.enabled ? cfg.items : NONE;
  const [now, setNow] = useState(0);
  const [cut, setCut] = useState<{ key: string; since: number; until: number } | null>(null);
  const on = ready && items.length > 0;
  const intervalSec = cfg.enabled ? cfg.intervalSec : 0;
  const cutUntil = cut?.until ?? 0;

  useEffect(() => {
    if (!on) return;
    let id = 0;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      const wait = Math.min(noticeNext({ intervalSec, items }, t, alone), cutUntil > t ? cutUntil - t : Infinity, 60_000);
      id = window.setTimeout(tick, wait + 5);
    };
    tick();
    return () => window.clearTimeout(id);
  }, [on, items, intervalSec, alone, cutUntil]);

  // 插播：没播过的先播一遍，几条就一条接一条
  useEffect(() => {
    if (!now || !on) return;
    if (cut && now < cut.until && items.some((x) => noticeKey(x) === cut.key)) return;
    const next = items.find((x) => x.cutIn && !cutInSeen(x));
    if (next) {
      markCutIn(next);
      setCut({ key: noticeKey(next), since: now, until: now + next.holdSec * 1000 });
    } else if (cut) setCut(null);
  }, [now, on, items, cut]);

  if (!cfg.enabled || !now || !on) return null;
  const cutting = cut && now < cut.until ? items.find((x) => noticeKey(x) === cut.key) : undefined;
  if (cut && cutting) return { notice: cutting, since: cut.since };
  const at = noticeAt(cfg, now, alone);
  return at && { notice: items[at.i]!, since: at.since };
}
