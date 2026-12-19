/**
 * 击出的球：飞行（带简化空气阻力的抛体）→ 落地弹跳 → 滚动（摩擦），
 * 再和 11 个守场员对一遍：六分 / 四分 / 接杀 / 被接到（能跑几分、多跑一分的风险）。
 */
import type { Hit } from './batting';
import { DEG, PITCH, dist, isBeyondBoundary, type Fielder, type Vec2, type Venue } from './field';
import { clamp, type Rng } from './rng';

export interface PathSample {
  t: number;
  x: number;
  y: number;
  z: number;
}

export interface FieldSkill {
  /** 跑动速度 m/s */
  speed: number;
  /** 反应时间 s */
  react: number;
  /** 接高球的基础成功率 */
  catching: number;
  /** 回传球速 m/s */
  throwSpeed: number;
  /** 回传砸中/传准的概率（决定抢分被杀的概率） */
  accuracy: number;
}

/** 关卡的守备水平 0..1 → 具体数值 */
export function fieldSkill(level: number): FieldSkill {
  const s = clamp(level, 0, 1);
  return {
    speed: 5.6 + 1.9 * s,
    react: 0.42 - 0.17 * s,
    catching: 0.62 + 0.33 * s,
    throwSpeed: 24 + 9 * s,
    accuracy: 0.45 + 0.45 * s,
  };
}

export type FlightKind = 'six' | 'four' | 'caught' | 'fielded' | 'dropped';

export interface RunOption {
  runs: number;
  /** 被 run out 的概率 0..1（安全选项 = 0） */
  risk: number;
}

export interface FlightResult {
  kind: FlightKind;
  /** 球的轨迹采样（到结束事件为止），渲染直接插值 */
  path: PathSample[];
  /** 结束事件的时间和位置（接住/捡到/出界） */
  t: number;
  at: Vec2;
  /** 处理这个球的守场员 */
  fielderId?: number;
  /** 第一次落地点（高球），滚地球没有 */
  firstBounce?: PathSample;
  /** 球回到三柱门的时刻（fielded/dropped 才有） */
  throwBackAt?: number;
  /** 回传的目标端：击球手端 or 投手端 */
  throwTo?: Vec2;
  /** 可选的跑分方案：第一个是安全的，后面是“多抢一分”带风险 */
  runOptions: RunOption[];
}

const G = 9.81;
const DT = 0.04;
/** 空气阻力系数（1/m） */
const DRAG = 0.006;

/** 只算球自己的轨迹（不管守场员）。返回采样 + 第一次落地 + 出界信息。 */
export function simulatePath(hit: Hit, venue: Venue) {
  const path: PathSample[] = [];
  const ground = hit.launchDeg <= 5;
  const dx = Math.sin(hit.dirDeg * DEG);
  const dy = Math.cos(hit.dirDeg * DEG);
  const el = (ground ? 0 : hit.launchDeg) * DEG;
  let vh = hit.speed * Math.cos(el);
  let vz = ground ? 0 : hit.speed * Math.sin(el);
  let x = 0;
  let y = 0;
  let z = ground ? 0 : 0.8;
  let t = 0;
  let rolling = ground;
  let firstBounce: PathSample | undefined;
  let boundary: { six: boolean } | undefined;
  path.push({ t, x, y, z });
  const k = DRAG * venue.drag;
  while (t < 14) {
    t += DT;
    if (rolling) {
      vh -= (venue.friction + 0.003 * vh * vh) * DT;
      if (vh <= 0.6) break;
    } else {
      const v = Math.hypot(vh, vz);
      vh -= k * v * vh * DT;
      vz -= (G + k * v * vz) * DT;
      z += vz * DT;
      if (z <= 0) {
        z = 0;
        firstBounce ??= { t, x: x + dx * vh * DT, y: y + dy * vh * DT, z: 0 };
        vz = -vz * 0.4;
        vh *= 0.7;
        if (vz < 1.3) {
          rolling = true;
          vz = 0;
        }
      }
    }
    x += dx * vh * DT;
    y += dy * vh * DT;
    path.push({ t, x, y, z });
    if (isBeyondBoundary(venue, { x, y })) {
      boundary = { six: !rolling && !firstBounce };
      break;
    }
  }
  return { path, firstBounce, boundary, ground };
}

/** 高球在不被拦截时的第一落点离击球手的距离（调参/测试用） */
export function carryDistance(hit: Hit, venue: Venue): number {
  // 不让边界截断轨迹
  const open = { ...venue, square: 1e4, straight: 1e4 };
  const { path, firstBounce } = simulatePath(hit, open);
  const p = firstBounce ?? path[path.length - 1]!;
  return Math.hypot(p.x, p.y);
}

export interface Runner {
  /** 跑动速度 m/s（来自击球手 Running 属性） */
  speed: number;
}
export function runnerSpeed(runningStat: number): number {
  return 5.7 + 0.21 * runningStat;
}
/** 跑完 n 分需要的时间（秒）：起跑反应 + 每趟约 16 m（两人都提前离垒）+ 掉头 */
export function runTime(n: number, runner: Runner): number {
  if (n <= 0) return 0;
  return 0.25 + n * (16 / runner.speed) + (n - 1) * 0.3;
}

