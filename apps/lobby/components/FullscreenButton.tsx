"use client";
// High-contrast fullscreen button: dark base + amber highlight, readable on any background.
export default function FullscreenButton() {
  return <button onClick={() => document.getElementById("k24-stage")?.requestFullscreen?.()} className="rounded-full bg-[#142250] px-4 py-2 text-xs font-black text-[#ffc93c] ring-1 ring-[#ffc93c]/50 transition-colors hover:bg-[#2a1d12]">Full screen ⛶</button>;
}
