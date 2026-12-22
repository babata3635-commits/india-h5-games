/**
 * 资源与节奏（纯逻辑）：体力、经验等级、升级礼包、金币价格、每日登录、每日小任务。
 * 时间都由调用方传入（nowMs / 日期字符串 YYYY-MM-DD），这里不读系统时钟。
 */
import { makeRng } from '../../../_kit/src/td';

// ───────── 体力 ─────────

export const ENERGY_MAX = 100;
/** 每多少毫秒回 1 点 */
export const ENERGY_REGEN_MS = 2 * 60 * 1000;
/** 道具 / 礼物可以把体力顶过上限，最多到这个数 */
export const ENERGY_HARD_CAP = 999;
/** Sun 道具 extra_moves 给多少体力 */
export const ENERGY_BOTTLE = 100;

export interface EnergyState {
  energy: number;
  /** 上一次结算回复的时间点 */
  energyAt: number;
}

/**
 * 按 nowMs 结算自然回复（含离线）：没到上限才回，回到上限为止；超过上限的（道具给的）不动。
 * 返回这次回了多少。时钟被往回拨时不回也不罚。
 */
export function settleEnergy(s: EnergyState, nowMs: number): number {
  if (!Number.isFinite(nowMs)) return 0;
  if (nowMs < s.energyAt) {
    s.energyAt = nowMs;
    return 0;
  }
  if (s.energy >= ENERGY_MAX) {
    s.energyAt = nowMs;
    return 0;
  }
  const ticks = Math.floor((nowMs - s.energyAt) / ENERGY_REGEN_MS);
  if (ticks <= 0) return 0;
  const gain = Math.min(ticks, ENERGY_MAX - s.energy);
  s.energy += gain;
  s.energyAt = s.energy >= ENERGY_MAX ? nowMs : s.energyAt + ticks * ENERGY_REGEN_MS;
  return gain;
}

/** 还要多少毫秒回下一点（满了返回 0） */
export function nextEnergyIn(s: EnergyState, nowMs: number): number {
  if (s.energy >= ENERGY_MAX) return 0;
  return Math.max(0, Math.min(ENERGY_REGEN_MS, s.energyAt + ENERGY_REGEN_MS - nowMs));
}

/** 加体力（礼物 / 道具）：可以超过上限，封顶 ENERGY_HARD_CAP。返回实际加了多少。 */
export function addEnergy(s: EnergyState, n: number): number {
  const next = Math.max(0, Math.min(ENERGY_HARD_CAP, s.energy + n));
  const d = next - s.energy;
  s.energy = next;
  return d;
}

// ───────── 经验 / 等级 ─────────

/**
 * 从 level 升到 level+1 要多少经验（下标 = level-1）。经验 ≈ 订单价值 ≈ 花掉的体力 ×1.3–2。
 * 前三级很快（新手连升、体力回满，第一次打开能玩 20 分钟）；之后一级要的经验明显多于
 * 一管体力能挣的，否则“升级回满”会无限续杯。
 */
export const XP_TABLE = [20, 50, 100, 180, 270, 360, 450, 520, 580, 640];
/** 表之后每级再加这么多，封顶 XP_NEED_MAX（后期大约一天升一级） */
export const XP_STEP = 20;
export const XP_NEED_MAX = 900;
export function xpNeed(level: number): number {
  const l = Math.max(1, Math.floor(level));
  const last = XP_TABLE[XP_TABLE.length - 1]!;
  return XP_TABLE[l - 1] ?? Math.min(XP_NEED_MAX, last + XP_STEP * (l - XP_TABLE.length));
}

export type ToolId = 'wand' | 'scissors' | 'clock';
export const TOOLS: ToolId[] = ['wand', 'scissors', 'clock'];
/** 道具图标帧 */
export const toolFrame = (tool: ToolId) => `tool_${tool}`;

/** 礼包内容：体力、金币、工具、落到棋盘上的体力物品（bolt 级数，0 = 没有） */
export interface Gift {
  coins?: number;
  energy?: number;
  wand?: number;
  scissors?: number;
  clock?: number;
  /** 一件体力物品（级数） */
  bolt?: number;
  /** 体力回满（升级时） */
  refill?: boolean;
}

/** 升到 level 级的礼包：体力回满 + 金币；隔几级给工具 / 体力物品 */
export function levelGift(level: number): Gift {
  const g: Gift = { refill: true, coins: 20 + 5 * level };
  if (level % 2 === 0) g.bolt = level >= 10 ? 2 : 1;
  if (level % 3 === 0) g.wand = 1;
  if (level % 4 === 0) g.clock = 1;
  if (level % 5 === 0) g.scissors = 1;
  return g;
}

// ───────── 金币价格 ─────────

