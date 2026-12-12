export type GameCategory = "Cricket" | "Ludo & Board" | "Action" | "Racing" | "Puzzle" | "Shooting";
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
  component?: "super-ipl-cricket" | "2048";
  provider?: "GameMonetize" | "GameDistribution" | "Local";
  iframeUrl?: string;
  views?: string;
  tags?: string[];
};

const external = (slug: string, title: string, hindiTitle: string, category: GameCategory, emoji: string, accent: string, description: string, hindiDescription: string, provider: "GameMonetize" | "GameDistribution", thumb?: string): GameDefinition => ({ slug, title, hindiTitle, category, emoji, accent, thumb, description, hindiDescription, type: "external", provider, url: provider === "GameMonetize" ? "https://html5.gamemonetize.com/" : "https://html5.gamedistribution.com/", iframeUrl: provider === "GameMonetize" ? "https://html5.gamemonetize.com/" : "https://html5.gamedistribution.com/", views: "12K", tags: [category, "mobile", "India"] });

export const games: GameDefinition[] = [
  { slug: "super-ipl-cricket", title: "Super IPL Cricket", hindiTitle: "सुपर IPL क्रिकेट", category: "Cricket", emoji: "🏏", accent: "#e85d3f", description: "Read the bowler, time your shot and smash boundaries in a fast cricket challenge.", hindiDescription: "गेंदबाज़ को पढ़ें, सही समय पर शॉट लगाएँ और तेज़ क्रिकेट चुनौती में बाउंड्री मारें।", type: "internal", component: "super-ipl-cricket", views: "48K", tags: ["Cricket", "IPL", "sports"] },
  { slug: "2048", title: "2048", hindiTitle: "2048", category: "Puzzle", emoji: "🔢", accent: "#c9933e", description: "Slide matching tiles, build your strategy and reach the legendary 2048 tile.", hindiDescription: "एक जैसे टाइल मिलाएँ, रणनीति बनाएँ और मशहूर 2048 टाइल तक पहुँचें।", type: "internal", component: "2048", views: "31K", tags: ["Puzzle", "brain"] },
  external("ludo-royale", "Ludo Royale", "लूडो रॉयल", "Ludo & Board", "🎲", "#7658d4", "Roll, race and outsmart your friends in a colourful board classic.", "पासा फेंकें, दौड़ें और रंगीन बोर्ड क्लासिक में दोस्तों को मात दें।", "GameDistribution"),
  external("carrom-pool", "Carrom Pool", "कैरम पूल", "Ludo & Board", "⭕", "#b67745", "Aim the striker, pocket your coins and enjoy a quick online carrom match.", "स्ट्राइकर का निशाना लगाएँ, गोटियाँ पॉकेट करें और तेज़ ऑनलाइन कैरम मैच खेलें।", "GameMonetize"),
  external("teen-patti-table", "Teen Patti Table", "तीन पत्ती टेबल", "Ludo & Board", "🃏", "#9b405a", "Practice a casual teen patti-style card challenge with simple tap controls.", "सरल टैप कंट्रोल के साथ तीन पत्ती शैली की आरामदायक कार्ड चुनौती खेलें।", "GameDistribution"),
  external("snakes-and-ladders", "Snakes & Ladders", "साँप और सीढ़ी", "Ludo & Board", "🐍", "#418b62", "Roll the dice, climb ladders and race to the finish in a family board game.", "पासा फेंकें, सीढ़ियाँ चढ़ें और पारिवारिक बोर्ड गेम में अंत तक पहुँचें।", "GameMonetize"),
  external("bubble-shooter-india", "Bubble Shooter", "बबल शूटर", "Puzzle", "🫧", "#397da8", "Match colourful bubbles, clear the board and chase a higher puzzle score.", "रंगीन बुलबुले मिलाएँ, बोर्ड साफ़ करें और पज़ल में बड़ा स्कोर बनाएँ।", "GameDistribution"),
  external("block-blast", "Block Blast", "ब्लॉक ब्लास्ट", "Puzzle", "🧱", "#b65b48", "Fit bright blocks into rows and solve a relaxing puzzle in short sessions.", "चमकीले ब्लॉक पंक्तियों में लगाएँ और छोटे सत्रों में आरामदायक पज़ल हल करें।", "GameMonetize"),
  external("word-connect-india", "Word Connect India", "वर्ड कनेक्ट इंडिया", "Puzzle", "🔤", "#b68b2a", "Connect letters, discover simple words and train your brain on mobile.", "अक्षर जोड़ें, आसान शब्द खोजें और मोबाइल पर दिमागी कसरत करें।", "GameDistribution"),
  external("subway-runner", "Subway Runner", "सबवे रनर", "Action", "🏃", "#bf8c2c", "Dash through a busy metro, dodge obstacles and collect coins without slowing down.", "व्यस्त मेट्रो में दौड़ें, बाधाओं से बचें और बिना रुके सिक्के इकट्ठा करें।", "GameMonetize"),
  external("temple-runner", "Temple Runner", "टेंपल रनर", "Action", "🗿", "#a65b38", "Run through ancient paths, jump over traps and beat your best distance.", "प्राचीन रास्तों पर दौड़ें, जाल से कूदें और अपनी सबसे लंबी दूरी पार करें।", "GameDistribution"),
  external("ninja-action", "Ninja Dash", "निंजा डैश", "Action", "🥷", "#4e579c", "Jump, slash and react quickly in a lightweight ninja action challenge.", "हल्की निंजा एक्शन चुनौती में कूदें, वार करें और तेज़ प्रतिक्रिया दें।", "GameMonetize"),
  external("moto-rider-india", "Moto Rider India", "मोटो राइडर इंडिया", "Racing", "🏍️", "#b94b38", "Race a motorbike through Indian city roads and master every sharp turn.", "भारतीय शहरों की सड़कों पर बाइक रेस करें और हर तीखे मोड़ को साधें।", "GameDistribution"),
  external("traffic-racer", "Traffic Racer", "ट्रैफिक रेसर", "Racing", "🚗", "#3e6e9f", "Overtake traffic, control your speed and set a new highway distance record.", "ट्रैफिक को ओवरटेक करें, गति सँभालें और हाईवे दूरी का नया रिकॉर्ड बनाएँ।", "GameMonetize"),
  external("bike-stunt", "Bike Stunt", "बाइक स्टंट", "Racing", "🚲", "#7052a8", "Balance your bike over ramps, land cleanly and complete exciting stunt tracks.", "रैंप पर बाइक संतुलित करें, सही लैंडिंग करें और रोमांचक स्टंट ट्रैक पूरा करें।", "GameDistribution"),
  external("street-racer", "Street Racer", "स्ट्रीट रेसर", "Racing", "🏎️", "#b04464", "Hit the accelerator and weave through traffic in a fast street race.", "एक तेज़ स्ट्रीट रेस में एक्सीलेटर दबाएँ और ट्रैफिक से बचते हुए आगे बढ़ें।", "GameMonetize"),
  external("jungle-action", "Jungle Action", "जंगल एक्शन", "Action", "🌴", "#267852", "Jump into a bright jungle adventure with quick reflex challenges.", "तेज़ रिफ्लेक्स चुनौती वाले चमकीले जंगल एडवेंचर में कूदें।", "GameDistribution"),
  external("desert-shooter", "Desert Shooter", "डेजर्ट शूटर", "Shooting", "🎯", "#8c5138", "Aim carefully, clear targets and master a fast browser shooting challenge.", "सही निशाना लगाएँ, लक्ष्य साफ़ करें और तेज़ ब्राउज़र शूटिंग चुनौती जीतें।", "GameMonetize"),
  external("space-defender", "Space Defender", "स्पेस डिफेंडर", "Shooting", "🚀", "#3e4c87", "Defend your base, dodge incoming fire and survive the next wave.", "अपने बेस की रक्षा करें, आती हुई गोलियों से बचें और अगली लहर तक टिके रहें।", "GameDistribution")
];

export function getGame(slug: string) { return games.find((game) => game.slug === slug); }
