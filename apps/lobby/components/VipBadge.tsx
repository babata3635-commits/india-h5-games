"use client";
// VIP 等级徽章和头像框。10 个等级分 5 个材质档：铜 → 银 → 金 → 红宝石/紫晶 → 蓝钻 → 太阳王。
// 画法按内容组风格指南：扁平矢量 + Ink Navy 描边 + 左上高光。
// VIP3 起带动效（扫光；VIP5 起加呼吸光；VIP7 起光芒旋转；VIP9 起闪星），系统开了"减少动态"时全部静止。
import { useId, type ReactNode } from "react";

const INK = "#1D2B53";

type Look = {
  /** 主体渐变 上 → 下 */
  fill: [string, string];
  /** 内圈/镶边色 */
  rim: string;
  /** 光芒色（VIP5+） */
  ray?: string;
  shape: "coin" | "hex" | "shield" | "crest" | "gem" | "sun";
  wings?: boolean;
  crown?: boolean;
  laurel?: boolean;
  ribbon?: boolean;
  /** 头像框渐变（3 色循环） */
  frame: [string, string, string];
};

export const VIP_LOOKS: Record<number, Look> = {
  1: { fill: ["#F0B488", "#B86A3C"], rim: "#FFD9B8", shape: "coin", frame: ["#B86A3C", "#F0B488", "#B86A3C"] },
  2: { fill: ["#F6C27A", "#B8732E"], rim: "#FFE2B0", shape: "coin", ribbon: true, frame: ["#B8732E", "#F6C27A", "#8E5522"] },
  3: { fill: ["#EEF3FA", "#9AA9C2"], rim: "#FFFFFF", shape: "hex", frame: ["#9AA9C2", "#FFFFFF", "#7F8DA8"] },
  4: { fill: ["#E4FBF7", "#62B8B0"], rim: "#FFFFFF", shape: "hex", laurel: true, frame: ["#1FA398", "#E4FBF7", "#62B8B0"] },
  5: { fill: ["#FFE07A", "#FF9F1C"], rim: "#FFF4DC", ray: "#FFC93C", shape: "shield", frame: ["#FF9F1C", "#FFE07A", "#FFC93C"] },
  6: { fill: ["#FFE07A", "#F2832D"], rim: "#FFF4DC", ray: "#FFC93C", shape: "shield", wings: true, frame: ["#F2542D", "#FFE07A", "#FF9F1C"] },
  7: { fill: ["#FF8DB4", "#C2185B"], rim: "#FFE0EC", ray: "#FF6FA0", shape: "crest", crown: true, frame: ["#C2185B", "#FF8DB4", "#FFC93C"] },
  8: { fill: ["#C6A8FF", "#6A3FC9"], rim: "#F1E8FF", ray: "#B48CFF", shape: "crest", crown: true, wings: true, frame: ["#6A3FC9", "#C6A8FF", "#FF8DB4"] },
  9: { fill: ["#B8ECFF", "#2D6FD0"], rim: "#EAFBFF", ray: "#7FD1F2", shape: "gem", crown: true, wings: true, frame: ["#2D6FD0", "#B8ECFF", "#C6A8FF"] },
  10: { fill: ["#FFF2A8", "#FF6A1C"], rim: "#FFFBE6", ray: "#FFC93C", shape: "sun", crown: true, wings: true, frame: ["#FF6A1C", "#FFF2A8", "#E84A7F"] },
};

const clampLevel = (l: number) => Math.min(10, Math.max(1, Math.floor(l) || 1));

function bodyPath(shape: Look["shape"]): ReactNode {
  switch (shape) {
    case "coin":
      return <circle cx="32" cy="32" r="18" />;
    case "hex":
      return <path d="M32 12 L49.3 22 L49.3 42 L32 52 L14.7 42 L14.7 22 Z" />;
    case "shield":
      return <path d="M32 11 C39 15 45 16 50 16 C50 34 45 45 32 53 C19 45 14 34 14 16 C19 16 25 15 32 11 Z" />;
    case "crest":
      return <path d="M32 12 L48 19 L50 34 C48 43 41 49 32 53 C23 49 16 43 14 34 L16 19 Z" />;
    case "gem":
      return <path d="M32 10 L50 26 L44 46 L32 54 L20 46 L14 26 Z" />;
    case "sun":
      return <circle cx="32" cy="33" r="17" />;
  }
}

/** 光芒：VIP5+。sun 档是火焰式长短芒 */
function Rays({ look, sun }: { look: Look; sun: boolean }) {
  const n = sun ? 16 : 12;
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const r = i % 2 === 0 ? (sun ? (i % 4 === 0 ? 31 : 27) : 28) : 20;
    pts.push(`${(32 + r * Math.cos(a)).toFixed(1)},${(33 + r * Math.sin(a)).toFixed(1)}`);
  }
  return <polygon points={pts.join(" ")} fill={look.ray} stroke={INK} strokeWidth="2" strokeLinejoin="round" />;
}

