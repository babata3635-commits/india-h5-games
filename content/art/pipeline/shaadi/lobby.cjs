// 大厅封面 / 横幅 / 海报：用游戏素材拼（场景效果图 + 物品合成链 + 人物头像 + 标题）
// 用法：node lobby.cjs <png目录> <场景效果图目录> <Baloo2.woff2> <输出目录>
const { chromium } = require('playwright');
const fs = require('fs');
const [png, comp, fontPath, outDir] = process.argv.slice(2);
const uri = (f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
const P = (n) => uri(`${png}/main/${n}.png`);
const font = fs.readFileSync(fontPath).toString('base64');
const css = `@font-face{font-family:B;src:url(data:font/woff2;base64,${font})}
html,body{margin:0}.stage{position:relative;overflow:hidden}.stage img{position:absolute}
.title{position:absolute;left:0;right:0;text-align:center;font-family:B;font-weight:800;line-height:.88;color:#fff;
-webkit-text-stroke:10px #1D2B53;paint-order:stroke fill;text-shadow:0 8px 0 #1D2B53}
.tag{position:absolute;left:50%;transform:translateX(-50%);font-family:B;font-weight:800;color:#FFC93C;background:#1D2B53;border-radius:999px;white-space:nowrap;border:3px solid #FFC93C}
.glow{position:absolute;border-radius:50%;background:radial-gradient(circle,rgba(255,233,140,.9) 0%,rgba(255,233,140,0) 70%)}`;
const img = (src, x, y, w, extra = '') => `<img src="${src}" style="left:${x}px;top:${y}px;width:${w}px;${extra}">`;
const sh = 'filter:drop-shadow(0 10px 8px rgba(29,43,83,.45))';
const T = (c) => `<span style="color:${c}">`;
const bg = (n, pos = 'center', blur = 3) => `background:#5B2A6E" data-bg="${n}|${pos}|${blur}`;
const bgLayer = (pg) => { const [n, pos, blur] = pg.bg.split('data-bg="')[1].split('|'); return `<div style="position:absolute;inset:-20px;background:url(${uri(`${comp}/venue_${n}_full_mix.png`)}) ${pos}/cover;filter:blur(${blur}px) saturate(1.1) brightness(.92)"></div>`; };
const dark = (dir, a, b) => `<div style="position:absolute;inset:0;background:linear-gradient(${dir},rgba(29,43,83,${a}) 0%,rgba(29,43,83,0) 45%,rgba(29,43,83,${b}) 100%)"></div>`;
const chain = (ch, tiers, x, y, w, step, grow = 0.1) =>
  tiers.map((t, i) => img(P(`${ch}_${t}`), x + i * step, y - i * w * grow * 0.9, w * (1 + i * grow), sh)).join('');
const face = (id, x, y, w) => img(P(`p_${id}_happy`), x, y, w, sh);
const pages = {
  cover: { W: 800, H: 600, bg: bg(1, 'center 75%', 3), html: () => `${dark('180deg', 0.1, 0.85)}
    <div class="glow" style="left:220px;top:-40px;width:380px;height:380px"></div>
    ${face('priya', 230, 40, 170)}${face('arjun', 400, 40, 170)}
    ${chain('phool', [2, 4, 6, 8], 40, 250, 120, 150)}${img(P('mithai_8'), 640, 200, 140, sh)}
    <div class="title" style="top:415px;font-size:104px">SHAADI ${T('#FFC93C')}SAJAO</span></div>` },
  banner: { W: 1600, H: 800, bg: bg(2, 'center 60%', 7), html: () => `${dark('90deg', 0.85, 0.1)}
    <div class="glow" style="left:860px;top:-80px;width:680px;height:600px"></div>
    ${face('dadi', 700, 120, 170)}${face('priya', 880, 40, 270)}${face('arjun', 1160, 40, 270)}${face('chintu', 1440, 130, 150)}
    ${chain('mithai', [1, 3, 5, 7, 8], 640, 560, 150, 185, 0.12)}` },
  poster: { W: 720, H: 1280, bg: bg(6, 'center 80%', 2.5), html: () => `${dark('180deg', 0.1, 0.9)}
    <div class="glow" style="left:110px;top:120px;width:500px;height:500px"></div>
    ${face('priya', 120, 170, 240)}${face('arjun', 360, 170, 240)}
    ${face('dadi', 40, 440, 150)}${face('mamaji', 530, 440, 150)}
    ${chain('phool', [1, 3, 5, 7], 40, 690, 130, 160)}${img(P('roshni_7'), 220, 430, 280, sh)}
    <div class="title" style="top:860px;font-size:150px">SHAADI<br>${T('#FFC93C')}SAJAO</span></div>
    <div class="tag" style="top:1170px;font-size:32px;padding:8px 36px">MERGE · DECORATE · CELEBRATE</div>` },
};
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 1 });
  for (const [name, pg] of Object.entries(pages)) {
    await p.setViewportSize({ width: pg.W, height: pg.H });
    await p.setContent(`<style>${css}</style><div class="stage" style="width:${pg.W}px;height:${pg.H}px;${pg.bg}">${bgLayer(pg)}${pg.html()}</div>`);
    await p.evaluate(async () => { await document.fonts.load('800 100px B'); });
    await p.waitForTimeout(150);
    await p.screenshot({ path: `${outDir}/${name}.png` });
  }
  await b.close();
  console.log('lobby ok');
})();
