// 大厅封面/横幅/海报：Qila Guard、Bagh Bachao（用游戏素材拼）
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
// 合成链：1 → 3 → 5 → 7 级，越来越大
const chain = (pack, prefix, levels, x, y, w, step) =>
  levels.map((l, i) => img(`${pack}/${prefix}_${l}`, x + i * step, y - i * w * 0.06, w * (1 + i * 0.14), shadow)).join('');
const arrows = (x, y, n, step, size) =>
  Array.from({ length: n }, (_, i) => `<div style="position:absolute;left:${x + i * step}px;top:${y}px;font:800 ${size}px B;color:#FFC93C;-webkit-text-stroke:6px #1D2B53;paint-order:stroke fill">›</div>`).join('');
const T = (c) => `<span style="color:${c}">`;
const bgQ = `background:#7ac35a url(${uri('qila_bg/bg_qila')}) center 0/cover`;
const bgB = `background:#7ac35a url(${uri('bagh_bg/bg_bagh')}) center 14%/cover`;
const dark = (dir, a, b) => `<div style="position:absolute;inset:0;background:linear-gradient(${dir},rgba(29,43,83,${a}) 0%,rgba(29,43,83,0) 50%,rgba(29,43,83,${b}) 100%)"></div>`;

const pages = {
  'qila-cover': { W: 800, H: 600, bg: bgQ, html: () => `${dark('180deg', 0, 0.8)}
    <div class="glow" style="left:470px;top:60px;width:340px;height:340px"></div>
    ${chain('qila', 'w_cannon', [1, 3, 5, 7], 40, 120, 150, 185)}
    ${img('qila/b_ret_0', 610, -20, 170, shadow)}${img('qila/e_grunt_0', 530, 20, 90, shadow)}
    <div class="title" style="top:410px;font-size:118px">QILA ${T('#FFC93C')}GUARD</span></div>` },
  'qila-banner': { W: 1600, H: 800, bg: bgQ, html: () => `${dark('90deg', 0.85, 0)}
    <div class="glow" style="left:1180px;top:120px;width:500px;height:500px"></div>
    ${chain('qila', 'w_archer', [1, 3, 5, 7], 540, 400, 240, 235)}
    ${img('qila/b_ret_0', 1250, 0, 360, shadow)}${img('qila/e_runner_0', 1080, 90, 170, shadow)}${img('qila/e_shield_0', 900, 140, 170, shadow)}` },
  'qila-poster': { W: 720, H: 1280, bg: bgQ, html: () => `${dark('180deg', 0, 0.8)}
    <div class="glow" style="left:280px;top:260px;width:520px;height:520px"></div>
    ${img('qila/b_ret_0', 400, 120, 300, shadow)}${img('qila/e_grunt_0', 250, 210, 140, shadow)}${img('qila/e_swarm_0', 120, 140, 120, shadow)}
    ${chain('qila', 'w_bolt', [1, 4, 7], 40, 560, 190, 215)}
    <div class="title" style="top:850px;font-size:150px">QILA<br>${T('#FFC93C')}GUARD</span></div>
    <div class="tag" style="top:1160px;font-size:34px;padding:10px 40px">SUMMON · MERGE · DEFEND</div>` },
  'bagh-cover': { W: 800, H: 600, bg: bgB, html: () => `${dark('180deg', 0, 0.8)}
    <div class="glow" style="left:-40px;top:40px;width:420px;height:420px"></div>
    ${chain('bagh', 'p_mirchi', [1, 3, 5], 40, 130, 170, 200)}
    ${img('bagh/b_stag_0', 560, 40, 230, shadow)}${img('bagh/e_locust_0', 600, 230, 120, shadow)}
    <div class="title" style="top:410px;font-size:110px">BAGH ${T('#FFC93C')}BACHAO</span></div>` },
  'bagh-banner': { W: 1600, H: 800, bg: bgB, html: () => `${dark('90deg', 0.85, 0)}
    <div class="glow" style="left:760px;top:140px;width:520px;height:520px"></div>
    ${chain('bagh', 'p_kaddu', [1, 3, 5], 640, 330, 280, 300)}
    ${img('bagh/b_stag_0', 1260, -30, 340, shadow)}${img('bagh/e_cater_0', 1180, 520, 220, shadow)}${img('bagh/e_moth_0', 1060, 20, 180, shadow)}` },
  'bagh-poster': { W: 720, H: 1280, bg: bgB, html: () => `${dark('180deg', 0, 0.8)}
    <div class="glow" style="left:-60px;top:380px;width:600px;height:600px"></div>
    ${img('bagh/b_stag_0', 360, 110, 330, shadow)}${img('bagh/e_beetle_0', 170, 210, 150, shadow)}${img('bagh/e_moth_0', 60, 110, 130, shadow)}
    ${chain('bagh', 'p_mirchi', [1, 3, 5], 30, 560, 200, 225)}
    <div class="title" style="top:850px;font-size:146px">BAGH<br>${T('#FFC93C')}BACHAO</span></div>
    <div class="tag" style="top:1160px;font-size:34px;padding:10px 40px">GROW · MERGE · PROTECT</div>` },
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
