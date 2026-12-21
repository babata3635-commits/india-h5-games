// 大厅封面/横幅/海报/分享图：Gaon Raste（用游戏素材拼一个小村庄）
// 用法：NODE_PATH=$(npm root -g) node lobby.cjs <png 目录> <Baloo2 字体> <输出目录>
const { chromium } = require('playwright');
const fs = require('fs');
const [png, fontPath, outDir] = process.argv.slice(2);
const uri = (f) => 'data:image/png;base64,' + fs.readFileSync(`${png}/${f}.png`).toString('base64');
const font = fs.readFileSync(fontPath).toString('base64');
const css = `@font-face{font-family:B;src:url(data:font/woff2;base64,${font})}
html,body{margin:0}.stage{position:relative;overflow:hidden}
.stage img{position:absolute}
.title{position:absolute;left:0;right:0;text-align:center;font-family:B;font-weight:800;line-height:.9;color:#fff;
-webkit-text-stroke:10px #1D2B53;paint-order:stroke fill;text-shadow:0 8px 0 #1D2B53}
.tag{position:absolute;left:50%;transform:translateX(-50%);font-family:B;font-weight:800;color:#FFC93C;background:#1D2B53;border-radius:999px;white-space:nowrap}`;
const img = (f, x, y, w, extra = '') => `<img src="${uri(f)}" style="left:${x}px;top:${y}px;width:${w}px;${extra}">`;
const T = (c) => `<span style="color:${c}">`;
const ground = `background:#86BD55 url(${uri('gaon_bg/grass')}) 0 0/192px 192px`;
// 一条路：SVG 三层描边（深边、土色、亮中线）
const road = (W, H, d) => `<svg style="position:absolute;left:0;top:0" width="${W}" height="${H}"><g fill="none" stroke-linecap="round" stroke-linejoin="round">
  <path d="${d}" stroke="#6a4326" stroke-opacity=".5" stroke-width="58"/><path d="${d}" stroke="#b98250" stroke-width="50"/>
  <path d="${d}" stroke="#d9a66a" stroke-width="40"/><path d="${d}" stroke="#ebc48e" stroke-opacity=".75" stroke-width="14"/></g></svg>`;
const river = (W, H, d, w = 130) => `<svg style="position:absolute;left:0;top:0" width="${W}" height="${H}"><g fill="none" stroke-linecap="round">
  <path d="${d}" stroke="#1D2B53" stroke-opacity=".25" stroke-width="${w + 10}"/><path d="${d}" stroke="#d9c08a" stroke-width="${w}"/>
  <path d="${d}" stroke="#3f9fd8" stroke-width="${w - 24}"/><path d="${d}" stroke="#7fd1f2" stroke-opacity=".5" stroke-width="${(w - 24) * .55}"/></g></svg>`;
const vign = `<div style="position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(29,43,83,0) 55%,rgba(29,43,83,.45) 100%)"></div>`;
const dark = (dir, a, b) => `<div style="position:absolute;inset:0;background:linear-gradient(${dir},rgba(29,43,83,${a}) 0%,rgba(29,43,83,0) 45%,rgba(29,43,83,${b}) 100%)"></div>`;
const near = (W, s = 1) => img('gaon_bg/near', -30, -20, 360 * s) + img('gaon_bg/near', W - 360 * s + 30, -20, 360 * s, 'transform:scaleX(-1)');

