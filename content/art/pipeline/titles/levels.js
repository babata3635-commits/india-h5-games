// 选关页素材：Diya Glow 河边石阶 + 河面，Rang Sort 颜料铺柜子，两款共用的号码牌 / 光芒 / 荷叶。
// 坐标和游戏里 MenuScene 的布局一致（石阶原点 = 画面 (−60, 462)，柜子原点 = (0, 456)）。
const LV = {};
const PL = { done: ['#fff0b8', '#e8a21c'], now: ['#ffffff', '#ffc93c'], lock: ['#8d88b8', '#55507f'] };
for (const [k, [a, b]] of Object.entries(PL)) {
  const [w, h] = k === 'now' ? [82, 54] : [66, 44];
  LV['plate_' + k] = { w, h, pack: 'levels', svg: `<defs><linearGradient id="p" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="${(h - 4) * 0.42}" fill="url(#p)" stroke="${INK}" stroke-width="4"/><path d="M${w * 0.24} 9 H${w * 0.76}" stroke="#fff" stroke-width="4" opacity=".5" stroke-linecap="round"/>` };
}
LV.rays = { w: 240, h: 240, pack: 'levels', svg: [...Array(12)].map((_, k) => `<path d="M0 -76 L7 -96 L0 -116 L-7 -96Z" fill="#ffe9a0" opacity="${k % 2 ? 0.45 : 0.9}" transform="translate(120 120) rotate(${k * 30})"/>`).join('') };
LV.leaf = { w: 92, h: 32, pack: 'levels', svg: `<ellipse cx="46" cy="16" rx="42" ry="13" fill="#2e8b57" stroke="${INK}" stroke-width="3"/><path d="M12 16 H80 M30 9 L38 16 L30 23 M52 8 L60 16 L52 24" stroke="#8fd6a0" stroke-width="2" opacity=".55" fill="none"/>` };

