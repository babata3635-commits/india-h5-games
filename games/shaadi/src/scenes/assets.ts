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
