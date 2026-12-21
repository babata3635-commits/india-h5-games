/**
 * Bazaar Jodi 的几何与数据定义（不依赖 Phaser，也不依赖棋盘状态）。
 *
 * 坐标用“半格”：每块牌占 2×2 半格，左上角在 (x, y)，z 是第几层（越大越靠上）。
 * 两块牌重叠 = |dx| < 2 且 |dy| < 2；一块牌被“压住” = 有更高层的牌和它重叠。
 * 篮子（tokri）里的牌不在棋盘上：basket ≥ 0，z 是它在那一摞里的位置（0 在最底下）。
 */

/** 棋盘区大小（半格）：7×8 块牌。 */
export const BOARD_W = 14;
export const BOARD_H = 16;
/** 货槽容量：放满且消不掉就输。 */
export const TRAY_CAP = 7;
/** 推车：一排 3 格，最多 2 排。 */
export const THELA_ROW = 3;
export const THELA_CAP = 6;

export interface TileDef {
  id: number;
  /** 种类：stage.kinds 的下标。 */
  kind: number;
  x: number;
  y: number;
  z: number;
  /** -1 在棋盘上；0、1 是第几个篮子。 */
  basket: number;
  /** 盖布：被压着的时候只显示背面。 */
  hidden?: boolean;
  /** 铜锁：露出来以后还要再消 k 组才解开。 */
  lock?: number;
  /** 冰块：先敲一下，再拿。 */
  ice?: boolean;
  /** 金牌：照常配对，消掉时额外加分、加金币。 */
  gold?: boolean;
}

export interface StageDef {
  n: number;
  /** 每 10 关的大关（画面标 “Bada Bazaar”）。 */
  boss: boolean;
  /** 集市主题（决定画哪一套牌面）。 */
  theme: string;
  /** 这一关用到的种类 id（如 spice_03），tile.kind 是它的下标。 */
  kinds: string[];
  /** 图案模板名。 */
  template: string;
  layers: number;
  /** 篮子个数（0–2）。 */
  baskets: number;
  tiles: TileDef[];
  /** 生成器留下的一条参考解：按这个顺序拿（冰块先敲一下）一定能清空。 */
  order: number[];
  /** 参考解里货槽最多同时放了几张。 */
  maxTray: number;
  /** 无尽模式（Mela Rush）：种子和第几波。 */
  endless?: { seed: number; wave: number };
}

export interface Pos {
  x: number;
  y: number;
  z: number;
}

/** 两块牌在平面上是否重叠（不看层）。 */
export function overlap(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2;
}

/** a 是否压着 b。 */
export function covers(a: Pos, b: Pos) {
  return a.z > b.z && overlap(a, b);
}

/**
 * 算出每块牌“上面压着谁、下面压着谁”。skip[i] 为真的牌不参与（篮子里的、已经没了的）。
 * 牌数最多两百来块，直接两两比。
 */
export function buildLinks(tiles: readonly Pos[], skip?: (i: number) => boolean) {
  const n = tiles.length;
  const above: number[][] = Array.from({ length: n }, () => []);
  const below: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    if (skip?.(i)) continue;
    const a = tiles[i]!;
    for (let j = i + 1; j < n; j++) {
      if (skip?.(j)) continue;
      const b = tiles[j]!;
      if (a.z === b.z || !overlap(a, b)) continue;
      if (a.z > b.z) {
        above[j]!.push(i);
        below[i]!.push(j);
      } else {
        above[i]!.push(j);
        below[j]!.push(i);
      }
    }
  }
  return { above, below };
}
