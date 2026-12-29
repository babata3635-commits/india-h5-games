// 首次游戏指引：每款自研游戏 3 步玩法说明（英语 + 印地语 + Hinglish）。
// 点 "How to play" 看；后台「运营设置 → 自动弹窗」开了的话，第一次打开某款游戏时自动弹出（默认关）。
// gesture 决定步骤图标上的手势动画：tap 点击、swipe 滑动、drag 拖动、watch 观看、sun 阳光。
export type Gesture = "tap" | "swipe" | "drag" | "watch" | "sun";
export type HowToStep = { gesture: Gesture; icon: string; en: string; hi: string; hl: string };
export type HowTo = { steps: HowToStep[]; wager?: boolean };

/**
 * 投流落地的游戏：后台开了自动弹，这几款第一次打开也不弹玩法说明，直接看到游戏（少点一次，用户 12-26 定）。
 * 游戏下面的 "How to play" 按钮照旧，想看的自己点。
 */
export const NO_AUTO_HOWTO: ReadonlySet<string> = new Set(["jet", "carrom", "bhoot", "kancha", "shaadi", "sadak"]);

const sunTip = (en: string, hi: string, hl: string): HowToStep => ({ gesture: "sun", icon: "☀", en, hi, hl });

export const HOWTO: Record<string, HowTo> = {
  runner: {
    steps: [
      { gesture: "swipe", icon: "⬆️", en: "Swipe up or tap the top half to JUMP over carts and puddles.", hi: "ठेलों और गड्ढों के ऊपर से कूदने के लिए ऊपर स्वाइप करें या स्क्रीन के ऊपरी हिस्से पर टैप करें।", hl: "Thele aur gaddhe par JUMP: upar swipe ya upar ka half tap karo." },
      { gesture: "swipe", icon: "⬇️", en: "Swipe down or tap the bottom half to SLIDE under banners.", hi: "बैनरों के नीचे से फिसलने के लिए नीचे स्वाइप करें या निचले हिस्से पर टैप करें।", hl: "Banner ke neeche SLIDE: neeche swipe ya neeche ka half tap karo." },
      sunTip("Grab tiffins for points. Crashed? Use Sun to revive or buy a shield.", "पॉइंट्स के लिए टिफ़िन उठाएँ। टकरा गए? Sun से रिवाइव करें या शील्ड लें।", "Points ke liye tiffin uthao. Crash ho gaye? Sun se revive karo ya shield lo."),
    ],
  },
  match3: {
    steps: [
      { gesture: "swipe", icon: "🌶️", en: "Swipe a tile into its neighbour to swap them.", hi: "किसी टाइल को बगल वाली टाइल की ओर स्वाइप करके अदला-बदली करें।", hl: "Tile ko saath wali tile par swipe karke swap karo." },
      { gesture: "watch", icon: "✨", en: "Line up 3 or more of the same to clear them. Match 4 or 5 for power tiles.", hi: "एक जैसी 3 या ज़्यादा टाइलें मिलाकर हटाएँ। 4 या 5 मिलाने पर पावर टाइल बनती है।", hl: "3 ya zyada same tiles line mein lao, wo clear ho jayengi. 4 ya 5 par power tile milti hai." },
      sunTip("Reach the goal before moves run out. Stuck? Sun gives +5 moves or a hint.", "चालें ख़त्म होने से पहले लक्ष्य पूरा करें। अटक गए? Sun से +5 चालें या हिंट लें।", "Moves khatam hone se pehle goal poora karo. Atak gaye? Sun se +5 moves ya hint lo."),
    ],
  },
  cricket: {
    steps: [
      { gesture: "watch", icon: "🏏", en: "Watch the bowler and follow the ball to the glowing ring.", hi: "गेंदबाज़ को देखें और गेंद को चमकती रिंग तक आते देखें।", hl: "Bowler ko dekho aur ball ko chamakti ring tak follow karo." },
      { gesture: "tap", icon: "🎯", en: "Tap just as the ball reaches the ring to smash it. Better timing = bigger hit.", hi: "जैसे ही गेंद रिंग तक पहुँचे, टैप करें। सही टाइमिंग = बड़ा शॉट।", hl: "Ball ring par pahunche, tabhi tap karke smash karo. Better timing = bada hit." },
      sunTip("Chase the target before you are out. Use Sun to replay a ball or revive.", "आउट होने से पहले लक्ष्य पूरा करें। Sun से गेंद दोबारा डलवाएँ या रिवाइव करें।", "Out hone se pehle target chase karo. Sun se ball phir se khelo ya revive karo."),
    ],
  },
  goti: {
    steps: [
      { gesture: "tap", icon: "🎲", en: "Tap the dice on your card. Roll a 6 to bring a goti out of your yard.", hi: "अपने कार्ड पर पासे को टैप करें। गोटी बाहर निकालने के लिए 6 लाना होगा।", hl: "Apne card par dice tap karo. Goti bahar nikalne ke liye 6 chahiye." },
      { gesture: "tap", icon: "👑", en: "Tap a goti to move it. Race all of them round the board to the crown. Land on a rival to send it home!", hi: "चलाने के लिए गोटी पर टैप करें। सबको बोर्ड घुमाकर मुकुट तक पहुँचाओ। विरोधी पर पहुँचकर उसे वापस भेजो!", hl: "Goti chalane ke liye tap karo. Sabko board ghumakar crown tak le jao. Rival par pahuncho aur use ghar bhejo!" },
      sunTip("Flowers are safe squares. Use Sun to re-roll, shield a goti or bring back a knocked-out one.", "फूल वाले खाने सुरक्षित हैं। Sun से दोबारा पासा फेंको, गोटी को शील्ड दो या कटी गोटी वापस लाओ।", "Flower wale squares safe hain. Sun se re-roll karo, goti ko shield do ya kati hui goti wapas lao."),
    ],
  },
  chakka: {
    steps: [
      { gesture: "watch", icon: "🎯", en: "Watch the ring close in on the ball as it comes to you.", hi: "गेंद आते समय रिंग को सिकुड़ते हुए देखें।", hl: "Ball aate waqt ring ko chhota hote dekho." },
      { gesture: "swipe", icon: "🏏", en: "Swipe when the ring closes, in the direction you want to hit. A long swipe lofts it for a six!", hi: "रिंग बंद होते ही जिस दिशा में मारना है उधर स्वाइप करें। लंबा स्वाइप = छक्का!", hl: "Ring band hote hi, jidhar maarna hai udhar swipe karo. Lamba swipe = hawa mein six!" },
      sunTip("Good shots fill Momentum. Use Sun to read the ball, rebowl or revive.", "अच्छे शॉट मोमेंटम बढ़ाते हैं। Sun से गेंद पढ़ें, दोबारा डलवाएँ या रिवाइव करें।", "Acche shots se Momentum bharta hai. Sun se ball read karo, rebowl karo ya revive karo."),
    ],
  },
  diya: {
    steps: [
      { gesture: "tap", icon: "🪔", en: "Tap a tile to turn it.", hi: "टाइल घुमाने के लिए उस पर टैप करें।", hl: "Tile tap karke ghumao." },
      { gesture: "watch", icon: "💡", en: "Join the light from the big lamp to every little diya.", hi: "बड़े दीपक की रोशनी को हर छोटे दीये तक जोड़ें।", hl: "Bade lamp ki light har chhote diye tak jodo." },
      sunTip("Fewer taps earn more stars. Stuck? Sun gives a hint, +5 taps or a skip.", "कम टैप = ज़्यादा सितारे। अटक गए? Sun से हिंट, +5 टैप या लेवल स्किप लें।", "Kam taps = zyada stars. Atak gaye? Sun se hint, +5 taps ya skip lo."),
    ],
  },
  blocks: {
    steps: [
      { gesture: "drag", icon: "🧩", en: "Drag a block from the tray onto the board.", hi: "नीचे से ब्लॉक खींचकर बोर्ड पर रखें।", hl: "Tray se block drag karke board par rakho." },
      { gesture: "watch", icon: "✨", en: "Fill a whole row or column to clear it. Clear more at once for combos.", hi: "पूरी पंक्ति या कॉलम भरकर साफ़ करें। एक साथ कई साफ़ करें तो कॉम्बो मिलेगा।", hl: "Poori row ya column bharkar clear karo. Ek saath zyada clear = combo." },
      sunTip("No room left? Use Sun to swap your blocks or revive.", "जगह नहीं बची? Sun से ब्लॉक बदलें या रिवाइव करें।", "Jagah nahi bachi? Sun se blocks badlo ya revive karo."),
    ],
  },
  rang: {
    steps: [
      { gesture: "tap", icon: "🧪", en: "Tap a bottle, then tap another to pour the top colour.", hi: "एक बोतल पर टैप करें, फिर दूसरी पर, ऊपर का रंग उसमें डल जाएगा।", hl: "Ek bottle tap karo, phir doosri. Upar ka colour usmein jayega." },
      { gesture: "watch", icon: "🎨", en: "You can only pour onto the same colour or an empty bottle. Make every bottle one colour.", hi: "रंग सिर्फ़ उसी रंग पर या खाली बोतल में डलता है। हर बोतल में एक ही रंग करें।", hl: "Colour sirf same colour par ya khaali bottle mein jaata hai. Har bottle ko ek colour ka banao." },
      sunTip("Undo is free. Stuck? Sun gives a hint, an extra bottle or a skip.", "अनडू मुफ़्त है। अटक गए? Sun से हिंट, एक और बोतल या स्किप लें।", "Undo free hai. Atak gaye? Sun se hint, extra bottle ya skip lo."),
    ],
  },
  qila: {
    steps: [
      { gesture: "tap", icon: "⚔️", en: "Tap Summon to put a weapon on the fort wall.", hi: "किले की दीवार पर हथियार लाने के लिए Summon पर टैप करें।", hl: "Fort ki deewar par weapon lane ke liye Summon tap karo." },
      { gesture: "drag", icon: "🔥", en: "Drag two of the same weapon together to merge into a stronger one.", hi: "दो एक जैसे हथियार खींचकर मिलाएँ, ज़्यादा ताक़तवर हथियार बनेगा।", hl: "Do same weapons ko drag karke merge karo, zyada strong weapon banega." },
      { gesture: "tap", icon: "🎁", en: "Monsters drop items. Tap an item button to use it, then wait for it to recharge. Tap nets and rocks to clear them!", hi: "राक्षस चीज़ें गिराते हैं। बटन पर टैप करके इस्तेमाल करें, फिर तैयार होने तक रुकें। जाल और चट्टान को टैप करके हटाएँ!", hl: "Monsters items giraate hain. Button tap karke use karo, phir recharge hone do. Jaal aur rock ko tap karke hatao!" },
      sunTip("Stop monsters before they reach the gate. Use Sun for a crate, a revive or a skip.", "राक्षसों को द्वार तक पहुँचने से रोकें। Sun से सप्लाई क्रेट, रिवाइव या स्किप लें।", "Monsters ko gate tak mat aane do. Sun se crate, revive ya skip lo."),
    ],
  },
  bagh: {
    steps: [
      { gesture: "drag", icon: "🌱", en: "Drag a seed onto the soil to plant it.", hi: "बीज खींचकर मिट्टी पर लगाएँ।", hl: "Seed ko drag karke mitti par lagao." },
      { gesture: "drag", icon: "🌶️", en: "Drag two of the same plant together to merge into a stronger one.", hi: "दो एक जैसे पौधे खींचकर मिलाएँ, ज़्यादा ताक़तवर पौधा बनेगा।", hl: "Do same plants ko drag karke merge karo, zyada strong plant banega." },
      { gesture: "tap", icon: "🎁", en: "Pests drop items. Tap an item button to use it, then wait for it to recharge. Tap weeds and holes to clear them!", hi: "कीड़े चीज़ें गिराते हैं। बटन पर टैप करके इस्तेमाल करें, फिर तैयार होने तक रुकें। घास और गड्ढे को टैप करके हटाएँ!", hl: "Keede items giraate hain. Button tap karke use karo, phir recharge hone do. Ghaas aur gaddhe ko tap karke hatao!" },
      sunTip("Keep pests out of the garden. Use Sun for a water bucket, a revive or a skip.", "कीड़ों को बग़ीचे से दूर रखें। Sun से पानी की बाल्टी, रिवाइव या स्किप लें।", "Keedon ko garden se door rakho. Sun se water bucket, revive ya skip lo."),
    ],
  },
  shaadi: {
    steps: [
      { gesture: "tap", icon: "🧺", en: "Tap a basket, oven or trunk to make wedding things. Each tap uses 1 energy.", hi: "शादी का सामान बनाने के लिए टोकरी, भट्टी या संदूक पर टैप करें। हर टैप में 1 एनर्जी लगती है।", hl: "Basket, oven ya trunk tap karke shaadi ka saaman banao. Har tap = 1 energy." },
      { gesture: "drag", icon: "💐", en: "Drag two of the same together to merge them into something grander. Deliver orders for stars.", hi: "दो एक जैसी चीज़ों को खींचकर मिलाएँ, बनेगी और शानदार चीज़। ऑर्डर पूरे करके सितारे पाएँ।", hl: "Do same cheezein drag karke merge karo, aur shaandaar cheez banegi. Orders deliver karke stars lo." },
      sunTip("Spend stars to decorate the wedding. Out of energy? Sun gives +100 energy or a magic wand.", "सितारों से शादी सजाएँ। एनर्जी ख़त्म? Sun से +100 एनर्जी या जादुई छड़ी लें।", "Stars se shaadi sajao. Energy khatam? Sun se +100 energy ya magic wand lo."),
    ],
  },
  bhoot: {
    steps: [
      { gesture: "drag", icon: "👻", en: "Slide left and right to move the cannon. It fires by itself at the ghosts.", hi: "तोप चलाने के लिए बाएँ-दाएँ खिसकाएँ। गोली भूतों पर अपने-आप चलती है।", hl: "Cannon hilane ke liye left-right slide karo. Bhooton par fire apne aap hota hai." },
      { gesture: "tap", icon: "🃏", en: "Chase ghosts to level up, then pick 1 of 3 skills. Don't let them break your wall!", hi: "भूत भगाकर लेवल बढ़ाएँ, फिर 3 में से 1 स्किल चुनें। दीवार टूटने न दें!", hl: "Bhoot bhagakar level up karo, phir 3 mein se 1 skill chuno. Deewar mat tootne do!" },
      { gesture: "watch", icon: "✨", en: "Max a skill to merge it with another. Merge two evolutions for a giant Maha skill.", hi: "स्किल फ़ुल करके दूसरी से मर्ज करें। दो मर्ज मिलाकर विशाल महा स्किल बनाएँ।", hl: "Skill max karke doosri se merge karo. Do evolutions merge karke giant Maha skill banao." },
      sunTip("Golden elites drop chests. Use Sun for supplies, a wall shield, new cards or a revive.", "सुनहरे एलीट संदूक गिराते हैं। Sun से सामान, दीवार कवच, नए पत्ते या रिवाइव लें।", "Golden elites chest giraate hain. Sun se supplies, wall shield, new cards ya revive lo."),
    ],
  },
  jet: {
    steps: [
      { gesture: "drag", icon: "✈️", en: "Drag anywhere to fly. Your jet fires fireworks by itself.", hi: "उड़ने के लिए कहीं भी खींचें। जेट अपने-आप आतिशबाज़ी चलाता है।", hl: "Udne ke liye kahin bhi drag karo. Jet apne aap fireworks chalata hai." },
      { gesture: "watch", icon: "🎆", en: "Dodge the pink smog bullets. Grab P orbs to power up and tap Anaar to clear the screen.", hi: "गुलाबी स्मॉग गोलियों से बचें। ताक़त के लिए P गोले पकड़ें, स्क्रीन साफ़ करने के लिए अनार दबाएँ।", hl: "Pink smog bullets se bacho. Power ke liye P orbs pakdo, screen saaf karne ke liye Anaar tap karo." },
      { gesture: "watch", icon: "🎁", en: "Catch the glowing chest for an 8-second super weapon. Every 10 stages it gets stronger.", hi: "चमकता संदूक पकड़ो, 8 सेकंड का सुपर हथियार मिलेगा। हर 10 स्टेज पर और ताक़तवर।", hl: "Chamakta sandook pakdo, 8 second ka super weapon milega. Har 10 stage pe aur powerful." },
      sunTip("Shot down? Use Sun to revive, get +2 Anaar or skip a stage.", "जेट गिर गया? Sun से रिवाइव करें, +2 अनार लें या स्टेज स्किप करें।", "Jet gir gaya? Sun se revive karo, +2 Anaar lo ya stage skip karo."),
    ],
  },
  sadak: {
    steps: [
      { gesture: "tap", icon: "🏍️", en: "Hold the left or right side of the screen to steer around the traffic.", hi: "ट्रैफ़िक से बचने के लिए स्क्रीन का बायाँ या दायाँ हिस्सा दबाए रखें।", hl: "Traffic se bachne ke liye screen ka left ya right side dabaye rakho." },
      { gesture: "tap", icon: "⚡", en: "Pass close to vehicles and ride behind rivals to fill nitro, then tap NITRO. Finish in the top 3!", hi: "गाड़ियों के पास से निकलें और राइडर्स के पीछे चलकर नाइट्रो भरें, फिर NITRO दबाएँ। टॉप 3 में आएँ!", hl: "Gaadiyon ke paas se niklo aur rivals ke peeche chalkar nitro bharo, phir NITRO dabao. Top 3 mein aao!" },
      { gesture: "tap", icon: "🧨", en: "Items you pick up are saved on the right. Tap to use one, then it needs time to recharge. Beat the boss every 10 stages!", hi: "उठाए गए आइटम दाईं ओर जमा होते हैं। इस्तेमाल के लिए टैप करें, फिर उसे तैयार होने में समय लगता है। हर 10 स्टेज पर बॉस को हराएँ!", hl: "Uthaye hue items right side par jama hote hain. Use karne ko tap karo, phir recharge hone mein time lagta hai. Har 10 stage par Boss ko haraao!" },
      sunTip("Use Sun for a crash shield, a full nitro tank, more time in Endless or a skip.", "Sun से क्रैश शील्ड, पूरा नाइट्रो, एंडलेस में ज़्यादा समय या स्किप लें।", "Sun se crash shield, full nitro tank, Endless mein zyada time ya skip lo."),
    ],
  },
  jod: {
    steps: [
      { gesture: "swipe", icon: "🍬", en: "Swipe any way and every sweet slides together.", hi: "किसी भी दिशा में स्वाइप करें, सारी मिठाइयाँ एक साथ खिसकेंगी।", hl: "Kisi bhi taraf swipe karo, saari mithai saath khiskegi." },
      { gesture: "watch", icon: "🎁", en: "Two of the same merge into a bigger sweet. Reach the stage goal before moves run out.", hi: "दो एक जैसी मिठाइयाँ मिलकर बड़ी बनती हैं। चालें ख़त्म होने से पहले स्टेज का लक्ष्य पूरा करें।", hl: "Do same mithai merge hokar badi banti hain. Moves khatam hone se pehle stage goal poora karo." },
      { gesture: "tap", icon: "💣", en: "Merge next to pests and bosses to hit them. Save clocks, stars and bombs, then tap to use one. Each needs a few seconds to recharge.", hi: "कीड़ों और बॉस के बगल में मर्ज करके उन्हें मारें। घड़ी, तारा और बम जमा करें, फिर टैप करके चलाएँ। हर एक कुछ सेकंड में दोबारा तैयार होता है।", hl: "Keedon aur boss ke bagal mein merge karke unhe maaro. Clock, star aur bomb jama karo, phir tap karke chalao. Har ek kuch second mein recharge hota hai." },
      sunTip("Stuck? Sun gives +5 moves, a revive or a skip.", "अटक गए? Sun से +5 चालें, रिवाइव या स्टेज स्किप लें।", "Atak gaye? Sun se +5 moves, revive ya skip lo."),
    ],
  },
  kancha: {
    steps: [
      { gesture: "drag", icon: "🎯", en: "Drag to aim the slingshot, then let go to fire a stream of marbles.", hi: "खींचकर गुलेल से निशाना लगाएँ, छोड़ते ही कंचों की लड़ी निकलेगी।", hl: "Drag karke gulel se aim karo, phir chhodo. Kanchon ki line niklegi." },
      { gesture: "watch", icon: "🧱", en: "Each hit takes 1 off a brick's number. The wall moves down after every shot, so don't let it reach you!", hi: "हर टक्कर से ईंट का नंबर 1 घटता है। हर शॉट के बाद दीवार नीचे आती है, उसे अपने पास मत पहुँचने दें!", hl: "Har hit se brick ka number 1 kam hota hai. Har shot ke baad deewar neeche aati hai, apne paas mat aane do!" },
      { gesture: "tap", icon: "🔥", en: "Collect fire, pierce, freeze and blast marbles. They stack up: tap one when you need it, then wait a few seconds for the next.", hi: "आग, भेदने, जमाने और धमाके वाले कंचे इकट्ठा करें। ये जमा होते रहते हैं: ज़रूरत पर टैप करें, फिर अगले के लिए कुछ सेकंड रुकें।", hl: "Fire, pierce, freeze aur blast kanche collect karo. Ye jama hote rehte hain: zaroorat pe tap karo, phir agle ke liye kuch second ruko." },
      sunTip("Grab +1 rings for more marbles. Use Sun for +5 marbles, a revive or a skip.", "ज़्यादा कंचों के लिए +1 रिंग पकड़ें। Sun से +5 कंचे, रिवाइव या स्टेज स्किप लें।", "Zyada kanchon ke liye +1 rings pakdo. Sun se +5 kanche, revive ya skip lo."),
    ],
  },
  bazaar: {
    steps: [
      { gesture: "tap", icon: "🛍️", en: "Tap any item that isn't covered. It drops into the tray at the bottom.", hi: "जो चीज़ ढकी न हो उस पर टैप करें। वह नीचे की ट्रे में आ जाएगी।", hl: "Jo item dhaka na ho use tap karo. Wo neeche tray mein aa jayega." },
      { gesture: "watch", icon: "✨", en: "Three of the same in the tray pack away. Quick matches build a combo for more points.", hi: "ट्रे में तीन एक जैसी होते ही हट जाती हैं। जल्दी-जल्दी जोड़ी बनाओ, कॉम्बो से ज़्यादा पॉइंट मिलेंगे।", hl: "Tray mein teen same hote hi pack ho jaate hain. Jaldi match karo, combo se zyada points milenge." },
      { gesture: "watch", icon: "🧺", en: "Clear every item to win. If all 7 slots fill up without a match, the round is over.", hi: "सारी चीज़ें हटाकर जीतें। सातों खाने बिना जोड़ी के भर गए तो राउंड ख़त्म।", hl: "Jeetne ke liye saare items hatao. Bina match ke 7 slots bhar gaye to round khatam." },
      { gesture: "tap", icon: "🐱", en: "Tap cats, crows and mice to shoo them. A boss waits every 10 stages, and beaten foes drop free helpers.", hi: "बिल्ली, कौवे और चूहे पर टैप करके भगाएँ। हर 10 स्टेज पर बॉस है, और हारे दुश्मन मुफ़्त मदद गिराते हैं।", hl: "Billi, kauwe aur chuhe ko tap karke bhagao. Har 10 stage pe boss hai, aur haare dushman free helpers girate hain." },
      sunTip("Undo is free. Stuck? Use Sun for a Magnet, Shuffle, the Cart or a revive.", "अनडू मुफ़्त है। अटक गए? Sun से चुंबक, फेरबदल, ठेला या रिवाइव लें।", "Undo free hai. Atak gaye? Sun se Magnet, Shuffle, Cart ya revive lo."),
    ],
  },
  carrom: {
    steps: [
      { gesture: "drag", icon: "↔️", en: "Slide the striker along the rail to choose where to shoot from.", hi: "स्ट्राइकर को पट्टी पर खिसकाकर तय करें कि कहाँ से मारना है।", hl: "Striker ko rail par slide karke chuno ki kahan se maarna hai." },
      { gesture: "drag", icon: "🎯", en: "Drag back from the striker and let go. Pocket your white coins, then take and cover the red Queen.", hi: "स्ट्राइकर से पीछे खींचकर छोड़ें। अपनी सफ़ेद गोटियाँ पॉकेट करें, फिर लाल क्वीन लेकर कवर करें।", hl: "Striker se peeche drag karo aur chhodo. Apne white coins pocket karo, phir red Queen lekar cover karo." },
      sunTip("Use Sun for a pro aim hint, to retake a bad shot or for one more chance.", "Sun से प्रो निशाना, ख़राब शॉट दोबारा या एक और मौक़ा लें।", "Sun se pro aim hint lo, kharab shot phir se maaro ya ek aur chance lo."),
    ],
  },
  "sun-runner": {
    steps: [
      { gesture: "tap", icon: "⬆️", en: "Tap to jump. Tap again in the air for a double jump.", hi: "कूदने के लिए टैप करें। हवा में दोबारा टैप करें तो डबल जंप।", hl: "Jump ke liye tap karo. Hawa mein phir tap karo to double jump." },
      { gesture: "watch", icon: "☀", en: "Hop over pots and crates and grab every sun on the way.", hi: "मटकों और पेटियों के ऊपर से कूदें और रास्ते के सारे सूरज उठाएँ।", hl: "Matke aur crates ke upar se koodo aur raaste ke saare sun uthao." },
      sunTip("Crashed? Revive on the spot with Sun and keep running.", "टकरा गए? Sun से वहीं रिवाइव करें और दौड़ते रहें।", "Crash ho gaye? Sun se wahin revive karo aur daudte raho."),
    ],
  },
  hilo: {
    wager: true,
    steps: [
      { gesture: "tap", icon: "🪁", en: "Pick your bet, then guess: will the next kite be Higher or Lower?", hi: "दांव चुनें, फिर अंदाज़ा लगाएँ: अगली पतंग ऊँची होगी या नीची?", hl: "Bet chuno, phir guess karo: agli patang Higher hogi ya Lower?" },
      { gesture: "watch", icon: "📈", en: "Each right guess grows your pot. A wrong guess loses it.", hi: "हर सही अंदाज़े से पॉट बढ़ता है। ग़लत अंदाज़े पर पॉट चला जाता है।", hl: "Har sahi guess se pot badhta hai. Galat guess par pot chala jaata hai." },
      { gesture: "tap", icon: "💰", en: "Tap Collect any time after one right guess to keep your pot.", hi: "एक सही अंदाज़े के बाद कभी भी Collect दबाकर पॉट ले लें।", hl: "Ek sahi guess ke baad kabhi bhi Collect tap karke apna pot rakh lo." },
    ],
  },
  rally: {
    wager: true,
    steps: [
      { gesture: "watch", icon: "🛺", en: "Check each auto's form. Better form means lower odds.", hi: "हर ऑटो का फ़ॉर्म देखें। अच्छा फ़ॉर्म = कम ऑड्स।", hl: "Har auto ka form dekho. Better form matlab kam odds." },
      { gesture: "tap", icon: "🎟️", en: "Pick a bet size, then tap the odds: Winner, Top 2 or the exact 1-2.", hi: "दांव चुनें, फिर ऑड्स पर टैप करें: विजेता, टॉप 2 या सही 1-2।", hl: "Bet size chuno, phir odds tap karo: Winner, Top 2 ya exact 1-2." },
      { gesture: "tap", icon: "🏁", en: "Press Race! and watch the autos go.", hi: "Race! दबाएँ और ऑटो की दौड़ देखें।", hl: "Race! dabao aur autos ki race dekho." },
    ],
  },
  mines: {
    wager: true,
    steps: [
      { gesture: "tap", icon: "🌶️", en: "Pick your bet and how many chillies hide in the 25 boxes.", hi: "दांव चुनें और 25 डिब्बों में कितनी मिर्चें छिपी हों, यह चुनें।", hl: "Bet chuno, aur ye bhi ki 25 boxes mein kitni mirchi chhupi hon." },
      { gesture: "tap", icon: "🍬", en: "Open boxes one by one. A sweet grows your prize, a chilli takes it all.", hi: "एक-एक करके डिब्बे खोलें। मिठाई इनाम बढ़ाती है, मिर्च सब ले जाती है।", hl: "Ek ek karke boxes kholo. Mithai prize badhati hai, mirchi sab le jaati hai." },
      { gesture: "tap", icon: "💰", en: "Tap Collect any time after your first sweet to keep the prize.", hi: "पहली मिठाई के बाद कभी भी Collect दबाकर इनाम ले लें।", hl: "Pehli mithai ke baad kabhi bhi Collect tap karke prize rakh lo." },
    ],
  },
  drop: {
    wager: true,
    steps: [
      { gesture: "tap", icon: "🎚️", en: "Pick your bet and the risk: low, medium or high.", hi: "दांव और जोखिम चुनें: कम, मध्यम या ज़्यादा।", hl: "Bet aur risk chuno: low, medium ya high." },
      { gesture: "tap", icon: "🎨", en: "Drop 1, 3 or 5 colour balls from the pichkari.", hi: "पिचकारी से 1, 3 या 5 रंग की गेंदें गिराएँ।", hl: "Pichkari se 1, 3 ya 5 colour balls girao." },
      { gesture: "watch", icon: "🏺", en: "Each ball lands in a pot. The number on the pot is your multiplier.", hi: "हर गेंद एक मटके में गिरती है। मटके पर लिखा नंबर आपका गुणक है।", hl: "Har ball ek matke mein girti hai. Matke ka number tumhara multiplier hai." },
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
  hl: {
    title: "Kaise khelein",
    play: "Chalo khelein!",
    reopen: "Kaise khelein",
    sunNote: "Items Sun se milte hain. Pehle price dikhta hai aur tum confirm karte ho.",
    wagerNote: "Sirf 18+. Sun sirf game ke fun ke liye hai, withdraw nahi ho sakta.",
    gate: ["Sirf 18+. Khelne ke liye tumhari age kam se kam 18 honi chahiye.", "Sun ek in-game currency hai. Ise withdraw, paise mein exchange ya kisi ko transfer nahi kiya ja sakta.", "Break lete raho. Jab maza na aaye, ruk jao."],
    gateOk: "Main 18+ hoon — Chalo khelein",
    step: "Step",
  },
} as const;
