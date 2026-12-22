// 大厅封面/横幅/海报：Bazaar Jodi（用游戏素材拼）。横幅不写标题（大厅自己叠文字）；封面标题和其他自研游戏统一
// （Baloo 2 粗体大写、白字 + 金字、深蓝描边，压在下方），海报带 Logo。
// 用法：node lobby.cjs <png目录> <字体目录> <输出目录>   输出 PNG，再由 pack_lobby.py 转 WebP。
const { chromium } = require('playwright');
const fs = require('fs'); const path = require('path');
const [png, fonts, outDir] = process.argv.slice(2);
const uri = (f) => 'data:image/png;base64,' + fs.readFileSync(`${png}/${f}.png`).toString('base64');
const font = fs.readFileSync(path.join(fonts, 'Baloo2-Variable.woff2')).toString('base64');
const css = `@font-face{font-family:B;src:url(data:font/woff2;base64,${font})}
html,body{margin:0}.stage{position:relative;overflow:hidden}.stage img,.t{position:absolute}
.t img{position:absolute;left:0;top:0}
.glow{position:absolute;border-radius:50%;background:radial-gradient(circle,rgba(255,233,140,.8) 0%,rgba(255,233,140,0) 70%)}
.tag{position:absolute;left:50%;transform:translateX(-50%);font-family:B;font-weight:800;color:#FFC93C;background:#1D2B53;border-radius:999px;white-space:nowrap;letter-spacing:1px}
.title{position:absolute;left:0;right:0;text-align:center;font-family:B;font-weight:800;line-height:.86;color:#fff;white-space:nowrap;
-webkit-text-stroke:14px #1D2B53;paint-order:stroke fill;filter:drop-shadow(0 8px 0 #1D2B53) drop-shadow(0 0 26px rgba(255,190,90,.55))}`;
const sh = 'filter:drop-shadow(0 8px 6px rgba(20,14,58,.45))';
// 一张牌（牌面 + 货物），w = 牌宽；dim = 被压住
const tile = (kind, x, y, w, { rot = 0, dim = false, gold = false, back = false } = {}) => {
  const s = w / 120, h = 132 * s, iw = 128 * .82 * s;
  const pack = ['spice', 'sweets', 'bangles', 'toys', 'flowers', 'fruits'].includes(kind.split('_')[0]) ? 'items_a' : 'items_b';
  return `<div class="t" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;transform:rotate(${rot}deg);${sh}">
    <img src="${uri(back ? 'bazaar/tile_back' : 'bazaar/tile')}" style="width:${w}px">
    ${back ? '' : `<img src="${uri(`${pack}/${kind}`)}" style="width:${iw}px;left:${(w - iw) / 2}px;top:${(120 * s - iw) / 2 + s}px">`}
    ${gold ? `<img src="${uri('bazaar/tile_gold')}" style="width:${w}px">` : ''}
    ${dim ? `<img src="${uri('bazaar/tile_mask')}" style="width:${w}px;opacity:.36">` : ''}</div>`;
};
// 层叠的牌堆：rows 为每层的 [列,行] 列表，越上层越亮
const pile = (x0, y0, w, layers, kinds) => {
  let k = 0, html = '';
  layers.forEach((L, li) => L.forEach(([c, r]) => {
    const top = li === layers.length - 1;
    html += tile(kinds[k++ % kinds.length], x0 + c * w, y0 + r * w - li * 6, w, { dim: li === 0, gold: top && k % 5 === 0 });
  }));
  return html;
};
const bg = (i, pos = 'center 30%') => `background:#3a1a08 url(${uri(`bg/bg_bazaar_${i}`)}) ${pos}/cover`;
const dark = (dir, a, b) => `<div style="position:absolute;inset:0;background:linear-gradient(${dir},rgba(20,14,58,${a}) 0%,rgba(20,14,58,0) 45%,rgba(20,14,58,${b}) 100%)"></div>`;
const L3 = [
  [[0, 1], [1, 0], [2, 0], [3, 0], [4, 1], [0, 2], [4, 2], [1, 3], [2, 3], [3, 3]],
  [[.5, .5], [1.5, .5], [2.5, .5], [3.5, .5], [.5, 1.5], [3.5, 1.5], [.5, 2.5], [1.5, 2.5], [2.5, 2.5], [3.5, 2.5]],
  [[1, 1], [2, 1], [3, 1], [1, 2], [2, 2], [3, 2]],
];
const K1 = ['spice_01', 'sweets_02', 'bangles_09', 'fruits_01', 'flowers_01', 'toys_06', 'festival_01', 'chai_01', 'music_01', 'sweets_01', 'fruits_04', 'bangles_14'];
const tray = (x, y, w, kinds) => {
  const s = w / 700;
  let h = `<img src="${uri('bazaar/tray')}" style="left:${x}px;top:${y}px;width:${w}px;${sh}">`;
  const sx = x + 17 * s;
  kinds.forEach((k, i) => { h += tile(k, sx + i * 96 * s + 2 * s, y + 22 * s, 86 * s); });
  return h;
};
const logo = (x, y, w) => `<img src="${uri('bazaar/logo')}" style="left:${x}px;top:${y}px;width:${w}px;filter:drop-shadow(0 10px 10px rgba(20,14,58,.5))">`;