function Wings({ color }: { color: string }) {
  const wing = "M15 24 C7 22 2 25 1 29 C5 29 7 30 6 32 C10 32 11 34 10 36 C13 36 15 37 15 39";
  return (
    <g fill={color} stroke={INK} strokeWidth="2" strokeLinejoin="round">
      <path d={`${wing} Z`} />
      <path d={`${wing} Z`} transform="translate(64 0) scale(-1 1)" />
    </g>
  );
}

function Laurel() {
  const leaf = (x: number, y: number, r: number) => <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="3.4" ry="1.7" transform={`rotate(${r} ${x} ${y})`} />;
  return (
    <g fill="#5BBA47" stroke={INK} strokeWidth="1.2">
      {[leaf(12, 42, -50), leaf(10, 35, -75), leaf(11, 28, -100), leaf(52, 42, 50), leaf(54, 35, 75), leaf(53, 28, 100)]}
    </g>
  );
}

function Crown({ fill }: { fill: string }) {
  return (
    <g stroke={INK} strokeWidth="2" strokeLinejoin="round">
      <path d="M22 13 L24 3 L29 9 L32 1 L35 9 L40 3 L42 13 Z" fill={fill} />
      <circle cx="32" cy="1.8" r="1.6" fill="#E84A7F" strokeWidth="1.2" />
    </g>
  );
}

function Ribbon({ color }: { color: string }) {
  return (
    <g fill={color} stroke={INK} strokeWidth="2" strokeLinejoin="round">
      <path d="M22 44 L18 60 L24 56 L27 61 L30 47 Z" />
      <path d="M42 44 L46 60 L40 56 L37 61 L34 47 Z" />
    </g>
  );
}

function Sparkles() {
  const star = (x: number, y: number, s: number, d: string) => (
    <path key={`${x}${y}`} className="vip-twinkle" style={{ animationDelay: d, transformOrigin: `${x}px ${y}px` }} d={`M${x} ${y - s} Q${x} ${y} ${x + s} ${y} Q${x} ${y} ${x} ${y + s} Q${x} ${y} ${x - s} ${y} Q${x} ${y} ${x} ${y - s} Z`} fill="#fff" />
  );
  return <g>{[star(8, 12, 4, "0s"), star(56, 50, 3.5, ".6s"), star(55, 9, 3, "1.1s"), star(9, 53, 3, "1.6s")]}</g>;
}

/**
 * VIP 等级徽章。size 是像素边长；label=true 时在下方加 "VIP" 字样（大图用，头像角标别开）。
 */
export function VipBadge({ level, size = 28, label = false, className = "", title }: { level: number; size?: number; label?: boolean; className?: string; title?: string }) {
  const lv = clampLevel(level);
  const look = VIP_LOOKS[lv]!;
  const uid = useId().replace(/[:]/g, "");
  const g = `vg${uid}`;
  const clip = `vc${uid}`;
  const animated = lv >= 3;
  const body = bodyPath(look.shape);
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role="img"
      aria-label={title ?? `VIP ${lv}`}
      className={`vip-badge ${animated ? "vip-anim" : ""} ${lv >= 5 ? "vip-glow" : ""} ${className}`}
      style={{ overflow: "visible", ["--vip-glow" as string]: look.ray ?? look.fill[0] }}
    >
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={look.fill[0]} />
          <stop offset="1" stopColor={look.fill[1]} />
        </linearGradient>
        <clipPath id={clip}>{body}</clipPath>
      </defs>
      {look.ribbon && <Ribbon color="#E84A7F" />}
      {look.ray && (
        <g className={lv >= 7 ? "vip-spin" : ""} style={{ transformOrigin: "32px 33px" }}>
          <Rays look={look} sun={look.shape === "sun"} />
        </g>
      )}
      {look.wings && <Wings color={look.rim} />}
      {look.laurel && <Laurel />}
      <g fill={`url(#${g})`} stroke={INK} strokeWidth="3" strokeLinejoin="round">{body}</g>
      {/* 内圈镶边 */}
      <g fill="none" stroke={look.rim} strokeWidth="1.6" opacity=".9" transform="translate(32 32) scale(.8) translate(-32 -32)">{body}</g>
      {/* 高光 + 扫光 */}
      <g clipPath={`url(#${clip})`}>
        <ellipse cx="25" cy="21" rx="8" ry="3.6" fill="#fff" opacity=".45" transform="rotate(-30 25 21)" />
        {animated && <rect className="vip-sheen" x="-30" y="0" width="12" height="64" fill="#fff" opacity=".55" transform="skewX(-20)" />}
      </g>
      {look.crown && <Crown fill="#FFC93C" />}
      <text
        x="32"
        y={look.shape === "sun" ? 39.5 : 39}
        textAnchor="middle"
        fontFamily='"Baloo 2", system-ui, sans-serif'
        fontWeight="900"
        fontSize={lv === 10 ? 17 : 20}
        fill="#fff"
        stroke={INK}
        strokeWidth="3.2"
        paintOrder="stroke"
      >
        {lv}
      </text>
      {lv >= 9 && <Sparkles />}
      {label && (
        <g>
          <rect x="17" y="53" width="30" height="11" rx="5.5" fill={INK} />
          <text x="32" y="61.5" textAnchor="middle" fontFamily='"Baloo 2", system-ui, sans-serif' fontWeight="800" fontSize="8.5" fill={look.fill[0]} letterSpacing=".5">VIP</text>
        </g>
      )}
    </svg>
  );
}

