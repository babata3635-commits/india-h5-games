/**
 * 模拟玩家，用来调难度。只用免费资源：不复活、不买炸弹，开局送的那颗炸弹在眼看躲不开时放。
 *
 * 每隔几步做一次决定：在飞机周围取一圈候选落点，把附近的敌弹 / 敌机 / 光柱按直线往前推 0.5 秒，
 * 算每个落点一路上会不会被打中、离子弹多近，再加上“想待在目标正下方”“想吃道具”的偏好，挑代价最小的。
 * 为了不像外挂：移动速度封顶、目标点带一点手抖、偶尔走神一小会儿、子弹位置看的是几步之前的。
 */
import { makeRng, type Rng } from '../../../_kit/src/td';
import { MAX_STAGE, makeEndless, makeStage } from './stage';
import {
  BODY_HIT,
  DT,
  EB_HIT,
  GATE_CYCLE,
  GATE_OFF,
  H,
  TRAP_HALF,
  W,
  World,
  gatePhase,
  type Enemy,
  type ShipId,
} from './world';

/** bot 的手速（px/秒）；真人拖动可以更快，但反应没这么稳。 */
const BOT_SPEED = 800;
const DECIDE_EVERY = 6;
const LOOK = 0.5;
const SAMPLES = 10;
const HOME_Y = H - 250;
const DIRS = 12;
const STEPS = [50, 130];

interface Threat {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rad: number;
}

export interface BotOpts {
  /** 手速，px/秒。 */
  speed?: number;
  /** 每次决定时走神的概率。 */
  lapse?: number;
  /** 安全边距（px）：越大越保守。 */
  margin?: number;
  /** 完全没看见的敌弹比例（人眼盯不住每一颗）。 */
  blind?: number;
  /** 反应时间（秒）：刚出膛这么久以内的敌弹还没反应过来。 */
  react?: number;
}

export class Bot {
  private rng: Rng;
  private tick = 0;
  private goal = { x: W / 2, y: HOME_Y };
  private out = { x: W / 2, y: HOME_Y };
  private sleep = 0;
  private speed: number;
  private lapse: number;
  private margin: number;
  private blind: number;
  private react: number;
  /** 最近几次决定时见过的最大实体 id：用来判断哪些敌弹是刚出现的。 */
  private seen: number[] = [];

  constructor(seed: number, o: BotOpts = {}) {
    this.rng = makeRng(seed);
    this.speed = o.speed ?? BOT_SPEED;
    this.lapse = o.lapse ?? 0.03;
    this.margin = o.margin ?? 5;
    this.blind = o.blind ?? 0.04;
    this.react = o.react ?? 0.2;
  }

  /** 每步调一次，返回这一步交给 World.step 的 target。必要时会自己放炸弹。 */
  think(w: World): { x: number; y: number } {
    const p = w.player;
    if (this.tick % DECIDE_EVERY === 0 && w.canSuper() && (w.boss || w.enemies.length >= 3))
      w.useSuper();
    if (this.tick++ % DECIDE_EVERY === 0) {
      if (this.sleep > 0) this.sleep--;
      else if (this.rng.next() < this.lapse) this.sleep = 2 + this.rng.int(3);
      else this.decide(w);
    }
    // 朝选中的落点走，速度封顶
    const dx = this.goal.x - p.x;
    const dy = this.goal.y - p.y;
    const d = Math.hypot(dx, dy);
    const max = this.speed * DT;
    const k = d > max ? max / d : 1;
    this.out.x = p.x + dx * k;
    this.out.y = p.y + dy * k;
    return this.out;
  }

