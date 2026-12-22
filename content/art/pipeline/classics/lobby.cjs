// 大厅封面 / 横幅 / 海报 / 分享图：Masala Match、Diya Glow、Rangoli Blocks、Rang Sort。
// 直接读 games/<slug>/assets 里的图集和背景来拼，所以要先跑 build.sh 出好游戏素材。
// 横幅不写标题（大厅自己叠文字），主体在右半边；封面标题样式和其他自研游戏统一。
// 用法：node lobby.cjs <仓库根> <输出目录> [游戏,游戏]   输出 PNG，再由 pack_lobby.py 转 WebP / JPG。
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const [repo, outDir, only] = process.argv.slice(2);
const b64 = (f) => fs.readFileSync(f).toString('base64');
const font = b64(path.join(repo, 'content/art/fonts/Baloo2-Variable.woff2'));
const deva = b64(path.join(repo, 'content/art/fonts/NotoSansDevanagari-Variable.woff2'));
const atlas = {};
for (const g of ['match3', 'diya', 'blocks', 'rang']) {
  const dir = path.join(repo, 'games', g, 'assets');
  atlas[g] = { uri: `data:image/webp;base64,${b64(`${dir}/${g}.webp`)}`, frames: JSON.parse(fs.readFileSync(`${dir}/${g}.json`, 'utf8')).frames };
}
const bgUri = (g, name) => `data:image/webp;base64,${b64(path.join(repo, 'games', g, 'assets/bg', `${name}.webp`))}`;

const css = `@font-face{font-family:B;src:url(data:font/woff2;base64,${font})}
@font-face{font-family:D;src:url(data:font/woff2;base64,${deva})}
html,body{margin:0}.stage{position:relative;overflow:hidden}.stage>*,.g>*{position:absolute}
.g{left:0;top:0;transform-origin:0 0}
.sp{background-repeat:no-repeat;transform-origin:0 0}
.glow{border-radius:50%;background:radial-gradient(circle,rgba(255,233,140,.85) 0%,rgba(255,233,140,0) 70%)}
.tag{left:50%;transform:translateX(-50%);font-family:B,D;font-weight:800;color:#FFC93C;background:#1D2B53;border-radius:999px;white-space:nowrap;letter-spacing:1px}
.title{left:0;right:0;text-align:center;font-family:B;font-weight:800;line-height:.86;color:#fff;white-space:nowrap;
-webkit-text-stroke:14px #1D2B53;paint-order:stroke fill;filter:drop-shadow(0 8px 0 #1D2B53) drop-shadow(0 0 26px rgba(255,190,90,.55))}`;
const SH = 'filter:drop-shadow(0 8px 6px rgba(20,14,58,.45))';

/** 图集里的一帧，中心放在 (cx, cy)，s 缩放，rot 角度。 */
const sp = (g, frame, cx, cy, s = 1, { rot = 0, style = '' } = {}) => {
  const f = atlas[g].frames[frame].frame;
  return `<div class="sp" style="left:${cx - (f.w * s) / 2}px;top:${cy - (f.h * s) / 2}px;width:${f.w}px;height:${f.h}px;background-image:url(${atlas[g].uri});background-position:-${f.x}px -${f.y}px;transform:scale(${s}) translate(${f.w / 2}px,${f.h / 2}px) rotate(${rot}deg) translate(${-f.w / 2}px,${-f.h / 2}px);${style}"></div>`;
};
/** 一组东西整体平移缩放：主体按自己的坐标画，再摆到页面上。 */
const group = (html, x, y, s, style = '', rot = 0) => `<div class="g" style="transform:translate(${x}px,${y}px) rotate(${rot}deg) scale(${s});${style}">${html}</div>`;
const dark = (dir, a, b, rgb = '20,14,58') => `<div style="inset:0;background:linear-gradient(${dir},rgba(${rgb},${a}) 0%,rgba(${rgb},0) 45%,rgba(${rgb},${b}) 100%)"></div>`;
const glow = (x, y, d, o = 1) => `<div class="glow" style="left:${x - d / 2}px;top:${y - d / 2}px;width:${d}px;height:${d}px;opacity:${o}"></div>`;
const title = (a, b, top, size, gold = '#FFC93C') => `<div class="title" style="top:${top}px;font-size:${size}px">${a} <span style="color:${gold}">${b}</span></div>`;
const tags = (en, hi, top) => `<div class="tag" style="top:${top}px;font-size:34px;padding:10px 40px">${en}</div>
  <div class="tag" style="top:${top + 66}px;font-size:26px;padding:6px 30px;background:#E84A7F;color:#FFF4DC">${hi}</div>`;

