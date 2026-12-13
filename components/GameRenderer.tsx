"use client";
import dynamic from "next/dynamic";
import Game2048 from "@/components/games/Game2048";
const SuperIPLCricket = dynamic(()=>import("@/components/games/SuperIPLCricket"),{ssr:false,loading:()=> <div className="grid aspect-[3/4] w-full place-items-center text-sm text-white/70">Loading cricket game…</div>});
const SuperOverPredictor = dynamic(()=>import("@/components/games/SuperOverPredictor"),{ssr:false,loading:()=> <div className="grid aspect-[3/4] w-full place-items-center text-sm text-white/70">Loading predictor…</div>});
export default function GameRenderer({component,iframeUrl,title,onLoad}:{component?:string;iframeUrl?:string;title:string;onLoad?:()=>void}){
  if(component==="super-ipl-cricket")return <SuperIPLCricket/>;
  if(component==="super-over-predictor")return <SuperOverPredictor/>;
  if(component==="2048")return <Game2048/>;
  return <iframe title={title} src={iframeUrl} onLoad={onLoad} className="h-full w-full border-0" allowFullScreen/>;
}