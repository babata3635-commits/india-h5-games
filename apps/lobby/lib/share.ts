// 好友对战 / 晒分数的分享链接和文案（大厅分享面板、/r/<slug> 落地页共用）。
// 链接形如 /r/blocks?room=ABC234&by=Asha 或 /r/blocks?score=1234&by=Asha，
// 落地页带 Open Graph 预览（WhatsApp / Telegram / Facebook 聊天里显示游戏封面和标题），再跳到游戏页。
import type { GameDefinition } from "@/data/games";
import type { Lang } from "@/lib/i18n";

export type ShareKind = "room" | "score";
export interface ShareInfo {
  kind: ShareKind;
  room?: string;
  score?: number;
  /** 分享人的名字（显示在预览标题里） */
  by?: string;
  detail?: string;
}

/** 竞猜类游戏不提供分享（合规风险，不主动推广） */
export function shareable(game: GameDefinition | undefined): game is GameDefinition {
  return !!game && game.category !== "Prediction";
}

export const cleanName = (s: string | null | undefined) =>
  [...(s ?? "")]
    .filter((ch) => ch.charCodeAt(0) >= 32 && ch !== "<" && ch !== ">")
    .join("")
    .trim()
    .slice(0, 24);
export const cleanRoom = (s: string | null | undefined) => {
  const v = (s ?? "").trim().toUpperCase();
  return /^[A-HJKMNP-Z2-9]{6}$/.test(v) ? v : "";
};
export const cleanScore = (s: string | number | null | undefined) => {
  const n = Math.round(Number(s));
  return Number.isFinite(n) && n >= 0 && n < 1e9 ? n : null;
};

/** via：从哪个按钮分享出去的（whatsapp / telegram / copy / native），带进 utm 参数，后台「投放数据」里能看到分享带来多少人 */
export function shareUrl(origin: string, slug: string, i: ShareInfo, via?: string): string {
  const u = new URL(`/r/${slug}`, origin);
  if (i.kind === "room" && i.room) u.searchParams.set("room", i.room);
  if (i.kind === "score" && i.score !== undefined) u.searchParams.set("score", String(i.score));
  const by = cleanName(i.by);
  if (by) u.searchParams.set("by", by);
  if (via) {
    u.searchParams.set("utm_source", "share");
    u.searchParams.set("utm_medium", via);
    u.searchParams.set("utm_campaign", i.kind === "room" ? "friend_battle" : "score");
  }
  return u.toString();
}

const fmt = (n: number) => n.toLocaleString("en-IN");

/** 预览卡标题 / 聊天里那句话（英语，印地语界面也用英语：WhatsApp 预览只抓一次，面向所有收件人） */
export function shareTitle(game: GameDefinition, i: ShareInfo, lang: Lang = "en"): string {
  const by = cleanName(i.by);
  if (lang === "hi") {
    if (i.kind === "room") return `${by || "दोस्त"} ने आपको ${game.title} मुकाबले में बुलाया है ⚔`;
    return `${by ? `${by} ने` : "मैंने"} ${game.title} में ${fmt(i.score ?? 0)} स्कोर किया — क्या आप हरा सकते हैं?`;
  }
  if (lang === "hl") {
    if (i.kind === "room") return `${by || "Ek dost"} ne tumhe ${game.title} battle mein bulaya hai ⚔`;
    return `${by ? `${by} ne` : "Maine"} ${game.title} mein ${fmt(i.score ?? 0)} score kiya — kya tum beat kar sakte ho?`;
  }
  if (i.kind === "room") return `${by || "A friend"} invited you to a ${game.title} battle ⚔`;
  return `${by ? `${by} scored` : "I scored"} ${fmt(i.score ?? 0)} in ${game.title} — can you beat it?`;
}

export function shareDescription(game: GameDefinition, i: ShareInfo): string {
  if (i.kind === "room") return `Tap to join room ${i.room} and play live. Free, no download.`;
  return `${game.tagline ?? game.title} Play free in your browser, no download.`;
}