// ---------- 各款主体（各自的坐标系，原点在左上） ----------
// Masala Match：5×5 的一块棋盘，带特殊块和木箱。尺寸 500×500。
const M3 = [
  'chili mango leaf marigold drop',
  'leaf marigold marigold:line_h mango brinjal',
  'drop chili rainbow leaf chili',
  'mango brinjal leaf:bomb drop marigold',
  'crate_2 leaf mango chili crate_1',
];
const masala = () => {
  let h = '<div style="left:-18px;top:-18px;width:536px;height:536px;border-radius:34px;background:#5a2c14;box-shadow:0 0 0 8px #e9b44c,0 0 0 14px #5a2c14,0 18px 30px rgba(30,10,0,.5)"></div>';
  M3.forEach((row, r) => row.split(' ').forEach((t, c) => {
    const [k, ov] = t.split(':');
    const x = 50 + c * 100, y = 50 + r * 100;
    h += sp('match3', (r + c) % 2 ? 'cell_dark' : 'cell_light', x, y, 100 / 96);
    if (k.startsWith('crate')) h += sp('match3', k, x, y, 100 / 96);
    else h += sp('match3', `tile_${k}`, x, y, 0.72, { style: 'filter:drop-shadow(0 4px 3px rgba(60,20,0,.35))' });
    if (ov) h += sp('match3', `ov_${ov}`, x, y, 0.72);
  }));
  return h;
};
const m3tile = (k, x, y, s, rot) => sp('match3', `tile_${k}`, x, y, s, { rot, style: SH });

// Diya Glow：4×3 的灯串，全亮。尺寸 640×480。
const DY = [
  // [件, 转几次, 是否有灯]
  [['end', 2, 1], ['corner', 1, 0], ['straight', 1, 0], ['end', 3, 1]],
  [['corner', 0, 0], ['cross', 0, 'src'], ['straight', 1, 0], ['corner', 2, 0]],
  [['end', 1, 1], ['tee', 0, 0], ['end', 3, 1], ['end', 0, 1]],
];
const diya = () => {
  let h = '';
  DY.forEach((row, r) => row.forEach(([kind, rot], c) => {
    const x = 80 + c * 160, y = 80 + r * 160;
    h += sp('diya', (r + c) % 2 ? 'tile_b' : 'tile_a', x, y, 1);
    h += sp('diya', 'tile_glow', x, y - 2, 1, { style: 'opacity:.9' });
    h += sp('diya', `wire_${kind}_on`, x, y - 2, 1, { rot: rot * 90 });
  }));
  DY.forEach((row, r) => row.forEach(([, , lamp], c) => {
    const x = 80 + c * 160, y = 80 + r * 160;
    if (lamp === 'src') h += glow(x, y - 20, 300, 0.8) + sp('diya', 'source', x, y - 14, 1);
    else if (lamp) h += glow(x, y - 16, 170, 0.75) + sp('diya', 'diya_on', x, y + 6, 0.92) + sp('diya', 'flame', x, y - 38, 0.8);
  }));
  return h;
};
const lamp = (x, y, s) => glow(x, y - 30 * s, 260 * s, 0.8) + sp('diya', 'diya_on', x, y, s, { style: SH }) + sp('diya', 'flame', x, y - 48 * s, s * 0.9);

