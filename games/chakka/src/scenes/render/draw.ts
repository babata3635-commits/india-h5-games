/**
 * 占位渲染：全部用 Phaser Graphics 画（之后换成正式美术时，只需要替换这个文件里的函数，
 * GameScene 只调用 drawXxx，不直接碰图形细节）。
 */
import type Phaser from 'phaser';
import {
  PITCH,
  boundaryDist,
  dirVec,
  type Fielder,
  type Venue,
  type VenueId,
} from '../../logic/field';
import type { PathSample } from '../../logic/flight';
import { project, type Camera } from './projection';

type G = Phaser.GameObjects.Graphics;

export interface Palette {
  skyTop: number;
  skyBottom: number;
  far: number;
  grassA: number;
  grassB: number;
  pitch: number;
  rope: number;
  night: boolean;
}

export const PALETTES: Record<VenueId, Palette> = {
  gully: {
    skyTop: 0x6ec3f4,
    skyBottom: 0xfde2a7,
    far: 0xc98b5e,
    grassA: 0xb99b6b,
    grassB: 0xae9060,
    pitch: 0xd9c08f,
    rope: 0xffffff,
    night: false,
  },
  maidan: {
    skyTop: 0x4aa8f0,
    skyBottom: 0xcdeaff,
    far: 0x5f8f5a,
    grassA: 0x5fae4f,
    grassB: 0x55a246,
    pitch: 0xd8c48e,
    rope: 0xffffff,
    night: false,
  },
  rooftop: {
    skyTop: 0x4b2a7a,
    skyBottom: 0xff9a56,
    far: 0x4a3560,
    grassA: 0x8d8f99,
    grassB: 0x83858f,
    pitch: 0xb9a98a,
    rope: 0xffd166,
    night: false,
  },
  coastal: {
    skyTop: 0x2aa9e0,
    skyBottom: 0xbff0ff,
    far: 0x2f86c9,
    grassA: 0xdcc98a,
    grassB: 0xd2be7e,
    pitch: 0xe6d6a6,
    rope: 0xff6b6b,
    night: false,
  },
  hill: {
    skyTop: 0x7fc8ff,
    skyBottom: 0xe8f6ff,
    far: 0x3f7a5a,
    grassA: 0x3f9f4a,
    grassB: 0x379342,
    pitch: 0xc9c08a,
    rope: 0xffffff,
    night: false,
  },
  stadium: {
    skyTop: 0x050b24,
    skyBottom: 0x1a2a5c,
    far: 0x1c2748,
    grassA: 0x2f8f45,
    grassB: 0x298640,
    pitch: 0xd2c08c,
    rope: 0xffd166,
    night: true,
  },
};

function quad(g: G, cam: Camera, x0: number, x1: number, y0: number, y1: number) {
  const a = project(cam, x0, y0);
  const b = project(cam, x1, y0);
  const c = project(cam, x1, y1);
  const d = project(cam, x0, y1);
  g.fillPoints(
    [
      { x: a.x, y: a.y },
      { x: b.x, y: b.y },
      { x: c.x, y: c.y },
      { x: d.x, y: d.y },
    ],
    true,
  );
}