/** 多抢一分的出局概率：晚到的程度（秒）→ S 曲线，再乘上回传准度 */
export function runOutRisk(lateBy: number, accuracy: number): number {
  const pLate = 1 / (1 + Math.exp(-lateBy / 0.28));
  return clamp(pLate * (0.35 + 0.65 * accuracy), 0, 0.97);
}

/**
 * 击出的球 + 守场员 → 结果。
 * rng 只用来掷“接球是否成功”，同种子同结果。
 */
export function resolveFlight(
  hit: Hit,
  venue: Venue,
  fielders: readonly Fielder[],
  skill: FieldSkill,
  runner: Runner,
  rng: Rng,
): FlightResult {
  const { path, firstBounce, boundary, ground } = simulatePath(hit, venue);
  const tried = new Set<number>();
  const endAt = (i: number, kind: FlightKind, fielderId?: number): FlightResult => {
    const s = path[i]!;
    return {
      kind,
      path: path.slice(0, i + 1),
      t: s.t,
      at: { x: s.x, y: s.y },
      fielderId,
      firstBounce: firstBounce && firstBounce.t <= s.t ? firstBounce : undefined,
      runOptions: [],
    };
  };

  for (let i = 1; i < path.length; i++) {
    const s = path[i]!;
    const airborne = !ground && (!firstBounce || s.t < firstBounce.t);
    let best: { f: Fielder; margin: number } | undefined;
    for (const f of fielders) {
      const react =
        f.role === 'keeper' ? 0.12 : f.role === 'bowler' ? skill.react + 0.25 : skill.react;
      const speed = f.role === 'keeper' ? 4.6 : skill.speed;
      const reach = Math.max(0, s.t - react) * speed + (airborne ? 1.0 : 0.75);
      const margin = reach - dist(f, s);
      if (margin < 0) continue;
      if (airborne ? s.z > 2.5 : s.z > 1.3) continue;
      if (airborne && tried.has(f.id)) continue;
      if (!best || margin > best.margin) best = { f, margin };
    }
    if (!best) continue;
    const { f, margin } = best;
    if (airborne) {
      // 接杀尝试：够得很勉强 = 飞扑；近距离的快球来不及反应
      tried.add(f.id);
      const prev = path[i - 1]!;
      const ballSpeed = Math.hypot(s.x - prev.x, s.y - prev.y, s.z - prev.z) / DT;
      let p = skill.catching * (margin > 1.2 ? 1 : 0.62);
      if (f.role === 'keeper') p = Math.max(p, 0.8) * (margin > 0.6 ? 1 : 0.75);
      else if (s.t < 0.7) p *= 0.5;
      if (ballSpeed > 27) p *= 0.75;
      if (rng() < p) return endAt(i, 'caught', f.id);
      // 脱手：球掉在原地，多给 1.1 秒
      const r = endAt(i, 'dropped', f.id);
      return withRuns(r, r.t + 1.1, skill, runner);
    }
    // 正好打到手里 → 出手快；勉强够到（飞扑/弯腰）→ 起身、转身要更久，这就是抢一分的机会
    const r = endAt(i, 'fielded', f.id);
    return withRuns(r, r.t + 0.6 + 0.7 * clamp(1 - margin / 3, 0, 1), skill, runner);
  }

  if (boundary) {
    const r = endAt(path.length - 1, boundary.six ? 'six' : 'four');
    r.runOptions = [{ runs: boundary.six ? 6 : 4, risk: 0 }];
    return r;
  }
  // 球自己停下了（很轻的球）：最近的守场员跑过去捡
  const last = path[path.length - 1]!;
  let tPick = Infinity;
  let who: Fielder | undefined;
  for (const f of fielders) {
    const speed = f.role === 'keeper' ? 4.6 : skill.speed;
    const tt = skill.react + Math.max(0, dist(f, last) - 0.75) / speed;
    if (tt < tPick) {
      tPick = tt;
      who = f;
    }
  }
  const r = endAt(path.length - 1, 'fielded', who?.id);
  r.t = Math.max(last.t, tPick);
  return withRuns(r, r.t + 0.7, skill, runner);
}

/** 算回传时间 → 安全分数 + 抢分风险 */
function withRuns(
  r: FlightResult,
  releaseAt: number,
  skill: FieldSkill,
  runner: Runner,
): FlightResult {
  const ends: Vec2[] = [
    { x: 0, y: PITCH.batStumpsY },
    { x: 0, y: PITCH.bowlStumpsY },
  ];
  const dA = dist(r.at, ends[0]!);
  const dB = dist(r.at, ends[1]!);
  const d = Math.min(dA, dB);
  // 远距离回传要一个弹地/接力，慢一点
  const back = releaseAt + d / skill.throwSpeed + (d > 50 ? 0.5 : 0);
  r.throwBackAt = back;
  r.throwTo = dA <= dB ? ends[0] : ends[1];
  let safe = 0;
  while (safe < 3 && runTime(safe + 1, runner) <= back - 0.1) safe += 1;
  r.runOptions = [{ runs: safe, risk: 0 }];
  if (safe < 3) {
    const risk = runOutRisk(runTime(safe + 1, runner) - back, skill.accuracy);
    if (risk < 0.9) r.runOptions.push({ runs: safe + 1, risk: Math.max(0.02, risk) });
  }
  return r;
}
