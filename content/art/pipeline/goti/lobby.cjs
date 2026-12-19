// 大厅封面/横幅/海报：Goti Raja（用游戏素材拼）
// 用法：NODE_PATH=$(npm root -g) node lobby.cjs /tmp/goti/png ../../fonts/Baloo2-Variable.woff2 /tmp/goti/lobby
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
const bg = `background:#2a1d4a url(${uri('goti_bg/bg_goti')}) center 0/cover`;
const dark = (dir, a, b) => `<div style="position:absolute;inset:0;background:linear-gradient(${dir},rgba(29,43,83,${a}) 0%,rgba(29,43,83,0) 50%,rgba(29,43,83,${b}) 100%)"></div>`;
// 斜放的棋盘 + 跳起的棋子
const board = (x, y, w, rot) => img('goti_board/board', x, y, w, `transform:perspective(1200px) rotateX(28deg) rotate(${rot}deg);${shadow}`);
const goti = (c, x, y, w, rot = 0) => img(`goti/goti_${c}`, x, y, w, `${shadow};transform:rotate(${rot}deg)`);
const die = (v, x, y, w, rot) => img(`goti/die_${v}`, x, y, w, `${shadow};transform:rotate(${rot}deg)`);

const pages = {
  'goti-cover': { W: 800, H: 600, html: () => `${dark('180deg', 0, 0.85)}
    <div class="glow" style="left:180px;top:-40px;width:440px;height:440px"></div>
    ${board(170, 20, 460, -8)}
    ${goti(0, 120, 150, 110, -10)}${goti(2, 580, 120, 100, 8)}${goti(1, 250, 40, 80)}${goti(3, 470, 60, 84)}
    ${die(6, 610, 260, 120, 18)}${die(5, 70, 290, 100, -14)}
    ${img('goti/crown', 330, 70, 140, shadow)}
    <div class="title" style="top:420px;font-size:122px">GOTI ${T('#FFC93C')}RAJA</span></div>` },
  'goti-banner': { W: 1600, H: 800, html: () => `${dark('90deg', 0.85, 0)}
    <div class="glow" style="left:900px;top:20px;width:700px;height:700px"></div>
    ${board(880, 90, 620, -10)}
    ${goti(0, 820, 380, 150, -12)}${goti(2, 1420, 170, 140, 10)}${goti(1, 1020, 120, 110)}${goti(3, 1300, 420, 120, 6)}
    ${die(6, 760, 560, 170, -16)}${die(4, 1440, 560, 150, 20)}
    ${img('goti/crown', 1100, 200, 190, shadow)}` },
  'goti-poster': { W: 720, H: 1280, html: () => `${dark('180deg', 0, 0.85)}
    <div class="glow" style="left:60px;top:160px;width:600px;height:600px"></div>
    ${board(70, 210, 580, -6)}
    ${goti(0, 60, 560, 140, -10)}${goti(2, 540, 260, 130, 10)}${goti(1, 200, 220, 96)}${goti(3, 450, 600, 110, 6)}
    ${img('goti/crown', 280, 300, 160, shadow)}
    ${die(6, 520, 640, 150, 16)}${die(3, 70, 160, 110, -18)}
    ${img('goti/av_2', 40, 760, 120, shadow)}${img('goti/av_4', 560, 770, 120, shadow)}
    <div class="title" style="top:860px;font-size:150px">GOTI<br>${T('#FFC93C')}RAJA</span></div>
    <div class="tag" style="top:1160px;font-size:34px;padding:10px 40px">ROLL · RACE · RULE</div>` },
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
