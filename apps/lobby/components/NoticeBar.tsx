"use client";
// 首页通知条：人气动态（HypeTicker）和后台发的系统通知共用一排，各有开关；两个都关就整排不出现。
// 系统通知占满一排，文字放不下时来回滚动；带弹窗的可以点开看文字或图片。排队规则见 lib/notice.ts。
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { HypeTicker } from "@/components/HypeBits";
import { useBackClose } from "@/lib/back-close";
import { useI18n } from "@/lib/i18n";
import { noticeKey, pickLang, useNoticeConfig, usePlaying, type Notice } from "@/lib/notice";
import { usePromo } from "@/lib/promo";

export function Horn({ className }: { className: string }) {
  return <svg viewBox="0 0 24 24" className={className} aria-hidden><path d="M4 9.5v5h3.2L15 19V5L7.2 9.5z" fill="#ffc93c" stroke="#ffc93c" strokeWidth="1.6" strokeLinejoin="round" /><path d="M18 9a4.2 4.2 0 0 1 0 6" fill="none" stroke="#ffc93c" strokeWidth="2" strokeLinecap="round" /></svg>;
}

/** 一行文字：放得下就不动，放不下就在停留时间里来回滚动 */
function Slide({ text, holdSec }: { text: string; holdSec: number }) {
  const box = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const [over, setOver] = useState(0);
  useLayoutEffect(() => {
    const measure = () => {
      if (box.current && inner.current) setOver(Math.max(0, inner.current.offsetWidth - box.current.clientWidth));
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (box.current) ro.observe(box.current);
    if (inner.current) ro.observe(inner.current); // 印地语字体晚一步加载时宽度会变
    return () => ro.disconnect();
  }, [text]);
  const sec = Math.min(holdSec, 3 + over / 40);
  return (
    <span ref={box} className="notice-box min-w-0 flex-1 overflow-hidden whitespace-nowrap text-left">
      <span ref={inner} className={`inline-block ${over ? "notice-slide" : ""}`} style={over ? ({ "--over": `-${over}px`, animationDuration: `${sec}s` } as React.CSSProperties) : undefined}>{text}</span>
    </span>
  );
}

export default function NoticeBar() {
  const { t, lang } = useI18n();
  const promo = usePromo();
  const alone = !(promo?.hype.enabled && promo.hype.ticker);
  const cur = usePlaying(useNoticeConfig("home"), alone, !!promo)?.notice ?? null;
  const [open, setOpen] = useState<Notice | null>(null);
  const text = cur ? pickLang(lang, cur.textEn, cur.textHi) : "";
  const cls = "mt-3 flex h-9 w-full items-center gap-2 overflow-hidden rounded-xl bg-[#3a2c12] px-3 text-[#ffe2a0] ring-1 ring-[#ffc93c]/50";
  const row = cur && (
    <span key={noticeKey(cur)} className="hype-in flex min-w-0 flex-1 items-center gap-2 text-xs font-bold">
      <Horn className="h-[18px] w-[18px] shrink-0" />
      <Slide text={text} holdSec={cur.holdSec} />
      {cur.popup && <span className="shrink-0 rounded-full bg-[#ffc93c] px-2 py-0.5 text-[11px] font-black text-[#1d2b53]">{t("noticeView")}</span>}
    </span>
  );
  return (
    <>
      {/* 人气动态一直挂着、只是藏起来：换回来时不会闪一下空行 */}
      <div className={cur ? "hidden" : undefined}><HypeTicker /></div>
      {cur && (cur.popup
        ? <button type="button" onClick={() => setOpen(cur)} aria-haspopup="dialog" data-testid="notice-bar" className={cls}>{row}</button>
        : <div data-testid="notice-bar" className={cls}>{row}</div>)}
      {open && <NoticeModal notice={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** 层级和记录榜弹窗一样，比登录窗、资料卡（z-60）低 */
function NoticeModal({ notice, onClose }: { notice: Notice; onClose: () => void }) {
  const { t, lang } = useI18n();
  const [noImg, setNoImg] = useState(false);
  useBackClose(true, onClose);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const p = notice.popup!;
  const line = pickLang(lang, notice.textEn, notice.textHi);
  const title = pickLang(lang, p.titleEn, p.titleHi);
  const image = noImg ? "" : pickLang(lang, p.imageEn, p.imageHi);
  // 只有图片、图片又打不开时，至少显示通知那句话
  const body = pickLang(lang, p.bodyEn, p.bodyHi) || (image ? "" : line);
  const sameSite = p.link.startsWith(`${window.location.origin}/`);
  return (
    <div className="fixed inset-0 z-[58] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title || line} data-testid="notice-modal" onClick={(e) => e.stopPropagation()} className="relative flex max-h-[86dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl border-2 border-[#2f4a82] bg-[#172a55] shadow-2xl">
        <div className="flex shrink-0 items-center gap-3 px-4 py-3">
          <h2 className="min-w-0 flex-1 break-words text-lg leading-tight text-white">{title || t("noticeTitle")}</h2>
          <button type="button" onClick={onClose} aria-label={t("noticeClose")} data-testid="notice-close" className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/25 bg-white/15 text-xl font-black leading-none text-white active:scale-95">×</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {image && <img src={image} alt={title || line} onError={() => setNoImg(true)} className="block w-full" data-testid="notice-image" />}
          {body && <p className="whitespace-pre-line break-words px-4 py-3 text-sm leading-6 text-[#dbe3f4]">{body}</p>}
        </div>
        {p.link && (
          <div className="shrink-0 px-4 pb-5 pt-3">
            <a href={p.link} {...(sameSite ? {} : { target: "_blank", rel: "noopener noreferrer" })} data-testid="notice-link" className="k24-candy block w-full py-2.5 text-center text-[15px]">{t("noticeOpen")}</a>
          </div>
        )}
      </div>
    </div>
  );
}
