"use client";
import { rankOf } from "@khelo/sun-vip";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { I18nProvider, useI18n, type Lang } from "@/lib/i18n";
import { UICtx, type AuthOpen } from "@/lib/ui";
import { serverMe, startAccountSync } from "@/lib/account";
import { useStore } from "@/lib/store";
import CoinBurst from "@/components/CoinBurst";
import PopupLayer from "@/components/PopupLayer";
import PlayerCardHost from "@/components/PlayerCardHost";
import type { ShareOpen } from "@/components/ShareSheet";
import TelegramBridge from "@/components/TelegramBridge";
import Tracking from "@/components/Tracking";
import type { EndPlayResult, ItemAdOutcome, ItemAdRequest, OutOfSunInfo, SpendPrompt } from "@khelo/sun-sdk";
import FestivalModal from "@/components/Festival";
import { captureInvite } from "@/lib/tasks";
import { TASK_HALL } from "@/lib/features";
import { SERVER_WALLET, refreshWallet } from "@/lib/server-wallet";
import { usePathname } from "next/navigation";
import { musicPlaying, useLobbyMusic } from "@/lib/music";
import { SunText } from "@/components/SunMark";
import RegionGate from "@/components/RegionGate";
import { takeInstallPrompt } from "@/lib/install";
import dynamic from "next/dynamic";
import { useAfterGameLoad } from "@/components/DeferImg";

// 弹窗只在打开时才用得到：各自单独成块，不放进首屏脚本（游戏页首屏少下几十 KB，和游戏引擎抢网速的东西更少）。
// 进页面几秒后（游戏页是游戏加载完之后）在后台把它们提前下好，真要弹出来时不用现等。
const LAZY = {
  AuthModal: () => import("@/components/AuthModal"),
  RedeemModal: () => import("@/components/RedeemModal"),
  SpendConfirmModal: () => import("@/components/SpendConfirmModal"),
  OutOfSunModal: () => import("@/components/OutOfSunModal"),
  ItemAdModal: () => import("@/components/ItemAdModal"),
  TaskHallModal: () => import("@/components/TaskHall"),
  InstallGuide: () => import("@/components/InstallGuide"),
  ShareSheet: () => import("@/components/ShareSheet"),
};
const AuthModal = dynamic(LAZY.AuthModal, { ssr: false });
const RedeemModal = dynamic(LAZY.RedeemModal, { ssr: false });
const SpendConfirmModal = dynamic(LAZY.SpendConfirmModal, { ssr: false });
const OutOfSunModal = dynamic(LAZY.OutOfSunModal, { ssr: false });
const ItemAdModal = dynamic(LAZY.ItemAdModal, { ssr: false });
const TaskHallModal = dynamic(LAZY.TaskHallModal, { ssr: false });
const InstallGuide = dynamic(LAZY.InstallGuide, { ssr: false });
const ShareSheet = dynamic(LAZY.ShareSheet, { ssr: false });

