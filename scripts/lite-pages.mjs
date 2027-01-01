#!/usr/bin/env node
/**
 * 广告访客"先加载游戏"（说明见 docs/integration/lite-landing.md）。大厅 next build 之后执行：
 *
 * 1. 把 apps/lobby/lite/main.ts 打成一个小包（几 KB，里面是大厅同一份埋点代码 + 回答游戏 init 的一小段）；
 * 2. 改写 LITE_GAMES 里那些游戏页的静态 HTML（/game/<slug> 和 /hi/game/<slug>）：
 *    大厅自己的脚本标签（/_next/static/chunks/*.js）从 HTML 里拿掉，地址交给小包，由它决定什么时候下——
 *    广告点击等游戏能玩了再下，其他访客一进来就下（和以前一样）。
 *
 * 只动直接打开页面时拿到的 HTML；站内跳转用的 .rsc 不动，所以从首页点进游戏的流程完全没变。
 * 任何一步对不上（Next 换了输出格式、页面里没有抢跑脚本…）就原样不动并打印原因：页面照旧能用，只是没提速。
 * NEXT_PUBLIC_LITE=off 可以整个关掉。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** 用这个办法的游戏页：slug → 阳光 SDK 的 gameId。先只有打飞机（投广告的那款）。 */
export const LITE_GAMES = { jet: 'jet' };

const SCRIPT = /<script\b([^>]*)><\/script>/g;
const PRELOAD = /<link\b[^>]*\brel="preload"[^>]*>/g;
const attr = (tag, name) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];

const OPEN = '<script>window.__k24liteCfg=';
const MARK = ';/*lite*/';
/** 放进 <script> 里的文本不能出现 </script、<!-- */
const inlineSafe = (js) => js.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');

/**
 * 改写一页 HTML。返回 { html, chunks }；不该改（或认不出）时返回 { skip: 原因 }。
 * @param {string} html
 * @param {string} bundle 小包的代码
 * @param {string} gameId
 */
export function rewriteForLite(html, bundle, gameId) {
  // 已经改写过（构建脚本跑了两遍）：只换成这次打的小包
  const done = html.indexOf(OPEN);
  if (done >= 0) {
    const mark = html.indexOf(MARK, done);
    const close = html.indexOf('</script>', mark);
    if (mark < 0 || close < 0) return { skip: 'already rewritten, but not by this script' };
    const cfg = JSON.parse(html.slice(done + OPEN.length, mark));
    return {
      html: html.slice(0, mark + MARK.length) + inlineSafe(bundle) + html.slice(close),
      chunks: cfg.chunks,
    };
  }
  // 抢跑脚本（lib/game-frame.ts、lib/early-boot.ts）都在才有意义：小包靠它们加载游戏、拿开局数据
  if (!html.includes('__k24early') || !html.includes('__k24boot'))
    return { skip: 'no early scripts on this page (NEXT_PUBLIC_SUN_API not set?)' };
  if (!html.includes('data-k24-loading')) return { skip: 'loading cover not found' };
  const end = html.lastIndexOf('</body>');
  if (end < 0) return { skip: 'no </body>' };

  /** @type {[string, string][]} */
  const chunks = [];
  let out = html.replace(SCRIPT, (tag, attrs) => {
    const src = attr(attrs, 'src');
    if (!src || !src.includes('/_next/static/chunks/') || !/\basync\b/.test(attrs)) return tag;
    if (/\bnomodule\b/i.test(attrs)) return tag;
    chunks.push([src.replace(/&amp;/g, '&'), attr(attrs, 'id') ?? '']);
    return '';
  });
  if (chunks.length < 3) return { skip: `only ${chunks.length} lobby script tags found` };
  // 这些脚本的预加载提示也要拿掉，不然浏览器照样一进来就下
  out = out.replace(PRELOAD, (tag) =>
    attr(tag, 'as') === 'script' && (attr(tag, 'href') ?? '').includes('/_next/static/') ? '' : tag,
  );
  const cfg = JSON.stringify({ gameId, chunks }).replace(/</g, '\\u003c');
  const at = out.lastIndexOf('</body>');
  const inline = `${OPEN}${cfg}${MARK}${inlineSafe(bundle)}</script>`;
  return { html: out.slice(0, at) + inline + out.slice(at), chunks };
}

/** 打小包。esbuild 是大厅的开发依赖。 */
export async function buildLiteBundle(lobbyDir, env = process.env) {
  // esbuild 装在大厅的依赖里，从大厅的位置去找
  const found = createRequire(path.join(lobbyDir, 'package.json')).resolve('esbuild');
  const { build } = await import(pathToFileURL(found).href);
  const r = await build({
    entryPoints: [path.join(lobbyDir, 'lite/main.ts')],
    absWorkingDir: lobbyDir,
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2019',
    legalComments: 'none',
    define: {
      'process.env.NEXT_PUBLIC_SUN_API': JSON.stringify(env.NEXT_PUBLIC_SUN_API ?? ''),
      'process.env.NODE_ENV': '"production"',
    },
    // lib/track.ts 开头的 "use client" 是给 Next 看的，这里没有意义
    logOverride: { 'module-level-directive': 'silent' },
  });
  return r.outputFiles[0].text.trim();
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const lobby = path.join(root, 'apps/lobby');
  if ((process.env.NEXT_PUBLIC_LITE ?? '').toLowerCase() === 'off') {
    console.log('[lite] NEXT_PUBLIC_LITE=off, skipped');
    return;
  }
  const pages = Object.entries(LITE_GAMES).flatMap(([slug, gameId]) =>
    ['game', 'hi/game'].map((dir) => ({
      gameId,
      file: path.join(lobby, '.next/server/app', dir, `${slug}.html`),
    })),
  );
  const found = pages.filter((p) => existsSync(p.file));
  if (!found.length) {
    console.log('[lite] no prerendered game pages found, skipped');
    return;
  }
  const bundle = await buildLiteBundle(lobby);
  for (const p of found) {
    const rel = path.relative(lobby, p.file);
    const r = rewriteForLite(readFileSync(p.file, 'utf8'), bundle, p.gameId);
    if (r.skip) {
      console.log(`[lite] ${rel}: left as is (${r.skip})`);
      continue;
    }
    writeFileSync(p.file, r.html);
    console.log(
      `[lite] ${rel}: ${r.chunks.length} lobby scripts deferred, bundle ${(bundle.length / 1024).toFixed(1)}KB`,
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
