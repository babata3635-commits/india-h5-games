// SVG → PNG（Playwright/Chromium 渲染，滤镜和字体在这一步烘焙进位图）
// 用法：node render.cjs <svg目录> <png目录> <字体目录> [只渲染的 pack,逗号分隔]
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const [src, dst, fonts, only] = process.argv.slice(2);
const packs = only ? new Set(only.split(',')) : null;
// 字体用 data: URL 内嵌（setContent 的页面是 about:blank，不能读 file:// 字体）
const ff = (n, file) => `@font-face{font-family:'${n}';src:url(data:font/woff2;base64,${fs.readFileSync(path.resolve(fonts, file)).toString('base64')})}`;
const css = ff('Baloo 2', 'Baloo2-Variable.woff2') + ff('Noto Sans Devanagari', 'NotoSansDevanagari-Variable.woff2') +
  'html,body{margin:0;background:transparent}svg{display:block}';
(async () => {
  const b = await chromium.launch();
  const items = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'))).filter((it) => !packs || packs.has(it.pack));
  const N = 4; let k = 0;
  await Promise.all(Array.from({ length: N }, async () => {
    const p = await b.newPage({ deviceScaleFactor: 1 });
    while (k < items.length) {
      const it = items[k++];
      const s = fs.readFileSync(path.join(src, it.pack, it.name + '.svg'), 'utf8');
      await p.setViewportSize({ width: it.w, height: it.h });
      await p.setContent(`<style>${css}</style>${s}`);
      if (s.includes('<text')) {  // 有文字的帧：等字体真正可用再截图，避免回退到系统字体
        await p.evaluate(async () => { try { await document.fonts.load('800 30px "Baloo 2"'); await document.fonts.load('800 30px "Baloo 2"', 'बाज़ार'); await document.fonts.ready; } catch (e) { console.error('font', e); } });
        await p.waitForTimeout(80);
      }
      fs.mkdirSync(path.join(dst, it.pack), { recursive: true });
      await p.screenshot({ path: path.join(dst, it.pack, it.name + '.png'), omitBackground: true, clip: { x: 0, y: 0, width: it.w, height: it.h } });
    }
  }));
  await b.close(); console.log('rendered', items.length);
})();
