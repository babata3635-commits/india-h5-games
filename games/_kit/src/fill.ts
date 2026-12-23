import type Phaser from 'phaser';

/** 横向最多拉宽多少（差一点点铺满时直接拉满，肉眼看不出变形）。 */
export const MAX_STRETCH = 1.06;
/** 边缘背景多久更新一次（毫秒）。 */
const BACKDROP_MS = 500;

/**
 * 画面按比例缩放后左右不够宽时，返回最终显示宽度。
 * 只处理左右缝：缺口在 MAX_STRETCH 以内就铺满，否则拉到上限，剩下的由背景补。
 */
export function stretchedWidth(displayW: number, areaW: number): number {
  if (displayW <= 0 || displayW >= areaW) return displayW;
  return Math.min(areaW, displayW * MAX_STRETCH);
}

/**
 * 手机屏幕比 9:16 矮胖时（iPhone 浏览器带着地址栏和工具栏时常见），FIT 缩放会在左右留缝，
 * 露出网页底色。这里做两件事：差一点点就拉满；差得多的，用当前画面缩成的模糊底图铺在后面，
 * 看起来像场景延伸出去。设计坐标不变，各游戏不用改布局。
 */
export function fillScreen(game: Phaser.Game) {
  game.events.once('ready', () => {
    const canvas = game.canvas;
    const host = canvas.parentElement;
    if (!host) return;
    host.style.position = 'relative';
    host.style.zIndex = '1';

    const back = document.createElement('canvas');
    // 很小的图放大后自然就是模糊的，不用 CSS blur（手机上很耗）
    back.width = 24;
    back.height = 42;
    back.setAttribute('aria-hidden', 'true');
    back.style.cssText =
      'position:fixed;inset:0;width:100%;height:100%;z-index:0;pointer-events:none;display:none';
    document.body.append(back); // 放在游戏画布后面：测试和脚本都把页面里第一个 canvas 当游戏
    const ctx = back.getContext('2d');

    let gap = false;
    let last = -Infinity;
    const apply = () => {
      const area = host.getBoundingClientRect();
      const r = canvas.getBoundingClientRect();
      const w = stretchedWidth(r.width, area.width);
      if (w - r.width > 0.5) {
        const scale = game.scale;
        canvas.style.width = `${w}px`;
        canvas.style.marginLeft = `${(area.width - w) / 2}px`;
        // Phaser 用 displayScale 把手指位置换成游戏坐标，横向要跟着改
        scale.updateBounds();
        scale.displayScale.set(
          scale.baseSize.width / scale.canvasBounds.width,
          scale.baseSize.height / scale.canvasBounds.height,
        );
      }
      gap = area.width - w > 1 || area.height - r.height > 1;
      back.style.display = gap ? 'block' : 'none';
      last = -Infinity;
    };
    game.scale.on('resize', apply);
    apply();

    // WebGL 画布只有在刚画完的这一刻能读到内容
    game.events.on('postrender', () => {
      if (!gap || !ctx) return;
      const now = performance.now();
      if (now - last < BACKDROP_MS) return;
      last = now;
      ctx.drawImage(canvas, 0, 0, back.width, back.height);
      ctx.fillStyle = 'rgba(8,12,30,.35)';
      ctx.fillRect(0, 0, back.width, back.height);
    });
  });
}