// 石阶
{
  let o = `<defs><linearGradient id="gh" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#7a5a9a"/><stop offset="1" stop-color="#4b3a7c"/></linearGradient><linearGradient id="gr" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#3a2c66"/><stop offset="1" stop-color="#241c4c"/></linearGradient><radialGradient id="wl"><stop offset="0" stop-color="#ffb84a" stop-opacity=".5"/><stop offset="1" stop-color="#ffb84a" stop-opacity="0"/></radialGradient></defs>`;
  const tops = [560, 700, 860, 1020, 1180], D = [78, 96, 102, 108], IN = [70, 34, -6, -52];
  // 顶上的拱廊
  o += `<path d="M150 566 V506 Q360 450 570 506 V566Z" fill="#33265f" stroke="${INK}" stroke-width="5"/><path d="M158 512 Q360 458 562 512" stroke="#ffd9a0" stroke-width="3" opacity=".35" fill="none"/>`;
  for (let i = 0; i < 6; i++) { const x = 178 + i * 64, dim = i === 2 || i === 3; if (!dim) o += `<path d="M${x} 562 V530 q22 -26 44 0 V562Z" fill="#ffb84a" opacity=".55" stroke="${INK}" stroke-width="3"/>`; }
  for (let i = 0; i < 4; i++) {
    const y = tops[i], m = tops[i + 1], inset = IN[i], f = y + D[i], h = m - f;
    o += `<path d="M${inset} ${y} H${720 - inset} L${738 - inset} ${f} H${inset - 18}Z" fill="url(#gh)" stroke="${INK}" stroke-width="4"/>`;
    for (let k = 1; k < 7; k++) { const X = inset + ((720 - 2 * inset) * k) / 7 + (i % 2 ? 40 : 0); if (X < 700 - inset) o += `<path d="M${X} ${y + 3} L${X + (X - 360) * 0.03} ${f - 3}" stroke="#33265f" stroke-width="2.5" opacity=".5"/>`; }
    for (let k = 0; k < 9; k++) { const X = inset + 30 + ((k * 137 + i * 71) % (650 - 2 * inset)), Y = y + 18 + ((k * 53 + i * 29) % (D[i] - 32)); o += `<path d="M${X} ${Y} h${14 + (k % 3) * 8}" stroke="#a583bd" stroke-width="3" opacity=".28" stroke-linecap="round"/>`; }
    o += `<path d="M${inset + 6} ${y + 5} H${714 - inset}" stroke="#ffd9a0" stroke-width="3.5" opacity=".45"/>`;
    o += `<rect x="${inset - 18}" y="${f}" width="${756 - 2 * inset}" height="${h}" fill="url(#gr)" stroke="${INK}" stroke-width="4"/>`;
    for (let X = inset + 10; X < 690 - inset; X += 52) {
      const lit = (Math.round(X / 52) + i) % 4 === 0;
      o += `<path d="M${X} ${m - 6} V${f + h * 0.55} q13 -${h * 0.42} 26 0 V${m - 6}Z" fill="#191238" opacity=".8"/>`;
      if (lit) o += `<ellipse cx="${X + 13}" cy="${m - 18}" rx="34" ry="26" fill="url(#wl)"/><path d="M${X + 3} ${m - 8} V${f + h * 0.6} q10 -${h * 0.34} 20 0 V${m - 8}Z" fill="#ffb84a" opacity=".8"/>`;
    }
  }
  LV.ghat = { w: 840, h: 722, pack: 'diya', svg: `<g transform="translate(60 -462)">${o}</g>` };
}
// 河面（宽 720，高度在游戏里拉伸）
{
  let o = `<defs><linearGradient id="rv" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#2c4a94"/><stop offset="1" stop-color="#0f1b4a"/></linearGradient></defs><rect width="720" height="320" fill="url(#rv)"/><rect width="720" height="5" fill="${INK}"/><rect y="5" width="720" height="10" fill="#8fb4ff" opacity=".25"/>`;
  for (const [x, y, w] of [[120, 40, 120], [330, 58, 170], [560, 34, 110], [210, 112, 160], [500, 122, 190], [80, 172, 90], [640, 178, 110], [360, 280, 200], [90, 250, 110], [610, 262, 130]])
    o += `<path d="M${x - w / 2} ${y} q${w / 4} -8 ${w / 2} 0 t${w / 2} 0" stroke="#8fb4ff" stroke-width="4" opacity=".4" fill="none" stroke-linecap="round"/>`;
  LV.river = { w: 720, h: 320, pack: 'diya', svg: o };
}
// 颜料铺柜子
{
  const T = 520, B = 1306;
  let o = `<defs><linearGradient id="wd" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#b8743c"/><stop offset="1" stop-color="#7a4220"/></linearGradient><linearGradient id="wb" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#5a2c4e"/><stop offset="1" stop-color="#8a4460"/></linearGradient><linearGradient id="sh" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#e0a05c"/><stop offset="1" stop-color="#9a5a2a"/></linearGradient></defs>`;
  o += `<ellipse cx="360" cy="${B + 16}" rx="345" ry="20" fill="#3a1c44" opacity=".35"/><rect x="22" y="${T}" width="676" height="${B - T}" rx="26" fill="url(#wd)" stroke="${INK}" stroke-width="6"/><rect x="50" y="${T + 30}" width="620" height="${B - T - 62}" rx="14" fill="url(#wb)" stroke="${INK}" stroke-width="5"/>`;
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) o += `<path d="M0 -9 Q7 0 0 9 Q-7 0 0 -9Z M-9 0 Q0 7 9 0 Q0 -7 -9 0Z" transform="translate(${88 + i * 68} ${T + 100 + j * 70})" fill="#ffb3cf" opacity=".12"/>`;
  o += `<path d="M34 ${T + 120} q8 160 0 300 M686 ${T + 90} q-8 180 0 340 M36 ${T + 470} q7 90 0 200 M684 ${T + 500} q-6 80 0 170" stroke="#5e3016" stroke-width="3" opacity=".5" fill="none"/>`;
  const C = ['#e84a7f', '#fff4dc', '#ffc93c', '#fff4dc', '#3fb8c9', '#fff4dc', '#7b4fc9', '#fff4dc', '#5bba47', '#fff4dc'];
  C.forEach((c, i) => { const x = 10 + i * 70; o += `<path d="M${x} ${T - 46} H${x + 70} V${T + 34} a35 24 0 0 1 -70 0Z" fill="${c}" stroke="${INK}" stroke-width="4"/><path d="M${x + 2} ${T + 14} H${x + 68} V${T + 34} a33 22 0 0 1 -66 0Z" fill="#3a1c44" opacity=".16"/><path d="M${x + 12} ${T - 28} V${T + 26}" stroke="#fff" stroke-width="5" opacity=".28" stroke-linecap="round"/>`; });
  o += `<rect x="4" y="${T - 58}" width="712" height="24" rx="12" fill="url(#sh)" stroke="${INK}" stroke-width="5"/><path d="M18 ${T - 51} H702" stroke="#fff" stroke-width="3" opacity=".4" stroke-linecap="round"/>`;
  for (const y of [T + 205, T + 552]) {
    const sy = y + 112;
    o += `<rect x="50" y="${sy + 22}" width="620" height="26" fill="#3a1c44" opacity=".35"/>`;
    for (let c = 0; c < 5; c++) o += `<ellipse cx="${112 + c * 124}" cy="${sy - 1}" rx="46" ry="9" fill="#2a1030" opacity=".5"/><path d="M${112 + c * 124} ${sy + 20} V${sy + 36}" stroke="${INK}" stroke-width="4"/>`;
    o += `<rect x="34" y="${sy - 2}" width="652" height="30" rx="8" fill="url(#sh)" stroke="${INK}" stroke-width="5"/><path d="M46 ${sy + 6} H674" stroke="#fff" stroke-width="3" opacity=".4" stroke-linecap="round"/>`;
  }
  LV.cabinet = { w: 720, h: 890, pack: 'rang', svg: `<g transform="translate(0 -456)">${o}</g>` };
}
