// 首次游戏指引：每款自研游戏 3 步玩法说明（英语 + 印地语）。
// 第一次打开某款游戏时在游戏画面上弹出，之后可点 "How to play" 再看。
// gesture 决定步骤图标上的手势动画：tap 点击、swipe 滑动、drag 拖动、watch 观看、sun 阳光。
export type Gesture = "tap" | "swipe" | "drag" | "watch" | "sun";
export type HowToStep = { gesture: Gesture; icon: string; en: string; hi: string };
export type HowTo = { steps: HowToStep[]; wager?: boolean };

/**
 * 投流落地的游戏：第一次打开不自动弹玩法说明，直接看到游戏（少点一次，用户 12-26 定）。
 * 游戏下面的 "How to play" 按钮照旧，想看的自己点。
 */
export const NO_AUTO_HOWTO: ReadonlySet<string> = new Set(["jet", "carrom", "bhoot", "kancha", "shaadi", "sadak"]);

const sunTip = (en: string, hi: string): HowToStep => ({ gesture: "sun", icon: "☀", en, hi });

export const HOWTO: Record<string, HowTo> = {
  runner: {
    steps: [
      { gesture: "swipe", icon: "⬆️", en: "Swipe up or tap the top half to JUMP over carts and puddles.", hi: "ठेलों और गड्ढों के ऊपर से कूदने के लिए ऊपर स्वाइप करें या स्क्रीन के ऊपरी हिस्से पर टैप करें।" },
      { gesture: "swipe", icon: "⬇️", en: "Swipe down or tap the bottom half to SLIDE under banners.", hi: "बैनरों के नीचे से फिसलने के लिए नीचे स्वाइप करें या निचले हिस्से पर टैप करें।" },
      sunTip("Grab tiffins for points. Crashed? Use Sun to revive or buy a shield.", "पॉइंट्स के लिए टिफ़िन उठाएँ। टकरा गए? Sun से रिवाइव करें या शील्ड लें।"),
    ],
  },
  match3: {
    steps: [
      { gesture: "swipe", icon: "🌶️", en: "Swipe a tile into its neighbour to swap them.", hi: "किसी टाइल को बगल वाली टाइल की ओर स्वाइप करके अदला-बदली करें।" },
      { gesture: "watch", icon: "✨", en: "Line up 3 or more of the same to clear them. Match 4 or 5 for power tiles.", hi: "एक जैसी 3 या ज़्यादा टाइलें मिलाकर हटाएँ। 4 या 5 मिलाने पर पावर टाइल बनती है।" },
      sunTip("Reach the goal before moves run out. Stuck? Sun gives +5 moves or a hint.", "चालें ख़त्म होने से पहले लक्ष्य पूरा करें। अटक गए? Sun से +5 चालें या हिंट लें।"),
    ],
  },
  cricket: {
    steps: [
      { gesture: "watch", icon: "🏏", en: "Watch the bowler and follow the ball to the glowing ring.", hi: "गेंदबाज़ को देखें और गेंद को चमकती रिंग तक आते देखें।" },
      { gesture: "tap", icon: "🎯", en: "Tap just as the ball reaches the ring to smash it. Better timing = bigger hit.", hi: "जैसे ही गेंद रिंग तक पहुँचे, टैप करें। सही टाइमिंग = बड़ा शॉट।" },
      sunTip("Chase the target before you are out. Use Sun to replay a ball or revive.", "आउट होने से पहले लक्ष्य पूरा करें। Sun से गेंद दोबारा डलवाएँ या रिवाइव करें।"),
    ],
  },
  goti: {
    steps: [
      { gesture: "tap", icon: "🎲", en: "Tap the dice on your card. Roll a 6 to bring a goti out of your yard.", hi: "अपने कार्ड पर पासे को टैप करें। गोटी बाहर निकालने के लिए 6 लाना होगा।" },
      { gesture: "tap", icon: "👑", en: "Tap a goti to move it. Race all of them round the board to the crown. Land on a rival to send it home!", hi: "चलाने के लिए गोटी पर टैप करें। सबको बोर्ड घुमाकर मुकुट तक पहुँचाओ। विरोधी पर पहुँचकर उसे वापस भेजो!" },
      sunTip("Flowers are safe squares. Use Sun to re-roll, shield a goti or bring back a knocked-out one.", "फूल वाले खाने सुरक्षित हैं। Sun से दोबारा पासा फेंको, गोटी को शील्ड दो या कटी गोटी वापस लाओ।"),
    ],
  },
  chakka: {
    steps: [
      { gesture: "watch", icon: "🎯", en: "Watch the ring close in on the ball as it comes to you.", hi: "गेंद आते समय रिंग को सिकुड़ते हुए देखें।" },
      { gesture: "swipe", icon: "🏏", en: "Swipe when the ring closes, in the direction you want to hit. A long swipe lofts it for a six!", hi: "रिंग बंद होते ही जिस दिशा में मारना है उधर स्वाइप करें। लंबा स्वाइप = छक्का!" },
      sunTip("Good shots fill Momentum. Use Sun to read the ball, rebowl or revive.", "अच्छे शॉट मोमेंटम बढ़ाते हैं। Sun से गेंद पढ़ें, दोबारा डलवाएँ या रिवाइव करें।"),
    ],
  },
  diya: {
    steps: [
      { gesture: "tap", icon: "🪔", en: "Tap a tile to turn it.", hi: "टाइल घुमाने के लिए उस पर टैप करें।" },
      { gesture: "watch", icon: "💡", en: "Join the light from the big lamp to every little diya.", hi: "बड़े दीपक की रोशनी को हर छोटे दीये तक जोड़ें।" },
      sunTip("Fewer taps earn more stars. Stuck? Sun gives a hint, +5 taps or a skip.", "कम टैप = ज़्यादा सितारे। अटक गए? Sun से हिंट, +5 टैप या लेवल स्किप लें।"),
    ],
  },
  blocks: {
    steps: [
      { gesture: "drag", icon: "🧩", en: "Drag a block from the tray onto the board.", hi: "नीचे से ब्लॉक खींचकर बोर्ड पर रखें।" },
      { gesture: "watch", icon: "✨", en: "Fill a whole row or column to clear it. Clear more at once for combos.", hi: "पूरी पंक्ति या कॉलम भरकर साफ़ करें। एक साथ कई साफ़ करें तो कॉम्बो मिलेगा।" },
      sunTip("No room left? Use Sun to swap your blocks or revive.", "जगह नहीं बची? Sun से ब्लॉक बदलें या रिवाइव करें।"),
    ],
  },
  rang: {
    steps: [
      { gesture: "tap", icon: "🧪", en: "Tap a bottle, then tap another to pour the top colour.", hi: "एक बोतल पर टैप करें, फिर दूसरी पर, ऊपर का रंग उसमें डल जाएगा।" },
      { gesture: "watch", icon: "🎨", en: "You can only pour onto the same colour or an empty bottle. Make every bottle one colour.", hi: "रंग सिर्फ़ उसी रंग पर या खाली बोतल में डलता है। हर बोतल में एक ही रंग करें।" },
      sunTip("Undo is free. Stuck? Sun gives a hint, an extra bottle or a skip.", "अनडू मुफ़्त है। अटक गए? Sun से हिंट, एक और बोतल या स्किप लें।"),
    ],
  },
  qila: {
    steps: [
      { gesture: "tap", icon: "⚔️", en: "Tap Summon to put a weapon on the fort wall.", hi: "किले की दीवार पर हथियार लाने के लिए Summon पर टैप करें।" },
      { gesture: "drag", icon: "🔥", en: "Drag two of the same weapon together to merge into a stronger one.", hi: "दो एक जैसे हथियार खींचकर मिलाएँ, ज़्यादा ताक़तवर हथियार बनेगा।" },
      sunTip("Stop monsters before they reach the gate. Use Sun for a crate, a revive or a skip.", "राक्षसों को द्वार तक पहुँचने से रोकें। Sun से सप्लाई क्रेट, रिवाइव या स्किप लें।"),
    ],
  },
  bagh: {
    steps: [
      { gesture: "drag", icon: "🌱", en: "Drag a seed onto the soil to plant it.", hi: "बीज खींचकर मिट्टी पर लगाएँ।" },
      { gesture: "drag", icon: "🌶️", en: "Drag two of the same plant together to merge into a stronger one.", hi: "दो एक जैसे पौधे खींचकर मिलाएँ, ज़्यादा ताक़तवर पौधा बनेगा।" },
      sunTip("Keep pests out of the garden. Use Sun for a water bucket, a revive or a skip.", "कीड़ों को बग़ीचे से दूर रखें। Sun से पानी की बाल्टी, रिवाइव या स्किप लें।"),
    ],
  },
  shaadi: {
    steps: [
      { gesture: "tap", icon: "🧺", en: "Tap a basket, oven or trunk to make wedding things. Each tap uses 1 energy.", hi: "शादी का सामान बनाने के लिए टोकरी, भट्टी या संदूक पर टैप करें। हर टैप में 1 एनर्जी लगती है।" },
      { gesture: "drag", icon: "💐", en: "Drag two of the same together to merge them into something grander. Deliver orders for stars.", hi: "दो एक जैसी चीज़ों को खींचकर मिलाएँ, बनेगी और शानदार चीज़। ऑर्डर पूरे करके सितारे पाएँ।" },
      sunTip("Spend stars to decorate the wedding. Out of energy? Sun gives +100 energy or a magic wand.", "सितारों से शादी सजाएँ। एनर्जी ख़त्म? Sun से +100 एनर्जी या जादुई छड़ी लें।"),
    ],
  },
  bhoot: {
    steps: [
      { gesture: "drag", icon: "👻", en: "Slide left and right to move the cannon. It fires by itself at the ghosts.", hi: "तोप चलाने के लिए बाएँ-दाएँ खिसकाएँ। गोली भूतों पर अपने-आप चलती है।" },
      { gesture: "tap", icon: "🃏", en: "Chase ghosts to level up, then pick 1 of 3 skills. Don't let them break your wall!", hi: "भूत भगाकर लेवल बढ़ाएँ, फिर 3 में से 1 स्किल चुनें। दीवार टूटने न दें!" },
      { gesture: "watch", icon: "✨", en: "Max a skill to merge it with another. Merge two evolutions for a giant Maha skill.", hi: "स्किल फ़ुल करके दूसरी से मर्ज करें। दो मर्ज मिलाकर विशाल महा स्किल बनाएँ।" },
      sunTip("Golden elites drop chests. Use Sun for supplies, a wall shield, new cards or a revive.", "सुनहरे एलीट संदूक गिराते हैं। Sun से सामान, दीवार कवच, नए पत्ते या रिवाइव लें।"),
    ],
  },
  jet: {
    steps: [
      { gesture: "drag", icon: "✈️", en: "Drag anywhere to fly. Your jet fires fireworks by itself.", hi: "उड़ने के लिए कहीं भी खींचें। जेट अपने-आप आतिशबाज़ी चलाता है।" },
      { gesture: "watch", icon: "🎆", en: "Dodge the pink smog bullets. Grab P orbs to power up and tap Anaar to clear the screen.", hi: "गुलाबी स्मॉग गोलियों से बचें। ताक़त के लिए P गोले पकड़ें, स्क्रीन साफ़ करने के लिए अनार दबाएँ।" },
      { gesture: "watch", icon: "🎁", en: "Catch the glowing chest for an 8-second super weapon. Every 10 stages it gets stronger.", hi: "चमकता संदूक पकड़ो, 8 सेकंड का सुपर हथियार मिलेगा। हर 10 स्टेज पर और ताक़तवर।" },
      sunTip("Shot down? Use Sun to revive, get +2 Anaar or skip a stage.", "जेट गिर गया? Sun से रिवाइव करें, +2 अनार लें या स्टेज स्किप करें।"),
    ],
  },
  sadak: {
    steps: [
      { gesture: "tap", icon: "🏍️", en: "Hold the left or right side of the screen to steer around the traffic.", hi: "ट्रैफ़िक से बचने के लिए स्क्रीन का बायाँ या दायाँ हिस्सा दबाए रखें।" },
      { gesture: "tap", icon: "⚡", en: "Pass close to vehicles and ride behind rivals to fill nitro, then tap NITRO. Finish in the top 3!", hi: "गाड़ियों के पास से निकलें और राइडर्स के पीछे चलकर नाइट्रो भरें, फिर NITRO दबाएँ। टॉप 3 में आएँ!" },
      sunTip("Use Sun for a crash shield, a full nitro tank, more time in Endless or a skip.", "Sun से क्रैश शील्ड, पूरा नाइट्रो, एंडलेस में ज़्यादा समय या स्किप लें।"),
    ],
  },
  jod: {
    steps: [
      { gesture: "swipe", icon: "🍬", en: "Swipe any way and every sweet slides together.", hi: "किसी भी दिशा में स्वाइप करें, सारी मिठाइयाँ एक साथ खिसकेंगी।" },
      { gesture: "watch", icon: "🎁", en: "Two of the same merge into a bigger sweet. Reach the stage goal before moves run out.", hi: "दो एक जैसी मिठाइयाँ मिलकर बड़ी बनती हैं। चालें ख़त्म होने से पहले स्टेज का लक्ष्य पूरा करें।" },
      sunTip("Stuck? Sun gives +5 moves, a revive or a skip.", "अटक गए? Sun से +5 चालें, रिवाइव या स्टेज स्किप लें।"),
    ],
  },
  kancha: {
    steps: [
      { gesture: "drag", icon: "🎯", en: "Drag to aim the slingshot, then let go to fire a stream of marbles.", hi: "खींचकर गुलेल से निशाना लगाएँ, छोड़ते ही कंचों की लड़ी निकलेगी।" },
      { gesture: "watch", icon: "🧱", en: "Each hit takes 1 off a brick's number. The wall moves down after every shot, so don't let it reach you!", hi: "हर टक्कर से ईंट का नंबर 1 घटता है। हर शॉट के बाद दीवार नीचे आती है, उसे अपने पास मत पहुँचने दें!" },
      sunTip("Grab +1 rings for more marbles. Use Sun for +5 marbles, a revive or a skip.", "ज़्यादा कंचों के लिए +1 रिंग पकड़ें। Sun से +5 कंचे, रिवाइव या स्टेज स्किप लें।"),
    ],
  },
  bazaar: {
    steps: [
      { gesture: "tap", icon: "🛍️", en: "Tap any item that isn't covered. It drops into the tray at the bottom.", hi: "जो चीज़ ढकी न हो उस पर टैप करें। वह नीचे की ट्रे में आ जाएगी।" },
      { gesture: "watch", icon: "✨", en: "Three of the same in the tray pack away. Quick matches build a combo for more points.", hi: "ट्रे में तीन एक जैसी होते ही हट जाती हैं। जल्दी-जल्दी जोड़ी बनाओ, कॉम्बो से ज़्यादा पॉइंट मिलेंगे।" },
      { gesture: "watch", icon: "🧺", en: "Clear every item to win. If all 7 slots fill up without a match, the round is over.", hi: "सारी चीज़ें हटाकर जीतें। सातों खाने बिना जोड़ी के भर गए तो राउंड ख़त्म।" },
      sunTip("Undo is free. Stuck? Use Sun for a Magnet, Shuffle, the Cart or a revive.", "अनडू मुफ़्त है। अटक गए? Sun से चुंबक, फेरबदल, ठेला या रिवाइव लें।"),
    ],
  },
  carrom: {
    steps: [
      { gesture: "drag", icon: "↔️", en: "Slide the striker along the rail to choose where to shoot from.", hi: "स्ट्राइकर को पट्टी पर खिसकाकर तय करें कि कहाँ से मारना है।" },
      { gesture: "drag", icon: "🎯", en: "Drag back from the striker and let go. Pocket your white coins, then take and cover the red Queen.", hi: "स्ट्राइकर से पीछे खींचकर छोड़ें। अपनी सफ़ेद गोटियाँ पॉकेट करें, फिर लाल क्वीन लेकर कवर करें।" },
      sunTip("Use Sun for a pro aim hint, to retake a bad shot or for one more chance.", "Sun से प्रो निशाना, ख़राब शॉट दोबारा या एक और मौक़ा लें।"),
    ],
  },
  "sun-runner": {
    steps: [
      { gesture: "tap", icon: "⬆️", en: "Tap to jump. Tap again in the air for a double jump.", hi: "कूदने के लिए टैप करें। हवा में दोबारा टैप करें तो डबल जंप।" },
      { gesture: "watch", icon: "☀", en: "Hop over pots and crates and grab every sun on the way.", hi: "मटकों और पेटियों के ऊपर से कूदें और रास्ते के सारे सूरज उठाएँ।" },
      sunTip("Crashed? Revive on the spot with Sun and keep running.", "टकरा गए? Sun से वहीं रिवाइव करें और दौड़ते रहें।"),
    ],
  },
  hilo: {
    wager: true,
    steps: [
      { gesture: "tap", icon: "🪁", en: "Pick your bet, then guess: will the next kite be Higher or Lower?", hi: "दांव चुनें, फिर अंदाज़ा लगाएँ: अगली पतंग ऊँची होगी या नीची?" },
      { gesture: "watch", icon: "📈", en: "Each right guess grows your pot. A wrong guess loses it.", hi: "हर सही अंदाज़े से पॉट बढ़ता है। ग़लत अंदाज़े पर पॉट चला जाता है।" },
      { gesture: "tap", icon: "💰", en: "Tap Collect any time after one right guess to keep your pot.", hi: "एक सही अंदाज़े के बाद कभी भी Collect दबाकर पॉट ले लें।" },
    ],
  },
  rally: {
    wager: true,
    steps: [
      { gesture: "watch", icon: "🛺", en: "Check each auto's form. Better form means lower odds.", hi: "हर ऑटो का फ़ॉर्म देखें। अच्छा फ़ॉर्म = कम ऑड्स।" },
      { gesture: "tap", icon: "🎟️", en: "Pick a bet size, then tap the odds: Winner, Top 2 or the exact 1-2.", hi: "दांव चुनें, फिर ऑड्स पर टैप करें: विजेता, टॉप 2 या सही 1-2।" },
      { gesture: "tap", icon: "🏁", en: "Press Race! and watch the autos go.", hi: "Race! दबाएँ और ऑटो की दौड़ देखें।" },
    ],
  },
  mines: {
    wager: true,
    steps: [
      { gesture: "tap", icon: "🌶️", en: "Pick your bet and how many chillies hide in the 25 boxes.", hi: "दांव चुनें और 25 डिब्बों में कितनी मिर्चें छिपी हों, यह चुनें।" },
      { gesture: "tap", icon: "🍬", en: "Open boxes one by one. A sweet grows your prize, a chilli takes it all.", hi: "एक-एक करके डिब्बे खोलें। मिठाई इनाम बढ़ाती है, मिर्च सब ले जाती है।" },
      { gesture: "tap", icon: "💰", en: "Tap Collect any time after your first sweet to keep the prize.", hi: "पहली मिठाई के बाद कभी भी Collect दबाकर इनाम ले लें।" },
    ],
  },
  drop: {
    wager: true,
    steps: [
      { gesture: "tap", icon: "🎚️", en: "Pick your bet and the risk: low, medium or high.", hi: "दांव और जोखिम चुनें: कम, मध्यम या ज़्यादा।" },
      { gesture: "tap", icon: "🎨", en: "Drop 1, 3 or 5 colour balls from the pichkari.", hi: "पिचकारी से 1, 3 या 5 रंग की गेंदें गिराएँ।" },
      { gesture: "watch", icon: "🏺", en: "Each ball lands in a pot. The number on the pot is your multiplier.", hi: "हर गेंद एक मटके में गिरती है। मटके पर लिखा नंबर आपका गुणक है।" },
    ],
  },
};

