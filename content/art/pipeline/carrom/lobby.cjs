// 大厅封面/横幅/海报：Carrom Adda（用游戏素材拼）
// 用法：NODE_PATH=$(npm root -g) node lobby.cjs /tmp/carrom/png ../../fonts/Baloo2-Variable.woff2 /tmp/carrom/lobby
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
.tag{position:absolute;left:50%;transform:translateX(-50%);font-family:B;font-weight:800;color:#FFC93C;background:#1D2B53;border-radius:999px;white-space:nowrap}
.glow{position:absolute;border-radius:50%;background:radial-gradient(circle,rgba(255,233,140,.85) 0%,rgba(255,233,140,0) 70%)}`;
const img = (f, x, y, w, extra = '') => `<img src="${uri(f)}" style="left:${x}px;top:${y}px;width:${w}px;${extra}">`;
const shadow = 'filter:drop-shadow(0 10px 8px rgba(0,0,0,.35))';
const T = (c) => `<span style="color:${c}">`;
const bg = `background:#17303f url(${uri('carrom_bg/bg_carrom')}) center 0/cover`;
const dark = (dir, a, b) => `<div style="position:absolute;inset:0;background:linear-gradient(${dir},rgba(29,43,83,${a}) 0%,rgba(29,43,83,0) 50%,rgba(29,43,83,${b}) 100%)"></div>`;
// 斜放的棋盘 + 飞起来的子
const board = (x, y, w, rot) => img('carrom_board/board', x, y, w, `transform:perspective(1400px) rotateX(30deg) rotate(${rot}deg);${shadow}`);
const coin = (f, x, y, w, rot = 0) => img(`carrom/${f}`, x, y, w, `${shadow};transform:rotate(${rot}deg)`);
const trail = (x0, y0, x1, y1, n = 6) => Array.from({ length: n }, (_, i) => {
  const k = i / n;
  return `<div style="position:absolute;left:${x0 + (x1 - x0) * k}px;top:${y0 + (y1 - y0) * k}px;width:${14 + k * 10}px;height:${14 + k * 10}px;border-radius:50%;background:#fff;opacity:${0.15 + k * 0.5}"></div>`;
}).join('');

const pages = {
  'carrom-cover': { W: 800, H: 600, html: () => `${dark('180deg', 0, 0.85)}
    <div class="glow" style="left:160px;top:-60px;width:480px;height:480px"></div>
    ${board(170, 10, 460, -8)}
    ${trail(380, 330, 470, 190)}
    ${coin('striker', 330, 300, 120)}${coin('c_queen', 470, 120, 96, 20)}
    ${coin('c_white', 120, 120, 90, -10)}${coin('c_black', 600, 230, 90, 8)}${coin('c_white', 640, 80, 70)}${coin('c_black', 90, 280, 76)}
    ${img('carrom/chai', 680, 300, 90, shadow)}
    <div class="title" style="top:420px;font-size:118px">CARROM ${T('#FFC93C')}ADDA</span></div>` },
  'carrom-banner': { W: 1600, H: 800, html: () => `${dark('90deg', 0.85, 0)}
    <div class="glow" style="left:880px;top:0px;width:720px;height:720px"></div>
    ${board(880, 70, 640, -10)}
    ${trail(1140, 560, 1260, 300, 8)}
    ${coin('striker', 1080, 520, 170)}${coin('c_queen', 1250, 200, 130, 20)}
    ${coin('c_white', 820, 300, 120, -10)}${coin('c_black', 1440, 180, 120, 8)}${coin('c_white', 1460, 520, 110)}${coin('c_black', 960, 140, 100)}
    ${img('carrom/chai', 780, 560, 140, shadow)}
    <div class="title" style="top:260px;left:70px;right:auto;text-align:left;font-size:150px">CARROM<br>${T('#FFC93C')}ADDA</span></div>` },
  'carrom-poster': { W: 720, H: 1280, html: () => `${dark('180deg', 0, 0.85)}
    <div class="glow" style="left:60px;top:160px;width:600px;height:600px"></div>
    ${board(70, 210, 580, -6)}
    ${trail(330, 640, 420, 420, 8)}
    ${coin('striker', 270, 600, 150)}${coin('c_queen', 400, 330, 120, 20)}
    ${coin('c_white', 60, 300, 120, -10)}${coin('c_black', 560, 260, 110, 8)}${coin('c_white', 560, 620, 100)}${coin('c_black', 110, 640, 96)}
    ${img('carrom/av_1', 40, 760, 120, shadow)}${img('carrom/av_5', 560, 770, 120, shadow)}
    <div class="title" style="top:860px;font-size:140px">CARROM<br>${T('#FFC93C')}ADDA</span></div>
    <div class="tag" style="top:1160px;font-size:34px;padding:10px 40px">FLICK · POCKET · COVER</div>` },
};

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 1 });
  for (const [name, pg] of Object.entries(pages)) {
    await p.setViewportSize({ width: pg.W, height: pg.H });
    await p.setContent(`<style>${css}</style><div class="stage" style="width:${pg.W}px;height:${pg.H}px;${bg}">${pg.html()}</div>`);
    await p.evaluate(async () => { await document.fonts.load('800 100px B'); });
    await p.waitForTimeout(200);
    await p.screenshot({ path: `${outDir}/${name}.png` });
  }
  await b.close();
})();
