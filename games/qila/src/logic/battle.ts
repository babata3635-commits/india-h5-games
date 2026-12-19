/**
 * Qila Guard 的一局战斗（纯逻辑，不依赖 Phaser）。
 *
 * 敌人沿一条路从 pos=0 走到 pos=1（城门）。城墙上有 5×3 个炮位，花金币“召唤”会在随机空位
 * 得到一件随机 1 级武器；把两件同种同级的武器拖到一起合成高一级。所有武器射程覆盖整条路，
 * 各自按自己的规则选目标。固定步长（TICK）推进，同一个种子 + 同样的操作，结果完全一样。
 */
import { makeRng, starsFor, upMult, type Rng } from '../../../_kit/src/td';
import {
  COLS,
  CRATE_COINS,
  ENEMY,
  FORMS,
  HEAL_EVERY,
  HEAL_PCT,
  HEAL_RANGE,
  HEARTS,
  MAX_LEVEL,
  ROAR_EVERY,
  ROAR_STUN,
  ROWS,
  SCRAP_REFUND,
  SLOTS,
  SPLIT_INTO,
  START_COINS,
  UNLOCK,
  WEAPONS,
  summonCost,
  waveBonus,
  type EnemyId,
  type WeaponId,
} from './defs';
import { endlessWave, type StageDef, type Wave } from './stage';

export const TICK = 0.05;
/** 两波之间的休息秒数。 */
export const WAVE_REST = 2;
/** 一波出完后最多等这么久，下一波就压上来。 */
export const WAVE_PATIENCE = 12;
const SLOW_TIME = 2.5;
const FREEZE_TIME = 0.8;
const BURN_TIME = 2;
const MIN_DAMAGE = 0.25;

export interface Tower {
  type: WeaponId;
  level: number;
  /** 距下次出手的秒数。 */
  cd: number;
  stunUntil: number;
  /** 已出手次数（冰的“每第几次冻住”用）。 */
  fired: number;
}

interface Dot {
  key: string;
  dps: number;
  until: number;
  spread: number;
}

export interface Enemy {
  id: number;
  type: EnemyId;
  hp: number;
  maxHp: number;
  pos: number;
  armor: number;
  hpUnit: number;
  slow: number;
  slowUntil: number;
  frozenUntil: number;
  vuln: number;
  vulnUntil: number;
  dots: Dot[];
  /** 治疗者 / Boss 的技能计时。 */
  skillT: number;
}

export type BattleEvent =
  | { k: 'spawn'; id: number; type: EnemyId }
  | { k: 'shot'; slot: number; type: WeaponId; level: number; targets: number[]; splash?: number }
  | { k: 'die'; id: number; type: EnemyId; pos: number; coin: number }
  | { k: 'leak'; id: number; type: EnemyId; hearts: number }
  | { k: 'heal'; id: number; targets: number[] }
  | { k: 'roar'; id: number; slot: number }
  | { k: 'wave'; index: number; boss: boolean }
  | { k: 'waveClear'; index: number; bonus: number }
  | { k: 'won'; stars: number }
  | { k: 'lost' };

export interface BattleOptions {
  /** 每种武器的工坊等级，顺序同 WEAPONS。 */
  levels: readonly number[];
  seed: number;
  /** 按第几关来算解锁了哪些武器（一般是玩家打到的最远关）。 */
  unlockStage?: number;
  /** 无尽模式：以哪一关的强度为基准。给了就无视 stage.waves。 */
  endlessAnchor?: number;
}

export type DragResult = 'move' | 'merge' | 'swap' | null;

export class Battle {
  readonly slots: (Tower | null)[] = new Array(SLOTS).fill(null);
  readonly enemies: Enemy[] = [];
  coins = START_COINS;
  hearts = HEARTS;
  summons = 0;
  time = 0;
  state: 'play' | 'won' | 'lost' = 'play';
  waveIndex = 0;
  /** 当前波已经过的秒数；负数表示还在休息。 */
  waveTime = -1.5;
  kills = 0;
  spawned = 0;
  wavesCleared = 0;
  revives = 0;
  crates = 0;
  readonly endless: boolean;
  readonly pool: WeaponId[];