// Rangoli Blocks：整块棋盘，摆到快要消两行。尺寸 688×688。
const BL = [
  '..11....',
  '..1.....',
  '2222.222',
  '.3......',
  '.33..44.',
  '55555.55',
  '.6...7..',
  '66..777.',
];
const blocks = () => {
  let h = sp('blocks', 'board', 344, 347, 1);
  BL.forEach((row, r) => [...row].forEach((ch, c) => {
    const x = 24 + 40 + c * 80, y = 24 + 40 + r * 80;
    h += sp('blocks', 'cell', x, y, 80 / 96);
    if (ch !== '.') h += sp('blocks', `block_${ch}`, x, y, 80 / 96);
  }));
  return h;
};
/** 一块散落的积木，cells 为 [列,行]。 */
const piece = (color, cells, x, y, s, rot = 0) =>
  group(cells.map(([c, r]) => sp('blocks', `block_${color}`, 48 + c * 96, 48 + r * 96, 1)).join(''), x, y, s, SH, rot);

// Rang Sort：一排试管，两瓶已分好。尺寸 5×150 宽，高 340。
const RG = [[1, 1, 1, 1], [4, 2, 6, 2], [6, 4, 2], [5, 5, 5, 5], [2, 6, 4, 6]];
const tube = (layers, x, y, done) => {
  let h = sp('rang', 'tube_back', x, y, 1);
  layers.forEach((col, k) => { h += sp('rang', `${k === 0 ? 'layerb' : 'layer'}_${col}`, x, y + 109 - 60 * k, 1); });
  h += sp('rang', 'tube_front', x, y, 1);
  if (done) h += sp('rang', 'tube_done', x, y, 1);
  return h;
};
const rang = (list = RG) => {
  let h = `<div style="left:0;top:322px;width:${list.length * 150}px;height:26px;border-radius:13px;background:#7a4a2a;box-shadow:0 6px 0 #4e2c16,0 14px 16px rgba(30,10,40,.35)"></div>`;
  list.forEach((l, i) => { h += tube(l, 75 + i * 150, 170, l.length === 4 && l.every((v) => v === l[0])); });
  return h;
};
const pot = (x, y, s, rot = 0) => sp('rang', 'pot', x, y, s, { rot, style: SH });
const puff = (x, y, s, o = 0.9) => sp('rang', 'puff', x, y, s, { style: `opacity:${o}` });

