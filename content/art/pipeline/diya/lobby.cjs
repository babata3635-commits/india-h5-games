// 大厅封面/横幅/海报：用游戏素材拼一个“全亮”的棋盘 + 标题
const { chromium } = require('playwright');
const fs = require('fs');
const [png, fontPath, levelPath, outDir] = process.argv.slice(2);
const uri = (f) => 'data:image/png;base64,' + fs.readFileSync(`${png}/${f}.png`).toString('base64');
const font = fs.readFileSync(fontPath).toString('base64');
const lv = JSON.parse(fs.readFileSync(levelPath, 'utf8'));
const rot = (m, n) => { for (let i = 0; i < n; i++) m = ((m << 1) | (m >> 3)) & 15; return m; };
const BASE = { end: 1, straight: 5, corner: 3, tee: 11, cross: 15 };
const desc = (m) => { for (const k in BASE) for (let r = 0; r < 4; r++) if (rot(BASE[k], r) === m) return [k, r]; };

function board(cell) {
  let h = '';
  lv.solution.forEach((row, r) => [...row].forEach((ch, c) => {
    const m = parseInt(ch, 16); if (!m) return;
    const [kind, rr] = desc(m);
    const x = c * cell, y = r * cell, s = cell / 160;
    h += `<img src="${uri('diya/' + ((r + c) % 2 ? 'tile_b' : 'tile_a'))}" style="left:${x}px;top:${y}px;width:${cell}px">`;
    h += `<img src="${uri('diya/tile_glow')}" style="left:${x}px;top:${y}px;width:${cell}px">`;
    h += `<img src="${uri(`diya/wire_${kind}_on`)}" style="left:${x}px;top:${y - 2 * s}px;width:${cell}px;transform:rotate(${rr * 90}deg)">`;
    const isSrc = r === lv.source[0] && c === lv.source[1];
    if (isSrc) {
      const w = cell * 0.92 / 170 * 150;
      h += `<div class="glow" style="left:${x + cell / 2 - cell * 1.2}px;top:${y + cell / 2 - cell * 1.2}px;width:${cell * 2.4}px;height:${cell * 2.4}px"></div>`;
      h += `<img src="${uri('diya/source')}" style="left:${x + (cell - w) / 2}px;top:${y + cell / 2 - cell * 0.46 - 10 * s}px;width:${w}px">`;
      const k = cell * 0.92 / 170;
      for (const fx of [-45, -23, 23, 45]) {
        const fw = 48 * k * 0.5;
        h += `<img src="${uri('diya/flame')}" style="left:${x + cell / 2 + fx * k - fw / 2}px;top:${y + cell / 2 - 10 * s - 3 * k - 72 * k * 0.5 * 0.95}px;width:${fw}px">`;
      }
    } else if (kind === 'end') {
      const ds = s * 0.78, dw = 124 * ds, dh = 100 * ds;
      const dx = x + cell / 2 - dw / 2, dy = y + cell / 2 + 4 * s - dh / 2;
      h += `<img src="${uri('diya/diya_on')}" style="left:${dx}px;top:${dy}px;width:${dw}px">`;
      const tipx = x + cell / 2 + 44 * ds, tipy = y + cell / 2 + 4 * s - 8 * ds;
      const fw = 48 * ds * 0.75, fh = 72 * ds * 0.75;
      h += `<div class="glow" style="left:${tipx - cell * 0.5}px;top:${tipy - cell * 0.6}px;width:${cell}px;height:${cell}px"></div>`;
      h += `<img src="${uri('diya/flame')}" style="left:${tipx - fw / 2}px;top:${tipy - fh * 0.95 + 4 * s}px;width:${fw}px">`;
    }
  }));
  return `<div class="board" style="width:${lv.cols * cell}px;height:${lv.rows * cell}px">${h}</div>`;
}