  private decide(w: World) {
    const p = w.player;
    const safe = w.invuln > 0.35;
    const PLAYER_R = w.pr;
    const threats: Threat[] = [];
    if (!safe) {
      const reach = 340;
      // 实体 id 是递增的：比“反应时间之前见过的最大 id”还大的敌弹算还没看见
      const eb = w.ebullets;
      this.seen.push(eb.length ? eb[eb.length - 1]!.id : 0);
      const lag = Math.round(this.react / (DECIDE_EVERY * DT));
      if (this.seen.length > lag + 1) this.seen.shift();
      const known = this.seen[0]!;
      const cut = Math.floor(this.blind * 997);
      for (const b of eb) {
        if (b.id > known && this.seen.length > lag) continue;
        if ((b.id * 7919) % 997 < cut) continue;
        if (Math.abs(b.x - p.x) > reach || Math.abs(b.y - p.y) > reach) continue;
        threats.push({
          x: b.x,
          y: b.y,
          vx: b.vx,
          vy: b.vy,
          rad: b.r * EB_HIT + PLAYER_R + this.margin,
        });
      }
      for (const e of w.enemies) {
        if (Math.abs(e.x - p.x) > reach + 200 || Math.abs(e.y - p.y) > reach + 300) continue;
        threats.push({
          x: e.x,
          y: e.y,
          vx: e.vx,
          vy: e.vy,
          rad: e.r * BODY_HIT + PLAYER_R + this.margin + 6,
        });
      }
    }
    const want = this.want(w);
    let best = Infinity;
    let bestX = p.x;
    let bestY = p.y;
    let bestHit = Infinity;
    const total = 1 + DIRS * STEPS.length + 1;
    for (let c = 0; c < total; c++) {
      let tx = p.x;
      let ty = p.y;
      if (c === total - 1) {
        const dx = want.x - p.x;
        const dy = want.y - p.y;
        const d = Math.hypot(dx, dy);
        const k = d > 160 ? 160 / d : 1;
        tx += dx * k;
        ty += dy * k;
      } else if (c > 0) {
        const a = (((c - 1) % DIRS) / DIRS) * Math.PI * 2;
        const step = STEPS[Math.floor((c - 1) / DIRS)]!;
        tx += Math.cos(a) * step;
        ty += Math.sin(a) * step;
      }
      tx = Math.max(30, Math.min(W - 30, tx));
      ty = Math.max(H * 0.45, Math.min(H - 60, ty));
      const dx = tx - p.x;
      const dy = ty - p.y;
      const dist = Math.hypot(dx, dy);
      let cost = 0;
      let hitAt = Infinity;
      for (let s = 1; s <= SAMPLES && hitAt === Infinity; s++) {
        const t = (s * LOOK) / SAMPLES;
        const k = dist > 0 ? Math.min(1, (this.speed * t) / dist) : 0;
        const x = p.x + dx * k;
        const y = p.y + dy * k;
        const fade = 1.3 - t / LOOK;
        if (!safe)
          for (const b of w.beams) {
            const on = b.on ? t <= b.life : t >= b.warn && t <= b.warn + b.life;
            if (on && y > b.y && Math.abs(x - b.x) < b.w / 2 + PLAYER_R + 10) {
              hitAt = t;
              break;
            }
          }
        if (!safe)
          for (const tr of w.traps) {
            const ty2 = tr.y + tr.vy * t;
            if (Math.abs(y - ty2) > TRAP_HALF + PLAYER_R + 8) continue;
            const on = tr.kind === 'wire' || gatePhase(tr.age + t) >= 1;
            if (on && (tr.kind === 'gate' || Math.abs(x - tr.gx) > tr.gw / 2 - PLAYER_R - 6)) {
              hitAt = t;
              break;
            }
          }
        for (let i = 0; i < threats.length && hitAt === Infinity; i++) {
          const th = threats[i]!;
          const ex = th.x + th.vx * t - x;
          const ey = th.y + th.vy * t - y;
          const lim = th.rad + 26;
          if (ex > lim || ex < -lim || ey > lim || ey < -lim) continue;
          const d = Math.sqrt(ex * ex + ey * ey) - th.rad;
          if (d < 0) hitAt = t;
          else if (d < 26) cost += (26 - d) * 0.5 * fade;
        }
      }
      if (hitAt < Infinity) cost += 4000 * (1.6 - hitAt / LOOK);
      // 预警中的光柱：最后别停在里面
      for (const b of w.beams) if (Math.abs(tx - b.x) < b.w / 2 + 24) cost += 300;
      cost += Math.abs(tx - want.x) * want.wx + Math.abs(ty - want.y) * want.wy;
      if (tx < 60 || tx > W - 60) cost += 12;
      cost += dist * 0.01;
      if (cost < best) {
        best = cost;
        bestX = tx;
        bestY = ty;
        bestHit = hitAt;
      }
    }
    // 怎么走都要挨打：放炸弹（只有免费的那颗）
    if (bestHit <= 0.2 && w.bombs > 0) w.useBomb();
    this.goal.x = bestX + (this.rng.next() - 0.5) * 12;
    this.goal.y = bestY + (this.rng.next() - 0.5) * 12;
  }

