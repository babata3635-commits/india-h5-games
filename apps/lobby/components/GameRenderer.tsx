"use client";
// Renders a game in the stage: external games embed via iframe; internal
// component games are no longer part of the catalog but stay supported.
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { PanelCornerPayload, PlayStep, ProgressPayload, SpendPrompt } from "@khelo/sun-sdk";
const Game2048 = dynamic(() => import("@/components/games/Game2048"), { ssr: false });
const SuperSixCricket = dynamic(() => import("@/components/games/SuperSixCricket"), { ssr: false, loading: () => <div className="grid aspect-[3/4] w-full place-items-center text-sm text-white/70">Loading…</div> });
const SuperOverPredictor = dynamic(() => import("@/components/games/SuperOverPredictor"), { ssr: false, loading: () => <div className="grid aspect-[3/4] w-full place-items-center text-sm text-white/70">Loading…</div> });

// 直接打包、服务端也渲染：iframe 标签和抢跑脚本要在页面 HTML 里（见 lib/game-frame.ts），不能等这块代码另外下载
import SunGameFrame from "@/components/SunGameFrame";

type Props = { component?: string; iframeUrl?: string; devUrl?: string; sdkGameId?: string; title: string; onLoad?: () => void; onProgress?: (p: ProgressPayload) => void; onGameOver?: (p: ProgressPayload) => void; onStep?: (step: PlayStep) => void; onOutOfSun?: (prompt: SpendPrompt | null) => Promise<boolean> | null; onBeforeSpend?: (prompt: SpendPrompt) => Promise<boolean> | null; onOpenGames?: () => void; onPanelCorner?: (p: PanelCornerPayload | null) => void; onPlayStart?: () => void; paused?: boolean };

export default function GameRenderer({ component, iframeUrl, devUrl, sdkGameId, title, onLoad, onProgress, onGameOver, onStep, onOutOfSun, onBeforeSpend, onOpenGames, onPanelCorner, onPlayStart, paused }: Props) {
  if (component === "super-six-cricket") return <SuperSixCricket />;
  if (component === "super-over-predictor") return <SuperOverPredictor />;
  if (component === "2048") return <Game2048 />;
  // 自研游戏：通过阳光 SDK 和大厅通信
  if (sdkGameId && iframeUrl) return <SunGameFrame gameId={sdkGameId} iframeUrl={iframeUrl} devUrl={devUrl} title={title} onLoad={onLoad} onProgress={onProgress} onGameOver={onGameOver} onStep={onStep} onOutOfSun={onOutOfSun} onBeforeSpend={onBeforeSpend} onOpenGames={onOpenGames} onPanelCorner={onPanelCorner} onPlayStart={onPlayStart} paused={paused} />;
  return <ExternalFrame title={title} src={iframeUrl} onLoad={onLoad} />;
}

/** 外部游戏的 iframe。地址在页面跑起来之后才设置：服务端渲染时就带上地址的话，
 *  游戏加载得比 React 接管页面还快时 onLoad 会丢，加载遮罩一直不消失，试玩计时也不开始。 */
function ExternalFrame({ title, src, onLoad }: { title: string; src?: string; onLoad?: () => void }) {
  const [url, setUrl] = useState<string | undefined>(undefined);
  useEffect(() => setUrl(src), [src]);
  return (
    <iframe
      title={title}
      src={url}
      onLoad={() => { if (url) onLoad?.(); }}
      className="h-full w-full border-0"
      allow="autoplay; fullscreen; gamepad; accelerometer; gyroscope"
      allowFullScreen
    />
  );
}