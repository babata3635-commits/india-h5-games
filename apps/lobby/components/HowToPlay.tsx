"use client";
// 首次游戏指引：第一次打开某款自研游戏时盖在游戏画面上，3 步讲清怎么玩。
// 看过的游戏记在 localStorage（整台设备共用，不分账号），之后可从舞台顶部 "How to play" 再打开。
import { useEffect, useState } from "react";
import type { GameDefinition } from "@/data/games";
import { HOWTO, HOWTO_TEXT, type Gesture } from "@/data/howto";
import { useI18n } from "@/lib/i18n";
import { SunMark } from "@/components/SunMark";
import { useBackClose } from "@/lib/back-close";
import { scopedKey } from "@/lib/save-scope";

// 竞猜游戏的 18+ 确认：游戏里自己有一道（games/_kit/src/wager.ts 的 ageGate）。第一次进来时两道连着弹太烦，
// 所以把那三句话并进这张玩法说明，玩家点「我已满 18 岁」时写下这个键，游戏看到就不再弹自己的那道。
const WAGER_AGE = 18;
const wagerOk = (key: string) => { try { return Number(JSON.parse(localStorage.getItem(scopedKey(key)) || "0")) >= WAGER_AGE; } catch { return false; } };
const needWagerGate = () => !wagerOk("khelo:wager-ok") && !wagerOk("khelo:wager-ok-lobby");

const SEEN_KEY = "k24_howto_seen";

function readSeen(): string[] {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"); } catch { return []; }
}
export function hasSeenHowTo(slug: string) { return readSeen().includes(slug); }
export function markHowToSeen(slug: string) {
  const seen = readSeen();
  if (!seen.includes(slug)) { try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, slug])); } catch { /* private mode */ } }
}
export const hasHowTo = (slug: string) => Boolean(HOWTO[slug]);

function GestureIcon({ gesture, icon, accent }: { gesture: Gesture; icon: string; accent: string }) {
  return (
    <div className="relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl border" style={{ borderColor: `${accent}66`, background: `radial-gradient(circle at 50% 35%, ${accent}40, #172a55 75%)` }}>
      {gesture === "sun" ? <span className="text-2xl text-[#ffc93c]"><SunMark /></span> : <span className="text-2xl leading-none">{icon}</span>}
      {gesture === "tap" && <span className="k24-ht-tap pointer-events-none absolute -bottom-1 -right-1 text-lg">👆</span>}
      {gesture === "swipe" && <span className="k24-ht-swipe pointer-events-none absolute -bottom-1 -right-1 text-lg">👆</span>}
      {gesture === "drag" && <span className="k24-ht-drag pointer-events-none absolute -bottom-1 -right-1 text-lg">✊</span>}
    </div>
  );
}

