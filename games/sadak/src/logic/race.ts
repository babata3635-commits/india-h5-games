/**
 * Sadak Rush 的纯逻辑（不依赖 Phaser）：印度公路上的摩托车竞速。
 *
 * 坐标见 track.ts：z = 沿路距离（米），x = 横向位置（半路宽，±1 是路沿）。固定步长 DT = 1/60 秒，
 * 逻辑里不用 Math.random：同一关 + 同一串输入（每步的 steer、哪一步点了氮气）结果永远一样。
 * 速度一律是 米/秒；HUD 上显示 km/h 用 `race.kmh`（或 speed × KMH）。
 *
 * 两种模式共用这个类：
 * - 闯关（stage.endless = null）：玩家 + 5 个 AI 对手从起点跑到终点线，前三名算过关，第 1 / 2 / 3 名 = 3 / 2 / 1 星。
 * - 无尽（makeEndless）：没有对手，只有车流；倒计时走到 0 结束，过检查点加时间，路越往后车越多。
 *
 * 玩法要点：自动加速，玩家只管左右（steer -1…1）和点氮气。高速过弯会被甩向外侧，要往弯里压；
 * 开上路肩（|x| > 1）会掉速，在路肩上撞到路边的东西是重摔。撞车后有一小段硬直（转向变钝）和无敌（穿车）。
 * 氮气槽：随时间慢慢涨、贴着车流擦过（near miss）、跟在对手屁股后面吸尾流都会涨；满一格点一下加速 NITRO_TIME 秒。
 *
 * 分数很小、只和事件有关（方便服务端校验）：每 10 米 1 分 + 擦肩 15 + 用氮气 10 + 名次第一次升到更高每名 60
 * + 冲线奖励（1000 / 600 / 300）；无尽模式另加每个检查点 100。
 * 每秒上限：路程 ≤ 6.7、擦肩 ≤ 50（两次计分至少隔 0.3 秒）、氮气 ≤ 4，合计硬上限约 61 分/秒；
 * 实际（bot）闯关约 11 分/秒（最高 16）、无尽约 14 分/秒（最高 16）。一次性奖励：闯关最多 300 + 1000。
 *
 * 渲染层只需要：每帧调 step({ steer, nitro })，按 id 同步 riders / traffic，
 * 用 player.z / x / lean 和 track 画路，再把返回的事件拿去播音效和特效。
 */
import { makeRng, mixSeed, type Rng } from '../../../_kit/src/td';
import {
  BOSSES,
  COOLDOWN,
  INV_MAX,
  PICK,
  THINGS,
  type BossDef,
  type BossId,
  type Effect,
  type Move,
  type MoveKind,
  type PickKind,
  type ThingKind,
  type TrapKind,
} from './things';
import { LANE_W, SPRITES, Track, type SpriteKind, type TrackDef, type Zone } from './track';

export const DT = 1 / 60;
/** 米/秒 → km/h。 */
export const KMH = 3.6;
/** 玩家极速（米/秒）：180 km/h；氮气中 240 km/h。 */
export const VMAX = 50;
export const VMAX_NITRO = 240 / KMH;
/** 路肩上的极速（米/秒，约 80 km/h）。 */
export const V_OFFROAD = 22;
export const ACC = 14;
export const ACC_NITRO = 24;
/** 超过当前极速时每秒掉多少（氮气结束后、开上路肩时）。 */
export const DECEL_OVER = 6;
export const DECEL_OFFROAD = 20;
/** 打满方向时的横移速度（米/秒）。 */
export const STEER_RATE = 9;
/** 离心：横向被甩的速度 = curve × (速度 / VMAX)² × 这个系数（米/秒）。 */
export const CENTRIFUGAL = 1;
/** 坡度对加速度的影响（米/秒² 每 100% 坡度）。 */
export const HILL_K = 6;
/** 起跑线：玩家出发时的 z。对手排在前面，每人隔 GRID_GAP 米。 */
export const START_Z = 40;
export const GRID_GAP = 7;
/** 倒计时秒数：依次发 countdown 3 / 2 / 1，然后 go。 */
export const COUNTDOWN = 3;

export const MAX_CHARGES = 3;
export const NITRO_TIME = 2.5;
/** 氮气槽怎么涨（单位：格）。 */
export const NITRO_FILL = {
  perSec: 1 / 40,
  nearMiss: 0.34,
  draftPerSec: 0.15,
  overtake: 0.25,
} as const;
/** 撞车：硬直秒数（转向 × STUN_STEER、加速变慢）和无敌秒数（从撞的那一刻算）。 */
export const STUN = 1;
export const STUN_HARD = 1.2;
export const STUN_STEER = 0.3;
export const INVULN = 2.2;
/** 护盾挡掉一次之后的无敌秒数。 */
export const INVULN_SHIELD = 1.2;
/** 擦肩：超车那一刻两车边到边的间隙小于这么多米、车速够快才算。 */
export const NEAR_GAP = 1;
export const NEAR_SPEED = 100 / KMH;
/** 尾流：对手在正前方 DRAFT_MIN…DRAFT_MAX 米、横向差不到 DRAFT_W 米。 */
export const DRAFT_MIN = 3;
export const DRAFT_MAX = 22;
export const DRAFT_W = 1.3;
/** 车流变道：先打灯这么多秒再动，横移速度（米/秒）。 */
export const BLINK_TIME = 1;
export const LANE_CHANGE_RATE = 2.2;
/** 闯关：五个对手都到了之后再等这么多秒，玩家还没到就算没完成。 */
export const DNF_GRACE = 10;
/** 打滑：几秒、转向变成几成、被甩的横向速度（米/秒）。 */
export const SLIDE_TIME = 0.9;
export const SLIDE_STEER = 0.4;
export const SLIDE_SPEED = 3.2;
/** Boss 侧撞：预警秒数、撞过来的秒数和横向速度（米/秒）。 */
export const SWIPE_WARN = 0.55;
export const SWIPE_TIME = 0.4;
export const SWIPE_SPEED = 7;
/** 头盔 / 泡泡盾最多叠几层（Sun 买的另算）。 */
export const MAX_SHIELD_STACK = 3;
/** Boss 落后玩家时最多快多少（比例）。 */
export const BOSS_RUBBER = 0.14;
/** Boss 加上追赶和氮气最快不超过玩家极速的多少倍（玩家开氮气是 1.33 倍）。 */
export const BOSS_CAP = 1.15;

export const SCORE = {
  /** 每多少米 1 分。 */
  metersPerPoint: 10,
  nearMiss: 15,
  /** 两次擦肩计分的最小间隔（秒）。 */
  nearMissGap: 0.3,
  nitro: 10,
  /** 名次第一次升到更高：每升一名。 */
  overtake: 60,
  /** 冲线奖励：第 1 / 2 / 3 名。 */
  finish: [1000, 600, 300],
  checkpoint: 100,
} as const;

export type VehicleKind = 'car' | 'auto' | 'tempo' | 'truck' | 'bus' | 'tractor';
/** 车的尺寸（米）和正常车速（km/h）。bike = 玩家和对手的摩托。slow = 喜欢靠左（慢车道）的程度 0–1。 */
export const KINDS: Record<
  VehicleKind | 'bike',
  { w: number; len: number; vLo: number; vHi: number; slow: number; desc: string }
> = {
  bike: { w: 0.7, len: 2.1, vLo: 0, vHi: 240, slow: 0, desc: '摩托车（玩家 / 对手）' },
  car: { w: 1.8, len: 4.2, vLo: 70, vHi: 100, slow: 0, desc: '小轿车：车流里最快的' },
  auto: { w: 1.4, len: 2.8, vLo: 35, vHi: 50, slow: 0.8, desc: '三轮嘟嘟车：又小又慢' },
  tempo: { w: 1.9, len: 5, vLo: 50, vHi: 70, slow: 0.4, desc: '小货车' },
  truck: { w: 2.3, len: 9, vLo: 45, vHi: 65, slow: 0.5, desc: '彩绘大卡车' },
  bus: { w: 2.3, len: 11, vLo: 55, vHi: 80, slow: 0.2, desc: '长途大巴' },
  tractor: { w: 2.1, len: 6.5, vLo: 28, vHi: 40, slow: 1, desc: '拖拉机带拖斗：最慢' },
};
const BIKE = KINDS.bike;
/** 碰撞判定比画面略宽容（米）。 */
const HIT_SLACK = 0.15;

export interface TrafficDef {
  /** 每公里多少辆（所有车道合计）。 */
  density: number;
  /** 车速倍数。 */
  speed: number;
  /** 各车型的权重。 */
  kinds: Partial<Record<VehicleKind, number>>;
  /** 变道有多勤：0 = 从不变道，1 = 每辆车大约每 8 秒考虑一次。 */
  laneChange: number;
  /** 无尽模式：每过一个检查点密度加多少、封顶多少。 */
  grow?: number;
  cap?: number;
}
export interface RivalDef {
  name: string;
  /** 配色编号 1–7（0 留给玩家）。 */
  color: number;
  /** 极速（米/秒）。 */
  top: number;
  /** 过弯水平 0–1：越高弯里掉速越少、越不容易被甩出去。 */
  corner: number;
  /** 反应时间（秒）：越大看得越近。 */
  react: number;
  /** 每次做决定（一秒 10 次）走神的概率；走神时不看路，容易撞。 */
  mistake: number;
  /** 这一关的 Boss（第 10、20… 关）。 */
  boss?: boolean;
  /** 碰撞尺寸（米），默认是摩托。大 Boss 是油罐车。 */
  w?: number;
  len?: number;
}
/** 关卡开始时摆在路上的东西。 */
export interface ThingSeed {
  kind: ThingKind;
  z: number;
  x: number;
}
/** 路上的东西（道具、陷阱、小怪、Boss 扔的）。 */
export interface Thing {
  id: number;
  kind: ThingKind;
  z: number;
  /** 横向（半路宽）。 */
  x: number;
  /** 沿路 / 横向速度（米/秒）。 */
  vz: number;
  vx: number;
  /** 出现了多久（秒）。 */
  t: number;
  /** > 0：还在预警（影子 / 红圈），碰不到。 */
  warn: number;
  /** 定时陷阱：现在是不是开着（烟花在喷、激光开着）。其他东西恒为 true。 */
  on: boolean;
  /** > 0：被放倒了 / 吃掉了，正在消失（碰不到）。 */
  dead: number;
  /** 小怪的状态：0 = 还没动，1 = 在动，2 = 停一下，3 = 动完了。 */
  state: number;
  /** 各种计时 / 参数（小怪用）。 */
  a: number;
  b: number;
  /** 碰到过的车手（位掩码，每样东西对每个车手只算一次）。 */
  hits: number;
  /** 谁扔的（Boss 的 rider id；0 = 路上本来就有）。 */
  owner: number;
}
export interface EndlessDef {
  /** 开局给多少秒。 */
  startTime: number;
  /** 第 i 个检查点加 max(bonusMin, bonus - bonusDecay × i) 秒。 */
  bonus: number;
  bonusDecay: number;
  bonusMin: number;
}
export interface StageDef {
  n: number;
  seed: number;
  track: TrackDef;
  traffic: TrafficDef;
  /** 闯关 5 个；无尽为空。 */
  rivals: RivalDef[];
  /** 橡皮筋强度 0–1：对手落后时最多快 5% × 它，领先时最多慢 7% × 它。 */
  rubber: number;
  /** Boss 的名字（没有就是 null）。 */
  boss: string | null;
  bossId?: BossId | null;
  /** 一开始摆在路上的东西。 */
  things?: ThingSeed[];
  /** 小怪掉的道具从这里面挑。 */
  picks?: PickKind[];
  endless: EndlessDef | null;
}

