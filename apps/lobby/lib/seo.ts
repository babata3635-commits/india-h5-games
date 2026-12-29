// SEO 共用：正式域名、品牌名、哪些页面有印地语版本、哪些游戏不进索引。
// 印地语页面放在 /hi 前缀下（/hi、/hi/game/<slug>），只给有印地语文案的自研游戏做。
import type { Metadata } from "next";
import { allGames, getGame, type GameDefinition } from "@/data/games";
import { categoryBySlug, categoryPageFor, type CategoryPage } from "@/lib/categories";

/** 正式站点地址（不带结尾斜杠）。www 和 *.pages.dev 都用 canonical 指回这里。 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://sunqq.app").replace(/\/+$/, "");
export const SITE_NAME = "SunQQ";
export const DEFAULT_OG_IMAGE = "/banners/cricket.webp";

export type SeoLang = "en" | "hi";

/**
 * 只有自研游戏做 SEO（用户要求）：第三方（GameMonetize）游戏页不进索引、不进 sitemap。
 * 竞猜类（Prediction）也不进：合规还没定（待律师），避免被当成赌博类页面。页面本身照常能玩。
 */
export function isIndexable(game: GameDefinition) {
  return !!game.exclusive && game.category !== "Prediction";
}

/** 有印地语页面的游戏：自研游戏（有 hindiTitle/hindiDescription） */
export function hasHindi(game: GameDefinition) {
  return !!game.exclusive && !!game.hindiTitle && game.hindiTitle !== game.title;
}

export const hindiGames = () => allGames.filter(hasHindi);

/** 当前路径在另一种语言下的地址；没有对应页面时返回 null */
export function altPath(pathname: string, to: SeoLang | "hl"): string | null {
  const isHi = pathname === "/hi" || pathname.startsWith("/hi/");
  const base = isHi ? pathname.slice(3) || "/" : pathname;
  if (to !== "hi") return base; // Hinglish 没有单独的网址，和英文共用
  if (base === "/") return "/hi";
  const m = base.match(/^\/game\/([^/]+)\/?$/);
  if (m) { const g = getGame(decodeURIComponent(m[1])); return g && hasHindi(g) ? `/hi/game/${g.slug}` : null; }
  const c = base.match(/^\/([a-z-]+)\/?$/);
  if (c && categoryBySlug(c[1])) return `/hi/${c[1]}`;
  return null;
}

