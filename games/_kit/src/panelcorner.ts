import Phaser from 'phaser';
import { SunSDK } from './sdk';

/**
 * 结算面板右上角报给大厅：大厅把活动金蛋挂在那儿，和左上角的回主页按钮对称（用户 2026-12-28 定）。
 *
 * 面板在画布里，金蛋在大厅的页面上，所以要把"面板右上角那颗圆按钮的中心和直径"换成占 iframe 的比例报过去。
 * 只认最后一个面板：前一个面板的按钮销毁时，如果已经有新面板接手，就不发 null。
 */
let owner: Phaser.GameObjects.GameObject | null = null;

/** 一个游戏对象在场景里的位置：沿父容器把 x / y 加起来（不乘缩放，popIn 弹出动画期间缩放还没到 1） */
function scenePos(obj: Phaser.GameObjects.Container | null, x: number, y: number) {
  for (let p = obj; p; p = p.parentContainer) {
    x += p.x;
    y += p.y;
  }
  return { x, y };
}

/**
 * anchor：面板上的任意一个对象（面板没了它也跟着销毁，大厅就收回金蛋）。
 * at()：角上圆按钮的中心和直径，用 anchor 所在容器里的坐标（游戏设计坐标）。
 */
export function reportPanelCorner(
  scene: Phaser.Scene,
  anchor: Phaser.GameObjects.GameObject,
  at: () => { x: number; y: number; size: number },
) {
  owner = anchor;
  const send = () => {
    if (owner !== anchor || !anchor.scene) return;
    const canvas = scene.game.canvas;
    if (!canvas || typeof window === 'undefined') return;
    const r = canvas.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!r.width || !vw || !vh) return;
    const k = r.width / scene.scale.width;
    const c = at();
    const p = scenePos(anchor.parentContainer, c.x, c.y);
    SunSDK.reportPanelCorner({
      x: Phaser.Math.Clamp((r.left + p.x * k) / vw, 0, 1),
      y: Phaser.Math.Clamp((r.top + (p.y * r.height) / scene.scale.height) / vh, 0, 1),
      size: Phaser.Math.Clamp((c.size * k) / vw, 0.01, 0.5),
    });
  };
  // 面板要等这一帧加进容器、摆好位置才算得出；再补一次，防止面板是滑进来的
  scene.time.delayedCall(0, send);
  scene.time.delayedCall(450, send);
  scene.scale.on('resize', send);
  anchor.once(Phaser.GameObjects.Events.DESTROY, () => {
    scene.scale.off('resize', send);
    if (owner !== anchor) return;
    owner = null;
    SunSDK.reportPanelCorner(null);
  });
}
