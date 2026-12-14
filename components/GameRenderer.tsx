"use client";
// Renders a game in the stage: external games embed via iframe; internal
// component games are no longer part of the catalog but stay supported.
import dynamic from "next/dynamic";
const Game2048 = dynamic(() => import("@/components/games/Game2048"), { ssr: false });
const SuperIPLCricket = dynamic(() => import("@/components/games/SuperIPLCricket"), { ssr: false, loading: () => <div className="grid aspect-[3/4] w-full place-items-center text-sm text-white/70">Loading…</div> });
const SuperOverPredictor = dynamic(() => import("@/components/games/SuperOverPredictor"), { ssr: false, loading: () => <div className="grid aspect-[3/4] w-full place-items-center text-sm text-white/70">Loading…</div> });

export default function GameRenderer({ component, iframeUrl, title, onLoad }: { component?: string; iframeUrl?: string; title: string; onLoad?: () => void }) {
  if (component === "super-ipl-cricket") return <SuperIPLCricket />;
  if (component === "super-over-predictor") return <SuperOverPredictor />;
  if (component === "2048") return <Game2048 />;
  return (
    <iframe
      title={title}
      src={iframeUrl}
      onLoad={onLoad}
      className="h-full w-full border-0"
      allow="autoplay; fullscreen; gamepad; accelerometer; gyroscope"
      allowFullScreen
    />
  );
}