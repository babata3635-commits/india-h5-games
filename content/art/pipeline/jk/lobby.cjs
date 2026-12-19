// 大厅封面/横幅/海报：Laddu Jod、Kancha Blast（用游戏素材拼）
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
.glow{position:absolute;border-radius:50%;background:radial-gradient(circle,rgba(255,233,140,.85) 0%,rgba(255,233,140,0) 70%)}
.num{position:absolute;font-family:B;font-weight:800;color:#fff;-webkit-text-stroke:7px #1D2B53;paint-order:stroke fill;text-align:center}`;
const img = (f, x, y, w, extra = '') => `<img src="${uri(f)}" style="left:${x}px;top:${y}px;width:${w}px;${extra}">`;
const shadow = 'filter:drop-shadow(0 10px 8px rgba(0,0,0,.35))';
const T = (c) => `<span style="color:${c}">`;
const bgJ = `background:#f7b977 url(${uri('jod_bg/bg_jod')}) center 0/cover`;
const bgK = `background:#3e2550 url(${uri('kancha_bg/bg_kancha')}) center 0/cover`;
const dark = (dir, a, b) => `<div style="position:absolute;inset:0;background:linear-gradient(${dir},rgba(29,43,83,${a}) 0%,rgba(29,43,83,0) 50%,rgba(29,43,83,${b}) 100%)"></div>`;
// 甜点合成链：越往后越大
const sweets = (tiers, x, y, w, step, grow = 0.12) =>
  tiers.map((t, i) => img(`jod/t_${t}`, x + i * step, y - i * w * grow * 0.5, w * (1 + i * grow), shadow)).join('');
// 一块砖 + 数字
const brick = (c, n, x, y, w) =>
  img(`kancha/brick_${c}`, x, y, w, shadow) + `<div class="num" style="left:${x}px;top:${y + w * 0.18}px;width:${w}px;font-size:${w * 0.46}px">${n}</div>`;
const marbles = (x0, y0, x1, y1, n, w) =>
  Array.from({ length: n }, (_, i) => img(`kancha/marble_${i % 6}`, x0 + ((x1 - x0) * i) / (n - 1), y0 + ((y1 - y0) * i) / (n - 1) - Math.sin((i / (n - 1)) * Math.PI) * 30, w)).join('');

const pages = {
  'jod-cover': { W: 800, H: 600, bg: bgJ, html: () => `${dark('180deg', 0, 0.8)}
    <div class="glow" style="left:470px;top:20px;width:380px;height:380px"></div>
    ${sweets([3, 6, 9, 12], 40, 150, 150, 180)}
    <div class="title" style="top:420px;font-size:118px">LADDU ${T('#FFC93C')}JOD</span></div>` },
  'jod-banner': { W: 1600, H: 800, bg: bgJ, html: () => `${dark('90deg', 0.85, 0)}
    <div class="glow" style="left:1100px;top:60px;width:600px;height:600px"></div>
    ${sweets([2, 4, 6, 8, 10, 12], 560, 380, 170, 170, 0.14)}` },
  'jod-poster': { W: 720, H: 1280, bg: bgJ, html: () => `${dark('180deg', 0, 0.8)}
    <div class="glow" style="left:160px;top:220px;width:560px;height:560px"></div>
    ${img('jod/t_12', 230, 260, 300, shadow)}${img('jod/t_8', 60, 300, 170, shadow)}${img('jod/t_10', 500, 180, 190, shadow)}
    ${sweets([1, 3, 5, 7], 40, 620, 140, 165)}
    <div class="title" style="top:850px;font-size:150px">LADDU<br>${T('#FFC93C')}JOD</span></div>
    <div class="tag" style="top:1160px;font-size:34px;padding:10px 40px">SWIPE · MERGE · SWEETEN</div>` },
  'kancha-cover': { W: 800, H: 600, bg: bgK, html: () => `${dark('180deg', 0, 0.8)}
    ${brick(5, 48, 90, 70, 120)}${brick(3, 21, 230, 50, 120)}${img('kancha/bomb', 370, 70, 120, shadow)}${brick(1, 9, 510, 50, 120)}${brick(4, 33, 640, 80, 120)}
    ${marbles(120, 330, 520, 210, 8, 40)}${img('kancha/sling', 60, 260, 130, shadow)}
    <div class="title" style="top:420px;font-size:112px">KANCHA ${T('#FFC93C')}BLAST</span></div>` },
  'kancha-banner': { W: 1600, H: 800, bg: bgK, html: () => `${dark('90deg', 0.85, 0)}
    ${brick(5, 120, 900, 80, 170)}${brick(2, 37, 1080, 60, 170)}${img('kancha/bomb', 1260, 90, 170, shadow)}${brick(4, 86, 1430, 70, 170)}
    ${brick(1, 12, 990, 270, 170)}${img('kancha/rowz', 1170, 270, 170, shadow)}${brick(3, 54, 1350, 270, 170)}
    ${marbles(760, 640, 1200, 470, 10, 56)}${img('kancha/sling', 640, 520, 200, shadow)}` },
  'kancha-poster': { W: 720, H: 1280, bg: bgK, html: () => `${dark('180deg', 0, 0.8)}
    ${brick(5, 96, 40, 120, 150)}${brick(2, 27, 210, 100, 150)}${img('kancha/bomb', 380, 120, 150, shadow)}${brick(4, 61, 550, 110, 150)}
    ${brick(1, 8, 120, 290, 150)}${img('kancha/colz', 290, 290, 150, shadow)}${brick(3, 44, 460, 290, 150)}
    ${marbles(200, 760, 470, 480, 9, 50)}${img('kancha/sling', 110, 640, 200, shadow)}
    <div class="title" style="top:850px;font-size:146px">KANCHA<br>${T('#FFC93C')}BLAST</span></div>
    <div class="tag" style="top:1160px;font-size:34px;padding:10px 40px">AIM · BOUNCE · BLAST</div>` },
};

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 1 });
  for (const [name, pg] of Object.entries(pages)) {
    await p.setViewportSize({ width: pg.W, height: pg.H });
    await p.setContent(`<style>${css}</style><div class="stage" style="width:${pg.W}px;height:${pg.H}px;${pg.bg}">${pg.html()}</div>`);
    await p.evaluate(async () => { await document.fonts.load('800 100px B'); });
    await p.waitForTimeout(200);
    await p.screenshot({ path: `${outDir}/${name}.png` });
  }
  await b.close();
})();
