/** 分章选关的纯逻辑（不碰 Phaser，好测）。界面在 levelmap.ts。 */

/** 标题牌的贴图键：BootScene 里 `scene.load.image(LOGO, logo)`。 */
export const LOGO = 'title_logo';

/** 每一章（一页）的关数 */
export const PER_PAGE = 10;

export type LevelState = 'done' | 'now' | 'lock';

export interface LevelProgress {
  unlocked: number;
  stars: Record<string, number>;
}

/** 这一关的状态：打过的（跳过的也算）、现在该打的、还没解锁的。 */
export function levelState(level: number, p: LevelProgress): LevelState {
  if (level > p.unlocked) return 'lock';
  return level === p.unlocked && !(level in p.stars) ? 'now' : 'done';
}

/** 第 page 章（0 起）拿到的星星 / 最多能拿的星星。 */
export function chapterStars(page: number, total: number, p: LevelProgress) {
  let got = 0;
  let n = 0;
  for (let lv = page * PER_PAGE + 1; lv <= Math.min(total, (page + 1) * PER_PAGE); lv++) {
    got += p.stars[lv] ?? 0;
    n += 3;
  }
  return { got, max: n };
}
