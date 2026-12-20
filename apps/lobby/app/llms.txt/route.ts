// /llms.txt：给 ChatGPT、Claude、Perplexity 等 AI 工具看的站点说明（llmstxt.org 格式）。
// 只列自研、可收录的游戏（和 sitemap 一致），构建时生成为静态文件。
import { allGames } from "@/data/games";
import { CATEGORY_PAGES } from "@/lib/categories";
import { SITE_NAME, SITE_URL, hasHindi, isIndexable } from "@/lib/seo";

export const dynamic = "force-static";

export function GET() {
  const games = allGames.filter(isIndexable);
  const lines = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_NAME} (${SITE_URL}) is a free browser game site for India with original games: cricket, ludo, puzzle, tower defence and shooting. Games run instantly on Android, iPhone and desktop with no download or sign-up. Pages are in English and Hindi (under /hi). Sun is a virtual in-game currency used for revives and power-ups; it has no cash value and cannot be withdrawn.`,
    "",
    "## Game categories",
    "",
    ...CATEGORY_PAGES.map((c) => `- [${c.en.h1}](${SITE_URL}/${c.slug}): ${c.en.description}`),
    "",
    "## Original games",
    "",
    ...games.map((g) => `- [${g.title}](${SITE_URL}/game/${g.slug}) (${g.category}${hasHindi(g) ? `; Hindi: ${SITE_URL}/hi/game/${g.slug}` : ""}): ${g.description.replace(/\s+/g, " ")}`),
    "",
    "## Optional",
    "",
    `- [Terms of Service](${SITE_URL}/terms)`,
    `- [Privacy Policy](${SITE_URL}/privacy)`,
    `- [Sitemap](${SITE_URL}/sitemap.xml)`,
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
