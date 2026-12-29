/**
 * 第 1–100 关的生成：只看关卡号，同一关永远一样。
 *
 * 10 章，每章 10 关一种地貌（见 things.ts 的 CHAPTERS）：1–50 田野 → 城市 → 海边 → 山路 → 沙漠，
 * 第 51 关起换画风：季风 → 夜路 → 雪山 → 排灯节 → 霓虹高速。车道数跟地貌走。
 * 每章第 10 关是 Boss 关（第 50 关大 Boss、第 100 关最终 Boss），要赢过 Boss 才算过关。
 * 赛道：第 1 关 3 公里（一分钟左右），慢慢涨到 5.6 公里左右；弯越来越急、坡越来越多。
 * 车流：前几关很稀、不变道；新车型按 INTRO 的关卡依次出现；密度和变道频率跟着关卡慢慢涨。
 * 路上的东西（placeThings）：第 2 关起有道具，第 3 关起有陷阱，第 4 关起有小怪，种类按章节换，数量按关卡涨。
 * 对手：水平 = 长期慢慢涨 + 每 10 关一个循环（Boss 关是峰，过了回落）。
 * 第 1 关和以前完全一样（记录榜比第 1 关的用时）：赛道、车流、对手都没动，也不摆东西。
 * 系数用 bot 模拟调过（pnpm --filter @khelo/game-sadak sim）。
 *
 * 无尽（计时赛，过了第 ENDLESS_FROM 关解锁）：makeEndless(seed) 给出一条没有尽头的路，
 * 大约每 1.1 公里一个检查点（同时换主题），过检查点加时间，加的时间越来越少，车越来越多。
 */
import { makeRng, mixSeed, type Rng } from '../../../_kit/src/td';
import {
  VMAX,
  type RivalDef,
  type StageDef,
  type ThingSeed,
  type TrafficDef,
  type VehicleKind,
} from './race';
import { BOSSES, chapterOf, THINGS, type Chapter, type ThingKind } from './things';
import { SEG_LEN, ZONES, type ChunkDef, type PieceDef, type Zone } from './track';

export const MAX_STAGE = 100;
export const ENDLESS_FROM = 10;
export const BOSS_EVERY = 10;
/** 第几关起是第二段（新画风，素材在 sadak2 图集）。 */
export const PART2_FROM = 51;
/** 第几关起在后台下第二段的素材。 */
export const PREFETCH_FROM = 44;
/** 调数值用的全局旋钮（sim 的命令行参数会改它）：rival 加在对手极速比例上，traffic 乘在车流密度上。 */
export const tune = { rival: 0, traffic: 1, boss: 0 };

/** 每种车第几关开始出现。 */
export const INTRO: Record<VehicleKind, number> = {
  car: 1,
  auto: 1,
  tempo: 3,
  truck: 5,
  bus: 8,
  tractor: 12,
};
/** 各主题的车型权重、车流密度系数、坡度系数、车道数。 */
const ZONE: Record<
  Zone,
  { kinds: Record<VehicleKind, number>; dens: number; hill: number; curve: number; lanes: number }