export interface Rider {
  /** 0 = 玩家，1–5 = 对手。 */
  id: number;
  name: string;
  color: number;
  isPlayer: boolean;
  boss: boolean;
  z: number;
  x: number;
  /** 米/秒。 */
  speed: number;
  /** 车身倾斜 -1…1（负 = 往左压），给立绘用。 */
  lean: number;
  /** 撞车硬直还剩多少秒（> 0 = 正在晃）。 */
  crashed: number;
  /** 无敌还剩多少秒（渲染层可以闪烁）。 */
  invuln: number;
  /** 当前名次 1–6。 */
  rank: number;
  /** 冲线时的比赛用时（秒）；没到是 null。玩家冲线后，还没到的对手会填上估算值。 */
  finishTime: number | null;
  nitro: boolean;
  offroad: boolean;
  /** 碰撞尺寸（米）。 */
  w: number;
  len: number;
}
export interface Vehicle {
  id: number;
  kind: VehicleKind;
  z: number;
  x: number;
  /** 米/秒。 */
  speed: number;
  /** 转向灯：-1 打左灯，1 打右灯，0 没打。打灯 BLINK_TIME 秒后才开始横移，移完才灭。 */
  blink: -1 | 0 | 1;
  /** 以下渲染层用不到。 */
  cruise: number;
  lane: number;
  toLane: number;
  lcT: number;
  lcCd: number;
  passed: boolean;
  /** 被冲撞撞开过：这个时间之前不再算。 */
  hitT?: number;
}
export interface Input {
  /** -1（左）… 1（右）。 */
  steer: number;
  /** 这一步点了氮气。 */
  nitro?: boolean;
  /** 这一步点了背包里的哪个道具。 */
  use?: PickKind;
}
export interface Result {
  /** 闯关 1–6；无尽是 0。 */
  rank: number;
  stars: number;
  cleared: boolean;
  /** 比赛用时（秒）。 */
  time: number;
  /** 跑了多少米。 */
  distance: number;
  score: number;
  /** 闯关：对手都到了很久玩家还没到。 */
  dnf: boolean;
  /** Boss 关：赢没赢过 Boss（不是 Boss 关恒为 true）。 */
  bossBeaten: boolean;
}

export type Ev =
  | { t: 'countdown'; n: number }
  | { t: 'go' }
  /** 撞车。rider = 谁撞了（0 = 玩家）；what = 撞上的车型 / 路边物体；hard = 路边重摔。 */
  | {
      t: 'crash';
      rider: number;
      with: 'traffic' | 'roadside' | 'thing';
      what: VehicleKind | SpriteKind | ThingKind;
      otherId: number;
      hard: boolean;
    }
  /** 玩家的护盾挡掉了一次撞车。 */
  | {
      t: 'shieldPop';
      with: 'traffic' | 'roadside' | 'thing';
      what: VehicleKind | SpriteKind | ThingKind;
      left: number;
    }
  /** 捡到道具（放进背包；full = 这种已经攒满了）。 */
  | { t: 'pickup'; kind: PickKind; full: boolean }
  /** 用了背包里的道具。 */
  | { t: 'use'; kind: PickKind; left: number }
  /** 鞭炮 / 闪电打出去了：打中的位置（rider = 打中的车手 id，没有是 -1）。 */
  | { t: 'zap'; kind: 'patakha' | 'bijli'; hits: { z: number; x: number; rider: number }[] }
  /** 小怪被放倒（会掉道具）。 */
  | { t: 'knock'; id: number; kind: ThingKind; z: number; x: number }
  /** 冲撞中撞开了一辆车 / 路障。 */
  | { t: 'smash'; id: number; what: VehicleKind | ThingKind; z: number; x: number }
  /** 车手碰上了陷阱 / 小怪（不是事故的那种：颠、滑、溅水、减速）。 */
  | { t: 'trap'; rider: number; kind: ThingKind; effect: Effect }
  | { t: 'ramOn'; kind: 'mirchi' | 'rocket'; time: number }
  | { t: 'ramOff' }
  /** 玩家被溅水 / 晃眼，看不清 sec 秒。 */
  | { t: 'blind'; kind: 'splash' | 'flash'; sec: number }
  /** 有东西开始预警（落石影子、炮弹红圈、飞车党要撞人、Boss 要撞人）。 */
  | { t: 'warn'; id: number; kind: ThingKind | 'boss' }
  /** 小怪开始动作：cross = 开始横穿，jump = 猴子跳，notice = 飞车党盯上你，honk = 逆行按喇叭，drop = 无人机扔东西。 */
  | { t: 'enemy'; id: number; kind: ThingKind; act: 'cross' | 'jump' | 'notice' | 'honk' | 'drop' }
  /** Boss 放了一招。 */
  | { t: 'boss'; move: MoveKind; kind?: TrapKind; phase: number }
  | { t: 'bossPhase'; phase: number }
  /** 两个车手蹭了一下：后面那个（rear）掉一点速度、晃一下。 */
  | { t: 'bump'; rear: number; front: number }
  /** 玩家贴着一辆车超了过去。side = 那辆车在玩家哪一侧；scored = 这次有没有计分。 */
  | { t: 'nearMiss'; id: number; side: -1 | 1; combo: number; scored: boolean }
  /** 玩家超过了一个对手。 */
  | { t: 'overtake'; rider: number; rank: number }
  /** 玩家被一个对手超了。 */
  | { t: 'overtaken'; rider: number; rank: number }
  | { t: 'rankChange'; from: number; to: number }
  | { t: 'nitroOn'; left: number }
  | { t: 'nitroOff' }
  /** 氮气又攒满了一格。 */
  | { t: 'nitroReady'; charges: number }
  | { t: 'draft'; on: boolean; rider: number }
  | { t: 'offroad'; on: boolean }
  /** 前方一辆车开始打灯准备变道（只发玩家前方 300 米内的）。 */
  | { t: 'laneChange'; id: number; dir: -1 | 1 }
  /** 有车手冲线。 */
  | { t: 'finishLine'; rider: number; rank: number; time: number }
  /** 比赛结束（玩家冲线 / 没完成）。 */
  | { t: 'finished'; rank: number; stars: number; time: number; dnf: boolean; bossBeaten: boolean }
  /** 无尽：过检查点。 */
  | { t: 'checkpoint'; index: number; bonus: number; timeLeft: number; zone: Zone }
  /** 无尽：只剩 10 秒。 */
  | { t: 'timeLow' }
  | { t: 'timeUp'; distance: number };

interface RivalAI {
  def: RivalDef;
  /** 想去的横向位置（米，相对路中心）。 */
  goal: number;
  pick: number;
  /** 走神还剩多少秒。 */
  blind: number;
  /** 被挡住时要降到的速度。 */
  brakeTo: number;
  /** 起跑反应：这个时间之后才给油。 */
  launch: number;
  /** Boss：氮气 / 挡道 / 侧撞的剩余时间。 */
  burst: number;
  block: number;
  swipeWarn: number;
  swipe: number;
  swipeDir: number;
}
interface BossState {
  rider: Rider;
  ai: RivalAI;
  def: BossDef;
  cd: number;
  /** 下一招是这一阶段的第几招。 */
  mi: number;
  phase: number;
  fails: number;
}

const ai0 = (b: BossState) => b.ai;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const NO_INPUT: Input = { steer: 0 };

/** 朝极速加速：越接近极速加得越慢。 */
function accel(v: number, cap: number, acc: number) {
  if (cap <= 0) return 0;
  const k = v / cap;
  return Math.min(cap, v + acc * (1 - 0.92 * k * k) * DT);
}

/** 第几名拿几颗星。 */
export function starsFor(rank: number) {
  return rank === 1 ? 3 : rank === 2 ? 2 : rank === 3 ? 1 : 0;
}

export class Race {
  readonly track: Track;
  readonly mode: 'race' | 'endless';
  state: 'countdown' | 'race' | 'finished' = 'countdown';
  /** 比赛用时（秒），go 之后才开始走。 */
  time = 0;
  /** 倒计时还剩多少秒。 */
  countdown = COUNTDOWN;
  tick = 0;
  /** 玩家 + 对手；riders[0] 永远是玩家，下标 = id。 */
  readonly riders: Rider[] = [];
  readonly player: Rider;
  /** 路上的车，按 z 从小到大排好。 */
  traffic: Vehicle[] = [];
  /** 氮气槽：0…MAX_CHARGES 格（带小数）。 */
  nitro = 1;
  /** 氮气还能烧多少秒。 */
  nitroTime = 0;
  shield = 0;
  drafting = false;
  /** 被离心力甩的程度 -1…1（正 = 正在被往右甩），可以拿来做侧滑特效。 */
  drift = 0;
  /** 连续擦肩次数（撞车清零）。 */
  combo = 0;
  /** 事件分（不含路程分）；总分看 score。 */
  points = 0;
  bestRank: number;
  stats = { crashes: 0, nearMisses: 0, overtakes: 0, nitroUses: 0, shields: 0, topSpeed: 0 };
  result: Result | null = null;
  /** 无尽：剩余时间、下一个检查点是第几个。 */
  timeLeft = 0;
  checkpoint = 0;

  /** scan / scanRiders 找到的那个障碍的车速（米/秒）。 */
  scanSpeed = 0;

  /** 路上的东西，按 z 从小到大排好。 */
  things: Thing[] = [];
  /** 冲撞（辣椒 / 火箭）还剩几秒、是哪种。 */
  ram = 0;
  ramKind: 'mirchi' | 'rocket' = 'mirchi';
  /** 打滑还剩几秒、往哪边滑。 */
  slide = 0;
  slideDir = 0;
  /** 看不清（溅水 / 晃眼）还剩几秒（只影响画面）。 */
  blind = 0;
  /** 背包：每种道具攒了几个、冷却还剩几秒。 */
  inv: Partial<Record<PickKind, number>> = {};
  cool: Partial<Record<PickKind, number>> = {};
  boss: BossState | null = null;

