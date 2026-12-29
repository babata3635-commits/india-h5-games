/**
 * Sadak Rush 的赛道（纯逻辑，不依赖 Phaser）：经典伪 3D 赛车那种“一段一段”的路。
 *
 * 赛道坐标：z = 沿路的距离（米），x = 横向位置，单位是“半个路宽”（-1 左路沿，+1 右路沿，
 * |x| > 1 是路肩）。一段长 SEG_LEN 米；每段有 curve（弯度）和 y1 / y2（这段起点、终点的海拔，米）。
 *
 * 渲染层怎么用 curve：从摄像机所在的段往远处一段段画，每段 `x += dx; dx += seg.curve * CURVE_DX`
 * （x、dx 单位是米，就是经典做法里的二阶累加）。curve = 1000 / 转弯半径（米），正 = 往右弯；
 * 常见范围 -6.5 … 6.5。画面上想夸张一点可以自己再乘个系数，逻辑不受影响。
 *
 * 路是用缓入 / 保持 / 缓出的小块（PieceDef）拼出来的；路边的树、牌子、里程碑等按种子摆好，
 * 只跟 TrackDef 有关。无尽模式的赛道是一块一块（chunk）往后接的：ensure(z) 保证 z 之前的路都已经生成。
 */
import { makeRng, mixSeed, type Rng } from '../../../_kit/src/td';

/** 一段路的长度（米）。 */
export const SEG_LEN = 5;
/** 一条车道的宽度（米）。路的半宽 = lanes × LANE_W / 2。 */
export const LANE_W = 3.5;
/** 渲染层累加弯道用：`dx += seg.curve * CURVE_DX`（米 / 段）。 */
export const CURVE_DX = (SEG_LEN * SEG_LEN) / 1000;
/** 终点线后面多铺的一截路（米），冲线后滑行用。 */
export const RUNOFF = 500;
/** 路肩能开出去多远（米，从路沿算）。 */
export const SHOULDER = 6;

export type Zone =
  | 'fields'
  | 'city'
  | 'coast'
  | 'ghat'
  | 'desert'
  | 'night'
  | 'monsoon'
  | 'snow'
  | 'diwali'
  | 'neon';
/** 第一批六种地貌（无尽模式只用这六种，素材都在首次加载的图集里）。 */
export const ZONES: Zone[] = ['fields', 'city', 'coast', 'ghat', 'desert', 'night'];
/** 第 51 关起的新地貌：素材在第二张图集 sadak2 里，按需下载。 */
export const PART2_ZONES: Zone[] = ['monsoon', 'snow', 'diwali', 'neon'];

export type SpriteKind =
  | 'tree'
  | 'palm'
  | 'bush'
  | 'rock'
  | 'cactus'
  | 'pole'
  | 'lamp'
  | 'sign'
  | 'milestone'
  | 'chevron'
  | 'billboard'
  | 'dhaba'
  | 'hut'
  | 'building'
  | 'barrier'
  // 第 51 关起（sadak2 图集）
  | 'banana'
  | 'stall'
  | 'pine'
  | 'snowrock'
  | 'flags'
  | 'diyapost'
  | 'lithouse'
  | 'lantern'
  | 'neonsign'
  | 'neonlamp'
  | 'tower';

/** 路边物体：w = 碰撞宽度（米，树只算树干），solid = 撞上算不算事故，near / far = 离路沿多远（米）。 */
export const SPRITES: Record<
  SpriteKind,
  { w: number; solid: boolean; near: number; far: number; desc: string }
