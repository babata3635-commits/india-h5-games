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
  component?: "super-ipl-cricket" | "2048" | "super-over-predictor";
  provider?: "GameMonetize" | "GameDistribution" | "Local" | "KHELO24";
  iframeUrl?: string;
  views?: string;
  tags?: string[];
  tagline?: string;
  orientation?: "portrait" | "landscape";
  compliance?: string;
};

// Catalog = 50 verified GameMonetize games (specific game-ID URLs + real thumbnails).
// Demo/emoji games were removed on purpose.
import feedReal from "./games-feed.real.json";
export const games: GameDefinition[] = (feedReal as GameDefinition[]).map((g, i) => ({
  ...g,
  type: "external",
  provider: "GameMonetize",
  orientation: "landscape",
  views: g.views || "New",
  accent: g.accent || "#7c5cff",
}));
export const allGames: GameDefinition[] = games;
export function getGame(slug: string) { return allGames.find((game) => game.slug === slug); }
