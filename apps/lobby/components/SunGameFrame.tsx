"use client";
// 接了阳光 SDK 的自研游戏的 iframe。大厅这一侧用 SunHost 处理游戏发来的
// khelo24:* 消息（协议见 docs/contracts/sdk-protocol.md）：
// 游戏只报"要买什么道具"，价格由钱包后端决定，确认弹窗和余额不足引导都在大厅完成。
// 它取代了原来的 GameBridge.tsx + khelo-bridge.js（那一版由游戏自己报 Sun 数额）。
import { useEffect, useRef } from "react";
import { SunHost, iframeChannel, type PlayStep, type ProgressPayload, type SpendPrompt } from "@khelo/sun-sdk";
import { useI18n } from "@/lib/i18n";
import { getBalance, useStore } from "@/lib/store";
import { saveScope } from "@/lib/save-scope";
import { getWalletBackend } from "@/lib/sun-wallet";
import { useUI } from "@/lib/ui";
import { PLAY_END_EVENT, type PlayEndDetail } from "@/lib/records";

type Props = {
  gameId: string; iframeUrl: string; devUrl?: string; title: string; onLoad?: () => void;
  onProgress?: (p: ProgressPayload) => void;
  /** 一局结束（弹窗广告用） */
  onGameOver?: (p: ProgressPayload) => void;
  /** 新玩家走到了哪一步（统计用） */
  onStep?: (step: PlayStep) => void;
  /**
   * 要花 Sun 但余额不够（prompt 有值）、或游戏要打开兑换窗口（prompt 为 null）时先问大厅。
   * 返回 null = 照常弹兑换窗口；返回 Promise = 大厅自己处理（游客：挡住要求注册），
   * 结果和 promptRedeem 一样：true = 现在可能够了（登录拿到注册奖励 / 兑换了 Key），再查一次余额。
   */
  onOutOfSun?: (prompt: SpendPrompt | null) => Promise<boolean> | null;
  /** 要弹扣费确认前先问大厅：返回 null = 照常确认；Promise = 游客要先注册，true = 已注册，接着确认 */
  onBeforeSpend?: (prompt: SpendPrompt) => Promise<boolean> | null;
  /** 大厅要求暂停（例如游客试玩额度用完、弹窗广告） */ paused?: boolean;
};

/** 存档范围，前缀 t: 表示来自登录 token，n: 表示还没有 token */
function scopeWithToken(): string {
  let tok = "";
  try { tok = localStorage.getItem("k24_sun_token") ?? ""; } catch { /* 无痕模式 */ }
  return (/^v\d+\.[^.]+\./.test(tok) ? "t:" : "n:") + saveScope();
}

export default function SunGameFrame({ gameId, iframeUrl, devUrl, title, onLoad, onProgress, onGameOver, onStep, onOutOfSun, onBeforeSpend, paused = false }: Props) {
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
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;
  const onGameOverRef = useRef(onGameOver);
  onGameOverRef.current = onGameOver;
  const onStepRef = useRef(onStep);
  onStepRef.current = onStep;
  const onOutOfSunRef = useRef(onOutOfSun);
  onOutOfSunRef.current = onOutOfSun;
  const onBeforeSpendRef = useRef(onBeforeSpend);
  onBeforeSpendRef.current = onBeforeSpend;
  // 换了账号（登录、登出、注册别的号）就重新加载游戏，让游戏读新账号自己的存档
  // 例外：第一次打开时还没有登录 token（存档范围是 anon 或本地 k24_session），随后自动游客登录拿到 id，
  // 这一步不重载（之前本来就是新存档，之后的保存会写进新 id 名下）。以前只认 anon，
  // 新访客的大厅会先写一个 k24_session，结果每个新访客（广告进来的都是）游戏都要加载两遍。
  const account = useStore(scopeWithToken, "");
  const scopeRef = useRef({ acct: "", key: "" });
  if (account !== scopeRef.current.acct) {
    const prev = scopeRef.current;
    scopeRef.current = { acct: account, key: prev.acct.startsWith("n:") && prev.key ? prev.key : account };
  }
  const reloadKey = scopeRef.current.key;

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe || !reloadKey) return; // 账号还没读出来：等一下再加载，免得游戏加载两次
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
        confirmSpend: async (p) => ((await onBeforeSpendRef.current?.(p)) ?? true) && uiRef.current.confirmSpend(p),
        promptRedeem: (p) => onOutOfSunRef.current?.(p) ?? uiRef.current.promptRedeem(p),
        openRedeem: () => { if (!onOutOfSunRef.current?.(null)) uiRef.current.openRedeem(); },
        share: (req) => uiRef.current.share(req),
        outOfSun: (info) => uiRef.current.outOfSun(info),
        watchItemAd: (req) => uiRef.current.watchItemAd(req),
      },
      onPlayEnd: (r) => {
        uiRef.current.playEnded(r);
        // 记录榜（RecordBoard）据此刷新、提示破纪录
        if (r.ok) window.dispatchEvent(new CustomEvent<PlayEndDetail>(PLAY_END_EVENT, { detail: { gameId, best: r.best, leveledUp: r.xp.leveledUp } }));
      },
      onProgress: (p) => onProgressRef.current?.(p),
      onGameOver: (p) => { onProgressRef.current?.(p); onGameOverRef.current?.(p); },
      onStep: (s) => onStepRef.current?.(s),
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
  }, [gameId, iframeUrl, devUrl, reloadKey]);

  // 切换语言时通知游戏
  useEffect(() => {
    if (loadedRef.current) hostRef.current?.pushLang(lang === "hi" ? "hi" : "en");
  }, [lang]);

  // 大厅有弹窗（登录、兑换、确认）或要求暂停（游客额度用完）时暂停游戏
  const hold = ui.modalOpen || paused;
  const holdRef = useRef(hold);
  holdRef.current = hold;
  useEffect(() => {
    if (!loadedRef.current) return;
    if (hold) hostRef.current?.pause();
    else hostRef.current?.resume();
  }, [hold]);

  return (
    <iframe
      ref={iframeRef}
      title={title}
      data-testid="game-frame"
      onLoad={() => {
        if (!iframeRef.current?.src) return;
        loadedRef.current = true;
        if (holdRef.current) hostRef.current?.pause();
        onLoadRef.current?.();
      }}
      className="h-full w-full border-0"
      allow="autoplay; fullscreen; gamepad; accelerometer; gyroscope; clipboard-write; web-share"
      allowFullScreen
    />
  );
}
