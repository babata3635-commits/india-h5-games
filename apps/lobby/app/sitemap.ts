import type { MetadataRoute } from "next";
import { allGames as games } from "@/data/games";
import { SITE_URL, hasHindi, isIndexable } from "@/lib/seo";
import { CATEGORY_PAGES } from "@/lib/categories";

// 只列能被收录的页面：竞猜类（Prediction）不进 sitemap；自研游戏带印地语版本的 hreflang。
export default function sitemap(): MetadataRoute.Sitemap {
  const u = (p: string) => `${SITE_URL}${p}`;
  const lastModified = new Date();
  const home = { languages: { en: u("/"), hi: u("/hi") } };
  const list: MetadataRoute.Sitemap = [
    { url: u("/"), lastModified, changeFrequency: "daily", priority: 1, alternates: home },
    { url: u("/hi"), lastModified, changeFrequency: "daily", priority: 0.9, alternates: home },
    { url: u("/terms"), changeFrequency: "monthly", priority: 0.2 },
    { url: u("/privacy"), changeFrequency: "monthly", priority: 0.2 },
  ];
  for (const c of CATEGORY_PAGES) {
    const alternates = { languages: { en: u(`/${c.slug}`), hi: u(`/hi/${c.slug}`) } };
    list.push({ url: u(`/${c.slug}`), lastModified, changeFrequency: "weekly", priority: 0.85, alternates });
    list.push({ url: u(`/hi/${c.slug}`), lastModified, changeFrequency: "weekly", priority: 0.75, alternates });
  }
  for (const g of games.filter(isIndexable)) {
    const en = u(`/game/${g.slug}`);
    if (hasHindi(g)) {
      const alternates = { languages: { en, hi: u(`/hi/game/${g.slug}`) } };
      list.push({ url: en, lastModified, changeFrequency: "weekly", priority: 0.9, alternates });
      list.push({ url: u(`/hi/game/${g.slug}`), lastModified, changeFrequency: "weekly", priority: 0.8, alternates });
    } else {
      list.push({ url: en, changeFrequency: "monthly", priority: 0.5 });
    }
  }
  return list;
}