const pages = {
  'gaon-cover': { W: 800, H: 600, bg: ground, html: () => `
    ${river(800, 600, 'M560 -20 C520 120 640 200 600 320 S520 480 560 640')}
    ${img('gaon/bridge', 520, 150, 120)}
    ${road(800, 600, 'M120 250 C220 300 330 200 470 210 S620 220 720 190')}
    ${road(800, 600, 'M180 380 C260 330 330 300 420 220')}
    ${img('gaon/tree_1', 300, 60, 150)}${img('gaon/tree_0', 20, 330, 140)}${img('gaon/tree_2', 680, 250, 140)}
    ${img('gaon/house_0', 50, 150, 150)}${img('gaon/house_1', 120, 300, 140)}${img('gaon/site_0', 640, 80, 170)}${img('gaon/site_1', 380, 120, 160)}
    ${img('gaon/vil_0_1', 250, 210, 52)}${img('gaon/vil_1_0', 340, 250, 52)}${img('gaon/vil_0_0', 600, 180, 52)}
    ${img('gaon/icon_0', 690, 40, 56)}${img('gaon/icon_1', 440, 80, 56)}
    ${near(800, .8)}${dark('180deg', 0, .85)}
    <div class="title" style="top:430px;font-size:108px">GAON ${T('#FFC93C')}RASTE</span></div>` },
  'gaon-banner': { W: 1600, H: 800, bg: ground, html: () => `
    ${river(1600, 800, 'M1180 -20 C1120 200 1300 320 1220 480 S1100 700 1160 840', 150)}
    ${img('gaon/bridge', 1120, 300, 150)}
    ${road(1600, 800, 'M820 420 C920 480 1020 330 1140 360 S1360 380 1480 300')}
    ${road(1600, 800, 'M900 640 C980 560 1060 520 1080 400')}
    ${road(1600, 800, 'M1300 640 C1320 560 1400 520 1460 470')}
    ${img('gaon/tree_1', 960, 80, 190)}${img('gaon/tree_3', 1330, 60, 180)}${img('gaon/tree_0', 1420, 560, 170)}${img('gaon/tree_2', 800, 560, 170)}
    ${img('gaon/house_0', 720, 300, 180)}${img('gaon/house_2', 830, 560, 170)}${img('gaon/house_1', 1240, 520, 170)}
    ${img('gaon/site_0', 1400, 170, 200)}${img('gaon/site_1', 1040, 220, 190)}${img('gaon/site_2', 960, 420, 180)}
    ${img('gaon/vil_0_1', 900, 400, 64)}${img('gaon/vil_1_0', 1000, 360, 64)}${img('gaon/vil_2_1', 1050, 500, 64)}${img('gaon/vil_0_0', 1300, 380, 64)}
    ${img('gaon/icon_0', 1460, 120, 70)}${img('gaon/icon_1', 1100, 170, 70)}${img('gaon/icon_2', 1010, 370, 64)}
    ${img('gaon/lamp', 1180, 120, 60)}${img('gaon/flag_0', 860, 40, 50)}${img('gaon/flag_1', 920, 50, 50)}${img('gaon/flag_2', 980, 40, 50)}
    ${dark('90deg', .9, 0)}` },
  'gaon-poster': { W: 720, H: 1280, bg: ground, html: () => `
    ${river(720, 1280, 'M520 -20 C460 200 640 330 560 520 S440 760 520 900')}
    ${img('gaon/bridge', 470, 300, 140)}
    ${road(720, 1280, 'M100 420 C220 480 330 330 450 350 S620 380 690 300')}
    ${road(720, 1280, 'M160 640 C240 560 330 520 380 380')}
    ${road(720, 1280, 'M380 380 C380 520 520 600 620 640')}
    ${img('gaon/tree_1', 260, 150, 180)}${img('gaon/tree_3', 610, 470, 150)}${img('gaon/tree_0', 10, 520, 160)}${img('gaon/tree_2', 590, 120, 150)}
    ${img('gaon/house_0', 30, 290, 170)}${img('gaon/house_1', 110, 560, 160)}${img('gaon/house_2', 540, 560, 160)}
    ${img('gaon/site_0', 590, 200, 170)}${img('gaon/site_1', 330, 230, 170)}${img('gaon/site_3', 300, 560, 200)}
    ${img('gaon/vil_0_1', 230, 410, 60)}${img('gaon/vil_1_0', 300, 400, 60)}${img('gaon/vil_3_1', 330, 470, 60)}${img('gaon/vil_0_0', 520, 330, 60)}
    ${img('gaon/icon_0', 640, 150, 64)}${img('gaon/icon_1', 380, 180, 64)}${img('gaon/cloud', 20, 40, 260, 'opacity:.85')}
    ${near(720)}${dark('180deg', 0, .9)}
    <div class="title" style="top:880px;font-size:150px">GAON<br>${T('#FFC93C')}RASTE</span></div>
    <div class="tag" style="top:1170px;font-size:34px;padding:10px 40px">DRAW · CONNECT · GROW</div>` },
  'gaon-og': { W: 1200, H: 630, bg: ground, html: () => `
    ${river(1200, 630, 'M820 -20 C760 160 920 300 860 420 S760 600 820 680', 140)}
    ${img('gaon/bridge', 770, 220, 140)}
    ${road(1200, 630, 'M560 330 C660 380 740 260 860 280 S1040 300 1140 240')}
    ${img('gaon/tree_1', 640, 40, 170)}${img('gaon/tree_0', 1040, 420, 160)}
    ${img('gaon/house_0', 480, 230, 170)}${img('gaon/site_0', 1000, 90, 190)}${img('gaon/site_1', 700, 330, 180)}
    ${img('gaon/vil_0_1', 620, 300, 60)}${img('gaon/vil_1_0', 920, 250, 60)}${img('gaon/icon_0', 1060, 50, 64)}
    ${dark('90deg', .9, 0)}
    <div class="title" style="top:190px;left:40px;right:auto;text-align:left;font-size:120px">GAON<br>${T('#FFC93C')}RASTE</span></div>` },
};

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 1 });
  for (const [name, pg] of Object.entries(pages)) {
    await p.setViewportSize({ width: pg.W, height: pg.H });
    await p.setContent(`<style>${css}</style><div class="stage" style="width:${pg.W}px;height:${pg.H}px;${pg.bg}">${pg.html()}${vign}</div>`);
    await p.evaluate(async () => { await document.fonts.load('800 100px B'); });
    await p.waitForTimeout(200);
    await p.screenshot({ path: `${outDir}/${name}.png` });
  }
  await b.close();
})();
