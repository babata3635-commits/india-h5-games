// 游戏界面挂屏广告的内容：后台配了图就轮播那些图；没配就放自家游戏（推荐其他自研游戏，竞猜不推）。
import type { GameDefinition } from "@/data/games";
import { GAME_ART } from "@/lib/game-art";
import type { AdCreative } from "@/lib/promo";
import type { PartnerPixel } from "@/lib/partner-pixel";

export type Slide =
  | { kind: "image"; id: string; image: string; link: string; pixel?: PartnerPixel }
  | { kind: "game"; id: string; title: string; tagline: string; image: string; href: string };

export function houseSlides(all: GameDefinition[], current: string, art: "banner" | "poster", hi: boolean): Slide[] {
  const list = all.filter((g) => g.exclusive && g.slug !== current && g.category !== "Prediction" && GAME_ART[g.slug]);
  return list.map((g) => ({
    kind: "game" as const,
    id: g.slug,
    title: hi && g.hindiTitle ? g.hindiTitle : g.title,
    tagline: g.tagline ?? "",
    image: GAME_ART[g.slug]![art],
    href: `${hi ? "/hi" : ""}/game/${g.slug}`,
  }));
}

export function slidesFor(custom: AdCreative[], fallback: Slide[]): Slide[] {
  const imgs = custom.filter((c) => c.enabled !== false && c.image);
  if (imgs.length) return imgs.map((c) => ({ kind: "image" as const, id: c.id, image: c.image, link: c.link, pixel: c.pixel }));
  return fallback;
}

/** 从第 start 张开始的顺序（每次进游戏页从随机一张开始，避免总是同一款）。 */
export function rotate<T>(list: T[], start: number): T[] {
  if (!list.length) return list;
  const k = ((start % list.length) + list.length) % list.length;
  return [...list.slice(k), ...list.slice(0, k)];
}
