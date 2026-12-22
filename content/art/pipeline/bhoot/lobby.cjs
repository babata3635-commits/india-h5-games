// 大厅封面/横幅/海报/分享图：Bhoot Bhagao（用游戏素材拼）
const { chromium } = require('playwright');
const fs = require('fs');
const [png, fontPath, outDir] = process.argv.slice(2);
const uri = (f) => 'data:image/png;base64,' + fs.readFileSync(`${png}/${f}.png`).toString('base64');
const font = fs.readFileSync(fontPath).toString('base64');
const css = `@font-face{font-family:B;src:url(data:font/woff2;base64,${font})}
html,body{margin:0}.stage{position:relative;overflow:hidden}.stage img{position:absolute}
.title{position:absolute;left:0;right:0;text-align:center;font-family:B;font-weight:800;line-height:.86;color:#fff;
-webkit-text-stroke:14px #1D2B53;paint-order:stroke fill;filter:drop-shadow(0 8px 0 #1D2B53) drop-shadow(0 0 26px rgba(255,190,90,.55))}
.tag{position:absolute;left:50%;transform:translateX(-50%);font-family:B;font-weight:800;color:#1D2B53;background:#FFC93C;border:5px solid #1D2B53;border-radius:999px;white-space:nowrap}`;
const sh = 'filter:drop-shadow(0 12px 9px rgba(10,6,40,.45));';
const img = (f, x, y, w, extra = '') => `<img src="${uri(f)}" style="left:${x}px;top:${y}px;width:${w}px;${extra}">`;
const b = (f, x, y, w, extra = '') => img(`bhoot/${f}`, x, y, w, sh + extra);
const rot = (d) => `transform:rotate(${d}deg);`;
const bg = (ch, pos, size) => `background:#2a1c54 url(${uri(`bg/bg_bhoot_${ch}`)}) ${pos}/${size} no-repeat`;
const dark = (dir, a, m, z) => `<div style="position:absolute;inset:0;background:linear-gradient(${dir},rgba(24,14,62,${a}) 0%,rgba(24,14,62,0) ${m}%,rgba(24,14,62,${z}) 100%)"></div>`;
const beam = (x, y, w, h, d, col = '255,226,120') => `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;transform-origin:50% 100%;transform:rotate(${d}deg);background:linear-gradient(0deg,rgba(${col},.75),rgba(${col},0));clip-path:polygon(38% 100%,62% 100%,100% 0,0 0);filter:blur(4px)"></div>`;
// 炮车 + 主角 + 枪口火光；x,y = 炮车左上，k = 倍率
const cart = (x, y, k, cx = -66) => b('muzzle', x + 34 * k, y - 168 * k, 112 * k) + b('chhotu_cheer', x + cx * k, y - 62 * k, 112 * k) + b('barrel_3', x + 40 * k, y - 96 * k, 100 * k) + b('cart', x, y, 180 * k);
const title = (top, size, right = 0) => `<div class="title" style="top:${top}px;right:${right}px;font-size:${size}px">BHOOT<br><span style="color:#FFC93C">BHAGAO</span></div>`;

const pages = {
  'bhoot-cover': { W: 800, H: 600, bg: bg('gali', '50% 6%', '800px auto'), html: () => `${dark('180deg', 0.1, 40, 0.75)}
    ${beam(330, -40, 150, 410, -14)}${beam(330, -40, 150, 410, 16, '130,220,255')}
    ${b('boss_raja', 250, 6, 300)}
    ${b('g_gubbara', 40, 40, 170, rot(-8))}${b('g_chotli', 600, 40, 150, rot(8))}
    ${b('g_matka', 70, 214, 132, rot(-6))}${b('g_ullu', 196, 10, 104, rot(-10))}${b('g_chhota', 600, 212, 136, rot(10))}
    
    ${b('b_fire', 262, 150, 60, rot(-14))}${b('b_ice', 486, 166, 54, rot(16))}
    ${cart(536, 478, 0.92, 158)}${title(360, 116, 270)}` },
  'bhoot-banner': { W: 1600, H: 800, bg: bg('mela', '100% 12%', '1130px auto'), html: () => `<div style="position:absolute;inset:0;background:linear-gradient(90deg,#1c1048 0%,#1c1048 30%,rgba(28,16,72,0) 58%)"></div>
    ${beam(1130, 120, 200, 460, -20)}${beam(1130, 120, 200, 460, 4, '150,225,255')}${beam(1130, 120, 200, 460, 26, '255,140,200')}
    ${b('boss_dhundh', 1010, 16, 440)}
    ${b('g_chhota', 830, 120, 160, rot(-10))}${b('g_chotli', 1430, 90, 150, rot(8))}${b('g_jhaadu', 800, 330, 230, rot(-6))}${b('g_gubbara', 1400, 300, 180, rot(8))}
    ${b('g_matka', 1010, 400, 130, rot(-8))}${b('g_ullu', 960, 20, 110, rot(-12))}
    
    ${b('b_fire', 1086, 350, 66, rot(-20))}${b('b_mirchi_big', 1206, 300, 76, rot(4))}${b('b_ice', 1330, 360, 62, rot(26))}
    ${cart(1120, 620, 1.35)}${b('jugnu', 1000, 600, 84)}${b('jugnu', 1400, 590, 84)}` },
  'bhoot-poster': { W: 720, H: 1280, bg: bg('haveli', '50% 0', '720px auto'), html: () => `${dark('180deg', 0.1, 50, 0.92)}
    ${beam(270, 300, 180, 420, -20)}${beam(270, 300, 180, 420, 0, '150,225,255')}${beam(270, 300, 180, 420, 20, '255,140,200')}
    ${b('boss_raja', 178, 60, 372)}
    ${b('g_lamboo', 20, 180, 150, rot(-6))}${b('g_jhaadu', 500, 110, 216, rot(8))}${b('g_ullu', 60, 70, 130, rot(-12))}
    ${b('g_gubbara', 10, 440, 180, rot(-6))}${b('g_lalten', 540, 330, 170, rot(6))}${b('g_chhota', 540, 520, 146, rot(10))}${b('g_chotli', 176, 420, 140, rot(-8))}
    
    ${b('b_fire', 226, 566, 66, rot(-20))}${b('b_mirchi_big', 322, 520, 80)}${b('b_ice', 432, 560, 62, rot(20))}
    ${cart(236, 770, 1.42)}${title(930, 158)}
    <div class="tag" style="top:1204px;font-size:32px;padding:4px 34px">MERGE SKILLS · GUARD THE WALL</div>` },
};

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const br = await chromium.launch();
  const p = await br.newPage({ deviceScaleFactor: 1 });
  for (const [name, pg] of Object.entries(pages)) {
    await p.setViewportSize({ width: pg.W, height: pg.H });
    await p.setContent(`<style>${css}</style><div class="stage" style="width:${pg.W}px;height:${pg.H}px;${pg.bg}">${pg.html()}</div>`);
    await p.evaluate(async () => { await document.fonts.load('800 100px B'); });
    await p.waitForTimeout(200);
    await p.screenshot({ path: `${outDir}/${name}.png` });
  }
  await br.close();
})();
