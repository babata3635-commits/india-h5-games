/**
 * 球场几何（俯视，单位：米）。
 *
 * 坐标系：击球手的击球点（击球线中点）是原点；
 *   +y 指向投手一端（沿球道向前），+x 是右手击球手的 off side（从击球手身后看是右边），
 *   −x 是 leg side。z 是离地高度。
 * 方向角 deg：0° = 正前方（直线球道方向），顺时针为正 → +90° 正 off 侧（point），
 *   −90° 正 leg 侧（square leg），±180° 正后方（守门员）。
 */
import { clamp } from './rng';

export interface Vec2 {
  x: number;
  y: number;
}

export const PITCH = {
  /** 两端三柱门之间 */
  length: 20.12,
  /** 击球线到三柱门 */
  crease: 1.22,
  width: 3.05,
  stumpHeight: 0.71,
  stumpHalfWidth: 0.114,
  /** 击球手一端的三柱门 */
  batStumpsY: -1.22,
  /** 投手一端的三柱门 */
  bowlStumpsY: 18.9,
  /** 出手点（投手一端的击球线上方） */
  releaseY: 17.68,
  /** 椭圆边界的中心 = 球道中点 */
  centerY: 8.84,
  /** 30 码圈半径（以球道中点为圆心的近似） */
  ringRadius: 27.4,
} as const;

export const DEG = Math.PI / 180;

export function normDeg(a: number): number {
  let d = a % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}
export function dirVec(deg: number): Vec2 {
  return { x: Math.sin(deg * DEG), y: Math.cos(deg * DEG) };
}
export function angleOf(p: Vec2): number {
  return Math.atan2(p.x, p.y) / DEG;
}
export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
export function polar(deg: number, r: number): Vec2 {
  const d = dirVec(deg);
  return { x: d.x * r, y: d.y * r };
}
/** 两个方向之间的最小夹角（0..180） */
export function angleGap(a: number, b: number): number {
  return Math.abs(normDeg(a - b));
}

/** 击球落点区域（解说、AI 统计倾向、UI 提示都用它）。 */
export type Region =
  | 'straight'
  | 'long_off'
  | 'extra_cover'
  | 'cover'
  | 'point'
  | 'third_man'
  | 'long_on'
  | 'mid_wicket'
  | 'square_leg'
  | 'fine_leg';

/** 各区域的角度范围 [from, to)（度） */
export const REGIONS: ReadonlyArray<{ id: Region; from: number; to: number; side: Side }> = [
  { id: 'straight', from: -10, to: 10, side: 'straight' },
  { id: 'long_off', from: 10, to: 28, side: 'off' },
  { id: 'extra_cover', from: 28, to: 48, side: 'off' },
  { id: 'cover', from: 48, to: 72, side: 'off' },
  { id: 'point', from: 72, to: 112, side: 'off' },
  { id: 'third_man', from: 112, to: 180.001, side: 'off' },
  { id: 'long_on', from: -28, to: -10, side: 'leg' },
  { id: 'mid_wicket', from: -68, to: -28, side: 'leg' },
  { id: 'square_leg', from: -112, to: -68, side: 'leg' },
  { id: 'fine_leg', from: -180.001, to: -112, side: 'leg' },
];
export type Side = 'off' | 'leg' | 'straight';

export function regionOf(deg: number): Region {
  const d = normDeg(deg);
  for (const r of REGIONS) if (d >= r.from && d < r.to) return r.id;
  return 'straight';
}
export function sideOf(deg: number): Side {
  const d = normDeg(deg);
  return Math.abs(d) < 10 ? 'straight' : d > 0 ? 'off' : 'leg';
}

// ───────────────────────── 场地 / 球场条件 ─────────────────────────

export type VenueId = 'gully' | 'maidan' | 'rooftop' | 'coastal' | 'hill' | 'stadium';

export interface Venue {
  id: VenueId;
  /** 边界椭圆半轴：square = 左右方向，straight = 前后方向（都从球道中点量） */
  square: number;
  straight: number;
  /** 旋转球落地后的转向倍率（尘土场地更转） */
  turn: number;
  /** 快球落地后的缝线偏移倍率（草多的场地更大） */
  seam: number;
  /** 空中摆动倍率（海风、傍晚） */
  swing: number;
  /** 弹跳倍率 */
  bounce: number;
  /** 露水：0..1。慢速球落地后不减速反而滑过来、弹得更低 */
  skid: number;
  /** 外场滚动减速度（m/s²）：水泥地快，沙地慢 */
  friction: number;
  /** 空气阻力倍率（山地空气稀薄 <1，球飞得更远） */
  drag: number;
}