> = {
  fields: {
    kinds: { car: 3, auto: 2, tempo: 2, truck: 2, bus: 1, tractor: 2 },
    dens: 1,
    hill: 0.5,
    curve: 1,
    lanes: 3,
  },
  city: {
    kinds: { car: 4, auto: 4, tempo: 2, truck: 1, bus: 3, tractor: 0 },
    dens: 1.1,
    hill: 0.3,
    curve: 0.85,
    lanes: 4,
  },
  coast: {
    kinds: { car: 4, auto: 2, tempo: 2, truck: 1, bus: 2, tractor: 0.5 },
    dens: 0.95,
    hill: 0.7,
    curve: 1.05,
    lanes: 3,
  },
  ghat: {
    kinds: { car: 3, auto: 1, tempo: 2, truck: 3, bus: 3, tractor: 0 },
    dens: 0.65,
    hill: 1.6,
    curve: 1.15,
    lanes: 2,
  },
  desert: {
    kinds: { car: 3, auto: 1, tempo: 2, truck: 4, bus: 2, tractor: 1 },
    dens: 0.85,
    hill: 1,
    curve: 0.9,
    lanes: 4,
  },
  night: {
    kinds: { car: 3, auto: 1, tempo: 2, truck: 4, bus: 3, tractor: 0.5 },
    dens: 0.9,
    hill: 0.8,
    curve: 1,
    lanes: 3,
  },
  monsoon: {
    kinds: { car: 4, auto: 3, tempo: 2, truck: 2, bus: 3, tractor: 0.5 },
    dens: 0.9,
    hill: 0.6,
    curve: 1,
    lanes: 3,
  },
  snow: {
    kinds: { car: 3, auto: 0, tempo: 2, truck: 3, bus: 2, tractor: 0 },
    dens: 0.5,
    hill: 1.5,
    curve: 1.15,
    lanes: 3,
  },
  diwali: {
    kinds: { car: 4, auto: 4, tempo: 2, truck: 1, bus: 2, tractor: 0 },
    dens: 0.85,
    hill: 0.3,
    curve: 0.9,
    lanes: 4,
  },
  neon: {
    kinds: { car: 5, auto: 1, tempo: 2, truck: 2, bus: 2, tractor: 0 },
    dens: 0.85,
    hill: 0.6,
    curve: 1,
    lanes: 4,
  },
};

const NAMES = [
  'Arjun',
  'Bunty',
  'Chhotu',
  'Deepa',
  'Farhan',
  'Guddu',
  'Harleen',
  'Imran',
  'Jassi',
  'Kavya',
  'Lucky',
  'Monty',
  'Nikki',
  'Pappu',
  'Rocky',
  'Sunny',
  'Tina',
  'Vicky',
  'Zoya',
  'Raju',
] as const;
export function zoneAt(n: number): Zone {
  return chapterOf(n).zone;
}
/** 这一关的 Boss 名字；不是 Boss 关返回 null。 */
export function bossAt(n: number): string | null {
  return n % BOSS_EVERY === 0 ? BOSSES[chapterOf(n).boss].name : null;
}
/** 0–1：对手水平。前三关是新手关；之后每 10 关一个循环（第 10 关是峰），长期慢慢涨。 */
export function tension(n: number) {
  if (n <= 3) return 0.04 * n;
  const phase = (n - 1) % 10;
  const long = Math.min(1, n / 100);
  const saw = phase === 9 ? 0.92 : 0.35 + phase * 0.06;
  return Math.min(1, 0.12 + 0.45 * long + 0.36 * saw * (0.55 + 0.45 * long));
}
/** 赛道长度（米，不含冲线后的滑行区）。Boss 关长一点，第 50 / 100 关再长一点。 */
export function lengthAt(n: number) {
  const base = 3000 + 3400 * (1 - Math.exp(-(n - 1) / 70));
  const k = n % 50 === 0 ? 1.15 : n % BOSS_EVERY === 0 ? 1.08 : 1;
  return Math.round((base * k) / 50) * 50;
}

interface RoadCfg {
  /** 弯度上限。 */
  maxCurve: number;
  /** 弯道占多少（0–1）。 */
  twist: number;
  /** 坡度系数。 */
  hill: number;
  hairpin: boolean;
}

