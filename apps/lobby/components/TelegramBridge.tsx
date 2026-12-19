"use client";
// Telegram Mini App 入口（机器人注册好后在 BotFather 里把 Mini App 地址设成大厅首页即可）：
// - 在 Telegram 里打开时加载官方 telegram-web-app.js，展开成全屏；
// - t.me/<bot>/<app>?startapp=blocks_ABC234 打开后跳到对应游戏并进房间（startapp=goti 只打开游戏）。
// 不在 Telegram 里时什么都不做。
import { useEffect } from "react";
import { useRouter } from "next/navigation";

type TgWebApp = { ready(): void; expand(): void; initDataUnsafe?: { start_param?: string } };

export function parseStartParam(v: string | null | undefined): { slug: string; room?: string } | null {
  const m = /^([a-z0-9-]{2,40})(?:_([A-HJKMNP-Z2-9]{6}))?$/.exec(v ?? "");
  return m ? { slug: m[1]!, room: m[2] } : null;
}

export default function TelegramBridge() {
  const router = useRouter();
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const inTg = /tgWebApp/.test(window.location.hash) || q.has("tgWebAppStartParam");
    if (!inTg) return;
    const go = (param: string | null | undefined) => {
      const p = parseStartParam(param);
      if (p) router.replace(`/game/${p.slug}${p.room ? `?room=${p.room}` : ""}`);
    };
    go(q.get("tgWebAppStartParam"));
    const s = document.createElement("script");
    s.src = "https://telegram.org/js/telegram-web-app.js";
    s.async = true;
    s.onload = () => {
      const tg = (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram?.WebApp;
      tg?.ready();
      tg?.expand();
      if (!q.has("tgWebAppStartParam")) go(tg?.initDataUnsafe?.start_param);
    };
    document.head.appendChild(s);
  }, [router]);
  return null;
}
