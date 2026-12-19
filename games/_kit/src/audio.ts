import type Phaser from 'phaser';
import { loadJSON, saveJSON } from './storage';

/** 全部声音（音效+音乐）静音。大厅、游戏模板、各游戏共用。 */
const MUTE_KEY = 'khelo:muted';
/** 只关背景音乐、保留音效。大厅页头的音乐开关也写这个键。 */
const MUSIC_OFF_KEY = 'khelo:music-off';
/** 背景音乐的资源 key：assets/audio/music.{ogg,mp3}。不随加载页一起下载，进游戏后在后台加载。 */
const MUSIC = 'music';

/** 把 import.meta.glob 得到的 {路径: url} 按文件名合并成 {key: [ogg, mp3]}。 */
export function audioSources(urls: Record<string, string>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [path, url] of Object.entries(urls)) {
    const file = path.split('/').pop()!;
    const key = file.replace(/\.(ogg|mp3)$/, '');
    (out[key] ??= []).push(url);
  }
  // ogg 在前（体积小），Safari 不支持时自动用 mp3
  for (const list of Object.values(out)) list.sort((a) => (a.includes('.ogg') ? -1 : 1));
  return out;
}

const commonUrls = import.meta.glob<string>('../../../content/art/audio/*.{ogg,mp3}', {
  eager: true,
  query: '?url',
  import: 'default',
});

export function queueAudio(scene: Phaser.Scene, urls: Record<string, string>) {
  for (const [key, list] of Object.entries(audioSources(urls))) {
    // 背景音乐 200–300 KB，放到后台加载，不拖慢加载页
    if (key === MUSIC) Sfx.musicSources = list;
    else scene.load.audio(key, list);
  }
}

export function queueCommonAudio(scene: Phaser.Scene) {
  queueAudio(scene, commonUrls);
}

class SfxPlayer {
  private game: Phaser.Game | null = null;
  muted = loadJSON<boolean>(MUTE_KEY, false);
  musicOff = loadJSON<boolean>(MUSIC_OFF_KEY, false);
  /** 背景音乐文件（ogg 在前）。由 queueAudio 填入。 */
  musicSources: string[] = [];
  private musicKey = MUSIC;
  private musicVolume = 0.35;
  private wantMusic = false;
  private loading: Promise<boolean> | null = null;

  attach(game: Phaser.Game) {
    this.game = game;
    game.sound.mute = this.muted;
  }

  play(key: string, opts: { volume?: number; rate?: number; detune?: number } = {}) {
    const g = this.game;
    if (!g || this.muted || !g.cache.audio.exists(key)) return;
    try {
      g.sound.play(key, { volume: 0.8, ...opts });
    } catch {
      /* 音频解锁前的调用直接忽略 */
    }
  }

  /**
   * 循环播放背景音乐（资源 key 默认 'music'，即 assets/audio/music.{ogg,mp3}）。
   * 文件在后台下载解码；静音或关了音乐时不播放，打开后自动接上。浏览器音频未解锁时等解锁后再开始。
   */
  music(key = MUSIC, volume = 0.35) {
    this.musicKey = key;
    this.musicVolume = volume;
    this.wantMusic = true;
    this.syncMusic();
  }

  private syncMusic() {
    const g = this.game;
    if (!g) return;
    const key = this.musicKey;
    const cur = g.sound.get(key);
    if (!this.wantMusic || this.musicOff) {
      if (cur?.isPlaying) cur.stop();
      return;
    }
    if (cur?.isPlaying) return;
    if (!g.cache.audio.exists(key)) {
      void this.loadMusic(g, key).then((ok) => ok && this.syncMusic());
      return;
    }
    const start = () => {
      if (this.musicOff || !this.wantMusic) return;
      try {
        const m = g.sound.get(key) ?? g.sound.add(key, { loop: true, volume: this.musicVolume });
        if (!m.isPlaying) m.play();
      } catch {
        /* 忽略 */
      }
    };
    if (g.sound.locked) g.sound.once('unlocked', start);
    else start();
  }

  private loadMusic(g: Phaser.Game, key: string): Promise<boolean> {
    if (this.loading) return this.loading;
    const ctx = (g.sound as Phaser.Sound.WebAudioSoundManager).context as AudioContext | undefined;
    if (!ctx || !this.musicSources.length) return Promise.resolve(false);
    const probe = new Audio();
    const url =
      this.musicSources.find((u) =>
        u.includes('.ogg')
          ? probe.canPlayType('audio/ogg; codecs="vorbis"')
          : probe.canPlayType('audio/mpeg'),
      ) ?? this.musicSources[this.musicSources.length - 1]!;
    this.loading = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((buf) => new Promise<AudioBuffer>((ok, bad) => void ctx.decodeAudioData(buf, ok, bad)))
      .then((audio) => {
        if (!g.cache.audio.exists(key)) g.cache.audio.add(key, audio);
        return true;
      })
      .catch(() => false); // 网络失败：没有背景音乐，游戏照常
    return this.loading;
  }

  /** 全部声音开关。返回切换后是否静音。 */
  toggleMute() {
    this.muted = !this.muted;
    saveJSON(MUTE_KEY, this.muted);
    if (this.game) this.game.sound.mute = this.muted;
    return this.muted;
  }

  /** 背景音乐开关（音效不受影响）。返回切换后音乐是否关闭。 */
  toggleMusic() {
    this.musicOff = !this.musicOff;
    saveJSON(MUSIC_OFF_KEY, this.musicOff);
    this.syncMusic();
    return this.musicOff;
  }

  /** 测试用：背景音乐是否在播放。 */
  get musicPlaying() {
    return !!this.game?.sound.get(this.musicKey)?.isPlaying;
  }
}

export const Sfx = new SfxPlayer();

export function vibrate(ms: number | number[]) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* 忽略 */
  }
}