  private rng: Rng;
  private thingRng: Rng;
  private ais: RivalAI[] = [];
  private nextId = 1;
  private lastNear = -1;
  private bumpCd = 0;
  /** 对手 i 现在是不是排在玩家前面。 */
  private ahead: boolean[] = [];
  /** 车流已经铺到哪儿了（无尽）。 */
  private spawnedTo = 0;
  private spawnChunk = 0;

  constructor(readonly stage: StageDef) {
    this.track = new Track(stage.track);
    this.mode = stage.endless ? 'endless' : 'race';
    this.rng = makeRng(mixSeed(stage.seed, 0xace));
    const tr = this.track;
    const rivals = this.mode === 'race' ? stage.rivals : [];
    this.player = this.makeRider(0, 'You', 0, false, START_Z, tr.laneX(0));
    rivals.forEach((d, i) => {
      // 发车格：对手排在玩家前面，一条车道一个，错开（油罐车 Boss 排在最前面，多留点空）
      const r = this.makeRider(
        i + 1,
        d.name,
        d.color,
        !!d.boss,
        START_Z + GRID_GAP * (i + 1) + (d.len && d.len > 4 ? GRID_GAP * 5 : 0),
        tr.laneX((i + 1) % tr.lanes),
      );
      if (d.w) r.w = d.w;
      if (d.len) r.len = d.len;
      const ai: RivalAI = {
        def: d,
        goal: tr.laneX((i + 1) % tr.lanes) * tr.halfW,
        pick: 0,
        blind: 0,
        brakeTo: Infinity,
        launch: d.boss ? 0 : 0.05 + d.react * 0.5,
        burst: 0,
        block: 0,
        swipeWarn: 0,
        swipe: 0,
        swipeDir: 0,
      };
      this.ais.push(ai);
      this.ahead.push(true);
      if (d.boss && stage.bossId)
        this.boss = {
          rider: r,
          ai,
          def: BOSSES[stage.bossId],
          cd: 4,
          mi: 0,
          phase: 0,
          fails: 0,
        };
    });
    this.thingRng = makeRng(mixSeed(stage.seed, 0x7417));
    for (const t of stage.things ?? []) this.addThing(t.kind, t.z, t.x);
    this.bestRank = this.riders.length;
    this.riders.forEach((r, i) => (r.rank = this.riders.length - i));
    if (stage.endless) {
      this.timeLeft = stage.endless.startTime;
      this.spawnedTo = START_Z + 90;
      this.streamTraffic();
    } else {
      this.spawnTraffic(START_Z + 90, tr.length - 30, stage.traffic.density, this.rng);
    }
  }

  // ———————————————————— 对外 ————————————————————

  /** 玩家车速（km/h，取整），HUD 用。 */
  get kmh() {
    return Math.round(this.player.speed * KMH);
  }
  /** 玩家当前名次（无尽模式恒为 1）。 */
  get rank() {
    return this.player.rank;
  }
  /** 玩家从起跑线跑了多少米。 */
  get distance() {
    return Math.max(0, this.player.z - START_Z);
  }
  /** 当前总分 = 事件分 + 路程分；结束后停在结算那一刻。 */
  get score() {
    if (this.result) return this.result.score;
    return this.points + Math.floor(this.distance / SCORE.metersPerPoint);
  }
  /** 闯关：赛程进度 0–1。 */
  get progress() {
    return this.mode === 'race' ? clamp(this.distance / (this.track.finishZ - START_Z), 0, 1) : 0;
  }
  /** 满了几格氮气。 */
  get charges() {
    return Math.floor(this.nitro + 1e-9);
  }
  get nitroOn() {
    return this.nitroTime > 0;
  }
  /** 已经有三个对手冲线了：这一局不可能过关了（渲染层可以提示，sim 用来提前结束）。 */
  get hopeless() {
    let n = 0;
    for (let i = 1; i < this.riders.length; i++) if (this.riders[i]!.finishTime !== null) n++;
    if (this.boss && this.boss.rider.finishTime !== null && this.player.finishTime === null)
      return this.mode === 'race';
    return this.mode === 'race' && n >= 3;
  }
  /** 冲撞中。 */
  get ramming() {
    return this.ram > 0;
  }

  /** 买氮气（Sun）：直接加 n 格，最多 MAX_CHARGES。返回实际加了多少格。 */
  addNitro(n = 1) {
    const before = this.nitro;
    this.nitro = Math.min(MAX_CHARGES, this.nitro + n);
    return this.nitro - before;
  }
  /** 买护盾（Sun）：挡掉接下来的 n 次撞车（车流 / 路边；对手之间的蹭不算）。 */
  addShield(n = 1) {
    this.shield += n;
  }

  /** 无尽模式时间到之后续命（Sun 复活）：加 sec 秒，比赛接着跑。只在无尽且已结束时有效。 */
  addTime(sec: number) {
    if (this.mode !== 'endless' || this.state !== 'finished') return false;
    this.timeLeft = sec;
    this.state = 'race';
    this.result = null;
    this.player.invuln = INVULN;
    return true;
  }

  /** 推进一步（1/60 秒）。返回这一步发生的事件。 */
  step(input: Input = NO_INPUT): Ev[] {
    const ev: Ev[] = [];
    this.tick++;
    if (this.state === 'countdown') {
      if (this.tick === 1) ev.push({ t: 'countdown', n: COUNTDOWN });
      const before = Math.ceil(this.countdown - 1e-9);
      this.countdown -= DT;
      const now = Math.ceil(this.countdown - 1e-9);
      if (now <= 0) {
        this.countdown = 0;
        this.state = 'race';
        ev.push({ t: 'go' });
      } else if (now !== before) ev.push({ t: 'countdown', n: now });
      return ev;
    }
    if (this.state === 'finished') {
      this.coast();
      return ev;
    }
    this.time += DT;
    if (this.mode === 'endless') this.streamTraffic();
    const steer = Number.isFinite(input.steer) ? clamp(input.steer, -1, 1) : 0;
    this.stepCool();
    if (input.use) this.useItem(input.use, ev);
    this.stepPlayer(steer, !!input.nitro, ev);
    for (let i = 0; i < this.ais.length; i++) this.stepRival(this.riders[i + 1]!, this.ais[i]!);
    if (this.boss) this.stepBoss(ev);
    this.stepTraffic(ev);
    this.stepThings(ev);
    this.collide(ev);
    this.collideThings(ev);
    this.passing(ev);
    this.fillNitro(ev);
    this.ranking(ev);
    if (this.mode === 'endless') this.stepEndless(ev);
    else this.finishing(ev);
    return ev;
  }

  // ———————————————————— 玩家 ————————————————————

  private makeRider(
    id: number,
    name: string,
    color: number,
    boss: boolean,
    z: number,
    x: number,
  ): Rider {
    const r: Rider = {
      id,
      name,
      color,
      isPlayer: id === 0,
      boss,
      z,
      x,
      speed: 0,
      lean: 0,
      crashed: 0,
      invuln: 0,
      rank: 1,
      finishTime: null,
      nitro: false,
      offroad: false,
      w: BIKE.w,
      len: BIKE.len,
    };
    this.riders.push(r);
    return r;
  }