/** 空闲时把弹窗的脚本提前下好 */
function WarmModals() {
  const ready = useAfterGameLoad();
  useEffect(() => {
    if (!ready) return;
    const t = window.setTimeout(() => { for (const load of Object.values(LAZY)) void load().catch(() => undefined); }, 8000);
    return () => window.clearTimeout(t);
  }, [ready]);
  return null;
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
  const [spend, setSpend] = useState<{ prompt: SpendPrompt; resolve: (ok: boolean | "ad") => void } | null>(null);
  const [guide, setGuide] = useState(false);
  const [shareOpen, setShareOpen] = useState<ShareOpen | null>(null);
  const [noSun, setNoSun] = useState<{ info: OutOfSunInfo; resolve: (retry: boolean) => void } | null>(null);
  const [itemAd, setItemAd] = useState<{ req: ItemAdRequest; resolve: (o: ItemAdOutcome) => void } | null>(null);
  const [tasks, setTasks] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const toastTimer = useRef<number | undefined>(undefined);
  // 背景音乐只在大厅页面放；游戏页由游戏自己放音乐
  const pathname = usePathname();
  useLobbyMusic(!/^(\/hi)?\/game\//.test(pathname));
  useEffect(() => { (window as unknown as { __lobbyMusicPlaying?: () => boolean }).__lobbyMusicPlaying = musicPlaying; }, []);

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
    const prompt = takeInstallPrompt();
    if (prompt) await prompt.prompt();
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
  const [festival, setFestival] = useState(false);
  const openFestival = useCallback(() => { if (SERVER_WALLET) setFestival(true); }, []);
  const openRedeem = useCallback(() => setRedeem((prev) => { prev?.resolve?.(false); return {}; }), []);
  const promptRedeem = useCallback((need: SpendPrompt) => new Promise<boolean>((resolve) => setRedeem((prev) => { prev?.resolve?.(false); return { need, resolve }; })), []);
  const confirmSpend = useCallback((prompt: SpendPrompt) => new Promise<boolean | "ad">((resolve) => setSpend((prev) => { prev?.resolve(false); return { prompt, resolve }; })), []);
  const outOfSun = useCallback((info: OutOfSunInfo) => new Promise<boolean>((resolve) => setNoSun((prev) => { prev?.resolve(false); return { info, resolve }; })), []);
  const watchItemAd = useCallback((req: ItemAdRequest) => new Promise<ItemAdOutcome>((resolve) => setItemAd((prev) => { prev?.resolve("cancelled"); return { req, resolve }; })), []);
  // 升了军衔才提示（每局都弹经验会很吵）
  const playEnded = useCallback((r: EndPlayResult, lang: Lang) => { if (r.xp.leveledUp) { const k = rankOf(r.xp.level); toast({ en: `Rank up! ${k.en}`, hi: `रैंक बढ़ी! ${k.hi}`, hl: `Rank badh gayi! ${k.en}` }[lang]); }; }, [toast]);
  const share = useCallback((req: ShareOpen) => setShareOpen(req), []);
  // 分享面板不暂停游戏：好友对战里时间照走，暂停也没用
  const modalOpen = !!auth || !!redeem || !!spend || !!noSun || !!itemAd || guide || tasks || festival;

  return (
    <I18nProvider>
      <UICtx.Provider value={{ openAuth, openRedeem, openTasks, openFestival, install, toast, confirmSpend, promptRedeem, outOfSun, watchItemAd, playEnded, share, modalOpen }}>
        {children}
        <TelegramBridge />
        <WarmModals />
        <Tracking />
        {SERVER_WALLET && <AccountLangSync />}
        <PopupLayer>
        <CoinBurst />
        {SERVER_WALLET && <PlayerCardHost />}
        {auth && <AuthModal open={auth} onClose={() => setAuth(null)} />}
        {spend && <SpendConfirmModal prompt={spend.prompt} onClose={(ok) => { spend.resolve(ok); setSpend(null); }} />}
        {noSun && <OutOfSunModal info={noSun.info} onClose={(retry) => { noSun.resolve(retry); setNoSun(null); }} />}
        {itemAd && <ItemAdModal req={itemAd.req} onClose={(o) => { itemAd.resolve(o); setItemAd(null); }} />}
        {tasks && <TaskHallModal onClose={() => setTasks(false)} />}
        {festival && <FestivalModal onClose={() => setFestival(false)} />}
        {redeem && <RedeemModal need={redeem.need} onClose={(redeemed) => { redeem.resolve?.(redeemed); setRedeem(null); }} />}
        {guide && <InstallGuide onClose={() => setGuide(false)} />}
        {shareOpen && <ShareSheet open={shareOpen} onClose={() => setShareOpen(null)} />}
        {SERVER_WALLET && <RegionGate />}
        {toastMsg && <div className="fixed inset-x-0 bottom-6 z-[80] mx-auto w-fit max-w-[90vw] rounded-full border border-[#2f4a82] bg-[#1e3160] px-5 py-3 text-xs font-bold text-[#ffc93c] shadow-2xl"><SunText text={toastMsg} /></div>}
        </PopupLayer>
      </UICtx.Provider>
    </I18nProvider>
  );
}
