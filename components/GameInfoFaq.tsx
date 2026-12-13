"use client";
// Info grid + collapsible FAQ under the game stage.
import { useState } from "react";
import type { GameDefinition } from "@/data/games";

const FAQS = (title: string) => [
  { q: "Is the game free to play?", a: `Yes. ${title} runs free in your browser on KHELO24 — no download, no install. Optional Sun-value items are the only purchases, and Sun is a virtual currency.` },
  { q: "Which devices and platforms are supported?", a: "Any modern browser: Android phones and tablets, iPhone Safari, and desktop Chrome/Edge/Firefox. Low-end phones are fine — the game is optimised for 4G networks." },
  { q: "How do I control the game?", a: "On phones use touch taps and swipes; on desktop use the mouse or keyboard. Every mode shows an on-screen guide for the first round." },
  { q: "Portrait or landscape?", a: "Both work. The stage auto-fits your screen orientation, and the Full Screen button gives you a distraction-free view." },
  { q: "How does the Sun reward work?", a: "Keep the tab open and playing — every 5 minutes of active play adds Sun to your wallet automatically. Top up to earn +15 Sun per 5-minute streak." },
];

export default function GameInfoFaq({ game }: { game: GameDefinition }) {
  const [open, setOpen] = useState<number | null>(null);
  const rows = [
    { icon: "📱", label: "Platforms", value: "Mobile · Tablet · Desktop" },
    { icon: "🎮", label: "Controls", value: "Touch · Mouse · Keyboard" },
    { icon: "🔄", label: "Orientation", value: game.orientation === "landscape" ? "Landscape recommended" : "Portrait recommended" },
    { icon: "💸", label: "Price", value: game.compliance || "Free · Virtual Sun only" },
  ];
  return (
    <section className="mt-5 grid gap-5 lg:grid-cols-2">
      <div className="rounded-2xl border border-[#29233a] bg-[#17131f] p-5">
        <h2 className="text-sm font-black uppercase tracking-widest text-[#8f83a8]">Game info</h2>
        <ul className="mt-3 space-y-3">
          {rows.map((r) => (
            <li key={r.label} className="flex items-center gap-3 rounded-xl bg-[#0f0b15] px-4 py-3">
              <span className="text-xl">{r.icon}</span>
              <span className="min-w-0"><span className="block text-[10px] font-bold uppercase tracking-widest text-[#756b88]">{r.label}</span><span className="block truncate text-sm font-bold text-white">{r.value}</span></span>
            </li>
          ))}
        </ul>
        <h3 className="mt-5 text-sm font-black uppercase tracking-widest text-[#8f83a8]">About</h3>
        <p className="mt-2 text-sm leading-6 text-[#aaa0bf]">{game.description} {game.title} is tuned for quick sessions on Indian mobile networks — jump in for two minutes or two hours, and challenge friends over WhatsApp anytime.</p>
      </div>
      <div className="rounded-2xl border border-[#29233a] bg-[#17131f] p-5">
        <h2 className="text-sm font-black uppercase tracking-widest text-[#8f83a8]">FAQ</h2>
        <div className="mt-3 divide-y divide-[#29233a]">
          {FAQS(game.title).map((f, i) => (
            <div key={f.q}>
              <button onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} className="flex w-full items-center justify-between gap-3 py-3.5 text-left">
                <span className="text-sm font-black text-white">{f.q}</span>
                <span className={`shrink-0 text-[#e755a7] transition-transform ${open === i ? "rotate-45" : ""}`}>✚</span>
              </button>
              {open === i && <p className="pb-4 text-xs leading-6 text-[#aaa0bf]">{f.a}</p>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
