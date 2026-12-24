"use client";
// 圣诞装饰（lib/xmas.ts 按日期开关）：圣诞帽、彩灯串、积雪、飘雪、圣诞树。
// 全部是叠在原页面上的 SVG + CSS 动画：不占位置、不改布局（用户 12-23 要求）、不接收点击、不加载图片。

const INK = "#1d2b53";
const o = { stroke: INK, strokeWidth: 3, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

/** 圣诞帽的图形（72×54 画布），可以嵌进别的 SVG。 */
export function SantaHatShape() {
  return (
    <>
      <path d="M9 42C10 20 24 5 42 6c13 1 20 11 20 23-6-6-11-7-14-5 3 6 4 12 4 18Z" fill="#e23b4e" {...o} />
      <path d="M40 12c9 1 14 6 16 11-5-2-9-1-12 1-1-5-2-9-4-12Z" fill="#b3223a" />
      <path d="M18 30c2-8 7-14 13-17" fill="none" stroke="#ff8d8d" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M9 37q5-4 10-1 5-4 11-1 5-3 11 0 6-3 11 1c7 0 7 12 0 13-15 3-30 3-44 0-7-1-6-12 1-12Z" fill="#fff" {...o} />
      <path d="M10 46c13 2.5 27 2.5 42 0" fill="none" stroke="#c9dcf5" strokeWidth="3" strokeLinecap="round" />
      <circle cx="62" cy="31" r="7.5" fill="#fff" {...o} />
    </>
  );
}
/** 圣诞帽。位置和大小由 className 决定。 */
export function SantaHat({ className = "" }: { className?: string }) {
  return <svg viewBox="0 0 72 54" className={`xmas-only pointer-events-none ${className}`} aria-hidden><SantaHatShape /></svg>;
}

const BULBS = ["#ff5a6e", "#ffc93c", "#3cc4b8", "#6cb6ff", "#ff9f1c"];
const SPAN_W = 130; // 一段彩灯在画布上的宽度：两个弧，中间挂一盏印度圣诞常见的纸星灯
const BULB_X = [14, 39, 91, 116];
const bulbY = (x: number) => 3 + 13 * (1 - ((x - 65) / 65) ** 2);

/**
 * 一排彩灯，从第 from 段起共 count 段。
 * 会动的东西各占一层：三组轮流亮的光晕各一张整排的图，只变整张图的透明度；每盏星灯是一个小块，只做旋转。
 * 这样动画全由 GPU 合成。原来是给 SVG 里上百个圆各自做透明度动画，浏览器每一帧都要重画整排，挂着首页手机会发烫。
 * 叠放顺序和原来一样：电线、光晕、灯泡、星灯。
 */
export function LightRow({ from, count, className }: { from: number; count: number; className: string }) {
  const spans = Array.from({ length: count }, (_, i) => from + i);
  const box = `0 0 ${SPAN_W * count} 40`;
  const layer = "absolute inset-0 h-full w-full";
  const bulbs = spans.flatMap((n, s) => BULB_X.map((x, i) => ({ key: `${n}-${i}`, x: s * SPAN_W + x, y: bulbY(x).toFixed(1), c: BULBS[(n * 4 + i) % BULBS.length], phase: (n + i) % 3 })));
  return (
    <div className={`relative shrink-0 ${className}`}>
      <svg viewBox={box} className={layer} aria-hidden>
        {spans.map((n, s) => (
          <g key={n} transform={`translate(${s * SPAN_W} 0)`}>
            <path d="M0 3Q65 29 130 3" fill="none" stroke="#0a1230" strokeWidth="3" />
            <path d="M0 3Q65 29 130 3" fill="none" stroke="#3f7d5c" strokeWidth="1.6" />
          </g>
        ))}
      </svg>
      {[0, 1, 2].map((k) => (
        <svg key={k} viewBox={box} className={`xmas-glow xmas-glow-${k} ${layer}`} aria-hidden>
          {bulbs.filter((b) => b.phase === k).map((b) => <circle key={b.key} cx={b.x} cy={Number(b.y) + 8} r="9" fill={b.c} />)}
        </svg>
      ))}
      <svg viewBox={box} className={layer} aria-hidden>
        {bulbs.map((b) => (
          <g key={b.key} transform={`translate(${b.x} ${b.y})`}>
            <path d="M0 2c5 3 5.5 11 0 13.5-5.5-2.5-5-10.5 0-13.500Z" fill={b.c} stroke={INK} strokeWidth="1.8" />
            <rect x="-2.5" y="-1" width="5" height="4.5" rx="1" fill="#3f7d5c" stroke={INK} strokeWidth="1.4" />
          </g>
        ))}
      </svg>
      {spans.map((n, s) => (
        <span key={n} className="xmas-swing absolute top-0 h-full" style={{ left: `${(s * 100) / count}%`, width: `${100 / count}%`, transformOrigin: "50% 40%" }}>
          <svg viewBox="0 0 130 40" className="xmas-glow xmas-glow-1 absolute inset-0 h-full w-full" aria-hidden><circle cx="65" cy="27" r="12" fill="#ffd166" /></svg>
          <svg viewBox="0 0 130 40" className="absolute inset-0 h-full w-full" aria-hidden>
            <path d="M65 16v2" stroke={INK} strokeWidth="1.6" />
            <path d="m65 17 2.9 6.3 6.9.8-5.1 4.7 1.4 6.8-6.1-3.4-6.1 3.4 1.4-6.8-5.1-4.7 6.9-.8Z" fill={n % 2 ? "#ff5a6e" : "#ffc93c"} stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
            <circle cx="65" cy="27" r="2.2" fill="#fff4dc" />
          </svg>
        </span>
      ))}
    </div>
  );
}

/** 页头下面的一排彩灯（跟着页面滚走，不吸顶）。整排 20 段居中铺开；手机屏幕窄，只铺正中间的 8 段（832px），省显存。 */
export function XmasLights() {
  return (
    <div className="xmas-only pointer-events-none absolute inset-x-0 top-0 z-[25] overflow-hidden" data-testid="xmas-lights" aria-hidden>
      <div className="flex justify-center">
        <LightRow from={6} count={8} className="h-8 w-[832px] sm:hidden" />
        <LightRow from={0} count={20} className="hidden h-10 w-[2600px] sm:block" />
      </div>
    </div>
  );
}

/** 一条积雪，贴在轮播（默认高度）或弹窗的上沿。 */
export function SnowCap({ className = "h-[26px] sm:h-[34px]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 34" preserveAspectRatio="none" className={`xmas-only pointer-events-none absolute inset-x-0 top-0 z-10 w-full ${className}`} aria-hidden>
      <path d="M0 0H400V24q-5 8-11 1-6-9-17-10-14-1-20 5-4 6-9 0-8-8-22-7-13 1-19 4-3 9-8 9t-8-9q-10-6-25-4-13 2-18 7-4 5-9 0-12-8-29-6-10 1-14 5-3 10-8 10t-8-10q-9-6-26-4-11 1-15 6-4 5-9 0-10-7-25-6-13 1-18 6-5 6-10 0-7-7-20-6-11 1-15 6-4 9-8 9t-7-9Q7 14 0 17Z" fill="#a9c9f2" transform="translate(0 3)" />
      <path d="M0 0H400V24q-5 8-11 1-6-9-17-10-14-1-20 5-4 6-9 0-8-8-22-7-13 1-19 4-3 9-8 9t-8-9q-10-6-25-4-13 2-18 7-4 5-9 0-12-8-29-6-10 1-14 5-3 10-8 10t-8-10q-9-6-26-4-11 1-15 6-4 5-9 0-10-7-25-6-13 1-18 6-5 6-10 0-7-7-20-6-11 1-15 6-4 9-8 9t-7-9Q7 14 0 17Z" fill="#fff" />
    </svg>
  );
}

// 位置写死（不用随机数），服务端和浏览器渲染一致。[左边 %, 大小 px, 下落秒数, 起始延迟, 透明度]
const FLAKES = [
  [4, 5, 13, 0, 0.7], [13, 9, 17, 6, 0.55], [22, 4, 11, 3, 0.8], [31, 7, 15, 9, 0.6], [40, 5, 12, 1, 0.7], [48, 10, 19, 12, 0.45], [57, 4, 11, 7, 0.8],
  [65, 7, 16, 4, 0.6], [73, 5, 13, 10, 0.7], [82, 9, 18, 2, 0.5], [90, 4, 12, 5, 0.8], [96, 6, 14, 8, 0.6],
  [9, 6, 15, 11, 0.6], [27, 5, 13, 7, 0.7], [45, 7, 17, 5, 0.55], [61, 5, 14, 13, 0.7], [78, 6, 16, 9, 0.6], [87, 5, 12, 12, 0.7],
] as const;
/** 很稀的飘雪。手机 12 片，电脑 18 片。 */
export function Snowfall() {
  return (
    <div className="xmas-only pointer-events-none fixed inset-0 z-[31] overflow-hidden" data-testid="xmas-snow" aria-hidden>
      {FLAKES.map(([x, s, dur, delay, op], i) => (
        <i key={i} className={`xmas-flake absolute -top-3 rounded-full bg-white ${i > 11 ? "hidden lg:block" : ""}`} style={{ left: `${x}%`, width: s, height: s, opacity: op, animationDuration: `${dur}s`, animationDelay: `-${delay}s` }} />
      ))}
    </div>
  );
}

const BAUBLES = [[34, 40, "#ff5a6e"], [52, 42, "#ffc93c"], [31, 61, "#6cb6ff"], [57, 62, "#ff5a6e"], [27, 84, "#ffc93c"], [47, 80, "#ff5a6e"], [64, 85, "#6cb6ff"]] as const;
/** 小圣诞树（立在「安装到桌面」云朵上）。三组轮流闪的彩球各占一层，只变整层的透明度（原因同彩灯）。 */
export function Tree({ className = "" }: { className?: string }) {
  return (
    <span className={`xmas-only pointer-events-none ${className}`} aria-hidden>
      <svg viewBox="0 0 90 112" className="block h-full">
        <rect x="38" y="90" width="14" height="18" rx="3" fill="#8a4b22" {...o} />
        <path d="M45 50 77 92q-32 9-64 0Z" fill="#178a5c" {...o} />
        <path d="M45 32 71 69q-26 8-52 0Z" fill="#1fa36c" {...o} />
        <path d="M45 15 64 46q-19 7-38 0Z" fill="#35bd80" {...o} />
        <path d="M22 84q24 9 44-3M27 62q20 7 33-4" fill="none" stroke="#ffd166" strokeWidth="3" strokeLinecap="round" />
        <path d="m45 3 4.1 8.6 9.4 1.2-6.9 6.5 1.7 9.3-8.3-4.5-8.3 4.5 1.7-9.3-6.9-6.5 9.4-1.200Z" fill="#ffc93c" {...o} strokeWidth="2.6" />
      </svg>
      {[0, 1, 2].map((k) => (
        <svg key={k} viewBox="0 0 90 112" className={`xmas-bauble xmas-glow-${k} absolute inset-0 h-full w-full`}>
          {BAUBLES.map(([x, y, c], i) => i % 3 === k && <circle key={i} cx={x} cy={y} r="4.2" fill={c} stroke={INK} strokeWidth="2" />)}
        </svg>
      ))}
    </span>
  );
}
