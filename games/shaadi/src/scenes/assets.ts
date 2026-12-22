/**
 * 资源：主图集、棋盘背景、音效在 Boot 里加载；每章的场景背景和装修图集按章懒加载。
 */
import Phaser from 'phaser';
import layoutJson from '../../assets/venue/layout.json';

const bgUrls = import.meta.glob<string>('../../assets/bg/venue_*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
const atlasImg = import.meta.glob<string>('../../assets/venue/c*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
const atlasJson = import.meta.glob<string>('../../assets/venue/c*.json', {
  eager: true,
  query: '?url',
  import: 'default',
});

export interface Piece {
  id: string;
  key: string;
  x: number;
  y: number;
  depth: number;
  scale: number;
  w: number;
  h: number;
  mirror?: { x: number; y: number };
}
export interface Ambient {
  type: string;
  rect?: [number, number, number, number];
  points?: Array<[number, number]>;
  target?: string;
  note?: string;
}
export interface Layout {
  size: [number, number];
  board: { stage: [number, number, number, number]; ambient: Ambient[] };
  chapters: Record<string, { bg: string; atlas: string; pieces: Piece[]; ambient: Ambient[] }>;
}

export const LAYOUT = layoutJson as unknown as Layout;

const find = (urls: Record<string, string>, name: string) =>
  Object.entries(urls).find(([p]) => p.endsWith(`/${name}`))?.[1];

/** 这一章的背景和装修图集都在纹理缓存里了 */
export const chapterLoaded = (scene: Phaser.Scene, ch: number) =>
  scene.textures.exists(`venue_${ch}`) && scene.textures.exists(`c${ch}`);

/** 排队加载一章（已加载的跳过）。返回是否排了东西。 */
export function queueChapter(scene: Phaser.Scene, ch: number): boolean {
  let queued = false;
  const bg = find(bgUrls, `venue_${ch}.webp`);
  if (bg && !scene.textures.exists(`venue_${ch}`)) {
    scene.load.image(`venue_${ch}`, bg);
    queued = true;
  }
  const img = find(atlasImg, `c${ch}.webp`);
  const js = find(atlasJson, `c${ch}.json`);
  if (img && js && !scene.textures.exists(`c${ch}`)) {
    scene.load.atlas(`c${ch}`, img, js);
    queued = true;
  }
  return queued;
}

/** 懒加载一章，好了回调（已经有了就马上回调） */
export function loadChapter(scene: Phaser.Scene, ch: number, done: () => void) {
  if (!queueChapter(scene, ch)) return done();
  scene.load.once(Phaser.Loader.Events.COMPLETE, done);
  scene.load.start();
}

/**
 * 释放 keep 以外各章的背景和装修图集（每章解码后约 16MB，全留着低配手机吃不消）。
 * 再次进入时重新加载，走浏览器缓存。还被画面上的物体引用的先不动，免得渲染时报错，下次换章再放。
 */
export function releaseChapters(scene: Phaser.Scene, keep: number) {
  const used = new Set<string>();
  const walk = (list: Phaser.GameObjects.GameObject[]) => {
    for (const o of list) {
      const key = (o as Phaser.GameObjects.Image).texture?.key;
      if (key) used.add(key);
      if (o instanceof Phaser.GameObjects.Container) walk(o.list);
    }
  };
  walk(scene.children.list);
  for (const ch of Object.keys(LAYOUT.chapters)) {
    if (Number(ch) === keep) continue;
    for (const key of [`venue_${ch}`, `c${ch}`]) {
      if (scene.textures.exists(key) && !used.has(key)) scene.textures.remove(key);
    }
  }
}
