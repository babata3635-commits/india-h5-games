// Generates high-res SVG cover art (1200x900 grid card) and vertical posters
// (450x800 detail page) for the three KHELO24 exclusive local games.
// Output: public/games/<slug>/cover.svg and public/games/<slug>/poster.svg
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const GAMES = [
  {
    slug: "cricket-3d",
    bg: ["#2a1206", "#4a1508", "#ff9a3d"],
    titleEn: "CRICKET 3D",
    subEn: "PREMIER CHAMPIONSHIP",
    art: cricketScene,
  },
  {
    slug: "ludo-3d",
    bg: ["#2a0f3d", "#120d19", "#c9a13d"],
    titleEn: "LUDO 3D",
    subEn: "ROYAL BOARD ARENA",
    art: ludoScene,
  },
  {
    slug: "sniper-arena",
    bg: ["#0c1a2a", "#120d19", "#e33224"],
    titleEn: "SNIPER ARENA",
    subEn: "4-WEAPON SHOOTING RANGE",
    art: sniperScene,
  },
];

function cricketScene() {
  // Pitch perspective + red ball + bat silhouette + stumps
  return `
    <g>
      <ellipse cx="600" cy="700" rx="520" ry="150" fill="#3d7a2e" opacity=".9"/>
      <ellipse cx="600" cy="700" rx="380" ry="105" fill="#4f9438" opacity=".8"/>
      <path d="M 420 620 L 780 620 L 900 830 L 300 830 Z" fill="#c9a86a"/>
      <path d="M 420 620 L 780 620 L 762 660 L 438 660 Z" fill="#d8bc82" opacity=".7"/>
      <circle cx="600" cy="470" r="52" fill="#d63a2f"/>
      <circle cx="584" cy="456" r="16" fill="#ff7a5e" opacity=".65"/>
      <path d="M 560 452 Q 600 470 642 452" stroke="#f6e8c8" stroke-width="5" fill="none"/>
      <path d="M 560 484 Q 600 470 642 484" stroke="#f6e8c8" stroke-width="5" fill="none"/>
      <g transform="rotate(-24 810 520)">
        <rect x="795" y="300" width="34" height="180" rx="12" fill="#e8c98a"/>
        <rect x="800" y="300" width="12" height="180" rx="6" fill="#f6e0ac" opacity=".8"/>
        <rect x="782" y="480" width="60" height="120" rx="16" fill="#c9a86a"/>
      </g>
      <g stroke="#f2e2b8" stroke-width="12" stroke-linecap="round">
        <line x1="330" y1="560" x2="330" y2="680"/>
        <line x1="362" y1="560" x2="362" y2="680"/>
        <line x1="394" y1="560" x2="394" y2="680"/>
      </g>
      <rect x="312" y="680" width="100" height="14" rx="4" fill="#f2e2b8"/>
      <path d="M 180 330 Q 600 180 1020 330" stroke="#ffffff" stroke-opacity=".28" stroke-width="3" stroke-dasharray="10 16" fill="none"/>
    </g>`;
}

function ludoScene() {
  // 3D-ish board cross + 4 pawn colors + dice
  const cells = [];
  const arm = (ox, oy, dx, dy) => {
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        cells.push(`<rect x="${ox + dx * i * 44}" y="${oy + dy * j * 44}" width="40" height="40" rx="6" fill="#f4efe4" opacity="${0.5 + (i % 2) * 0.12}" transform="skewY(${-6 + (dx ? 0 : 12)}deg)"/>`);
      }
    }
  };
  arm(560, 300, 1, 0);
  arm(320, 360, 0, 1);
  return `
    <g>
      <rect x="180" y="240" width="840" height="520" rx="26" fill="#1a2a4a"/>
      <rect x="180" y="240" width="840" height="520" rx="26" fill="none" stroke="#c9a13d" stroke-width="5"/>
      ${cells.join("")}
      <rect x="240" y="300" width="150" height="150" rx="18" fill="#ea4330"/>
      <rect x="810" y="300" width="150" height="150" rx="18" fill="#4285f4"/>
      <rect x="240" y="550" width="150" height="150" rx="18" fill="#fbbc05"/>
      <rect x="810" y="550" width="150" height="150" rx="18" fill="#34a853"/>
      <g>
        <circle cx="315" cy="375" r="26" fill="#fff"/><circle cx="315" cy="375" r="12" fill="#ea4330"/>
        <circle cx="885" cy="375" r="26" fill="#fff"/><circle cx="885" cy="375" r="12" fill="#4285f4"/>
        <circle cx="315" cy="625" r="26" fill="#fff"/><circle cx="315" cy="625" r="12" fill="#fbbc05"/>
        <circle cx="885" cy="625" r="26" fill="#fff"/><circle cx="885" cy="625" r="12" fill="#34a853"/>
      </g>
      <g transform="rotate(14 600 460)">
        <rect x="552" y="412" width="96" height="96" rx="20" fill="#fdf6e3"/>
        <circle cx="578" cy="438" r="9" fill="#1a2a4a"/><circle cx="622" cy="438" r="9" fill="#1a2a4a"/>
        <circle cx="600" cy="460" r="9" fill="#e755a7"/>
        <circle cx="578" cy="482" r="9" fill="#1a2a4a"/><circle cx="622" cy="482" r="9" fill="#1a2a4a"/>
      </g>
    </g>`;
}

