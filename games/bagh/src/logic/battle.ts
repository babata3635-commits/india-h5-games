/**
 * Bagh Bachao 的一局（纯逻辑，不依赖 Phaser）。
 *
 * 菜园 5 行 × 7 列。害虫从右边进来沿自己那一行往左爬，碰到作物就停下来啃；爬过最左边扣一条命。
 * 玩家用水从种子盘里拿种子种下（1 级），把两棵同种同级的作物拖到一起合成高一级。
 * 固定步长推进，同一个种子 + 同样的操作，结果完全一样。
 */
import { makeRng, starsFor, upMult, type Rng } from '../../../_kit/src/td';
import {
  CELLS,
  COLS,
  COST,
  CRATE_WATER,
  FORMS,
  HEARTS,
  LEAK_X,
  MAX_LEVEL,
  PEST,
  PLANTS,
  PREP_TIME,
  RAIN,
  RAIN_EVERY,
  REROLL_COST,
  ROWS,
  SPAWN_X,
  SPLIT_INTO,
  START_WATER,
  TRAY,
  UNLOCK,
  type PestId,
  type PlantId,
} from './defs';
import { endlessWave, type StageDef, type Wave } from './stage';

export const TICK = 0.05;
export const WAVE_REST = 3;
export const WAVE_PATIENCE = 14;
const SLOW_TIME = 3;
const FREEZE_TIME = 1;
const BURN_TIME = 2;
const VULN_TIME = 3;
const MIN_DAMAGE = 0.25;

export interface Plant {
  type: PlantId;
  level: number;
  hp: number;
  maxHp: number;
  cd: number;
  fired: number;
}

interface Dot {
  key: string;
  dps: number;
  until: number;
}

export interface Pest {
  id: number;
  type: PestId;
  row: number;
  /** 头（最左端）所在的横坐标，单位是格。 */
  x: number;
  hp: number;
  maxHp: number;
  armor: number;
  bite: number;
  hpUnit: number;
  biteUnit: number;
  slow: number;
  slowUntil: number;
  frozenUntil: number;
  vuln: number;
  vulnUntil: number;
  dots: Dot[];
  hopped: boolean;
  /** 正在啃哪一格（-1 = 没在啃）。 */
  biting: number;
}

export type BattleEvent =
  | { k: 'spawn'; id: number; type: PestId; row: number }
  | { k: 'shot'; cell: number; type: PlantId; level: number; targets: number[]; x?: number }
  | { k: 'water'; cell: number; amount: number; healed: number[] }
  | { k: 'die'; id: number; type: PestId; row: number; x: number; drop: number }
  | { k: 'eaten'; cell: number; type: PlantId; level: number; boom: boolean }
  | { k: 'hop'; id: number }
  | { k: 'leak'; id: number; type: PestId; hearts: number }
  | { k: 'wave'; index: number; boss: boolean }
  | { k: 'waveClear'; index: number }
  | { k: 'won'; stars: number }
  | { k: 'lost' };

export interface BattleOptions {
  /** 每种作物的工坊等级，顺序同 PLANTS。 */
  levels: readonly number[];
  seed: number;
  unlockStage?: number;
  endlessAnchor?: number;
}

export type DragResult = 'move' | 'merge' | 'swap' | null;
export const cellOf = (row: number, col: number) => row * COLS + col;
export const rowOf = (cell: number) => Math.floor(cell / COLS);
export const colOf = (cell: number) => cell % COLS;

export class Battle {
  readonly grid: (Plant | null)[] = new Array(CELLS).fill(null);
  readonly pests: Pest[] = [];
  readonly tray: PlantId[] = [];
  water = START_WATER;
  hearts = HEARTS;
  time = 0;
  state: 'play' | 'won' | 'lost' = 'play';
  waveIndex = 0;
  waveTime = -PREP_TIME;
  kills = 0;
  wavesCleared = 0;
  revives = 0;
  crates = 0;
  readonly endless: boolean;
  readonly pool: PlantId[];

  private wave: Wave;
  private hpUnit: number;
  private biteUnit: number;
  private spawnIdx = 0;
  private acc = 0;
  private rainT = RAIN_EVERY;
  private nextId = 1;
  private events: BattleEvent[] = [];
  private mult: number[];
  private rng: Rng;
  private readonly total: number;