function sparkles(n, W, H, seed) {
  let a = seed, h = '';
  const rnd = () => ((a = (a * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const s = 10 + rnd() * 26;
    h += `<div class="sp" style="left:${rnd() * W}px;top:${rnd() * H}px;width:${s}px;height:${s}px;opacity:${0.4 + rnd() * 0.6}"></div>`;
  }
  return h;
}

const css = `@font-face{font-family:B;src:url(data:font/woff2;base64,${font})}
html,body{margin:0}*{box-sizing:border-box}
.stage{position:relative;overflow:hidden;background:#140e3c url(${uri('diya_bg/bg_night')}) center top/cover}
.board{position:absolute}.board img,.board .glow{position:absolute}
.glow{border-radius:50%;background:radial-gradient(circle,rgba(255,220,120,.75),rgba(255,170,60,.25) 45%,rgba(255,160,60,0) 70%);mix-blend-mode:screen}
.halo{position:absolute;border-radius:50%;background:radial-gradient(circle,rgba(255,200,90,.55),rgba(255,140,40,.18) 45%,rgba(0,0,0,0) 70%)}
.sp{position:absolute;background:radial-gradient(circle,#fff 0,#ffe7a3 25%,rgba(255,201,60,0) 70%)}
.title{position:absolute;left:0;right:0;text-align:center;font-family:B;font-weight:800;line-height:.92;letter-spacing:1px;
  background:linear-gradient(180deg,#fff4dc 0%,#ffd36b 45%,#ff9f1c 100%);-webkit-background-clip:text;color:transparent;
  filter:drop-shadow(0 6px 0 #1D2B53) drop-shadow(0 0 24px rgba(255,180,60,.55))}
.tag{position:absolute;left:50%;transform:translateX(-50%);font-family:B;font-weight:800;color:#FFC93C;background:#1D2B53;border-radius:999px;white-space:nowrap}
.shade{position:absolute;inset:0}`;

const pages = {
  cover: { W: 800, H: 600, html: (W, H) => `
    <div class="halo" style="left:150px;top:-120px;width:500px;height:500px"></div>
    ${sparkles(16, W, H * 0.7, 7)}
    <div style="position:absolute;left:${W / 2 - 2 * 74}px;top:34px;transform:rotate(-6deg)">${board(74)}</div>
    <div class="shade" style="background:linear-gradient(180deg,rgba(10,6,40,0) 45%,rgba(10,6,40,.85) 100%)"></div>
    <div class="title" style="top:388px;font-size:118px">DIYA GLOW</div>` },
  banner: { W: 1600, H: 800, html: (W, H) => `
    <div class="halo" style="left:820px;top:-80px;width:900px;height:900px"></div>
    ${sparkles(26, W, H, 11)}
    <div style="position:absolute;left:900px;top:90px;transform:rotate(-7deg)">${board(150)}</div>
    <div class="shade" style="background:linear-gradient(90deg,rgba(10,6,40,.92) 0%,rgba(10,6,40,.55) 40%,rgba(10,6,40,0) 60%)"></div>` },
  poster: { W: 720, H: 1280, html: (W, H) => `
    <div class="halo" style="left:60px;top:80px;width:600px;height:600px"></div>
    ${sparkles(22, W, H * 0.7, 3)}
    <div style="position:absolute;left:${W / 2 - 2 * 130}px;top:150px;transform:rotate(-5deg)">${board(130)}</div>
    <div class="shade" style="background:linear-gradient(180deg,rgba(10,6,40,0) 55%,rgba(10,6,40,.8) 100%)"></div>
    <div class="title" style="top:800px;font-size:150px">DIYA<br>GLOW</div>
    <div class="tag" style="top:1110px;font-size:34px;padding:10px 40px">TURN · CONNECT · LIGHT UP</div>` },
};

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 1 });
  for (const [name, pg] of Object.entries(pages)) {
    await p.setViewportSize({ width: pg.W, height: pg.H });
    await p.setContent(`<style>${css}</style><div class="stage" style="width:${pg.W}px;height:${pg.H}px">${pg.html(pg.W, pg.H)}</div>`);
    await p.evaluate(async () => { await document.fonts.load('800 100px B'); });
    await p.waitForTimeout(200);
    await p.screenshot({ path: `${outDir}/${name}.png` });
  }
  await b.close();
})();