const pages = {
  cover: { W: 800, H: 600, bg: bg(3, 'center 18%'), html: () => `${dark('180deg', 0, .75)}
    <div class="glow" style="left:180px;top:20px;width:440px;height:440px"></div>
    ${pile(170, 40, 84, L3, K1)}
    ${tile('sweets_01', 610, 150, 104, { rot: 12 })}${tile('sweets_01', 650, 250, 104, { rot: -6 })}${tile('sweets_01', 590, 300, 104, { rot: 4 })}
    <div class="title" style="top:452px;font-size:100px">BAZAAR <span style="color:#FFC93C">JODI</span></div>` },
  banner: { W: 1600, H: 800, bg: bg(1, 'center 22%'), html: () => `${dark('90deg', .85, 0)}
    <div class="glow" style="left:860px;top:40px;width:680px;height:680px"></div>
    ${pile(880, 40, 128, L3, K1.slice(3).concat(K1.slice(0, 3)))}
    ${tray(800, 640, 760, ['spice_10', 'spice_10', 'spice_10', 'fruits_12', 'chai_14'])}
    ${tile('bangles_09', 700, 200, 132, { rot: -14 })}${tile('flowers_06', 730, 430, 120, { rot: 10 })}` },
  poster: { W: 720, H: 1280, bg: bg(2, 'center 30%'), html: () => `${dark('180deg', .1, .8)}
    ${logo(40, 60, 640)}
    <div class="glow" style="left:60px;top:360px;width:600px;height:600px"></div>
    ${pile(70, 400, 116, L3, K1)}
    ${tray(20, 950, 680, ['festival_01', 'festival_01', 'festival_01', 'sweets_02', 'toys_06'])}
    <div class="tag" style="top:1130px;font-size:34px;padding:10px 40px">TAP · MATCH 3 · CLEAR</div>
    <div class="tag" style="top:1196px;font-size:26px;padding:6px 30px;background:#E84A7F;color:#FFF4DC">टैप करो · तीन मिलाओ</div>` },
};

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 1 });
  for (const [name, pg] of Object.entries(pages)) {
    await p.setViewportSize({ width: pg.W, height: pg.H });
    await p.setContent(`<style>${css}</style><div class="stage" style="width:${pg.W}px;height:${pg.H}px;${pg.bg}">${pg.html()}</div>`);
    await p.evaluate(async () => { await document.fonts.load('800 40px B'); });
    await p.waitForTimeout(150);
    await p.screenshot({ path: `${outDir}/${name}.png` });
  }
  await b.close();
  console.log('lobby ok');
})();
