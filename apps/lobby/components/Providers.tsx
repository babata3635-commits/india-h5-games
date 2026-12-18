"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { I18nProvider, useI18n } from "@/lib/i18n";
import { UICtx } from "@/lib/ui";
import AuthModal from "@/components/AuthModal";
import RedeemModal from "@/components/RedeemModal";
import CoinBurst from "@/components/CoinBurst";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function InstallGuide({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  return (
    <div className="fixed inset-0 z-[65] grid place-items-end bg-black/70 sm:place-items-center" onClick={onClose}>
      <div className="w-full max-w-sm rounded-t-3xl border border-[#3b2d60] bg-[#17131f] p-6 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="text-3xl">📲</div>
        <h3 className="mt-2 text-lg font-black text-white">{t("installTitle")}</h3>
        <p className="mt-2 text-sm leading-6 text-[#aaa0bf]">{t("installGuide")}</p>
        <button onClick={onClose} className="mt-5 w-full rounded-xl bg-gradient-to-r from-[#f6c453] to-[#e755a7] py-3 text-sm font-black text-white">{t("gotIt")}</button>
      </div>
    </div>
  );
}

export default function Providers({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState(false);
  const [redeem, setRedeem] = useState(false);
  const [guide, setGuide] = useState(false);
  const [toastMsg, setToastMsg] = useState("");
  const deferred = useRef<InstallPromptEvent | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); deferred.current = e as InstallPromptEvent; };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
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
  const openAuth = useCallback(() => setAuth(true), []);
  const openRedeem = useCallback(() => setRedeem(true), []);

  return (
    <I18nProvider>
      <UICtx.Provider value={{ openAuth, openRedeem, install, toast }}>
        {children}
        <CoinBurst />
        {auth && <AuthModal onClose={() => setAuth(false)} />}
        {redeem && <RedeemModal onClose={() => setRedeem(false)} />}
        {guide && <InstallGuide onClose={() => setGuide(false)} />}
        {toastMsg && <div className="fixed inset-x-0 bottom-6 z-[80] mx-auto w-fit max-w-[90vw] rounded-full border border-[#3b2d60] bg-[#241d31] px-5 py-3 text-xs font-bold text-[#f6c453] shadow-2xl">{toastMsg}</div>}
      </UICtx.Provider>
    </I18nProvider>
  );
}
