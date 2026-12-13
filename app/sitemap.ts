import type { MetadataRoute } from "next";
import { allGames as games } from "@/data/games";
export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "https://india-h5-games.vercel.app";
  return [{ url: base, changeFrequency: "daily", priority: 1 }, ...games.map((game) => ({ url: `${base}/game/${game.slug}`, changeFrequency: "weekly" as const, priority: game.slug === "super-ipl-cricket" ? 0.95 : 0.8 }))];
}
