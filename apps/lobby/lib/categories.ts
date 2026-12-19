// 分类落地页（/cricket-games、/hi/cricket-games …）的网址和文案。
// 只列自研游戏（用户要求）；竞猜类（Prediction）不做落地页。文案是给搜索引擎和新访客看的，写真实玩法，不堆关键词。
import type { GameCategory } from "@/data/games";

export type CategoryPage = {
  slug: string;
  category: GameCategory;
  en: { name: string; title: string; h1: string; description: string; intro: string };
  hi: { name: string; title: string; h1: string; description: string; intro: string };
};

export const CATEGORY_PAGES: CategoryPage[] = [
  {
    slug: "cricket-games",
    category: "Cricket",
    en: {
      name: "Cricket",
      title: "Cricket Games Online — Play Free, No Download",
      h1: "Free cricket games online",
      description: "Play free cricket games in your phone browser: time your shots in the gully, chase targets under stadium lights and survive the Super Over. No download, made for India.",
      intro: "Bat in the gully or under stadium lights. Our original cricket games are built for touch: swipe where you want to hit, time it as the ring closes and chase a target ball by ball. Bowlers swing, spin and bounce it, fielders move when you keep hitting one way, and every level gets a little harder. Each game loads in seconds on 4G and runs on Android, iPhone and desktop with no app to install.",
    },
    hi: {
      name: "क्रिकेट",
      title: "ऑनलाइन क्रिकेट गेम — फ्री खेलें, डाउनलोड नहीं",
      h1: "फ्री ऑनलाइन क्रिकेट गेम",
      description: "मोबाइल ब्राउज़र में फ्री क्रिकेट गेम खेलें: गली में शॉट की टाइमिंग मिलाएँ, स्टेडियम की रोशनी में लक्ष्य का पीछा करें और सुपर ओवर जीतें। कोई डाउनलोड नहीं।",
      intro: "गली में या स्टेडियम की रोशनी में बल्लेबाज़ी करें। हमारे ओरिजिनल क्रिकेट गेम टच के लिए बने हैं: जिधर मारना है उधर स्वाइप करें, रिंग बंद होते ही टाइमिंग मिलाएँ और गेंद-दर-गेंद लक्ष्य का पीछा करें। गेंदबाज़ स्विंग, स्पिन और बाउंसर डालते हैं, और हर लेवल थोड़ा कठिन होता है। हर गेम 4G पर कुछ सेकंड में खुलता है और Android, iPhone और कंप्यूटर पर बिना ऐप के चलता है।",
    },
  },
  {
    slug: "ludo-games",
    category: "Ludo & Board",
    en: {
      name: "Ludo & Board",
      title: "Ludo Games Online — Play Free Ludo & Board Games",
      h1: "Free ludo and board games online",
      description: "Play free ludo and board games online on mobile. Roll the dice, race your tokens home and knock out rivals against smart AI. No download, no sign-up.",
      intro: "Roll the dice, race your four tokens home and send rivals back to the start. Our ludo and board games keep the classic rules Indian families grew up with, add quick modes for a short break, and let you play against computer opponents that think about safe squares and captures. Games run straight in your browser, so you can start a match in seconds on any phone.",
    },
    hi: {
      name: "लूडो और बोर्ड",
      title: "ऑनलाइन लूडो गेम — फ्री लूडो और बोर्ड गेम खेलें",
      h1: "फ्री ऑनलाइन लूडो और बोर्ड गेम",
      description: "मोबाइल पर फ्री लूडो और बोर्ड गेम खेलें। पासा फेंकें, गोटियाँ घर पहुँचाएँ और समझदार AI से मुकाबला करें। कोई डाउनलोड या साइन-अप नहीं।",
      intro: "पासा फेंकें, अपनी चारों गोटियाँ घर पहुँचाएँ और विरोधियों को वापस शुरुआत पर भेजें। हमारे लूडो और बोर्ड गेम में वही पुराने नियम हैं जिनके साथ हम बड़े हुए, साथ में छोटे ब्रेक के लिए जल्दी खत्म होने वाले मोड, और कंप्यूटर विरोधी जो सुरक्षित खानों और कटने का ध्यान रखते हैं। गेम सीधे ब्राउज़र में चलते हैं।",
    },
  },
  {
    slug: "puzzle-games",
    category: "Puzzle",
    en: {
      name: "Puzzle",
      title: "Puzzle Games Online — Free Brain Games, No Download",
      h1: "Free puzzle games online",
      description: "Play free puzzle games online: match spices, sort colours, light diyas, fill rangoli lines and merge sweets. Hundreds of levels that run in your phone browser.",
      intro: "Short levels you can finish on a bus ride, and long ones that make you think. Match chillies and marigolds, pour colours until each bottle is one shade, turn tiles to light every diya, drop blocks to complete rangoli lines or swipe to merge sweets into a royal laddu. Every puzzle is original, has hundreds of levels and saves your progress on your device.",
    },
    hi: {
      name: "पज़ल",
      title: "ऑनलाइन पज़ल गेम — फ्री दिमागी गेम, डाउनलोड नहीं",
      h1: "फ्री ऑनलाइन पज़ल गेम",
      description: "फ्री पज़ल गेम खेलें: मसाले मिलाएँ, रंग छाँटें, दीये जलाएँ, रंगोली की लाइनें भरें और मिठाइयाँ जोड़ें। सैकड़ों लेवल, सीधे मोबाइल ब्राउज़र में।",
      intro: "बस के सफ़र में खत्म होने वाले छोटे लेवल और सोचने पर मजबूर करने वाले बड़े लेवल। मिर्च और गेंदे मिलाएँ, बोतलों में रंग तब तक डालें जब तक हर बोतल एक रंग की न हो, टाइलें घुमाकर हर दीया जलाएँ, ब्लॉक गिराकर रंगोली की लाइनें पूरी करें या स्वाइप करके लड्डू बनाएँ। हर पज़ल ओरिजिनल है और आपकी प्रगति डिवाइस पर सेव रहती है।",
    },
  },
  {
    slug: "action-games",
    category: "Action",
    en: {
      name: "Action",
      title: "Action Games Online — Play Free Runner & Tower Defence Games",
      h1: "Free action games online",
      description: "Play free action games online: street runners, merge tower defence, marble brick breakers and more. Quick rounds that load fast on mobile. No download.",
      intro: "Run the lanes delivering tiffin, defend a fort gate by merging guards, protect a garden from pests or fire a stream of marbles through a number wall. Our action games are built for one thumb and quick rounds, with levels that ramp up slowly so anyone can start and experts still have something to chase.",
    },
    hi: {
      name: "एक्शन",
      title: "ऑनलाइन एक्शन गेम — फ्री रनर और टावर डिफ़ेंस गेम",
      h1: "फ्री ऑनलाइन एक्शन गेम",
      description: "फ्री एक्शन गेम खेलें: गलियों में दौड़, मर्ज टावर डिफ़ेंस, कंचे से ईंट तोड़ना और बहुत कुछ। मोबाइल पर जल्दी खुलने वाले छोटे राउंड, कोई डाउनलोड नहीं।",
      intro: "टिफ़िन पहुँचाने गलियों में दौड़ें, सिपाहियों को जोड़कर किले का दरवाज़ा बचाएँ, बगीचे को कीड़ों से बचाएँ या कंचों की बौछार से नंबर वाली दीवार तोड़ें। हमारे एक्शन गेम एक अंगूठे और छोटे राउंड के लिए बने हैं, और लेवल धीरे-धीरे कठिन होते हैं ताकि कोई भी शुरू कर सके।",
    },
  },
  {
    slug: "shooting-games",
    category: "Shooting",
    en: {
      name: "Shooting",
      title: "Shooting Games Online — Free Shooter Games for Mobile",
      h1: "Free shooting games online",
      description: "Play free shooting games online: fly a jugaad jet, fire festival fireworks at smog-bots and clear waves of enemies. Built for touch, no download.",
      intro: "Drag to fly, and your ship fires on its own. Dodge bullet patterns, collect power-ups and take down bosses in a vertical shooter made for phones. Rounds are short, controls are one-finger, and difficulty grows level by level.",
    },
    hi: {
      name: "शूटिंग",
      title: "ऑनलाइन शूटिंग गेम — मोबाइल के लिए फ्री शूटर गेम",
      h1: "फ्री ऑनलाइन शूटिंग गेम",
      description: "फ्री शूटिंग गेम खेलें: जुगाड़ जेट उड़ाएँ, स्मॉग-बॉट्स पर आतिशबाज़ी चलाएँ और दुश्मनों की लहरें साफ़ करें। टच के लिए बने, कोई डाउनलोड नहीं।",
      intro: "उड़ाने के लिए खींचें, आपका जहाज़ अपने आप फायर करता है। गोलियों से बचें, पावर-अप लें और बॉस को हराएँ — फ़ोन के लिए बना वर्टिकल शूटर। राउंड छोटे हैं, कंट्रोल एक उंगली से, और हर लेवल के साथ मुश्किल बढ़ती है।",
    },
  },
];

export const categoryBySlug = (slug: string) => CATEGORY_PAGES.find((c) => c.slug === slug);
export const categoryPageFor = (category: string) => CATEGORY_PAGES.find((c) => c.category === category);
