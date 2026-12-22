// 分类落地页主体（/cricket-games 和 /hi/cricket-games 共用）。服务端组件。
import Link from "next/link";
import { allGames, type GameDefinition } from "@/data/games";
import GameCard from "@/components/GameCard";
import { CATEGORY_PAGES, type CategoryPage } from "@/lib/categories";
import { categoryJsonLd, type SeoLang } from "@/lib/seo";

export function categoryGames(cp: CategoryPage): GameDefinition[] {
  // 落地页只放自研游戏
  return allGames.filter((g) => g.category === cp.category && g.exclusive);
}

export default function CategoryPageView({ cp, lang }: { cp: CategoryPage; lang: SeoLang }) {
  const hi = lang === "hi";
  const m = cp[lang];
  const games = categoryGames(cp);
  return (
    <main className="mx-auto max-w-7xl px-3 pb-16 pt-4 sm:px-6 sm:pt-6">
      {categoryJsonLd(cp, lang, games).map((ld, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      ))}
      <nav aria-label="Breadcrumb" className="text-xs font-bold text-[#8a9bc4]">
        <Link href={hi ? "/hi" : "/"} className="hover:text-white">{hi ? "होम" : "Home"}</Link>
        <span className="px-1.5">›</span>
        <span className="text-[#d5def2]">{m.name}</span>
      </nav>
      <h1 className="mt-3 text-2xl font-black tracking-[-.03em] text-white sm:text-3xl">{m.h1}</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[#a8b5d6]">{m.intro}</p>

      <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label={m.h1}>
        {games.map((g, i) => (
          <li key={g.slug}><GameCard game={g} variant="feature" eager={i < 4} /></li>
        ))}
      </ul>

      <section className="mt-10" aria-labelledby="more-categories">
        <h2 id="more-categories" className="text-base font-black text-white">{hi ? "और कैटेगरी" : "More game categories"}</h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {CATEGORY_PAGES.filter((c) => c.slug !== cp.slug).map((c) => (
            <li key={c.slug}>
              <Link href={`${hi ? "/hi" : ""}/${c.slug}`} className="inline-block rounded-full border border-[#2f4a82] px-3.5 py-2 text-xs font-bold text-[#dbe3f4] hover:border-[#ff8a1f] hover:text-white">{c[lang].h1}</Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
