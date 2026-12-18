"use client";
// 大厅背景音乐。文件由 collect-games 从 content/art/music 拷到 public/audio（内容组提供）。
// 静音开关和 games/_kit、游戏模板共用同一个 localStorage 键，大厅里静音后进游戏也是静音。
import { useEffect, useState } from "react";

export const MUTE_KEY = "khelo:muted";
const EVT = "k24:mute";
const VOLUME = 0.3;

export function isMuted(): boolean {
  try { return JSON.parse(localStorage.getItem(MUTE_KEY) || "false") === true; } catch { return false; }
}

export function setMuted(m: boolean) {
  try { localStorage.setItem(MUTE_KEY, JSON.stringify(m)); } catch { /* 无痕模式 */ }
  window.dispatchEvent(new Event(EVT));
}

export function useMuted(): boolean {
  const [m, setM] = useState(false);
  useEffect(() => {
    const sync = () => setM(isMuted());
    sync();
    window.addEventListener(EVT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(EVT, sync); window.removeEventListener("storage", sync); };
  }, []);
  return m;
}

let audio: HTMLAudioElement | null = null;
let unlocked = false; // 浏览器要求用户先点一下才能出声
let wanted = false; // 当前页面是否应该有音乐（游戏页没有，游戏自己放）
let broken = false; // 文件不存在或解码失败：不再重试

function el(): HTMLAudioElement {
  if (audio) return audio;
  audio = new Audio();
  audio.loop = true;
  audio.preload = "none";
  audio.volume = VOLUME;
  audio.src = audio.canPlayType('audio/ogg; codecs="vorbis"') ? "/audio/lobby.ogg" : "/audio/lobby.mp3";
  audio.addEventListener("error", () => { broken = true; });
  return audio;
}

function apply() {
  const on = wanted && unlocked && !broken && !isMuted() && !document.hidden;
  if (!on) { audio?.pause(); return; }
  void el().play().catch(() => { /* 还没解锁或文件缺失 */ });
}

/** 在根组件里调用一次。active=false 时（游戏页）暂停。 */
export function useLobbyMusic(active: boolean) {
  useEffect(() => { wanted = active; apply(); }, [active]);
  useEffect(() => {
    const unlock = () => { unlocked = true; apply(); };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    window.addEventListener(EVT, apply);
    window.addEventListener("storage", apply);
    document.addEventListener("visibilitychange", apply);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener(EVT, apply);
      window.removeEventListener("storage", apply);
      document.removeEventListener("visibilitychange", apply);
      wanted = false;
      apply();
    };
  }, []);
}

/** 测试用：音乐是否正在播放。 */
export function musicPlaying(): boolean {
  return !!audio && !audio.paused;
}
