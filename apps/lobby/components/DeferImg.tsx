"use client";
// 游戏页上不急的图片（游戏下面"更多游戏"的小封面等）：等游戏加载完再下载，不和游戏抢网速。
// 以前这些图一进页面就下（约 700KB），4G 较差时会把游戏本身的加载拖慢好几秒。
import { useEffect, useState, type ImgHTMLAttributes } from "react";

/** GameStage 在游戏加载完时发这个事件 */
const GAME_LOADED_EVENT = "k24:game-loaded";
// 记住"已经加载完"：退出全屏时才出现的广告和小封面赶不上那次事件，以前要空等 8 秒
let gameLoaded = false;
/** 游戏加载完时调用；返回的函数在离开这一款时调用 */
export function markGameLoaded(): () => void {
  gameLoaded = true;
  window.dispatchEvent(new Event(GAME_LOADED_EVENT));
  return () => { gameLoaded = false; };
}
/** 等不到（游戏加载失败、页面上没有游戏）也照样显示 */
const MAX_WAIT_MS = 8000;

export function useAfterGameLoad(): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const show = () => setOk(true);
    if (gameLoaded) { show(); return; }
    window.addEventListener(GAME_LOADED_EVENT, show);
    const timer = window.setTimeout(show, MAX_WAIT_MS);
    return () => { window.removeEventListener(GAME_LOADED_EVENT, show); window.clearTimeout(timer); };
  }, []);
  return ok;
}

export default function DeferImg({ src, alt = "", ...rest }: ImgHTMLAttributes<HTMLImageElement>) {
  const ok = useAfterGameLoad();
  return <img {...rest} alt={alt} src={ok ? src : undefined} />;
}
