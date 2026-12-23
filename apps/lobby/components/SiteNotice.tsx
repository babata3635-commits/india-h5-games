"use client";
// 全站通知：后台「人气与通知 → 全站通知」单独开关。文字从右往左慢慢移动过去，排队规则见 lib/notice.ts。
// 都是盖上去的一层，不占位置，出现和消失时页面和游戏大小不变。
// - page：普通页面，贴在页头下沿。
// - game：游戏画面最上面，半透明。
// - bar：全屏时放在顶部退出条的空位里，不挡游戏。
// 哪里都不能点、点击穿透（用户 12-23 定：只有首页通知条可以点开弹窗）。
import { useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Horn } from "@/components/NoticeBar";
import { useI18n } from "@/lib/i18n";
import { noticeKey, pickLang, useNoticeConfig, usePlaying } from "@/lib/notice";

const SHELL = {
  page: "absolute left-1/2 top-full mt-1 h-7 w-[calc(100%-24px)] max-w-2xl -translate-x-1/2 rounded-full bg-[#2b2110]/95 ring-1 ring-[#ffc93c]/50",
  game: "absolute inset-x-0 top-0 z-[5] h-6 bg-black/55",
  bar: "relative h-6 min-w-0 max-w-2xl flex-1 rounded-full bg-[#2b2110]/70",
};

/** 从右边移到左边。只动一层、用像素值，交给显卡移动，尽量不和游戏抢时间；中途才出现（切全屏、刚打开页面）时从中间接着走 */
function Marquee({ text, holdSec, since }: { text: string; holdSec: number; since: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !el.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let run: Animation | null = null;
    const start = () => {
      run?.cancel();
      run = el.animate([{ transform: `translate3d(${el.parentElement!.clientWidth}px,0,0)` }, { transform: `translate3d(${-el.offsetWidth}px,0,0)` }], { duration: holdSec * 1000, delay: Math.min(0, since - Date.now()), fill: "both" });
      run.id = "site-notice";
    };
    start();
    const ro = new ResizeObserver(start); // 转屏、印地语字体晚一步加载时重新量宽度，位置按时间接着走
    ro.observe(el);
    ro.observe(el.parentElement!);
    return () => { ro.disconnect(); run?.cancel(); };
  }, [text, holdSec, since]);
  return (
    <span className="relative h-full min-w-0 flex-1 overflow-hidden [contain:strict]">
      <span ref={ref} className="site-notice-text absolute left-0 top-0 flex h-full w-max items-center whitespace-nowrap text-xs font-bold text-[#ffe2a0] will-change-transform">{text}</span>
    </span>
  );
}

export default function SiteNotice({ place }: { place: keyof typeof SHELL }) {
  const { lang } = useI18n();
  const cur = usePlaying(useNoticeConfig("site"), false);
  if (!cur) return null;
  const n = cur.notice;
  return (
    <div data-testid="site-notice" className={`${SHELL[place]} pointer-events-none flex items-center gap-1.5 overflow-hidden px-2.5`}>
      <Horn className="h-4 w-4 shrink-0" />
      <Marquee key={`${noticeKey(n)}|${cur.since}`} text={pickLang(lang, n.textEn, n.textHi)} holdSec={n.holdSec} since={cur.since} />
    </div>
  );
}

/** 页头下沿那一条；游戏页不放（GameStage 里有自己的位置） */
export function HeaderSiteNotice() {
  const inGame = /^(\/hi)?\/game\//.test(usePathname());
  return inGame ? null : <SiteNotice place="page" />;
}
