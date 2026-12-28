import Phaser from 'phaser';
import atlas from '../../../content/art/ui/levels.json';
import image from '../../../content/art/ui/levels.webp';
import { Sfx } from './audio';
import { num } from './i18n';
import { PER_PAGE, chapterStars, type LevelProgress, type LevelState } from './levelstate';
import { UI, fitWidth, iconButton, label } from './ui';

/**
 * 主页共用件：统一的标题牌（titleLogo）和分章选关（chapterPager + levelPlate）。
 * 素材由 content/art/pipeline/titles 生成；Diya Glow（石阶点灯）和 Rang Sort（柜子装瓶）用分章选关。
 */
export const LV = 'levels';
export { PER_PAGE, levelState, type LevelState } from './levelstate';

/** 分章选关的共用小图集（号码牌、光芒、荷叶），在 BootScene 的 preload 里调。 */
export function preloadLevelArt(scene: Phaser.Scene) {
  scene.load.atlas(LV, image, atlas as object);
}

/** 标题牌的贴图键：BootScene 里 `scene.load.image(LOGO, logo)`。 */
export const LOGO = 'title_logo';
/** 标题牌中心的标准高度：上沿刚好在顶栏下面，下沿（丝带）约在 y = 364。 */
export const LOGO_Y = 239;

/** 统一标题牌（600×270）：弹出来，之后轻轻呼吸。返回容器，可以往里加会动的小物件。 */
export function titleLogo(
  scene: Phaser.Scene,
  { x = scene.scale.width / 2, y = LOGO_Y, scale = 1 } = {},
) {
  const c = scene.add.container(x, y, [scene.add.image(0, 0, LOGO)]).setScale(0);
  scene.tweens.add({ targets: c, scale, duration: 550, ease: 'Back.Out' });
  scene.tweens.add({
    targets: c,
    scale: scale * 1.025,
    delay: 650,
    duration: 1400,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.InOut',
  });
  return c;
}

/** 号码牌：打过的金色、当前关白金大一号、没解锁的灰紫。 */
export function levelPlate(
  scene: Phaser.Scene,
  x: number,
  y: number,
  level: number,
  state: LevelState,
) {
  const color = { done: '#4A2A04', now: '#1D2B53', lock: '#D8D4F0' }[state];
  return scene.add.container(x, y, [
    scene.add.image(0, 0, LV, `plate_${state}`),
    label(scene, 0, 0, num(level), {
      size: state === 'now' ? 42 : 32,
      color,
      stroke: false,
    }),
  ]);
}

/** 过关拿到的星星，中间那颗高一点。 */
export function levelStars(scene: Phaser.Scene, x: number, y: number, stars: number, size = 30) {
  return [0, 1, 2].map((i) => {
    const im = scene.add.image(
      x + (i - 1) * size * 0.92,
      y - (i === 1 ? 4 : 0),
      UI,
      i < stars ? 'star' : 'star_empty',
    );
    return im.setScale(size / im.height);
  });
}

/**
 * 关卡的点击区：按下整个关卡缩一下，抬起进关；手指滑过（翻页）不算点击。
 * 没解锁的点了左右晃两下。
 */
export function levelHit(
  scene: Phaser.Scene,
  node: Phaser.GameObjects.Container,
  w: number,
  h: number,
  locked: boolean,
  onPick: () => void,
) {
  const x0 = node.x;
  const s0 = node.scale;
  node.setSize(w, h).setInteractive({ useHandCursor: !locked });
  const to = (scale: number, duration: number) =>
    scene.tweens.add({ targets: node, scale, duration });
  node.on('pointerdown', () => to(s0 * 0.92, 60));
  node.on('pointerout', () => to(s0, 150));
  node.on('pointerup', (ptr: Phaser.Input.Pointer) => {
    to(s0, 150);
    if (ptr.getDistance() > TAP_SLOP) return;
    Sfx.play('ui_click');
    if (!locked) return onPick();
    scene.tweens.killTweensOf(node);
    node.setPosition(x0, node.y).setScale(s0);
    scene.tweens.add({ targets: node, x: x0 + 7, duration: 55, yoyo: true, repeat: 2 });
  });
}
const TAP_SLOP = 26;

