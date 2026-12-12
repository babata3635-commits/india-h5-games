"use client";
export default function FullscreenButton(){return <button onClick={()=>document.documentElement.requestFullscreen?.()} className="rounded-full bg-[var(--ink)] px-4 py-2 text-xs font-bold text-white">Full screen ⛶</button>}
