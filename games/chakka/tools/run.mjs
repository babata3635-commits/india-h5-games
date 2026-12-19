// 用 Vite 的 SSR 加载器直接跑 TypeScript 脚本（仓库里没有 tsx）：node tools/run.mjs tools/gen-levels.ts [args]
import { createServer } from 'vite';

const [script, ...args] = process.argv.slice(2);
if (!script) {
  console.error('usage: node tools/run.mjs <script.ts> [args]');
  process.exit(1);
}
const server = await createServer({
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
});
try {
  const mod = await server.ssrLoadModule(`/${script}`);
  if (typeof mod.main === 'function') await mod.main(args);
} finally {
  await server.close();
}
