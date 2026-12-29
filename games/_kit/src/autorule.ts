/**
 * 从广告进来的新玩家跳过菜单，加载完直接进第 1 关（用户 2026-12-29 定）。
 * 大厅认出这次是点广告进来的，就在游戏地址上加 auto=1（apps/lobby/lib/game-frame.ts 的 AUTO_START）；
 * 过了第 1 关的老玩家、点好友邀请链接进来的，照常进菜单 / 房间。
 *
 * 自动开局不等于玩家在玩：第一次真的动手之前，游戏自己示范怎么操作（showHand），
 * 这时不向大厅报开局（不扣开局费，「点开始」「玩完局数」这些数字也不会虚高）。
 */
export function autoStart(search: string, cleared: number, room: string | null): boolean {
  return cleared === 0 && !room && new URLSearchParams(search).get('auto') === '1';
}