/** 静态背景：天空、远景看台、草地条纹、边界绳、球道、两端三柱门线。只在进场时画一次。 */
export function drawBackdrop(g: G, cam: Camera, W: number, H: number, venue: Venue) {
  const p = PALETTES[venue.id];
  g.clear();
  g.fillGradientStyle(p.skyTop, p.skyTop, p.skyBottom, p.skyBottom, 1);
  g.fillRect(0, 0, W, cam.horizon);
  // 远景（看台/楼房/山/海）占位：一条色带 + 起伏
  g.fillStyle(p.far, 1);
  g.fillRect(0, cam.horizon - 46, W, 50);
  for (let i = 0; i < 12; i++) {
    const w = W / 12;
    g.fillRect(i * w, cam.horizon - 46 - ((i * 37) % 5) * 9, w - 6, 40);
  }
  if (p.night) {
    // 灯塔
    for (const lx of [W * 0.12, W * 0.88]) {
      g.fillStyle(0x8892b0, 1).fillRect(lx - 4, cam.horizon - 190, 8, 150);
      g.fillStyle(0xfff6c8, 1).fillRect(lx - 34, cam.horizon - 214, 68, 30);
      g.fillStyle(0xfff6c8, 0.12).fillCircle(lx, cam.horizon - 200, 90);
    }
  }
  // 草地：先整片铺到地平线，再按深度画横向条纹
  g.fillStyle(p.grassB, 1).fillRect(0, cam.horizon, W, H - cam.horizon);
  const far = boundaryDist(venue, 0) + 6;
  const stripes = 14;
  for (let i = 0; i < stripes; i++) {
    const y0 = -cam.camBack + 1 + ((far + cam.camBack) * i) / stripes;
    const y1 = -cam.camBack + 1 + ((far + cam.camBack) * (i + 1)) / stripes;
    g.fillStyle(i % 2 ? p.grassA : p.grassB, 1);
    const a = project(cam, 0, y1);
    const b = project(cam, 0, y0);
    g.fillRect(0, a.y, W, Math.max(1, b.y - a.y) + 1);
  }
  g.fillStyle(p.grassA, 1).fillRect(0, project(cam, 0, -cam.camBack + 1).y, W, H);
  // 边界绳（只画镜头前方的部分）
  g.lineStyle(5, p.rope, 0.9);
  g.beginPath();
  let started = false;
  for (let deg = -100; deg <= 100; deg += 4) {
    const d = dirVec(deg);
    const r = boundaryDist(venue, deg);
    const s = project(cam, d.x * r, d.y * r);
    if (s.depth < 1) continue;
    if (started) g.lineTo(s.x, s.y);
    else g.moveTo(s.x, s.y);
    started = true;
  }
  g.strokePath();
  drawPitch(g, cam, p);
}

export function drawPitch(g: G, cam: Camera, p: Palette) {
  const hw = PITCH.width / 2;
  g.fillStyle(p.pitch, 1);
  quad(g, cam, -hw, hw, PITCH.batStumpsY - 0.6, PITCH.bowlStumpsY + 0.6);
  // 击球线 / 回击线
  g.fillStyle(0xffffff, 0.95);
  quad(g, cam, -hw, hw, -0.04, 0.04);
  quad(g, cam, -hw, hw, PITCH.releaseY - 0.04, PITCH.releaseY + 0.04);
  quad(g, cam, -1.32, 1.32, PITCH.batStumpsY - 0.03, PITCH.batStumpsY + 0.03);
  quad(g, cam, -1.32, 1.32, PITCH.bowlStumpsY - 0.03, PITCH.bowlStumpsY + 0.03);
}

/** 三柱门。fallen = 被击倒（出局动画） */
export function drawStumps(g: G, cam: Camera, y: number, fallen = false) {
  for (const sx of [-PITCH.stumpHalfWidth, 0, PITCH.stumpHalfWidth]) {
    const a = project(cam, sx, y, 0);
    const b = fallen
      ? project(cam, sx * 4 + 0.15, y - 0.3, 0.25)
      : project(cam, sx, y, PITCH.stumpHeight);
    g.lineStyle(Math.max(2, a.scale * 0.04), 0xf7e3b0, 1);
    g.lineBetween(a.x, a.y, b.x, b.y);
  }
}

/** 球 + 地面影子。 */
export function drawBall(
  g: G,
  cam: Camera,
  pos: { x: number; y: number; z: number },
  color = 0xd62828,
) {
  const s = project(cam, pos.x, pos.y, pos.z);
  if (s.depth < 0.6) return;
  const sh = project(cam, pos.x, pos.y, 0);
  const r = Math.max(3.5, s.scale * 0.075);
  g.fillStyle(0x000000, 0.28).fillEllipse(sh.x, sh.y, r * 2.2, r * 0.9);
  g.fillStyle(color, 1).fillCircle(s.x, s.y, r);
  g.fillStyle(0xffffff, 0.55).fillCircle(s.x - r * 0.3, s.y - r * 0.3, r * 0.3);
}

