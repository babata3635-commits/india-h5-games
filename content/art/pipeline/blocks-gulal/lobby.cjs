// 大厅封面/横幅/海报：Rangoli Blocks、Gulal Sort（用游戏素材拼）
const { chromium } = require('playwright');
const fs = require('fs');
const [png, fontPath, outDir] = process.argv.slice(2);
const uri = (f) => 'data:image/png;base64,' + fs.readFileSync(`${png}/${f}.png`).toString('base64');
const font = fs.readFileSync(fontPath).toString('base64');

// 方块棋盘：一个摆了一半、马上要消行的局面
const PATTERN = [
  '.....33.',
  '.1...33.',
  '.1166...',
  '..76655.',
  '2.7.455.',
  '22774444',
  '2273.111',
  '55333.11',
];
function blocks(cell) {
  let h = `<img src="${uri('blocks/board')}" style="left:${-cell * 0.3}px;top:${-cell * 0.3}px;width:${cell * 8.6}px">`;
  PATTERN.forEach((row, r) => [...row].forEach((ch, c) => {
    h += `<img src="${uri('blocks/cell')}" style="left:${c * cell}px;top:${r * cell}px;width:${cell}px">`;
    if (ch !== '.') h += `<img src="${uri('blocks/block_' + ch)}" style="left:${c * cell}px;top:${r * cell}px;width:${cell}px">`;
  }));
  return h;
}
// 一块正要放进去的 T 形 + 光带
function floating(cell, x, y, color, cells) {
  return cells.map(([r, c]) => `<img src="${uri('blocks/block_' + color)}" style="left:${x + c * cell}px;top:${y + r * cell}px;width:${cell}px;filter:drop-shadow(0 10px 8px rgba(0,0,0,.35))">`).join('');
}
// 瓶子：layers 从底到顶
function tube(x, y, s, layers, angle = 0, done = false) {
  let h = `<div style="position:absolute;left:${x}px;top:${y}px;width:${120 * s}px;height:${300 * s}px;transform:rotate(${angle}deg);transform-origin:50% 50%">`;
  h += `<img src="${uri('gulal/tube_back')}" style="left:0;top:0;width:${120 * s}px">`;
  layers.forEach((col, k) => {
    h += `<img src="${uri(`gulal/${k ? 'layer' : 'layerb'}_${col}`)}" style="left:${16 * s}px;top:${(259 - 60 * k - 30 + 30) * s - 30 * s}px;width:${88 * s}px">`;
  });
  h += `<img src="${uri('gulal/tube_front')}" style="left:0;top:0;width:${120 * s}px">`;
  if (done) h += `<img src="${uri('gulal/tube_done')}" style="left:0;top:0;width:${120 * s}px">`;
  return h + '</div>';
}
function puffs(n, W, H, seed, cols) {
  let a = seed, h = '';
  const rnd = () => ((a = (a * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const s = 60 + rnd() * 160;
    h += `<div class="puff" style="left:${rnd() * W - s / 2}px;top:${rnd() * H - s / 2}px;width:${s}px;height:${s}px;background:radial-gradient(circle,${cols[i % cols.length]}cc,${cols[i % cols.length]}00 70%)"></div>`;
  }
  return h;
}
const GC = ['#E84A7F', '#FFC93C', '#5BBA47', '#3B82F6', '#7B4FC9', '#FF9F1C'];

const css = `@font-face{font-family:B;src:url(data:font/woff2;base64,${font})}
html,body{margin:0}*{box-sizing:border-box}
.stage{position:relative;overflow:hidden}
.stage img,.g img{position:absolute}.g{position:absolute}
.puff{position:absolute;border-radius:50%;filter:blur(6px)}
.title{position:absolute;left:0;right:0;text-align:center;font-family:B;font-weight:800;line-height:.9;color:#fff;
  -webkit-text-stroke:0;text-shadow:0 7px 0 #1D2B53,0 -3px 0 #1D2B53,3px 0 0 #1D2B53,-3px 0 0 #1D2B53,0 0 30px rgba(0,0,0,.25)}
.tag{position:absolute;left:50%;transform:translateX(-50%);font-family:B;font-weight:800;color:#FFC93C;background:#1D2B53;border-radius:999px;white-space:nowrap}`;

const bgB = `background:#8a2a5a url(${uri('blocks_bg/bg_rangoli')}) center top/cover`;
const bgG = `background:#7fd1f2 url(${uri('gulal_bg/bg_holi')}) center 20%/cover`;
const T = (c1, c2) => `<span style="color:${c1}">`;

const pages = {
  'blocks-cover': { W: 800, H: 600, bg: bgB, html: () => `
    <div class="g" style="left:210px;top:30px;transform:rotate(-8deg)">${blocks(46)}</div>
    ${floating(46, 560, 70, 7, [[0, 0], [0, 1], [0, 2], [1, 1]])}
    ${floating(46, 90, 150, 4, [[0, 0], [1, 0], [1, 1]])}
    <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(40,8,40,0) 45%,rgba(40,8,40,.85) 100%)"></div>
    <div class="title" style="top:400px;font-size:112px">${T('#FFC93C')}RANGOLI</span> BLOCKS</div>` },
  'blocks-banner': { W: 1600, H: 800, bg: bgB, html: () => `
    <div class="g" style="left:920px;top:110px;transform:rotate(-7deg)">${blocks(70)}</div>
    ${floating(70, 1420, 60, 7, [[0, 0], [0, 1], [0, 2], [1, 1]])}
    ${floating(70, 790, 520, 4, [[0, 0], [1, 0], [1, 1]])}
    <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(40,8,40,.9) 0%,rgba(40,8,40,.5) 40%,rgba(40,8,40,0) 60%)"></div>` },
  'blocks-poster': { W: 720, H: 1280, bg: bgB, html: () => `
    <div class="g" style="left:110px;top:180px;transform:rotate(-6deg)">${blocks(64)}</div>
    ${floating(64, 470, 80, 7, [[0, 0], [0, 1], [0, 2], [1, 1]])}
    ${floating(64, 40, 640, 4, [[0, 0], [1, 0], [1, 1]])}
    <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(40,8,40,0) 55%,rgba(40,8,40,.85) 100%)"></div>
    <div class="title" style="top:820px;font-size:140px">${T('#FFC93C')}RANGOLI</span><br>BLOCKS</div>
    <div class="tag" style="top:1130px;font-size:34px;padding:10px 40px">DROP · FILL · CLEAR</div>` },
  'gulal-cover': { W: 800, H: 600, bg: bgG, html: () => `
    ${puffs(10, 800, 380, 5, GC)}
    ${tube(150, 60, 0.95, [1, 1, 1, 1], -6, true)}${tube(280, 40, 0.95, [4, 2, 4, 5])}${tube(410, 60, 0.95, [2, 5, 2])}${tube(540, 40, 0.95, [5, 4, 2, 4], 8)}
    <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(29,43,83,0) 55%,rgba(29,43,83,.7) 100%)"></div>
    <div class="title" style="top:410px;font-size:120px">${T('#E84A7F')}GULAL</span> ${T('#FFC93C')}SORT</span></div>` },
  'gulal-banner': { W: 1600, H: 800, bg: bgG, html: () => `
    ${puffs(16, 1600, 800, 9, GC)}
    ${tube(900, 160, 1.5, [1, 1, 1, 1], -5, true)}${tube(1080, 130, 1.5, [4, 2, 4, 5])}${tube(1260, 160, 1.5, [2, 5, 2])}${tube(1420, 110, 1.5, [5, 4, 3, 4], 10)}
    <div style="position:absolute;inset:0;background:linear-gradient(90deg,rgba(29,43,83,.8) 0%,rgba(29,43,83,.4) 40%,rgba(29,43,83,0) 60%)"></div>` },
  'gulal-poster': { W: 720, H: 1280, bg: bgG, html: () => `
    ${puffs(14, 720, 800, 3, GC)}
    ${tube(70, 170, 1.15, [1, 1, 1, 1], -6, true)}${tube(220, 130, 1.15, [4, 2, 4, 5])}${tube(370, 170, 1.15, [2, 5, 2])}${tube(520, 120, 1.15, [5, 4, 3, 4], 8)}
    <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(29,43,83,0) 55%,rgba(29,43,83,.75) 100%)"></div>
    <div class="title" style="top:800px;font-size:150px">${T('#E84A7F')}GULAL</span><br>${T('#FFC93C')}SORT</span></div>
    <div class="tag" style="top:1130px;font-size:34px;padding:10px 40px">TAP · POUR · SORT</div>` },
};

(async () => {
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
