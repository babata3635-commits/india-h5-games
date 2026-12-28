/**
 * Qila Guard 的一局战斗（纯逻辑，不依赖 Phaser）。
 *
 * 敌人沿一条路从 pos=0 走到 pos=1（城门）。城墙上有 5×3 个炮位，花金币“召唤”会在随机空位
 * 得到一件随机 1 级武器；把两件同种同级的武器拖到一起合成高一级。所有武器射程覆盖整条路，
 * 各自按自己的规则选目标。固定步长（TICK）推进，同一个种子 + 同样的操作，结果完全一样。
 *
 * 100 关版新增：每种小怪自己的行为、6 个 Boss 的技能、打怪掉落的道具（collect 捡）、
 * 场上的陷阱（tapTrap 点掉 / 把武器拖走躲开）。这些全部用 Battle 自己的 rng。
 */
import { ItemBag, DropMeter, makeRng, starsFor, upMult, type Rng } from '../../../_kit/src/td';
import {
  BOMB_STUN,
  BOSSES,
  COLS,
  CRATE_COINS,
  DASH_EVERY,
  DASH_MULT,
  DASH_TIME,
  DHOLAK_HASTE,
  DHOLAK_RANGE,
  DIG_DOWN,
  DIG_LIMIT,
  DIG_SPEED,
  DIG_UP,
  DROP_FX,
  INSTANT,
  cooldownOf,
  DROP_LIFE,
  DROP_MAX,
  DROP_PICK,
  DROP_RATE,
  DROP_WEIGHT,
  ENEMY,
  FOG_EVERY,
  FOG_RANGE,
  FOG_TIME,
  FORMS,
  HEAL_EVERY,
  HEAL_PCT,
  HEAL_RANGE,
  HEARTS,
  KITE_ARCHER,
  MAX_LEVEL,
  ROWS,
  SCRAP_REFUND,
  SLOTS,
  SPLIT_BACK,
  SPLIT_INTO,
  START_COINS,
  STEAL_PCT,
  TOUGH_CC,
  TRAP_EVERY,
  TRAP_FX,
  TRAP_INTRO,
  TRAP_JITTER,
  TRAP_MAX,
  UNLOCK,
  WEAPONS,
  guardAt,
  summonCost,
  waveBonus,
  type BossId,
  type DropId,
  type EnemyId,
  type TrapKind,
  type WeaponId,
} from './defs';
import { BOSS_TUNE_RELIEF, bossHp, endlessWave, type StageDef, type Wave } from './stage';

export const TICK = 0.05;
/** 两波之间的休息秒数。 */
export const WAVE_REST = 2;
/** 一波出完后最多等这么久，下一波就压上来。 */
export const WAVE_PATIENCE = 12;
const SLOW_TIME = 2.5;
const FREEZE_TIME = 0.8;
const BURN_TIME = 2;
const MIN_DAMAGE = 0.25;
/** 场上敌人太多时技能不再召唤（保险）。 */
const SUMMON_CAP = 90;
/** 瞬移 / 沙袋最远到这里，不会直接送进城门。 */
const POS_CAP = 0.97;

export interface Tower {
  type: WeaponId;
  level: number;
  /** 距下次出手的秒数。 */
  cd: number;
  /** 震晕到几时（Battle.time 小于它 = 还晕着）。吼、雷劈、鞭炮怪、落石、雷击陷阱都写这里。 */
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
  /** 技能计时（治疗、冲刺、钻地、放雾、Boss 主技能）。 */
  skillT: number;
  /** Boss 第二个技能的计时（狂暴招 / 最终 Boss 的召唤）。 */
  skillT2: number;
  /** type === 'boss' 时：是哪个 Boss。 */
  boss?: BossId;
  /** Boss 是狂暴版（第二次出场，从出场起就是）。 */
  enraged: boolean;
  /** Boss 阶段，从 1 开始；只有 aandhi、ghanghor 会到 2、3。 */
  phase: number;
  /** Boss 血量已经掉过几个 1/3（掉落和阶段用）。 */
  marks: number;
  /** digger：现在在地下（任何武器和道具都打不到；已经中的毒照样掉血）。 */
  under: boolean;
  /** 被雾遮住到几时：archer / cannon / frost 选不中（溅射、bolt、drum、毒照样打）。 */
  veiledUntil: number;
  /** shield：盾还能挡几下单体直射（archer 箭、frost 冰片、cannon 直接命中）。0 = 没盾 / 盾碎了。 */
  guard: number;
  /** runner：冲刺到几时。 */
  dashUntil: number;
  /** Boss 石化到几时（期间受到的伤害 -70%）。 */
  hardUntil: number;
  /** 被加速到几时（dholak 光环、Boss 跺脚、泥地、最终 Boss 第三阶段），加速比例是 haste。 */
  hasteUntil: number;
  haste: number;
}

/** 场上的掉落道具。 */
export interface Drop {
  id: number;
  type: DropId;
  /** 掉在路上的位置。 */
  pos: number;
  /** 出现的时间。 */
  born: number;
  /** 到这个时间没捡就消失。 */
  until: number;
}

/** 场上的陷阱。 */
export interface Trap {
  id: number;
  kind: TrapKind;
  /** warn = 预警中（storm、bolt 才有），on = 生效中。 */
  state: 'warn' | 'on';
  born: number;
  /** warn：到这个时间生效；on：到这个时间结束。 */
  until: number;
  /** net / rock / bolt：哪一格。 */
  slot?: number;
  /** storm：哪一排（0–2）和这一排的 5 个格子。 */
  row?: number;
  slots?: number[];
  /** fog / mud：路上的一段 [a, b]。 */
  a?: number;
  b?: number;
  /** net / rock：还要点几下。 */
  taps: number;
}

/** Boss 预警过、还没劈下来的雷。 */
export interface Strike {
  /** 放技能的 Boss 的敌人 id。 */
  id: number;
  slots: number[];
  /** 劈下来的时间。 */
  at: number;
  stun: number;
}

/** 小怪 / Boss 的技能名（skill 事件的 skill 字段）。 */
export type SkillName =
  | 'dash'
  | 'bomb'
  | 'steal'
  | 'fog'
  | 'roar'
  | 'summon'
  | 'stomp'
  | 'harden'
  | 'sandstorm'
  | 'blink'
  | 'thunderWarn'
  | 'thunder'
  | 'rain';