> = {
  tree: { w: 0.9, solid: true, near: 2.5, far: 14, desc: '大树（榕树 / 楝树）' },
  palm: { w: 0.6, solid: true, near: 2.5, far: 12, desc: '椰子树' },
  bush: { w: 1.6, solid: false, near: 1.5, far: 10, desc: '灌木：压过去没事' },
  rock: { w: 1.8, solid: true, near: 2.5, far: 9, desc: '石头' },
  cactus: { w: 0.8, solid: true, near: 2.5, far: 10, desc: '仙人掌' },
  pole: { w: 0.4, solid: true, near: 2, far: 4, desc: '电线杆' },
  lamp: { w: 0.4, solid: true, near: 1.8, far: 2.2, desc: '路灯' },
  sign: { w: 1.2, solid: true, near: 2, far: 4, desc: '路牌' },
  milestone: { w: 0.6, solid: true, near: 1.6, far: 1.8, desc: '里程碑（黄白相间），每公里一块' },
  chevron: { w: 1, solid: true, near: 2, far: 2.4, desc: '急弯外侧的箭头牌' },
  billboard: { w: 1.2, solid: true, near: 5, far: 10, desc: '大广告牌（只算立柱）' },
  dhaba: { w: 6, solid: true, near: 7, far: 12, desc: '路边小饭馆 / 茶摊' },
  hut: { w: 4, solid: true, near: 7, far: 14, desc: '小屋' },
  building: { w: 8, solid: true, near: 8, far: 14, desc: '楼房' },
  barrier: { w: 2.4, solid: true, near: 1.6, far: 1.8, desc: '山路外侧的护栏 / 石墩' },
  banana: { w: 0.7, solid: true, near: 2.5, far: 12, desc: '芭蕉树（季风）' },
  stall: { w: 5, solid: true, near: 6, far: 10, desc: '搭雨棚的路边茶摊（季风）' },
  pine: { w: 0.8, solid: true, near: 2.5, far: 14, desc: '雪松（雪山）' },
  snowrock: { w: 2, solid: true, near: 2.5, far: 9, desc: '积雪的石头（雪山）' },
  flags: { w: 0.4, solid: true, near: 2, far: 5, desc: '挂经幡的杆子（雪山）' },
  diyapost: { w: 0.4, solid: true, near: 1.8, far: 2.2, desc: '挂油灯的灯杆（排灯节）' },
  lithouse: { w: 8, solid: true, near: 8, far: 14, desc: '挂满彩灯的楼（排灯节）' },
  lantern: { w: 0.4, solid: true, near: 2, far: 5, desc: '挂星形灯笼的杆子（排灯节）' },
  neonsign: { w: 1.2, solid: true, near: 5, far: 10, desc: '霓虹灯牌（霓虹高速）' },
  neonlamp: { w: 0.4, solid: true, near: 1.8, far: 2.2, desc: '霓虹路灯（霓虹高速）' },
  tower: { w: 8, solid: true, near: 9, far: 14, desc: '玻璃大楼（霓虹高速）' },
};

/** 各主题路边摆什么（权重）和多密（每段每侧出现的概率）。 */
const SCENERY: Record<Zone, { dens: number; kinds: [SpriteKind, number][]; lamps: boolean }> = {
  fields: {
    dens: 0.2,
    lamps: false,
    kinds: [
      ['tree', 5],
      ['bush', 4],
      ['pole', 1],
      ['sign', 1],
      ['hut', 1],
      ['dhaba', 0.6],
    ],
  },
  city: {
    dens: 0.26,
    lamps: true,
    kinds: [
      ['building', 5],
      ['billboard', 2],
      ['sign', 1.5],
      ['tree', 1.5],
      ['dhaba', 1],
      ['pole', 1],
    ],
  },
  coast: {
    dens: 0.2,
    lamps: false,
    kinds: [
      ['palm', 6],
      ['bush', 3],
      ['rock', 1],
      ['hut', 1],
      ['sign', 1],
      ['billboard', 0.6],
    ],
  },
  ghat: {
    dens: 0.22,
    lamps: false,
    kinds: [
      ['rock', 4],
      ['tree', 4],
      ['bush', 2],
      ['barrier', 2],
      ['sign', 1],
    ],
  },
  desert: {
    dens: 0.14,
    lamps: false,
    kinds: [
      ['cactus', 4],
      ['rock', 3],
      ['bush', 3],
      ['sign', 1],
      ['hut', 0.6],
      ['pole', 1],
    ],
  },
  night: {
    dens: 0.18,
    lamps: true,
    kinds: [
      ['tree', 4],
      ['dhaba', 1.5],
      ['billboard', 1.5],
      ['building', 1.5],
      ['bush', 2],
      ['sign', 1],
    ],
  },
  monsoon: {
    dens: 0.22,
    lamps: false,
    kinds: [
      ['banana', 5],
      ['tree', 3],
      ['stall', 1.2],
      ['bush', 3],
      ['hut', 1],
      ['pole', 1],
    ],
  },
  snow: {
    dens: 0.22,
    lamps: false,
    kinds: [
      ['pine', 6],
      ['snowrock', 3],
      ['flags', 1.5],
      ['barrier', 2],
      ['sign', 0.6],
    ],
  },
  diwali: {
    dens: 0.26,
    lamps: false,
    kinds: [
      ['lithouse', 5],
      ['lantern', 2],
      ['billboard', 1],
      ['dhaba', 1],
      ['tree', 1],
    ],
  },
  neon: {
    dens: 0.24,
    lamps: false,
    kinds: [
      ['tower', 5],
      ['neonsign', 2.5],
      ['barrier', 1],
      ['sign', 0.6],
    ],
  },
};
/** 这些地貌的路灯用专门的灯杆。 */
const LAMP_OF: Partial<Record<Zone, SpriteKind>> = { diwali: 'diyapost', neon: 'neonlamp' };

