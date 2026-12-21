export const runtime = "edge";
// 分享落地页：给 WhatsApp / Telegram / Facebook 的爬虫看 Open Graph 预览（游戏封面 + “来挑战我”），
// 真人打开后马上跳到游戏页（带房间码就直接进房间）。
import { getGame } from "@/data/games";
import { cleanName, cleanRoom, cleanScore, shareDescription, shareTitle, shareable, type ShareInfo } from "@/lib/share";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const url = new URL(req.url);
  const game = getGame(slug);
  if (!shareable(game)) return new Response(null, { status: 302, headers: { location: "/" } });
  const room = cleanRoom(url.searchParams.get("room"));
  const score = cleanScore(url.searchParams.get("score"));
  const info: ShareInfo = room
    ? { kind: "room", room, by: cleanName(url.searchParams.get("by")) }
    : { kind: "score", score: score ?? 0, by: cleanName(url.searchParams.get("by")) };
  const target = new URL(`/game/${game.slug}`, url);
  if (room) target.searchParams.set("room", room);
  // 来源参数带到游戏页，大厅据此记归因（见 lib/track.ts）
  for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid", "ttclid"]) {
    const v = url.searchParams.get(k);
    if (v) target.searchParams.set(k, v.slice(0, 200));
  }
  const title = score === null && !room ? `Play ${game.title} free` : shareTitle(game, info);
  const desc = shareDescription(game, info);
  const image = new URL(`/og/${game.slug}.jpg`, url).toString();
  // 规范地址：只留我们自己的参数（Next 会往 req.url 里加路由参数）
  const self = new URL(`/r/${game.slug}`, url);
  for (const k of ["room", "score", "by"]) {
    const v = url.searchParams.get(k);
    if (v) self.searchParams.set(k, k === "by" ? info.by ?? "" : k === "room" ? room : String(score));
  }
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="SunQQ">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(self.toString())}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="robots" content="noindex">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0f0b15;color:#fff;font:600 16px system-ui,sans-serif;text-align:center}a{color:#f6c453}</style>
</head><body><div><p>${esc(title)}</p><p><a href="${esc(target.pathname + target.search)}">Open ${esc(game.title)} →</a></p></div>
<script>location.replace(${JSON.stringify(target.pathname + target.search)})</script>
</body></html>`;
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}