export const VENUES: Record<VenueId, Venue> = {
  // 巷子：尘土、低弹、小场地
  gully: {
    id: 'gully',
    square: 40,
    straight: 37,
    turn: 1.35,
    seam: 0.8,
    swing: 0.7,
    bounce: 0.9,
    skid: 0,
    friction: 4.4,
    drag: 1,
  },
  // 大操场：标准条件
  maidan: {
    id: 'maidan',
    square: 50,
    straight: 48,
    turn: 1,
    seam: 1,
    swing: 1,
    bounce: 1,
    skid: 0,
    friction: 5.4,
    drag: 1,
  },
  // 黄昏天台：很小、水泥地弹得高、晚风有摆动
  rooftop: {
    id: 'rooftop',
    square: 37,
    straight: 35,
    turn: 1.1,
    seam: 0.9,
    swing: 1.2,
    bounce: 1.12,
    skid: 0,
    friction: 4.2,
    drag: 1,
  },
  // 海边：海风大摆动，沙地外场很慢
  coastal: {
    id: 'coastal',
    square: 52,
    straight: 49,
    turn: 0.9,
    seam: 0.9,
    swing: 1.4,
    bounce: 0.95,
    skid: 0,
    friction: 6.6,
    drag: 1.05,
  },
  // 山城：草皮绿、缝线偏移大，空气稀薄球飞得远
  hill: {
    id: 'hill',
    square: 55,
    straight: 52,
    turn: 0.7,
    seam: 1.4,
    swing: 1.15,
    bounce: 1.08,
    skid: 0,
    friction: 5.6,
    drag: 0.86,
  },
  // 夜间体育场：露水，旋转变小、慢速球打滑，外场快
  stadium: {
    id: 'stadium',
    square: 59,
    straight: 56,
    turn: 0.75,
    seam: 1,
    swing: 1,
    bounce: 1,
    skid: 1,
    friction: 4.7,
    drag: 1,
  },
};
export const VENUE_ORDER: VenueId[] = ['gully', 'maidan', 'rooftop', 'coastal', 'hill', 'stadium'];

/** 点是否已经出界。 */
export function isBeyondBoundary(v: Venue, p: Vec2): boolean {
  const nx = p.x / v.square;
  const ny = (p.y - PITCH.centerY) / v.straight;
  return nx * nx + ny * ny >= 1;
}

/** 从击球手沿 deg 方向到边界的距离。 */
export function boundaryDist(v: Venue, deg: number): number {
  const d = dirVec(deg);
  // (d.x r / a)² + ((d.y r − c) / b)² = 1 → 二次方程
  const a = v.square;
  const b = v.straight;
  const c = PITCH.centerY;
  const A = (d.x * d.x) / (a * a) + (d.y * d.y) / (b * b);
  const B = (-2 * d.y * c) / (b * b);
  const C = (c * c) / (b * b) - 1;
  return (-B + Math.sqrt(B * B - 4 * A * C)) / (2 * A);
}

export function insideRing(p: Vec2): boolean {
  return Math.hypot(p.x, p.y - PITCH.centerY) <= PITCH.ringRadius;
}

// ───────────────────────── 守场员站位 ─────────────────────────

export type PositionId =
  | 'slip'
  | 'gully'
  | 'short_third'
  | 'point'
  | 'cover'
  | 'extra_cover'
  | 'mid_off'
  | 'mid_on'
  | 'mid_wicket'
  | 'square_leg'
  | 'short_fine'
  | 'third_man'
  | 'deep_point'
  | 'deep_cover'
  | 'long_off'
  | 'long_on'
  | 'deep_mid_wicket'
  | 'deep_square'
  | 'fine_leg';

/** 站位：方向角 + 离击球手的距离（r = 0 表示贴着边界内侧站） */
export const POSITIONS: Record<PositionId, { deg: number; r: number }> = {
  slip: { deg: 166, r: 11 },
  gully: { deg: 138, r: 12 },
  short_third: { deg: 140, r: 22 },
  point: { deg: 88, r: 22 },
  cover: { deg: 55, r: 24 },
  extra_cover: { deg: 36, r: 26 },
  mid_off: { deg: 16, r: 28 },
  mid_on: { deg: -16, r: 28 },
  mid_wicket: { deg: -52, r: 24 },
  square_leg: { deg: -88, r: 21 },
  short_fine: { deg: -140, r: 20 },
  third_man: { deg: 148, r: 0 },
  deep_point: { deg: 95, r: 0 },
  deep_cover: { deg: 58, r: 0 },
  long_off: { deg: 17, r: 0 },
  long_on: { deg: -17, r: 0 },
  deep_mid_wicket: { deg: -52, r: 0 },
  deep_square: { deg: -92, r: 0 },
  fine_leg: { deg: -148, r: 0 },
};

