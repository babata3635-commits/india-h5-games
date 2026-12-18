#!/usr/bin/env node
/**
 * 用模板新建一款游戏：pnpm new-game <slug> ["Game Title"]
 * 会把 packages/game-template 拷到 games/<slug>，并改好包名、gameId 和标题。
 */
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [slug, titleArg] = process.argv.slice(2);
if (!slug || !/^[a-z][a-z0-9-]{1,30}$/.test(slug)) {
  console.error(
    '用法：pnpm new-game <slug> ["Game Title"]   （slug 只能用小写字母、数字和连字符）',
  );
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'packages/game-template');
const dest = path.join(root, 'games', slug);
if (existsSync(dest)) {
  console.error(`games/${slug} 已经存在`);
  process.exit(1);
}

const title =
  titleArg ??
  slug
    .split('-')
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');

const SKIP = new Set(['node_modules', 'dist', '.vite']);
cpSync(src, dest, { recursive: true, filter: (p) => !SKIP.has(path.basename(p)) });

const edit = (file, fn) => {
  const p = path.join(dest, file);
  writeFileSync(p, fn(readFileSync(p, 'utf8')));
};
edit('package.json', (s) => {
  const pkg = JSON.parse(s);
  pkg.name = `@khelo/game-${slug}`;
  pkg.description = title;
  // 每款游戏用不同的 dev 端口太麻烦：新游戏默认 5175，可自行调整
  pkg.scripts.dev = 'vite --port 5175';
  pkg.scripts.preview = 'vite preview --port 5175';
  return JSON.stringify(pkg, null, 2) + '\n';
});
edit('game.config.ts', (s) =>
  s
    .replace(/gameId: '[^']+'/, `gameId: '${slug}'`)
    .replace(/title: '[^']+'/, `title: '${title.replace(/'/g, "\\'")}'`),
);
edit('index.html', (s) => s.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`));

console.log(`已创建 games/${slug}
下一步：
  pnpm install
  pnpm --filter @khelo/game-${slug} dev      # 独立开发（自动进入 mock 模式）
上架到大厅时，在 apps/lobby/data/games.ts 的 exclusiveGames 里加一条，sdkGameId 用 '${slug}'。`);
