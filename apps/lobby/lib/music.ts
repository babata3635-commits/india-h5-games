"use client";
// 大厅背景音乐。文件由 collect-games 从 content/art/music 拷到 public/audio（内容组提供）。
// 开关和 games/_kit、游戏模板共用 localStorage：
//   khelo:muted      全部声音关（游戏里的喇叭按钮）
//   khelo:music-off  只关背景音乐（大厅页头的音乐按钮、游戏里的音符按钮）
// 大厅只有音乐没有音效，所以页头只放音乐开关；两个键任一为 true 大厅都不放音乐。
import { useEffect, useState } from "react";

export const MUTE_KEY = "khelo:muted";
export const MUSIC_OFF_KEY = "khelo:music-off";
const EVT = "k24:mute";
const VOLUME = 0.3;

function flag(key: string): boolean {
  try { return JSON.parse(localStorage.getItem(key) || "false") === true; } catch { return false; }
}

function save(key: string, v: boolean) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* 无痕模式 */ }
}

/** 大厅音乐是否关闭（关了音乐或全部静音）。 */
export function isMusicOff(): boolean {
  return flag(MUSIC_OFF_KEY) || flag(MUTE_KEY);
}

/** 打开时把"全部静音"也一起解除，否则用户点了开却还是没声音。 */
export function setMusicOn(on: boolean) {
  save(MUSIC_OFF_KEY, !on);
  if (on) save(MUTE_KEY, false);
  window.dispatchEvent(new Event(EVT));
}

export function useMusicOff(): boolean {
  const [m, setM] = useState(false);
  useEffect(() => {
    const sync = () => setM(isMusicOff());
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
  const on = wanted && unlocked && !broken && !isMusicOff() && !document.hidden;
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