  constructor(
    readonly stage: StageDef,
    private readonly opts: BattleOptions,
  ) {
    this.rng = makeRng(opts.seed);
    this.endless = opts.endlessAnchor !== undefined;
    this.mult = PLANTS.map((_, i) => upMult(opts.levels[i] ?? 0));
    const at = opts.unlockStage ?? stage.n;
    this.pool = PLANTS.filter((p) => UNLOCK[p] <= at);
    if (this.endless) {
      const first = endlessWave(opts.endlessAnchor!, 0, opts.seed);
      this.wave = first.wave;
      this.hpUnit = first.hpUnit;
      this.biteUnit = first.biteUnit;
      this.total = Infinity;
    } else {
      this.wave = stage.waves[0]!;
      this.hpUnit = stage.hpUnit;
      this.biteUnit = stage.biteUnit;
      this.total = stage.waves.reduce((s, w) => s + w.spawns.length, 0);
    }
    // 开局的种子盘一定有水罐和辣椒，免得第一手就没法玩
    this.tray.push('mirchi', 'matka');
    while (this.tray.length < TRAY) this.tray.push(this.rng.pick(this.pool));
  }

  // ───────────── 玩家操作 ─────────────

  private multOf(type: PlantId) {
    return this.mult[PLANTS.indexOf(type)]!;
  }

  private make(type: PlantId, level: number): Plant {
    const form = FORMS[type][level - 1]!;
    const hp = form.hp * this.multOf(type);
    return {
      type,
      level,
      hp,
      maxHp: hp,
      cd: type === 'matka' ? form.interval * 0.6 : 0.4,
      fired: 0,
    };
  }

  /** 种子盘第 i 格能不能放到这一格（空地，或同种 1 级作物上直接合成）。 */
  canPlant(i: number, cell: number) {
    const type = this.tray[i];
    if (this.state !== 'play' || !type || cell < 0 || cell >= CELLS || this.water < COST[type])
      return false;
    const there = this.grid[cell];
    return !there || (there.type === type && there.level === 1);
  }

  /** 把种子盘第 i 格的种子种到 cell。种在同种 1 级作物上 = 直接合成 2 级。 */
  plant(i: number, cell: number): 'plant' | 'merge' | null {
    if (!this.canPlant(i, cell)) return null;
    const type = this.tray[i]!;
    this.water -= COST[type];
    const there = this.grid[cell];
    this.grid[cell] = this.make(type, there ? 2 : 1);
    this.tray[i] = this.rng.pick(this.pool);
    return there ? 'merge' : 'plant';
  }

  /** 花一点水把种子盘全换掉。 */
  reroll() {
    if (this.state !== 'play' || this.water < REROLL_COST) return false;
    this.water -= REROLL_COST;
    for (let i = 0; i < TRAY; i++) this.tray[i] = this.rng.pick(this.pool);
    return true;
  }

  canMerge(from: number, to: number) {
    const a = this.grid[from];
    const b = this.grid[to];
    return (
      !!a && !!b && from !== to && a.type === b.type && a.level === b.level && a.level < MAX_LEVEL
    );
  }

  /** 把 from 的作物拖到 to：空地 = 移栽；同种同级 = 合成；否则交换。 */
  drag(from: number, to: number): DragResult {
    if (this.state !== 'play' || from === to || to < 0 || to >= CELLS) return null;
    const a = this.grid[from];
    if (!a) return null;
    const b = this.grid[to];
    if (!b) {
      this.grid[to] = a;
      this.grid[from] = null;
      return 'move';
    }
    if (this.canMerge(from, to)) {
      this.grid[from] = null;
      this.grid[to] = this.make(b.type, b.level + 1);
      this.grid[to]!.cd = 0;
      return 'merge';
    }
    this.grid[to] = a;
    this.grid[from] = b;
    return 'swap';
  }

  /** 铲掉一棵（地满了腾位置用）。 */
  dig(cell: number) {
    if (this.state !== 'play' || !this.grid[cell]) return false;
    this.grid[cell] = null;
    return true;
  }

  /** 水桶（Sun 道具）。 */
  crate() {
    if (this.state !== 'play') return false;
    this.water += CRATE_WATER;
    this.crates++;
    return true;
  }

  /** 复活（Sun 道具）：回满生命，赶走地里的小虫，把 Boss 推回门口。 */
  revive() {
    if (this.state !== 'lost') return false;
    this.state = 'play';
    this.hearts = HEARTS;
    this.revives++;
    for (let i = this.pests.length - 1; i >= 0; i--) {
      const p = this.pests[i]!;
      if (p.type === 'stag') {
        p.x = SPAWN_X - 1;
        p.biting = -1;
      } else this.pests.splice(i, 1);
    }
    return true;
  }

  // ───────────── 推进 ─────────────