  private wave: Wave;
  private hpUnit: number;
  private spawnIdx = 0;
  private acc = 0;
  private nextId = 1;
  private events: BattleEvent[] = [];
  private haste: number[] = new Array(SLOTS).fill(0);
  private mult: number[];
  private rng: Rng;
  private readonly total: number;

  constructor(
    readonly stage: StageDef,
    private readonly opts: BattleOptions,
  ) {
    this.rng = makeRng(opts.seed);
    this.endless = opts.endlessAnchor !== undefined;
    this.mult = WEAPONS.map((_, i) => upMult(opts.levels[i] ?? 0));
    const at = opts.unlockStage ?? stage.n;
    this.pool = WEAPONS.filter((w) => UNLOCK[w] <= at);
    if (this.endless) {
      const first = endlessWave(opts.endlessAnchor!, 0, opts.seed);
      this.wave = first.wave;
      this.hpUnit = first.hpUnit;
      this.total = Infinity;
    } else {
      this.wave = stage.waves[0]!;
      this.hpUnit = stage.hpUnit;
      this.total = stage.waves.reduce((s, w) => s + w.spawns.length, 0);
    }
  }

  // ───────────── 玩家操作 ─────────────

  get summonPrice() {
    return summonCost(this.summons);
  }

  get emptySlots() {
    const out: number[] = [];
    for (let i = 0; i < SLOTS; i++) if (!this.slots[i]) out.push(i);
    return out;
  }

  /** 花金币在随机空位召唤一件随机 1 级武器。 */
  summon(): { slot: number; type: WeaponId } | null {
    if (this.state !== 'play' || this.coins < this.summonPrice) return null;
    const empty = this.emptySlots;
    if (!empty.length) return null;
    this.coins -= this.summonPrice;
    this.summons++;
    const slot = this.rng.pick(empty);
    const type = this.rng.pick(this.pool);
    this.slots[slot] = { type, level: 1, cd: 0.3, stunUntil: 0, fired: 0 };
    this.refreshHaste();
    return { slot, type };
  }

  canMerge(from: number, to: number) {
    const a = this.slots[from];
    const b = this.slots[to];
    return (
      !!a && !!b && from !== to && a.type === b.type && a.level === b.level && a.level < MAX_LEVEL
    );
  }

  /** 把 from 拖到 to：空位 = 移动；同种同级 = 合成（to 升一级）；否则交换。 */
  drag(from: number, to: number): DragResult {
    if (this.state !== 'play' || from === to) return null;
    const a = this.slots[from];
    if (!a || to < 0 || to >= SLOTS) return null;
    const b = this.slots[to];
    let result: DragResult;
    if (!b) {
      this.slots[to] = a;
      this.slots[from] = null;
      result = 'move';
    } else if (this.canMerge(from, to)) {
      this.slots[from] = null;
      this.slots[to] = { type: b.type, level: b.level + 1, cd: 0, stunUntil: 0, fired: 0 };
      result = 'merge';
    } else {
      this.slots[to] = a;
      this.slots[from] = b;
      result = 'swap';
    }
    this.refreshHaste();
    return result;
  }

  /** 拆掉一件武器，退一点金币（棋盘卡死时用）。 */
  scrap(slot: number) {
    if (this.state !== 'play' || !this.slots[slot]) return 0;
    this.slots[slot] = null;
    const refund = Math.round(this.summonPrice * SCRAP_REFUND);
    this.coins += refund;
    this.refreshHaste();
    return refund;
  }

  /** 补给箱（Sun 道具）。 */
  crate() {
    if (this.state !== 'play') return false;
    this.coins += CRATE_COINS;
    this.crates++;
    return true;
  }

