#!/usr/bin/env node
/**
 * 把所有游戏的构建产物拷到大厅的 public/games/<slug>/，这样静态导出后大厅和游戏同源。
 * - packages/game-template/dist → 以模板 game.config.ts 里的 gameId 为 slug（示例游戏）
 * - games/<slug>/dist → <slug>
 * - content/art/music/lobby.{ogg,mp3} → 大厅的 public/audio/（大厅背景音乐，没有就跳过）
 * 没有 dist 的游戏会被跳过并给出提示（先运行 pnpm build）。
 * - 各游戏的 Phaser 引擎块（assets/phaser-<hash>.js，约 1.2MB）复制一份到 public/games/_shared/，
 *   引用改成 ../../_shared/…：所有游戏共用一份，玩过一款后再开别的游戏不用重新下载引擎。
 * - 设了 NEXT_PUBLIC_GAME_CDN 时，CDN_GAMES 里的游戏改从 CDN 加载程序和素材（scripts/game-cdn.mjs）。
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CDN_GAMES, cdnOrigin, rewriteIndexForCdn } from './game-cdn.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'apps/lobby/public/games');

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

function gameIdOf(dir) {
  try {
    const src = readFileSync(path.join(dir, 'game.config.ts'), 'utf8');
    return /gameId:\s*['"]([a-z0-9-]+)['"]/.exec(src)?.[1];
  } catch {
    return undefined;
  }
}

const sources = [{ dir: path.join(root, 'packages/game-template'), slug: undefined }];
const gamesDir = path.join(root, 'games');
if (existsSync(gamesDir)) {
  for (const name of readdirSync(gamesDir, { withFileTypes: true })) {
    // 以下划线开头的目录是共用代码（games/_kit），不是游戏
    if (name.isDirectory() && !name.name.startsWith('_'))
      sources.push({ dir: path.join(gamesDir, name.name), slug: name.name });
  }
}

// 已下架的游戏（apps/lobby/data/retired.json）不再发布到线上
// 暂时下架的（apps/lobby/data/paused.json）同样不发布
const readList = (f) =>
  JSON.parse(readFileSync(path.join(root, 'apps/lobby/data', f), 'utf8')).games;
const retired = new Set([...readList('retired.json'), ...readList('paused.json')]);

const cdn = cdnOrigin(process.env);
let copied = 0;
for (const s of sources) {
  const dist = path.join(s.dir, 'dist');
  const slug = s.slug ?? gameIdOf(s.dir);
  if (!slug) continue;
  if (retired.has(slug)) {
    console.log(`[collect-games] skip ${slug}: retired`);
    continue;
  }
  if (!existsSync(path.join(dist, 'index.html'))) {
    console.warn(`[collect-games] skip ${slug}: no dist/ (run "pnpm build" first)`);
    continue;
  }
  cpSync(dist, path.join(outDir, slug), { recursive: true });
  const shared = shareEngine(path.join(outDir, slug));
  const viaCdn = cdn && CDN_GAMES.includes(slug);
  if (viaCdn) {
    const index = path.join(outDir, slug, 'index.html');
    writeFileSync(index, rewriteIndexForCdn(readFileSync(index, 'utf8'), cdn, slug));
  }
  console.log(
    `[collect-games] ${slug}${shared ? ` (engine -> _shared/${shared})` : ''}${viaCdn ? ` (cdn: ${cdn})` : ''}`,
  );
  copied++;
}

/**
 * 把游戏目录里的 assets/phaser-<hash>.js 挪到 _shared/，改写 index.html 和 assets/*.js 里对它的引用。
 * 文件名带内容哈希，同名就是同一份；同名但内容不同（不该发生）时这款游戏保留自己的那份。
 */
function shareEngine(gameDir) {
  const assets = path.join(gameDir, 'assets');
  if (!existsSync(assets)) return null;
  const engine = readdirSync(assets).find((f) => /^phaser-[\w-]+\.js$/.test(f));
  if (!engine) return null;
  const sharedDir = path.join(outDir, '_shared');
  const target = path.join(sharedDir, engine);
  const src = path.join(assets, engine);
  if (existsSync(target)) {
    if (!readFileSync(target).equals(readFileSync(src))) return null;
  } else {
    mkdirSync(sharedDir, { recursive: true });
    cpSync(src, target);
  }
  // 游戏自己目录里的那份不删：12-21 上线共用引擎时 index-<hash>.js 文件名没变、内容改了，
  // 手机上还缓存着旧版 index-<hash>.js 的老访客会去找 ./phaser-<hash>.js，删了就卡在游戏底色进不去。
  const esc = engine.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rewrite = (file, re, to) => {
    const text = readFileSync(file, 'utf8');
    const next = text.replace(re, to);
    if (next !== text) writeFileSync(file, next);
  };
  rewrite(
    path.join(gameDir, 'index.html'),
    new RegExp(`\\./assets/${esc}`, 'g'),
    `../_shared/${engine}`,
  );
  for (const f of readdirSync(assets)) {
    if (f.endsWith('.js'))
      rewrite(path.join(assets, f), new RegExp(`\\./${esc}`, 'g'), `../../_shared/${engine}`);
  }
  return engine;
}
console.log(`[collect-games] ${copied} game(s) -> apps/lobby/public/games`);

// 大厅背景音乐（内容组提供）
const audioOut = path.join(root, 'apps/lobby/public/audio');
for (const file of ['lobby.ogg', 'lobby.mp3']) {
  const src = path.join(root, 'content/art/music', file);
  if (!existsSync(src)) continue;
  mkdirSync(audioOut, { recursive: true });
  cpSync(src, path.join(audioOut, file));
  console.log(`[collect-games] audio/${file}`);
}
