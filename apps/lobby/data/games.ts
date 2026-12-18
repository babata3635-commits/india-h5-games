export type GameCategory = "Cricket" | "Ludo & Board" | "Action" | "Racing" | "Puzzle" | "Shooting" | "Prediction";
export type GameDefinition = {
  slug: string;
  title: string;
  hindiTitle: string;
  category: GameCategory;
  emoji: string;
  accent: string;
  thumb?: string;
  url?: string;
  description: string;
  hindiDescription: string;
  type: "internal" | "external" | "local";
  component?: "super-six-cricket" | "2048" | "super-over-predictor";
  provider?: "GameMonetize" | "GameDistribution" | "Local" | "KHELO24";
  iframeUrl?: string;
  views?: string;
  tags?: string[];
  tagline?: string;
  orientation?: "portrait" | "landscape";
  compliance?: string;
  poster?: string;
  /** 首页轮播横幅（2:1，无文字） */
  banner?: string;
  exclusive?: boolean;
  /** 接了阳光 SDK 的自研游戏：SunSDK.init 用的 gameId */
  sdkGameId?: string;
  /** 本地开发时游戏 dev server 的地址（pnpm dev） */
  devUrl?: string;
};

// KHELO24 自研游戏：自托管在 /games/<slug>/，通过阳光 SDK（@khelo/sun-sdk）花 Sun。
// 排在目录最前面。sdkGameId 必须和游戏里 SunSDK.init({ gameId }) 用的一致。
// 之前的 cricket-3d / ludo-3d / sniper-arena 因来源许可证问题已下线。
const exclusiveGames: GameDefinition[] = [
  {
    slug: "sun-runner",
    title: "Sun Runner",
    hindiTitle: "सन रनर",
    category: "Action",
    emoji: "🦊",
    accent: "#ff8a2a",
    description: "Dash through the evening bazaar, hop over pots and crates, duck under birds and grab every sun on the way. Crash? Revive on the spot with Sun and keep your run alive.",
    hindiDescription: "शाम के बाज़ार में दौड़ें, गमलों और टोकरियों के ऊपर से कूदें, चिड़ियों से बचें और रास्ते का हर सूरज बटोरें। टकरा गए? Sun से वहीं रिवाइव करें और दौड़ जारी रखें।",
    type: "local",
    provider: "KHELO24",
    iframeUrl: "/games/sun-runner-demo/index.html",
    devUrl: "http://localhost:5174/",
    sdkGameId: "sun-runner-demo",
    views: "New",
    tags: ["runner", "arcade", "exclusive"],
    tagline: "One-tap bazaar runner — double jump, grab suns, revive with Sun.",
    orientation: "portrait",
    compliance: "Exclusive · Sun",
    exclusive: true,
  },
];

// Catalog = 50 verified GameMonetize games (specific game-ID URLs + real thumbnails).
// Demo/emoji games were removed on purpose.
import feedReal from "./games-feed.real.json";
import { GAME_ART } from "@/lib/game-art";
// 自研游戏的封面、横幅、海报按 slug 自动带上（见 lib/game-art.ts）
const withArt = (g: GameDefinition): GameDefinition => {
  const art = GAME_ART[g.slug];
  return art ? { ...g, thumb: art.cover, banner: art.banner, poster: art.poster } : g;
};
export const games: GameDefinition[] = [
  ...exclusiveGames.map(withArt),
  ...(feedReal as GameDefinition[]).map((g) => ({
    ...g,
    type: "external" as const,
    provider: "GameMonetize" as const,
    orientation: "landscape" as const,
    views: g.views || "New",
    accent: g.accent || "#7c5cff",
  })),
];
export const allGames: GameDefinition[] = games;
export function getGame(slug: string) { return allGames.find((game) => game.slug === slug); }