  step(dt: number): BattleEvent[] {
    this.acc += dt;
    while (this.acc >= TICK - 1e-9 && this.state === 'play') {
      this.acc -= TICK;
      this.tick();
    }
    if (this.state !== 'play') this.acc = 0;
    const out = this.events;
    this.events = [];
    return out;
  }

  get progress() {
    if (this.endless) return 1;
    return this.total ? this.kills / this.total : 0;
  }

  get stars() {
    return starsFor(this.hearts, HEARTS);
  }

  get score() {
    if (this.endless) return this.wavesCleared * 100 + Math.min(99, this.kills % 100);
    return this.state === 'won' ? this.stars * 1000 + this.hearts * 100 : 0;
  }

  get wavesTotal() {
    return this.endless ? Infinity : this.stage.waves.length;
  }

  /**
   * 接下来 seconds 秒内会从哪几行进来什么虫（界面在行尾画预警，让玩家来得及补种）。
   * 休息时间里能看到下一波的开头。
   */
  incoming(seconds: number): { row: number; type: PestId; in: number }[] {
    const out: { row: number; type: PestId; in: number }[] = [];
    const spawns = this.wave.spawns;
    for (let i = this.spawnIdx; i < spawns.length; i++) {
      const wait = spawns[i]!.t - this.waveTime;
      if (wait > seconds) break;
      out.push({ row: spawns[i]!.row, type: spawns[i]!.type, in: Math.max(0, wait) });
    }
    return out;
  }

  /** 这棵作物当前单次命中的伤害（给界面显示）。 */
  damageOf(p: Plant) {
    return FORMS[p.type][p.level - 1]!.dmg * this.multOf(p.type);
  }

  private tick() {
    this.time += TICK;
    this.rainT -= TICK;
    if (this.rainT <= 0) {
      this.rainT += RAIN_EVERY;
      this.water += RAIN;
    }
    this.runWave();
    this.movePests();
    if (this.state !== 'play') return;
    this.actPlants();
    this.tickDots();
    this.checkWaveEnd();
  }

  private runWave() {
    this.waveTime += TICK;
    if (this.waveTime < 0) return;
    if (this.spawnIdx === 0 && this.waveTime < TICK * 1.5) {
      this.events.push({ k: 'wave', index: this.waveIndex, boss: this.wave.boss });
    }
    const spawns = this.wave.spawns;
    while (this.spawnIdx < spawns.length && spawns[this.spawnIdx]!.t <= this.waveTime) {
      const s = spawns[this.spawnIdx]!;
      this.spawn(s.type, s.row, SPAWN_X, this.hpUnit, this.biteUnit);
      this.spawnIdx++;
    }
  }

  private spawn(type: PestId, row: number, x: number, hpUnit: number, biteUnit: number) {
    const def = PEST[type];
    const hp = def.hp * hpUnit;
    const p: Pest = {
      id: this.nextId++,
      type,
      row,
      x,
      hp,
      maxHp: hp,
      armor: def.armor * hpUnit,
      bite: def.bite * biteUnit,
      hpUnit,
      biteUnit,
      slow: 0,
      slowUntil: 0,
      frozenUntil: 0,
      vuln: 0,
      vulnUntil: 0,
      dots: [],
      hopped: type !== 'hopper',
      biting: -1,
    };
    this.pests.push(p);
    this.events.push({ k: 'spawn', id: p.id, type, row });
    return p;
  }

  private movePests() {
    for (let i = this.pests.length - 1; i >= 0; i--) {
      const p = this.pests[i];
      if (!p) continue;
      const def = PEST[p.type];
      p.biting = -1;
      if (this.time < p.frozenUntil) continue;
      const col = Math.floor(p.x);
      const cell = col >= 0 && col < COLS ? cellOf(p.row, col) : -1;
      const plant = cell >= 0 && !def.fly ? this.grid[cell] : null;
      if (plant) {
        if (!p.hopped) {
          // 蚱蜢：第一次碰到作物直接跳过去
          p.hopped = true;
          p.x = col - 0.02;
          this.events.push({ k: 'hop', id: p.id });
          continue;
        }
        p.biting = cell;
        plant.hp -= p.bite * TICK;
        const form = FORMS[plant.type][plant.level - 1]!;
        if (form.thorns) {
          // 反伤不吃护甲
          p.hp -= form.thorns * this.multOf(plant.type) * TICK;
          if (p.hp <= 0) this.kill(p);
        }
        if (plant.hp <= 0) this.eaten(cell, plant);
        continue;
      }
      const slow = this.time < p.slowUntil ? p.slow : 0;
      p.x -= def.speed * (1 - slow) * TICK;
      if (p.x <= LEAK_X) {
        this.pests.splice(this.pests.indexOf(p), 1);
        this.hearts = p.type === 'stag' ? 0 : this.hearts - 1;
        this.events.push({ k: 'leak', id: p.id, type: p.type, hearts: Math.max(0, this.hearts) });
        if (this.hearts <= 0) {
          this.hearts = 0;
          this.state = 'lost';
          this.events.push({ k: 'lost' });
          return;
        }
      }
    }
  }

