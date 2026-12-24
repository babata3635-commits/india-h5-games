// 砸金蛋的圣诞装扮（日期开关见 lib/xmas.ts，平时由 .xmas-only 藏起来）。
// 和首页的圣诞装饰一样：只叠在原画面上，不占位置、不接收点击、不加载图片。
import { Gift } from "@/components/FestivalPrizes";
import { LightRow, SantaHatShape, SnowCap, Tree } from "@/components/Xmas";

const INK = "#1d2b53";

/** 金蛋腰带换成红底雪花小树纹，中间一枚冬青。画在金蛋的 clipPath 里面。 */
export function EggBelt() {
  return (
    <g className="xmas-only">
      <rect y="91" width="120" height="26" fill="#d42a42" />
      <path d="M0 92h120M0 116h120" stroke="#fff" strokeWidth="3" />
      {[14, 34, 86, 106].map((x, i) => i % 2 === 0
        ? <path key={x} d={`M${x} 95l5 7h-3l5 9h-14l5-9h-3Z`} fill="#fff" />
        : <path key={x} d={`M${x} 97v14M${x - 6} 100.5l12 7M${x + 6} 100.5l-12 7`} stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />)}
      <g stroke="#0c4a30" strokeWidth="1.8" strokeLinejoin="round">
        <path d="M59 105q-4-10-15-9 1 4-2 7 3 3 2 7 10 2 15-5Z" fill="#1fa36c" />
        <path d="M61 105q4-10 15-9-1 4 2 7-3 3-2 7-10 2-15-5Z" fill="#35bd80" />
      </g>
      <g fill="#ff4358" stroke="#7d0f20" strokeWidth="1.5"><circle cx="55.5" cy="107" r="4" /><circle cx="64.5" cy="107" r="4" /><circle cx="60" cy="100.5" r="4" /></g>
    </g>
  );
}

/** 金蛋戴的圣诞帽（金蛋 120×150 画布，帽尖会伸出画布上沿）。 */
export function EggHat() {
  return <g className="xmas-only" transform="translate(17 -35) rotate(-5 40 40) scale(1.32)"><SantaHatShape /></g>;
}

/** 锤子：拐杖糖手柄 + 白绒边锤头。 */
export function HammerTrim() {
  return (
    <g className="xmas-only">
      <rect x="45" y="30" width="10" height="64" rx="5" fill="#fff" />
      <path d="M45.5 52l9-7M45.5 64l9-7M45.5 76l9-7M45.5 88l9-7" stroke="#e23b4e" strokeWidth="5" />
      <rect x="45" y="30" width="10" height="64" rx="5" fill="none" stroke="#7d0f20" strokeWidth="2.5" />
      <rect x="20" y="8" width="60" height="34" fill="#e23b4e" stroke="#7d0f20" strokeWidth="3" />
      <rect x="32" y="13" width="34" height="6" rx="3" fill="#fff" opacity=".45" />
      {[10, 72].map((x) => <rect key={x} x={x} y="5" width="18" height="40" rx="8" fill="#fff" stroke={INK} strokeWidth="2.5" />)}
    </g>
  );
}

/** 弹窗上沿的积雪。 */
export function ModalSnow() {
  return <SnowCap className="h-[18px] sm:h-[20px]" />;
}

// [左边 %, 大小 px, 下落秒数, 起始延迟]
const FLAKES = [[6, 5, 7, 0], [18, 7, 9, 4], [31, 4, 6, 2], [44, 6, 8, 6], [60, 4, 6.5, 1], [72, 7, 9.5, 5], [84, 5, 7, 3], [94, 6, 8.5, 7]] as const;

/** 舞台布景：彩灯、飘雪、雪地、圣诞树和礼物。全部在金蛋后面。 */
export function StageDecor() {
  return (
    <div className="xmas-only pointer-events-none absolute inset-0" data-testid="festival-xmas" aria-hidden>
      <div className="absolute inset-x-0 top-0 flex justify-center"><LightRow from={6} count={3} className="h-[34px] w-[332px]" /></div>
      <div className="absolute inset-0 overflow-hidden">
        {FLAKES.map(([x, s, dur, delay]) => <i key={x} className="fz-snow absolute -top-2 rounded-full bg-white/80" style={{ left: `${x}%`, width: s, height: s, animationDuration: `${dur}s`, animationDelay: `-${delay}s` }} />)}
      </div>
      <Tree className="absolute bottom-[22px] left-0 h-[96px]" />
      <Tree className="absolute bottom-[34px] right-[2px] h-[70px]" />
      <svg viewBox="0 0 320 50" className="absolute inset-x-0 bottom-0 h-[50px] w-full">
        <path d="M4 40Q14 14 58 18q30-10 60 0 42-8 84 0 32-12 62 0 44-2 52 22-60 12-156 10Q60 52 4 40Z" fill="#a9c9f2" />
        <path d="M6 37Q16 12 58 15q30-10 60 0 42-8 84 0 32-12 62 0 42-2 50 22-58 10-154 9Q62 47 6 37Z" fill="#fff" />
      </svg>
      <Gift className="absolute bottom-[12px] left-[56px] h-[32px] w-[32px]" />
      <Gift className="absolute bottom-[8px] right-[34px] h-[40px] w-[40px]" />
    </div>
  );
}

/** 底座上的积雪（盖住红色台面的上半边）。 */
export function PedestalSnow() {
  return (
    <svg viewBox="0 0 150 34" className="xmas-only pointer-events-none absolute bottom-[10px] left-1/2 h-[34px] w-[150px] -translate-x-1/2" aria-hidden>
      <path d="M1 15C6 4 40 0 75 0s69 4 74 15q-4 8-12 5-6 7-14 3-9 7-19 2-12 6-23 1-12 6-24 0-11 5-19-1-9 4-15-3-9 4-13-1-6 2-9-6Z" fill="#fff" />
      <path d="M22 9q50-10 106 0" fill="none" stroke="#c9dcf5" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