/** 深位被“收进圈内”时改站的近位 */
const RING_FALLBACK: Partial<Record<PositionId, PositionId>> = {
  third_man: 'short_third',
  deep_point: 'point',
  deep_cover: 'cover',
  long_off: 'mid_off',
  long_on: 'mid_on',
  deep_mid_wicket: 'mid_wicket',
  deep_square: 'square_leg',
  fine_leg: 'short_fine',
};

export type FieldPreset =
  'attacking' | 'balanced' | 'spread' | 'off_heavy' | 'leg_heavy' | 'spin_ring' | 'death';

/** 每套阵型 9 个外场员；越靠后的深位在 maxDeep 不够时越先被收回圈内 */
export const FIELD_PRESETS: Record<FieldPreset, PositionId[]> = {
  attacking: [
    'slip',
    'gully',
    'point',
    'cover',
    'mid_off',
    'mid_on',
    'mid_wicket',
    'square_leg',
    'fine_leg',
  ],
  balanced: [
    'slip',
    'point',
    'cover',
    'mid_off',
    'mid_on',
    'mid_wicket',
    'square_leg',
    'third_man',
    'fine_leg',
  ],
  spread: [
    'point',
    'cover',
    'mid_wicket',
    'short_fine',
    'long_off',
    'long_on',
    'deep_mid_wicket',
    'deep_cover',
    'deep_square',
  ],
  off_heavy: [
    'slip',
    'short_third',
    'point',
    'cover',
    'extra_cover',
    'mid_off',
    'mid_on',
    'deep_cover',
    'fine_leg',
  ],
  leg_heavy: [
    'point',
    'cover',
    'mid_on',
    'mid_wicket',
    'square_leg',
    'short_fine',
    'deep_mid_wicket',
    'deep_square',
    'long_on',
  ],
  spin_ring: [
    'slip',
    'point',
    'cover',
    'mid_off',
    'mid_on',
    'mid_wicket',
    'square_leg',
    'long_on',
    'deep_mid_wicket',
  ],
  death: [
    'point',
    'cover',
    'mid_wicket',
    'short_fine',
    'long_off',
    'long_on',
    'deep_mid_wicket',
    'deep_square',
    'third_man',
  ],
};

export type FielderRole = 'field' | 'keeper' | 'bowler';

export interface Fielder {
  /** 0..8 外场员，9 守门员，10 投手 */
  id: number;
  role: FielderRole;
  pos: PositionId | 'keeper' | 'bowler';
  x: number;
  y: number;
  deep: boolean;
}

export function positionPoint(pos: PositionId, venue: Venue): Vec2 {
  const p = POSITIONS[pos];
  // 贴边界的深位：站在边界内 4 米
  const r =
    p.r > 0 ? Math.min(p.r, boundaryDist(venue, p.deg) - 5) : boundaryDist(venue, p.deg) - 4;
  return polar(p.deg, r);
}

/**
 * 摆出一套阵型：9 个外场员 + 守门员 + 投手（投手随球动作结束后站在球道前段）。
 * maxDeep = 允许站在圈外的最多人数（前期关卡少，等于白送边界球）。
 */
export function buildField(
  preset: FieldPreset | PositionId[],
  venue: Venue,
  maxDeep: number,
  keeperBack: boolean,
): Fielder[] {
  const list = typeof preset === 'string' ? FIELD_PRESETS[preset] : preset;
  const out: Fielder[] = [];
  let deepCount = 0;
  const used = new Set<PositionId>();
  list.forEach((raw, i) => {
    let pos = raw;
    let isDeep = POSITIONS[pos].r === 0;
    if (isDeep && deepCount >= maxDeep) {
      const fb = RING_FALLBACK[pos] ?? 'cover';
      pos = used.has(fb) ? pos : fb;
      isDeep = POSITIONS[pos].r === 0 && used.has(fb);
    }
    let p = positionPoint(pos, venue);
    if (isDeep && deepCount >= maxDeep) {
      // 近位也被占了：站在 3/5 深度
      p = polar(POSITIONS[pos].deg, boundaryDist(venue, POSITIONS[pos].deg) * 0.6);
      isDeep = false;
    }
    if (isDeep) deepCount += 1;
    used.add(pos);
    out.push({ id: i, role: 'field', pos, x: p.x, y: p.y, deep: isDeep });
  });
  out.push({
    id: 9,
    role: 'keeper',
    pos: 'keeper',
    x: 0.15,
    y: keeperBack ? -clamp(venue.straight * 0.2, 7, 10) : -2.4,
    deep: false,
  });
  // 投手出手后顺势跑到球道外侧，不会正好挡住直线球
  out.push({ id: 10, role: 'bowler', pos: 'bowler', x: 1.9, y: 14.5, deep: false });
  return out;
}
