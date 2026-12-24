/**
 * 量一个 Graphics 的命令表：画出来占多大一块（本地坐标），以及每帧重算要花多少功夫。
 * 给 bake.ts 用；单独一个文件、不引 Phaser，方便单元测试。
 *
 * 命令编号和参数个数来自 Phaser 3.90 的 gameobjects/graphics/Commands.js 和 GraphicsWebGLRenderer.js
 * （package.json 里 phaser 固定在 ~3.90.0）。遇到不认识的命令、或带坐标变换的命令，返回 null：不烘焙。
 */
export const CMD = {
  ARC: 0,
  BEGIN_PATH: 1,
  CLOSE_PATH: 2,
  FILL_RECT: 3,
  LINE_TO: 4,
  MOVE_TO: 5,
  LINE_STYLE: 6,
  FILL_STYLE: 7,
  FILL_PATH: 8,
  STROKE_PATH: 9,
  FILL_TRIANGLE: 10,
  STROKE_TRIANGLE: 11,
  GRADIENT_FILL_STYLE: 21,
  GRADIENT_LINE_STYLE: 22,
} as const;

export interface Box {
  /** 左上角（已向外取整并留边），本地坐标 */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 每帧重算的大致工作量：一段圆弧约 40，一个路径点 / 矩形 / 三角形 1 */
  weight: number;
}

/** 圆弧每帧要拆成一百多个点再三角化，是最贵的；直线和矩形很便宜 */
const ARC_WEIGHT = 40;
/** 包围盒四周多留的像素，给抗锯齿的半个像素和取整误差 */
const MARGIN = 2;

export function measure(cmds: readonly unknown[]): Box | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxLine = 1;
  let weight = 0;
  const num = (i: number) => {
    const v = cmds[i];
    return typeof v === 'number' && Number.isFinite(v) ? v : NaN;
  };
  const pt = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };
  for (let i = 0; i < cmds.length; i++) {
    switch (cmds[i]) {
      case CMD.ARC: {
        // x, y, radius, startAngle, endAngle, anticlockwise, overshoot：按整圆算，偏大不偏小
        const r = Math.abs(num(i + 3));
        pt(num(i + 1) - r, num(i + 2) - r);
        pt(num(i + 1) + r, num(i + 2) + r);
        i += 7;
        weight += ARC_WEIGHT;
        break;
      }
      case CMD.BEGIN_PATH:
      case CMD.CLOSE_PATH:
      case CMD.FILL_PATH:
      case CMD.STROKE_PATH:
        break;
      case CMD.FILL_RECT:
        pt(num(i + 1), num(i + 2));
        pt(num(i + 1) + num(i + 3), num(i + 2) + num(i + 4));
        i += 4;
        weight += 1;
        break;
      case CMD.LINE_TO:
      case CMD.MOVE_TO:
        pt(num(i + 1), num(i + 2));
        i += 2;
        weight += 1;
        break;
      case CMD.LINE_STYLE:
        maxLine = Math.max(maxLine, num(i + 1));
        i += 3;
        break;
      case CMD.FILL_STYLE:
        i += 2;
        break;
      case CMD.FILL_TRIANGLE:
      case CMD.STROKE_TRIANGLE:
        pt(num(i + 1), num(i + 2));
        pt(num(i + 3), num(i + 4));
        pt(num(i + 5), num(i + 6));
        i += 6;
        weight += 1;
        break;
      case CMD.GRADIENT_FILL_STYLE:
        i += 8;
        break;
      case CMD.GRADIENT_LINE_STYLE:
        maxLine = Math.max(maxLine, num(i + 1));
        i += 6;
        break;
      default:
        // save / restore / translate / scale / rotate，或者以后版本新加的命令
        return null;
    }
  }
  // 有任何一个坐标不是有限数字（NaN 会让上面的比较全部落空或传染到这里）就不烘焙
  if (!Number.isFinite(minX + minY + maxX + maxY + maxLine)) return null;
  const pad = Math.ceil(maxLine / 2) + MARGIN;
  const x = Math.floor(minX) - pad;
  const y = Math.floor(minY) - pad;
  const w = Math.ceil(maxX) + pad - x;
  const h = Math.ceil(maxY) + pad - y;
  if (w <= 0 || h <= 0) return null;
  return { x, y, w, h, weight };
}

/** 两张命令表是不是一模一样（用来确认缓存里那张图就是这个形状） */
export function sameCommands(a: readonly unknown[], b: readonly unknown[]) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** 命令表的摘要，当缓存的键；撞了也没关系，取出来还会用 sameCommands 逐项核对 */
export function digest(cmds: readonly unknown[]): string {
  let a = 0x811c9dc5;
  let b = 0x9747b28c;
  for (let i = 0; i < cmds.length; i++) {
    const v = cmds[i];
    const n = typeof v === 'number' ? Math.round(v * 64) | 0 : v ? 1 : 0;
    a = Math.imul(a ^ n, 0x01000193);
    b = Math.imul(b + n, 0x85ebca6b) ^ (b >>> 13);
  }
  return `${cmds.length}:${(a >>> 0).toString(36)}:${(b >>> 0).toString(36)}`;
}
