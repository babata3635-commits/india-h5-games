// 广告新玩家自动开局（见 _kit/src/autostart.ts）里，打飞机自己的口径。

/** 手指挪动超过这么多（设计像素）才算拖动，轻轻碰一下不算 */
export const DRAG_MIN = 24;
/** 一直没人碰：演示这么多秒后从头再来，不会自己把关打完 */
export const DEMO_SECS = 25;
/** 这次打开一共操控飞机这么多秒，算「真的在玩」 */
export const REAL_PLAY_SECS = 3;

/** 累计操控时间；够了返回 true，只返回一次。 */
export class RealPlay {
  private secs = 0;
  private done = false;
  add(dt: number): boolean {
    if (this.done) return false;
    this.secs += dt;
    return (this.done = this.secs >= REAL_PLAY_SECS);
  }
}
