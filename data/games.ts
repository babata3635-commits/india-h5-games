export type GameCategory = "Cricket" | "Ludo & Board" | "Action" | "Racing" | "Puzzle";
export type GameDefinition = {
  slug: string;
  title: string;
  hindiTitle: string;
  category: GameCategory;
  emoji: string;
  accent: string;
  description: string;
  hindiDescription: string;
  type: "internal" | "external";
  component?: "super-ipl-cricket" | "2048";
  provider?: "GameMonetize" | "GameDistribution";
  iframeUrl?: string;
};

export const games: GameDefinition[] = [
  { slug: "super-ipl-cricket", title: "Super IPL Cricket", hindiTitle: "सुपर IPL क्रिकेट", category: "Cricket", emoji: "🏏", accent: "#ff7a45", description: "Read the bowler, time your shot and smash boundaries in a fast cricket challenge.", hindiDescription: "गेंदबाज़ को पढ़ें, सही समय पर शॉट लगाएँ और तेज़ क्रिकेट चुनौती में बाउंड्री मारें।", type: "internal", component: "super-ipl-cricket" },
  { slug: "2048", title: "2048", hindiTitle: "2048", category: "Puzzle", emoji: "🔢", accent: "#f0a000", description: "Slide matching tiles, build your strategy and reach the legendary 2048 tile.", hindiDescription: "एक जैसे टाइल मिलाएँ, रणनीति बनाएँ और मशहूर 2048 टाइल तक पहुँचें।", type: "internal", component: "2048" },
  { slug: "ludo-royale", title: "Ludo Royale", hindiTitle: "लूडो रॉयल", category: "Ludo & Board", emoji: "🎲", accent: "#7c5cff", description: "Roll, race and outsmart your friends in a colourful board classic.", hindiDescription: "पासा फेंकें, दौड़ें और रंगीन बोर्ड क्लासिक में दोस्तों को मात दें।", type: "external", provider: "GameDistribution", iframeUrl: "https://html5.gamedistribution.com/" },
  { slug: "street-racer", title: "Street Racer", hindiTitle: "स्ट्रीट रेसर", category: "Racing", emoji: "🏎️", accent: "#ff4d7d", description: "Hit the accelerator and weave through traffic in a fast street race.", hindiDescription: "एक तेज़ स्ट्रीट रेस में एक्सीलेटर दबाएँ और ट्रैफिक से बचते हुए आगे बढ़ें।", type: "external", provider: "GameMonetize", iframeUrl: "https://html5.gamemonetize.com/" },
  { slug: "jungle-action", title: "Jungle Action", hindiTitle: "जंगल एक्शन", category: "Action", emoji: "🌴", accent: "#1da06d", description: "Jump into a bright jungle adventure with quick reflex challenges.", hindiDescription: "तेज़ रिफ्लेक्स चुनौती वाले चमकीले जंगल एडवेंचर में कूदें।", type: "external", provider: "GameDistribution", iframeUrl: "https://html5.gamedistribution.com/" }
];

export function getGame(slug: string) { return games.find((game) => game.slug === slug); }
