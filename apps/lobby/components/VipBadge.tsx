"use client";
// VIP 等级徽章、名字旁的等级标签、头像框。
// 10 级材质：铜 → 青铜 → 银 → 铂金 → 金 → 玫瑰金 → 红宝石 → 紫晶 → 蓝钻 → 暗金（太阳王，特殊标志）。
// 质感做法：多段金属渐变 + 外缘斜面（亮上暗下）+ 内圈反向斜面 + 釉面芯 + 顶部高光 + 投影；宝石档加切面。
// 动效从 VIP3 开始：扫光；VIP5 起呼吸光；VIP7 起光芒旋转；VIP9 起闪星；VIP10 火焰日冕。系统"减少动态"时静止。
import { useId, type ReactNode } from "react";
import { rankOf } from "@khelo/sun-vip";
import { useI18n } from "@/lib/i18n";

/** 军衔称呼（Soldier … Emperor / सिपाही …）：玩家看到的一律是称呼，不显示 "VIP n"。 */
export function useRankName() {
  const { lang } = useI18n();
  return (level: number) => rankOf(level)[lang === "hi" ? "hi" : "en"];
}

type Shape = "coin" | "hex" | "shield" | "crest" | "gem" | "sun";

export type VipLook = {
  /** 金属渐变 5 段：高光、亮、中、暗、最暗 */
  metal: [string, string, string, string, string];
  /** 描边（金属本色里最深的那一档，比纯黑更有质感） */
  edge: string;
  /** 釉面芯：中心 → 外圈 */
  face: [string, string];
  /** 数字颜色：上 → 下 */
  digit: [string, string];
  shape: Shape;
  rays?: boolean;
  wings?: boolean;
  crown?: boolean;
  laurel?: boolean;
  ribbon?: boolean;
  facets?: boolean;
  /** 发光色（VIP5+） */
  glow?: string;
};

export const VIP_LOOKS: Record<number, VipLook> = {
  1: { metal: ["#FFE2C6", "#E9A272", "#C0703F", "#8A4522", "#5A2A12"], edge: "#3D1D0C", face: ["#D98A55", "#8A4522"], digit: ["#FFFFFF", "#FFE2C6"], shape: "coin" },
  2: { metal: ["#FFE9BC", "#E6AD5E", "#B97A2E", "#7E4E17", "#55320B"], edge: "#3A2206", face: ["#D69A48", "#7E4E17"], digit: ["#FFFFFF", "#FFE9BC"], shape: "coin", ribbon: true },
  3: { metal: ["#FFFFFF", "#E6ECF4", "#AEB9CB", "#78859C", "#4F5A6E"], edge: "#2B3242", face: ["#9AA7BC", "#4F5A6E"], digit: ["#FFFFFF", "#E6ECF4"], shape: "hex" },
  4: { metal: ["#F4FFFD", "#C4EFE8", "#7CC7BC", "#3F8F86", "#24605A"], edge: "#123B37", face: ["#5FB3A8", "#24605A"], digit: ["#FFFFFF", "#DFFBF6"], shape: "hex", laurel: true },
  5: { metal: ["#FFF7CF", "#FFDB63", "#E6A817", "#A86F00", "#6E4500"], edge: "#3F2700", face: ["#E3A52A", "#7A4C00"], digit: ["#FFFFFF", "#FFF1B0"], shape: "shield", rays: true, glow: "#FFC93C" },
  6: { metal: ["#FFF1DA", "#FFC484", "#E8873A", "#A9521C", "#6B300C"], edge: "#3E1A05", face: ["#E07C3A", "#7A3510"], digit: ["#FFFFFF", "#FFE5C6"], shape: "shield", rays: true, wings: true, glow: "#FFA24D" },
  7: { metal: ["#FFE4EE", "#FF86B3", "#E0306F", "#9C1048", "#5E0628"], edge: "#3A0318", face: ["#E23D78", "#6A0A30"], digit: ["#FFFFFF", "#FFD6E5"], shape: "crest", rays: true, crown: true, facets: true, glow: "#FF6FA0" },
  8: { metal: ["#F5EDFF", "#CDAEFF", "#9058F0", "#5B2DB0", "#36167A"], edge: "#1F0B4D", face: ["#8A52EA", "#3A1784"], digit: ["#FFFFFF", "#EADCFF"], shape: "crest", rays: true, crown: true, wings: true, facets: true, glow: "#B48CFF" },
  9: { metal: ["#F2FCFF", "#AEEAFF", "#4FB3F2", "#1D6FC4", "#0D3F80"], edge: "#062550", face: ["#3C9EE8", "#0D3F80"], digit: ["#FFFFFF", "#DDF6FF"], shape: "gem", rays: true, crown: true, wings: true, facets: true, glow: "#7FD1F2" },
  // 暗金：太阳王。黑釉芯 + 暗金浮雕，特殊标志
  10: { metal: ["#FFF1B8", "#E9C766", "#B8892A", "#6E4F12", "#2E2006"], edge: "#140D02", face: ["#2A1F08", "#0A0702"], digit: ["#FFF1B8", "#C9962E"], shape: "sun", rays: true, crown: true, wings: true, glow: "#E9C766" },
};