  private eaten(cell: number, plant: Plant) {
    this.grid[cell] = null;
    const form = FORMS[plant.type][plant.level - 1]!;
    this.events.push({
      k: 'eaten',
      cell,
      type: plant.type,
      level: plant.level,
      boom: form.boom > 0,
    });
    if (form.boom) {
      const dmg = form.boom * this.multOf(plant.type);
      const r = rowOf(cell);
      const cx = colOf(cell) + 0.5;
      for (const p of [...this.pests]) {
        if (Math.abs(p.row - r) <= 1 && Math.abs(p.x - cx) <= 1.6) this.hit(p, dmg);
      }
    }
  }

  /** 这一行里在作物前方（含正在啃它的）的害虫，近的在前。 */
  private ahead(row: number, col: number): Pest[] {
    const out: Pest[] = [];
    for (const p of this.pests)
      if (p.row === row && p.x >= col - 0.1 && p.x <= COLS + 0.2) out.push(p);
    return out.sort((a, b) => a.x - b.x || a.id - b.id);
  }

  private actPlants() {
    for (let cell = 0; cell < CELLS; cell++) {
      const pl = this.grid[cell];
      if (!pl) continue;
      const form = FORMS[pl.type][pl.level - 1]!;
      if (form.regen && pl.hp < pl.maxHp)
        pl.hp = Math.min(pl.maxHp, pl.hp + pl.maxHp * form.regen * TICK);
      if (pl.type === 'kaddu') continue;
      if (pl.cd > 0) pl.cd -= TICK;
      if (pl.cd > 0) continue;
      const row = rowOf(cell);
      const col = colOf(cell);
      if (pl.type === 'matka') {
        pl.cd += form.interval;
        this.water += form.water;
        const healed: number[] = [];
        if (form.heal) {
          for (const [dr, dc] of [
            [0, 1],
            [0, -1],
            [1, 0],
            [-1, 0],
          ] as const) {
            const r = row + dr;
            const c = col + dc;
            if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
            const o = this.grid[cellOf(r, c)];
            if (!o || o.hp >= o.maxHp) continue;
            o.hp = Math.min(o.maxHp, o.hp + o.maxHp * form.heal);
            healed.push(cellOf(r, c));
          }
        }
        this.events.push({ k: 'water', cell, amount: form.water, healed });
        continue;
      }
      const dmg = form.dmg * this.multOf(pl.type);
      const targets: number[] = [];
      let at: number | undefined;
      if (pl.type === 'haldi') {
        const cx = col + 0.5;
        const near = this.pests.filter(
          (p) => Math.abs(p.row - row) <= form.rows && Math.abs(p.x - cx) <= form.radius,
        );
        if (!near.length) {
          pl.cd = 0;
          continue;
        }
        for (const p of near) {
          targets.push(p.id);
          if (form.vuln) {
            p.vuln = Math.max(this.time < p.vulnUntil ? p.vuln : 0, form.vuln);
            p.vulnUntil = this.time + VULN_TIME;
          }
          this.hit(p, dmg);
        }
      } else {
        const lane = this.ahead(row, col);
        if (!lane.length) {
          pl.cd = 0;
          continue;
        }
        if (pl.type === 'mirchi') {
          for (let i = 0; i < form.shots; i++) {
            const alive = lane.filter((p) => p.hp > 0);
            const p = alive[0];
            if (!p) break;
            targets.push(p.id);
            const behind = alive[1];
            this.hit(p, dmg);
            if (form.burn && p.hp > 0) this.addDot(p, `m${cell}`, dmg * form.burn, BURN_TIME);
            if (form.pierce && behind) this.hit(behind, dmg * form.pierce);
          }
        } else if (pl.type === 'pudina') {
          const fresh = lane.filter((p) => this.time >= p.slowUntil);
          const picks = form.lane ? lane : [fresh[0] ?? lane[0]!];
          const freeze = form.freezeEvery > 0 && (pl.fired + 1) % form.freezeEvery === 0;
          for (const p of picks) {
            targets.push(p.id);
            const boss = p.type === 'stag';
            p.slow = Math.max(
              this.time < p.slowUntil ? p.slow : 0,
              boss ? form.slow / 2 : form.slow,
            );
            p.slowUntil = this.time + SLOW_TIME;
            if (freeze)
              p.frozenUntil = Math.max(
                p.frozenUntil,
                this.time + (boss ? FREEZE_TIME / 2 : FREEZE_TIME),
              );
            this.hit(p, dmg);
          }
        } else {
          // nariyal：第一个砸最近的，第二个砸这一行血最多的
          for (let i = 0; i < form.shots; i++) {
            const alive = lane.filter((p) => p.hp > 0);
            let aim = alive[0];
            if (!aim) break;
            if (i > 0) for (const p of alive) if (p.hp > aim.hp) aim = p;
            targets.push(aim.id);
            at = aim.x;
            const ax = aim.x;
            for (const p of [...this.pests]) {
              const dr = Math.abs(p.row - row);
              if (dr > 1 || (dr === 1 && !form.side) || Math.abs(p.x - ax) > form.splash) continue;
              if (form.stun && p.type !== 'stag')
                p.frozenUntil = Math.max(p.frozenUntil, this.time + form.stun);
              this.hit(p, dr === 0 ? dmg : dmg * form.side);
            }
          }
        }
      }
      pl.cd += form.interval;
      pl.fired++;
      this.events.push({ k: 'shot', cell, type: pl.type, level: pl.level, targets, x: at });
    }
  }