  /** 复活（Sun 道具）：回满生命，清掉路上的小怪，把 Boss 推回去一段。 */
  revive() {
    if (this.state !== 'lost') return false;
    this.state = 'play';
    this.hearts = HEARTS;
    this.revives++;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]!;
      if (e.type === 'boss') e.pos = Math.max(0, Math.min(e.pos, 1) - 0.4);
      else this.enemies.splice(i, 1);
    }
    return true;
  }

  // ───────────── 推进 ─────────────

  /** 推进 dt 秒（内部按 TICK 切成固定步长）。返回这段时间里发生的事件。 */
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

  /** 已出场敌人里被消灭的比例（失败时按它给安慰奖）。 */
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

  /** 这件武器当前单次命中的伤害（给界面显示）。 */
  damageOf(tower: Tower) {
    return FORMS[tower.type][tower.level - 1]!.dmg * this.mult[WEAPONS.indexOf(tower.type)]!;
  }

  hasteOf(slot: number) {
    return this.haste[slot] ?? 0;
  }

  private tick() {
    this.time += TICK;
    this.runWave();
    this.moveEnemies();
    if (this.state !== 'play') return;
    this.fireTowers();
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
      this.spawn(spawns[this.spawnIdx]!.type, 0, this.hpUnit);
      this.spawnIdx++;
      this.spawned++;
    }
  }

  private spawn(type: EnemyId, pos: number, hpUnit: number) {
    const def = ENEMY[type];
    const hp = def.hp * hpUnit;
    const e: Enemy = {
      id: this.nextId++,
      type,
      hp,
      maxHp: hp,
      pos,
      armor: def.armor * hpUnit,
      hpUnit,
      slow: 0,
      slowUntil: 0,
      frozenUntil: 0,
      vuln: 0,
      vulnUntil: 0,
      dots: [],
      skillT: type === 'boss' ? ROAR_EVERY : HEAL_EVERY,
    };
    this.enemies.push(e);
    this.events.push({ k: 'spawn', id: e.id, type });
    return e;
  }

  private moveEnemies() {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]!;
      const def = ENEMY[e.type];
      if (this.time >= e.frozenUntil) {
        const slow = this.time < e.slowUntil ? e.slow : 0;
        e.pos += def.speed * (1 - slow) * TICK;
      }
      if (e.type === 'healer' || e.type === 'boss') {
        e.skillT -= TICK;
        if (e.skillT <= 0) {
          if (e.type === 'healer') this.heal(e);
          else this.roar(e);
        }
      }
      if (e.pos >= 1) {
        this.enemies.splice(i, 1);
        this.hearts = e.type === 'boss' ? 0 : this.hearts - 1;
        this.events.push({ k: 'leak', id: e.id, type: e.type, hearts: Math.max(0, this.hearts) });
        if (this.hearts <= 0) {
          this.hearts = 0;
          this.state = 'lost';
          this.events.push({ k: 'lost' });
          return;
        }
      }
    }
  }

  private heal(e: Enemy) {
    e.skillT = HEAL_EVERY;
    const targets: number[] = [];
    for (const o of this.enemies) {
      if (o === e || o.hp >= o.maxHp || Math.abs(o.pos - e.pos) > HEAL_RANGE) continue;
      o.hp = Math.min(o.maxHp, o.hp + o.maxHp * HEAL_PCT);
      targets.push(o.id);
    }
    if (targets.length) this.events.push({ k: 'heal', id: e.id, targets });
  }

  private roar(e: Enemy) {
    e.skillT = ROAR_EVERY;
    const armed: number[] = [];
    for (let i = 0; i < SLOTS; i++)
      if (this.slots[i] && this.slots[i]!.stunUntil <= this.time) armed.push(i);
    if (!armed.length) return;
    const slot = this.rng.pick(armed);
    this.slots[slot]!.stunUntil = this.time + ROAR_STUN;
    this.events.push({ k: 'roar', id: e.id, slot });
  }

  /** 按离城门远近排好的敌人（最靠前的在最前）。 */
  private front(): Enemy[] {
    return [...this.enemies].sort((a, b) => b.pos - a.pos || a.id - b.id);
  }

  private fireTowers() {
    let front: Enemy[] | null = null;
    for (let s = 0; s < SLOTS; s++) {
      const tw = this.slots[s];
      if (!tw || this.time < tw.stunUntil) continue;
      if (tw.cd > 0) tw.cd -= TICK * (1 + this.haste[s]!);
      if (tw.cd > 0) continue;
      if (!this.enemies.length) {
        tw.cd = 0;
        continue;
      }
      front ??= this.front();
      // 这一格里前面的武器可能刚打死了几个
      if (front.some((e) => e.hp <= 0)) front = this.front();
      if (!front.length) {
        tw.cd = 0;
        continue;
      }
      const form = FORMS[tw.type][tw.level - 1]!;
      tw.cd += form.interval;
      tw.fired++;
      this.fire(s, tw, front);
    }
  }

  private fire(slot: number, tw: Tower, front: Enemy[]) {
    const form = FORMS[tw.type][tw.level - 1]!;
    const dmg = form.dmg * this.mult[WEAPONS.indexOf(tw.type)]!;
    const targets: number[] = [];
    let splash: number | undefined;
    switch (tw.type) {
      case 'archer': {
        for (let i = 0; i < form.shots; i++) {
          const idx = i % front.length;
          const e = front[idx]!;
          targets.push(e.id);
          this.hit(e, dmg);
          const behind = front[idx + 1];
          if (form.pierce && behind) this.hit(behind, dmg * form.pierce);
        }
        break;
      }
      case 'cannon': {
        splash = form.splash;
        for (let i = 0; i < form.shots; i++) {
          // 第一发打最前面的，第二发打血最多的
          let aim = front[0]!;
          if (i > 0) for (const e of front) if (e.hp > aim.hp) aim = e;
          targets.push(aim.id);
          const at = aim.pos;
          for (const e of front) {
            if (Math.abs(e.pos - at) > form.splash) continue;
            this.hit(e, dmg);
            if (form.burn) this.addDot(e, `b${slot}`, dmg * form.burn, BURN_TIME, 0);
          }
        }
        break;
      }
      case 'frost': {
        // 先挑还没被减速的
        const fresh = front.filter((e) => this.time >= e.slowUntil);
        const order = [...fresh, ...front.filter((e) => this.time < e.slowUntil)];
        const freeze = form.freezeEvery > 0 && tw.fired % form.freezeEvery === 0;
        for (let i = 0; i < Math.min(form.shots, order.length); i++) {
          const e = order[i]!;
          targets.push(e.id);
          const boss = e.type === 'boss';
          e.slow = Math.max(this.time < e.slowUntil ? e.slow : 0, boss ? form.slow / 2 : form.slow);
          e.slowUntil = this.time + SLOW_TIME;
          if (freeze)
            e.frozenUntil = Math.max(
              e.frozenUntil,
              this.time + (boss ? FREEZE_TIME / 2 : FREEZE_TIME),
            );
          this.hit(e, dmg);
        }
        break;
      }
      case 'bolt': {
        let d = dmg;
        for (let i = 0; i < Math.min(form.chain, front.length); i++) {
          targets.push(front[i]!.id);
          this.hit(front[i]!, d);
          d *= form.falloff;
        }
        break;
      }
      case 'venom': {
        const key = `v${slot}`;
        const order = [...front].sort((a, b) => {
          const pa = a.dots.some((x) => x.key === key) ? 1 : 0;
          const pb = b.dots.some((x) => x.key === key) ? 1 : 0;
          return pa - pb || b.hp - a.hp;
        });
        for (let i = 0; i < Math.min(form.shots, order.length); i++) {
          const e = order[i]!;
          targets.push(e.id);
          this.addDot(e, key, dmg, form.dotTime, form.spread);
          if (form.vuln) {
            e.vuln = Math.max(this.time < e.vulnUntil ? e.vuln : 0, form.vuln);
            e.vulnUntil = this.time + form.dotTime;
          }
        }
        break;
      }
      case 'drum': {
        for (const e of front) {
          targets.push(e.id);
          this.hit(e, dmg);
        }
        break;
      }
    }
    this.events.push({ k: 'shot', slot, type: tw.type, level: tw.level, targets, splash });
  }

  private addDot(e: Enemy, key: string, dps: number, time: number, spread: number) {
    const until = this.time + time;
    const old = e.dots.find((d) => d.key === key);
    if (old) {
      old.dps = Math.max(old.dps, dps);
      old.until = until;
      old.spread = Math.max(old.spread, spread);
    } else e.dots.push({ key, dps, until, spread });
  }

  /** 直接命中：吃护甲（至少受 25%），吃易伤。 */
  private hit(e: Enemy, raw: number) {
    if (e.hp <= 0) return;
    let dmg = Math.max(raw * MIN_DAMAGE, raw - e.armor);
    if (this.time < e.vulnUntil) dmg *= 1 + e.vuln;
    e.hp -= dmg;
    if (e.hp <= 0) this.kill(e);
  }

  private tickDots() {
    // 倒着走：kill 会从数组里删
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e || !e.dots.length) continue;
      let dps = 0;
      for (let j = e.dots.length - 1; j >= 0; j--) {
        if (e.dots[j]!.until <= this.time) e.dots.splice(j, 1);
        else dps += e.dots[j]!.dps;
      }
      if (!dps) continue;
      e.hp -= dps * TICK * (this.time < e.vulnUntil ? 1 + e.vuln : 1);
      if (e.hp <= 0) this.kill(e);
    }
  }

  private kill(e: Enemy) {
    const at = this.enemies.indexOf(e);
    if (at < 0) return;
    this.enemies.splice(at, 1);
    e.hp = 0;
    const def = ENEMY[e.type];
    this.coins += def.coin;
    this.kills++;
    this.events.push({ k: 'die', id: e.id, type: e.type, pos: e.pos, coin: def.coin });
    // 毒传染：把最强的一层毒传给最近的几个
    let carry: Dot | null = null;
    for (const d of e.dots)
      if (d.spread && d.until > this.time && (!carry || d.dps > carry.dps)) carry = d;
    if (carry) {
      const near = [...this.enemies].sort(
        (a, b) => Math.abs(a.pos - e.pos) - Math.abs(b.pos - e.pos),
      );
      for (let i = 0; i < Math.min(carry.spread, near.length); i++) {
        // 传出去的毒不再继续传，免得无限连锁
        this.addDot(near[i]!, carry.key, carry.dps, carry.until - this.time, 0);
      }
    }
    if (e.type === 'splitter') {
      for (let i = 0; i < SPLIT_INTO; i++)
        this.spawn('swarm', Math.max(0, e.pos - 0.012 * i), e.hpUnit);
    }
  }

  private checkWaveEnd() {
    if (this.spawnIdx < this.wave.spawns.length) return;
    const cleared = this.enemies.length === 0;
    const last = !this.endless && this.waveIndex === this.stage.waves.length - 1;
    const lastSpawn = this.wave.spawns.length
      ? this.wave.spawns[this.wave.spawns.length - 1]!.t
      : 0;
    if (!cleared && (last || this.waveTime < lastSpawn + WAVE_PATIENCE)) return;
    const bonus = waveBonus(this.waveIndex);
    this.coins += bonus;
    this.wavesCleared++;
    this.events.push({ k: 'waveClear', index: this.waveIndex, bonus });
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
    } else this.wave = this.stage.waves[this.waveIndex]!;
  }

  /** 重新算每个格子吃到的攻速加成（取最大的一个，不叠加）。 */
  private refreshHaste() {
    this.haste.fill(0);
    for (let s = 0; s < SLOTS; s++) {
      const tw = this.slots[s];
      if (!tw || tw.type !== 'drum') continue;
      const form = FORMS.drum[tw.level - 1]!;
      const r = Math.floor(s / COLS);
      const c = s % COLS;
      for (let o = 0; o < SLOTS; o++) {
        if (o === s) continue;
        const dr = Math.abs(Math.floor(o / COLS) - r);
        const dc = Math.abs((o % COLS) - c);
        let h = 0;
        if (dr + dc === 1) h = form.haste;
        else if (form.aura >= 2 && dr <= 1 && dc <= 1) h = form.haste;
        else if (form.aura >= 3) h = form.haste / 2;
        if (h > this.haste[o]!) this.haste[o] = h;
      }
    }
  }
}

export { COLS, ROWS };
