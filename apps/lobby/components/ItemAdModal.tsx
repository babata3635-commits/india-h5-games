"use client";
// 看广告换道具的视频层（docs/contracts/item-ads.md）。
// 游戏里送的道具用完后点道具按钮，大厅在游戏上面放一条任务大厅的视频：
// 看满规定秒数自动把道具给游戏；中途离开什么都没有；视频放不出来时自动换一条，
// 都放不出来按后台的兜底规则处理（每局可以白送几个，默认 1 个）。
import { useEffect, useRef, useState } from "react";
import type { ItemAdOutcome, ItemAdRequest } from "@khelo/sun-sdk";
import { useI18n, type Lang } from "@/lib/i18n";
import { useBackClose } from "@/lib/back-close";
import { claimItemAd, markItemAdFailed, resetItemAdFailed, startItemAd, type ItemAdStart } from "@/lib/item-ads";
import { videoPlaying } from "@/lib/promo-stats";
import VideoAdLink from "@/components/VideoAdLink";
import { ITEM_ICON, ITEM_LABEL } from "@/components/SpendConfirmModal";

const TEXT: Record<Lang, {
  title: (item: string) => string; left: (s: number) => string; loading: string; giving: string; got: (item: string) => string;
  tapPlay: string; leave: string; leaveSub: (s: number, item: string) => string; stay: string; quit: string;
  cantPlay: string; cantPlaySub: string; retry: string; close: string; error: string;
}> = {
  en: {
    title: (item) => `Watch to get: ${item}`, left: (s) => `${s}s`, loading: "Loading video…", giving: "Getting your item…", got: (item) => `${item} unlocked!`,
    tapPlay: "Tap to play", leave: "Leave now?", leaveSub: (s, item) => `Watch ${s}s more to get ${item}. If you leave now, you get nothing.`, stay: "Keep watching", quit: "Leave",
    cantPlay: "Videos can't play right now", cantPlaySub: "Check your internet. If you use an ad blocker, turn it off for SunQQ.", retry: "Try again", close: "Close", error: "Something went wrong. Try again.",
  },
  hi: {
    title: (item) => `देखें और पाएँ: ${item}`, left: (s) => `${s} से.`, loading: "वीडियो खुल रहा है…", giving: "आइटम दिया जा रहा है…", got: (item) => `${item} मिल गया!`,
    tapPlay: "चलाने के लिए टैप करें", leave: "अभी छोड़ें?", leaveSub: (s, item) => `${item} के लिए ${s} सेकंड और देखें। अभी छोड़ेंगे तो कुछ नहीं मिलेगा।`, stay: "देखते रहें", quit: "छोड़ें",
    cantPlay: "वीडियो अभी नहीं चल रहा", cantPlaySub: "इंटरनेट जाँचें। ऐड ब्लॉकर हो तो SunQQ के लिए बंद करें।", retry: "फिर कोशिश करें", close: "बंद करें", error: "कुछ गड़बड़ हुई। फिर कोशिश करें।",
  },
  hl: {
    title: (item) => `Dekho aur pao: ${item}`, left: (s) => `${s}s`, loading: "Video load ho raha hai…", giving: "Item aa raha hai…", got: (item) => `${item} mil gaya!`,
    tapPlay: "Play karne ke liye tap karo", leave: "Abhi chhodna hai?", leaveSub: (s, item) => `${item} ke liye ${s}s aur dekho. Abhi chhodoge to kuch nahi milega.`, stay: "Dekhte raho", quit: "Chhodo",
    cantPlay: "Video abhi nahi chal raha", cantPlaySub: "Internet check karo. Ad blocker use karte ho to SunQQ ke liye band karo.", retry: "Phir try karo", close: "Band karo", error: "Kuch gadbad ho gayi. Phir try karo.",
  },
};

/** 这么久连视频信息都没读到，就当放不出来（有的拦截方式不报错，只是一直没有回应） */
const LOAD_TIMEOUT_MS = 15_000;
/** 拿到道具后停一下再回游戏，让玩家看清「拿到了」 */
const DONE_HOLD_MS = 900;

type Phase = "loading" | "play" | "claiming" | "done" | "dead";

