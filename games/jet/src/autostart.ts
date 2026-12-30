// 广告新玩家自动开局（见 _kit/src/autostart.ts）里，打飞机自己的口径。

/** 手指挪动超过这么多（设计像素）才算拖动，轻轻碰一下不算 */
export const DRAG_MIN = 24;
/** 一直没人碰：演示这么多秒后从头再来，不会自己把关打完 */
export const DEMO_SECS = 25;
/** 这次打开一共操控飞机这么多秒，算「真的在玩」 */
export const REAL_PLAY_SECS = 3;
/** 或者：第一次动手后，又在游戏里待了这么多秒（手一直放开、过关后看结算也算） */
export const REAL_STAY_SECS = 10;
/** 一帧最多算这么久：切到后台再回来、卡住很久的那一帧不能当成一直在玩 */
const FRAME_MAX = 0.5;

/** 「真的在玩」：操控够久，或动手后待得够久。时间都用每帧的真实秒数；够了返回 true，只返回一次。 */
export class RealPlay {
  private secs = 0;
  private stay = 0;
  private acted = false;
  private done = false;
  /** 玩家动手了；第一次返回 true */
  act(): boolean {
    if (this.acted) return false;
    return (this.acted = true);
  }
  /** 正在操控的一帧 */
  add(dt: number): boolean {
    this.secs += Math.min(FRAME_MAX, dt);
    return this.check();
  }
  /** 动手之后的每一帧 */
  tick(dt: number): boolean {
    if (this.acted) this.stay += Math.min(FRAME_MAX, dt);
    return this.check();
  }
  private check(): boolean {
    if (this.done) return false;
    return (this.done = this.secs >= REAL_PLAY_SECS || this.stay >= REAL_STAY_SECS);
  }
}