const clampLevel = (l: number) => Math.min(10, Math.max(1, Math.floor(l) || 1));
const CX = 32;
const CY = 33;
const scaleAt = (k: number) => `translate(${CX} ${CY}) scale(${k}) translate(${-CX} ${-CY})`;

function shapeEl(shape: Shape): ReactNode {
  switch (shape) {
    case "coin":
      return <circle cx={CX} cy={CY} r="19" />;
    case "hex":
      return <path d="M32 12 L50.2 22.5 L50.2 43.5 L32 54 L13.8 43.5 L13.8 22.5 Z" />;
    case "shield":
      return <path d="M32 11 C39 15 45 16 51 16 C51 35 45.5 46 32 54 C18.5 46 13 35 13 16 C19 16 25 15 32 11 Z" />;
    case "crest":
      return <path d="M32 11 L49 18.5 L51 34 C49 44 41.5 50 32 54.5 C22.5 50 15 44 13 34 L15 18.5 Z" />;
    case "gem":
      return <path d="M32 10 L51 26 L45 47 L32 55 L19 47 L13 26 Z" />;
    case "sun":
      return <circle cx={CX} cy={CY} r="18" />;
  }
}

/** 宝石切面：从中心向各顶点的明暗三角 */
function Facets({ shape }: { shape: Shape }) {
  const pts: Record<string, [number, number][]> = {
    crest: [[32, 11], [49, 18.5], [51, 34], [32, 54.5], [13, 34], [15, 18.5]],
    gem: [[32, 10], [51, 26], [45, 47], [32, 55], [19, 47], [13, 26]],
  };
  const p = pts[shape];
  if (!p) return null;
  return (
    <g>
      {p.map(([x, y], i) => {
        const [x2, y2] = p[(i + 1) % p.length]!;
        const light = i % 2 === 0;
        return <polygon key={i} points={`${CX},${CY} ${x},${y} ${x2},${y2}`} fill={light ? "#fff" : "#000"} opacity={light ? 0.16 : 0.14} />;
      })}
    </g>
  );
}

function Rays({ fill, edge, sun }: { fill: string; edge: string; sun: boolean }) {
  const n = sun ? 16 : 12;
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const r = i % 2 === 0 ? (sun ? (i % 4 === 0 ? 31.5 : 27) : 28.5) : 20;
    pts.push(`${(CX + r * Math.cos(a)).toFixed(1)},${(CY + r * Math.sin(a)).toFixed(1)}`);
  }
  return <polygon points={pts.join(" ")} fill={fill} stroke={edge} strokeWidth="1.6" strokeLinejoin="round" />;
}

function Wings({ fill, edge }: { fill: string; edge: string }) {
  const wing = (
    <g>
      <path d="M15 22 C7 19 1.5 22 0.5 27 C4 27 6 28 5.5 30.5 C9 30.5 10.5 32.5 9.5 35 C12.5 35 14.5 36.5 15 39 Z" />
      <path d="M8 26 C5 26.2 3 27 2.2 28" fill="none" strokeWidth="0.9" opacity=".6" />
      <path d="M10.5 30.8 C8 31 6.6 31.6 6 32.6" fill="none" strokeWidth="0.9" opacity=".6" />
    </g>
  );
  return (
    <g fill={fill} stroke={edge} strokeWidth="1.6" strokeLinejoin="round">
      {wing}
      <g transform="translate(64 0) scale(-1 1)">{wing}</g>
    </g>
  );
}

