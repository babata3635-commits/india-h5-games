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

// Curated in-house games. Every entry here runs locally — no external placeholder links.
export const games: GameDefinition[] = [
  { slug: "super-ipl-cricket", title: "Super IPL Cricket", hindiTitle: "सुपर IPL क्रिकेट", category: "Cricket", emoji: "🏏", accent: "#e85d3f", description: "Read the bowler, time your shot and smash boundaries in a fast cricket challenge.", hindiDescription: "गेंदबाज़ को पढ़ें, सही समय पर शॉट लगाएँ और तेज़ क्रिकेट चुनौती में बाउंड्री मारें।", type: "internal", component: "super-ipl-cricket", views: "48K", tagline: "One over, one hero — hit the winning six", orientation: "portrait", tags: ["Cricket", "IPL", "sports"] },
  { slug: "super-over-predictor", title: "Cricket Super Over Predictor", hindiTitle: "क्रिकेट सुपर ओवर प्रेडिक्टर", category: "Prediction", emoji: "🎯", accent: "#7ee2a8", description: "Predict the next ball — boundary, six, single or wicket — and multiply your Sun with real T20 odds.", hindiDescription: "अगली गेंद का अनुमान लगाएँ — चौका, छक्का, सिंगल या विकेट — और असली T20 ऑड्स से Sun बढ़ाएँ।", type: "internal", component: "super-over-predictor", provider: "KHELO24", views: "64K", tagline: "Call the ball. Multiply your Sun.", orientation: "portrait", tags: ["Prediction", "Cricket", "skill"] },
  { slug: "kabaddi-league", title: "Kabaddi League Predictor", hindiTitle: "कबड्डी लीग प्रेडिक्टर", category: "Prediction", emoji: "🤼", accent: "#ffb545", description: "Raid, tackle, predict — call each raid point in India's home-grown sport and grow your Sun stack.", hindiDescription: "रेड, टैकल, अनुमान — भारत के अपने खेल में हर रेड पॉइंट का अनुमान लगाएँ और Sun बढ़ाएँ।", type: "internal", component: "super-over-predictor", provider: "KHELO24", views: "38K", tagline: "The home-grown sport, now a prediction arena", orientation: "portrait", tags: ["Prediction", "Kabaddi", "sports"] },
  { slug: "race-master-guess", title: "Race Master: Podium Guess", hindiTitle: "रेस मास्टर: पोडियम गेस", category: "Prediction", emoji: "🏁", accent: "#b06cff", description: "Study the grid, pick the podium and let the final lap decide your Sun multiplier.", hindiDescription: "ग्रिड को समझें, पोडियम चुनें और आखिरी लैप आपका Sun मल्टीप्लायर तय करे।", type: "internal", component: "super-over-predictor", provider: "KHELO24", views: "41K", tagline: "Three laps. One podium call.", orientation: "portrait", tags: ["Prediction", "Racing"] },
  { slug: "football-penalty-shootout", title: "Penalty Shootout Predictor", hindiTitle: "पेनल्टी शूटआउट प्रेडिक्टर", category: "Prediction", emoji: "⚽", accent: "#45b0ff", description: "Read the keeper, trust your gut — call the next penalty and turn Sun into glory.", hindiDescription: "कीपर को पढ़ें, दिल की सुनें — अगली पेनल्टी का अनुमान लगाएँ और Sun को गौरव में बदलें।", type: "internal", component: "super-over-predictor", provider: "KHELO24", views: "35K", tagline: "Twelve yards. Pure nerve.", orientation: "portrait", tags: ["Prediction", "Football"] },
  { slug: "2048", title: "2048", hindiTitle: "2048", category: "Puzzle", emoji: "🔢", accent: "#c9933e", description: "Slide matching tiles, build your strategy and reach the legendary 2048 tile.", hindiDescription: "एक जैसे टाइल मिलाएँ, रणनीति बनाएँ और मशहूर 2048 टाइल तक पहुँचें।", type: "internal", component: "2048", views: "31K", tags: ["Puzzle", "brain"] },
];

// Verified GameMonetize catalog (data/games-feed.json): every entry carries a
// specific game-ID URL, so each one embeds a single playable game — no site homepages.
import feedReal from "./games-feed.real.json";
export const feedGames: GameDefinition[] = (feedReal as GameDefinition[]).map((g) => ({ ...g, category: "Puzzle" as GameCategory }));

export const allGames: GameDefinition[] = [...games, ...feedGames];
export function getGame(slug: string) { return allGames.find((game) => game.slug === slug); }