/** 落点标记。revealed（用了 hint）时更早、更醒目。 */
export function drawPitchMarker(
  g: G,
  cam: Camera,
  pitch: { x: number; y: number },
  alpha: number,
  revealed: boolean,
) {
  const s = project(cam, pitch.x, pitch.y, 0);
  const rx = s.scale * (revealed ? 0.34 : 0.26);
  g.lineStyle(revealed ? 5 : 3, revealed ? 0xffc93c : 0xffffff, alpha);
  g.strokeEllipse(s.x, s.y, rx * 2, rx * 0.8);
  if (revealed) g.fillStyle(0xffc93c, alpha * 0.35).fillEllipse(s.x, s.y, rx * 2, rx * 0.8);
}

/** 简单小人（占位）：身体 + 头。返回脚的位置。 */
export function drawFigure(
  g: G,
  cam: Camera,
  x: number,
  y: number,
  color: number,
  height = 1.75,
  lean = 0,
) {
  const foot = project(cam, x, y, 0);
  if (foot.depth < 0.8) return foot;
  const h = height * foot.scale;
  const w = 0.5 * foot.scale;
  g.fillStyle(0x000000, 0.22).fillEllipse(foot.x, foot.y, w * 1.5, w * 0.45);
  g.fillStyle(color, 1).fillRoundedRect(
    foot.x - w / 2 + lean * w,
    foot.y - h * 0.8,
    w,
    h * 0.8,
    w * 0.3,
  );
  g.fillStyle(0x8d5a3b, 1).fillCircle(foot.x + lean * w * 1.4, foot.y - h * 0.9, w * 0.36);
  return foot;
}

/** 投手助跑占位：progress 0..1 从远处跑到出手点。 */
export function drawBowler(
  g: G,
  cam: Camera,
  progress: number,
  releaseX: number,
  color = 0x1d4ed8,
) {
  const y = PITCH.releaseY + 0.6 + (1 - progress) * 9;
  const foot = drawFigure(g, cam, releaseX + 0.2, y, color, 1.85);
  // 出手瞬间举起的手臂
  if (progress > 0.8) {
    const top = project(cam, releaseX, y, 2.15);
    g.lineStyle(Math.max(2, foot.scale * 0.09), color, 1);
    g.lineBetween(foot.x, foot.y - foot.scale * 1.4, top.x, top.y);
  }
}

/** 击球手占位：站在腿侧，球棒按 swing 0..1 挥向 aimDeg。 */
export function drawBatter(g: G, cam: Camera, swing: number, aimDeg: number, hot: boolean) {
  const foot = drawFigure(g, cam, -0.55, -0.25, hot ? 0xff7b00 : 0xf4f4f8, 1.75, 0.1);
  const s = foot.scale;
  const hand = { x: foot.x + s * 0.3, y: foot.y - s * 0.85 };
  // 预备姿势：球棒斜向后上；挥棒：甩向瞄准方向
  const rest = -2.3;
  const target = -Math.PI / 2 + (aimDeg * Math.PI) / 180;
  const ang = rest + (target - rest) * swing;
  const len = s * 0.95;
  g.lineStyle(Math.max(4, s * 0.11), 0xe9c46a, 1);
  g.lineBetween(hand.x, hand.y, hand.x + Math.cos(ang) * len, hand.y + Math.sin(ang) * len);
  if (hot) g.lineStyle(3, 0xffc93c, 0.8).strokeCircle(foot.x, foot.y - s * 0.9, s * 0.75);
}

/** 3D 视角里的守场员（只画镜头前方的） */
export function drawFielders3D(g: G, cam: Camera, fielders: readonly Fielder[], color = 0x1d4ed8) {
  const sorted = [...fielders].filter((f) => f.role !== 'bowler').sort((a, b) => b.y - a.y);
  for (const f of sorted) {
    if (f.y + cam.camBack < 2) continue;
    drawFigure(g, cam, f.x, f.y, f.role === 'keeper' ? 0x0f766e : color, 1.75);
  }
}

