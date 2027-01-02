"use client";
// 分享面板：游戏里点“邀请好友”或“分享分数”时弹出（SDK 的 share 消息，见 SunGameFrame）。
// WhatsApp / Telegram 发链接（聊天里显示封面预览卡）；晒分数时另外生成一张分数图卡，
// 支持系统分享（可发到 Instagram Stories、WhatsApp 状态）和下载。
import { track } from "@/lib/track";
import { useEffect, useMemo, useState } from "react";
import { getGame } from "@/data/games";
import { serverMe } from "@/lib/account";
import { useI18n, type Lang } from "@/lib/i18n";
import { shareTitle, shareUrl, shareable, type ShareInfo } from "@/lib/share";
import { getUser } from "@/lib/store";
import { useBackClose } from "@/lib/back-close";
import { shareFestival } from "@/lib/festival";

export type ShareOpen = ShareInfo & { gameId: string };

const TEXT: Record<Lang, Record<string, string>> = {
  en: {
    invite: "Invite friends",
    score: "Share your score",
    room: "Room code",
    whatsapp: "WhatsApp",
    telegram: "Telegram",
    more: "More…",
    copy: "Copy link",
    copied: "Link copied",
    image: "Share image",
    download: "Save image",
    hint: "Friends tap the link and play right in their browser. No download.",
    making: "Making your score card…",
  },
  hi: {
    invite: "दोस्तों को बुलाएँ",
    score: "अपना स्कोर शेयर करें",
    room: "रूम कोड",
    whatsapp: "WhatsApp",
    telegram: "Telegram",
    more: "और…",
    copy: "लिंक कॉपी करें",
    copied: "लिंक कॉपी हो गया",
    image: "फ़ोटो शेयर करें",
    download: "फ़ोटो सेव करें",
    hint: "दोस्त लिंक पर टैप करके सीधे ब्राउज़र में खेल सकते हैं। डाउनलोड की ज़रूरत नहीं।",
    making: "स्कोर कार्ड बन रहा है…",
  },
  hl: {
    invite: "Doston ko bulao",
    score: "Apna score share karo",
    room: "Room code",
    whatsapp: "WhatsApp",
    telegram: "Telegram",
    more: "Aur…",
    copy: "Link copy karo",
    copied: "Link copy ho gaya",
    image: "Photo share karo",
    download: "Photo save karo",
    hint: "Dost link tap karke seedha browser mein khel sakte hain. Download nahi chahiye.",
    making: "Score card ban raha hai…",
  },
};

