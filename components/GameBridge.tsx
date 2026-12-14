"use client";
// Parent-side bridge for exclusive local games. Listens for Sun-value item
// purchases posted from the game iframe, validates the wallet, writes the
// transaction, and opens the recharge guide when the balance is short.
import { useEffect } from "react";
import { addSun, getBalance } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { useI18n } from "@/lib/i18n";

type SpendMsg = { type: "khelo24:spend"; id: string; sun: number; note?: string };
type HelloMsg = { type: "khelo24:hello" };
type Lang = "en" | "hi" | "zh";

const TEXTS: Record<Lang, { spent: (sun: number) => string; low: string }> = {
  en: { spent: (sun) => `−☀ ${sun.toLocaleString("en-IN")} Sun spent`, low: "Not enough Sun Value" },
  hi: { spent: (sun) => `−☀ ${sun.toLocaleString("en-IN")} Sun खर्च हुए`, low: "Sun Value पर्याप्त नहीं है" },
  zh: { spent: (sun) => `已消耗 ☀ ${sun.toLocaleString("en-IN")} 阳光值`, low: "阳光值不足" },
};

function postToGame(msg: Record<string, unknown>) {
  const frame = document.querySelector<HTMLIFrameElement>("iframe[title]");
  if (frame?.contentWindow) frame.contentWindow.postMessage(msg, "*");
}

export default function GameBridge() {
  const { toast, openAuth } = useUI();

  useEffect(() => {
    function pushBalance() {
      postToGame({ type: "khelo24:balance", balance: getBalance() });
    }
    function onMessage(e: MessageEvent) {
      const d = e.data as SpendMsg | HelloMsg | { type?: string };
      if (!d || typeof d !== "object") return;
      if ((d as HelloMsg).type === "khelo24:hello") { pushBalance(); return; }
      if ((d as SpendMsg).type !== "khelo24:spend") return;
      const { id, sun, note } = d as SpendMsg;
      if (typeof sun !== "number" || sun <= 0 || !id) return;
      const lang = (localStorage.getItem("k24_lang") || "en") as Lang;
      const T = TEXTS[lang] || TEXTS.en;
      if (getBalance() < sun) {
        toast(T.low);
        postToGame({ type: "khelo24:spend:result", id, ok: false, balance: getBalance(), reason: "insufficient" });
        // Insufficient balance → straight to the /recharge guide
        window.location.assign("/recharge");
        return;
      }
      addSun(-sun, { type: "item", note: `Game item: ${note || id}` });
      toast(T.spent(sun));
      postToGame({ type: "khelo24:spend:result", id, ok: true, balance: getBalance() });
    }
    window.addEventListener("message", onMessage);
    window.addEventListener("sun:balance", pushBalance);
    pushBalance();
    return () => { window.removeEventListener("message", onMessage); window.removeEventListener("sun:balance", pushBalance); };
  }, [toast, openAuth]);

  return null;
}
