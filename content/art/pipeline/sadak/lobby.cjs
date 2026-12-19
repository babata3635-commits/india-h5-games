// 大厅封面/横幅/海报：Sadak Rush（用游戏素材拼：远景天空 + 透视公路 + 车流 + 摩托）
const { chromium } = require('playwright');
const fs = require('fs');
const [png, fontPath, outDir] = process.argv.slice(2);
const uri = (f) => 'data:image/png;base64,' + fs.readFileSync(`${png}/${f}.png`).toString('base64');
const font = fs.readFileSync(fontPath).toString('base64');
const css = `@font-face{font-family:B;src:url(data:font/woff2;base64,${font})}
html,body{margin:0}.stage{position:relative;overflow:hidden}
.stage img,.stage svg{position:absolute}
.title{position:absolute;left:0;right:0;text-align:center;font-family:B;font-weight:800;line-height:.9;color:#fff;
-webkit-text-stroke:10px #1D2B53;paint-order:stroke fill;text-shadow:0 8px 0 #1D2B53;font-style:italic}
.tag{position:absolute;left:50%;transform:translateX(-50%);font-family:B;font-weight:800;color:#FFC93C;background:#1D2B53;border-radius:999px;white-space:nowrap}`;
// 以底边中点 (x,y) 放图，宽 w
const at = (f, x, y, w, extra = '') => `<img src="${uri(f)}" style="left:${x - w / 2}px;bottom:calc(100% - ${y}px);width:${w}px;${extra}">`;
const shadow = 'filter:drop-shadow(0 8px 6px rgba(0,0,0,.35))';
const T = (c) => `<span style="color:${c}">`;
const sky = (zone, W, hz) => `<img src="${uri(`sadak_bg/bg_${zone}`)}" style="left:0;top:${hz - 0.39 * W * 0.78}px;width:${W * 1.0}px;height:${W * 0.39 * 0.78 + 4}px;object-fit:cover">`;
// 透视公路：消失点 (vx,hz)，近处半宽 hw 在 y=H
function road(W, H, vx, hz, hw, grass, asphalt = '#4a4f63', kerb = '#E8453C', lanes = 3) {
  const rows = [];
  const N = 26;
  for (let i = 0; i < N; i++) {
    const t0 = Math.pow(i / N, 2), t1 = Math.pow((i + 1) / N, 2);
    const y0 = hz + (H - hz) * t0, y1 = hz + (H - hz) * t1;
    const w0 = hw * t0, w1 = hw * t1;
    const even = i % 2 === 0;
    const k0 = w0 * 0.1, k1 = w1 * 0.1;
    rows.push(`<polygon points="${vx - w0 - k0},${y0} ${vx + w0 + k0},${y0} ${vx + w1 + k1},${y1} ${vx - w1 - k1},${y1}" fill="${even ? kerb : '#fff'}"/>`);
    rows.push(`<polygon points="${vx - w0},${y0} ${vx + w0},${y0} ${vx + w1},${y1} ${vx - w1},${y1}" fill="${asphalt}"/>`);
    if (even) for (let l = 1; l < lanes; l++) {
      const f = -1 + (2 * l) / lanes, d0 = w0 * 0.025, d1 = w1 * 0.025;
      rows.push(`<polygon points="${vx + f * w0 - d0},${y0} ${vx + f * w0 + d0},${y0} ${vx + f * w1 + d1},${y1} ${vx + f * w1 - d1},${y1}" fill="#fff"/>`);
    }
  }
  return `<svg width="${W}" height="${H}" style="left:0;top:0"><rect y="${hz}" width="${W}" height="${H - hz}" fill="${grass}"/>${rows.join('')}</svg>`;
}
// 路上 t（0 远 1 近）、横向 f（-1..1）处的位置和缩放
const on = (W, H, vx, hz, hw, t, f) => { const k = t * t; return [vx + f * hw * k, hz + (H - hz) * k, k]; };
const speed = (W, H, vx, hz, n, seed = 1) => Array.from({ length: n }, (_, i) => {
  const a = ((i * 137.5 + seed * 40) % 360) * Math.PI / 180, r0 = 0.45 * W, r1 = r0 + 0.25 * W;
  if (Math.sin(a) < -0.2) return '';
  const x0 = vx + Math.cos(a) * r0, y0 = hz + Math.sin(a) * r0 * 0.8, x1 = vx + Math.cos(a) * r1, y1 = hz + Math.sin(a) * r1 * 0.8;
  return `<line x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}" stroke="rgba(255,255,255,.55)" stroke-width="${3 + (i % 3) * 2}" stroke-linecap="round"/>`;
}).join('');
const dark = (dir, a, b) => `<div style="position:absolute;inset:0;background:linear-gradient(${dir},rgba(29,43,83,${a}) 0%,rgba(29,43,83,0) 45%,rgba(29,43,83,${b}) 100%)"></div>`;
const bike = (n, x, y, w, lean = 'l', flame = false) =>
  (flame ? at('sadak/flame', x - w * 0.1, y + w * 0.42, w * 0.2) + at('sadak/flame', x + w * 0.1, y + w * 0.42, w * 0.2) : '') +
  at(`sadak/bike${n}_${lean}`, x, y, w, shadow);