export interface RoadSprite {
  kind: SpriteKind;
  /** 横向位置（半路宽），|x| > 1。 */
  x: number;
}
export interface Segment {
  /** 第几段；这段覆盖 z ∈ [i × SEG_LEN, (i + 1) × SEG_LEN)。 */
  i: number;
  /** 弯度：1000 / 半径（米），正 = 右弯。 */
  curve: number;
  /** 这段起点、终点的海拔（米）。 */
  y1: number;
  y2: number;
  zone: Zone;
  sprites: RoadSprite[];
}
/** 一小块路：enter 段缓入、hold 段保持、leave 段缓出（单位：段）。 */
export interface PieceDef {
  enter: number;
  hold: number;
  leave: number;
  /** 保持阶段的弯度；0 = 直路。 */
  curve: number;
  /** 这一块走完海拔变化多少米（正 = 上坡）。 */
  hill: number;
}
export interface ChunkDef {
  zone: Zone;
  pieces: PieceDef[];
}
export interface TrackDef {
  /** 只决定路边摆什么。 */
  seed: number;
  /** 车道数 2–4，整条赛道不变。 */
  lanes: number;
  /** 闯关：只有一块，块尾就是终点线。无尽：先给第一块。 */
  chunks: ChunkDef[];
  /** 无尽模式：第 i 块（从 chunks.length 开始往后）怎么生成。每块的末尾是一个检查点。 */
  more?: (i: number) => ChunkDef;
}

const easeIn = (a: number, b: number, t: number) => a + (b - a) * t * t;
const easeOut = (a: number, b: number, t: number) => a + (b - a) * (1 - (1 - t) * (1 - t));
const easeInOut = (a: number, b: number, t: number) =>
  a + (b - a) * (0.5 - Math.cos(t * Math.PI) / 2);

export class Track {
  readonly segments: Segment[] = [];
  readonly lanes: number;
  /** 路的半宽（米）。x × halfW = 离路中心多少米。 */
  readonly halfW: number;
  /** 玩家最远能开到的 |x|（路肩外沿）。 */
  readonly xLimit: number;
  readonly endless: boolean;
  /** 终点线的 z（米）；无尽模式是 Infinity。 */
  readonly finishZ: number;
  /** 无尽模式：已生成的各检查点的 z（= 每块的末尾）。闯关模式为空。 */
  readonly checkpoints: number[] = [];
  private y = 0;
  private chunk = 0;

  constructor(readonly def: TrackDef) {
    this.lanes = def.lanes;
    this.halfW = (def.lanes * LANE_W) / 2;
    this.xLimit = 1 + SHOULDER / this.halfW;
    this.endless = !!def.more;
    for (const c of def.chunks) this.addChunk(c);
    if (this.endless) this.finishZ = Infinity;
    else {
      this.finishZ = this.length;
      // 冲线后的滑行区：平直路，不摆东西
      const zone = this.segments[this.segments.length - 1]?.zone ?? 'fields';
      for (let k = 0; k < RUNOFF / SEG_LEN; k++) this.push(0, this.y, zone);
    }
  }

  /** 已生成的路有多长（米）。 */
  get length() {
    return this.segments.length * SEG_LEN;
  }

  /** 无尽模式：保证 z 之前的路都生成好了。闯关模式什么也不做。 */
  ensure(z: number) {
    const more = this.def.more;
    if (!more) return;
    while (this.length < z) this.addChunk(more(this.chunk));
  }