export interface RadarOpts {
  /** 球的轨迹和当前时间 */
  path?: readonly PathSample[];
  t?: number;
  /** 追球的守场员和他的目标点、进度 0..1 */
  chaser?: { id: number; to: { x: number; y: number }; k: number };
  /** 被 AI 挪过位置的守场员（高亮） */
  movedId?: number | null;
  /** 玩家滑动时的瞄准方向预览 */
  aimDeg?: number | null;
  night?: boolean;
}

/**
 * 俯视小地图 / 击球后的大地图：边界、30 码圈、球道、守场员、球的轨迹。
 * (cx, cy) 是球道中点在屏幕上的位置，radius 是边界长轴对应的像素。
 */
export function drawRadar(
  g: G,
  cx: number,
  cy: number,
  radius: number,
  venue: Venue,
  fielders: readonly Fielder[],
  o: RadarOpts = {},
) {
  const k = radius / Math.max(venue.square, venue.straight);
  const sx = (x: number) => cx + x * k;
  const sy = (y: number) => cy - (y - PITCH.centerY) * k;
  g.fillStyle(0x0b1b33, 0.55).fillEllipse(
    cx,
    cy,
    venue.square * 2 * k + 14,
    venue.straight * 2 * k + 14,
  );
  g.fillStyle(o.night ? 0x2f8f45 : 0x4fae52, 1).fillEllipse(
    cx,
    cy,
    venue.square * 2 * k,
    venue.straight * 2 * k,
  );
  g.lineStyle(3, 0xffffff, 0.9).strokeEllipse(cx, cy, venue.square * 2 * k, venue.straight * 2 * k);
  const ring = Math.min(PITCH.ringRadius, Math.min(venue.square, venue.straight) - 6);
  g.lineStyle(2, 0xffffff, 0.35).strokeCircle(cx, cy, ring * k);
  g.fillStyle(0xd8c48e, 1).fillRect(sx(-1.5), sy(PITCH.bowlStumpsY), 3 * k, PITCH.length * k);
  if (o.aimDeg !== undefined && o.aimDeg !== null) {
    const d = dirVec(o.aimDeg);
    const r = boundaryDist(venue, o.aimDeg);
    g.lineStyle(4, 0xffc93c, 0.85).lineBetween(sx(0), sy(0), sx(d.x * r), sy(d.y * r));
  }
  if (o.path && o.path.length > 1) {
    g.lineStyle(Math.max(2, radius * 0.012), 0xffffff, 0.8);
    g.beginPath();
    g.moveTo(sx(o.path[0]!.x), sy(o.path[0]!.y));
    let last = o.path[0]!;
    for (const s of o.path) {
      if (o.t !== undefined && s.t > o.t) break;
      g.lineTo(sx(s.x), sy(s.y));
      last = s;
    }
    g.strokePath();
    // 球：越高画得越大，影子留在地面
    const br = Math.max(3, radius * 0.022) * (1 + Math.min(1.2, last.z / 14));
    g.fillStyle(0x000000, 0.3).fillCircle(sx(last.x), sy(last.y), br * 0.8);
    g.fillStyle(0xd62828, 1).fillCircle(sx(last.x), sy(last.y) - last.z * k * 0.5, br);
  }
  const fr = Math.max(4, radius * 0.03);
  for (const f of fielders) {
    let fx = f.x;
    let fy = f.y;
    if (o.chaser && o.chaser.id === f.id) {
      fx += (o.chaser.to.x - f.x) * o.chaser.k;
      fy += (o.chaser.to.y - f.y) * o.chaser.k;
    }
    const col = f.role === 'keeper' ? 0x0f766e : f.role === 'bowler' ? 0x93c5fd : 0x1d4ed8;
    g.fillStyle(0xffffff, 1).fillCircle(sx(fx), sy(fy), fr + 2);
    g.fillStyle(o.movedId === f.id ? 0xff3b30 : col, 1).fillCircle(sx(fx), sy(fy), fr);
  }
  // 击球手
  g.fillStyle(0xffc93c, 1).fillCircle(sx(0), sy(0), fr);
}
