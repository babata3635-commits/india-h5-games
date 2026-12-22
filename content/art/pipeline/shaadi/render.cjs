// 批量渲染：一次启动浏览器，4 个页面并行，SVG → 透明 PNG（deviceScaleFactor 1）
// 用法：node render.cjs <svg目录> <png目录> <Baloo2.woff2> [只渲染的pack,逗号分隔]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const [src, dst, font, only] = process.argv.slice(2);
const packs = only ? new Set(only.split(',')) : null;
const fontB64 = fs.readFileSync(font).toString('base64');
(async () => {
  const items = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'))).filter((i) => !packs || packs.has(i.pack));
  const b = await chromium.launch();
  let k = 0;
  const work = async () => {
    const p = await b.newPage({ deviceScaleFactor: 1 });
    await p.setContent(`<style>@font-face{font-family:'Baloo 2';src:url(data:font/woff2;base64,${fontB64})}html,body{margin:0;background:transparent}svg{display:block}</style><div id=r></div>`);
    await p.evaluate(async () => { try { await document.fonts.load('800 30px "Baloo 2"'); } catch (e) {} });
    while (k < items.length) {
      const it = items[k++];
      const s = fs.readFileSync(path.join(src, it.pack, it.name + '.svg'), 'utf8');
      await p.setViewportSize({ width: it.w, height: it.h });
      await p.evaluate((s) => { document.getElementById('r').innerHTML = s; }, s);
      fs.mkdirSync(path.join(dst, it.pack), { recursive: true });
      await p.screenshot({ path: path.join(dst, it.pack, it.name + '.png'), omitBackground: true, clip: { x: 0, y: 0, width: it.w, height: it.h } });
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  await b.close();
  console.log('rendered', items.length);
})();
