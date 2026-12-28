import Phaser from 'phaser';
import { impact, isReducedMotion, ring } from '../../_kit/src/fx2';
import { type StageGameDef } from '../../_kit/src/stageui';
import { ENDLESS_FROM, KINDS_PER_THEME, MAX_STAGE, THEMES } from './logic/stage';
import { ATLAS, TileView } from './scenes/view';

/** 随机一种货物（12 个主题 × 16 种）。 */
function randomKind() {
  const th = THEMES[Math.floor(Math.random() * THEMES.length)]!;
  return `${th}_${String(1 + Math.floor(Math.random() * KINDS_PER_THEME)).padStart(2, '0')}`;
}

export const DEF: StageGameDef = {
  gameId: 'bazaar',
  atlas: ATLAS,
  bg: 'bg_bazaar_3',
  title: ['Bazaar', 'Jodi'],
  logo: { atlas: ATLAS, frame: 'logo', width: 470 },
  party: true,
  endlessFrom: ENDLESS_FROM,
  maxStage: MAX_STAGE,
  tint: 0x3a1a08,
  /**
   * 主页展示：一小摞货物牌（后排盖布、前排正面），每隔两秒三张同类的牌跳到中间、
   * 发光聚拢爆开，再换一批翻面回来——一眼看懂“三张一样的凑一起”。
   */
  showcase(scene: Phaser.Scene, y: number) {
    const W = scene.scale.width;
    const still = isReducedMotion();
    const k = 0.62;
    // 后排：盖布背面，错开半格，像牌堆
    for (let i = 0; i < 4; i++) {
      const v = new TileView(scene, -1).setFace(null);
      v.setPosition(W / 2 + (i - 1.5) * 78, y - 52)
        .setScale(0)
        .setDepth(5);
      v.shadow.setAlpha(0.5);
      v.dark.setAlpha(0.3);
      scene.tweens.add({
        targets: v,
        scale: k * 0.92,
        delay: 120 + i * 60,
        duration: 320,
        ease: 'Back.Out',
      });
    }
    // 前排 5 张
    const xs = [-2, -1, 0, 1, 2].map((i) => W / 2 + i * 84);
    const front = xs.map((x, i) => {
      const v = new TileView(scene, -1).setFace(randomKind());
      v.setPosition(x, y + 6 + Math.abs(i - 2) * 6)
        .setScale(0)
        .setDepth(10)
        .setAngle((i - 2) * 4);
      v.shadow.setAlpha(0.7);
      scene.tweens.add({
        targets: v,
        scale: k,
        delay: 380 + i * 70,
        duration: 340,
        ease: 'Back.Out',
      });
      // 不参与跳动的两张轻轻上下浮（参与的那三张由循环动画管 y）
      if (!still && i % 2 === 1)
        scene.tweens.add({
          targets: v,
          y: v.y - 6,
          duration: 1100 + i * 130,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.InOut',
          delay: i * 90,
        });
      return v;
    });
    if (still) return;
    const home = front.map((v) => ({ x: v.x, y: v.y, a: v.angle }));
    const picks = [0, 2, 4];
    const loop = () => {
      if (!scene.sys.isActive()) return;
      const kind = randomKind();
      // 三张翻成同一种
      picks.forEach((p, j) => {
        const v = front[p]!;
        scene.tweens.add({
          targets: v,
          scaleX: 0,
          duration: 120,
          delay: j * 90,
          yoyo: true,
          onYoyo: () => v.setFace(kind),
        });
      });
      // 跳到中间下方、聚拢、爆开
      scene.time.delayedCall(900, () => {
        const cx = W / 2;
        const cy = y + 120;
        picks.forEach((p, j) => {
          const v = front[p]!;
          v.setDepth(20);
          scene.tweens.add({
            targets: v,
            x: cx + (j - 1) * 70,
            y: cy,
            angle: 0,
            duration: 300,
            ease: 'Cubic.InOut',
          });
        });
        scene.time.delayedCall(420, () => {
          picks.forEach((p) =>
            scene.tweens.add({
              targets: front[p]!,
              x: cx,
              scale: k * 1.12,
              duration: 110,
              ease: 'Cubic.In',
            }),
          );
        });
        scene.time.delayedCall(540, () => {
          impact(scene, cx, cy, { color: 0xffc93c, power: 0.9, depth: 30, noShake: true });
          ring(scene, cx, cy, { color: 0xfff4dc, from: 20, to: 120, ms: 420, depth: 29 });
          picks.forEach((p) => front[p]!.setVisible(false));
        });
        // 换一批，从上方落回原位
        scene.time.delayedCall(1000, () => {
          picks.forEach((p, j) => {
            const v = front[p]!;
            const h = home[p]!;
            v.setFace(randomKind())
              .setVisible(true)
              .setPosition(h.x, h.y - 60)
              .setAngle(h.a)
              .setScale(k * 0.6)
              .setAlpha(0)
              .setDepth(10);
            scene.tweens.add({
              targets: v,
              y: h.y,
              alpha: 1,
              scale: k,
              delay: j * 80,
              duration: 320,
              ease: 'Back.Out',
            });
          });
        });
      });
      scene.time.delayedCall(2600, loop);
    };
    scene.time.delayedCall(1400, loop);
  },
};