export interface PagerOpts {
  y: number;
  total: number;
  progress: LevelProgress;
  /** 每章的名字（按页） */
  names: string[];
  /** 把这一页的内容画进 layer；返回后 pager 负责淡入 */
  build(page: number, layer: Phaser.GameObjects.Container): void;
}

/** 停掉容器里所有层级的动画（拆掉容器不会自动停）。 */
function killTweensDeep(scene: Phaser.Scene, c: Phaser.GameObjects.Container) {
  for (const o of c.getAll()) {
    scene.tweens.killTweensOf(o);
    if (o instanceof Phaser.GameObjects.Container) killTweensDeep(scene, o);
  }
}

/** 章节条（名字 + 星星数）+ 左右箭头 + 左右滑动翻页。一开始停在当前关所在的那一章。 */
export function chapterPager(scene: Phaser.Scene, o: PagerOpts) {
  const { width: W } = scene.scale;
  const pages = Math.ceil(o.total / PER_PAGE);
  let page = Phaser.Math.Clamp(Math.ceil(o.progress.unlocked / PER_PAGE) - 1, 0, pages - 1);
  let layer: Phaser.GameObjects.Container | undefined;

  const bg = scene.add.graphics();
  bg.fillStyle(0x1d2b53).fillRoundedRect(-220, -34, 440, 68, 34);
  bg.lineStyle(4, 0xffc93c).strokeRoundedRect(-220, -34, 440, 68, 34);
  const name = label(scene, -46, 0, '', { size: 32, color: '#FFF4DC', stroke: false });
  const star = scene.add.image(105, -2, UI, 'star');
  star.setScale(38 / star.height);
  const count = label(scene, 160, 0, '', { size: 27, color: '#FFC93C', stroke: false });
  scene.add.container(W / 2, o.y, [bg, name, star, count]).setDepth(20);
  const prev = iconButton(scene, 88, o.y, 'btn_play', () => turn(-1), 72).setDepth(20);
  prev.setFlipX(true);
  const next = iconButton(scene, W - 88, o.y, 'btn_play', () => turn(1), 72).setDepth(20);

  const show = (dir: number) => {
    const old = layer;
    if (old) {
      old.each((c: Phaser.GameObjects.GameObject) => c.disableInteractive());
      scene.tweens.add({
        targets: old,
        x: -dir * 120,
        alpha: 0,
        duration: 160,
        onComplete: () => {
          // 里面的火苗、光芒都有循环动画，先停掉再拆
          killTweensDeep(scene, old);
          old.destroy();
        },
      });
    }
    layer = scene.add.container(0, 0);
    o.build(page, layer);
    if (dir) {
      layer.setAlpha(0).setX(dir * 120);
      scene.tweens.add({ targets: layer, x: 0, alpha: 1, duration: 240, ease: 'Cubic.Out' });
    }
    name.setScale(1).setText(`${num(page + 1)} · ${o.names[page] ?? ''}`);
    fitWidth(name, 260);
    const s = chapterStars(page, o.total, o.progress);
    count.setText(`${num(s.got)}/${num(s.max)}`);
    prev.setAlpha(page > 0 ? 1 : 0.4);
    next.setAlpha(page < pages - 1 ? 1 : 0.4);
  };
  const turn = (d: number) => {
    const to = Phaser.Math.Clamp(page + d, 0, pages - 1);
    if (to === page) return;
    page = to;
    show(d);
  };
  scene.input.on('pointerup', (ptr: Phaser.Input.Pointer) => {
    const dx = ptr.upX - ptr.downX;
    if (Math.abs(dx) < 90 || Math.abs(dx) < Math.abs(ptr.upY - ptr.downY) * 1.5) return;
    Sfx.play('ui_click');
    turn(dx < 0 ? 1 : -1);
  });
  show(0);
}
