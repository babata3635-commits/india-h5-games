import type { MetadataRoute } from "next";
import { allGames as games } from "@/data/games";
export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "https://india-h5-games.vercel.app";
  return [{ url: base, changeFrequency: "daily", priority: 1 }, { url: `${base}/terms`, changeFrequency: "monthly", priority: 0.3 }, { url: `${base}/privacy`, changeFrequency: "monthly", priority: 0.3 }, ...games.map((game, i) => ({ url: `${base}/game/${game.slug}`, changeFrequency: "weekly" as const, priority: i < 5 ? 0.95 : 0.8 }))];
}