function sniperScene() {
  // Crosshair + steel target silhouette + tracer lines
  return `
    <g>
      <rect x="0" y="620" width="1200" height="180" fill="#171a22"/>
      <g stroke="rgba(255,255,255,.16)" stroke-width="2">
        ${[140, 340, 540, 740, 940].map((x) => `<line x1="${x}" y1="240" x2="${x}" y2="620"/>`).join("")}
      </g>
      <g>
        <rect x="570" y="360" width="8" height="200" fill="#0b0c10"/>
        <circle cx="574" cy="330" r="96" fill="#e33224"/>
        <circle cx="574" cy="330" r="70" fill="#e8e6e0"/>
        <circle cx="574" cy="330" r="46" fill="#e33224"/>
        <circle cx="574" cy="330" r="22" fill="#e8e6e0"/>
        <circle cx="574" cy="330" r="8" fill="#e33224"/>
      </g>
      <g fill="#42454e">
        <circle cx="300" cy="420" r="58"/><rect x="296" y="440" width="7" height="140"/>
        <circle cx="880" cy="440" r="48"/><rect x="876" y="456" width="7" height="120"/>
      </g>
      <g stroke="rgba(255,215,94,.7)" stroke-width="4" fill="none" stroke-dasharray="26 18">
        <line x1="120" y1="760" x2="548" y2="336"/>
        <line x1="1080" y1="760" x2="602" y2="338"/>
      </g>
      <g stroke="#e8e6e0" stroke-width="5">
        <circle cx="600" cy="330" r="150" fill="none" stroke-opacity=".85"/>
        <line x1="600" y1="150" x2="600" y2="240"/>
        <line x1="600" y1="420" x2="600" y2="510"/>
        <line x1="420" y1="330" x2="510" y2="330"/>
        <line x1="690" y1="330" x2="780" y2="330"/>
      </g>
      <circle cx="600" cy="330" r="6" fill="#ff4b3a"/>
    </g>`;
}

function cover(g) {
  const [b0, b1, glow] = g.bg;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${b0}"/><stop offset=".55" stop-color="${b1}"/><stop offset="1" stop-color="#0d0913"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="38%" r="65%">
      <stop offset="0" stop-color="${glow}" stop-opacity=".5"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
      <stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".82"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="900" fill="url(#bg)"/>
  <rect width="1200" height="900" fill="url(#glow)"/>
  <circle cx="600" cy="380" r="290" fill="none" stroke="${glow}" stroke-opacity=".4" stroke-width="2.5" stroke-dasharray="10 18"/>
  <circle cx="600" cy="380" r="215" fill="none" stroke="${glow}" stroke-opacity=".55" stroke-width="1.5"/>
  ${g.art()}
  <rect width="1200" height="900" fill="url(#fade)"/>
  <g font-family="'Segoe UI',Arial,sans-serif" text-anchor="middle">
    <text x="600" y="760" font-size="86" font-weight="900" fill="#ffffff" letter-spacing="4">${g.titleEn}</text>
    <text x="600" y="816" font-size="30" font-weight="700" fill="${glow}" letter-spacing="8">${g.subEn}</text>
    <rect x="60" y="60" width="252" height="52" rx="26" fill="#f6c453"/>
    <text x="186" y="95" font-size="24" font-weight="900" fill="#1a1024" letter-spacing="1">Exclusive · Sun VIP</text>
    <text x="1136" y="872" font-size="26" font-weight="800" fill="#f6c453" fill-opacity=".92" text-anchor="end">KHELO24</text>
  </g>
</svg>`;
}

function poster(g) {
  const [b0, b1, glow] = g.bg;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 450 800">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${b0}"/><stop offset="1" stop-color="${b1}"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="32%" r="60%">
      <stop offset="0" stop-color="${glow}" stop-opacity=".55"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="450" height="800" fill="url(#bg)"/>
  <rect width="450" height="800" fill="url(#glow)"/>
  <circle cx="225" cy="300" r="150" fill="none" stroke="${glow}" stroke-opacity=".35" stroke-width="2" stroke-dasharray="8 14"/>
  <circle cx="225" cy="300" r="105" fill="none" stroke="${glow}" stroke-opacity=".5" stroke-width="1.5"/>
  <g transform="translate(-97,10) scale(0.537)">${g.art()}</g>
  <g font-family="'Segoe UI',Arial,sans-serif" text-anchor="middle">
    <text x="225" y="560" font-size="44" font-weight="900" fill="#ffffff" letter-spacing="2">${g.titleEn}</text>
    <text x="225" y="598" font-size="17" font-weight="700" fill="${glow}" letter-spacing="4">${g.subEn}</text>
    <rect x="99" y="632" width="252" height="46" rx="23" fill="#f6c453"/>
    <text x="225" y="663" font-size="19" font-weight="900" fill="#1a1024">Exclusive · Sun VIP</text>
    <text x="30" y="760" font-size="28" font-weight="bold" fill="#f6c453" fill-opacity=".9">KHELO24</text>
  </g>
</svg>`;
}

for (const g of GAMES) {
  const dir = join(root, "public", "games", g.slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "cover.svg"), cover(g));
  writeFileSync(join(dir, "poster.svg"), poster(g));
  console.log("wrote", g.slug);
}
