import type Phaser from 'phaser';
import { SunSDK } from '@khelo/sun-sdk';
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

/**
 * 声音都不放进加载条，免得玩家多等：
 * - 音效（每款 20 到 60 个小文件）：菜单一出来就在后台下载（loadSfxInBackground），通常一两秒内到齐，
 *   没到的音效这一下不响（Sfx.play 会跳过），不影响玩。
 * - 背景音乐（约 200KB 一首，music 和 music_<场景>）：要放的时候才下载。
 */
const isMusic = (key: string) => key === MUSIC || key.startsWith('music_');
const deferred: Record<string, string[]> = {};
const sfxLater: Record<string, string[]> = {};

export function queueAudio(_scene: Phaser.Scene, urls: Record<string, string>) {
  for (const [key, list] of Object.entries(audioSources(urls))) {
    if (isMusic(key)) deferred[key] = list;
    else sfxLater[key] = list;
  }
}

const BG_LOADER = 'KitBackgroundLoader';
/** 常驻的空场景，用来在后台下载（普通场景的加载器在切场景时会被清掉）。 */
function backgroundScene(game: Phaser.Game, ready: (scene: Phaser.Scene) => void) {
  const scene = game.scene.getScene(BG_LOADER) ?? game.scene.add(BG_LOADER, {}, true);
  if (!scene) return;
  if (scene.sys.isActive()) ready(scene);
  else scene.events.once('create', () => ready(scene));
}

/** 加载场景结束时调：在后台把音效下完。 */
export function loadSfxInBackground(game: Phaser.Game) {
  backgroundScene(game, (scene) => {
    let any = false;
    for (const [key, urls] of Object.entries(sfxLater)) {
      delete sfxLater[key];
      if (scene.cache.audio.exists(key)) continue;
      scene.load.audio(key, urls);
      any = true;
    }
    if (any && !scene.load.isLoading()) scene.load.start();
  });
}

/** 某个音效下载好了没有。要自己 sound.add() 的地方（循环的引擎声）先问一下，没好就晚点再建。 */
export function sfxReady(game: Phaser.Game, key: string) {
  return game.cache.audio.exists(key);
}

function fetchAudio(game: Phaser.Game, key: string, urls: string[], done: () => void) {
  backgroundScene(game, (scene) => {
    if (scene.cache.audio.exists(key)) return done();
    scene.load.audio(key, urls);
    scene.load.once(`filecomplete-audio-${key}`, done);
    if (!scene.load.isLoading()) scene.load.start();
  });
}

export function queueCommonAudio(scene: Phaser.Scene) {
  queueAudio(scene, commonUrls);
}

class SfxPlayer {
  private game: Phaser.Game | null = null;
  private fetching = new Set<string>();
  muted = loadJSON<boolean>(MUTE_KEY, false);
  musicOff = loadJSON<boolean>(MUSIC_OFF_KEY, false);
  private musicKey = MUSIC;
  private musicVolume = 0.35;
  private wantMusic = false;

  /** 大厅在放带声音的视频（看广告换道具）：先整体静音，回来再恢复 */
  private hushed = false;

  attach(game: Phaser.Game) {
    this.game = game;
    game.sound.mute = this.muted;
    SunSDK.onPause(({ quiet }) => {
      if (!quiet) return;
      this.hushed = true;
      game.sound.mute = true;
    });
    SunSDK.onResume(() => {
      if (!this.hushed) return;
      this.hushed = false;
      game.sound.mute = this.muted;
    });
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
    // 换曲：先停掉上一首（同一首不打断）
    if (key !== this.musicKey) this.game?.sound.get(this.musicKey)?.stop();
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
      // 还没下载：后台下完再回来播
      const urls = deferred[key];
      if (!urls || this.fetching.has(key)) return;
      this.fetching.add(key);
      fetchAudio(g, key, urls, () => this.syncMusic());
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
