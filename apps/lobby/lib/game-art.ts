// 自研游戏的大厅美术（内容组绘制）。按 slug 约定放在 public/ 下：
//   covers/<slug>.webp   800×600  卡片封面，带标题艺术字
//   banners/<slug>.webp  1600×800 首页轮播横幅，不带字，主体在右半边
//   posters/<slug>.webp  720×1280 详情页竖版海报
// 新游戏上架：把三张图放进去，再把 slug 加到 ART_SLUGS。没列在这里的游戏退回渐变加表情的占位样式。
const ART_SLUGS = ["runner", "match3", "cricket", "diya", "blocks", "rang", "qila", "bagh", "jod", "kancha", "bazaar", "shaadi", "bhoot", "jet", "sadak", "gaon", "goti", "carrom", "chakka", "sun-runner", "hilo", "rally", "mines", "drop"] as const;

export type GameArt = { cover: string; banner: string; poster: string };

export const GAME_ART: Record<string, GameArt> = Object.fromEntries(
  ART_SLUGS.map((slug) => [slug, { cover: `/covers/${slug}.webp`, banner: `/banners/${slug}.webp`, poster: `/posters/${slug}.webp` }]),
);

// 首页主推：这些游戏排在轮播、自研精品和 Top 5 的最前面（按这里的顺序）。改主推就改这一行。
// 12-21 用户定：Carrom Adda、Jugaad Jet、Laddu Jod 排第 1、2、3，原主推 Gulal Drop、Mithai Box、Kancha Blast 顺延到 4–6。
// 12-22 用户定：三款新游戏 Bazaar Jodi、Bhoot Bhagao、Shaadi Sajao 紧跟前三，排第 4–6。
export const FEATURED_SLUGS: readonly string[] = ["carrom", "jet", "jod", "bazaar", "bhoot", "shaadi", "drop", "mines", "kancha"];

// 不进首页轮播的游戏（12-22 用户定：轮播太长，去掉当时线上最后五张）。只是不上轮播，网格、分类、搜索照常显示。
export const HERO_HIDDEN_SLUGS: readonly string[] = ["goti", "qila", "bagh", "chakka", "sun-runner"];

// 卡片和轮播上带 "New" 角标的游戏。过了新鲜期把 slug 从这里删掉即可。
export const NEW_SLUGS: readonly string[] = ["bazaar", "bhoot", "shaadi"];
export const isNewGame = (slug: string) => NEW_SLUGS.includes(slug);

/** 把主推游戏按 FEATURED_SLUGS 的顺序挪到最前，其余保持原顺序。 */
export function featuredFirst<T extends { slug: string }>(list: T[]): T[] {
  const rank = (slug: string) => {
    const i = FEATURED_SLUGS.indexOf(slug);
    return i === -1 ? FEATURED_SLUGS.length : i;
  };
  return list.map((g, i) => ({ g, i })).sort((a, b) => rank(a.g.slug) - rank(b.g.slug) || a.i - b.i).map((x) => x.g);
}