  /** z 所在的那一段（越界时取两头）。 */
  segmentAt(z: number): Segment {
    const s = this.segments;
    const i = Math.floor(z / SEG_LEN);
    return s[i < 0 ? 0 : i >= s.length ? s.length - 1 : i]!;
  }
  /** z 处的弯度（段与段之间线性插值，手感更顺）。 */
  curveAt(z: number): number {
    const a = this.segmentAt(z);
    const b = this.segments[a.i + 1] ?? a;
    const t = Math.max(0, Math.min(1, z / SEG_LEN - a.i));
    return a.curve + (b.curve - a.curve) * t;
  }
  /** z 处的海拔（米）。 */
  heightAt(z: number): number {
    const a = this.segmentAt(z);
    const t = Math.max(0, Math.min(1, z / SEG_LEN - a.i));
    return a.y1 + (a.y2 - a.y1) * t;
  }
  /** z 处的坡度（升高 / 前进，正 = 上坡）。 */
  slopeAt(z: number): number {
    const a = this.segmentAt(z);
    return (a.y2 - a.y1) / SEG_LEN;
  }
  /** 第 i 条车道（0 = 最左）中心线的 x。 */
  laneX(i: number): number {
    return -1 + (2 * i + 1) / this.lanes;
  }
  /** x 落在第几条车道（路肩算最边上那条）。 */
  laneAt(x: number): number {
    const i = Math.floor(((x + 1) / 2) * this.lanes);
    return i < 0 ? 0 : i >= this.lanes ? this.lanes - 1 : i;
  }

  private push(curve: number, y2: number, zone: Zone) {
    const seg: Segment = { i: this.segments.length, curve, y1: this.y, y2, zone, sprites: [] };
    this.segments.push(seg);
    this.y = y2;
    return seg;
  }

  private addChunk(c: ChunkDef) {
    const rng = makeRng(mixSeed(this.def.seed, 0x5a + this.chunk));
    const from = this.segments.length;
    for (const p of c.pieces) {
      const total = p.enter + p.hold + p.leave;
      const y0 = this.y;
      for (let k = 0; k < total; k++) {
        const curve =
          k < p.enter
            ? easeIn(0, p.curve, (k + 1) / p.enter)
            : k < p.enter + p.hold
              ? p.curve
              : easeOut(p.curve, 0, (k - p.enter - p.hold + 1) / p.leave);
        const y2 = easeInOut(y0, y0 + p.hill, (k + 1) / total);
        this.push(Math.round(curve * 1000) / 1000, Math.round(y2 * 100) / 100, c.zone);
      }
    }
    for (let i = from; i < this.segments.length; i++) this.decorate(this.segments[i]!, rng);
    this.chunk++;
    if (this.endless) this.checkpoints.push(this.length);
  }

  /** 给一段路摆路边物体。起点附近和终点 / 检查点门口留空。 */
  private decorate(seg: Segment, rng: Rng) {
    const sc = SCENERY[seg.zone];
    const put = (kind: SpriteKind, side: -1 | 1, off?: number) => {
      const s = SPRITES[kind];
      const m = off ?? s.near + rng.next() * (s.far - s.near);
      seg.sprites.push({ kind, x: Math.round(side * (1 + m / this.halfW) * 1000) / 1000 });
    };
    if (seg.i < 6) return;
    // 每公里一块里程碑（印度靠左行驶，立在左边）
    if (seg.i % (1000 / SEG_LEN) === 0) put('milestone', -1);
    // 急弯：外侧立箭头牌
    if (Math.abs(seg.curve) >= 3 && seg.i % 4 === 0) put('chevron', seg.curve > 0 ? -1 : 1);
    const lampKind = LAMP_OF[seg.zone];
    if ((sc.lamps || lampKind) && seg.i % 8 === 0)
      put(lampKind ?? 'lamp', seg.i % 16 === 0 ? -1 : 1);
    for (const side of [-1, 1] as const) {
      if (rng.next() >= sc.dens) continue;
      put(sc.kinds[rng.weighted(sc.kinds.map((k) => k[1]))]![0], side);
    }
  }
}

/** 一条平直的路（测试、教学用）。 */
export function straightDef(meters: number, lanes = 3, zone: Zone = 'fields'): TrackDef {
  return {
    seed: 1,
    lanes,
    chunks: [
      {
        zone,
        pieces: [{ enter: 0, hold: Math.round(meters / SEG_LEN), leave: 0, curve: 0, hill: 0 }],
      },
    ],
  };
}