// ---------- 页面 ----------
const bg = (g, name, pos, base = '#1d1438') => `background:${base} url(${bgUri(g, name)}) ${pos}/cover`;
const games = {
  match3: {
    cover: { bg: bg('match3', 'bg_board_1', 'center 12%'), html: () => `${dark('180deg', 0.1, 0.8, '60,24,8')}${glow(400, 230, 560)}
      ${group(masala(), 215, 34, 0.74)}
      ${m3tile('chili', 120, 150, 1.25, -18)}${m3tile('mango', 105, 330, 1.1, 12)}${m3tile('marigold', 690, 130, 1.2, 14)}${m3tile('drop', 700, 320, 1.15, -10)}
      ${title('MASALA', 'MATCH', 452, 100)}` },
    banner: { bg: bg('match3', 'bg_board_2', 'center 15%'), html: () => `${dark('90deg', 0.85, 0, '50,20,8')}${glow(1180, 400, 820)}
      ${group(masala(), 880, 80, 1.24)}
      ${m3tile('rainbow', 790, 190, 1.5, -12)}${m3tile('mango', 760, 520, 1.4, 14)}${m3tile('chili', 1530, 110, 1.2, 20)}` },
    poster: { bg: bg('match3', 'bg_board_0', 'center 20%'), html: () => `${dark('180deg', 0.25, 0.8, '60,24,8')}
      ${sp('match3', 'logo', 360, 210, 1, { style: 'filter:drop-shadow(0 10px 10px rgba(40,14,0,.5))' })}${glow(360, 700, 700)}
      ${group(masala(), 85, 400, 1.1)}
      ${m3tile('brinjal', 90, 1020, 1.2, -14)}${m3tile('leaf', 630, 1010, 1.2, 12)}
      ${tags('SWAP · MATCH · 90 LEVELS', 'मिलाओ · फोड़ो · जीतो', 1100)}` },
    og: { bg: bg('match3', 'bg_board_1', 'center 15%'), html: () => `${dark('90deg', 0.8, 0.1, '50,20,8')}${glow(880, 315, 640)}
      ${group(masala(), 640, 60, 1)}
      ${sp('match3', 'logo', 320, 315, 0.86, { style: 'filter:drop-shadow(0 10px 10px rgba(40,14,0,.5))' })}` },
  },
  diya: {
    cover: { bg: bg('diya', 'bg_night', 'center 20%'), html: () => `${dark('180deg', 0.1, 0.85)}${glow(400, 220, 620, 0.5)}
      ${group(diya(), 140, 30, 0.81)}
      ${title('DIYA', 'GLOW', 452, 110)}` },
    banner: { bg: bg('diya', 'bg_night', 'center 25%'), html: () => `${dark('90deg', 0.85, 0)}${glow(1160, 400, 900, 0.5)}
      ${group(diya(), 800, 100, 1.16)}${lamp(730, 640, 1.5)}` },
    poster: { bg: bg('diya', 'bg_night', 'center top'), html: () => `${dark('180deg', 0.3, 0.8)}
      <div class="title" style="top:60px;font-size:150px;white-space:normal">DIYA<br><span style="color:#FFC93C">GLOW</span></div>${glow(360, 640, 760, 0.5)}
      ${group(diya(), 40, 450, 1)}${lamp(130, 1050, 1.2)}${lamp(590, 1050, 1.2)}
      ${tags('TURN · CONNECT · LIGHT UP', 'घुमाओ · जोड़ो · जगमगाओ', 1100)}` },
    og: { bg: bg('diya', 'bg_night', 'center 25%'), html: () => `${dark('90deg', 0.8, 0.1)}${glow(860, 315, 700, 0.5)}
      ${group(diya(), 580, 100, 0.9)}
      <div class="title" style="top:200px;right:auto;width:560px;font-size:130px;white-space:normal">DIYA <span style="color:#FFC93C">GLOW</span></div>` },
  },
  blocks: {
    cover: { bg: bg('blocks', 'bg_rangoli', 'center 30%', '#6b1d5c'), html: () => `${dark('180deg', 0, 0.8, '60,14,58')}${glow(400, 230, 560, 0.7)}
      ${group(blocks(), 200, 16, 0.6)}
      ${piece(3, [[0, 0], [1, 0], [1, 1]], 60, 120, 0.62, -14)}${piece(6, [[0, 0], [0, 1], [0, 2]], 660, 90, 0.62, 12)}${piece(1, [[0, 0], [1, 0]], 640, 330, 0.62, -8)}
      ${title('RANGOLI', 'BLOCKS', 452, 96)}` },
    banner: { bg: bg('blocks', 'bg_rangoli', 'center 40%', '#6b1d5c'), html: () => `${dark('90deg', 0.85, 0, '60,14,58')}${glow(1190, 400, 860, 0.7)}
      ${group(blocks(), 870, 60, 0.98)}
      ${piece(4, [[0, 0], [1, 0], [0, 1], [1, 1]], 690, 140, 0.9, -12)}${piece(7, [[0, 0], [1, 0], [2, 0]], 650, 520, 0.9, 10)}` },
    poster: { bg: bg('blocks', 'bg_rangoli', 'center top', '#6b1d5c'), html: () => `${dark('180deg', 0.3, 0.8, '60,14,58')}
      <div class="title" style="top:70px;font-size:128px;white-space:normal">RANGOLI<br><span style="color:#FFC93C">BLOCKS</span></div>${glow(360, 680, 760, 0.6)}
      ${group(blocks(), 42, 350, 0.925)}
      ${piece(2, [[0, 0], [1, 0], [2, 0]], 50, 1020, 0.6, -8)}${piece(5, [[0, 0], [1, 0]], 540, 1000, 0.6, 10)}
      ${tags('DROP · FILL LINES · BLOOM', 'रखो · लाइन भरो · खिलाओ', 1130)}` },
    og: { bg: bg('blocks', 'bg_rangoli', 'center 40%', '#6b1d5c'), html: () => `${dark('90deg', 0.8, 0.1, '60,14,58')}${glow(880, 315, 660, 0.7)}
      ${group(blocks(), 610, 40, 0.8)}
      <div class="title" style="top:190px;right:auto;width:600px;font-size:112px;white-space:normal">RANGOLI<br><span style="color:#FFC93C">BLOCKS</span></div>` },
  },
  rang: {
    cover: { bg: bg('rang', 'bg_holi', 'center 30%', '#f3c9a0'), html: () => `${dark('180deg', 0, 0.75)}${glow(400, 220, 600, 0.7)}
      ${puff(170, 120, 2.6)}${puff(650, 300, 3)}
      ${group(rang(), 100, 40, 0.8)}
      ${pot(80, 370, 1.1, -10)}${pot(720, 150, 1.05, 12)}
      ${title('RANG', 'SORT', 452, 110, '#FF7AB0')}` },
    banner: { bg: bg('rang', 'bg_holi', 'center 35%', '#f3c9a0'), html: () => `${dark('90deg', 0.8, 0)}${glow(1180, 380, 880, 0.7)}
      ${puff(900, 160, 4)}${puff(1480, 560, 4.4)}
      ${group(rang(), 800, 170, 1.02)}
      ${pot(760, 640, 1.6, -12)}${pot(1500, 110, 1.3, 14)}` },
    poster: { bg: bg('rang', 'bg_holi', 'center top', '#f3c9a0'), html: () => `${dark('180deg', 0.45, 0.75)}
      <div class="title" style="top:60px;font-size:150px;white-space:normal">RANG<br><span style="color:#FF7AB0">SORT</span></div>${glow(360, 640, 760, 0.7)}
      ${puff(120, 480, 3.4)}${puff(600, 860, 3.8)}
      ${group(rang(RG.slice(0, 4)), 60, 390, 1)}
      ${group(rang([[3, 3, 3, 3], [], [7, 1, 7]]), 157, 750, 0.9)}
      ${tags('POUR · SORT · 30 LEVELS', 'उड़ेलो · रंग छाँटो', 1110)}` },
    og: { bg: bg('rang', 'bg_holi', 'center 35%', '#f3c9a0'), html: () => `${dark('90deg', 0.8, 0.1)}${glow(860, 315, 700, 0.7)}
      ${puff(700, 140, 3.4)}${puff(1080, 480, 3.6)}
      ${group(rang(), 560, 140, 0.82)}
      <div class="title" style="top:200px;right:auto;width:540px;font-size:130px;white-space:normal">RANG <span style="color:#FF7AB0">SORT</span></div>` },
  },
};
const SIZE = { cover: [800, 600], banner: [1600, 800], poster: [720, 1280], og: [1200, 630] };

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ deviceScaleFactor: 1 });
  for (const [slug, pages] of Object.entries(games)) {
    if (only && !only.split(',').includes(slug)) continue;
    fs.mkdirSync(`${outDir}/${slug}`, { recursive: true });
    for (const [name, pg] of Object.entries(pages)) {
      const [W, H] = SIZE[name];
      await p.setViewportSize({ width: W, height: H });
      await p.setContent(`<style>${css}</style><div class="stage" style="width:${W}px;height:${H}px;${pg.bg}">${pg.html()}</div>`);
      await p.evaluate(async () => { await document.fonts.load('800 40px B'); await document.fonts.load('800 40px D'); });
      await p.waitForTimeout(150);
      await p.screenshot({ path: `${outDir}/${slug}/${name}.png` });
    }
  }
  await b.close();
  console.log('lobby ok');
})();