export const HOWTO_TEXT = {
  en: {
    title: "How to play",
    play: "Let's play!",
    reopen: "How to play",
    sunNote: "Items cost Sun. You always see the price and confirm first.",
    wagerNote: "18+ only. Sun is for in-game fun and can't be withdrawn.",
    // 竞猜游戏第一次进入的 18+ 确认，和游戏里那道提示（content/i18n 的 wager.gate*）同文，改一处要同步另一处
    gate: ["18+ only. You must be at least 18 to play.", "Sun is an in-game currency. It cannot be withdrawn, exchanged for money or transferred to anyone.", "Take breaks. Stop when it stops being fun."],
    gateOk: "I am 18+ — Let's play",
    step: "Step",
  },
  hi: {
    title: "कैसे खेलें",
    play: "चलो खेलें!",
    reopen: "कैसे खेलें",
    sunNote: "आइटम Sun से मिलते हैं। Sun ख़र्च होने से पहले कीमत दिखती है और आप पुष्टि करते हैं।",
    wagerNote: "सिर्फ़ 18+ के लिए। Sun सिर्फ़ खेल के मज़े के लिए है, निकाला नहीं जा सकता।",
    gate: ["केवल 18+। खेलने के लिए आपकी उम्र कम से कम 18 साल होनी चाहिए।", "सन खेल के अंदर की मुद्रा है। इसे निकाला, पैसों में बदला या किसी और को भेजा नहीं जा सकता।", "बीच-बीच में ब्रेक लें। मज़ा न आए तो रुक जाएँ।"],
    gateOk: "मेरी उम्र 18+ है — खेलें",
    step: "चरण",
  },
} as const;
