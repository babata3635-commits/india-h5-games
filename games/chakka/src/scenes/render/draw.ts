/**
 * 用 Graphics 画的部分：各场地配色表和俯视小地图（击球后的大地图也是它）。
 * 3D 视角里的场地、角色、球都是精灵，见 stage.ts。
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
    grassA: 0xc8ae80,
    grassB: 0xbfa474,
    pitch: 0xe3cd9c,
    rope: 0xffffff,
    night: false,
  },
  maidan: {
    skyTop: 0x4aa8f0,
    skyBottom: 0xcdeaff,
    far: 0x5f8f5a,
    grassA: 0x62b451,
    grassB: 0x55a546,
    pitch: 0xdcc890,
    rope: 0xffffff,
    night: false,
  },
  rooftop: {
    skyTop: 0x4b2a7a,
    skyBottom: 0xff9a56,
    far: 0x4a3560,
    grassA: 0x97939e,
    grassB: 0x8b8794,
    pitch: 0x3f8e5a,
    rope: 0xffd166,
    night: false,
  },
  coastal: {
    skyTop: 0x2aa9e0,
    skyBottom: 0xbff0ff,
    far: 0x2f86c9,
    grassA: 0x8cc46a,
    grassB: 0x7fb85e,
    pitch: 0xe8d8a8,
    rope: 0xff6b6b,
    night: false,
  },
  hill: {
    skyTop: 0x7fc8ff,
    skyBottom: 0xe8f6ff,
    far: 0x3f7a5a,
    grassA: 0x4caf55,
    grassB: 0x3f9f4a,
    pitch: 0xcfc690,
    rope: 0xffffff,
    night: false,
  },
  stadium: {
    skyTop: 0x050b24,
    skyBottom: 0x1a2a5c,
    far: 0x1c2748,
    grassA: 0x3a9a4e,
    grassB: 0x2f8a45,
    pitch: 0xd8c690,
    rope: 0xffd166,
    night: true,
  },
};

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
  /** 场地配色（草地条纹）和对手队服颜色 */
  palette?: Palette;
  team?: number;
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
  const ew = venue.square * 2 * k;
  const eh = venue.straight * 2 * k;
  const pal = o.palette;
  const gA = pal ? pal.grassA : 0x5fae4f;
  const gB = pal ? pal.grassB : 0x55a246;
  // 外框 + 阴影
  g.fillStyle(0x0b1b33, 0.5).fillEllipse(cx, cy + 6, ew + 22, eh + 22);
  g.fillStyle(0x1d2b53, 1).fillEllipse(cx, cy, ew + 18, eh + 18);
  // 草地：一圈圈修剪纹
  for (let i = 0; i < 9; i++) {
    const f = 1 - i * 0.11;
    g.fillStyle(i % 2 ? gA : gB, 1).fillEllipse(cx, cy, ew * f, eh * f);
  }
  g.lineStyle(Math.max(2, radius * 0.02), pal?.rope ?? 0xffffff, 0.95).strokeEllipse(
    cx,
    cy,
    ew,
    eh,
  );
  const ring = Math.min(PITCH.ringRadius, Math.min(venue.square, venue.straight) - 6);
  for (let a = 0; a < 360; a += 10) {
    const r = (a * Math.PI) / 180;
    g.fillStyle(0xffffff, 0.55).fillCircle(
      cx + Math.cos(r) * ring * k,
      cy + Math.sin(r) * ring * k,
      Math.max(1, radius * 0.008),
    );
  }
  g.fillStyle(pal?.pitch ?? 0xd8c48e, 1).fillRoundedRect(
    sx(-1.6),
    sy(PITCH.bowlStumpsY + 1),
    3.2 * k,
    (PITCH.length + 2) * k,
    2,
  );
  if (o.aimDeg !== undefined && o.aimDeg !== null) {
    const d = dirVec(o.aimDeg);
    const r = boundaryDist(venue, o.aimDeg);
    g.lineStyle(Math.max(3, radius * 0.04), 0xffc93c, 0.85).lineBetween(
      sx(0),
      sy(0),
      sx(d.x * r),
      sy(d.y * r),
    );
  }
  const fr = Math.max(4, radius * 0.032);
  for (const f of fielders) {
    let fx = f.x;
    let fy = f.y;
    if (o.chaser && o.chaser.id === f.id) {
      fx += (o.chaser.to.x - f.x) * o.chaser.k;
      fy += (o.chaser.to.y - f.y) * o.chaser.k;
    }
    const col =
      f.role === 'keeper' ? 0x0f766e : f.role === 'bowler' ? 0x93c5fd : (o.team ?? 0x1d4ed8);
    g.fillStyle(0x0b1b33, 0.35).fillCircle(sx(fx), sy(fy) + 2, fr + 2);
    g.fillStyle(0xffffff, 1).fillCircle(sx(fx), sy(fy), fr + 2);
    g.fillStyle(o.movedId === f.id ? 0xff3b30 : col, 1).fillCircle(sx(fx), sy(fy), fr);
  }
  // 击球手
  g.fillStyle(0xffffff, 1).fillCircle(sx(0), sy(0), fr + 2);
  g.fillStyle(0xffc93c, 1).fillCircle(sx(0), sy(0), fr);
  if (o.path && o.path.length > 1) {
    let last = o.path[0]!;
    const pts: Array<{ x: number; y: number }> = [];
    for (const s of o.path) {
      if (o.t !== undefined && s.t > o.t) break;
      pts.push({ x: sx(s.x), y: sy(s.y) });
      last = s;
    }
    for (const [w, a, c] of [
      [radius * 0.05, 0.25, 0xffc93c],
      [radius * 0.018, 0.95, 0xffffff],
    ] as const) {
      g.lineStyle(Math.max(2, w), c, a);
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.strokePath();
    }
    // 球：越高画得越大，影子留在地面
    const br = Math.max(3, radius * 0.024) * (1 + Math.min(1.2, last.z / 14));
    g.fillStyle(0x000000, 0.3).fillCircle(sx(last.x), sy(last.y), br * 0.8);
    g.fillStyle(0xffffff, 1).fillCircle(sx(last.x), sy(last.y) - last.z * k * 0.5, br + 2);
    g.fillStyle(0xd62828, 1).fillCircle(sx(last.x), sy(last.y) - last.z * k * 0.5, br);
  }
}