/** 随机拼一块路，总长约 meters 米。head / tail = 头尾各留多少米直路。 */
function makePieces(
  rng: Rng,
  meters: number,
  cfg: RoadCfg,
  head: number,
  tail: number,
): PieceDef[] {
  const out: PieceDef[] = [];
  const want = Math.round(meters / SEG_LEN);
  let used = 0;
  const add = (enter: number, hold: number, leave: number, curve: number, hill: number) => {
    out.push({ enter, hold, leave, curve: Math.round(curve * 100) / 100, hill: Math.round(hill) });
    used += enter + hold + leave;
  };
  const hillOf = (segs: number) => {
    if (rng.next() > 0.3 + cfg.hill * 0.3) return 0;
    // 平均坡度不超过约 9%
    const h = Math.min(rng.range(6, 20) * cfg.hill, segs * SEG_LEN * 0.09);
    return rng.next() < 0.5 ? h : -h;
  };
  const tailSegs = Math.round(tail / SEG_LEN);
  if (head > 0) add(0, Math.round(head / SEG_LEN), 0, 0, 0);
  let side = rng.next() < 0.5 ? -1 : 1;
  while (used < want - tailSegs - 30) {
    const r = rng.next();
    const c = cfg.maxCurve * rng.range(0.45, 1);
    if (r > cfg.twist) {
      // 直路（可能带坡）
      const len = rng.int(40) + 30;
      add(Math.floor(len / 4), Math.floor(len / 2), Math.floor(len / 4), 0, hillOf(len));
    } else if (r < cfg.twist * 0.25) {
      // S 弯：两个方向相反的弯连着
      const e = rng.int(8) + 12;
      const h = rng.int(16) + 14;
      add(e, h, e, c * side, 0);
      add(e, h, e, -c * side, hillOf(e * 2 + h));
    } else if (cfg.hairpin && r < cfg.twist * 0.4) {
      // 发卡弯：又急又长
      add(12, rng.int(20) + 30, 12, cfg.maxCurve * side, hillOf(60));
      side = -side;
    } else {
      const e = rng.int(12) + 14;
      const h = rng.int(34) + 16;
      add(e, h, e, c * side, hillOf(e * 2 + h));
      if (rng.next() < 0.6) side = -side;
    }
  }
  add(0, Math.max(tailSegs, want - used), 0, 0, 0);
  return out;
}

function roadCfg(n: number, zone: Zone): RoadCfg {
  const z = ZONE[zone];
  const grow = Math.min(1, n / 120);
  const base = n <= 3 ? 1.4 + n * 0.3 : 2.6 + 3.4 * grow;
  return {
    maxCurve: Math.min(6, base * z.curve),
    twist: n <= 3 ? 0.35 : Math.min(0.72, 0.45 + 0.27 * grow),
    hill: (n <= 3 ? 0.3 : Math.min(1, 0.4 + n / 100)) * z.hill,
    hairpin: zone === 'ghat' && n >= 20,
  };
}

function trafficAt(n: number, zone: Zone, lanes: number, tens: number): TrafficDef {
  const z = ZONE[zone];
  const long = Math.min(1, n / 200);
  const kinds: Partial<Record<VehicleKind, number>> = {};
  for (const k of Object.keys(INTRO) as VehicleKind[]) {
    if (n < INTRO[k] || !z.kinds[k]) continue;
    // 刚登场的车型头几关多出一些
    kinds[k] = z.kinds[k] * (n - INTRO[k] <= 2 && INTRO[k] > 1 ? 2.5 : 1);
  }
  // 每条车道每公里多少辆
  const perLane = n <= 3 ? 3.5 + n * 0.7 : 6.5 + 4 * long + 1.5 * tens;
  return {
    density: Math.round(perLane * lanes * z.dens * tune.traffic * 10) / 10,
    speed: 1,
    kinds,
    laneChange: n < 4 ? 0 : Math.min(1.2, 0.3 + 0.6 * long + 0.3 * tens),
  };
}

const ramp = (n: number, a: number, b: number) => Math.max(0, Math.min(1, (n - a) / (b - a)));
/** 100 关版给对手极速加的量（比例）。 */
export function rivalBonus(n: number) {
  if (n <= 3) return 0;
  return 0.07 * ramp(n, 3, 18) + 0.035 * ramp(n, 20, 50) - 0.075 * ramp(n, 55, 100);
}

/** Boss 的极速（相对玩家不开氮气的极速）：从比你慢 1%，涨到快 2%（落后时会追，见 race.ts BOSS_RUBBER）。 */
export function bossTop(n: number) {
  return 1.02 - 0.035 * ramp(n, 50, 100) + tune.boss;
}

