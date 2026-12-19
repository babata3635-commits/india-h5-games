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
  /** 这款游戏里实际能用 Sun 买的道具（详情页只列这些；不填则列出价格表里的全部） */
  sunItems?: string[];
  /** 本地开发时游戏 dev server 的地址（pnpm dev） */
  devUrl?: string;
};

// KHELO24 自研游戏：自托管在 /games/<slug>/，通过阳光 SDK（@khelo/sun-sdk）花 Sun。
// 排在目录最前面。sdkGameId 必须和游戏里 SunSDK.init({ gameId }) 用的一致。
// 之前的 cricket-3d / ludo-3d / sniper-arena 因来源许可证问题已下线。
const exclusiveGames: GameDefinition[] = [
  {
    slug: "runner",
    title: "Tiffin Dash",
    hindiTitle: "टिफ़िन डैश",
    category: "Action",
    emoji: "🍱",
    accent: "#1fa398",
    description: "Tinku has a hot tiffin to deliver and the lanes are busy! Jump over carts and puddles, slide under banners and dodge playful street dogs. Use Sun to revive and keep your best run going.",
    hindiDescription: "टिंकू को गरम टिफ़िन पहुँचाना है और गलियाँ भरी हुई हैं! ठेलों और गड्ढों के ऊपर से कूदें, बैनरों के नीचे से फिसलें और गली के कुत्तों से बचें। Sun से रिवाइव करके अपनी दौड़ जारी रखें।",
    type: "local",
    provider: "KHELO24",
    iframeUrl: "/games/runner/index.html",
    devUrl: "http://localhost:5181/",
    sdkGameId: "runner",
    sunItems: ["revive", "shield"],
    views: "New",
    tags: ["runner", "arcade", "exclusive"],
    tagline: "Run the streets and deliver lunch on time!",
    orientation: "portrait",
    compliance: "Exclusive · Sun",
    exclusive: true,
  },
  {
    slug: "match3",
    title: "Masala Match",
    hindiTitle: "मसाला मैच",
    category: "Puzzle",
    emoji: "🌶️",
    accent: "#e84a7f",
    description: "A colourful puzzle full of chillies, marigolds, mangoes and more. Match three or more to clear jelly, break crates and reach the goal before you run out of moves. Stuck? Use Sun for +5 moves or a hint.",
    hindiDescription: "मिर्च, गेंदे, आम और बहुत कुछ से भरी रंगीन पहेली। तीन या ज़्यादा मिलाकर जेली साफ़ करें, पेटियाँ तोड़ें और चालें ख़त्म होने से पहले लक्ष्य पूरा करें। अटक गए? Sun से +5 चालें या हिंट लें।",
    type: "local",
    provider: "KHELO24",
    iframeUrl: "/games/match3/index.html",
    devUrl: "http://localhost:5182/",
    sdkGameId: "match3",
    sunItems: ["extra_moves", "hint", "skip_level"],
    views: "New",
    tags: ["match-3", "puzzle", "exclusive"],
    tagline: "Swap spices, clear the board, beat the level!",
    orientation: "portrait",
    compliance: "Exclusive · Sun",
    exclusive: true,
  },
  {
    slug: "cricket",
    title: "Gully Sixes",
    hindiTitle: "गली सिक्सेस",
    category: "Cricket",
    emoji: "🏏",
    accent: "#ff9f1c",
    description: "Step up to the crease in your own street match. Read the bowler, tap at the right moment and smash fours and sixes to chase down the target. Got out? Use Sun to replay the ball or revive.",
    hindiDescription: "अपनी गली के मैच में क्रीज़ पर उतरें। गेंदबाज़ को पढ़ें, सही समय पर टैप करें और चौके-छक्के लगाकर लक्ष्य का पीछा करें। आउट हो गए? Sun से गेंद दोबारा खेलें या रिवाइव करें।",
    type: "local",
    provider: "KHELO24",
    iframeUrl: "/games/cricket/index.html",
    devUrl: "http://localhost:5183/",
    sdkGameId: "cricket",
    sunItems: ["reroll", "revive", "skip_level"],
    views: "New",
    tags: ["cricket", "timing", "exclusive"],
    tagline: "Time your shot. Chase the target. Hit it out of the gully!",
    orientation: "portrait",
    compliance: "Exclusive · Sun",
    exclusive: true,
  },
  {
    slug: "hilo",
    title: "Patang Hi-Lo",
    hindiTitle: "पतंग हाई-लो",
    category: "Prediction",
    emoji: "🪁",
    accent: "#ff9f1c",
    thumb: "/covers/hilo.webp",
    description: "It's kite festival on the rooftops! Each kite shows a number from 1 to 13 — guess if the next one is higher or lower. Every right guess grows your pot; collect any time, or keep flying for more. 18+. Sun is for in-game fun only and can't be withdrawn.",
    hindiDescription: "छतों पर पतंग का त्योहार! हर पतंग पर 1 से 13 तक का नंबर है — अंदाज़ा लगाएँ अगला बड़ा होगा या छोटा। हर सही अंदाज़े पर इनाम बढ़ता है; कभी भी ले लें या और उड़ाएँ। 18+। Sun सिर्फ़ खेल के लिए है, निकाला नहीं जा सकता।",
    type: "local",
    provider: "KHELO24",
    iframeUrl: "/games/hilo/index.html",
    devUrl: "http://localhost:5186/",
    sdkGameId: "hilo",
    views: "New",
    tags: ["prediction", "kites", "exclusive", "18+"],
    tagline: "Higher or lower? Keep flying, or collect!",
    orientation: "portrait",
    compliance: "18+ · Sun only · No cash value",
    exclusive: true,
  },
  {
    slug: "rally",
    title: "Rickshaw Rally",
    hindiTitle: "रिक्शा रैली",
    category: "Prediction",
    emoji: "🛺",
    accent: "#2e9e4f",
    thumb: "/covers/rally.webp",
    description: "Four autos, one bazaar street, one finish line. Check each driver's form, pick a winner, a top-2 finish or the exact 1-2, and watch the race. Up to 4 bets per race. 18+. Sun is for in-game fun only and can't be withdrawn.",
    hindiDescription: "चार ऑटो, एक बाज़ार की सड़क, एक फ़िनिश लाइन। हर ड्राइवर की फ़ॉर्म देखें, विजेता, टॉप-2 या सही 1-2 क्रम चुनें और रेस देखें। एक रेस में 4 दांव तक। 18+। Sun सिर्फ़ खेल के लिए है, निकाला नहीं जा सकता।",
    type: "local",
    provider: "KHELO24",
    iframeUrl: "/games/rally/index.html",
    devUrl: "http://localhost:5185/",
    sdkGameId: "rally",
    views: "New",
    tags: ["prediction", "racing", "exclusive", "18+"],
    tagline: "Back your auto. Watch the race!",
    orientation: "portrait",
    compliance: "18+ · Sun only · No cash value",
    exclusive: true,
  },
  {
    slug: "mines",
    title: "Mithai Box",
    hindiTitle: "मिठाई बॉक्स",
    category: "Prediction",
    emoji: "🍬",
    accent: "#e84a7f",
    thumb: "/covers/mines.webp",
    description: "25 gift boxes at the sweet shop, and a few hide fiery chillies. Pick how many chillies, then open boxes one by one: every sweet grows your prize, a chilli takes it all. Collect any time. Golden laddoos multiply the whole prize. 18+. Sun is for in-game fun only and can't be withdrawn.",
    hindiDescription: "मिठाई की दुकान में 25 डिब्बे, कुछ में तीखी मिर्च छिपी है। मिर्चों की संख्या चुनें और एक-एक डिब्बा खोलें: हर मिठाई इनाम बढ़ाती है, मिर्च सब ले जाती है। कभी भी इनाम ले लें। सुनहरा लड्डू पूरा इनाम कई गुना कर देता है। 18+। Sun सिर्फ़ खेल के लिए है, निकाला नहीं जा सकता।",
    type: "local",
    provider: "KHELO24",
    iframeUrl: "/games/mines/index.html",
    devUrl: "http://localhost:5187/",
    sdkGameId: "mines",
    views: "New",
    tags: ["prediction", "sweets", "exclusive", "18+"],
    tagline: "Find the sweets, dodge the chillies!",
    orientation: "portrait",
    compliance: "18+ · Sun only · No cash value",
    exclusive: true,
  },
  {
    slug: "drop",
    title: "Gulal Drop",
    hindiTitle: "गुलाल ड्रॉप",
    category: "Prediction",
    emoji: "🎨",
    accent: "#7b4fc9",
    thumb: "/covers/drop.webp",
    description: "It's Holi! Drop colour balls from the pichkari, watch them bounce through the pegs and splash into a pot. Choose low, medium or high risk, drop up to 5 balls at once, and hope for a golden ball. 18+. Sun is for in-game fun only and can't be withdrawn.",
    hindiDescription: "होली है! पिचकारी से रंग की गेंदें गिराएँ, कीलों से उछलकर मटके में गिरते देखें। कम, मध्यम या ज़्यादा जोखिम चुनें, एक बार में 5 गेंदें तक गिराएँ और सुनहरी गेंद की उम्मीद रखें। 18+। Sun सिर्फ़ खेल के लिए है, निकाला नहीं जा सकता।",
    type: "local",
    provider: "KHELO24",
    iframeUrl: "/games/drop/index.html",
    devUrl: "http://localhost:5188/",
    sdkGameId: "drop",
    views: "New",
    tags: ["prediction", "holi", "exclusive", "18+"],
    tagline: "Drop the colour ball, hit the big pot!",
    orientation: "portrait",
    compliance: "18+ · Sun only · No cash value",
    exclusive: true,
  },
  {
    slug: "diya",
    title: "Diya Glow",
    hindiTitle: "दीया ग्लो",
    category: "Puzzle",
    emoji: "🪔",
    accent: "#ffc93c",
    description: "It is Diwali night and the courtyard is dark. Turn the tiles to join the strings of lights from the big brass lamp to every little diya. Fewer taps earn more stars. Stuck? Use Sun for a hint, +5 taps or to skip the level.",
    hindiDescription: "दिवाली की रात है और आँगन में अँधेरा है। टाइलें घुमाकर बड़े पीतल के दीपक से हर छोटे दीये तक रोशनी की लड़ी जोड़ें। कम टैप में ज़्यादा सितारे। अटक गए? Sun से हिंट, +5 टैप या लेवल स्किप लें।",
    type: "local",
    provider: "KHELO24",
    iframeUrl: "/games/diya/index.html",
    devUrl: "http://localhost:5184/",
    sdkGameId: "diya",
    sunItems: ["extra_moves", "hint", "skip_level"],
    views: "New",
    tags: ["puzzle", "logic", "exclusive"],
    tagline: "Turn the tiles, light every diya!",
    orientation: "portrait",
    compliance: "Exclusive · Sun",
    exclusive: true,
  },
  {
    slug: "blocks",
    title: "Rangoli Blocks",
    hindiTitle: "रंगोली ब्लॉक्स",
    category: "Puzzle",
    emoji: "🧩",
    accent: "#e84a7f",
    description: "Drag colourful rangoli blocks onto the board. Fill a whole row or column to clear it, clear several at once for big points and keep clearing to build a combo. Use Sun to swap your blocks or revive when you run out of space.",
    hindiDescription: "रंग-बिरंगे रंगोली ब्लॉक बोर्ड पर खींचें। पूरी पंक्ति या कॉलम भरकर साफ़ करें, एक साथ कई साफ़ करके ज़्यादा अंक पाएँ। जगह ख़त्म हो जाए तो Sun से ब्लॉक बदलें या रिवाइव करें।",
    type: "local",
    provider: "KHELO24",
    iframeUrl: "/games/blocks/index.html",
    devUrl: "http://localhost:5189/",
    sdkGameId: "blocks",
    sunItems: ["reroll", "revive"],
    views: "New",
    tags: ["puzzle", "blocks", "exclusive"],
    tagline: "Drop the blocks, fill the lines, make it bloom!",
    orientation: "portrait",
    compliance: "Exclusive · Sun",
    exclusive: true,
  },
  {
    slug: "rang",
    title: "Rang Sort",
    hindiTitle: "रंग सॉर्ट",
    category: "Puzzle",
    emoji: "🎨",
    accent: "#7fd1f2",
    description: "Holi is here and the colours got mixed up! Tap a bottle, then another, to pour the top colour across until every bottle holds one shade. 30 levels with mystery bottles. Undo is free. Stuck? Use Sun for a hint, an extra bottle or to skip.",
    hindiDescription: "होली आ गई और रंग आपस में मिल गए! एक बोतल पर टैप करें, फिर दूसरी पर — ऊपर का रंग उसमें चला जाएगा। हर बोतल एक रंग की बनाएँ। 30 लेवल, अनडू मुफ़्त। अटक गए? Sun से हिंट, एक और बोतल या स्किप लें।",
    type: "local",
    provider: "KHELO24",
    iframeUrl: "/games/rang/index.html",
    devUrl: "http://localhost:5190/",
    sdkGameId: "rang",
    sunItems: ["hint", "extra_moves", "skip_level"],
    views: "New",
    tags: ["puzzle", "sort", "exclusive"],
    tagline: "Pour the colours until every bottle is one shade!",
    orientation: "portrait",
    compliance: "Exclusive · Sun",
    exclusive: true,
  },
  {
    slug: "chakka",
    title: "Chakka Champs",
    hindiTitle: "छक्का चैंप्स",
    category: "Cricket",
    emoji: "🏏",
    accent: "#ff9f1c",
    description: "Bat like a champ from behind the stumps. Swipe the way you want to hit and time it as the ring closes. Bowlers swing, spin and bounce it, and they move the field when you keep hitting one way. Chase targets across 60 levels from the gully to the night stadium, or survive the endless Super Over. Use Sun to read the ball, rebowl or revive.",
    hindiDescription: "स्टंप्स के पीछे से चैंपियन की तरह बल्लेबाज़ी करें। जिधर शॉट मारना है उधर स्वाइप करें और रिंग बंद होते ही टाइमिंग मिलाएँ। गेंदबाज़ स्विंग, स्पिन और बाउंसर डालते हैं, और एक ही तरफ़ मारते रहें तो फ़ील्ड बदल देते हैं। 60 लेवल या अंतहीन सुपर ओवर। Sun से गेंद पढ़ें, दोबारा गेंद डलवाएँ या रिवाइव करें।",
    type: "local",
    provider: "KHELO24",
    iframeUrl: "/games/chakka/index.html",
    devUrl: "http://localhost:5193/",
    sdkGameId: "chakka",
    sunItems: ["hint", "reroll", "revive", "skip_level"],
    views: "New",
    tags: ["cricket", "sports", "exclusive"],
    tagline: "Read the ball, find the gap, hit it out of the park!",
    orientation: "portrait",
    compliance: "Exclusive · Sun",
    exclusive: true,
  },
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
    sunItems: ["revive"],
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