function Laurel({ fill, edge }: { fill: string; edge: string }) {
  const leaf = (x: number, y: number, r: number) => <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="3.6" ry="1.8" transform={`rotate(${r} ${x} ${y})`} />;
  return (
    <g fill={fill} stroke={edge} strokeWidth="1">
      {[leaf(12, 43, -50), leaf(9.6, 36, -75), leaf(10.4, 28.6, -100), leaf(52, 43, 50), leaf(54.4, 36, 75), leaf(53.6, 28.6, 100)]}
    </g>
  );
}

function Crown({ fill, edge, gem }: { fill: string; edge: string; gem: string }) {
  return (
    <g stroke={edge} strokeWidth="1.6" strokeLinejoin="round">
      <path d="M21.5 13.5 L23.5 3 L28.6 9 L32 0.8 L35.4 9 L40.5 3 L42.5 13.5 Z" fill={fill} />
      <path d="M22.4 11 L41.6 11" stroke="#fff" strokeOpacity=".45" strokeWidth=".9" />
      <circle cx="32" cy="1.6" r="1.6" fill={gem} strokeWidth="1" />
      <circle cx="23.5" cy="3.2" r="1.1" fill={gem} strokeWidth=".8" />
      <circle cx="40.5" cy="3.2" r="1.1" fill={gem} strokeWidth=".8" />
    </g>
  );
}

function Ribbon({ edge }: { edge: string }) {
  return (
    <g stroke={edge} strokeWidth="1.6" strokeLinejoin="round">
      <path d="M22 44 L18 60 L24 56 L27 61 L30 47 Z" fill="#C8325F" />
      <path d="M42 44 L46 60 L40 56 L37 61 L34 47 Z" fill="#A82450" />
    </g>
  );
}

function Sparkles() {
  const star = (x: number, y: number, s: number, d: string) => (
    <path
      key={`${x}${y}`}
      className="vip-twinkle"
      style={{ animationDelay: d, transformOrigin: `${x}px ${y}px` }}
      d={`M${x} ${y - s} Q${x} ${y} ${x + s} ${y} Q${x} ${y} ${x} ${y + s} Q${x} ${y} ${x - s} ${y} Q${x} ${y} ${x} ${y - s} Z`}
      fill="#fff"
    />
  );
  return <g>{[star(7, 12, 4, "0s"), star(57, 50, 3.5, ".6s"), star(56, 9, 3, "1.1s"), star(8, 54, 3, "1.6s")]}</g>;
}

/**
 * VIP 等级徽章。size 是像素边长；label=true 时在下方加铭牌（大图用）。
 */