  private stepPlayer(steer: number, tap: boolean, ev: Ev[]) {
    const p = this.player;
    const tr = this.track;
    if (p.crashed > 0) p.crashed = Math.max(0, p.crashed - DT);
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - DT);
    // 氮气
    if (tap && this.nitroTime <= 0 && this.nitro >= 1 - 1e-9 && p.crashed <= 0) {
      this.nitro = Math.max(0, this.nitro - 1);
      this.nitroTime = NITRO_TIME;
      this.points += SCORE.nitro;
      this.stats.nitroUses++;
      p.nitro = true;
      ev.push({ t: 'nitroOn', left: this.charges });
    } else if (this.nitroTime > 0) {
      this.nitroTime -= DT;
      if (this.nitroTime <= 0) {
        this.nitroTime = 0;
        p.nitro = false;
        ev.push({ t: 'nitroOff' });
      }
    }
    // 速度
    const off = Math.abs(p.x) > 1;
    if (off !== p.offroad) {
      p.offroad = off;
      ev.push({ t: 'offroad', on: off });
    }
    const boost = this.nitroTime > 0;
    let cap = off ? V_OFFROAD : VMAX;
    if (boost) cap = off ? V_OFFROAD * 1.35 : VMAX_NITRO;
    else if (this.drafting) cap *= 1.04;
    if (this.ram > 0) {
      const rc = VMAX * (this.ramKind === 'rocket' ? PICK.rocket.cap : PICK.mirchi.cap);
      cap = Math.max(cap, off ? rc * 0.6 : rc);
      this.ram -= DT;
      if (this.ram <= 0) {
        this.ram = 0;
        p.invuln = Math.max(p.invuln, 0.6);
        ev.push({ t: 'ramOff' });
      }
    }
    if (this.blind > 0) this.blind = Math.max(0, this.blind - DT);
    if (p.speed <= cap) {
      const a =
        (boost || this.ram > 0 ? ACC_NITRO : ACC) *
        (p.crashed > 0 ? 0.3 : 1) *
        (this.drafting ? 1.15 : 1);
      p.speed = accel(p.speed, cap, a);
    } else p.speed = Math.max(cap, p.speed - (off ? DECEL_OFFROAD : DECEL_OVER) * DT);
    if (p.speed > 5) p.speed = Math.max(5, p.speed - tr.slopeAt(p.z) * HILL_K * DT);
    if (p.speed > this.stats.topSpeed) this.stats.topSpeed = p.speed;
    // 横向：车身倾斜跟着手走（有一点惯性），再减去离心
    const want = steer * (p.crashed > 0 ? STUN_STEER : this.slide > 0 ? SLIDE_STEER : 1);
    p.lean += (want - p.lean) * Math.min(1, DT * 12);
    const k = p.speed / VMAX;
    const fling = tr.curveAt(p.z) * k * k * CENTRIFUGAL;
    this.drift = clamp(fling / STEER_RATE, -1, 1);
    let lat = p.lean * STEER_RATE * Math.min(1, p.speed / 12) - fling;
    if (this.slide > 0) {
      lat += this.slideDir * SLIDE_SPEED * Math.min(1, this.slide / SLIDE_TIME + 0.3);
      this.slide = Math.max(0, this.slide - DT);
    }
    p.x = clamp(p.x + (lat / tr.halfW) * DT, -tr.xLimit, tr.xLimit);
    p.z += p.speed * DT;
  }

  private fillNitro(ev: Ev[]) {
    const before = this.charges;
    this.nitro = Math.min(
      MAX_CHARGES,
      this.nitro + (NITRO_FILL.perSec + (this.drafting ? NITRO_FILL.draftPerSec : 0)) * DT,
    );
    if (this.charges > before) ev.push({ t: 'nitroReady', charges: this.charges });
  }

  /** 一次性加氮气（擦肩、超车），满格时发 nitroReady。 */
  private gainNitro(n: number, ev: Ev[]) {
    const before = this.charges;
    this.nitro = Math.min(MAX_CHARGES, this.nitro + n);
    if (this.charges > before) ev.push({ t: 'nitroReady', charges: this.charges });
  }

  // ———————————————————— 对手 ————————————————————

  private stepRival(r: Rider, ai: RivalAI) {
    const tr = this.track;
    const d = ai.def;
    if (r.crashed > 0) r.crashed = Math.max(0, r.crashed - DT);
    if (r.invuln > 0) r.invuln = Math.max(0, r.invuln - DT);
    if (ai.blind > 0) ai.blind -= DT;
    else if ((this.tick + r.id * 2) % 6 === 0) this.decideRival(r, ai);
    const curve = tr.curveAt(r.z + r.speed * 0.4);
    // 橡皮筋：落后玩家时稍快，领先很多时稍慢，都是慢慢变的
    const gap = this.player.z - r.z;
    // Boss 咬得更紧：落后就使劲追（不然一甩开就没有对决了），领先也只稍微等一等
    const rb = d.boss
      ? gap > 0
        ? 1 + BOSS_RUBBER * this.stage.rubber * clamp((gap - 5) / 60, 0, 1)
        : 1 - 0.04 * this.stage.rubber * clamp((-gap - 80) / 250, 0, 1)
      : gap > 0
        ? 1 + 0.05 * this.stage.rubber * clamp((gap - 40) / 200, 0, 1)
        : 1 - 0.07 * this.stage.rubber * clamp((-gap - 60) / 250, 0, 1);
    const cf = 1 - (1 - d.corner) * 0.3 * Math.min(1, Math.abs(curve) / 6);
    let target = Math.min(d.top * rb * cf * (ai.burst > 0 ? 1.12 : 1), ai.brakeTo);
    if (ai.burst > 0) ai.burst -= DT;
    if (d.boss) target = Math.min(target, VMAX * BOSS_CAP);
    if (r.z >= tr.finishZ || this.time < ai.launch) target = 0;
    if (r.speed > target) r.speed = Math.max(target, r.speed - 12 * DT);
    else r.speed = accel(r.speed, target, (d.boss ? 17 : 12) * (r.crashed > 0 ? 0.3 : 1));
    if (r.speed > 5) r.speed = Math.max(5, r.speed - tr.slopeAt(r.z) * HILL_K * DT);
    // 横向：朝目标车道靠，弯里被甩一点（过弯水平越高甩得越少）
    const latMax = 6.5 * (0.7 + 0.3 * d.corner) * Math.min(1, r.speed / 12) * (r.w > 2 ? 0.45 : 1);
    let want = clamp((ai.goal - r.x * tr.halfW) * 3.5, -latMax, latMax);
    // Boss 侧撞：先闪 SWIPE_WARN 秒，再猛地横过来
    if (ai.swipeWarn > 0) {
      ai.swipeWarn -= DT;
      if (ai.swipeWarn <= 0) ai.swipe = SWIPE_TIME;
    } else if (ai.swipe > 0) {
      ai.swipe -= DT;
      want = ai.swipeDir * SWIPE_SPEED;
    }
    const k = r.speed / VMAX;
    const fling = tr.curveAt(r.z) * k * k * CENTRIFUGAL * (1 - d.corner) * 0.5;
    const edge = 1 - Math.max(0.6, r.w / 2 + 0.2) / tr.halfW;
    r.x = clamp(r.x + ((want - fling) / tr.halfW) * DT, -edge, edge);
    r.lean += (want / 6.5 - r.lean) * Math.min(1, DT * 8);
    r.z = Math.min(r.z + r.speed * DT, tr.length - 5);
  }

  /** 对手每 0.1 秒看一次路：和 bot 一样在“车道中心 / 车道线”里挑一条最不容易撞的线，实在躲不开就减速。 */
  private decideRival(r: Rider, ai: RivalAI) {
    const tr = this.track;
    const d = ai.def;
    if (ai.block > 0) ai.block -= 0.1;
    if (this.rng.next() < d.mistake && !d.boss) {
      ai.blind = this.rng.range(0.5, 1.1);
      return;
    }
    const hw = tr.halfW;
    const look = 1.7 - d.react;
    const lat = 6.5 * (0.7 + 0.3 * d.corner) * 0.8;
    let best = Infinity;
    let bestT = Infinity;
    let bestV = 0;
    const total = tr.lanes * 2 - 1;
    for (let c = 0; c < total; c++) {
      const cx = -hw + ((c + 1) * hw) / tr.lanes;
      const t = Math.min(this.scan(r, cx, look, lat, 0.3), this.scanRiders(r, cx, look, lat));
      const v = this.scanSpeed;
      const near = 1 - Math.min(t, look) / look;
      // 稍微偏好不动、偏好车道中心
      const cost = Math.abs(cx - ai.goal) * 1.5 + (c % 2 ? 4 : 0) + 500 * near * near;
      if (cost < best) {
        best = cost;
        bestT = t;
        bestV = v;
        ai.pick = cx;
      }
    }
    ai.goal = ai.pick;
    // Boss 挡道：玩家在正后方不远时，往玩家那条道上靠（前面真有东西挡着就算了）
    if (ai.block > 0) {
      const p = this.player;
      const dz = r.z - p.z;
      if (dz > 2 && dz < 45 && best < 120) ai.goal = clamp(p.x * hw, -hw + r.w, hw - r.w);
    }
    // 躲不开：来得及的话刹到和前车一样快
    ai.brakeTo = bestV < r.speed && bestT < (r.speed - bestV) / 12 + 0.4 ? bestV * 0.95 : Infinity;
  }

  /**
   * AI / bot 看路用：车手 r 从现在的位置朝横向 cx（米，相对路中心）靠过去，按现在的车速，
   * 最早多少秒后会撞上车流里的车（看 look 秒以内；撞不上返回 Infinity）。
   * lat = 横移速度（米/秒），margin = 额外留的边距（米）。打了灯 / 正在变道的车按两条车道都占着算。
   * 撞上的那辆车的车速记在 scanSpeed 里。
   */
  scan(r: Rider, cx: number, look: number, lat: number, margin: number): number {
    const tr = this.track;
    const hw = tr.halfW;
    const list = this.traffic;
    const px = r.x * hw;
    const horizon = Math.max(45, r.speed * look);
    let first = Infinity;
    this.scanSpeed = 0;
    for (let i = this.lowerBound(r.z - 8); i < list.length; i++) {
      const v = list[i]!;
      const K = KINDS[v.kind];
      const half = (K.len + r.len) / 2;
      const dz = v.z - r.z;
      if (dz < -half) continue;
      if (dz > horizon) break;
      const closing = r.speed - v.speed;
      const gap = dz - half;
      let tA = 0;
      if (gap > 0) {
        if (closing < 0.5) continue;
        tA = gap / closing;
        if (tA > look || tA >= first) continue;
      }
      const tE = closing > 0.5 ? (dz + half + 1) / closing : tA + 0.5;
      const need = (K.w + r.w) / 2 - HIT_SLACK + margin;
      const vx = v.x * hw;
      const tx = v.toLane !== v.lane ? tr.laneX(v.toLane) * hw : vx;
      const lo = Math.min(vx, tx) - need;
      const hi = Math.max(vx, tx) + need;
      const mA = px + clamp(cx - px, -lat * tA, lat * tA);
      const mE = px + clamp(cx - px, -lat * tE, lat * tE);
      if (
        (mA > lo && mA < hi) ||
        (mE > lo && mE < hi) ||
        (mA <= lo && mE >= hi) ||
        (mE <= lo && mA >= hi)
      ) {
        first = tA;
        this.scanSpeed = v.speed;
      }
    }
    // 路上的东西：要躲的陷阱 / 小怪 / Boss 扔的（按它们现在的横向速度往前推）
    const speed0 = this.scanSpeed;
    for (const th of this.things) {
      const D = THINGS[th.kind];
      if (!D.avoid || th.dead > 0) continue;
      if (r.isPlayer && this.ram > 0 && (D.knock || D.cat !== 'enemy')) continue;
      if (th.owner && th.owner === r.id) continue;
      const half = (D.len + r.len) / 2;
      const dz = th.z - r.z;
      if (dz < -half) continue;
      if (dz > horizon) break;
      // 还没被惊动的牛 / 猴子：在路外边，不用躲
      if (D.cat === 'enemy' && th.state === 0 && Math.abs(th.x) > 1.05) continue;
      if (th.kind === 'rockfall' && th.state === 0) continue;
      const closing = r.speed - th.vz;
      const gap = dz - half;
      let tA = 0;
      if (gap > 0) {
        if (closing < 0.5) continue;
        tA = gap / closing;
        if (tA > look || tA >= first) continue;
      }
      const tE = closing > 0.5 ? (dz + half + 1) / closing : tA + 0.5;
      const need = (Math.min(D.w, hw * 2.2) + r.w) / 2 - HIT_SLACK + margin;
      const x0 = th.x * hw;
      const x1 = x0 + th.vx * Math.min(tE, 2);
      const lo = Math.min(x0, x1) - need;
      const hi = Math.max(x0, x1) + need;
      const mA = px + clamp(cx - px, -lat * tA, lat * tA);
      const mE = px + clamp(cx - px, -lat * tE, lat * tE);
      if (
        (mA > lo && mA < hi) ||
        (mE > lo && mE < hi) ||
        (mA <= lo && mE >= hi) ||
        (mE <= lo && mA >= hi)
      ) {
        first = tA;
        this.scanSpeed = Math.max(0, th.vz);
      }
    }
    if (first === Infinity) this.scanSpeed = speed0;
    return first;
  }

  /** 机器人用：朝 cx 开过去，look 秒内能不能捡到道具。 */
  scanPickup(r: Rider, cx: number, look: number): boolean {
    const hw = this.track.halfW;
    for (const th of this.things) {
      if (THINGS[th.kind].cat !== 'pickup' || th.dead > 0) continue;
      const dz = th.z - r.z;
      if (dz < 0) continue;
      if (dz > r.speed * look) break;
      if (Math.abs(th.x * hw - cx) < 1.1) return true;
    }
    return false;
  }

  /** 同 scan，但看的是别的车手（追上去会蹭到的）。撞不上时不改 scanSpeed。 */
  scanRiders(r: Rider, cx: number, look: number, lat: number): number {
    const hw = this.track.halfW;
    const px = r.x * hw;
    let first = Infinity;
    for (const o of this.riders) {
      if (o === r) continue;
      const dz = o.z - r.z;
      const closing = r.speed - o.speed;
      if (dz < -2 || closing < 1) continue;
      const tA = Math.max(0, dz - 2.5) / closing;
      if (tA > look || tA >= first) continue;
      const m = px + clamp(cx - px, -lat * tA, lat * tA);
      if (Math.abs(m - o.x * hw) < 1.1) {
        first = tA;
        this.scanSpeed = o.speed;
      }
    }
    return first;
  }

  // ———————————————————— 车流 ————————————————————

  /** traffic 里第一个 z ≥ 给定值的下标。 */
  private lowerBound(z: number) {
    const list = this.traffic;
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid]!.z < z) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** 在 [z0, z1) 铺车：间距随机，慢车靠左，旁边车道刚铺过的地方不铺（免得并排堵死）。 */
  private spawnTraffic(z0: number, z1: number, density: number, rng: Rng) {
    const def = this.stage.traffic;
    const tr = this.track;
    if (density <= 0) return;
    const kinds = Object.keys(def.kinds) as VehicleKind[];
    const weights = kinds.map((k) => def.kinds[k] ?? 0);
    if (!kinds.length) return;
    const gap = 1000 / density;
    const last: number[] = new Array<number>(tr.lanes).fill(-Infinity);
    // 无尽：前一块开过来的车可能已经在这儿了
    for (let i = this.lowerBound(z0 - 30); i < this.traffic.length; i++) {
      const o = this.traffic[i]!;
      if (o.z > last[o.lane]!) last[o.lane] = o.z;
    }
    for (let z = z0 + rng.next() * gap; z < z1; z += gap * rng.range(0.4, 1.6)) {
      const kind = kinds[rng.weighted(weights)]!;
      const K = KINDS[kind];
      const u = rng.next();
      const pos = clamp(u * (1 - K.slow) + u * u * K.slow, 0, 0.999);
      let lane = Math.floor(pos * tr.lanes);
      const jitter = rng.next();
      let ok = false;
      for (let t = 0; t < tr.lanes && !ok; t++) {
        const L = (lane + t) % tr.lanes;
        ok =
          z - last[L]! >= 28 &&
          (L === 0 || z - last[L - 1]! >= 14) &&
          (L === tr.lanes - 1 || z - last[L + 1]! >= 14);
        if (ok) lane = L;
      }
      if (!ok) continue;
      last[lane] = z;
      const lanePos = tr.lanes > 1 ? lane / (tr.lanes - 1) : 0.5;
      const speed = ((K.vLo + (K.vHi - K.vLo) * (0.5 * jitter + 0.5 * lanePos)) / KMH) * def.speed;
      this.traffic.push({
        id: this.nextId++,
        kind,
        z,
        x: tr.laneX(lane),
        speed,
        blink: 0,
        cruise: speed,
        lane,
        toLane: lane,
        lcT: 0,
        lcCd: rng.range(2, 10),
        passed: false,
      });
    }
    this.sortTraffic();
  }

  /** 无尽：玩家前方 900 米内的路和车都要准备好；甩在身后很远的车删掉。 */
  private streamTraffic() {
    const tr = this.track;
    const def = this.stage.traffic;
    const p = this.player;
    tr.ensure(p.z + 900);
    while (this.spawnChunk < tr.checkpoints.length) {
      const end = tr.checkpoints[this.spawnChunk]!;
      const dens = Math.min(def.cap ?? Infinity, def.density + (def.grow ?? 0) * this.spawnChunk);
      this.spawnTraffic(
        this.spawnedTo,
        end,
        dens,
        makeRng(mixSeed(this.stage.seed, 0x7a00 + this.spawnChunk)),
      );
      this.spawnedTo = end;
      this.spawnChunk++;
    }
    let drop = 0;
    while (drop < this.traffic.length && this.traffic[drop]!.z < p.z - 80) drop++;
    if (drop) this.traffic.splice(0, drop);
  }

  private sortTraffic() {
    const list = this.traffic;
    for (let i = 1; i < list.length; i++) {
      const v = list[i]!;
      let j = i - 1;
      while (j >= 0 && list[j]!.z > v.z) {
        list[j + 1] = list[j]!;
        j--;
      }
      list[j + 1] = v;
    }
  }

  private stepTraffic(ev: Ev[]) {
    const list = this.traffic;
    const tr = this.track;
    const rate = this.stage.traffic.laneChange;
    const pz = this.player.z;
    for (let i = 0; i < list.length; i++) {
      const v = list[i]!;
      const K = KINDS[v.kind];
      // 跟车：同车道前面有慢车就压着速度
      let target = v.cruise;
      let blocked = false;
      for (let j = i + 1; j < list.length; j++) {
        const o = list[j]!;
        if (o.z - v.z > 60) break;
        if (o.lane !== v.lane && o.lane !== v.toLane && o.toLane !== v.lane) continue;
        const gap = o.z - v.z - (K.len + KINDS[o.kind].len) / 2;
        if (gap < 6 + v.speed * 0.8) {
          target = Math.min(target, gap < 4 ? o.speed * 0.8 : o.speed);
          blocked = true;
        }
        break;
      }
      if (v.speed > target) v.speed = Math.max(target, v.speed - 6 * DT);
      else v.speed = Math.min(target, v.speed + 3 * DT);
      v.z += v.speed * DT;
      // 变道：先打灯，再横移
      if (v.toLane !== v.lane) {
        if (v.lcT > 0) v.lcT -= DT;
        else {
          const tx = tr.laneX(v.toLane);
          const step = (LANE_CHANGE_RATE / tr.halfW) * DT;
          if (Math.abs(tx - v.x) <= step) {
            v.x = tx;
            v.lane = v.toLane;
            v.blink = 0;
          } else v.x += tx > v.x ? step : -step;
        }
      } else if (rate > 0) {
        v.lcCd -= DT;
        if (v.lcCd <= 0) {
          v.lcCd = this.rng.range(5, 11) / rate;
          if (blocked || this.rng.next() < 0.45) this.tryLaneChange(v, i, ev, pz);
        }
      }
    }
    // 位置变了，重新排好；开出赛道尽头的删掉
    this.sortTraffic();
    if (!tr.endless) while (list.length && list[list.length - 1]!.z > tr.length - 15) list.pop();
  }

  private tryLaneChange(v: Vehicle, i: number, ev: Ev[], pz: number) {
    const tr = this.track;
    const list = this.traffic;
    let dir: -1 | 1 = this.rng.next() < 0.5 ? -1 : 1;
    if (v.lane + dir < 0 || v.lane + dir >= tr.lanes) dir = -dir as -1 | 1;
    const to = v.lane + dir;
    if (to < 0 || to >= tr.lanes) return;
    // 目标车道前后有车就不变
    for (let j = i - 1; j >= 0 && v.z - list[j]!.z < 24; j--) {
      const o = list[j]!;
      if (o.lane === to || o.toLane === to) return;
    }
    for (let j = i + 1; j < list.length && list[j]!.z - v.z < 30; j++) {
      const o = list[j]!;
      if (o.lane === to || o.toLane === to) return;
    }
    // 司机看后视镜：目标车道后方不远有摩托就不变（不坑人）
    const tx = tr.laneX(to) * tr.halfW;
    for (const r of this.riders) {
      const dz = r.z - v.z;
      if (dz > -45 && dz < 12 && Math.abs(r.x * tr.halfW - tx) < 2.4) return;
    }
    v.toLane = to;
    v.blink = dir;
    v.lcT = BLINK_TIME;
    if (v.z > pz - 20 && v.z < pz + 300) ev.push({ t: 'laneChange', id: v.id, dir });
  }

  // ———————————————————— 碰撞 ————————————————————

  private collide(ev: Ev[]) {
    const tr = this.track;
    const list = this.traffic;
    const p = this.player;
    for (const r of this.riders) {
      // 无敌快结束时如果还和车叠着，就顺延到分开为止（不然会原地连撞）
      if (r.z >= tr.finishZ) continue;
      // 油罐车 Boss 横冲直撞：路上的车被他挤开
      const ramming = (r.isPlayer && this.ram > 0) || (r.boss && r.w > 2);
      if (r.invuln > 0.1 && !ramming) continue;
      for (let i = this.lowerBound(r.z - 12); i < list.length; i++) {
        const v = list[i]!;
        const K = KINDS[v.kind];
        const dz = v.z - r.z;
        if (dz > 12) break;
        if (Math.abs(dz) >= (K.len + r.len) / 2) continue;
        if (Math.abs(v.x - r.x) * tr.halfW >= (K.w + r.w) / 2 - HIT_SLACK) continue;
        if (ramming) {
          this.smashVehicle(v, r, ev);
          continue;
        }
        if (r.invuln > 0) r.invuln = 0.1 + DT;
        else this.crash(r, 'traffic', v.kind, v.id, v.speed, ev);
        break;
      }
    }
    // 路肩上撞到路边的东西：重摔
    if (p.offroad && p.invuln <= 0 && this.ram <= 0) {
      for (const s of tr.segmentAt(p.z).sprites) {
        const S = SPRITES[s.kind];
        if (!S.solid || Math.abs(s.x - p.x) * tr.halfW >= (S.w + BIKE.w) / 2) continue;
        this.crash(p, 'roadside', s.kind, tr.segmentAt(p.z).i, 0, ev);
        break;
      }
    }
    // 车手之间：蹭一下，后面那个吃亏
    if (this.bumpCd > 0) this.bumpCd -= DT;
    else
      for (let i = 1; i < this.riders.length; i++) {
        const o = this.riders[i]!;
        if (o.z >= tr.finishZ) continue;
        if (
          Math.abs(o.z - p.z) >= (o.len + p.len) / 2 ||
          Math.abs(o.x - p.x) * tr.halfW >= (o.w + p.w) / 2
        )
          continue;
        const ai = this.ais[i - 1]!;
        // 冲撞中撞到对手 / Boss：把他撞晕
        if (this.ram > 0 && o.crashed <= 0) {
          this.stun(o, PICK.zapStun, ev);
          this.bumpCd = 0.8;
          ev.push({ t: 'bump', rear: o.id, front: 0 });
          break;
        }
        const rear = o.z > p.z ? p : o;
        const front = rear === p ? o : p;
        rear.speed = Math.min(rear.speed, front.speed * 0.9);
        front.speed += 1;
        if (rear === p) p.crashed = Math.max(p.crashed, 0.35);
        // Boss 侧撞 / 油罐车：玩家吃大亏
        if (o.boss && (ai.swipe > 0 || o.w > 2) && p.invuln <= 0) {
          p.speed = Math.min(p.speed, o.speed * 0.72);
          p.crashed = Math.max(p.crashed, 0.8);
          p.invuln = 1;
          this.combo = 0;
          ai.swipe = 0;
          ev.push({ t: 'trap', rider: 0, kind: 'goon', effect: 'bump' });
        }
        // 横向弹开一点
        const push = (0.5 / tr.halfW) * (rear.x >= front.x ? 1 : -1);
        rear.x = clamp(rear.x + push, -tr.xLimit, tr.xLimit);
        this.bumpCd = 0.8;
        ev.push({ t: 'bump', rear: rear.id, front: front.id });
        break;
      }
  }

  private crash(
    r: Rider,
    how: 'traffic' | 'roadside' | 'thing',
    what: VehicleKind | SpriteKind | ThingKind,
    otherId: number,
    otherSpeed: number,
    ev: Ev[],
  ) {
    const hard = how === 'roadside';
    if (r.isPlayer && this.ram > 0) return;
    if (r.isPlayer && this.shield > 0) {
      this.shield--;
      this.stats.shields++;
      r.invuln = INVULN_SHIELD;
      ev.push({ t: 'shieldPop', with: how, what, left: this.shield });
      return;
    }
    r.speed = hard ? 4 : Math.min(r.speed, Math.max(6, otherSpeed * 0.6));
    r.crashed = hard ? STUN_HARD : STUN;
    r.invuln = INVULN;
    if (r.isPlayer) {
      this.stats.crashes++;
      this.combo = 0;
      if (this.nitroTime > 0) {
        this.nitroTime = 0;
        r.nitro = false;
        ev.push({ t: 'nitroOff' });
      }
    }
    ev.push({ t: 'crash', rider: r.id, with: how, what, otherId, hard });
  }

  /** 玩家超过车流里的车（擦肩判定）、吸对手尾流。 */
  private passing(ev: Ev[]) {
    const tr = this.track;
    const p = this.player;
    const list = this.traffic;
    for (let i = this.lowerBound(p.z - 4); i < list.length; i++) {
      const v = list[i]!;
      if (v.z > p.z) break;
      if (v.passed) continue;
      v.passed = true;
      if (p.invuln > 0 || p.offroad || p.speed < NEAR_SPEED || p.speed - v.speed < 8) continue;
      const gap = Math.abs(v.x - p.x) * tr.halfW - (KINDS[v.kind].w + BIKE.w) / 2;
      if (gap >= NEAR_GAP) continue;
      this.combo++;
      this.stats.nearMisses++;
      const scored = this.time - this.lastNear >= SCORE.nearMissGap;
      if (scored) {
        this.lastNear = this.time;
        this.points += SCORE.nearMiss;
      }
      ev.push({ t: 'nearMiss', id: v.id, side: v.x > p.x ? 1 : -1, combo: this.combo, scored });
      this.gainNitro(NITRO_FILL.nearMiss, ev);
    }
    let draft = 0;
    if (p.speed > 30 && !p.offroad)
      for (let i = 1; i < this.riders.length; i++) {
        const o = this.riders[i]!;
        const dz = o.z - p.z;
        if (dz >= DRAFT_MIN && dz <= DRAFT_MAX && Math.abs(o.x - p.x) * tr.halfW < DRAFT_W) {
          draft = o.id;
          break;
        }
      }
    if (!!draft !== this.drafting) {
      this.drafting = !!draft;
      ev.push({ t: 'draft', on: this.drafting, rider: draft });
    }
  }

  // ———————————————————— 名次、终点 ————————————————————

  private ranking(ev: Ev[]) {
    const rs = this.riders;
    if (rs.length < 2) return;
    const p = this.player;
    const isAhead = (a: Rider, b: Rider) =>
      a.finishTime !== null
        ? b.finishTime === null || a.finishTime < b.finishTime
        : b.finishTime === null && (a.z > b.z || (a.z === b.z && a.id > b.id));
    for (const r of rs) {
      let rank = 1;
      for (const o of rs) if (o !== r && isAhead(o, r)) rank++;
      if (r === p && rank !== r.rank) ev.push({ t: 'rankChange', from: r.rank, to: rank });
      r.rank = rank;
    }
    for (let i = 1; i < rs.length; i++) {
      const a = isAhead(rs[i]!, p);
      if (a === this.ahead[i - 1]) continue;
      this.ahead[i - 1] = a;
      if (a) ev.push({ t: 'overtaken', rider: i, rank: p.rank });
      else {
        this.stats.overtakes++;
        ev.push({ t: 'overtake', rider: i, rank: p.rank });
        this.gainNitro(NITRO_FILL.overtake, ev);
      }
    }
    if (p.rank < this.bestRank) {
      this.points += SCORE.overtake * (this.bestRank - p.rank);
      this.bestRank = p.rank;
    }
  }

  private finishing(ev: Ev[]) {
    const fz = this.track.finishZ;
    const p = this.player;
    const crossed: Rider[] = [];
    for (const r of this.riders)
      if (r.finishTime === null && r.z >= fz) {
        r.finishTime = this.time - (r.z - fz) / Math.max(1, r.speed);
        crossed.push(r);
      }
    for (const r of crossed) {
      let place = 1;
      for (const o of this.riders)
        if (o !== r && o.finishTime !== null && o.finishTime < r.finishTime!) place++;
      r.rank = place;
      ev.push({ t: 'finishLine', rider: r.id, rank: place, time: r.finishTime! });
    }
    let last = 0;
    let done = 0;
    for (let i = 1; i < this.riders.length; i++) {
      const t = this.riders[i]!.finishTime;
      if (t === null) continue;
      done++;
      last = Math.max(last, t);
    }
    if (p.finishTime !== null) this.end(p.rank, false, ev);
    else if (done === this.riders.length - 1 && done > 0 && this.time > last + DNF_GRACE)
      this.end(this.riders.length, true, ev);
  }

  private end(rank: number, dnf: boolean, ev: Ev[]) {
    const p = this.player;
    this.state = 'finished';
    p.rank = rank;
    p.invuln = Infinity;
    if (this.nitroTime > 0) {
      this.nitroTime = 0;
      p.nitro = false;
      ev.push({ t: 'nitroOff' });
    }
    // 还没到的对手：按各自的极速估一个到达时间，名次按现在的前后顺序排
    const rest = this.riders
      .filter((r) => r.finishTime === null && !r.isPlayer)
      .sort((a, b) => b.z - a.z);
    let prev = dnf ? this.time : (p.finishTime ?? this.time);
    let place = this.riders.filter((r) => r.finishTime !== null).length;
    for (const r of rest) {
      const eta = this.time + (this.track.finishZ - r.z) / (this.ais[r.id - 1]!.def.top * 0.9);
      prev = Math.max(prev + 0.01, eta);
      r.finishTime = Math.round(prev * 1000) / 1000;
      r.rank = ++place;
    }
    const b = this.boss?.rider;
    const bossBeaten =
      !b ||
      (!dnf && p.finishTime !== null && (b.finishTime === null || p.finishTime < b.finishTime));
    const stars = dnf || !bossBeaten ? 0 : starsFor(rank);
    if (!dnf) this.points += SCORE.finish[rank - 1] ?? 0;
    const time = dnf ? this.time : p.finishTime!;
    this.result = {
      rank,
      stars,
      cleared: stars > 0,
      time,
      distance: this.distance,
      score: this.score,
      dnf,
      bossBeaten,
    };
    ev.push({ t: 'finished', rank, stars, time, dnf, bossBeaten });
  }

  private stepEndless(ev: Ev[]) {
    const e = this.stage.endless!;
    const p = this.player;
    const cps = this.track.checkpoints;
    while (this.checkpoint < cps.length && p.z >= cps[this.checkpoint]!) {
      const bonus = Math.max(e.bonusMin, e.bonus - e.bonusDecay * this.checkpoint);
      this.timeLeft += bonus;
      this.points += SCORE.checkpoint;
      this.checkpoint++;
      const zone = this.track.segmentAt(p.z).zone;
      ev.push({ t: 'checkpoint', index: this.checkpoint, bonus, timeLeft: this.timeLeft, zone });
    }
    const before = this.timeLeft;
    this.timeLeft -= DT;
    if (before > 10 && this.timeLeft <= 10) ev.push({ t: 'timeLow' });
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.state = 'finished';
      p.invuln = Infinity;
      if (this.nitroTime > 0) {
        this.nitroTime = 0;
        p.nitro = false;
        ev.push({ t: 'nitroOff' });
      }
      this.result = {
        rank: 0,
        stars: 0,
        cleared: false,
        time: this.time,
        distance: this.distance,
        score: this.score,
        dnf: false,
        bossBeaten: true,
      };
      ev.push({ t: 'timeUp', distance: this.distance });
    }
  }

  /** 结束之后：玩家松油门滑行停下，对手和车流照常走（只为了画面，不再有事件和计分）。 */
  private coast() {
    const p = this.player;
    const tr = this.track;
    p.speed = Math.max(0, p.speed - 14 * DT);
    p.lean += (0 - p.lean) * Math.min(1, DT * 6);
    this.drift = 0;
    const end = tr.endless ? Infinity : tr.length - 20;
    p.z = Math.min(end, p.z + p.speed * DT);
    for (let i = 0; i < this.ais.length; i++) this.stepRival(this.riders[i + 1]!, this.ais[i]!);
    this.stepTraffic([]);
    this.stepThings([], true);
  }

  // ———————————————————— 路上的东西 ————————————————————

  /** 往路上放一样东西（按 z 插好）。 */
  addThing(kind: ThingKind, z: number, x: number, o: Partial<Thing> = {}): Thing {
    const th: Thing = {
      id: this.nextId++,
      kind,
      z,
      x,
      vz: 0,
      vx: 0,
      t: 0,
      warn: 0,
      on: true,
      dead: 0,
      state: 0,
      a: 0,
      b: 0,
      hits: 0,
      owner: 0,
      ...o,
    };
    // 小怪的初始参数
    if (kind === 'goon') th.vz = 24;
    else if (kind === 'wrongway') th.vz = -12;
    else if (kind === 'camel') th.vz = 2.2;
    else if (kind === 'cow' || kind === 'yak') th.a = this.thingRng.range(-0.35, 0.35);
    else if (kind === 'cracker' || kind === 'laser') th.a = this.thingRng.range(0, 3);
    const list = this.things;
    let i = list.length;
    while (i > 0 && list[i - 1]!.z > z) i--;
    list.splice(i, 0, th);
    return th;
  }

  private stepThings(ev: Ev[], quiet = false) {
    const p = this.player;
    const tr = this.track;
    const hw = tr.halfW;
    const list = this.things;
    let moved = false;
    for (let i = 0; i < list.length; i++) {
      const th = list[i]!;
      th.t += DT;
      if (th.dead > 0) {
        th.dead -= DT;
        if (th.dead <= 0) th.dead = -1;
        continue;
      }
      if (th.warn > 0) {
        th.warn -= DT;
        if (th.warn <= 0) {
          th.warn = 0;
          // 炮弹落地只炸一下，激光开一会儿
          if (th.kind === 'blast') th.b = 0.4;
          if (th.kind === 'laser' && th.owner) th.b = 1.6;
        }
        continue;
      }
      const dz = th.z - p.z;
      switch (th.kind) {
        case 'cracker':
          th.on = (th.t + th.a) % 2.4 < 0.75;
          break;
        case 'laser':
          if (th.owner) th.on = true;
          else th.on = (th.t + th.a) % 3 < 1.5;
          break;
        case 'blast':
        case 'cones':
          if (th.b > 0) {
            th.b -= DT;
            if (th.b <= 0) th.dead = 0.3;
          }
          break;
        case 'rockfall':
          if (th.state === 0 && dz < 120 && dz > 0) {
            th.state = 1;
            th.warn = 1.2;
            th.kind = 'rock';
            if (!quiet) ev.push({ t: 'warn', id: th.id, kind: 'rock' });
          }
          break;
        case 'coconut':
        case 'barrel':
        case 'snowball': {
          th.z += th.vz * DT;
          th.x += (th.vx / hw) * DT;
          if (Math.abs(th.x) > 0.92) {
            th.x = Math.sign(th.x) * 0.92;
            th.vx = -th.vx;
          }
          if (dz < -60) th.dead = -1;
          moved = true;
          break;
        }
        case 'cow':
        case 'yak':
        case 'baraat': {
          // 横穿：等摩托靠近才开始走；牛 / 牦牛走到一半可能停一下
          const speed = th.kind === 'baraat' ? 1.7 : th.kind === 'yak' ? 1.1 : 1.35;
          if (th.state === 0 && dz < 150 && dz > 0) {
            th.state = 1;
            th.vx = -Math.sign(th.x) * speed;
            if (!quiet) ev.push({ t: 'enemy', id: th.id, kind: th.kind, act: 'cross' });
          } else if (th.state === 1) {
            th.x += (th.vx / hw) * DT;
            if (th.kind !== 'baraat' && th.b === 0 && Math.abs(th.x - th.a) < 0.05) {
              th.state = 2;
              th.b = 0.9;
            }
            if (Math.abs(th.x) > 1.3 && Math.sign(th.x) === Math.sign(th.vx)) {
              th.state = 3;
              th.vx = 0;
            }
          } else if (th.state === 2) {
            th.b -= DT;
            if (th.b <= 0) {
              th.b = -1;
              th.state = 1;
            }
          }
          break;
        }
        case 'monkey':
          if (th.state === 0 && dz < 48 && dz > 0) {
            th.state = 1;
            th.vx = -Math.sign(th.x) * 7.5;
            if (!quiet) ev.push({ t: 'enemy', id: th.id, kind: 'monkey', act: 'jump' });
          } else if (th.state === 1) {
            th.x += (th.vx / hw) * DT;
            if (Math.abs(th.x) > 1.3 && Math.sign(th.x) === Math.sign(th.vx)) {
              th.state = 3;
              th.vx = 0;
            }
          }
          break;
        case 'camel':
          th.z += th.vz * DT;
          th.vx = Math.cos(th.t * 1.3) * 0.25;
          th.x += (th.vx / hw) * DT;
          moved = true;
          break;
        case 'wrongway':
          th.z += th.vz * DT;
          if (th.state === 0 && dz < 140 && dz > 0) {
            th.state = 1;
            if (!quiet) ev.push({ t: 'enemy', id: th.id, kind: 'wrongway', act: 'honk' });
          }
          if (dz < -60) th.dead = -1;
          moved = true;
          break;
        case 'goon':
          this.stepGoon(th, ev, quiet);
          moved = true;
          break;
        case 'drone':
          this.stepDrone(th, ev, quiet);
          moved = true;
          break;
        default:
          break;
      }
    }
    // 删掉消失的、身后很远的
    let w = 0;
    for (let i = 0; i < list.length; i++) {
      const th = list[i]!;
      if (th.dead < 0 || th.z < p.z - 150) continue;
      list[w++] = th;
    }
    list.length = w;
    if (moved)
      for (let i = 1; i < list.length; i++) {
        const v = list[i]!;
        let j = i - 1;
        while (j >= 0 && list[j]!.z > v.z) {
          list[j + 1] = list[j]!;
          j--;
        }
        list[j + 1] = v;
      }
  }

  /** 飞车党：先慢慢开；被你追上来就挡你的道，并排时侧身撞过来。超过他以后就不管你了。 */
  private stepGoon(th: Thing, ev: Ev[], quiet: boolean) {
    const p = this.player;
    const hw = this.track.halfW;
    const dz = th.z - p.z;
    if (th.state === 0 && dz < 45 && dz > -2) {
      th.state = 1;
      if (!quiet) ev.push({ t: 'enemy', id: th.id, kind: 'goon', act: 'notice' });
    }
    if (th.state === 1) {
      // 盯着你：比你慢一点点，往你那条道靠
      th.vz = clamp(p.speed * 0.93, 22, 40);
      if (th.a > 0) {
        // 侧撞预警
        th.a -= DT;
        th.vx = 0;
        if (th.a <= 0) th.b = 0.35;
      } else if (th.b > 0) {
        th.b -= DT;
        th.vx = Math.sign(p.x - th.x || 1) * 6.5;
      } else {
        const want = clamp((p.x - th.x) * hw * 2, -2.4, 2.4);
        th.vx = want;
        if (Math.abs(dz) < 3.5 && Math.abs(p.x - th.x) * hw < 2.6 && th.t > 1) {
          th.a = 0.45;
          th.t = 0;
          if (!quiet) ev.push({ t: 'warn', id: th.id, kind: 'goon' });
        }
      }
      if (dz < -12) th.state = 3;
    } else if (th.state === 3) {
      th.vz = 30;
      th.vx = 0;
    }
    th.z += th.vz * DT;
    th.x = clamp(th.x + (th.vx / hw) * DT, -0.9, 0.9);
  }

  /** 无人机：飞到你前面 55 米，往你那条道前方扔路锥（先出红圈），扔三次就飞走。 */
  private stepDrone(th: Thing, ev: Ev[], quiet: boolean) {
    const p = this.player;
    const dz = th.z - p.z;
    if (th.state === 0) {
      if (dz < 220 && dz > 0) {
        th.state = 1;
        th.b = 1.6;
      }
      return;
    }
    if (th.state === 1) {
      const want = p.z + 58 + Math.sin(th.t * 1.7) * 6;
      th.z += clamp((want - th.z) * 3, -60, 70) * DT;
      th.x += clamp(p.x - th.x, -0.5, 0.5) * DT * 1.2;
      th.b -= DT;
      if (th.b <= 0) {
        th.b = 2.4;
        th.a++;
        const tz = p.z + Math.max(45, p.speed * 1.5);
        const lane = this.track.laneAt(p.x);
        this.addThing('cones', tz, this.track.laneX(lane), { warn: 0.9, owner: -1, b: 6 });
        if (!quiet) ev.push({ t: 'enemy', id: th.id, kind: 'drone', act: 'drop' });
        if (th.a >= 3) th.state = 3;
      }
    } else {
      th.z += 70 * DT;
      if (th.z > p.z + 400) th.dead = -1;
    }
  }

  private overlap(r: Rider, th: Thing) {
    const D = THINGS[th.kind];
    const hw = this.track.halfW;
    return (
      Math.abs(th.z - r.z) < (D.len + r.len) / 2 &&
      Math.abs(th.x - r.x) * hw < (Math.min(D.w, hw * 3) + r.w) / 2 - HIT_SLACK
    );
  }

  private collideThings(ev: Ev[]) {
    const fz = this.track.finishZ;
    for (const r of this.riders) {
      if (r.z >= fz) continue;
      const bit = 1 << r.id;
      for (const th of this.things) {
        if (th.z > r.z + 14) break;
        if (th.z < r.z - 14 || th.dead !== 0 || th.warn > 0 || !th.on) continue;
        if (th.hits & bit) continue;
        if (!this.overlap(r, th)) continue;
        const D = THINGS[th.kind];
        if (!r.isPlayer) {
          // 对手不捡道具；Boss 不吃自己扔的东西；飞车党 / 无人机只针对玩家
          if (D.cat === 'pickup' || th.owner === r.id || r.boss) continue;
          if (th.kind === 'goon' || th.kind === 'drone') continue;
        }
        th.hits |= bit;
        this.touch(r, th, ev);
      }
    }
  }

  /** 车手 r 碰上了 th。 */
  private touch(r: Rider, th: Thing, ev: Ev[]) {
    const D = THINGS[th.kind];
    const p = r.isPlayer;
    if (D.cat === 'pickup') {
      th.dead = 0.25;
      const k = th.kind as PickKind;
      const full = (this.inv[k] ?? 0) >= INV_MAX;
      if (!full) this.inv[k] = (this.inv[k] ?? 0) + 1;
      ev.push({ t: 'pickup', kind: k, full });
      return;
    }
    if (p && this.ram > 0) {
      // 冲撞中：能撞翻的撞翻，路障撞飞，动物和别的陷阱直接冲过去
      if (D.knock) this.knock(th, ev);
      else if (
        th.kind === 'cones' ||
        th.kind === 'barrel' ||
        th.kind === 'hay' ||
        th.kind === 'coconut' ||
        th.kind === 'snowball'
      ) {
        th.dead = 0.4;
        ev.push({ t: 'smash', id: th.id, what: th.kind, z: th.z, x: th.x });
      }
      return;
    }
    // 飞车党：从后面追尾把他撞翻；被他侧撞是你吃亏
    if (th.kind === 'goon' && p) {
      if (r.z < th.z - 0.4 && r.speed > th.vz + 2 && th.b <= 0) {
        this.knock(th, ev);
        r.speed *= 0.92;
        ev.push({ t: 'bump', rear: 0, front: -1 });
        return;
      }
    }
    if (th.kind === 'drone') return;
    let effect = D.effect;
    if (effect === 'jump') {
      // 减速带：慢的压过去没事
      effect = r.speed > 30 ? 'bump' : 'none';
      if (p) ev.push({ t: 'trap', rider: r.id, kind: th.kind, effect });
      if (effect === 'none') return;
    }
    switch (effect) {
      case 'crash':
        if (r.invuln > 0) return;
        this.crash(r, 'thing', th.kind, th.id, Math.max(0, th.vz), ev);
        return;
      case 'bump':
        if (r.invuln > 0) return;
        r.speed *= th.kind === 'nails' ? 0.68 : 0.8;
        r.crashed = Math.max(r.crashed, th.kind === 'nails' ? 0.8 : 0.45);
        r.invuln = Math.max(r.invuln, 0.6);
        if (p) this.combo = 0;
        break;
      case 'slow':
        r.speed *= 0.72;
        break;
      case 'slide':
        if (p) {
          this.slide = SLIDE_TIME;
          this.slideDir =
            th.x === r.x ? (this.thingRng.next() < 0.5 ? -1 : 1) : Math.sign(r.x - th.x);
          r.speed *= 0.92;
        } else r.crashed = Math.max(r.crashed, 0.5);
        break;
      case 'splash':
        r.speed *= 0.86;
        if (p) {
          this.blind = Math.max(this.blind, 1.2);
          ev.push({ t: 'blind', kind: 'splash', sec: 1.2 });
        }
        break;
      default:
        return;
    }
    if (D.effect !== 'jump') ev.push({ t: 'trap', rider: r.id, kind: th.kind, effect });
  }

  /** 现在能不能用背包里的 kind（有存货、不在冷却、鞭炮 / 闪电前面要有目标）。 */
  canUse(kind: PickKind) {
    if (this.state !== 'race' || (this.inv[kind] ?? 0) <= 0 || (this.cool[kind] ?? 0) > 0)
      return false;
    if (kind === 'patakha' || kind === 'bijli') return this.zapTargets(kind).length > 0;
    if ((kind === 'mirchi' || kind === 'rocket') && this.ram > 0) return false;
    return true;
  }
  /** 冷却进度 0–1（1 = 刚用完，0 = 好了）。 */
  coolLeft(kind: PickKind) {
    return (this.cool[kind] ?? 0) / COOLDOWN[kind];
  }

  private stepCool() {
    for (const k in this.cool) {
      const c = this.cool[k as PickKind]!;
      if (c > 0) this.cool[k as PickKind] = Math.max(0, c - DT);
    }
  }

  /** 用背包里的一个道具。 */
  private useItem(kind: PickKind, ev: Ev[]) {
    if (!this.canUse(kind)) return;
    this.inv[kind] = (this.inv[kind] ?? 0) - 1;
    this.cool[kind] = COOLDOWN[kind];
    const p = this.player;
    switch (kind) {
      case 'chai':
        this.gainNitro(PICK.chaiNitro, ev);
        break;
      case 'battery':
        this.gainNitro(PICK.batteryNitro, ev);
        break;
      case 'helmet':
        this.shield = Math.min(MAX_SHIELD_STACK, this.shield + 1);
        break;
      case 'bubble':
        this.shield = Math.min(MAX_SHIELD_STACK, this.shield + 1);
        p.invuln = Math.max(p.invuln, PICK.bubbleInvuln);
        break;
      case 'mirchi':
      case 'rocket':
        this.ramKind = kind;
        this.ram = Math.max(this.ram, kind === 'rocket' ? PICK.rocket.time : PICK.mirchi.time);
        p.crashed = 0;
        ev.push({ t: 'ramOn', kind, time: this.ram });
        break;
      case 'patakha':
      case 'bijli':
        this.fire(kind, ev);
        break;
    }
    ev.push({ t: 'use', kind, left: this.inv[kind] ?? 0 });
  }

  private zapTargets(kind: 'patakha' | 'bijli') {
    const p = this.player;
    const P = kind === 'bijli' ? PICK.bijli : PICK.patakha;
    const cands: { d: number; rider?: Rider; th?: Thing }[] = [];
    for (let i = 1; i < this.riders.length; i++) {
      const o = this.riders[i]!;
      const d = o.z - p.z;
      if (d > 2 && d < P.range && o.finishTime === null && o.crashed <= 0)
        cands.push({ d, rider: o });
    }
    for (const th of this.things) {
      const d = th.z - p.z;
      if (d > P.range) break;
      if (d > 2 && THINGS[th.kind].knock && th.dead === 0 && th.warn <= 0) cands.push({ d, th });
    }
    return cands.sort((a, b) => a.d - b.d).slice(0, P.n);
  }

  /** 鞭炮 / 闪电：打前面射程内最近的对手或能放倒的小怪。 */
  private fire(kind: 'patakha' | 'bijli', ev: Ev[]) {
    const cands = this.zapTargets(kind);
    const hits: { z: number; x: number; rider: number }[] = [];
    for (const c of cands) {
      if (c.rider) {
        this.stun(c.rider, PICK.zapStun, ev);
        hits.push({ z: c.rider.z, x: c.rider.x, rider: c.rider.id });
      } else if (c.th) {
        hits.push({ z: c.th.z, x: c.th.x, rider: -1 });
        this.knock(c.th, ev);
      }
    }
    ev.push({ t: 'zap', kind, hits });
  }

  /** 把对手 / Boss 打晕一下（不算他的事故，名次照常算）。 */
  private stun(r: Rider, sec: number, ev: Ev[]) {
    r.speed *= 0.55;
    r.crashed = Math.max(r.crashed, sec);
    r.invuln = Math.max(r.invuln, sec + 0.5);
    const ai = this.ais[r.id - 1];
    if (ai) {
      ai.swipe = 0;
      ai.swipeWarn = 0;
      ai.burst = 0;
    }
    ev.push({ t: 'crash', rider: r.id, with: 'thing', what: 'patakha', otherId: -1, hard: false });
  }

  /** 放倒小怪：倒地消失，往前掉一个这一章的道具。 */
  private knock(th: Thing, ev: Ev[]) {
    th.dead = 0.9;
    th.vx = 0;
    ev.push({ t: 'knock', id: th.id, kind: th.kind, z: th.z, x: th.x });
    const picks = this.stage.picks ?? [];
    if (!picks.length) return;
    const kind = picks[this.thingRng.int(picks.length)]!;
    const lane = this.track.laneAt(th.x);
    this.addThing(kind, th.z + Math.max(25, this.player.speed * 0.9), this.track.laneX(lane));
  }

  /** 冲撞 / 油罐车撞开一辆车：车被推到旁边、掉速。 */
  private smashVehicle(v: Vehicle, by: Rider, ev: Ev[]) {
    if ((v.hitT ?? -1) > this.time) return;
    v.hitT = this.time + 1.5;
    const tr = this.track;
    const dir = v.x >= by.x ? 1 : -1;
    v.x = clamp(v.x + (dir * 1.6) / tr.halfW, -1.1, 1.1);
    v.speed = Math.min(v.speed, by.speed * 0.45);
    v.cruise = Math.max(4, v.cruise * 0.6);
    v.lane = v.toLane = tr.laneAt(v.x);
    v.blink = 0;
    if (by.isPlayer) by.speed *= 0.97;
    else by.speed *= 0.985;
    ev.push({ t: 'smash', id: v.id, what: v.kind, z: v.z, x: v.x });
  }

  // ———————————————————— Boss ————————————————————

  private stepBoss(ev: Ev[]) {
    const b = this.boss!;
    const r = b.rider;
    const p = this.player;
    if (r.finishTime !== null || r.z >= this.track.finishZ) return;
    const phases = b.def.phases;
    const ph = Math.min(
      phases.length - 1,
      Math.floor(clamp(r.z / this.track.finishZ, 0, 0.999) * phases.length),
    );
    if (ph !== b.phase) {
      b.phase = ph;
      b.mi = 0;
      b.cd = Math.min(b.cd, 1);
      ev.push({ t: 'bossPhase', phase: ph });
    }
    if (r.crashed > 0) return;
    b.cd -= DT;
    if (b.cd > 0 || this.time < 3) return;
    const moves = phases[ph]!;
    const mv = moves[b.mi % moves.length]!;
    if (this.bossMove(b, mv, ev)) {
      b.mi++;
      b.fails = 0;
      const lv = clamp((this.stage.n - 10) / 90, 0, 1);
      b.cd = b.def.cd * (1 - 0.25 * lv) * this.thingRng.range(0.85, 1.15);
      ev.push({ t: 'boss', move: mv.m, kind: mv.kind, phase: ph });
    } else if (r.z < p.z - 15 && ai0(b).burst <= 0 && b.fails > 4) {
      // 玩家跑到前面去了：开氮气追
      ai0(b).burst = 2;
      b.fails = 0;
      b.cd = b.def.cd * 0.8;
      ev.push({ t: 'boss', move: 'burst', phase: ph });
    } else {
      b.cd = 0.25;
      if (++b.fails > 12) {
        b.mi++;
        b.fails = 0;
      }
    }
  }

  /** 放一招；条件不满足（玩家不在位置上）返回 false。 */
  private bossMove(b: BossState, mv: Move, ev: Ev[]): boolean {
    const r = b.rider;
    const ai = b.ai;
    const p = this.player;
    const tr = this.track;
    const hw = tr.halfW;
    const behind = r.z - p.z;
    const lat = Math.abs(r.x - p.x) * hw;
    const n = mv.n ?? 1;
    switch (mv.m) {
      case 'burst':
        ai.burst = 2;
        return true;
      case 'block':
        if (behind < 0 || behind > 70) return false;
        ai.block = 4;
        return true;
      case 'swipe':
        if (Math.abs(behind) > 6 || lat > 4.5 || lat < 0.6) return false;
        ai.swipeWarn = SWIPE_WARN;
        ai.swipeDir = Math.sign(p.x - r.x) || 1;
        ev.push({ t: 'warn', id: r.id, kind: 'boss' });
        return true;
      case 'splash':
        if (behind < 3 || behind > 32 || lat > 3) return false;
        if (this.ram <= 0) {
          this.blind = Math.max(this.blind, 1.4);
          p.speed *= 0.9;
          ev.push({ t: 'blind', kind: 'splash', sec: 1.4 });
        }
        return true;
      case 'flash':
        if (behind < 5 || behind > 90) return false;
        this.blind = Math.max(this.blind, 1);
        ev.push({ t: 'blind', kind: 'flash', sec: 1 });
        return true;
      case 'drop': {
        if (behind < 10 || behind > 140) return false;
        const lane = tr.laneAt(r.x);
        for (let i = 0; i < n; i++) {
          const L = clamp(lane + (i === 0 ? 0 : p.x > r.x ? 1 : -1) * i, 0, tr.lanes - 1);
          this.addThing(mv.kind!, r.z - r.len / 2 - 2 - i * 4, tr.laneX(L), { owner: r.id });
        }
        return true;
      }
      case 'roll': {
        if (behind < 10 || behind > 150) return false;
        for (let i = 0; i < n; i++) {
          const vx = (this.thingRng.next() < 0.5 ? -1 : 1) * this.thingRng.range(0.6, 2.2);
          const vz = mv.kind === 'barrel' ? 11 : mv.kind === 'snowball' ? 9 : 12;
          this.addThing(mv.kind!, r.z - r.len / 2 - 1.5 - i * 3, r.x, { owner: r.id, vz, vx });
        }
        return true;
      }
      case 'rain': {
        if (behind < -40 || behind > 220) return false;
        const lanes: number[] = [tr.laneAt(p.x)];
        while (lanes.length < Math.min(n, tr.lanes - 1)) {
          const L = this.thingRng.int(tr.lanes);
          if (!lanes.includes(L)) lanes.push(L);
        }
        const warn = mv.kind === 'laser' ? 1 : mv.kind === 'blast' ? 1.1 : 1.25;
        lanes.forEach((L, i) => {
          const z = p.z + Math.max(42, p.speed * (warn + 0.5)) + i * 10;
          this.addThing(mv.kind!, z, tr.laneX(L), { owner: r.id, warn });
          ev.push({ t: 'warn', id: this.nextId - 1, kind: mv.kind! });
        });
        return true;
      }
    }
    return false;
  }
}