/**
 * 小号等级标签（胶囊）："VIP7"。头像角标、昵称旁、列表里用；VIP3 起带扫光，VIP7 起带小皇冠。
 */
export function VipTag({ level, height = 16, className = "" }: { level: number; height?: number; className?: string }) {
  const lv = clampLevel(level);
  const look = VIP_LOOKS[lv]!;
  const fs = Math.round(height * 0.62);
  return (
    <span
      role="img"
      aria-label={`VIP ${lv}`}
      className={`vip-tag relative inline-flex items-center overflow-hidden whitespace-nowrap rounded-full font-black leading-none ${lv >= 5 ? "vip-glow" : ""} ${className}`}
      style={{
        height,
        padding: `0 ${Math.round(height * 0.38)}px`,
        fontSize: fs,
        color: "#fff",
        background: `linear-gradient(180deg, ${look.fill[0]}, ${look.fill[1]})`,
        border: `${Math.max(1, Math.round(height / 12))}px solid ${INK}`,
        textShadow: `0 1px 0 ${INK}, 1px 0 0 ${INK}, -1px 0 0 ${INK}, 0 -1px 0 ${INK}`,
        ["--vip-glow" as string]: look.ray ?? look.fill[0],
      }}
    >
      {lv >= 7 && <span aria-hidden style={{ fontSize: fs * 0.9, marginRight: 1, textShadow: "none" }}>👑</span>}
      VIP{lv}
      {lv >= 3 && <span aria-hidden className="vip-tag-sheen pointer-events-none absolute inset-y-0 w-1/3" />}
    </span>
  );
}

/**
 * 带等级框的头像：外圈是等级色的环（VIP3 起环会流动），底部挂等级标签（tag=false 不挂，空间太小时在旁边另放 VipTag）。
 * 只给登录用户用：游客没有等级，直接显示普通头像。
 * children 是头像内容（emoji 或图片）。size 是头像直径（px）。
 */
export function VipAvatar({ level, size = 40, children, className = "", onClick, title, tag: showTag = true }: { level: number | null | undefined; size?: number; children: ReactNode; className?: string; onClick?: () => void; title?: string; tag?: boolean }) {
  const lv = clampLevel(level ?? 1);
  const look = VIP_LOOKS[lv]!;
  const ring = Math.max(2, Math.round(size * 0.07));
  const tag = Math.max(11, Math.min(20, Math.round(size * 0.3)));
  const [a, b, c] = look.frame;
  const Tag = onClick ? "button" : "span";
  return (
    <Tag
      type={onClick ? "button" : undefined}
      onClick={onClick}
      title={title}
      className={`relative inline-grid shrink-0 place-items-center rounded-full ${className}`}
      style={{ width: size, height: size }}
    >
      <span
        aria-hidden
        className={`absolute inset-0 rounded-full ${lv >= 3 ? "vip-ring-spin" : ""}`}
        style={{ background: `conic-gradient(from 0deg, ${a}, ${b}, ${c}, ${b}, ${a})`, boxShadow: lv >= 5 ? `0 0 ${Math.round(size * 0.18)}px ${look.ray}88` : undefined }}
      />
      <span
        className="relative grid place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#7c5cff] to-[#e755a7]"
        style={{ width: size - ring * 2, height: size - ring * 2, fontSize: Math.round(size * 0.48), lineHeight: 1 }}
      >
        {children}
      </span>
      {showTag && (
        <span className="absolute left-1/2 -translate-x-1/2" style={{ bottom: -Math.round(tag * 0.45) }}>
          <VipTag level={lv} height={tag} />
        </span>
      )}
    </Tag>
  );
}