/** 布袋开局几格、最多几格、第 n 次扩容的价格 */
export const BAG_START = 4;
export const BAG_MAX = 12;
export const BAG_PRICE_BASE = 100;
export const BAG_PRICE_MULT = 1.6;
/** 现在容量 cap，再扩一格要多少金币（满了返回 Infinity） */
export const bagSlotPrice = (cap: number) =>
  cap >= BAG_MAX
    ? Infinity
    : Math.round((BAG_PRICE_BASE * BAG_PRICE_MULT ** Math.max(0, cap - BAG_START)) / 10) * 10;

/** 金币能买的工具（魔法棒只走 Sun / 礼包） */
export const TOOL_PRICE: Record<'scissors' | 'clock', number> = { scissors: 150, clock: 80 };

// ───────── 每日登录（7 天循环） ─────────

export const DAILY_GIFTS: Gift[] = [
  { energy: 20 },
  { coins: 60 },
  { scissors: 1 },
  { energy: 40 },
  { clock: 1, coins: 40 },
  { coins: 150 },
  { wand: 1, energy: 50 },
];

export interface DailyState {
  /** 上次领的日期（YYYY-MM-DD），没领过 = '' */
  lastDay: string;
  /** 一共领过几次（第几天的礼物 = count % 7） */
  count: number;
}

export const isDay = (x: unknown): x is string =>
  typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);
export const canClaimDaily = (d: DailyState, day: string) => isDay(day) && d.lastDay !== day;
/** 今天（或下次）能领的是 7 天里的第几个（0–6） */
export const dailyIndex = (d: DailyState) => d.count % DAILY_GIFTS.length;
/** 领今天的登录礼物；已领返回 null */
export function claimDaily(d: DailyState, day: string): Gift | null {
  if (!canClaimDaily(d, day)) return null;
  const gift = DAILY_GIFTS[dailyIndex(d)]!;
  d.lastDay = day;
  d.count++;
  return gift;
}

// ───────── 每日小任务 ─────────

/** 小任务种类：点生成器 / 合成 / 交订单 / 装修 / 点开资源物品 / 合出 4 级以上 */
export type QuestKind = 'tap' | 'merge' | 'deliver' | 'decor' | 'collect' | 'craft';
export interface QuestDef {
  kind: QuestKind;
  target: number;
  reward: Gift;
  /** 文本 key：`quest.<kind>`，目标数作参数 */
  textKey: string;
}
/** 任务池：每天按日期抽 3 个不同种类 */
const QUEST_POOL: Array<{ kind: QuestKind; targets: number[]; reward: (i: number) => Gift }> = [
  { kind: 'tap', targets: [60, 90, 120], reward: (i) => ({ coins: 30 + 15 * i }) },
  { kind: 'merge', targets: [40, 60, 80], reward: (i) => ({ coins: 30 + 15 * i }) },
  { kind: 'deliver', targets: [4, 6, 8], reward: (i) => ({ energy: 10 + 5 * i }) },
  { kind: 'decor', targets: [1, 2], reward: (i) => ({ energy: 15 + 10 * i }) },
  { kind: 'collect', targets: [2, 3], reward: (i) => ({ coins: 40 + 20 * i }) },
  { kind: 'craft', targets: [3, 5], reward: (i) => ({ energy: 10 + 10 * i }) },
];
export const QUESTS_PER_DAY = 3;
/** 三个都做完的额外奖励 */
export const QUEST_ALL_BONUS: Gift = { scissors: 1, energy: 10 };

/** 日期字符串 → 种子（FNV-1a） */
export function daySeed(day: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < day.length; i++) {
    h ^= day.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 某一天的 3 个小任务（同一天所有人一样） */
export function dailyQuests(day: string): QuestDef[] {
  const rng = makeRng(daySeed(day));
  const pool = QUEST_POOL.slice();
  const out: QuestDef[] = [];
  while (out.length < QUESTS_PER_DAY && pool.length) {
    const p = pool.splice(rng.int(pool.length), 1)[0]!;
    const i = rng.int(p.targets.length);
    out.push({
      kind: p.kind,
      target: p.targets[i]!,
      reward: p.reward(i),
      textKey: `quest.${p.kind}`,
    });
  }
  return out;
}

export interface QuestState {
  /** 这组任务是哪一天的 */
  day: string;
  progress: number[];
  claimed: boolean[];
  /** 全做完的额外奖励领了没 */
  bonus: boolean;
}

export const newQuests = (day: string): QuestState => ({
  day,
  progress: new Array<number>(QUESTS_PER_DAY).fill(0),
  claimed: new Array<boolean>(QUESTS_PER_DAY).fill(false),
  bonus: false,
});

/** 给某类任务加进度。返回哪些任务的进度变了。 */
export function questTick(q: QuestState, kind: QuestKind, n = 1): number[] {
  if (!isDay(q.day)) return [];
  const defs = dailyQuests(q.day);
  const changed: number[] = [];
  defs.forEach((d, i) => {
    if (d.kind !== kind || (q.progress[i] ?? 0) >= d.target) return;
    q.progress[i] = Math.min(d.target, (q.progress[i] ?? 0) + n);
    changed.push(i);
  });
  return changed;
}
