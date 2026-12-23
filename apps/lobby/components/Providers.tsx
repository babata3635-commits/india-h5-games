"use client";
import { rankOf } from "@khelo/sun-vip";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { I18nProvider, useI18n } from "@/lib/i18n";
import { UICtx, type AuthOpen } from "@/lib/ui";
import { serverMe, startAccountSync } from "@/lib/account";
import { useStore } from "@/lib/store";
import AuthModal from "@/components/AuthModal";
import RedeemModal from "@/components/RedeemModal";
import CoinBurst from "@/components/CoinBurst";
import PopupLayer from "@/components/PopupLayer";
import PlayerCardHost from "@/components/PlayerCardHost";
import SpendConfirmModal from "@/components/SpendConfirmModal";
import ShareSheet, { type ShareOpen } from "@/components/ShareSheet";
import TelegramBridge from "@/components/TelegramBridge";
import Tracking from "@/components/Tracking";
import type { EndPlayResult, OutOfSunInfo, SpendPrompt } from "@khelo/sun-sdk";
import OutOfSunModal from "@/components/OutOfSunModal";
import TaskHallModal from "@/components/TaskHall";
import { captureInvite } from "@/lib/tasks";
import { TASK_HALL } from "@/lib/features";
import { SERVER_WALLET, refreshWallet } from "@/lib/server-wallet";
import { usePathname } from "next/navigation";
import { musicPlaying, useLobbyMusic } from "@/lib/music";
import { SunText } from "@/components/SunMark";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function InstallGuide({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  return (
    <div className="fixed inset-0 z-[65] grid place-items-end bg-black/70 sm:place-items-center" onClick={onClose}>
      <div className="w-full max-w-sm rounded-t-3xl border border-[#2f4a82] bg-[#14234a] p-6 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="text-3xl">📲</div>
        <h3 className="mt-2 text-lg font-black text-white">{t("installTitle")}</h3>
        <p className="mt-2 text-sm leading-6 text-[#a8b5d6]">{t("installGuide")}</p>
        <button onClick={onClose} className="mt-5 w-full rounded-xl bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] py-3 text-sm font-black text-white">{t("gotIt")}</button>
      </div>
    </div>
  );
}

/** 注册账号保存过语言偏好时，换设备登录后自动切过去。 */
function AccountLangSync() {
  const { lang, setLang } = useI18n();
  const saved = useStore(() => serverMe()?.lang ?? null, null);
  useEffect(() => { if (saved && saved !== lang) setLang(saved); }, [saved]);
  return null;
}

export default function Providers({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthOpen | null>(null);
  // redeem: 兑换窗口。need/resolve 只在游戏里余额不足被引导过来时有值。
  const [redeem, setRedeem] = useState<{ need?: SpendPrompt; resolve?: (redeemed: boolean) => void } | null>(null);
  const [spend, setSpend] = useState<{ prompt: SpendPrompt; resolve: (ok: boolean) => void } | null>(null);
  const [guide, setGuide] = useState(false);
  const [shareOpen, setShareOpen] = useState<ShareOpen | null>(null);
  const [noSun, setNoSun] = useState<{ info: OutOfSunInfo; resolve: (retry: boolean) => void } | null>(null);
  const [tasks, setTasks] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const deferred = useRef<InstallPromptEvent | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  // 背景音乐只在大厅页面放；游戏页由游戏自己放音乐
  const pathname = usePathname();
  useLobbyMusic(!/^(\/hi)?\/game\//.test(pathname));
  useEffect(() => { (window as unknown as { __lobbyMusicPlaying?: () => boolean }).__lobbyMusicPlaying = musicPlaying; }, []);

  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); deferred.current = e as InstallPromptEvent; };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  // 服务端钱包：打开页面、切回页面时刷新余额
  useEffect(() => {
    if (!SERVER_WALLET) return;
    startAccountSync();
    void refreshWallet();
    // 从好友的邀请链接（?inv=玩家ID）进来：绑定邀请人
    if (TASK_HALL) void captureInvite();
    const onVisible = () => { if (!document.hidden) void refreshWallet(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  const install = useCallback(async () => {
    if (deferred.current) { await deferred.current.prompt(); deferred.current = null; }
    else setGuide(true);
  }, []);
  const toast = useCallback((message: string) => {
    setToastMsg(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(""), 2600);
  }, []);
  // 也会被直接当成 onClick 用（参数是点击事件），所以只认带 mode 的对象
  const openAuth = useCallback((opts?: unknown) => {
    const o = opts as AuthOpen | undefined;
    const show = () => setAuth(o && typeof o === "object" && "mode" in o ? o : { mode: "login" });
    // 注册要打字：先退出全屏（安卓全屏时键盘会盖住输入框），退完再打开窗口，免得输入框刚聚焦又丢焦点
    if (document.fullscreenElement) document.exitFullscreen().then(show, show);
    else show();
  }, []);
  const openTasks = useCallback(() => { if (TASK_HALL && SERVER_WALLET) setTasks(true); }, []);
  const openRedeem = useCallback(() => setRedeem((prev) => { prev?.resolve?.(false); return {}; }), []);
  const promptRedeem = useCallback((need: SpendPrompt) => new Promise<boolean>((resolve) => setRedeem((prev) => { prev?.resolve?.(false); return { need, resolve }; })), []);
  const confirmSpend = useCallback((prompt: SpendPrompt) => new Promise<boolean>((resolve) => setSpend((prev) => { prev?.resolve(false); return { prompt, resolve }; })), []);
  const outOfSun = useCallback((info: OutOfSunInfo) => new Promise<boolean>((resolve) => setNoSun((prev) => { prev?.resolve(false); return { info, resolve }; })), []);
  // 升了军衔才提示（每局都弹经验会很吵）
  const playEnded = useCallback((r: EndPlayResult) => { if (r.xp.leveledUp) { const k = rankOf(r.xp.level); toast(`Rank up! ${k.en} · रैंक बढ़ी! ${k.hi}`); }; }, [toast]);
  const share = useCallback((req: ShareOpen) => setShareOpen(req), []);
  // 分享面板不暂停游戏：好友对战里时间照走，暂停也没用
  const modalOpen = !!auth || !!redeem || !!spend || !!noSun || guide || tasks;

  return (
    <I18nProvider>
      <UICtx.Provider value={{ openAuth, openRedeem, openTasks, install, toast, confirmSpend, promptRedeem, outOfSun, playEnded, share, modalOpen }}>
        {children}
        <TelegramBridge />
        <Tracking />
        {SERVER_WALLET && <AccountLangSync />}
        <PopupLayer>
        <CoinBurst />
        {SERVER_WALLET && <PlayerCardHost />}
        {auth && <AuthModal open={auth} onClose={() => setAuth(null)} />}
        {spend && <SpendConfirmModal prompt={spend.prompt} onClose={(ok) => { spend.resolve(ok); setSpend(null); }} />}
        {noSun && <OutOfSunModal info={noSun.info} onClose={(retry) => { noSun.resolve(retry); setNoSun(null); }} />}
        {tasks && <TaskHallModal onClose={() => setTasks(false)} />}
        {redeem && <RedeemModal need={redeem.need} onClose={(redeemed) => { redeem.resolve?.(redeemed); setRedeem(null); }} />}
        {guide && <InstallGuide onClose={() => setGuide(false)} />}
        {shareOpen && <ShareSheet open={shareOpen} onClose={() => setShareOpen(null)} />}
        {toastMsg && <div className="fixed inset-x-0 bottom-6 z-[80] mx-auto w-fit max-w-[90vw] rounded-full border border-[#2f4a82] bg-[#1e3160] px-5 py-3 text-xs font-bold text-[#ffc93c] shadow-2xl"><SunText text={toastMsg} /></div>}
        </PopupLayer>
      </UICtx.Provider>
    </I18nProvider>
  );
}
