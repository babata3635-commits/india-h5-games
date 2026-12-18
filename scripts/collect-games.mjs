#!/usr/bin/env node
/**
 * 把所有游戏的构建产物拷到大厅的 public/games/<slug>/，这样静态导出后大厅和游戏同源。
 * - packages/game-template/dist → 以模板 game.config.ts 里的 gameId 为 slug（示例游戏）
 * - games/<slug>/dist → <slug>
 * - content/art/music/lobby.{ogg,mp3} → 大厅的 public/audio/（大厅背景音乐，没有就跳过）
 * 没有 dist 的游戏会被跳过并给出提示（先运行 pnpm build）。
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

let copied = 0;
for (const s of sources) {
  const dist = path.join(s.dir, 'dist');
  const slug = s.slug ?? gameIdOf(s.dir);
  if (!slug) continue;
  if (!existsSync(path.join(dist, 'index.html'))) {
    console.warn(`[collect-games] skip ${slug}: no dist/ (run "pnpm build" first)`);
    continue;
  }
  cpSync(dist, path.join(outDir, slug), { recursive: true });
  console.log(`[collect-games] ${slug}`);
  copied++;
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