export const abs = (path: string) => (/^https?:\/\//.test(path) ? path : `${SITE_URL}${path.startsWith("/") ? "" : "/"}${path}`);

/** 截到搜索结果能显示的长度（约 155 字符），按词断开 */
export function clip(text: string, max = 155) {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20))}…`;
}

const CATEGORY_WORD: Record<string, { en: string; hi: string }> = {
  Cricket: { en: "cricket game", hi: "क्रिकेट गेम" },
  "Ludo & Board": { en: "ludo board game", hi: "लूडो बोर्ड गेम" },
  Action: { en: "action game", hi: "एक्शन गेम" },
  Racing: { en: "racing game", hi: "रेसिंग गेम" },
  Puzzle: { en: "puzzle game", hi: "पज़ल गेम" },
  Shooting: { en: "shooting game", hi: "शूटिंग गेम" },
  Prediction: { en: "party game", hi: "पार्टी गेम" },
};

export function gameImage(game: GameDefinition) {
  return game.banner || game.thumb || DEFAULT_OG_IMAGE;
}

export function gameMetadata(game: GameDefinition, lang: SeoLang): Metadata {
  const hi = lang === "hi" && hasHindi(game);
  const path = hi ? `/hi/game/${game.slug}` : `/game/${game.slug}`;
  const word = CATEGORY_WORD[game.category] || { en: "game", hi: "गेम" };
  const indexable = isIndexable(game);
  // 竞猜类标题不写"free/win"之类字眼，只写名字和"在线玩"
  const title = !indexable
    ? `${hi ? game.hindiTitle : game.title} — ${hi ? "ऑनलाइन खेलें" : "Play Online"}`
    : hi
      ? `${game.hindiTitle} — ऑनलाइन फ्री ${word.hi} खेलें`
      : `${game.title} — Play Free Online ${word.en.replace(/\b\w/g, (c) => c.toUpperCase())}`;
  const description = clip(hi ? game.hindiDescription : game.description);
  const image = gameImage(game);
  const languages: Record<string, string> = { en: `/game/${game.slug}` };
  if (hasHindi(game)) { languages.hi = `/hi/game/${game.slug}`; languages["x-default"] = `/game/${game.slug}`; }
  return {
    title,
    description,
    alternates: { canonical: path, languages },
    robots: indexable ? undefined : { index: false, follow: true },
    openGraph: {
      title, description, url: path, type: "website", siteName: SITE_NAME,
      locale: hi ? "hi_IN" : "en_IN",
      images: [{ url: image, alt: hi ? game.hindiTitle : game.title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

/** VideoGame + BreadcrumbList 结构化数据 */
export function gameJsonLd(game: GameDefinition, lang: SeoLang) {
  const hi = lang === "hi" && hasHindi(game);
  const url = abs(hi ? `/hi/game/${game.slug}` : `/game/${game.slug}`);
  const name = hi ? game.hindiTitle : game.title;
  const cp = isIndexable(game) ? categoryPageFor(game.category) : undefined;
  return [
    {
      "@context": "https://schema.org",
      "@type": "VideoGame",
      name,
      ...(hi ? { alternateName: game.title } : {}),
      url,
      description: hi ? game.hindiDescription : game.description,
      image: abs(game.poster || gameImage(game)),
      genre: game.category,
      gamePlatform: ["Web browser", "Android", "iOS"],
      applicationCategory: "Game",
      operatingSystem: "Any (web browser)",
      inLanguage: hi ? "hi" : "en",
      isAccessibleForFree: true,
      ...(game.exclusive ? { publisher: { "@type": "Organization", name: SITE_NAME, url: SITE_URL } } : {}),
      ...(game.tags?.includes("18+") ? { typicalAgeRange: "18-" } : {}),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: hi ? "होम" : "Home", item: abs(hi ? "/hi" : "/") },
        ...(cp ? [{ "@type": "ListItem", position: 2, name: cp[hi ? "hi" : "en"].name, item: abs(`${hi ? "/hi" : ""}/${cp.slug}`) }] : []),
        { "@type": "ListItem", position: cp ? 3 : 2, name, item: url },
      ],
    },
  ];
}

export function siteJsonLd(lang: SeoLang) {
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      url: abs(lang === "hi" ? "/hi" : "/"),
      inLanguage: lang,
    },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: SITE_NAME,
      url: SITE_URL,
      logo: abs("/icons/icon.svg"),
    },
  ];
}

export const HOME_META: Record<SeoLang, { title: string; description: string }> = {
  en: {
    title: "SunQQ — Free Online Games in India | Cricket, Ludo, Puzzle",
    description: "Play free online games on your phone — no download. Original Indian cricket, ludo, puzzle, tower-defence and shooting games, made for Android and low-data 4G.",
  },
  hi: {
    title: "SunQQ — ऑनलाइन फ्री गेम खेलें | क्रिकेट, लूडो, पज़ल",
    description: "मोबाइल पर बिना डाउनलोड फ्री ऑनलाइन गेम खेलें। भारतीय क्रिकेट, लूडो, पज़ल, टावर डिफ़ेंस और शूटिंग गेम — Android और कम डेटा पर भी तेज़।",
  },
};

export function homeMetadata(lang: SeoLang): Metadata {
  const m = HOME_META[lang];
  const path = lang === "hi" ? "/hi" : "/";
  return {
    title: { absolute: m.title },
    description: m.description,
    alternates: { canonical: path, languages: { en: "/", hi: "/hi", "x-default": "/" } },
    openGraph: { title: m.title, description: m.description, url: path, type: "website", siteName: SITE_NAME, locale: lang === "hi" ? "hi_IN" : "en_IN", images: [{ url: DEFAULT_OG_IMAGE, alt: SITE_NAME }] },
    twitter: { card: "summary_large_image", title: m.title, description: m.description, images: [DEFAULT_OG_IMAGE] },
  };
}

export function categoryMetadata(cp: CategoryPage, lang: SeoLang): Metadata {
  const m = cp[lang];
  const path = `${lang === "hi" ? "/hi" : ""}/${cp.slug}`;
  const first = allGames.find((g) => g.category === cp.category && g.exclusive);
  const image = first ? gameImage(first) : DEFAULT_OG_IMAGE;
  return {
    title: m.title,
    description: m.description,
    alternates: { canonical: path, languages: { en: `/${cp.slug}`, hi: `/hi/${cp.slug}`, "x-default": `/${cp.slug}` } },
    openGraph: { title: m.title, description: m.description, url: path, type: "website", siteName: SITE_NAME, locale: lang === "hi" ? "hi_IN" : "en_IN", images: [{ url: image, alt: m.h1 }] },
    twitter: { card: "summary_large_image", title: m.title, description: m.description, images: [image] },
  };
}

export function categoryJsonLd(cp: CategoryPage, lang: SeoLang, games: GameDefinition[]) {
  const hi = lang === "hi";
  const url = abs(`${hi ? "/hi" : ""}/${cp.slug}`);
  const gameUrl = (g: GameDefinition) => abs(hi && hasHindi(g) ? `/hi/game/${g.slug}` : `/game/${g.slug}`);
  return [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: cp[lang].h1,
      url,
      inLanguage: lang,
      mainEntity: {
        "@type": "ItemList",
        itemListElement: games.map((g, i) => ({ "@type": "ListItem", position: i + 1, url: gameUrl(g), name: hi && hasHindi(g) ? g.hindiTitle : g.title })),
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: hi ? "होम" : "Home", item: abs(hi ? "/hi" : "/") },
        { "@type": "ListItem", position: 2, name: cp[lang].name, item: url },
      ],
    },
  ];
}
