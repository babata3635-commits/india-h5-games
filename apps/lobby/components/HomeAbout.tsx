// 首页底部的介绍区：给搜索引擎一段可读的正文 + 首页唯一的 H1 + 按分类列出的自研游戏链接。
// 服务端组件，不依赖语言切换状态：/ 输出英语，/hi 输出印地语。
import Link from "next/link";
import { allGames } from "@/data/games";
import { hasHindi, isIndexable, type SeoLang } from "@/lib/seo";
import { categoryPageFor } from "@/lib/categories";

const CAT_HI: Record<string, string> = { Cricket: "क्रिकेट", "Ludo & Board": "लूडो और बोर्ड", Action: "एक्शन", Racing: "रेसिंग", Puzzle: "पज़ल", Shooting: "शूटिंग" };

const COPY = {
  en: {
    h1: "Free online games for India — play instantly, no download",
    p: "SunQQ brings original games made for India: gully cricket, ludo, rangoli puzzles, tower defence and festival shooters. Every game runs in your phone browser on Android or iPhone, loads fast on 4G and needs no app or sign-up. Earn Sun from short dramas and use it for revives and power-ups inside our originals.",
    originals: "SunQQ original games",
  },
  hi: {
    h1: "भारत के लिए फ्री ऑनलाइन गेम — बिना डाउनलोड तुरंत खेलें",
    p: "SunQQ पर भारत के लिए बने ओरिजिनल गेम खेलें: गली क्रिकेट, लूडो, रंगोली पज़ल, टावर डिफ़ेंस और त्योहार वाले शूटिंग गेम। हर गेम Android या iPhone के ब्राउज़र में चलता है, 4G पर जल्दी खुलता है और ऐप या साइन-अप की ज़रूरत नहीं। शॉर्ट ड्रामा से Sun कमाएँ और हमारे गेम में रिवाइव और पावर-अप के लिए इस्तेमाल करें।",
    originals: "SunQQ ओरिजिनल गेम",
  },
} as const;

export default function HomeAbout({ lang }: { lang: SeoLang }) {
  const c = COPY[lang];
  const hi = lang === "hi";
  const originals = allGames.filter((g) => g.exclusive && isIndexable(g));
  const byCat = new Map<string, typeof originals>();
  for (const g of originals) byCat.set(g.category, [...(byCat.get(g.category) || []), g]);
  return (
    <section className="mx-auto max-w-7xl px-3 pb-4 sm:px-6" aria-labelledby="about-khelo24">
      <div className="rounded-2xl border border-[#221b30] bg-[#120e19] p-4 sm:p-6">
        <h1 id="about-khelo24" className="text-base font-black text-[#e2e8f6] sm:text-lg">{c.h1}</h1>
        <p className="mt-2 max-w-3xl text-xs leading-6 text-[#8a9bc4]">{c.p}</p>
        <h2 className="mt-4 text-sm font-black text-[#d5def2]">{c.originals}</h2>
        <div className="mt-2 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-3">
          {[...byCat].map(([cat, games]) => (
            <p key={cat} className="leading-6 text-[#8a9bc4]">
              {(() => {
                const cp = categoryPageFor(cat);
                const label = hi ? CAT_HI[cat] || cat : cat;
                return cp ? <Link href={`${hi ? "/hi" : ""}/${cp.slug}`} className="font-bold text-[#b5c1de] hover:text-[#ffc93c]">{label}: </Link> : <span className="font-bold text-[#b5c1de]">{label}: </span>;
              })()}
              {games.map((g, i) => (
                <span key={g.slug}>{i > 0 && ", "}<Link href={hi && hasHindi(g) ? `/hi/game/${g.slug}` : `/game/${g.slug}`} className="hover:text-[#ffc93c]">{hi && hasHindi(g) ? g.hindiTitle : g.title}</Link></span>
              ))}
            </p>
          ))}
        </div>
      </div>
    </section>
  );
}
