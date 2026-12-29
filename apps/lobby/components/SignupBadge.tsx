"use client";
// 过关面板「下一关」下方的注册好礼按钮（用户 2026-12-28 定）：三种样式，都是动态的。
// 只管画，不读任何配置：大厅（GameStage）和运营后台（预览）共用这一个文件，两边看到的一样。
// 尺寸全用 em，跟着外框宽度缩放（容器查询 cqw），所以外框给多宽就画多大。
export type SignupBadgeStyle = "gift" | "neon" | "ticket";
export const SIGNUP_BADGE_STYLES: SignupBadgeStyle[] = ["gift", "neon", "ticket"];

const CSS = `
.sb-box{container-type:inline-size;width:100%}
.sb{position:relative;display:flex;align-items:center;width:100%;height:4.7em;padding:0 1.1em 0 5.6em;box-sizing:border-box;border:0;background:none;text-decoration:none;cursor:pointer;font-size:12px;font-size:3.85cqw;line-height:1;text-align:left;-webkit-tap-highlight-color:transparent;font-family:"Baloo 2",system-ui,sans-serif;animation:sb-in .5s cubic-bezier(.3,1.6,.5,1) both,sb-beat 1.6s ease-in-out .6s infinite}
.sb:active{filter:brightness(.92)}
.sb-bg{position:absolute;inset:0;border-radius:2.35em;overflow:hidden;border:.2em solid #1d2b53}
.sb-halo{position:absolute;inset:-.35em;border-radius:2.7em;animation:sb-halo 1.6s ease-in-out infinite;pointer-events:none}
.sb-shine{position:absolute;top:0;bottom:0;left:0;width:34%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.65),transparent);animation:sb-shine 2.4s ease-in-out infinite}
.sb-text{position:relative;display:flex;min-width:0;flex:1;flex-direction:column;gap:.16em;color:#fff}
.sb-main{font-size:2em;font-weight:800;white-space:nowrap;text-shadow:0 .09em 0 rgba(29,43,83,.75)}
.sb-main.sb-long{font-size:1.75em}.sb-main.sb-xlong{font-size:1.15em}
.sb-sub{display:flex;align-items:center;gap:.3em;font-size:1.45em;font-weight:800;white-space:nowrap;color:#ffe36b;text-shadow:0 .08em 0 rgba(29,43,83,.75)}
.sb-sub.sb-sublong{font-size:1.2em}
.sb-icon{position:absolute;left:.35em;bottom:.35em;width:5.2em;height:5.6em;overflow:visible;pointer-events:none}
.sb-hop{animation:sb-hop 1.6s ease-in-out infinite;transform-origin:50% 100%;transform-box:fill-box}
.sb-lid{animation:sb-lid 1.6s ease-in-out infinite;transform-origin:20% 100%;transform-box:fill-box}
.sb-pop{animation:sb-pop 1.6s ease-out infinite;transform-box:fill-box;transform-origin:center}
.sb-tag{position:absolute;right:1.5em;top:-.55em;padding:.2em .5em;border-radius:.5em;background:#1d2b53;color:#fff;font-size:.95em;font-weight:800;line-height:1;z-index:1}
.sb-star{position:absolute;width:1.3em;height:1.3em;animation:sb-star 1.5s ease-in-out infinite;pointer-events:none}
.sb-gift .sb-bg{background:linear-gradient(180deg,#ff5f7e,#e3173f 55%,#b70a35);box-shadow:inset 0 .16em 0 rgba(255,255,255,.55),inset 0 0 0 .16em #ffc93c}
.sb-gift .sb-halo{background:rgba(255,70,110,.55)}
.sb-neon .sb-bg{background:#1d2b53;border-color:#1d2b53}
.sb-neon .sb-run{position:absolute;left:50%;top:50%;width:110%;aspect-ratio:1;margin:-55% 0 0 -55%;background:conic-gradient(#ffe14d,#ff4d9d,#7b5cff,#2fe0ff,#ffe14d,#ff4d9d,#7b5cff,#2fe0ff,#ffe14d);animation:sb-spin 3s linear infinite}
.sb-neon .sb-core{position:absolute;inset:.3em;border-radius:2em;background:linear-gradient(180deg,#7a3df0,#4a1fb8 60%,#34148c);box-shadow:inset 0 .14em 0 rgba(255,255,255,.4)}
.sb-neon .sb-halo{background:rgba(140,90,255,.6)}
.sb-ticket{animation:sb-in .5s cubic-bezier(.3,1.6,.5,1) both,sb-swing 1.8s ease-in-out .6s infinite}
.sb-ticket .sb-bg{border-radius:.9em;background:repeating-linear-gradient(115deg,rgba(255,255,255,.16) 0 .8em,transparent .8em 1.9em),linear-gradient(180deg,#20c997,#0b9c78 60%,#087a62)}
.sb-ticket .sb-stub{position:absolute;left:5.35em;top:.5em;bottom:.5em;border-left:.18em dashed rgba(255,255,255,.75)}
.sb-ticket .sb-notch{position:absolute;left:4.94em;width:1em;height:.5em;background:#1d2b53}
.sb-ticket .sb-notch-t{top:0;border-radius:0 0 1em 1em}.sb-ticket .sb-notch-b{bottom:0;border-radius:1em 1em 0 0}
.sb-ticket .sb-halo{border-radius:1.3em;background:rgba(255,214,70,.6)}
.sb-ticket .sb-text{padding-left:.4em}
.sb-tap{position:absolute;right:.3em;bottom:-1.1em;width:2.9em;height:2.9em;animation:sb-tap 1.8s ease-in-out infinite;pointer-events:none}
@keyframes sb-in{from{opacity:0;transform:scale(.3)}to{opacity:1;transform:scale(1)}}
@keyframes sb-beat{0%,100%{transform:scale(1)}50%{transform:scale(1.045)}}
@keyframes sb-swing{0%,100%{transform:rotate(-1.6deg) scale(1)}50%{transform:rotate(1.6deg) scale(1.03)}}
@keyframes sb-halo{0%,100%{opacity:.25;transform:scale(.99)}50%{opacity:1;transform:scale(1.02)}}
@keyframes sb-shine{0%,35%{transform:translateX(-120%)}85%,100%{transform:translateX(330%)}}
@keyframes sb-hop{0%,100%{transform:translateY(0) scale(1.05,.95)}20%{transform:translateY(-12%) scale(.97,1.04)}40%{transform:translateY(0) scale(1.04,.96)}55%,85%{transform:none}}
@keyframes sb-lid{0%,10%,60%,100%{transform:none}25%,45%{transform:translateY(-22%) rotate(-16deg)}}
@keyframes sb-pop{0%,14%{opacity:0;transform:translateY(60%) scale(.3)}34%{opacity:1;transform:translateY(-115%) scale(1.05)}48%{opacity:1;transform:translateY(-150%) scale(1)}66%,100%{opacity:0;transform:translateY(-120%) scale(.7)}}
@keyframes sb-star{0%,100%{opacity:0;transform:scale(.2) rotate(0)}50%{opacity:1;transform:scale(1) rotate(50deg)}}
@keyframes sb-spin{to{transform:rotate(1turn)}}
@keyframes sb-tap{0%,55%,100%{transform:translate(18%,18%)}70%{transform:translate(-8%,-8%) scale(.88)}82%{transform:translate(4%,4%)}}
@media (prefers-reduced-motion:reduce){.sb,.sb *{animation:none!important}.sb-pop,.sb-star{opacity:1}}
`;

