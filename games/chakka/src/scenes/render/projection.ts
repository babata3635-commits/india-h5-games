/**
 * 伪 3D 投影：摄像机在击球手身后上方，朝投手方向看。
 * 世界坐标（米）：x 横向（+ = off 侧 = 画面右边），y 沿球道向前，z 高度。
 */
export interface Camera {
  /** 画面中线 */
  cx: number;
  /** 地平线的屏幕 y */
  horizon: number;
  /** 焦距（像素） */
  focal: number;
  /** 摄像机位置：在击球手身后 camBack 米、离地 camH 米 */
  camBack: number;
  camH: number;
}

export interface Projected {
  x: number;
  y: number;
  /** 这个深度上 1 米 = 多少像素 */
  scale: number;
  /** 离摄像机的深度（米）；≤ 0.5 表示在镜头后面，不该画 */
  depth: number;
}

export function makeCamera(W: number, H: number): Camera {
  return { cx: W / 2, horizon: Math.round(H * 0.25), focal: W * 1.5, camBack: 9, camH: 4.4 };
}

export function project(cam: Camera, x: number, y: number, z = 0): Projected {
  const depth = y + cam.camBack;
  const d = Math.max(0.5, depth);
  const scale = cam.focal / d;
  return { x: cam.cx + x * scale, y: cam.horizon + (cam.camH - z) * scale, scale, depth };
}
