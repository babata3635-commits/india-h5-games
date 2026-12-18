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
  poster?: string;
  exclusive?: boolean;
};

// KHELO24 exclusive first-party games, self-hosted under /games/<slug>/.
// Pinned to the top of the catalog so they lead the Top 5 rail.
const exclusiveGames: GameDefinition[] = [
  {
    slug: "cricket-3d",
    title: "Cricket 3D Championship",
    hindiTitle: "क्रिकेट 3D चैंपियनशिप",
    category: "Cricket",
    emoji: "🏏",
    accent: "#ff9a3d",
    thumb: "/games/cricket-3d/cover.svg",
    poster: "/games/cricket-3d/poster.svg",
    description: "Step onto a real 3D cricket field. Pick Bat, Ball or Stump in this fast tactical duel against the computer — win the mind game, break the stumps, climb your own scoreboard. Revive instantly with Sun when you lose.",
    hindiDescription: "असली 3D क्रिकेट मैदान पर उतरें। कंप्यूटर के खिलाफ तेज़ टैक्टिकल द्वंद्व में Bat, Ball या Stump चुनें — माइंड गेम जीतें, स्टंप तोड़ें और अपना स्कोरबोर्ड आगे बढ़ाएँ। हारने पर Sun से तुरंत वापस आएँ।",
    type: "local",
    provider: "KHELO24",
    iframeUrl: "/games/cricket-3d/index.html",
    views: "Hot",
    tags: ["cricket", "3d", "sports", "exclusive"],
    tagline: "3D cricket mind-game — Bat, Ball or Stump, beat the AI in seconds.",
    orientation: "landscape",
    compliance: "Exclusive · Sun VIP",
    exclusive: true,
  },
  {
    slug: "ludo-3d",
    title: "Ludo 3D Royal",
    hindiTitle: "लूडो 3D रॉयल",
    category: "Ludo & Board",
    emoji: "🎲",
    accent: "#c9a13d",
    thumb: "/games/ludo-3d/cover.svg",
    poster: "/games/ludo-3d/poster.svg",
    description: "The classic Indian board game reborn in true 3D. Play Pass & Play with family or battle AI bots, rotate the board, zoom the dice and race all four tokens home. Buy the Lucky 6 dice with Sun when luck runs dry.",
    hindiDescription: "क्लासिक भारतीय बोर्ड गेम अब असली 3D में। परिवार के साथ Pass & Play खेलें या AI बॉट्स से मुकाबला करें, बोर्ड घुमाएँ, पासा ज़ूम करें और चारों गोटी घर पहुँचाएँ। किस्मत साथ छोड़े तो Sun से Lucky 6 पासा खरीदें।",
    type: "local",
    provider: "KHELO24",
    iframeUrl: "/games/ludo-3d/index.html",
    views: "Hot",
    tags: ["ludo", "board", "3d", "family", "exclusive"],
    tagline: "India's favourite board game in full 3D — vs friends or bots.",
    orientation: "landscape",
    compliance: "Exclusive · Sun VIP",
    exclusive: true,
  },
  {
    slug: "sniper-arena",
    title: "Sniper Arena Range",
    hindiTitle: "स्नाइपर एरिना रेंज",
    category: "Shooting",
    emoji: "🎯",
    accent: "#e33224",
    thumb: "/games/sniper-arena/cover.svg",
    poster: "/games/sniper-arena/poster.svg",
    description: "A pure aim trainer rebuilt from the classic Flash hit: four weapons with real recoil, spread and piercing, 60-second rounds, combo multipliers and gold time bonuses. Swap to Shotgun or Sniper with Sun, and buy extra seconds when the clock runs dry.",
    hindiDescription: "क्लासिक फ्लैश हिट से दोबारा बना शुद्ध एिम ट्रेनर: चार हथियार, असली रिकॉइल, स्प्रेड और पियर्सिंग, 60 सेकंड के राउंड, कॉम्बो मल्टीप्लायर और गोल्ड टाइम बोनस। Sun से शॉटगन/स्नाइपर लें और समय खत्म होने पर और सेकंड खरीदें।",
    type: "local",
    provider: "KHELO24",
    iframeUrl: "/games/sniper-arena/public/index.html",
    views: "Hot",
    tags: ["shooting", "sniper", "aim", "exclusive"],
    tagline: "4-weapon shooting range — combos, recoil and 60-second sprints.",
    orientation: "landscape",
    compliance: "Exclusive · Sun VIP",
    exclusive: true,
  },
];

// Catalog = 50 verified GameMonetize games (specific game-ID URLs + real thumbnails).
// Demo/emoji games were removed on purpose.
import feedReal from "./games-feed.real.json";
export const games: GameDefinition[] = [
  ...exclusiveGames,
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
