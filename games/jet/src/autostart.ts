/**
 * 从广告进来的新玩家跳过菜单，加载完直接进第 1 关（用户 2026-12-29 定）。
 * 大厅认出这次是点广告进来的，就在游戏地址上加 auto=1（apps/lobby/lib/game-frame.ts）；
 * 过了第 1 关的老玩家、点好友邀请链接进来的，照常进菜单 / 房间。
 *
 * 自动开局不等于玩家在玩：第一次真的拖动之前，飞机自己左右飞给玩家看怎么操作，
 * 这时不向大厅报开局（不扣开局费，「点开始」「玩完局数」这些数字也不会虚高）。
 */
export function autoStart(search: string, cleared: number, room: string | null): boolean {
  return cleared === 0 && !room && new URLSearchParams(search).get('auto') === '1';
}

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
