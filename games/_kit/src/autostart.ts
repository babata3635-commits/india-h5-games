// 广告新玩家直接开打：规则见 autorule.ts。
import Phaser from 'phaser';
import { autoStart } from './autorule';
import { t } from './i18n';
import { roomFromUrl } from './party';
import { loadProgress } from './stageui';
import { label } from './ui';

/** 给 makeBootScene 的 next 用：该直接开打就进 Game（带 auto: true），否则进菜单。 */
export const nextScene = (gameId: string, maxStage: number) => () =>
  autoStart(location.search, loadProgress(gameId, maxStage).cleared, roomFromUrl())
    ? { scene: 'Game', data: { stage: 1, auto: true } }
    : { scene: 'Menu' };

/** 示范用的手指（指尖在容器原点）和一句怎么玩；容器销毁时文字一起收掉。 */
export function showHand(scene: Phaser.Scene, x: number, y: number, tipKey: string, tipY: number) {
  const hand = scene.add.text(0, 0, '👆', { fontSize: '96px' }).setOrigin(0.4, 0);
  const ring = scene.add.circle(0, 0, 34).setStrokeStyle(6, 0xffffff, 0.9);
  scene.tweens.add({
    targets: ring,
    scale: 1.35,
    alpha: 0.3,
    duration: 500,
    yoyo: true,
    repeat: -1,
  });
  const W = scene.scale.width;
  const tip = label(scene, W / 2, tipY, t(tipKey), {
    size: 38,
    color: '#FFFFFF',
    wrap: W - 120,
  }).setDepth(610);
  const box = scene.add.container(x, y, [ring, hand]).setDepth(610);
  box.once('destroy', () => tip.destroy());
  return box;
}