export default function HowToPlay({ game, onClose }: { game: GameDefinition; onClose: () => void }) {
  useBackClose(true, onClose);
  const { lang } = useI18n();
  const howto = HOWTO[game.slug];
  const L = lang === "hi" ? "hi" : "en";
  const tx = HOWTO_TEXT[L];
  const title = L === "hi" ? game.hindiTitle : game.title;
  // 打开时定下来：这次要不要顺带做 18+ 确认（确认过的账号、从 "?" 再打开的都不用）
  const [gate] = useState(() => Boolean(howto?.wager) && needWagerGate());
  const confirm = () => {
    if (gate) { try { localStorage.setItem(scopedKey("khelo:wager-ok-lobby"), JSON.stringify(WAGER_AGE)); } catch { /* 无痕模式：游戏里那道照常弹 */ } }
    onClose();
  };

  useEffect(() => {
    // 要做 18+ 确认时回车不算数，必须点按钮
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" || (e.key === "Enter" && !gate)) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, gate]);

  if (!howto) return null;
  const cover = game.exclusive ? `/covers/${game.slug}.webp` : game.thumb;

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="k24-howto-title" className="k24-ht-in absolute inset-0 z-20 flex flex-col overflow-y-auto overscroll-contain" style={{ background: `linear-gradient(180deg, rgba(10,18,44,.55) 0%, rgba(10,18,44,.94) 34%, #0b1430 100%), url("${cover}") center top/cover` }}>
      <style>{`
@keyframes k24htIn{from{opacity:0;transform:scale(1.03)}to{opacity:1;transform:none}}
.k24-ht-in{animation:k24htIn .28s ease-out}
@keyframes k24htStep{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.k24-ht-step{animation:k24htStep .4s ease-out both}
@keyframes k24htTap{0%,100%{transform:translate(0,0) scale(1)}45%{transform:translate(-3px,-3px) scale(.82)}}
.k24-ht-tap{animation:k24htTap 1.1s ease-in-out infinite}
@keyframes k24htSwipe{0%{transform:translate(0,6px);opacity:0}25%{opacity:1}75%{opacity:1}100%{transform:translate(0,-14px);opacity:0}}
.k24-ht-swipe{animation:k24htSwipe 1.3s ease-in-out infinite}
@keyframes k24htDrag{0%{transform:translate(-14px,0);opacity:0}20%{opacity:1}80%{opacity:1}100%{transform:translate(4px,-6px);opacity:0}}
.k24-ht-drag{animation:k24htDrag 1.5s ease-in-out infinite}
@keyframes k24htPulse{0%,100%{box-shadow:0 0 0 0 rgba(255,201,60,.55)}50%{box-shadow:0 0 0 10px rgba(255,201,60,0)}}
.k24-ht-cta{animation:k24htPulse 1.8s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.k24-ht-in,.k24-ht-step,.k24-ht-tap,.k24-ht-swipe,.k24-ht-drag,.k24-ht-cta{animation:none}}
`}</style>
      <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-black/50 text-lg font-black text-white/80 backdrop-blur hover:text-white">✕</button>

      <div className="mt-auto px-4 pb-5 pt-16 sm:px-6">
        <div className="text-center">
          <div className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest" style={{ background: `${game.accent}33`, color: game.accent }}>{game.emoji} {tx.title}</div>
          <h2 id="k24-howto-title" className="mt-2 text-2xl font-black tracking-[-.03em] text-white drop-shadow">{title}</h2>
        </div>

        <ol className="mt-4 space-y-2.5">
          {howto.steps.map((s, i) => (
            <li key={i} className="k24-ht-step flex items-center gap-3 rounded-2xl border border-white/10 bg-[#172a55]/85 p-2.5 backdrop-blur" style={{ animationDelay: `${120 + i * 130}ms` }}>
              <GestureIcon gesture={s.gesture} icon={s.icon} accent={game.accent} />
              <div className="min-w-0">
                <div className="text-[10px] font-black uppercase tracking-widest" style={{ color: game.accent }}>{tx.step} {i + 1}</div>
                <p className="text-[13px] font-bold leading-snug text-white">{s[L]}</p>
              </div>
            </li>
          ))}
        </ol>

        {gate ? (
          <ul data-testid="howto-gate" className="mt-3 space-y-1 rounded-2xl border border-[#ffc93c]/35 bg-[#3a2408]/40 p-3 text-[12px] font-bold leading-snug text-[#ffe9b0]">
            {tx.gate.map((line) => <li key={line} className="flex gap-2"><span aria-hidden className="text-[#ffc93c]">•</span><span>{line}</span></li>)}
          </ul>
        ) : (
          <p className="mt-3 text-center text-[11px] font-bold leading-snug text-[#c2cce2]">{howto.wager ? tx.wagerNote : tx.sunNote}</p>
        )}

        <button data-testid="howto-play" onClick={confirm} className="k24-ht-cta k24-candy mt-4 w-full py-3 text-lg active:scale-[.98]">{gate ? tx.gateOk : tx.play}</button>
      </div>
    </div>
  );
}

export function HowToButton({ onClick }: { onClick: () => void }) {
  const { lang } = useI18n();
  return (
    <button onClick={onClick} className="shrink-0 whitespace-nowrap rounded-full bg-[#1e3160] px-3.5 py-2 text-xs font-black text-[#ffc93c] transition-colors hover:bg-[#243a6e]" aria-label={HOWTO_TEXT[lang === "hi" ? "hi" : "en"].reopen}>
      ?<span className="ml-1 hidden sm:inline">{HOWTO_TEXT[lang === "hi" ? "hi" : "en"].reopen}</span>
    </button>
  );
}