export function VipBadge({ level, size = 28, label = false, mini = false, className = "", title }: { level: number; size?: number; label?: boolean; /** 小尺寸（头像角标）：只画主体和数字，去掉光芒/翅膀/皇冠等装饰 */ mini?: boolean; className?: string; title?: string }) {
  const rankName = useRankName();
  const lv = clampLevel(level);
  const L0 = VIP_LOOKS[lv]!;
  const L: VipLook = mini ? { ...L0, rays: false, wings: false, crown: false, laurel: false, ribbon: false } : L0;
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const id = (s: string) => `v${s}${uid}`;
  const [hi, li, mid, dk, deep] = L.metal;
  const animated = lv >= 3;
  const body = shapeEl(L.shape);
  const isSun = L.shape === "sun";
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role="img"
      aria-label={title ?? rankName(lv)}
      className={`vip-badge ${lv >= 5 ? "vip-glow" : ""} ${className}`}
      style={{ overflow: "visible", ["--vip-glow" as string]: L.glow ?? li }}
    >
      <defs>
        {/* 主金属：斜向多段，模拟金属的明暗带 */}
        <linearGradient id={id("m")} x1="0.15" y1="0" x2="0.85" y2="1">
          <stop offset="0" stopColor={hi} />
          <stop offset=".22" stopColor={li} />
          <stop offset=".48" stopColor={mid} />
          <stop offset=".62" stopColor={li} />
          <stop offset=".82" stopColor={dk} />
          <stop offset="1" stopColor={deep} />
        </linearGradient>
        {/* 反向斜面：内圈暗上亮下，让外缘看起来凸起 */}
        <linearGradient id={id("b")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={deep} />
          <stop offset=".5" stopColor={dk} />
          <stop offset="1" stopColor={hi} />
        </linearGradient>
        <radialGradient id={id("f")} cx=".42" cy=".35" r=".75">
          <stop offset="0" stopColor={L.face[0]} />
          <stop offset="1" stopColor={L.face[1]} />
        </radialGradient>
        <linearGradient id={id("d")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={L.digit[0]} />
          <stop offset="1" stopColor={L.digit[1]} />
        </linearGradient>
        <linearGradient id={id("g")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".7" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={id("c")}>{body}</clipPath>
        <filter id={id("s")} x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="1.6" stdDeviation="1.2" floodColor="#000" floodOpacity=".45" />
        </filter>
      </defs>

      <g filter={`url(#${id("s")})`}>
        {L.ribbon && <Ribbon edge={L.edge} />}
        {L.rays && (
          <g className={lv >= 7 ? "vip-spin" : ""} style={{ transformOrigin: `${CX}px ${CY}px` }}>
            <Rays fill={`url(#${id("m")})`} edge={L.edge} sun={isSun} />
          </g>
        )}
        {isSun && !mini && (
          <g className="vip-spin-rev" style={{ transformOrigin: `${CX}px ${CY}px` }}>
            <circle cx={CX} cy={CY} r="22.5" fill="none" stroke={li} strokeWidth="1" strokeDasharray="1.5 3" opacity=".9" />
          </g>
        )}
        {L.wings && <Wings fill={`url(#${id("m")})`} edge={L.edge} />}
        {L.laurel && <Laurel fill={`url(#${id("m")})`} edge={L.edge} />}

        {/* 外缘：金属 + 深色描边 */}
        <g fill={`url(#${id("m")})`} stroke={L.edge} strokeWidth="2.2" strokeLinejoin="round">{body}</g>
        {/* 内圈斜面 */}
        <g fill={`url(#${id("b")})`} transform={scaleAt(0.84)}>{body}</g>
        {/* 釉面芯 */}
        <g fill={`url(#${id("f")})`} stroke={L.edge} strokeWidth="0.8" strokeOpacity=".6" transform={scaleAt(0.74)}>{body}</g>
        {L.facets && <g transform={scaleAt(0.74)}><Facets shape={L.shape} /></g>}
        {isSun && (
          <g transform={scaleAt(0.74)} fill="none" stroke={li} strokeOpacity=".55" strokeWidth=".8">
            <circle cx={CX} cy={CY} r="15" />
            <circle cx={CX} cy={CY} r="12.5" strokeDasharray="1 2.2" />
          </g>
        )}

        {/* 顶部高光 + 扫光（只在主体内） */}
        <g clipPath={`url(#${id("c")})`}>
          <ellipse cx="28" cy="18" rx="17" ry="8" fill={`url(#${id("g")})`} opacity=".55" />
          {animated && <rect className="vip-sheen" x="-30" y="0" width="10" height="64" fill="#fff" opacity=".6" transform="skewX(-20)" />}
        </g>

        {L.crown && <Crown fill={`url(#${id("m")})`} edge={L.edge} gem={lv === 10 ? "#E0233F" : lv === 9 ? "#C6A8FF" : "#7FD1F2"} />}

        {/* 浮雕数字：先压一层暗影，再叠渐变字 */}
        <text x={CX} y={isSun ? 39.6 : 39.4} textAnchor="middle" fontFamily='"Baloo 2", system-ui, sans-serif' fontWeight="900" fontSize={lv === 10 ? 16.5 : 19.5} fill={L.edge} opacity=".85" transform="translate(0 1.2)">{lv}</text>
        <text x={CX} y={isSun ? 39.6 : 39.4} textAnchor="middle" fontFamily='"Baloo 2", system-ui, sans-serif' fontWeight="900" fontSize={lv === 10 ? 16.5 : 19.5} fill={`url(#${id("d")})`} stroke={L.edge} strokeWidth="1.4" paintOrder="stroke">{lv}</text>
      </g>

      {lv >= 9 && !mini && <Sparkles />}
      {label && (
        <g>
          <rect x="13.5" y="52.5" width="37" height="11.5" rx="5.75" fill={lv === 10 ? "#0A0702" : L.edge} stroke={`url(#${id("m")})`} strokeWidth="1.2" />
          <text x={CX} y="61.3" textAnchor="middle" fontFamily='"Baloo 2", system-ui, sans-serif' fontWeight="800" fontSize={8.2} fill={`url(#${id("d")})`} letterSpacing={0.5}>{`LV ${lv}`}</text>
        </g>
      )}
    </svg>
  );
}

/**
 * 名字旁的等级标签："VIP7"。金属渐变底 + 深色金属描边；VIP3 起扫光，VIP7 起带小皇冠，VIP10 黑底暗金字。
 */
export function VipTag({ level, height = 16, className = "", icon = true }: { level: number; height?: number; className?: string; /** 标签左边放当前等级的徽章图标（用户要求），默认开 */ icon?: boolean }) {
  const rankName = useRankName();
  const lv = clampLevel(level);
  if (icon) {
    return (
      <span className={`inline-flex shrink-0 items-center ${className}`} style={{ gap: Math.max(1, Math.round(height * 0.1)) }}>
        <VipBadge level={lv} size={Math.round(height * 2.3)} />
        <VipTag level={lv} height={height} icon={false} />
      </span>
    );
  }
  const L = VIP_LOOKS[lv]!;
  const [hi, li, mid, dk, deep] = L.metal;
  const fs = Math.round(height * 0.6);
  const dark = lv === 10;
  const bw = Math.max(1, Math.round(height / 12));
  return (
    <span
      role="img"
      aria-label={rankName(lv)}
      data-testid="rank-tag"
      className={`relative inline-flex shrink-0 items-center overflow-hidden whitespace-nowrap rounded-full font-black leading-none ${lv >= 5 ? "vip-glow" : ""} ${className}`}
      style={{
        height,
        padding: `0 ${Math.round(height * 0.42)}px`,
        fontSize: fs,
        letterSpacing: ".02em",
        border: `${bw}px solid transparent`,
        background: dark
          ? `linear-gradient(180deg,#2A1F08,#0A0702) padding-box, linear-gradient(135deg,${hi},${mid} 45%,${deep} 60%,${li}) border-box`
          : `linear-gradient(170deg,${hi} 0%,${li} 30%,${mid} 55%,${li} 70%,${dk} 100%) padding-box, linear-gradient(180deg,${L.edge},${deep}) border-box`,
        color: dark ? li : "#fff",
        textShadow: dark ? "0 1px 0 #000" : `0 1px 0 ${L.edge}, 0 -0.5px 0 ${L.edge}, 0.5px 0 0 ${L.edge}, -0.5px 0 0 ${L.edge}`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,${dark ? 0.25 : 0.55}), inset 0 -1px 0 rgba(0,0,0,.25), 0 1px 2px rgba(0,0,0,.4)`,
        ["--vip-glow" as string]: L.glow ?? li,
      }}
    >
      {lv >= 7 && <span aria-hidden style={{ fontSize: fs * 0.9, marginRight: 2, textShadow: "none" }}>👑</span>}
      {rankName(lv)}
      {lv >= 3 && <span aria-hidden className="vip-tag-sheen pointer-events-none absolute inset-y-0 w-1/3" />}
    </span>
  );
}

/**
 * 带等级框的头像：金属环（斜面 + 内外细线）随等级变化，VIP3 起环上有流光，VIP5 起外发光，
 * VIP7 起头顶小皇冠，VIP10 暗金双环 + 火焰日冕；右下角挂等级徽标（badge=false 可关）。名字旁另放 VipTag。
 * 只给登录用户用：游客没有等级，直接显示普通头像。
 */
export function VipAvatar({ level, size = 40, children, className = "", onClick, title, badge = false }: { level: number | null | undefined; size?: number; children: ReactNode; className?: string; onClick?: () => void; title?: string; /** 右下角 VIP 徽标。用户 2026-12-19 要求头像下不再显示，默认关；等级看名字旁的 VipTag 和头像金属环 */ badge?: boolean }) {
  const lv = clampLevel(level ?? 1);
  const L = VIP_LOOKS[lv]!;
  const [hi, li, mid, dk, deep] = L.metal;
  const ring = Math.max(3, Math.round(size * (lv === 10 ? 0.11 : 0.085)));
  const Tag = onClick ? "button" : "span";
  const crown = lv >= 7 && size >= 24;
  const inner = size / 2 - ring;
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      title={title}
      aria-label={title}
      className={`relative inline-grid shrink-0 place-items-center rounded-full ${className}`}
      style={{ width: size, height: size }}
    >
      {lv === 10 && (
        <span
          aria-hidden
          className="vip-spin pointer-events-none absolute rounded-full"
          style={{ inset: -Math.round(size * 0.1), background: `conic-gradient(from 0deg, transparent, ${li}cc, transparent 12%, ${mid}aa, transparent 25%, ${li}cc, transparent 37%, ${mid}aa, transparent 50%, ${li}cc, transparent 62%, ${mid}aa, transparent 75%, ${li}cc, transparent 87%, ${mid}aa, transparent)`, filter: `blur(${Math.max(1, size * 0.03)}px)` }}
        />
      )}
      {/* 金属环：多段锥形渐变模拟环面反光 */}
      <span
        aria-hidden
        className="absolute inset-0 rounded-full"
        style={{
          background: `conic-gradient(from 200deg, ${hi}, ${li}, ${mid}, ${dk}, ${deep}, ${dk}, ${mid}, ${li}, ${hi}, ${li}, ${dk}, ${hi})`,
          boxShadow: `0 0 0 1px ${L.edge}, inset 0 0 0 1px rgba(255,255,255,.35)${lv >= 5 ? `, 0 0 ${Math.round(size * 0.2)}px ${L.glow}88` : ""}, 0 2px 4px rgba(0,0,0,.5)`,
        }}
      />
      {lv >= 3 && (
        <span
          aria-hidden
          className="vip-ring-spin absolute inset-0 rounded-full"
          style={{
            background: "conic-gradient(from 0deg, transparent 0 70%, rgba(255,255,255,.85) 78%, transparent 86% 100%)",
            WebkitMask: `radial-gradient(circle, transparent ${inner}px, #000 ${inner + 0.5}px)`,
            mask: `radial-gradient(circle, transparent ${inner}px, #000 ${inner + 0.5}px)`,
          }}
        />
      )}
      {lv === 10 && <span aria-hidden className="absolute rounded-full" style={{ inset: Math.round(ring * 0.45), border: `1px solid ${deep}`, boxShadow: `0 0 0 1px ${hi}66` }} />}
      <span
        className="relative grid place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#7c5cff] to-[#e755a7]"
        style={{ width: size - ring * 2, height: size - ring * 2, fontSize: Math.round(size * 0.46), lineHeight: 1, boxShadow: `inset 0 2px 4px rgba(0,0,0,.45), 0 0 0 1px ${L.edge}` }}
      >
        {children}
      </span>
      {badge && (
        <span aria-hidden className="pointer-events-none absolute" style={{ right: -Math.round(size * 0.1), bottom: -Math.round(size * 0.1) }}>
          <VipBadge level={lv} size={Math.max(18, Math.round(size * (size < 40 ? 0.56 : 0.5)))} />
        </span>
      )}
      {crown && (
        <span aria-hidden className="pointer-events-none absolute left-1/2 -translate-x-1/2" style={{ top: -Math.round(size * 0.2) }}>
          <svg width={Math.round(size * 0.42)} height={Math.round(size * 0.26)} viewBox="20 0 24 15" style={{ display: "block", filter: "drop-shadow(0 1px 1px rgba(0,0,0,.5))" }}>
            <defs>
              <linearGradient id={`vcr${lv}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={lv === 10 ? hi : "#FFF3B0"} />
                <stop offset="1" stopColor={lv === 10 ? dk : "#E6A817"} />
              </linearGradient>
            </defs>
            <path d="M21.5 13.5 L23.5 3 L28.6 9 L32 0.8 L35.4 9 L40.5 3 L42.5 13.5 Z" fill={`url(#vcr${lv})`} stroke={lv === 10 ? "#140D02" : "#3F2700"} strokeWidth="1.4" strokeLinejoin="round" />
            <circle cx="32" cy="2" r="1.5" fill="#E0233F" />
          </svg>
        </span>
      )}
    </Tag>
  );
}
