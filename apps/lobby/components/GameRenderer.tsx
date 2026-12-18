"use client";
// Renders a game in the stage: external games embed via iframe; internal
// component games are no longer part of the catalog but stay supported.
import dynamic from "next/dynamic";
const Game2048 = dynamic(() => import("@/components/games/Game2048"), { ssr: false });
const SuperSixCricket = dynamic(() => import("@/components/games/SuperSixCricket"), { ssr: false, loading: () => <div className="grid aspect-[3/4] w-full place-items-center text-sm text-white/70">Loading…</div> });
const SuperOverPredictor = dynamic(() => import("@/components/games/SuperOverPredictor"), { ssr: false, loading: () => <div className="grid aspect-[3/4] w-full place-items-center text-sm text-white/70">Loading…</div> });

const SunGameFrame = dynamic(() => import("@/components/SunGameFrame"), { ssr: false });

export default function GameRenderer({ component, iframeUrl, devUrl, sdkGameId, title, onLoad }: { component?: string; iframeUrl?: string; devUrl?: string; sdkGameId?: string; title: string; onLoad?: () => void }) {
  if (component === "super-six-cricket") return <SuperSixCricket />;
  if (component === "super-over-predictor") return <SuperOverPredictor />;
  if (component === "2048") return <Game2048 />;
  // 自研游戏：通过阳光 SDK 和大厅通信
  if (sdkGameId && iframeUrl) return <SunGameFrame gameId={sdkGameId} iframeUrl={iframeUrl} devUrl={devUrl} title={title} onLoad={onLoad} />;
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