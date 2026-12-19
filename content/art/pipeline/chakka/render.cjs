// SVG → PNG（Playwright），字体以 base64 内嵌，保证 Baloo 2 一定加载
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const [src, dst, fontPath] = process.argv.slice(2);
const font = fs.readFileSync(fontPath).toString('base64');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 1 });
  const items = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json')));
  for (const it of items) {
    const s = fs.readFileSync(path.join(src, it.pack, it.name + '.svg'), 'utf8');
    await p.setViewportSize({ width: it.w, height: it.h });
    await p.setContent(`<style>@font-face{font-family:'Baloo 2';font-weight:400 800;src:url(data:font/woff2;base64,${font})}html,body{margin:0;background:transparent}svg{display:block}</style>${s}`);
    await p.evaluate(async () => { await document.fonts.load('800 30px "Baloo 2"'); await document.fonts.ready; });
    fs.mkdirSync(path.join(dst, it.pack), { recursive: true });
    await p.screenshot({ path: path.join(dst, it.pack, it.name + '.png'), omitBackground: true, clip: { x: 0, y: 0, width: it.w, height: it.h } });
  }
  await b.close();
  console.log('rendered', items.length);
})();