function rivalsAt(n: number, rng: Rng, tens: number, boss: string | null): RivalDef[] {
  const bossDef = boss ? BOSSES[chapterOf(n).boss] : null;
  // 最快的对手极速 = 玩家极速（不开氮气）的 87%–107%；后面的依次慢 1.4%
  // 100 关版的修正（前三关不动，第 1 关的记录照样能比）：前半段对手更快一点，
  // 后半段陷阱和小怪多，对手稍微放慢
  const top = 0.87 + 0.2 * tens + tune.rival + rivalBonus(n);
  const used = new Set<string>();
  const out: RivalDef[] = [];
  for (let k = 0; k < 5; k++) {
    let name: string;
    do name = rng.pick(NAMES);
    while (used.has(name));
    used.add(name);
    const isBoss = !!boss && k === 0;
    const skill = Math.max(0, Math.min(1, tens - k * 0.06 + (isBoss ? 0.15 : 0)));
    out.push({
      name: isBoss ? boss : name,
      color: isBoss ? 7 : k + 1,
      top:
        Math.round(
          VMAX *
            (isBoss
              ? bossTop(n) + rng.range(-0.004, 0.004)
              : top - k * (n > 3 ? 0.009 : 0.014) + rng.range(-0.004, 0.004)) *
            100,
        ) / 100,
      corner: Math.round((0.45 + 0.5 * skill) * 100) / 100,
      react: Math.round((0.55 - 0.3 * skill) * 100) / 100,
      mistake: Math.round((0.02 - 0.015 * skill) * 1000) / 1000,
      ...(isBoss && bossDef ? { boss: true, w: bossDef.w, len: bossDef.len } : {}),
    });
  }
  // 发车顺序打乱：最快的不一定排最前
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** 调数值用：路上东西的数量倍数（sim 的命令行参数会改它）。 */
export const thingTune = { traps: 1, enemies: 1, picks: 1 };

/**
 * 往路上摆东西：道具、陷阱、小怪。每样东西各占一条车道的一小段，前后 30 米内不和别的东西挤在同一条道，
 * 同一处最多占掉 lanes - 1 条道（总有一条能走）。Boss 关陷阱少一点（让玩家专心对付 Boss）。
 */
export function placeThings(n: number, length: number, lanes: number): ThingSeed[] {
  if (n <= 1) return [];
  const ch = chapterOf(n);
  const k = ((n - 1) % BOSS_EVERY) + 1;
  const boss = k === BOSS_EVERY;
  const rng = makeRng(mixSeed(n, 0x7419));
  const km = length / 1000;
  const g = Math.min(1, (n - 2) / 85);
  const part2 = ch.part === 2 ? (ch.lanes === 2 ? 0.6 : 0.72) : 1;
  const nPick = Math.round(km * (1.8 - 0.4 * g) * thingTune.picks);
  const nTrap =
    n < 3
      ? 0
      : Math.round(km * (1.4 + 2.2 * g + 0.1 * k) * (boss ? 0.6 : 1) * part2 * thingTune.traps);
  const nEnemy =
    n < 4
      ? 0
      : Math.round(km * (0.7 + 1.1 * g + 0.05 * k) * (boss ? 0.5 : 1) * part2 * thingTune.enemies);
  const out: ThingSeed[] = [];
  const z0 = 320;
  const z1 = length - 160;
  const laneX = (i: number) => -1 + (2 * i + 1) / lanes;
  const busy = (z: number, x: number, gap: number) => {
    let near = 0;
    for (const o of out) {
      if (Math.abs(o.z - z) > gap) continue;
      if (Math.abs(o.x - x) < 1.2 / lanes || THINGS[o.kind].w > 20) return true;
      near++;
    }
    return near >= lanes - 1;
  };
  const put = (kind: ThingKind, gap: number, side = false) => {
    for (let tries = 0; tries < 12; tries++) {
      const z = Math.round(z0 + rng.next() * (z1 - z0));
      let x: number;
      if (side) x = rng.next() < 0.5 ? -1.28 : 1.28;
      else if (THINGS[kind].w > 20) x = 0;
      else x = laneX(rng.int(lanes));
      if (busy(z, side ? 0 : x, gap)) continue;
      out.push({ kind, z, x });
      return;
    }
  };
  const pickW = ch.picks.map((p) => p[1]);
  for (let i = 0; i < nPick; i++) put(ch.picks[rng.weighted(pickW)]![0], 30);
  const trapW = ch.traps.map((p) => p[1]);
  for (let i = 0; i < nTrap; i++) put(ch.traps[rng.weighted(trapW)]![0], 34);
  // 小怪第 4 关起出现，每章只出本章那几种（见 CHAPTERS）
  const enemies = ch.enemies;
  const enemyW = enemies.map((p) => p[1]);
  for (let i = 0; i < nEnemy; i++) {
    const kind = enemies[rng.weighted(enemyW)]![0];
    const crossing = kind === 'goat' || kind === 'sheep' || kind === 'baraat' || kind === 'peacock';
    put(kind, crossing ? 60 : 40, crossing);
  }
  return out.sort((a, b) => a.z - b.z);
}

export function makeStage(n: number): StageDef {
  const seed = mixSeed(n, 0x5adc);
  const rng = makeRng(seed);
  const ch: Chapter = chapterOf(n);
  const zone = ch.zone;
  const tens = tension(n);
  const boss = bossAt(n);
  const length = lengthAt(n);
  const lanes = ZONE[zone].lanes;
  return {
    n,
    seed,
    track: {
      seed,
      lanes,
      chunks: [{ zone, pieces: makePieces(rng, length, roadCfg(n, zone), 260, 300) }],
    },
    traffic: trafficAt(n, zone, lanes, tens),
    rivals: rivalsAt(n, rng, tens, boss),
    rubber: n <= 3 ? 0.5 : 1,
    boss,
    bossId: boss ? ch.boss : null,
    things: placeThings(n, length, lanes),
    picks: ch.picks.map((p) => p[0]),
    endless: null,
  };
}

/** 无尽模式一块路（= 两个检查点之间）有多长（米）。 */
export const ENDLESS_CHUNK = 1100;

/**
 * 无尽 / 计时赛：3 车道，没有对手。开局 40 秒，第 i 个检查点加 max(15, 26 - 0.6 i) 秒
 * （全速跑一块约 22 秒，所以越往后越要少撞、多用氮气）；车流从每公里 16 辆涨到 40 辆。
 * 路的难度：第 i 块相当于闯关第 10 + 8i 关。
 */
export function makeEndless(seed: number): StageDef {
  const first = ((seed % ZONES.length) + ZONES.length) % ZONES.length;
  const chunk = (i: number): ChunkDef => {
    const zone = ZONES[(first + i) % ZONES.length]!;
    // 难度按旧版 999 关的曲线：第 i 块 ≈ 第 10 + 8i 关（100 关后封顶）
    const n = Math.min(MAX_STAGE, ENDLESS_FROM + i * 8);
    const cfg = roadCfg(n, zone);
    // 无尽不出发卡弯（整条路固定 3 车道）
    cfg.hairpin = false;
    return {
      zone,
      pieces: makePieces(
        makeRng(mixSeed(seed, 0xe0 + i)),
        ENDLESS_CHUNK,
        cfg,
        i === 0 ? 200 : 0,
        60,
      ),
    };
  };
  return {
    n: 0,
    seed: mixSeed(seed, 0xe5d1),
    track: { seed: mixSeed(seed, 0x7ac), lanes: 3, chunks: [chunk(0)], more: chunk },
    traffic: {
      density: 16,
      speed: 1,
      kinds: { car: 3, auto: 2, tempo: 2, truck: 3, bus: 2, tractor: 1 },
      laneChange: 0.7,
      grow: 1.5,
      cap: 40,
    },
    rivals: [],
    rubber: 0,
    boss: null,
    bossId: null,
    things: [],
    picks: [],
    endless: { startTime: 40, bonus: 26, bonusDecay: 0.6, bonusMin: 15 },
  };
}