function scene(W, H, zone, grass, hz, hw, items) {
  const vx = W / 2;
  const P = (t, f, frame, w, extra = '') => { const [x, y, k] = on(W, H, vx, hz, hw, t, f); return at(frame, x, y, w * k * 0.62, `${shadow};${extra}`); };
  return { vx, html: sky(zone, W, hz) + road(W, H, vx, hz, hw, grass) + `<svg width="${W}" height="${H}" style="left:0;top:0">${speed(W, H, vx, hz, 26)}</svg>` + items(P) };
}

const pages = {
  'sadak-cover': { W: 800, H: 600, html: () => {
    const s = scene(800, 600, 'coast', '#E9C98A', 250, 760, (P) =>
      P(0.42, -1.5, 'sadak/s_palm', 900) + P(0.55, 1.6, 'sadak/s_palm', 900) + P(0.8, -1.55, 'sadak/s_palm', 900) +
      P(0.5, 0.3, 'sadak/truck', 700) + P(0.62, -0.45, 'sadak/auto', 500) + P(0.72, 0.6, 'sadak/bike2_l', 360) + P(0.68, -0.1, 'sadak/bike1_s', 360));
    return s.html + dark('180deg', 0.1, 0.75) + bike(0, 340, 520, 130, 'l', true) + `<div class="title" style="top:30px;font-size:118px">SADAK ${T('#FFC93C')}RUSH</span></div>`;
  } },
  'sadak-banner': { W: 1600, H: 800, html: () => {
    const s = scene(1600, 800, 'fields', '#7CC35A', 330, 1500, (P) =>
      P(0.4, -1.4, 'sadak/s_tree', 1300) + P(0.6, -1.5, 'sadak/s_tree', 1300) + P(0.5, 1.45, 'sadak/s_billboard_1', 1500) + P(0.82, 1.5, 'sadak/s_tree', 1300) +
      P(0.46, -0.3, 'sadak/bus', 800) + P(0.56, 0.5, 'sadak/tempo', 650) + P(0.66, 0.9, 'sadak/tractor', 650) + P(0.74, 0.15, 'sadak/bike3_l', 520) + P(0.7, 0.75, 'sadak/bike5_s', 520));
    return s.html + dark('90deg', 0.8, 0.1) + bike(0, 1040, 700, 200, 'l', true) +
      `<div class="title" style="top:250px;left:70px;right:auto;text-align:left;font-size:150px">SADAK<br>${T('#FFC93C')}RUSH</span></div>`;
  } },
  'sadak-poster': { W: 720, H: 1280, html: () => {
    const s = scene(720, 1280, 'city', '#9AA4B5', 560, 900, (P) =>
      P(0.4, -1.45, 'sadak/s_building_1', 1100) + P(0.5, 1.45, 'sadak/s_building_2', 1100) + P(0.62, -1.4, 'sadak/s_lamp', 900) + P(0.75, 1.4, 'sadak/s_lamp', 900) +
      P(0.5, -0.35, 'sadak/truck', 700) + P(0.6, 0.45, 'sadak/car_1', 560) + P(0.7, -0.6, 'sadak/bike7_l', 430) + P(0.78, 0.2, 'sadak/auto', 520));
    return s.html + dark('180deg', 0.35, 0.8) + bike(0, 360, 1110, 200, 's', true) +
      `<div class="title" style="top:60px;font-size:150px">SADAK<br>${T('#FFC93C')}RUSH</span></div>
      <div class="tag" style="top:345px;font-size:34px;padding:10px 40px">RIDE · DODGE · WIN</div>`;
  } },
};

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 1 });
  for (const [name, pg] of Object.entries(pages)) {
    await p.setViewportSize({ width: pg.W, height: pg.H });
    await p.setContent(`<style>${css}</style><div class="stage" style="width:${pg.W}px;height:${pg.H}px;background:#4fb7ea">${pg.html()}</div>`);
    await p.evaluate(async () => { await document.fonts.load('800 100px B'); });
    await p.waitForTimeout(200);
    await p.screenshot({ path: `${outDir}/${name}.png` });
  }
  await b.close();
})();