const INK = "#1d2b53";

/** 太阳金币（站内 Sun 的样子） */
function Coin({ x, y, r, delay }: { x: number; y: number; r: number; delay: string }) {
  return (
    <g className="sb-pop" style={{ animationDelay: delay }}>
      <circle cx={x} cy={y} r={r} fill="#ffc93c" stroke={INK} strokeWidth="3" />
      <circle cx={x} cy={y} r={r * 0.66} fill="#ffe27a" stroke="#d98a10" strokeWidth="1.6" />
      <path d={`M${x + r * 0.28} ${y - r * 0.26}c-${r * 0.5}-${r * 0.24}-${r * 0.62} ${r * 0.24}-${r * 0.24} ${r * 0.3}s${r * 0.2} ${r * 0.56}-${r * 0.36} ${r * 0.28}`} fill="none" stroke="#b86a00" strokeWidth="2.4" strokeLinecap="round" />
    </g>
  );
}

/** 礼盒：盒身、丝带、蝴蝶结，盖子会掀开蹦出金币。box / ribbon 是两组渐变色。 */
function GiftBox({ id, box, ribbon }: { id: string; box: [string, string]; ribbon: [string, string] }) {
  return (
    <svg viewBox="0 0 104 112" className="sb-icon" aria-hidden>
      <defs>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={box[0]} /><stop offset="1" stopColor={box[1]} /></linearGradient>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={ribbon[0]} /><stop offset="1" stopColor={ribbon[1]} /></linearGradient>
      </defs>
      <ellipse cx="52" cy="106" rx="38" ry="5" fill="rgba(10,16,40,.35)" />
      <g className="sb-hop">
        <Coin x={34} y={36} r={11} delay="0s" />
        <Coin x={70} y={32} r={12} delay=".08s" />
        <path d="M17 56h70l-4 43a6 6 0 0 1-6 5H27a6 6 0 0 1-6-5z" fill={`url(#${id}b)`} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
        <path d="M43 57h18l-1 46H44z" fill={`url(#${id}r)`} />
        <path d="M24 62l3 34" stroke="#fff" strokeOpacity=".5" strokeWidth="4" strokeLinecap="round" />
        <path d="M17 56h70l-1 8H18z" fill="rgba(29,43,83,.28)" />
        <g className="sb-lid">
          <path d="M50 38c-6-20-30-23-31-10-1 10 18 12 31 10zM54 38c6-20 30-23 31-10 1 10-18 12-31 10z" fill={`url(#${id}r)`} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
          <path d="M46 34c-6-8-15-10-19-6M58 34c6-8 15-10 19-6" fill="none" stroke="rgba(29,43,83,.35)" strokeWidth="3" strokeLinecap="round" />
          <rect x="10" y="38" width="84" height="20" rx="6" fill={`url(#${id}b)`} stroke={INK} strokeWidth="4" />
          <rect x="42" y="40" width="20" height="16" fill={`url(#${id}r)`} />
          <rect x="44" y="30" width="16" height="12" rx="5" fill={ribbon[0]} stroke={INK} strokeWidth="3.4" />
          <path d="M17 44h18" stroke="#fff" strokeOpacity=".65" strokeWidth="4" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}

function Star({ style }: { style: React.CSSProperties }) {
  return <svg viewBox="0 0 24 24" className="sb-star" style={style} aria-hidden><path d="M12 0c1.2 7 4 10.400 12 12-8 1.600-10.800 5-12 12-1.200-7-4-10.400-12-12 8-1.600 10.800-5 12-12z" fill="#fff6c2" /></svg>;
}

function Hand() {
  return (
    <svg viewBox="0 0 48 48" className="sb-tap" aria-hidden>
      <path d="M15 5c3 0 5 2 6 5l3 9c5-3 8-1 9 1 4-2 7 0 8 3 4 0 5 3 5 6 0 9-5 16-14 16-8 0-11-3-15-10l-7-11c-2-4 3-7 6-4l3 4-7-13c-1-3 0-6 3-6z" transform="translate(-2 0)" fill="#fff" stroke={INK} strokeWidth="3.200" strokeLinejoin="round" />
      <path d="M23 20l2 6M32 21l1 5" stroke={INK} strokeWidth="2.400" strokeLinecap="round" />
    </svg>
  );
}

const BOX: Record<SignupBadgeStyle, { box: [string, string]; ribbon: [string, string] }> = {
  gift: { box: ["#ffe27a", "#ff9f1c"], ribbon: ["#ff7b9c", "#d3123f"] },
  neon: { box: ["#ff7ac0", "#e0277f"], ribbon: ["#fff0a0", "#ffb21c"] },
  ticket: { box: ["#ff6b6b", "#d3123f"], ribbon: ["#fff0a0", "#ffb21c"] },
};

/**
 * 第二行小字：{sun} 换成注册真正会送的 Sun。跳外部网址时我们发不了 Sun，没有注册奖励时也没得发，
 * 这两种情况带 {sun} 的那行不显示，免得玩家被骗。
 */
export function badgeSub(sub: string, amount: number, link: string): string {
  if (!sub.includes("{sun}")) return sub;
  return link || amount <= 0 ? "" : sub.split("{sun}").join(amount.toLocaleString("en-IN"));
}

export default function SignupBadge({ look, text, sub, href, tag, onClick }: { look: SignupBadgeStyle; text: string; /** 第二行，空 = 不显示 */ sub: string; /** 填了就是链接，新窗口打开 */ href?: string; /** 右上角的小标（商家广告写 Ad） */ tag?: string; onClick: () => void }) {
  const size = [...text].length;
  const Tag: React.ElementType = href ? "a" : "button";
  return (
    <div className="sb-box">
      <style>{CSS}</style>
      <Tag {...(href ? { href, target: "_blank", rel: "noopener noreferrer sponsored" } : { type: "button" as const })} className={`sb sb-${look}`} onClick={onClick} data-testid="signup-badge" data-look={look}>
        <span className="sb-halo" />
        <span className="sb-bg">
          {look === "neon" && <><span className="sb-run" /><span className="sb-core" /></>}
          {look === "ticket" && <><span className="sb-stub" /><span className="sb-notch sb-notch-t" /><span className="sb-notch sb-notch-b" /></>}
          <span className="sb-shine" />
        </span>
        <GiftBox id={`sb-${look}`} {...BOX[look]} />
        <span className="sb-text">
          <span className={`sb-main ${size > 27 ? "sb-xlong" : size > 20 ? "sb-long" : ""}`}>{text}</span>
          {sub && <span className={`sb-sub ${[...sub].length > 24 ? "sb-sublong" : ""}`}>{sub}</span>}
        </span>
        {tag && <span className="sb-tag">{tag}</span>}
        <Star style={{ right: "2.2em", top: "-.35em" }} />
        <Star style={{ left: "4.9em", top: ".1em", animationDelay: ".5s" }} />
        <Star style={{ right: "7em", bottom: "-.3em", animationDelay: ".95s" }} />
        {look === "ticket" && <Hand />}
      </Tag>
    </div>
  );
}
