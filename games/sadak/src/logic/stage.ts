/**
 * 第 1–999 关的生成：只看关卡号，同一关永远一样。
 *
 * 赛道：第 1 关 3 公里（一分钟左右），慢慢涨到 6.4 公里（两分多钟）；弯越来越急、坡越来越多。
 * 主题每 5 关换一个（田野 → 城市 → 海岸 → 山路 → 沙漠 → 夜路），车道数跟主题走（山路 2 条，城市 / 沙漠 4 条）。
 * 车流：前几关很稀、不变道；新车型按 INTRO 的关卡依次出现；密度和变道频率跟着关卡慢慢涨。
 * 对手：水平 = 长期慢慢涨 + 每 10 关一个循环（第 10、20… 关是“冠军赛”，有一个有名有姓的冠军对手，过了回落）。
 * 系数用 bot 模拟调过（pnpm --filter @khelo/game-sadak sim）。
 *
 * 无尽（计时赛，过了第 ENDLESS_FROM 关解锁）：makeEndless(seed) 给出一条没有尽头的路，
 * 大约每 1.1 公里一个检查点（同时换主题），过检查点加时间，加的时间越来越少，车越来越多。
 */
import { makeRng, mixSeed, type Rng } from '../../../_kit/src/td';
import { VMAX, type RivalDef, type StageDef, type TrafficDef, type VehicleKind } from './race';
import { SEG_LEN, ZONES, type ChunkDef, type PieceDef, type Zone } from './track';

export const MAX_STAGE = 999;
export const ENDLESS_FROM = 10;
export const BOSS_EVERY = 10;
export const ZONE_EVERY = 5;
/** 调数值用的全局旋钮（sim 的命令行参数会改它）：rival 加在对手极速比例上，traffic 乘在车流密度上。 */
export const tune = { rival: 0, traffic: 1 };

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
/** 冠军赛（每 10 关）的冠军，轮着来。 */
export const CHAMPIONS = [
  'Toofan Singh',
  'Bijli Rani',
  'Sher Khan',
  'Rocket Raja',
  'Highway Queen',
  'Dhoom Dev',
  'Tezz Tara',
  'Nawab Nitro',
  'Ghat Guru',
  'Sultan Speed',
] as const;

export function zoneAt(n: number): Zone {
  return ZONES[Math.floor((n - 1) / ZONE_EVERY) % ZONES.length]!;
}
/** 这一关的冠军对手名字；不是冠军赛返回 null。 */
export function bossAt(n: number): string | null {
  return n % BOSS_EVERY === 0 ? CHAMPIONS[(n / BOSS_EVERY - 1) % CHAMPIONS.length]! : null;
}
/** 0–1：对手水平。前三关是新手关；之后每 10 关一个循环（第 10 关是峰），长期慢慢涨。 */
export function tension(n: number) {
  if (n <= 3) return 0.04 * n;
  const phase = (n - 1) % 10;
  const long = Math.min(1, n / 150);
  const saw = phase === 9 ? 0.92 : 0.35 + phase * 0.06;
  return Math.min(1, 0.12 + 0.5 * long + 0.38 * saw * (0.55 + 0.45 * long));
}
/** 赛道长度（米，不含冲线后的滑行区）。 */
export function lengthAt(n: number) {
  const base = 3000 + 3400 * (1 - Math.exp(-(n - 1) / 70));
  return Math.round((n % BOSS_EVERY === 0 ? base * 1.08 : base) / 50) * 50;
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

function rivalsAt(n: number, rng: Rng, tens: number, boss: string | null): RivalDef[] {
  // 最快的对手极速 = 玩家极速（不开氮气）的 87%–107%；后面的依次慢 1.4%
  const top = 0.87 + 0.2 * tens + tune.rival;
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
          VMAX * (top - k * 0.014 + (isBoss ? 0.015 : 0) + rng.range(-0.004, 0.004)) * 100,
        ) / 100,
      corner: Math.round((0.45 + 0.5 * skill) * 100) / 100,
      react: Math.round((0.55 - 0.3 * skill) * 100) / 100,
      mistake: Math.round((0.02 - 0.015 * skill) * 1000) / 1000,
      ...(isBoss ? { boss: true } : {}),
    });
  }
  // 发车顺序打乱：最快的不一定排最前
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export function makeStage(n: number): StageDef {
  const seed = mixSeed(n, 0x5adc);
  const rng = makeRng(seed);
  const zone = zoneAt(n);
  const tens = tension(n);
  const boss = bossAt(n);
  return {
    n,
    seed,
    track: {
      seed,
      lanes: ZONE[zone].lanes,
      chunks: [{ zone, pieces: makePieces(rng, lengthAt(n), roadCfg(n, zone), 260, 300) }],
    },
    traffic: trafficAt(n, zone, ZONE[zone].lanes, tens),
    rivals: rivalsAt(n, rng, tens, boss),
    rubber: n <= 3 ? 0.5 : 1,
    boss,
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
    endless: { startTime: 40, bonus: 26, bonusDecay: 0.6, bonusMin: 15 },
  };
}
