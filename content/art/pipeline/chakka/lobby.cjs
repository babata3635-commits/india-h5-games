// 大厅封面/横幅/海报：Chakka Champs（用游戏素材拼：场地背景 + 击球手 + logo + 6 分徽章）
// 用法：node lobby.cjs <png_dir> <font.woff2> <out_dir>
const { chromium } = require('playwright');
const fs = require('fs');
const [png, fontPath, outDir] = process.argv.slice(2);
const uri = (f) => 'data:image/png;base64,' + fs.readFileSync(`${png}/${f}.png`).toString('base64');
const font = fs.readFileSync(fontPath).toString('base64');
const css = `@font-face{font-family:B;src:url(data:font/woff2;base64,${font})}
html,body{margin:0}*{box-sizing:border-box}.s{position:relative;overflow:hidden}.s img{position:absolute}
.tag{position:absolute;font-family:B;font-weight:800;color:#1D2B53;background:#FFC93C;border:5px solid #1D2B53;border-radius:999px;white-space:nowrap;padding:0 .7em}`;
// 击球手：底图 + 染成蓝色的遮罩（和游戏里 veer 的队服一致）
const batter = (pose, x, y, w) => `<img src="${uri(`chakka_bat/bat_${pose}`)}" style="left:${x}px;top:${y}px;width:${w}px">
<img src="${uri(`chakka_bat/bat_${pose}_m`)}" style="left:${x}px;top:${y}px;width:${w}px;filter:url(#tint)">`;
const tint = `<svg width="0" height="0" style="position:absolute"><filter id="tint"><feColorMatrix type="matrix" values="0.18 0 0 0 0  0 0.5 0 0 0  0 0 0.93 0 0  0 0 0 1 0"/></filter></svg>`;
function scene(W, H, o) {
  const bgW = o.bgW, bgX = (W - bgW) / 2, bgY = o.bgY;
  return `<div class="s" style="width:${W}px;height:${H}px">${tint}
  <img src="${uri('chakka_bg/venue_stadium')}" style="left:${bgX}px;top:${bgY}px;width:${bgW}px">
  <div style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 40%,rgba(255,200,80,.25),rgba(5,10,34,.0) 55%)"></div>
  ${batter('loft', o.bx, o.by, o.bw)}
  <img src="${uri('chakka/badge_six')}" style="left:${o.sx}px;top:${o.sy}px;width:${o.sw}px;transform:rotate(12deg)">
  <img src="${uri('chakka/logo')}" style="left:${o.lx}px;top:${o.ly}px;width:${o.lw}px;filter:drop-shadow(0 8px 0 rgba(13,20,50,.5))">
  ${o.tag ? `<div class="tag" style="left:${o.tag[0]}px;top:${o.tag[1]}px;font-size:${o.tag[2]}px">60 LEVELS · SUPER OVER</div>` : ''}
  </div>`;
}
const SHOTS = {
  cover: [800, 600, { bgW: 800, bgY: -260, bx: 40, by: 150, bw: 330, sx: 600, sy: 330, sw: 170, lx: 330, ly: 40, lw: 450 }],
  banner: [1600, 800, { bgW: 1600, bgY: -470, bx: 180, by: 200, bw: 520, sx: 1320, sy: 420, sw: 240, lx: 660, ly: 110, lw: 820, tag: [790, 600, 44] }],
  poster: [720, 1280, { bgW: 720, bgY: 0, bx: 120, by: 700, bw: 480, sx: 470, sy: 560, sw: 200, lx: 30, ly: 250, lw: 660, tag: [150, 1190, 36] }],
};
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  fs.mkdirSync(outDir, { recursive: true });
  for (const [name, [W, H, o]] of Object.entries(SHOTS)) {
    await p.setViewportSize({ width: W, height: H });
    await p.setContent(`<style>${css}</style>${scene(W, H, o)}`);
    await p.evaluate(async () => { await document.fonts.ready; });
    await p.waitForTimeout(100);
    await p.screenshot({ path: `${outDir}/${name}.png` });
  }
  await b.close();
  console.log('lobby art ->', outDir);
})();
