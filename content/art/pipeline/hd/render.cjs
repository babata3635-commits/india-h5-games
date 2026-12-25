// 按 N 倍像素渲染 SVG（默认 2 倍），给高画质档用。用法见 README.md。
// 和各游戏自己的 render.cjs 一样读 manifest.json，只是 deviceScaleFactor 不同，所以构图、位置一模一样。
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const [src, dst, font, scaleArg] = process.argv.slice(2);
const scale = Number(scaleArg || 2);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: scale });
  const items = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json')));
  const face = (name, file) =>
    `@font-face{font-family:'${name}';src:url(data:font/woff2;base64,${fs.readFileSync(file).toString('base64')})}`;
  const hindi = path.join(path.dirname(font), 'NotoSansDevanagari-Variable.woff2');
  const faces = face('Baloo 2', font) + face('Noto Sans Devanagari', hindi);
  for (const it of items) {
    const s = fs.readFileSync(path.join(src, it.pack, it.name + '.svg'), 'utf8');
    await p.setViewportSize({ width: it.w, height: it.h });
    await p.setContent(
      `<style>${faces}html,body{margin:0;background:transparent}svg{display:block}</style>${s}`,
    );
    await p.evaluate(async () => {
      try {
        await document.fonts.load('800 100px "Baloo 2"');
        await document.fonts.load('800 100px "Noto Sans Devanagari"', 'बाज़ार');
      } catch (e) {}
    });
    fs.mkdirSync(path.join(dst, it.pack), { recursive: true });
    await p.screenshot({
      path: path.join(dst, it.pack, it.name + '.png'),
      omitBackground: true,
      clip: { x: 0, y: 0, width: it.w, height: it.h },
    });
  }
  await b.close();
  console.log('rendered', items.length, 'at', scale + 'x');
})();
