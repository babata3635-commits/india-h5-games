import Phaser from 'phaser';
import { GAME_CONFIG } from '../game.config';
import { SunSDK } from './core/sdk';
import { BootScene } from './scenes/BootScene';
import { MenuScene } from './scenes/MenuScene';
import { GameScene } from './scenes/GameScene';
import { PauseScene } from './scenes/PauseScene';
import { ResultScene } from './scenes/ResultScene';

/**
 * 设计分辨率跟着屏幕比例伸缩（在一个范围内），这样长屏手机不会出现上下黑边；
 * 所有场景都按 this.scale.width/height 相对布局。
 */
function designSize() {
  const { innerWidth: w, innerHeight: h } = window;
  const clamp = (v: number, min: number, max: number) =>
    Math.round(Math.min(max, Math.max(min, v)));
  if (h >= w) {
    const base = GAME_CONFIG.portrait;
    return {
      width: base.width,
      height: clamp((base.width * h) / w, base.height, base.height * 1.3),
    };
  }
  const base = GAME_CONFIG.landscape;
  return {
    width: clamp((base.height * w) / h, base.width * 0.8, base.width * 1.35),
    height: base.height,
  };
}

const size = designSize();

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#1a0f2b',
  width: size.width,
  height: size.height,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: 'arcade',
    arcade: { gravity: { x: 0, y: 0 }, debug: false },
  },
  render: { antialias: true, powerPreference: 'high-performance' },
  input: { activePointers: 2 },
  scene: [BootScene, MenuScene, GameScene, PauseScene, ResultScene],
});

// 横竖屏切换：只在菜单/结算页重排（对局中保持画面，避免丢进度）
let resizeTimer = 0;
window.addEventListener('resize', () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    const next = designSize();
    if (next.width === game.scale.gameSize.width && next.height === game.scale.gameSize.height)
      return;
    for (const key of ['Menu', 'Result']) {
      const scene = game.scene.getScene(key);
      if (scene && game.scene.isActive(key)) {
        game.scale.setGameSize(next.width, next.height);
        scene.scene.restart(scene.scene.settings.data);
        return;
      }
    }
  }, 200);
});

// 方便在控制台和自动化测试里调试
Object.assign(window, { __game: game, __sdk: SunSDK });
