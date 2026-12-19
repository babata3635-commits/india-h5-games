import type Phaser from 'phaser';
import { loadJSON, saveJSON } from './storage';

const MUTE_KEY = 'khelo:muted';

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

/** 体积大又不影响开局的音频（背景音乐约 200KB）：不放进加载条，进菜单后在后台下载。 */
const DEFERRED_KEYS = new Set(['music']);
const deferred: Record<string, string[]> = {};

export function queueAudio(scene: Phaser.Scene, urls: Record<string, string>) {
  for (const [key, list] of Object.entries(audioSources(urls))) {
    if (DEFERRED_KEYS.has(key)) deferred[key] = list;
    else scene.load.audio(key, list);
  }
}

/** 用一个常驻的空场景在后台下载延后的音频（普通场景的加载器在切场景时会被清掉）。 */
function fetchAudio(game: Phaser.Game, key: string, urls: string[], done: () => void) {
  const KEY = 'KitBackgroundLoader';
  const scene = game.scene.getScene(KEY) ?? game.scene.add(KEY, {}, true);
  if (!scene) return;
  const go = () => {
    if (scene.cache.audio.exists(key)) return done();
    scene.load.audio(key, urls);
    scene.load.once(`filecomplete-audio-${key}`, done);
    if (!scene.load.isLoading()) scene.load.start();
  };
  if (scene.sys.isActive()) go();
  else scene.events.once('create', go);
}

export function queueCommonAudio(scene: Phaser.Scene) {
  queueAudio(scene, commonUrls);
}

class SfxPlayer {
  private game: Phaser.Game | null = null;
  private fetching = new Set<string>();
  muted = loadJSON<boolean>(MUTE_KEY, false);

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

  /** 循环播放背景音乐（资源 key 默认 'music'，即 assets/audio/music.{ogg,mp3}）。静音设置同样生效；浏览器音频未解锁时等解锁后再开始。 */
  music(key = 'music', volume = 0.35) {
    const g = this.game;
    if (!g) return;
    if (!g.cache.audio.exists(key)) {
      // 还没下载：后台下完再回来播
      const urls = deferred[key];
      if (!urls || this.fetching.has(key)) return;
      this.fetching.add(key);
      fetchAudio(g, key, urls, () => this.music(key, volume));
      return;
    }
    if (g.sound.get(key)?.isPlaying) return;
    const start = () => {
      try {
        const m = g.sound.get(key) ?? g.sound.add(key, { loop: true, volume });
        if (!m.isPlaying) m.play();
      } catch {
        /* 忽略 */
      }
    };
    if (g.sound.locked) g.sound.once('unlocked', start);
    else start();
  }

  toggleMute() {
    this.muted = !this.muted;
    saveJSON(MUTE_KEY, this.muted);
    if (this.game) this.game.sound.mute = this.muted;
    return this.muted;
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
