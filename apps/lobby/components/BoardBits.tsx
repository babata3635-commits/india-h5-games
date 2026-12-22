// 榜单共用的小图：奖牌、奖杯、礼盒、头像。原来在阳光消耗榜里，记录榜和个人中心奖励也用。
import { VipAvatar } from "@/components/VipBadge";

export type FaceEntry = { rank: number; name: string | null; avatar: string | null; level: number | null };

/** 礼盒小图标（奖励） */
export function GiftIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={`inline-block h-[1em] w-[1em] shrink-0 ${className}`} aria-hidden>
      <rect x="1.5" y="6" width="13" height="3" rx="1" fill="#ffd76a" />
      <rect x="2.5" y="9" width="11" height="5.5" rx="1" fill="#f6a23a" />
      <rect x="7" y="6" width="2" height="8.5" fill="#e8455f" />
      <path d="M8 6C6.5 3 3.5 3 4 5s4 1 4 1zm0 0c1.5-3 4.5-3 4-1s-4 1-4 1z" fill="none" stroke="#e8455f" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

/** 金、银、铜：奖牌金属渐变（亮 → 暗）、描边、行底色 */
export const MEDALS = [
  { metal: ["#FFF6C2", "#FFD54A", "#E39B12", "#9A5D00"], edge: "#4A2A00", ribbon: ["#E8455F", "#A51D3A"], row: "rgba(255,196,60,.16)", bar: "#FFC93C", text: "#FFE07A" },
  { metal: ["#FFFFFF", "#E3E8F0", "#A9B4C6", "#68748A"], edge: "#2B3242", ribbon: ["#4D7CF0", "#2A4FB0"], row: "rgba(200,212,232,.11)", bar: "#C9D3E3", text: "#E6ECF4" },
  { metal: ["#FFE1C4", "#F0A56A", "#C0703F", "#7A3F1C"], edge: "#3D1D0C", ribbon: ["#2FB37E", "#1B7A55"], row: "rgba(232,150,96,.12)", bar: "#E99A62", text: "#FFC9A0" },
] as const;

export function Medal({ rank }: { rank: number }) {
  const m = MEDALS[rank - 1]!;
  const id = `lbm${rank}`; // 同一页有两个榜也没关系：渐变定义一样
  return (
    <svg viewBox="0 0 32 36" className="h-[30px] w-[27px] shrink-0 drop-shadow-[0_2px_3px_rgba(0,0,0,.5)]" aria-label={`#${rank}`} role="img">
      <defs>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={m.metal[0]} /><stop offset=".35" stopColor={m.metal[1]} /><stop offset=".7" stopColor={m.metal[2]} /><stop offset="1" stopColor={m.metal[3]} /></linearGradient>
        <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={m.metal[2]} /><stop offset="1" stopColor={m.metal[1]} /></linearGradient>
      </defs>
      {/* 绶带 */}
      <path d="M9 20 L5 34 L10 31 L13 35 L16 22Z" fill={m.ribbon[1]} />
      <path d="M23 20 L27 34 L22 31 L19 35 L16 22Z" fill={m.ribbon[0]} />
      {/* 奖牌：外圈斜面 + 内凹面 + 高光 */}
      <circle cx="16" cy="14" r="12.5" fill={`url(#${id}m)`} stroke={m.edge} strokeWidth="1.2" />
      <circle cx="16" cy="14" r="9" fill={`url(#${id}f)`} stroke={m.edge} strokeOpacity=".45" strokeWidth=".8" />
      <path d="M8.5 9.5 A9.5 9.5 0 0 1 20 5.2" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="1.4" strokeLinecap="round" />
      <text x="16" y="18.2" textAnchor="middle" fontSize="12" fontWeight="900" fill="#fff" stroke={m.edge} strokeWidth="2.2" paintOrder="stroke" fontFamily="Baloo 2, system-ui, sans-serif">{rank}</text>
    </svg>
  );
}

/** 头像：用户选的 emoji 头像放在渐变底上；没设头像用名字首字母 */
export function Face({ entry, size }: { entry: FaceEntry; size: number }) {
  const seed = (entry.name ?? "?") + entry.rank;
  const hue = [...seed].reduce((a, c) => a + c.charCodeAt(0) * 7, 0) % 360;
  const face = (
    <span className="grid h-full w-full place-items-center rounded-full font-black text-white" style={{ background: `linear-gradient(135deg, hsl(${hue} 65% 52%), hsl(${(hue + 50) % 360} 70% 34%))`, fontSize: size * 0.5 }}>
      {entry.avatar ?? (entry.name ?? "?").slice(0, 1).toUpperCase()}
    </span>
  );
  return entry.level == null
    ? <span className="shrink-0" style={{ width: size, height: size }}>{face}</span>
    : <VipAvatar level={entry.level} size={size}>{face}</VipAvatar>;
}

export function Trophy() {
  return (
    <svg viewBox="0 0 40 40" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="lbt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFF6C2" /><stop offset=".4" stopColor="#FFD54A" /><stop offset="1" stopColor="#C77A00" /></linearGradient>
      </defs>
      <g stroke="#4A2A00" strokeWidth="1.6" strokeLinejoin="round">
        <path d="M11 9h18v6c0 6-4 10-9 10s-9-4-9-10z" fill="url(#lbt)" />
        <path d="M11 11H6c0 5 2.5 8 6.5 8.5M29 11h5c0 5-2.5 8-6.5 8.5" fill="none" />
        <path d="M17.5 25h5l1 5h-7z" fill="url(#lbt)" />
        <rect x="12.5" y="30" width="15" height="4.5" rx="1.5" fill="url(#lbt)" />
      </g>
      <path d="M20 12.5l1.3 2.7 3 .4-2.2 2 .6 3-2.7-1.5-2.7 1.5.6-3-2.2-2 3-.4z" fill="#fff" opacity=".9" />
      <path d="M13.5 11.5c0 4 1 7 3 9" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
