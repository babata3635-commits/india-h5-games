"use client";
// 接了阳光 SDK 的自研游戏的 iframe。大厅这一侧用 SunHost 处理游戏发来的
// khelo24:* 消息（协议见 docs/contracts/sdk-protocol.md）：
// 游戏只报"要买什么道具"，价格由钱包后端决定，确认弹窗和余额不足引导都在大厅完成。
// 它取代了原来的 GameBridge.tsx + khelo-bridge.js（那一版由游戏自己报 Sun 数额）。
import { useEffect, useRef } from "react";
import { SunHost, iframeChannel } from "@khelo/sun-sdk";
import { useI18n } from "@/lib/i18n";
import { getBalance } from "@/lib/store";
import { getWalletBackend } from "@/lib/sun-wallet";
import { useUI } from "@/lib/ui";

type Props = { gameId: string; iframeUrl: string; devUrl?: string; title: string; onLoad?: () => void };

export default function SunGameFrame({ gameId, iframeUrl, devUrl, title, onLoad }: Props) {
  const ui = useUI();
  const { lang } = useI18n();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const hostRef = useRef<SunHost | null>(null);
  const loadedRef = useRef(false);
  // 放进 ref：弹窗状态、语言变化时不重建 SunHost（重建会让游戏重新加载）
  const uiRef = useRef(ui);
  uiRef.current = ui;
  const langRef = useRef(lang);
  langRef.current = lang;
  const onLoadRef = useRef(onLoad);
  onLoadRef.current = onLoad;

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const base = process.env.NODE_ENV === "development" && devUrl ? devUrl : new URL(iframeUrl, window.location.origin).toString();
    const url = new URL(base);
    url.searchParams.set("host", window.location.origin);
    url.searchParams.set("lang", langRef.current === "hi" ? "hi" : "en");
    // 好友的邀请链接 /game/<slug>?room=XXXXXX：房间码交给游戏，游戏直接进房间
    const room = new URLSearchParams(window.location.search).get("room");
    if (room && /^[A-Za-z0-9]{6}$/.test(room)) url.searchParams.set("room", room.toUpperCase());

    // 先建好 SunHost 再设置 iframe 地址，保证不会漏掉游戏的 init 消息
    const host = new SunHost({
      gameId,
      channel: iframeChannel(iframe, url.origin),
      wallet: getWalletBackend(),
      ui: {
        confirmSpend: (p) => uiRef.current.confirmSpend(p),
        promptRedeem: (p) => uiRef.current.promptRedeem(p),
        openRedeem: () => uiRef.current.openRedeem(),
        share: (req) => uiRef.current.share(req),
      },
      onError: (e) => console.warn("[khelo24] SunHost error", e),
    });
    hostRef.current = host;
    const pushBalance = () => host.pushBalance(getBalance());
    window.addEventListener("sun:balance", pushBalance);
    iframe.src = url.toString();

    return () => {
      window.removeEventListener("sun:balance", pushBalance);
      host.destroy();
      hostRef.current = null;
      loadedRef.current = false;
      iframe.removeAttribute("src");
    };
  }, [gameId, iframeUrl, devUrl]);

  // 切换语言时通知游戏
  useEffect(() => {
    if (loadedRef.current) hostRef.current?.pushLang(lang === "hi" ? "hi" : "en");
  }, [lang]);

  // 大厅有弹窗（登录、兑换、确认）时暂停游戏
  useEffect(() => {
    if (!loadedRef.current) return;
    if (ui.modalOpen) hostRef.current?.pause();
    else hostRef.current?.resume();
  }, [ui.modalOpen]);

  return (
    <iframe
      ref={iframeRef}
      title={title}
      data-testid="game-frame"
      onLoad={() => {
        if (!iframeRef.current?.src) return;
        loadedRef.current = true;
        onLoadRef.current?.();
      }}
      className="h-full w-full border-0"
      allow="autoplay; fullscreen; gamepad; accelerometer; gyroscope; clipboard-write; web-share"
      allowFullScreen
    />
  );
}