/** 设了 NEXT_PUBLIC_TG_APP（例如 khelo24bot/play）时，Telegram 里分享 Mini App 链接，点开直接在 Telegram 里玩 */
const TG_APP = (process.env.NEXT_PUBLIC_TG_APP ?? "").replace(/^https?:\/\/t\.me\//, "").replace(/^\/|\/$/g, "");

export function myShareName(): string {
  const me = serverMe();
  const pid = me?.playerId;
  return (me?.nickname || me?.username || (pid ? `Player ${pid.slice(-4)}` : "") || getUser()?.nickname || "").slice(0, 24);
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** 1080×1350 的分数图卡（适合 WhatsApp 状态、Instagram） */
async function scoreCard(slug: string, title: string, score: number, by: string, detail: string | undefined, host: string): Promise<Blob | null> {
  const W = 1080;
  const H = 1350;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  if (!g) return null;
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  g.fillStyle = "#1a1030";
  g.fillRect(0, 0, W, H);
  try {
    const img = await loadImage(`/posters/${slug}.webp`);
    const s = Math.max(W / img.width, H / img.height);
    g.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
  } catch {
    /* 没有海报就用纯色底 */
  }
  // 海报下半部分有游戏标题字样：压暗，免得和分数叠在一起
  const grad = g.createLinearGradient(0, H * 0.25, 0, H);
  grad.addColorStop(0, "rgba(15,11,21,0)");
  grad.addColorStop(0.3, "rgba(15,11,21,0.93)");
  grad.addColorStop(1, "rgba(15,11,21,1)");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  g.textAlign = "center";
  g.fillStyle = "#ffc93c";
  g.font = `900 64px ${font}`;
  g.fillText(title, W / 2, H - 560, W - 120);
  g.fillStyle = "#ffffff";
  g.font = `700 40px ${font}`;
  g.fillText(by ? `${by}'s score` : "My score", W / 2, H - 470, W - 120);
  g.font = `900 200px ${font}`;
  g.shadowColor = "rgba(255,201,60,0.6)";
  g.shadowBlur = 40;
  g.fillText(score.toLocaleString("en-IN"), W / 2, H - 270, W - 100);
  g.shadowBlur = 0;
  if (detail) {
    g.fillStyle = "#d9cdf0";
    g.font = `700 38px ${font}`;
    g.fillText(detail, W / 2, H - 190, W - 120);
  }
  g.fillStyle = "#ffc93c";
  g.font = `800 44px ${font}`;
  g.fillText(`Can you beat me? Play free at ${host}`, W / 2, H - 90, W - 100);
  return new Promise((r) => c.toBlob((b) => r(b), "image/png"));
}

export default function ShareSheet({ open, onClose }: { open: ShareOpen; onClose: () => void }) {
  useBackClose(true, onClose);
  const { lang } = useI18n();
  const T = TEXT[lang] ?? TEXT.en;
  const game = getGame(open.gameId);
  const by = useMemo(myShareName, []);
  const info: ShareInfo = { ...open, by };
  const [card, setCard] = useState<{ blob: Blob; url: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const link = game ? shareUrl(window.location.origin, game.slug, info) : window.location.origin;
  const linkVia = (via: string) => (game ? shareUrl(window.location.origin, game.slug, info, via) : link);
  const tgLink =
    TG_APP && game
      ? `https://t.me/${TG_APP}?startapp=${encodeURIComponent(open.kind === "room" && open.room ? `${game.slug}_${open.room}` : game.slug)}`
      : linkVia("telegram");
  const text = game ? shareTitle(game, info, lang) : "";

  useEffect(() => {
    if (open.kind !== "score" || !game) return;
    let gone = false;
    let made: string | null = null;
    void scoreCard(game.slug, game.title, open.score ?? 0, by, open.detail, window.location.host).then((blob) => {
      if (!blob || gone) return;
      made = URL.createObjectURL(blob);
      setCard({ blob, url: made });
    });
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [open, game, by]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!shareable(game)) return null;
  const nav = typeof navigator !== "undefined" ? (navigator as Navigator & { canShare?: (d: ShareData) => boolean }) : null;
  const file = card ? new File([card.blob], `${game.slug}-score.png`, { type: "image/png" }) : null;
  const canFiles = !!(file && nav?.canShare?.({ files: [file] }));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${text} ${linkVia("copy")}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* 没有剪贴板权限 */
    }
  };
  const btn = "flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-black";

  return (
    <div className="fixed inset-0 z-[72] grid place-items-end bg-black/75 backdrop-blur-sm sm:place-items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={open.kind === "room" ? T.invite : T.score} data-testid="share-sheet" className="relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-[#3d5c98] bg-gradient-to-b from-[#1c2c58] to-[#0f1a38] p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
        <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-white/15 text-xl font-black leading-none text-white shadow-lg active:scale-95">×</button>
        <h2 className="text-xl font-black text-white">{open.kind === "room" ? T.invite : T.score}</h2>
        {open.kind === "room" ? (
          <div className="mt-4 rounded-2xl bg-black/30 p-4 text-center">
            <div className="text-xs font-bold uppercase tracking-widest text-[#a8b5d6]">{T.room}</div>
            <div data-testid="share-room" className="mt-1 text-4xl font-black tracking-[0.3em] text-[#ffc93c]">{open.room}</div>
            <div className="mt-1 text-xs text-[#a8b5d6]">{game.title}</div>
          </div>
        ) : (
          <div className="mt-4 overflow-hidden rounded-2xl bg-black/30">
            {card ? (
              <img src={card.url} alt="" className="mx-auto max-h-[42vh] w-auto" />
            ) : (
              <div className="grid h-48 place-items-center text-sm text-[#a8b5d6]">{T.making}</div>
            )}
          </div>
        )}
        <p className="mt-3 text-xs leading-5 text-[#a8b5d6]">{T.hint}</p>
        <div className="mt-4 grid grid-cols-2 gap-3" onClickCapture={(e) => {
          const el = (e.target as HTMLElement).closest("a,button");
          if (el) { track("share", { game: game.slug, method: el.getAttribute("data-testid")?.replace("share-", "") || "native" }); void shareFestival(); }
        }}>
          <a data-testid="share-whatsapp" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${linkVia("whatsapp")}`)}`} target="_blank" rel="noopener noreferrer" className={`${btn} bg-[#25D366] text-white`}>
            <span aria-hidden>🟢</span>{T.whatsapp}
          </a>
          <a data-testid="share-telegram" href={`https://t.me/share/url?url=${encodeURIComponent(tgLink)}&text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className={`${btn} bg-[#229ED9] text-white`}>
            <span aria-hidden>✈️</span>{T.telegram}
          </a>
          {canFiles && file && (
            <button onClick={() => void nav!.share({ files: [file], text: `${text} ${linkVia("native")}` }).catch(() => undefined)} className={`${btn} col-span-2 bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] text-white`}>
              📸 {T.image}
            </button>
          )}
          {!canFiles && card && (
            <a href={card.url} download={`${game.slug}-score.png`} className={`${btn} col-span-2 bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] text-white`}>
              📸 {T.download}
            </a>
          )}
          {nav?.share && (
            <button onClick={() => void nav.share({ title: game.title, text, url: linkVia("native") }).catch(() => undefined)} className={`${btn} bg-white/10 text-white`}>
              ↗ {T.more}
            </button>
          )}
          <button data-testid="share-copy" onClick={() => void copy()} className={`${btn} bg-white/10 text-white ${nav?.share ? "" : "col-span-2"}`}>
            🔗 {copied ? T.copied : T.copy}
          </button>
        </div>
      </div>
    </div>
  );
}