export type BattleEvent =
  /** pos：不是从入口出来的（分裂、召唤、分身）才有；by：谁放出来的。 */
  | {
      k: 'spawn';
      id: number;
      type: EnemyId;
      boss?: BossId;
      enraged?: boolean;
      pos?: number;
      by?: number;
    }
  | { k: 'shot'; slot: number; type: WeaponId; level: number; targets: number[]; splash?: number }
  | { k: 'die'; id: number; type: EnemyId; pos: number; coin: number }
  | { k: 'leak'; id: number; type: EnemyId; hearts: number }
  | { k: 'heal'; id: number; targets: number[] }
  /** 老事件，保留给现有界面；同一时刻还会发 skill:'roar'，二选一演出。 */
  | { k: 'roar'; id: number; slot: number }
  | { k: 'wave'; index: number; boss: boolean; bossId?: BossId; enraged?: boolean }
  | { k: 'waveClear'; index: number; bonus: number }
  | { k: 'won'; stars: number }
  | { k: 'lost' }
  | { k: 'drop'; id: number; type: DropId; pos: number }
  /** 道具进了道具包（点的或到时自己飞进去），count = 这种现在有几个；pouch 直接入账，紧跟一条 use。 */
  | { k: 'pick'; id: number; type: DropId; count: number }
  /**
   * 捡到并生效。按 type：
   * pouch {amount 金币}｜josh {amount 攻速加成, time}｜chill {targets, time}｜
   * patakha {pos, radius, targets, amount 伤害}｜bijli {targets, amount 每个的伤害}｜
   * dawa {amount: 1, hearts 回完后的心数}（满心时 {coins}）｜bori {pos, time}｜magnet {amount 倍数, time}｜
   * scroll {slot, level 升完的等级}（没有可升的武器时 {coins}）。
   */
  | {
      k: 'use';
      id: number;
      type: DropId;
      amount?: number;
      time?: number;
      targets?: number[];
      pos?: number;
      radius?: number;
      slot?: number;
      level?: number;
      hearts?: number;
      coins?: number;
    }
  /** storm {row, slots}｜bolt {slot}；in = 几秒后生效。 */
  | {
      k: 'trapWarn';
      id: number;
      kind: TrapKind;
      in: number;
      slot?: number;
      row?: number;
      slots?: number[];
    }
  /**
   * net {slot, taps, time}｜rock {slot, taps, time}（没空位砸到武器上：{slot, taps: 0, stun 秒}，紧跟 trapEnd）｜
   * storm {row, slots, time}｜bolt {slot, hit 劈没劈到武器, stun 秒}（紧跟 trapEnd）｜fog / mud {a, b, time}。
   */
  | {
      k: 'trap';
      id: number;
      kind: TrapKind;
      slot?: number;
      row?: number;
      slots?: number[];
      a?: number;
      b?: number;
      taps?: number;
      time?: number;
      hit?: boolean;
      stun?: number;
    }
  | { k: 'trapTap'; id: number; left: number }
  | { k: 'trapEnd'; id: number; kind: TrapKind }
  /**
   * id = 放技能的敌人。按 skill：
   * dash {time}｜bomb {slot, time, pos}（没有可炸的武器时不发）｜steal {coins}（小偷到城门，之后它从列表消失，不发 leak）｜
   * fog {pos, range, targets, time}｜roar {slot, time}｜summon {type, ids}｜stomp {amount, time}｜harden {amount 减伤比例, time}｜
   * sandstorm {row, slots 这一排 5 格, hit 其中有武器被震晕的格子, time}｜
   * blink {from, to, range, targets 被雾遮住的敌人, time 雾的秒数, ids 分身（狂暴才有）}｜
   * thunderWarn {slots, in}｜thunder {slots, hit, time}（Boss 先死了：hit 为空、cancelled: true）｜rain {targets, amount 回血比例}。
   */
  | {
      k: 'skill';
      id: number;
      skill: SkillName;
      slot?: number;
      slots?: number[];
      hit?: number[];
      row?: number;
      pos?: number;
      from?: number;
      to?: number;
      range?: number;
      targets?: number[];
      ids?: number[];
      type?: EnemyId;
      coins?: number;
      amount?: number;
      time?: number;
      in?: number;
      cancelled?: boolean;
    }
  | { k: 'phase'; id: number; phase: number }
  | { k: 'block'; id: number }
  | { k: 'guardBreak'; id: number }
  | { k: 'burrow'; id: number; under: boolean };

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
  /** 场上的掉落道具（最多 DROP_MAX 个）。 */
  readonly drops: Drop[] = [];
  /** 场上的陷阱（含预警中的）。 */
  readonly traps: Trap[] = [];
  /** Boss 预警过、还没劈下来的雷（界面标格子、bot 躲）。 */
  readonly strikes: Strike[] = [];
  /** 沙袋：敌人走不过 pos，直到 until。 */
  barrier: { pos: number; until: number } | null = null;
  /** 加速灯：到几时、加多少攻速。 */
  joshUntil = 0;
  joshHaste = 0;
  /** 磁铁：到几时击杀金币翻倍。 */
  magnetUntil = 0;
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
  /** 这一局捡了几个道具、点掉了几个陷阱（结算 / 统计用）。 */
  collected = 0;
  itemsUsed = 0;
  /** 攒着的道具和冷却（界面读 bag.count / bag.share / bag.seen）。 */
  readonly bag = new ItemBag<DropId>();
  trapsCleared = 0;
  readonly endless: boolean;
  readonly pool: WeaponId[];

  private wave: Wave;
  private hpUnit: number;
  private spawnIdx = 0;
  private acc = 0;
  private nextId = 1;
  private nextFxId = 1;
  private events: BattleEvent[] = [];
  private haste: number[] = new Array(SLOTS).fill(0);
  private mult: number[];
  private rng: Rng;
  private readonly total: number;
  private readonly meter = new DropMeter(DROP_RATE);
  private trapT: number;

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
    this.trapT = TRAP_EVERY * 0.6;
  }

  /** 本段掉落池 / 陷阱（老的手写 StageDef 没有这两个字段时当作空）。 */
  private get dropPool(): readonly DropId[] {
    return this.stage.drops ?? [];
  }
  private get trapPool(): readonly TrapKind[] {
    return this.stage.traps ?? [];
  }
  private get band() {
    return this.stage.band ?? 0;
  }

  // ───────────── 玩家操作 ─────────────

  get summonPrice() {
    return summonCost(this.summons);
  }

  /** 能放武器的空位（被落石占住的不算）。 */
  get emptySlots() {
    const out: number[] = [];
    for (let i = 0; i < SLOTS; i++) if (!this.slots[i] && !this.isRocked(i)) out.push(i);
    return out;
  }

  /** 这一格的武器被网罩住了（不能开火、不能拖、不能拆）。 */
  isNetted(slot: number) {
    return this.traps.some((t) => t.kind === 'net' && t.slot === slot);
  }

  /** 这一格被落石占住了（召唤不会放这，也拖不进来）。 */
  isRocked(slot: number) {
    return this.traps.some((t) => t.kind === 'rock' && t.slot === slot);
  }

  /** 这一格正在沙暴里（攻速减半）。 */
  isStormed(slot: number) {
    const row = Math.floor(slot / COLS);
    return this.traps.some((t) => t.kind === 'storm' && t.state === 'on' && t.row === row);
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
      !!a &&
      !!b &&
      from !== to &&
      a.type === b.type &&
      a.level === b.level &&
      a.level < MAX_LEVEL &&
      !this.isNetted(from) &&
      !this.isNetted(to)
    );
  }

  /**
   * 把 from 拖到 to：空位 = 移动；同种同级 = 合成（to 升一级）；否则交换。
   * 被网罩住的武器两头都拖不动，被落石占住的格子拖不进去（返回 null）。
   */
  drag(from: number, to: number): DragResult {
    if (this.state !== 'play' || from === to) return null;
    const a = this.slots[from];
    if (!a || to < 0 || to >= SLOTS) return null;
    if (this.isNetted(from) || this.isNetted(to) || this.isRocked(to)) return null;
    const b = this.slots[to];
    let result: DragResult;
    if (!b) {
      this.slots[to] = a;
      this.slots[from] = null;
      result = 'move';
    } else if (this.canMerge(from, to)) {
      this.slots[from] = null;
      // 合成出来的继承还没过去的震晕（不能靠合成解晕）
      const stun = Math.max(a.stunUntil, b.stunUntil);
      this.slots[to] = { type: b.type, level: b.level + 1, cd: 0, stunUntil: stun, fired: 0 };
      result = 'merge';
    } else {
      this.slots[to] = a;
      this.slots[from] = b;
      result = 'swap';
    }
    this.refreshHaste();
    return result;
  }

  /** 拆掉一件武器，退一点金币（棋盘卡死时用）。被网罩住的拆不了。 */
  scrap(slot: number) {
    if (this.state !== 'play' || !this.slots[slot] || this.isNetted(slot)) return 0;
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

  /** 马上捡起场上的一个道具（不点它也会到时自己飞进道具包）。不在了返回 false。 */
  collect(dropId: number): boolean {
    if (this.state !== 'play') return false;
    const at = this.drops.findIndex((d) => d.id === dropId);
    if (at < 0) return false;
    this.pickUp(this.drops.splice(at, 1)[0]!);
    return true;
  }

  private pickUp(d: Drop) {
    this.collected++;
    const instant = INSTANT.has(d.type);
    const count = instant ? 0 : this.bag.add(d.type);
    this.events.push({ k: 'pick', id: d.id, type: d.type, count });
    if (instant) this.useDrop(d);
  }

  /**
   * 道具现在能不能用：none 没有｜cd 冷却中｜wait 用了也没效果（没敌人、满心、没有能升的武器），不让浪费。
   */
  itemState(type: DropId): 'ok' | 'none' | 'cd' | 'wait' {
    if (!this.bag.count(type)) return 'none';
    if (this.bag.left(type, this.time) > 0) return 'cd';
    switch (type) {
      case 'chill':
      case 'patakha':
      case 'bijli':
      case 'bori':
        return this.enemies.some((e) => !e.under) ? 'ok' : 'wait';
      case 'dawa':
        return this.hearts < HEARTS ? 'ok' : 'wait';
      case 'scroll':
        return this.slots.some((t) => t && t.level < MAX_LEVEL) ? 'ok' : 'wait';
      default:
        return 'ok';
    }
  }

  /** 用掉道具包里的一个，立刻生效，然后这种道具进入冷却。 */
  useItem(type: DropId): boolean {
    if (this.state !== 'play' || this.itemState(type) !== 'ok') return false;
    this.bag.spend(type, this.time, cooldownOf(type, this.band));
    this.itemsUsed++;
    const lead = this.enemies.reduce((m, e) => Math.max(m, e.pos), 0);
    this.useDrop({ id: this.nextFxId++, type, pos: lead });
    return true;
  }

  /** 点一下陷阱（只有 net、rock 生效中能点）。点够了陷阱解除。点不了返回 false。 */
  tapTrap(trapId: number): boolean {
    if (this.state !== 'play') return false;
    const at = this.traps.findIndex((t) => t.id === trapId);
    const t = this.traps[at];
    if (!t || t.state !== 'on' || (t.kind !== 'net' && t.kind !== 'rock')) return false;
    t.taps--;
    this.events.push({ k: 'trapTap', id: t.id, left: t.taps });
    if (t.taps <= 0) {
      this.traps.splice(at, 1);
      this.trapsCleared++;
      this.events.push({ k: 'trapEnd', id: t.id, kind: t.kind });
    }
    return true;
  }

  // ───────────── 推进 ─────────────

  /** 推进 dt 秒（内部按 TICK 切成固定步长）。返回这段时间里发生的事件（含之前玩家操作产生的）。 */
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
    return this.total ? Math.min(1, this.kills / this.total) : 0;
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

  /** 这一格吃到的鼓的攻速加成（不含加速灯和沙暴）。 */
  hasteOf(slot: number) {
    return this.haste[slot] ?? 0;
  }

  /** 这一格现在的出手速度倍率：鼓 + 加速灯，在沙暴里再减半。 */
  rateOf(slot: number) {
    const josh = this.time < this.joshUntil ? this.joshHaste : 0;
    return (
      (1 + (this.haste[slot] ?? 0) + josh) * (this.isStormed(slot) ? 1 - TRAP_FX.stormSlow : 1)
    );
  }

  /** 下一批来的是什么（给界面预告）：当前波还没出场的敌人。 */
  get incoming(): EnemyId[] {
    return this.wave.spawns.slice(this.spawnIdx).map((s) => s.type);
  }

  private tick() {
    this.time += TICK;
    this.runWave();
    this.tickTraps();
    this.tickStrikes();
    this.moveEnemies();
    if (this.state !== 'play') return;
    this.fireTowers();
    this.tickDots();
    this.tickDrops();
    this.checkWaveEnd();
  }

  private runWave() {
    this.waveTime += TICK;
    if (this.waveTime < 0) return;
    if (this.spawnIdx === 0 && this.waveTime < TICK * 1.5) {
      const ev: BattleEvent = { k: 'wave', index: this.waveIndex, boss: this.wave.boss };
      if (this.wave.boss) {
        ev.bossId = this.wave.bossId ?? 'ret';
        ev.enraged = !!this.wave.enraged;
      }
      this.events.push(ev);
    }
    const spawns = this.wave.spawns;
    while (this.spawnIdx < spawns.length && spawns[this.spawnIdx]!.t <= this.waveTime) {
      this.spawn(spawns[this.spawnIdx]!.type, 0, this.hpUnit);
      this.spawnIdx++;
      this.spawned++;
    }
  }

  /** by = 放它出来的敌人 id（分裂 / 召唤 / 分身）；hp 给了就用它（分身）。 */
  private spawn(type: EnemyId, pos: number, hpUnit: number, by?: number, hpOverride?: number) {
    const def = ENEMY[type];
    const id = this.nextId++;
    const boss: BossId | undefined = def.boss ? (this.wave.bossId ?? 'ret') : undefined;
    const enraged = !!boss && !!this.wave.enraged;
    // 广告难度（tune.hp）对 Boss 本体只生效一部分；无尽模式的 hpUnit 不含 tune.hp
    const relief = boss && !this.endless ? (this.stage.tuneHp ?? 1) ** -BOSS_TUNE_RELIEF : 1;
    const hp = hpOverride ?? (boss ? bossHp(boss, enraged) * relief : def.hp) * hpUnit;
    const e: Enemy = {
      id,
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
      skillT: HEAL_EVERY,
      skillT2: 0,
      enraged,
      phase: 1,
      marks: 0,
      under: false,
      veiledUntil: 0,
      guard: type === 'shield' ? guardAt(this.band) : 0,
      dashUntil: 0,
      hardUntil: 0,
      hasteUntil: 0,
      haste: 0,
    };
    if (boss) {
      e.boss = boss;
      const k = BOSSES[boss].skill;
      // 主技能第一下按间隔来；第二个技能错开一点
      e.skillT = k.roarEvery ?? k.stompEvery ?? k.blinkEvery ?? k.thunderEvery ?? ROAR_FALLBACK;
      e.skillT2 = (k.summonEvery ?? k.hardenEvery ?? k.rainEvery ?? 10) * 0.6;
    } else if (type === 'runner') e.skillT = 1 + (id % 5) * 0.5;
    else if (type === 'digger') e.skillT = DIG_UP * (0.6 + (id % 3) * 0.2);
    else if (type === 'fogger') e.skillT = FOG_EVERY * 0.5;
    this.enemies.push(e);
    const ev: BattleEvent = { k: 'spawn', id, type };
    if (boss) {
      ev.boss = boss;
      ev.enraged = enraged;
    }
    if (by !== undefined) {
      ev.pos = pos;
      ev.by = by;
    }
    this.events.push(ev);
    return e;
  }

  // ───────────── 敌人移动和技能 ─────────────

  private veiled(e: Enemy) {
    return this.time < e.veiledUntil;
  }

  /** 给敌人加速：已经有更强的就不动。 */
  private boost(e: Enemy, amount: number, until: number) {
    if (this.time < e.hasteUntil && amount < e.haste) return;
    e.hasteUntil =
      this.time < e.hasteUntil && amount === e.haste ? Math.max(until, e.hasteUntil) : until;
    e.haste = amount;
  }

  private speedOf(e: Enemy) {
    let v = ENEMY[e.type].speed * (e.boss ? BOSSES[e.boss].speed : 1);
    if (this.time < e.dashUntil) v *= DASH_MULT;
    if (e.under) v *= DIG_SPEED;
    if (this.time < e.hasteUntil) v *= 1 + e.haste;
    if (this.time < e.slowUntil) v *= 1 - e.slow;
    return v;
  }

  private moveEnemies() {
    if (this.barrier && this.time >= this.barrier.until) this.barrier = null;
    const wall = this.barrier?.pos;
    // 路上的雾和泥
    for (const t of this.traps) {
      if (t.kind !== 'fog' && t.kind !== 'mud') continue;
      for (const e of this.enemies) {
        if (e.pos < t.a! || e.pos > t.b!) continue;
        if (t.kind === 'fog') e.veiledUntil = Math.max(e.veiledUntil, this.time + TICK * 2);
        else this.boost(e, TRAP_FX.mudHaste, this.time + TICK * 2);
      }
    }
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]!;
      this.enemySkill(e);
      if (this.time >= e.frozenUntil) {
        const next = e.pos + this.speedOf(e) * TICK;
        e.pos = wall !== undefined && e.pos < wall && next >= wall ? wall - 1e-4 : next;
      }
      if (e.pos >= 1) {
        this.enemies.splice(i, 1);
        if (e.type === 'thief') {
          // 小偷：不扣心，偷金币
          const coins = Math.floor(this.coins * STEAL_PCT);
          this.coins -= coins;
          this.events.push({ k: 'skill', id: e.id, skill: 'steal', coins });
          continue;
        }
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

  private enemySkill(e: Enemy) {
    switch (e.type) {
      case 'healer':
        if ((e.skillT -= TICK) <= 0) this.heal(e);
        break;
      case 'runner':
        if ((e.skillT -= TICK) <= 0) {
          e.skillT = DASH_EVERY + DASH_TIME;
          e.dashUntil = this.time + DASH_TIME;
          this.events.push({ k: 'skill', id: e.id, skill: 'dash', time: DASH_TIME });
        }
        break;
      case 'digger': {
        e.skillT -= TICK;
        const mustSurface = e.under && e.pos >= DIG_LIMIT;
        if (e.skillT <= 0 || mustSurface) {
          if (e.under) {
            e.under = false;
            e.skillT = DIG_UP;
            this.events.push({ k: 'burrow', id: e.id, under: false });
          } else if (e.pos < DIG_LIMIT - 0.06) {
            e.under = true;
            e.skillT = DIG_DOWN;
            this.events.push({ k: 'burrow', id: e.id, under: true });
          } else e.skillT = DIG_UP;
        }
        break;
      }
      case 'fogger':
        if ((e.skillT -= TICK) <= 0) {
          e.skillT = FOG_EVERY;
          const targets = this.veilAround(e.pos, FOG_RANGE, FOG_TIME);
          this.events.push({
            k: 'skill',
            id: e.id,
            skill: 'fog',
            pos: e.pos,
            range: FOG_RANGE,
            targets,
            time: FOG_TIME,
          });
        }
        break;
      case 'dholak':
        for (const o of this.enemies)
          if (o !== e && Math.abs(o.pos - e.pos) <= DHOLAK_RANGE)
            this.boost(o, DHOLAK_HASTE, this.time + TICK * 2);
        break;
      case 'boss':
        this.bossSkill(e);
        break;
      default:
        break;
    }
  }

  private veilAround(pos: number, range: number, time: number) {
    const targets: number[] = [];
    for (const o of this.enemies) {
      if (Math.abs(o.pos - pos) > range) continue;
      o.veiledUntil = Math.max(o.veiledUntil, this.time + time);
      targets.push(o.id);
    }
    return targets;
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

  // ───────────── Boss 技能 ─────────────

  private bossSkill(e: Enemy) {
    const k = BOSSES[e.boss!].skill;
    e.skillT -= TICK;
    e.skillT2 -= TICK;
    switch (e.boss!) {
      case 'ret':
        if (e.skillT <= 0) this.roar(e, k.roarEvery!, k.roarStun!);
        if (e.enraged && e.skillT2 <= 0) {
          e.skillT2 = k.summonEvery!;
          this.summonMinions(e, [['swarm', k.summonCount!]]);
        }
        break;
      case 'pathar':
        if (e.skillT <= 0) {
          e.skillT = k.stompEvery!;
          for (const o of this.enemies) this.boost(o, k.stompHaste!, this.time + k.stompTime!);
          this.events.push({
            k: 'skill',
            id: e.id,
            skill: 'stomp',
            amount: k.stompHaste!,
            time: k.stompTime!,
          });
        }
        if (e.enraged && e.skillT2 <= 0) {
          e.skillT2 = k.hardenEvery!;
          e.hardUntil = this.time + k.hardenTime!;
          this.events.push({
            k: 'skill',
            id: e.id,
            skill: 'harden',
            amount: k.hardenCut!,
            time: k.hardenTime!,
          });
        }
        break;
      case 'aandhi':
        if (e.skillT <= 0) this.roar(e, k.roarEvery!, k.roarStun!);
        break;
      case 'kohra':
        if (e.skillT <= 0) {
          e.skillT = k.blinkEvery!;
          this.blink(
            e,
            k.blinkDist!,
            k.fogRange!,
            k.fogTime!,
            e.enraged ? k.decoys! : 0,
            k.decoyHp!,
          );
        }
        break;
      case 'garaj':
        if (e.skillT <= 0) {
          e.skillT = k.thunderEvery!;
          this.thunderWarn(e, k.thunderSlots!, k.thunderWarn!, k.thunderStun!);
        }
        if (e.enraged && e.skillT2 <= 0) {
          e.skillT2 = k.rainEvery!;
          const targets: number[] = [];
          for (const o of this.enemies) {
            if (o.hp >= o.maxHp) continue;
            o.hp = Math.min(o.maxHp, o.hp + o.maxHp * k.rainHeal!);
            targets.push(o.id);
          }
          this.events.push({ k: 'skill', id: e.id, skill: 'rain', targets, amount: k.rainHeal! });
        }
        break;
      case 'ghanghor':
        if (e.phase === 1) {
          if (e.skillT <= 0) this.roar(e, k.roarEvery!, k.roarStun!);
          if (e.skillT2 <= 0) {
            e.skillT2 = k.summonEvery!;
            this.summonMinions(e, [
              ['grunt', k.summonGrunts!],
              ['shield', k.summonShields!],
            ]);
          }
        } else if (e.phase === 2) {
          if (e.skillT <= 0) {
            e.skillT = k.blinkEvery!;
            this.blink(e, k.blinkDist!, k.fogRange!, k.fogTime!, 0, 0);
          }
        } else {
          this.boost(e, k.rush!, this.time + TICK * 2);
          if (e.skillT <= 0) {
            e.skillT = k.thunderEvery!;
            this.thunderWarn(e, k.thunderSlots!, k.thunderWarn!, k.thunderStun!);
          }
        }
        break;
    }
  }

  /** 还没被震晕的武器格子。 */
  private armed() {
    const out: number[] = [];
    for (let i = 0; i < SLOTS; i++)
      if (this.slots[i] && this.slots[i]!.stunUntil <= this.time) out.push(i);
    return out;
  }

  private stun(slot: number, time: number) {
    const tw = this.slots[slot];
    if (!tw) return false;
    tw.stunUntil = Math.max(tw.stunUntil, this.time + time);
    return true;
  }

  private roar(e: Enemy, every: number, stun: number) {
    e.skillT = every;
    const armed = this.armed();
    if (!armed.length) return;
    const slot = this.rng.pick(armed);
    this.stun(slot, stun);
    this.events.push({ k: 'roar', id: e.id, slot });
    this.events.push({ k: 'skill', id: e.id, skill: 'roar', slot, time: stun });
  }

  /** 在 Boss 身后放出一串小怪。 */
  private summonMinions(e: Enemy, groups: [EnemyId, number][], atEntrance = false) {
    if (this.enemies.length >= SUMMON_CAP) return;
    let i = 0;
    for (const [type, count] of groups) {
      const ids: number[] = [];
      for (let c = 0; c < count; c++, i++) {
        const pos = atEntrance ? 0.012 * i : Math.max(0, e.pos - 0.015 * (i + 1));
        ids.push(this.spawn(type, pos, e.hpUnit, e.id).id);
      }
      this.events.push({ k: 'skill', id: e.id, skill: 'summon', type, ids });
    }
  }

  private blink(
    e: Enemy,
    dist: number,
    range: number,
    time: number,
    decoys: number,
    decoyHp: number,
  ) {
    const from = e.pos;
    let to = Math.max(from, Math.min(POS_CAP, from + dist));
    const wall = this.barrier?.pos;
    if (wall !== undefined && from < wall && to >= wall) to = wall - 1e-4;
    e.pos = to;
    const ids: number[] = [];
    const alive = this.enemies.filter((o) => o.type === 'decoy').length;
    for (let i = 0; i < decoys && alive + i < 6; i++) {
      const d = this.spawn(
        'decoy',
        Math.max(0, from - 0.02 * i),
        e.hpUnit,
        e.id,
        e.maxHp * decoyHp,
      );
      ids.push(d.id);
    }
    const targets = this.veilAround(to, range, time);
    const ev: BattleEvent = {
      k: 'skill',
      id: e.id,
      skill: 'blink',
      from,
      to,
      range,
      targets,
      time,
    };
    if (ids.length) ev.ids = ids;
    this.events.push(ev);
  }

  private thunderWarn(e: Enemy, count: number, warn: number, stun: number) {
    const armed = this.armed();
    if (!armed.length) return;
    const slots: number[] = [];
    while (slots.length < count && armed.length)
      slots.push(armed.splice(this.rng.int(armed.length), 1)[0]!);
    this.strikes.push({ id: e.id, slots, at: this.time + warn, stun });
    this.events.push({ k: 'skill', id: e.id, skill: 'thunderWarn', slots, in: warn });
  }

  private tickStrikes() {
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i]!;
      if (this.time < s.at) continue;
      this.strikes.splice(i, 1);
      // Boss 已经被打死：雷不劈了
      if (!this.enemies.some((e) => e.id === s.id)) {
        this.events.push({
          k: 'skill',
          id: s.id,
          skill: 'thunder',
          slots: s.slots,
          hit: [],
          time: s.stun,
          cancelled: true,
        });
        continue;
      }
      // 劈的是格子：武器被拖走就躲开了
      const hit = s.slots.filter((slot) => this.stun(slot, s.stun));
      this.events.push({
        k: 'skill',
        id: s.id,
        skill: 'thunder',
        slots: s.slots,
        hit,
        time: s.stun,
      });
    }
  }

  /** Boss 血量每掉 1/3：掉一个道具；有阶段的 Boss 进下一阶段。 */
  private bossMark(e: Enemy) {
    e.marks++;
    this.addDrop(e.pos, true);
    const def = BOSSES[e.boss!];
    if (!def.phases || e.hp <= 0) return;
    e.phase = e.marks + 1;
    e.skillT = 2;
    this.events.push({ k: 'phase', id: e.id, phase: e.phase });
    if (e.boss === 'aandhi') {
      // 沙暴：震晕武器最多的那一排，入口再冲进来一队 runner
      let row = 0;
      let most = -1;
      for (let r = 0; r < ROWS; r++) {
        let n = 0;
        for (let c = 0; c < COLS; c++) if (this.slots[r * COLS + c]) n++;
        if (n > most) {
          most = n;
          row = r;
        }
      }
      const slots = Array.from({ length: COLS }, (_, c) => row * COLS + c);
      const hit = slots.filter((s) => this.stun(s, def.skill.stormStun!));
      this.events.push({
        k: 'skill',
        id: e.id,
        skill: 'sandstorm',
        row,
        slots,
        hit,
        time: def.skill.stormStun!,
      });
      this.summonMinions(e, [['runner', def.skill.stormRunners!]], true);
    }
  }

  // ───────────── 武器开火 ─────────────

  /** 按离城门远近排好的、打得到的敌人（最靠前的在最前；地下的不算）。 */
  private front(): Enemy[] {
    return this.enemies.filter((e) => !e.under).sort((a, b) => b.pos - a.pos || a.id - b.id);
  }

  /** 这种武器能选中的目标。 */
  private targetsFor(type: WeaponId, front: Enemy[]): Enemy[] {
    switch (type) {
      case 'archer':
      case 'frost':
        return front.filter((e) => !this.veiled(e));
      case 'cannon':
        return front.filter((e) => !this.veiled(e) && !ENEMY[e.type].flying);
      case 'venom':
        return front.filter((e) => !ENEMY[e.type].flying);
      default:
        return front;
    }
  }

  private fireTowers() {
    let front: Enemy[] | null = null;
    for (let s = 0; s < SLOTS; s++) {
      const tw = this.slots[s];
      if (!tw || this.time < tw.stunUntil || this.isNetted(s)) continue;
      if (tw.cd > 0) tw.cd -= TICK * this.rateOf(s);
      if (tw.cd > 0) continue;
      if (!this.enemies.length) {
        tw.cd = 0;
        continue;
      }
      // 这一格里前面的武器可能刚打死了几个 / 放出了新的
      if (!front || front.some((e) => e.hp <= 0)) front = this.front();
      const list = this.targetsFor(tw.type, front);
      if (!list.length) {
        tw.cd = 0;
        continue;
      }
      const form = FORMS[tw.type][tw.level - 1]!;
      tw.cd += form.interval;
      tw.fired++;
      this.fire(s, tw, list, front);
    }
  }

  /** list = 这件武器能选中的目标，all = 所有打得到的敌人（溅射用）。 */
  private fire(slot: number, tw: Tower, list: Enemy[], all: Enemy[]) {
    const form = FORMS[tw.type][tw.level - 1]!;
    const dmg = form.dmg * this.mult[WEAPONS.indexOf(tw.type)]!;
    const targets: number[] = [];
    let splash: number | undefined;
    switch (tw.type) {
      case 'archer': {
        for (let i = 0; i < form.shots; i++) {
          const idx = i % list.length;
          const e = list[idx]!;
          targets.push(e.id);
          this.hit(e, dmg, true, 'archer');
          const behind = list[idx + 1];
          if (form.pierce && behind) this.hit(behind, dmg * form.pierce, true, 'archer');
        }
        break;
      }
      case 'cannon': {
        splash = form.splash;
        for (let i = 0; i < form.shots; i++) {
          // 第一发打最前面的，第二发打血最多的
          let aim = list[0]!;
          if (i > 0) for (const e of list) if (e.hp > aim.hp) aim = e;
          targets.push(aim.id);
          const at = aim.pos;
          for (const e of all) {
            if (ENEMY[e.type].flying || Math.abs(e.pos - at) > form.splash) continue;
            // 直接命中的那一发会被盾挡，溅到旁边的不会
            const landed = this.hit(e, dmg, e === aim);
            if (landed && form.burn) this.addDot(e, `b${slot}`, dmg * form.burn, BURN_TIME, 0);
          }
        }
        break;
      }
      case 'frost': {
        // 先挑还没被减速的
        const fresh = list.filter((e) => this.time >= e.slowUntil);
        const order = [...fresh, ...list.filter((e) => this.time < e.slowUntil)];
        const freeze = form.freezeEvery > 0 && tw.fired % form.freezeEvery === 0;
        for (let i = 0; i < Math.min(form.shots, order.length); i++) {
          const e = order[i]!;
          targets.push(e.id);
          if (e.hp <= 0) continue;
          // 冰片被盾挡下就什么效果都没有
          if (this.blocked(e)) continue;
          this.chillOne(e, form.slow, freeze ? FREEZE_TIME : 0);
          this.hit(e, dmg);
        }
        break;
      }
      case 'bolt': {
        let d = dmg;
        for (let i = 0; i < Math.min(form.chain, list.length); i++) {
          targets.push(list[i]!.id);
          this.hit(list[i]!, d);
          d *= form.falloff;
        }
        break;
      }
      case 'venom': {
        const key = `v${slot}`;
        const order = [...list].sort((a, b) => {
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
        for (const e of list) {
          targets.push(e.id);
          this.hit(e, dmg);
        }
        break;
      }
    }
    this.events.push({ k: 'shot', slot, type: tw.type, level: tw.level, targets, splash });
  }

  /** 减速 + 冰冻一个敌人：Boss / brute 减半，飞行怪不吃冰冻。 */
  private chillOne(e: Enemy, slow: number, freeze: number) {
    const tough = e.type === 'boss' || e.type === 'brute' ? TOUGH_CC : 1;
    if (slow) {
      e.slow = Math.max(this.time < e.slowUntil ? e.slow : 0, slow * tough);
      e.slowUntil = Math.max(e.slowUntil, this.time + SLOW_TIME);
    }
    if (freeze && !ENEMY[e.type].flying)
      e.frozenUntil = Math.max(e.frozenUntil, this.time + freeze * tough);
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

  /** 盾挡一下：有盾就消耗一层并返回 true。 */
  private blocked(e: Enemy) {
    if (e.guard <= 0) return false;
    e.guard--;
    this.events.push({ k: 'block', id: e.id });
    if (e.guard === 0) this.events.push({ k: 'guardBreak', id: e.id });
    return true;
  }

  /**
   * 直接命中：吃护甲（至少受 25%），吃易伤。direct = 单体直射（会被盾挡下）。
   * 返回有没有打到（被盾挡下 / 已经死了 / 在地下 = false）。
   */
  private hit(e: Enemy, raw: number, direct = false, from?: WeaponId) {
    if (e.hp <= 0 || e.under) return false;
    if (direct && this.blocked(e)) return false;
    let dmg = Math.max(raw * MIN_DAMAGE, raw - e.armor);
    if (from === 'archer' && ENEMY[e.type].flying) dmg *= KITE_ARCHER;
    if (this.time < e.vulnUntil) dmg *= 1 + e.vuln;
    this.damage(e, dmg);
    return true;
  }

  /** 扣血：Boss 石化时减伤；过血量线触发阶段和掉落；死了结算。 */
  private damage(e: Enemy, dmg: number) {
    if (e.hp <= 0) return;
    if (this.time < e.hardUntil) dmg *= 1 - (BOSSES[e.boss ?? 'pathar'].skill.hardenCut ?? 0.7);
    e.hp -= dmg;
    if (e.boss) while (e.marks < 2 && e.hp <= e.maxHp * (1 - (e.marks + 1) / 3)) this.bossMark(e);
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
      this.damage(e, dps * TICK * (this.time < e.vulnUntil ? 1 + e.vuln : 1));
    }
  }

  private kill(e: Enemy) {
    const at = this.enemies.indexOf(e);
    if (at < 0) return;
    this.enemies.splice(at, 1);
    e.hp = 0;
    const def = ENEMY[e.type];
    const coin = def.coin * (this.time < this.magnetUntil ? DROP_FX.magnetMult : 1);
    this.coins += coin;
    this.kills++;
    this.events.push({ k: 'die', id: e.id, type: e.type, pos: e.pos, coin });
    // 毒传染：把最强的一层毒传给最近的几个（飞行的、地下的传不到）
    let carry: Dot | null = null;
    for (const d of e.dots)
      if (d.spread && d.until > this.time && (!carry || d.dps > carry.dps)) carry = d;
    if (carry) {
      const near = this.enemies
        .filter((o) => !o.under && !ENEMY[o.type].flying)
        .sort((a, b) => Math.abs(a.pos - e.pos) - Math.abs(b.pos - e.pos) || a.id - b.id);
      for (let i = 0; i < Math.min(carry.spread, near.length); i++) {
        // 传出去的毒不再继续传，免得无限连锁
        this.addDot(near[i]!, carry.key, carry.dps, carry.until - this.time, 0);
      }
    }
    if (e.type === 'splitter') {
      for (let i = 0; i < SPLIT_INTO; i++)
        this.spawn('swarm', Math.max(0, e.pos - SPLIT_BACK - 0.012 * i), e.hpUnit, e.id);
    } else if (e.type === 'bomber') {
      const armed = this.armed();
      if (armed.length) {
        const slot = this.rng.pick(armed);
        this.stun(slot, BOMB_STUN);
        this.events.push({
          k: 'skill',
          id: e.id,
          skill: 'bomb',
          slot,
          time: BOMB_STUN,
          pos: e.pos,
        });
      }
    }
    // 掉落：Boss 必掉，小怪按保底概率
    if (e.type === 'boss') this.addDrop(e.pos, true);
    else {
      const weight = DROP_WEIGHT[e.type] ?? 1;
      if (weight > 0 && this.dropPool.length) {
        const r = this.rng.next();
        if (this.drops.length < DROP_MAX && this.meter.roll(r, weight)) this.addDrop(e.pos, false);
      }
    }
  }

  // ───────────── 掉落道具 ─────────────

  private addDrop(pos: number, force: boolean) {
    const pool = this.dropPool;
    if (!pool.length) return;
    if (this.drops.length >= DROP_MAX) {
      if (!force) return;
      // Boss 的掉落一定要出：最老的那个先收进道具包
      this.pickUp(this.drops.shift()!);
    }
    const d: Drop = {
      id: this.nextFxId++,
      type: pool[this.rng.weighted(pool.map((t) => DROP_PICK[t] ?? 1))]!,
      pos: Math.max(0, Math.min(1, pos)),
      born: this.time,
      until: this.time + DROP_LIFE,
    };
    this.drops.push(d);
    this.events.push({ k: 'drop', id: d.id, type: d.type, pos: d.pos });
  }

  private tickDrops() {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!;
      if (this.time < d.until) continue;
      this.drops.splice(i, 1);
      this.pickUp(d);
    }
  }

  private pouch() {
    const amount = Math.round(this.summonPrice * DROP_FX.pouchMult(this.band));
    this.coins += amount;
    return amount;
  }

  private useDrop(d: Pick<Drop, 'id' | 'type' | 'pos'>) {
    const band = this.band;
    const ev: BattleEvent = { k: 'use', id: d.id, type: d.type };
    const front = this.front();
    switch (d.type) {
      case 'pouch':
        ev.amount = this.pouch();
        break;
      case 'josh':
        this.joshHaste = DROP_FX.joshHaste(band);
        this.joshUntil = this.time + DROP_FX.joshTime;
        ev.amount = this.joshHaste;
        ev.time = DROP_FX.joshTime;
        break;
      case 'chill': {
        const time = DROP_FX.chillTime(band);
        ev.targets = [];
        for (const e of front) {
          // 飞行怪冻不住，改成强减速
          if (ENEMY[e.type].flying) this.chillOne(e, DROP_FX.chillSlow, 0);
          else this.chillOne(e, 0, time);
          ev.targets.push(e.id);
        }
        ev.time = time;
        break;
      }
      case 'patakha': {
        const at = front[0]?.pos ?? d.pos;
        const amount = this.hpUnit * DROP_FX.patakhaDmg(band);
        ev.pos = at;
        ev.radius = DROP_FX.patakhaRadius;
        ev.amount = amount;
        ev.targets = [];
        for (const e of front) {
          if (Math.abs(e.pos - at) > DROP_FX.patakhaRadius) continue;
          ev.targets.push(e.id);
          this.hit(e, amount);
        }
        break;
      }
      case 'bijli': {
        const amount = this.hpUnit * DROP_FX.bijliDmg(band);
        ev.amount = amount;
        ev.targets = [];
        for (const e of front.slice(0, DROP_FX.bijliChain)) {
          ev.targets.push(e.id);
          this.hit(e, amount);
        }
        break;
      }
      case 'dawa':
        if (this.hearts < HEARTS) {
          this.hearts++;
          ev.amount = 1;
          ev.hearts = this.hearts;
        } else ev.coins = this.pouch();
        break;
      case 'bori': {
        const lead = this.enemies.reduce((m, e) => Math.max(m, e.pos), -1);
        const pos = Math.min(POS_CAP, (lead >= 0 ? lead : d.pos) + DROP_FX.boriAhead);
        this.barrier = { pos, until: this.time + DROP_FX.boriTime };
        ev.pos = pos;
        ev.time = DROP_FX.boriTime;
        break;
      }
      case 'magnet':
        this.magnetUntil = this.time + DROP_FX.magnetTime;
        ev.amount = DROP_FX.magnetMult;
        ev.time = DROP_FX.magnetTime;
        break;
      case 'scroll': {
        const can: number[] = [];
        for (let i = 0; i < SLOTS; i++)
          if (this.slots[i] && this.slots[i]!.level < MAX_LEVEL) can.push(i);
        if (can.length) {
          const slot = this.rng.pick(can);
          const tw = this.slots[slot]!;
          tw.level++;
          this.refreshHaste();
          ev.slot = slot;
          ev.level = tw.level;
        } else ev.coins = this.pouch();
        break;
      }
    }
    this.events.push(ev);
  }

  // ───────────── 陷阱 ─────────────

  private tickTraps() {
    // 到点的：预警 → 生效，生效 → 结束
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const t = this.traps[i]!;
      if (this.time < t.until) continue;
      if (t.state === 'warn' && t.kind === 'storm') {
        t.state = 'on';
        t.until = this.time + TRAP_FX.stormTime;
        this.events.push({
          k: 'trap',
          id: t.id,
          kind: t.kind,
          row: t.row,
          slots: t.slots,
          time: TRAP_FX.stormTime,
        });
        continue;
      }
      this.traps.splice(i, 1);
      if (t.state === 'warn') {
        // bolt：劈的是格子，武器拖走了就没事
        const hit = this.stun(t.slot!, TRAP_FX.boltStun);
        this.events.push({
          k: 'trap',
          id: t.id,
          kind: t.kind,
          slot: t.slot,
          hit,
          stun: TRAP_FX.boltStun,
        });
      }
      this.events.push({ k: 'trapEnd', id: t.id, kind: t.kind });
    }
    // 出新的：只在这一波有敌人的时候计时
    const pool = this.trapPool;
    if (!pool.length || this.waveTime < 0) return;
    if (this.spawnIdx >= this.wave.spawns.length && !this.enemies.length) return;
    // 第 1 关、每段第一关的第一波不出，让玩家先看清
    // 新手期（前 TRAP_INTRO 关）每关第一波都不出：开局只有三四件武器，被网住一件就守不住
    if (
      !this.endless &&
      this.waveIndex === 0 &&
      (this.stage.n % 10 === 1 || this.stage.n <= TRAP_INTRO)
    )
      return;
    this.trapT -= TICK;
    if (this.trapT > 0) return;
    this.trapT = this.rng.range(TRAP_EVERY - TRAP_JITTER, TRAP_EVERY + TRAP_JITTER);
    if (this.traps.length >= TRAP_MAX) return;
    this.addTrap(this.rng.pick(pool));
  }

  private addTrap(kind: TrapKind) {
    const id = this.nextFxId++;
    const base = { id, kind, born: this.time, taps: 0 };
    const withTower: number[] = [];
    for (let i = 0; i < SLOTS; i++) if (this.slots[i] && !this.isNetted(i)) withTower.push(i);
    switch (kind) {
      case 'net': {
        if (!withTower.length) return;
        const slot = this.rng.pick(withTower);
        this.traps.push({
          ...base,
          state: 'on',
          until: this.time + TRAP_FX.netTime,
          slot,
          taps: TRAP_FX.netTaps,
        });
        this.events.push({
          k: 'trap',
          id,
          kind,
          slot,
          taps: TRAP_FX.netTaps,
          time: TRAP_FX.netTime,
        });
        break;
      }
      case 'rock': {
        const empty = this.emptySlots;
        if (!empty.length) {
          // 没有空位：砸到一件武器上，震晕一下就完
          if (!withTower.length) return;
          const slot = this.rng.pick(withTower);
          this.stun(slot, TRAP_FX.rockStun);
          this.events.push({ k: 'trap', id, kind, slot, taps: 0, stun: TRAP_FX.rockStun });
          this.events.push({ k: 'trapEnd', id, kind });
          return;
        }
        const slot = this.rng.pick(empty);
        this.traps.push({
          ...base,
          state: 'on',
          until: this.time + TRAP_FX.rockTime,
          slot,
          taps: TRAP_FX.rockTaps,
        });
        this.events.push({
          k: 'trap',
          id,
          kind,
          slot,
          taps: TRAP_FX.rockTaps,
          time: TRAP_FX.rockTime,
        });
        break;
      }
      case 'storm': {
        // 挑一排有武器的
        const rows: number[] = [];
        for (let r = 0; r < ROWS; r++)
          if (withTower.some((s) => Math.floor(s / COLS) === r)) rows.push(r);
        if (!rows.length) return;
        const row = this.rng.pick(rows);
        const slots = Array.from({ length: COLS }, (_, c) => row * COLS + c);
        this.traps.push({
          ...base,
          state: 'warn',
          until: this.time + TRAP_FX.stormWarn,
          row,
          slots,
        });
        this.events.push({ k: 'trapWarn', id, kind, in: TRAP_FX.stormWarn, row, slots });
        break;
      }
      case 'bolt': {
        if (!withTower.length) return;
        const slot = this.rng.pick(withTower);
        this.traps.push({ ...base, state: 'warn', until: this.time + TRAP_FX.boltWarn, slot });
        this.events.push({ k: 'trapWarn', id, kind, in: TRAP_FX.boltWarn, slot });
        break;
      }
      case 'fog':
      case 'mud': {
        const len = kind === 'fog' ? TRAP_FX.fogLen : TRAP_FX.mudLen;
        const time = kind === 'fog' ? TRAP_FX.fogTime : TRAP_FX.mudTime;
        const a = this.rng.range(0.15, 0.65);
        const b = a + len;
        this.traps.push({ ...base, state: 'on', until: this.time + time, a, b });
        this.events.push({ k: 'trap', id, kind, a, b, time });
        break;
      }
    }
  }

  // ───────────── 波次 ─────────────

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

const ROAR_FALLBACK = 7;

export { COLS, ROWS };