  /** 想去哪：值钱的道具 > 目标敌人正下方 > 场地中间。 */
  private want(w: World): { x: number; y: number; wx: number; wy: number } {
    const p = w.player;
    // 陷阱压过来了：先管它
    for (const tr of w.traps) {
      const dist = p.y - tr.y;
      if (dist < -20 || dist > 420) continue;
      if (tr.kind === 'wire') return { x: tr.gx, y: HOME_Y, wx: 0.6, wy: 0.05 };
      const t = tr.age % GATE_CYCLE;
      const offLeft = t < GATE_OFF ? GATE_OFF - t : 0;
      if (offLeft > (Math.abs(dist) + 90) / this.speed + 0.2)
        return { x: p.x, y: tr.y - 90, wx: 0.02, wy: 0.6 };
      if (dist > 0) return { x: p.x, y: Math.min(H - 70, tr.y + 200), wx: 0.02, wy: 0.4 };
    }
    let pick: { x: number; y: number } | null = null;
    let pd = Infinity;
    for (const k of w.pickups) {
      if (k.y < H * 0.4) continue;
      const d = Math.hypot(k.x - p.x, k.y - p.y);
      const lim = k.kind === 'gem' ? 260 : 900;
      // 换武器的牌：只在路过时顺手吃，不专门去追
      if (k.kind.startsWith('w_') && d > 200) continue;
      if (d < lim && d < pd) {
        pd = d;
        pick = k;
      }
    }
    if (pick) return { x: pick.x, y: pick.y, wx: 0.35, wy: 0.35 };
    let tg: Enemy | null = w.boss;
    if (!tg) {
      let bv = -Infinity;
      for (const e of w.enemies) {
        if (e.y < -20 || e.y > p.y - 140) continue;
        // 靠下的、离得近的优先
        const v = e.y * 0.6 - Math.abs(e.x - p.x) + (e.carry ? 200 : 0);
        if (v > bv) {
          bv = v;
          tg = e;
        }
      }
    }
    if (!tg) return { x: W / 2, y: HOME_Y, wx: 0.08, wy: 0.12 };
    // 火箭自己会找目标，不用对准
    const t = w.weapon.type;
    const wx =
      t === 'rocket' || t === 'bijli' || t === 'drone' ? 0.05 : t === 'chakri' ? 0.12 : 0.2;
    return { x: tg.x + tg.vx * 0.15, y: HOME_Y, wx, wy: 0.12 };
  }
}

export interface BotRun {
  world: World;
  /** 用了多少秒。 */
  secs: number;
  won: boolean;
}

/** 让 bot 打第 n 关的第 attempt 次尝试。 */
export function botPlay(
  n: number,
  attempt: number,
  opts: BotOpts = {},
  maxSecs = 300,
  ship: ShipId = 'truck',
): BotRun {
  const w = new World(makeStage(n), null, ship);
  const bot = new Bot(n * 131 + attempt, opts);
  const maxTicks = maxSecs / DT;
  let ticks = 0;
  while (w.state === 'play' && ticks++ < maxTicks) w.step(bot.think(w));
  return { world: w, secs: w.time, won: w.state === 'won' };
}

/** 让 bot 打无尽模式，直到死掉或超时。 */
export function botEndless(
  seed: number,
  opts: BotOpts = {},
  maxSecs = 1200,
  ship: ShipId = 'truck',
): BotRun {
  const w = new World(null, makeEndless(seed), ship);
  const bot = new Bot(seed, opts);
  const maxTicks = maxSecs / DT;
  let ticks = 0;
  while (w.state === 'play' && ticks++ < maxTicks) w.step(bot.think(w));
  return { world: w, secs: w.time, won: false };
}

export interface CampaignRow {
  stage: number;
  attempts: number;
  stars: number;
  secs: number;
  score: number;
  won: boolean;
}

export function botCampaign(
  from = 1,
  to = MAX_STAGE,
  every = 1,
  maxTries = 12,
  opts: BotOpts = {},
  ship: ShipId = 'truck',
) {
  const rows: CampaignRow[] = [];
  for (let n = from; n <= to; n += every) {
    let attempts = 0;
    let r: BotRun;
    do {
      attempts++;
      r = botPlay(n, attempts, opts, 300, ship);
    } while (!r.won && attempts < maxTries);
    rows.push({
      stage: n,
      attempts,
      stars: r.world.stars(),
      secs: r.secs,
      score: r.world.finalScore(),
      won: r.won,
    });
  }
  return rows;
}