  private addDot(p: Pest, key: string, dps: number, time: number) {
    const old = p.dots.find((d) => d.key === key);
    if (old) {
      old.dps = Math.max(old.dps, dps);
      old.until = this.time + time;
    } else p.dots.push({ key, dps, until: this.time + time });
  }

  private hit(p: Pest, raw: number) {
    if (p.hp <= 0) return;
    let dmg = Math.max(raw * MIN_DAMAGE, raw - p.armor);
    if (this.time < p.vulnUntil) dmg *= 1 + p.vuln;
    p.hp -= dmg;
    if (p.hp <= 0) this.kill(p);
  }

  private tickDots() {
    for (let i = this.pests.length - 1; i >= 0; i--) {
      const p = this.pests[i];
      if (!p || !p.dots.length) continue;
      let dps = 0;
      for (let j = p.dots.length - 1; j >= 0; j--) {
        if (p.dots[j]!.until <= this.time) p.dots.splice(j, 1);
        else dps += p.dots[j]!.dps;
      }
      if (!dps) continue;
      p.hp -= dps * TICK * (this.time < p.vulnUntil ? 1 + p.vuln : 1);
      if (p.hp <= 0) this.kill(p);
    }
  }

  private kill(p: Pest) {
    const at = this.pests.indexOf(p);
    if (at < 0) return;
    this.pests.splice(at, 1);
    p.hp = 0;
    const def = PEST[p.type];
    this.water += def.drop;
    this.kills++;
    this.events.push({ k: 'die', id: p.id, type: p.type, row: p.row, x: p.x, drop: def.drop });
    if (p.type === 'cater') {
      for (let i = 0; i < SPLIT_INTO; i++) {
        const larva = this.spawn('larva', p.row, p.x + 0.25 * i, p.hpUnit, p.biteUnit);
        larva.hopped = true;
      }
    }
  }

  private checkWaveEnd() {
    if (this.spawnIdx < this.wave.spawns.length) return;
    const cleared = this.pests.length === 0;
    const last = !this.endless && this.waveIndex === this.stage.waves.length - 1;
    const lastSpawn = this.wave.spawns.length
      ? this.wave.spawns[this.wave.spawns.length - 1]!.t
      : 0;
    if (!cleared && (last || this.waveTime < lastSpawn + WAVE_PATIENCE)) return;
    this.wavesCleared++;
    this.events.push({ k: 'waveClear', index: this.waveIndex });
    if (last) {
      this.state = 'won';
      this.events.push({ k: 'won', stars: this.stars });
      return;
    }
    this.waveIndex++;
    this.spawnIdx = 0;
    this.waveTime = cleared ? -WAVE_REST : -0.5;
    if (this.endless) {
      const next = endlessWave(this.opts.endlessAnchor!, this.waveIndex, this.opts.seed);
      this.wave = next.wave;
      this.hpUnit = next.hpUnit;
      this.biteUnit = next.biteUnit;
    } else this.wave = this.stage.waves[this.waveIndex]!;
  }
}
