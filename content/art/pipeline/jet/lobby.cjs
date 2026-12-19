// 大厅封面/横幅/海报：Jugaad Jet（用游戏素材拼）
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
const shadow = 'filter:drop-shadow(0 10px 8px rgba(0,0,0,.35))';
const T = (c) => `<span style="color:${c}">`;
const sky = (i) => `background:#4fb7ea url(${uri(`jet_bg/bg_jet_${i}`)}) center 0/cover`;
const clouds = (i, op = 1) => `<div style="position:absolute;inset:0;opacity:${op};background:url(${uri(`jet_bg/clouds_${i}`)}) center top/100% auto repeat-y"></div>`;
const dark = (dir, a, b) => `<div style="position:absolute;inset:0;background:linear-gradient(${dir},rgba(29,43,83,${a}) 0%,rgba(29,43,83,0) 50%,rgba(29,43,83,${b}) 100%)"></div>`;
// 一串子弹：从 (x,y) 往上
const shots = (x, y, n, gap, w = 22, f = 'b_spark') => Array.from({ length: n }, (_, i) => img(`jet/${f}`, x, y - i * gap, w, `opacity:${1 - i * 0.12}`)).join('');
const ebs = (pts) => pts.map(([x, y, k]) => img(`jet/eb_${k}`, x, y, k === 'big' ? 54 : k === 'round' ? 38 : 28)).join('');
const jet = (x, y, w) => img('jet/flame_0', x + w * 0.34, y + w * 1.0, w * 0.16) + img('jet/flame_0', x + w * 0.5, y + w * 1.0, w * 0.16) + img('jet/jet', x, y, w, shadow);

const pages = {
  'jet-cover': { W: 800, H: 600, bg: sky(2), html: () => `${clouds(1, .7)}${dark('180deg', 0, 0.85)}
    ${img('jet/boss_chimney', 470, 10, 300, shadow)}${img('jet/e_gunner', 60, 40, 130, shadow)}${img('jet/e_diver', 250, 100, 100, shadow)}
    ${ebs([[420, 230, 'round'], [380, 290, 'small'], [470, 300, 'big'], [300, 250, 'small']])}
    ${shots(178, 170, 4, 50)}${shots(212, 170, 4, 50)}
    ${jet(120, 190, 170)}
    <div class="title" style="top:430px;font-size:112px">JUGAAD ${T('#FFC93C')}JET</span></div>` },
  'jet-banner': { W: 1600, H: 800, bg: sky(1), html: () => `${clouds(0)}${clouds(1)}${dark('90deg', 0.85, 0)}
    ${img('jet/boss_tanker', 1180, 20, 360, shadow)}${img('jet/e_spinner', 960, 60, 150, shadow)}${img('jet/e_puff', 1050, 300, 110, shadow)}${img('jet/e_zig', 1440, 420, 110, shadow)}
    ${ebs([[1150, 380, 'round'], [1230, 420, 'small'], [1320, 400, 'big'], [1010, 460, 'small'], [1400, 330, 'round']])}
    ${shots(1003, 420, 5, 55, 30, 'b_spark2')}${shots(1050, 420, 5, 55, 30, 'b_spark2')}${img('jet/b_rocket', 1130, 300, 34)}${img('jet/b_rocket', 1240, 280, 34, 'transform:rotate(20deg)')}
    ${jet(930, 470, 230)}` },
  'jet-poster': { W: 720, H: 1280, bg: sky(3), html: () => `${clouds(0)}${clouds(1, .8)}${dark('180deg', 0, 0.85)}
    ${img('jet/boss_pankha', 200, 60, 340, shadow)}${img('jet/e_gunner', 30, 120, 150, shadow)}${img('jet/e_spinner', 560, 150, 140, shadow)}
    ${ebs([[180, 430, 'round'], [270, 470, 'small'], [430, 450, 'big'], [520, 420, 'small'], [330, 520, 'round'], [600, 500, 'small']])}
    ${shots(330, 520, 5, 52, 28)}${shots(364, 520, 5, 52, 28)}${shots(398, 520, 5, 52, 28)}
    ${jet(250, 560, 250)}${img('jet/k_p', 120, 640, 70)}${img('jet/k_w_chakri', 560, 700, 70)}
    <div class="title" style="top:880px;font-size:150px">JUGAAD<br>${T('#FFC93C')}JET</span></div>
    <div class="tag" style="top:1170px;font-size:34px;padding:10px 40px">FLY · FIRE · BLAST</div>` },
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
