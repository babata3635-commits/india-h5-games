// node render.cjs <工作目录>：先由 build.py 把用到的图集帧裁到 <工作目录>/fr，这里把标题牌和选关素材渲染成 PNG
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const out = path.resolve(process.argv[2]);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: Number(process.env.SCALE || 1) });
  // 图集帧在工作目录里：把页面里的 fr/ 请求指过去
  await p.route(/\/titles\/fr\//, (r) => r.fulfill({ path: path.join(out, decodeURIComponent(r.request().url().split('/titles/')[1])) }));
  await p.goto('file://' + path.join(__dirname, 'page.html'));
  await p.evaluate(() => document.fonts.load('800 40px Baloo', 'aक'));
  const jobs = await p.evaluate(() => [
    ...Object.keys(THEME).map((k) => ['logo_' + k, 600, 270]),
    ...Object.entries(LV).map(([k, v]) => [k, v.w, v.h]),
  ]);
  for (const [n, w, h] of jobs) {
    await p.setViewportSize({ width: w, height: h });
    await p.evaluate(
      ([n, w, h]) => {
        const body = n.startsWith('logo_') ? `<svg width="600" height="270" viewBox="60 104 600 270">${DEFS}${logo(n.slice(5))}</svg>` : `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${LV[n].svg}</svg>`;
        document.getElementById('r').innerHTML = body;
        return Promise.all([...document.querySelectorAll('image')].map((i) => { const im = new Image(); im.src = i.href.baseVal; return im.decode(); }));
      },
      [n, w, h],
    );
    await p.screenshot({ path: path.join(out, n + '.png'), omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
  }
  await b.close();
  console.log('rendered', jobs.length);
})();
