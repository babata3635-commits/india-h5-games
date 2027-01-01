// 游戏文件走 CDN 时，大厅这一侧只做一件事：提前和 CDN 建好连接。
// 真正把游戏切到 CDN 的是构建脚本 scripts/game-cdn.mjs，说明见 docs/integration/game-cdn.md。
import { CDN_GAMES, cdnOrigin } from "../../../scripts/game-cdn.mjs";

/** 这款游戏的文件从哪个 CDN 下载；没开或不在名单里返回 ""。只在服务端渲染时用。 */
export function gameCdn(iframeUrl: string | undefined, env: Record<string, string | undefined> = {
  NEXT_PUBLIC_GAME_CDN: process.env.NEXT_PUBLIC_GAME_CDN,
  CF_PAGES_BRANCH: process.env.CF_PAGES_BRANCH,
}): string {
  const slug = /^\/games\/([\w-]+)\//.exec(iframeUrl ?? "")?.[1];
  return slug && CDN_GAMES.includes(slug) ? cdnOrigin(env) : "";
}