export default function ItemAdModal({ req, onClose }: { req: ItemAdRequest; onClose: (outcome: ItemAdOutcome) => void }) {
  const { lang } = useI18n();
  const tx = TEXT[lang] ?? TEXT.en;
  const item = (ITEM_LABEL[lang] ?? ITEM_LABEL.en)[req.item];
  const ref = useRef<HTMLVideoElement>(null);
  const [ad, setAd] = useState<ItemAdStart | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [watched, setWatched] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const [warn, setWarn] = useState(false);
  const [err, setErr] = useState("");
  const last = useRef<number | null>(null);
  const alive = useRef(true);
  const busy = useRef(false);
  /** 最近一次开始成功的那条（都放不出来时拿它去走兜底） */
  const lastAd = useRef<ItemAdStart | null>(null);
  const closed = useRef(false);
  const finish = (o: ItemAdOutcome) => {
    if (closed.current) return;
    closed.current = true;
    onClose(o);
  };

  /** 都放不出来：按兜底规则问服务器要一个；不给就显示「放不出来」 */
  const fallback = async () => {
    const prev = lastAd.current;
    resetItemAdFailed();
    const r = prev ? await claimItemAd(prev.adId, true).catch(() => null) : null;
    if (!alive.current) return;
    if (r?.granted) { setPhase("done"); window.setTimeout(() => finish("ok"), DONE_HOLD_MS); }
    else setPhase("dead");
  };

  /** 向服务器要一条视频开始放。fresh = 玩家点了重试：从头再挑一轮 */
  const load = async (fresh = false) => {
    if (busy.current) return;
    busy.current = true;
    setPhase("loading");
    setErr("");
    if (fresh) { resetItemAdFailed(); lastAd.current = null; }
    try {
      let next: ItemAdStart;
      try {
        next = await startItemAd(req);
      } catch (e) {
        // 以前开页面时都放不出来过：清掉记录再试一次
        if ((e as Error).message !== "none" || lastAd.current) throw e;
        resetItemAdFailed();
        next = await startItemAd(req);
      }
      if (!alive.current) return;
      lastAd.current = next;
      last.current = null;
      setWatched(0);
      setBlocked(false);
      setAd(next);
      setPhase("play");
    } catch (e) {
      if (!alive.current) return;
      const why = (e as Error).message;
      if (why === "limit") finish("limit");
      else if (why === "none" && lastAd.current) await fallback();
      else setPhase("dead");
    } finally {
      busy.current = false;
    }
  };
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    alive.current = true;
    void loadRef.current();
    return () => { alive.current = false; };
  }, []);

  // 换了一条视频：自动播，浏览器不让带声音自动播就先静音，再不行等玩家点
  const adId = ad?.adId;
  useEffect(() => {
    const v = ref.current;
    if (!v || !adId) return;
    v.play().catch(() => {
      v.muted = true;
      v.play().catch(() => setBlocked(true));
    });
    const id = window.setTimeout(() => {
      if ((ref.current?.readyState ?? 0) < HTMLMediaElement.HAVE_METADATA) failRef.current();
    }, LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [adId]);

  const need = ad?.minSec ?? 0;
  const left = ad ? Math.max(0, Math.ceil(need - watched)) : 0;
  const finished = phase === "play" && !!ad && left === 0;

  const onFail = () => {
    if (!ad || phase !== "play" || left === 0) return; // 已经看满了，照样能领
    markItemAdFailed(ad.video.id);
    void load();
  };
  const failRef = useRef(onFail);
  failRef.current = onFail;

  // 只累计真正在播放的时间（暂停、切到后台、拖进度都不算）
  const onTime = () => {
    const v = ref.current;
    if (!v) return;
    const cur = v.currentTime;
    if (last.current !== null && !v.paused) {
      const d = cur - last.current;
      if (d > 0 && d < 1.5) setWatched((w) => Math.min(need + 1, w + d));
    }
    last.current = cur;
  };

  const claim = async () => {
    if (!ad) return;
    setPhase("claiming");
    setErr("");
    setWarn(false);
    try {
      let r = await claimItemAd(ad.adId);
      // 服务器的钟比这边慢一点：等够了再领一次
      if (!r.granted && r.reason === "too_soon" && r.waitMs) {
        await new Promise((ok) => window.setTimeout(ok, Math.min(r.waitMs! + 300, 10_000)));
        r = await claimItemAd(ad.adId);
      }
      if (!alive.current) return;
      if (r.granted || r.reason === "already") {
        ref.current?.pause();
        setPhase("done");
        window.setTimeout(() => finish("ok"), DONE_HOLD_MS);
      } else if (r.reason === "limit") finish("limit");
      else { setErr(tx.error); setPhase("play"); }
    } catch {
      if (!alive.current) return;
      setErr(tx.error);
      setPhase("play");
    }
  };
  // 看满就自动领；没成功（断网等）底部留着按钮，可以手动再点
  const claimRef = useRef(claim);
  claimRef.current = claim;
  const autoClaimed = useRef("");
  useEffect(() => {
    if (!finished || !adId || autoClaimed.current === adId) return;
    autoClaimed.current = adId;
    void claimRef.current();
  }, [finished, adId]);

  const canLeaveFreely = phase === "dead" || phase === "done" || phase === "loading";
  const close = () => {
    if (phase === "done") return finish("ok");
    if (phase === "claiming") return; // 正在领，别让这一下白看
    if (canLeaveFreely) return finish(phase === "dead" ? "error" : "cancelled");
    if (left === 0) return finish("error"); // 看满了但没领成：不用再提醒「还差几秒」
    ref.current?.pause();
    setWarn(true);
  };
  // 返回键：没看完先提醒，再按一次才离开
  useBackClose(true, () => finish(phase === "done" ? "ok" : phase === "dead" ? "error" : "cancelled"));
  useBackClose(!warn && phase === "play", close);
  const stay = () => {
    setWarn(false);
    ref.current?.play().catch(() => setBlocked(true));
  };

  const pct = need > 0 ? Math.min(1, watched / need) : 0;
  return (
    <div className="fixed inset-0 z-[76] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label={tx.title(item)} data-testid="item-ad" data-phase={phase}>
      <div className="flex items-center gap-3 px-3 pb-2 pt-[max(.75rem,env(safe-area-inset-top))]">
        <span className="text-2xl" aria-hidden>{ITEM_ICON[req.item]}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-black text-white">{tx.title(item)}</div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-gradient-to-r from-[#ffd166] to-[#ff9f1c] transition-[width] duration-300" style={{ width: `${pct * 100}%` }} /></div>
        </div>
        {phase === "play" && left > 0 && <span className="shrink-0 rounded-full bg-white/10 px-3 py-1 text-sm font-black tabular-nums text-white" data-testid="item-ad-left">{tx.left(left)}</span>}
        <button onClick={close} aria-label={tx.close} data-testid="item-ad-close" className="k24-round-btn shrink-0 text-lg">×</button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        {ad && (
          <video
            key={ad.adId}
            ref={ref}
            src={ad.video.url}
            poster={ad.video.poster || undefined}
            playsInline
            loop
            preload="auto"
            onPlaying={() => videoPlaying(ad.video.id, ad.adId, ad.video.pixel)}
            onTimeUpdate={onTime}
            onError={onFail}
            onSeeking={() => { last.current = null; }}
            className="absolute inset-0 h-full w-full object-contain"
            data-testid="item-ad-el"
          />
        )}
        {ad && phase === "play" && <VideoAdLink key={`go-${ad.adId}`} video={ad.video} player={ref} onBlocked={() => setBlocked(true)} />}
        {phase === "loading" && <div className="absolute inset-0 grid place-items-center bg-black text-sm font-bold text-[#a8b5d6]">{tx.loading}</div>}
        {phase === "dead" && (
          <div className="absolute inset-0 grid place-items-center bg-black px-6 text-center" role="alert" data-testid="item-ad-failed">
            <div>
              <p className="text-base font-black text-white">{tx.cantPlay}</p>
              <p className="mt-1 text-xs font-bold text-[#a8b5d6]">{tx.cantPlaySub}</p>
              <button onClick={() => void load(true)} className="k24-candy mt-4 px-6 py-3 text-xs">{tx.retry}</button>
              <button onClick={() => finish("error")} className="mt-3 block w-full py-2"><span className="text-sm font-bold text-[#a8b5d6] underline">{tx.close}</span></button>
            </div>
          </div>
        )}
        {warn && phase === "play" && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-black/75 p-5" data-testid="item-ad-leave">
            <div role="alertdialog" aria-label={tx.leave} className="k24-panel relative w-full max-w-xs p-5 text-center">
              <p className="relative text-lg font-black text-white">{tx.leave}</p>
              <p className="relative mt-2 text-sm leading-5 text-[#c7d2ec]">{tx.leaveSub(left, item)}</p>
              <button onClick={stay} className="k24-candy relative mt-4 w-full py-3 text-sm">▶ {tx.stay}</button>
              <button onClick={() => finish("cancelled")} data-testid="item-ad-quit" className="relative mt-2 w-full py-2"><span className="text-sm font-bold text-[#a8b5d6] underline">{tx.quit}</span></button>
            </div>
          </div>
        )}
        {phase === "done" && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-black/80 p-5 text-center" data-testid="item-ad-done">
            <div>
              <div className="text-6xl" aria-hidden>{ITEM_ICON[req.item]}</div>
              <p className="mt-3 text-xl font-black text-[#ffd76a]">{tx.got(item)}</p>
            </div>
          </div>
        )}
        {blocked && phase === "play" && !warn && (
          <button onClick={() => { const v = ref.current; if (v) { v.muted = false; void v.play().then(() => setBlocked(false)).catch(() => {}); } }} className="absolute inset-0 grid place-items-center bg-black/50 text-sm font-black text-white">
            <span className="k24-candy px-5 py-3">▶ {tx.tapPlay}</span>
          </button>
        )}
      </div>
      <div className="flex min-h-[3.25rem] flex-wrap items-center justify-center gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        {phase === "claiming" && <span className="rounded-full bg-white/10 px-4 py-2 text-sm font-black text-white">{tx.giving}</span>}
        {phase === "play" && left === 0 && err && <button onClick={() => void claim()} data-testid="item-ad-claim" className="k24-candy px-6 py-3 text-sm">{tx.retry}</button>}
        {err && phase === "play" && <span className="w-full text-center text-xs font-bold text-[#ff8aa0]">{err}</span>}
      </div>
    </div>
  );
}
