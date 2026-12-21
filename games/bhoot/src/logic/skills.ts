/**
 * Bhoot Bhagao 的技能卡：定义、每级数值、进化条件、出卡权重。纯数据 + 纯函数，不依赖 World。
 *
 * 一局里每次升级从这里抽 3 张卡。主动类（流派 4 + 弹道形态 4 + 伙伴/装置 4）最多同时持有
 * ACTIVE_SLOTS 种，被动类不限。每张卡最多 MAX_LV 级；进化卡是一次性的金卡，不占格子。
 * 图标帧名 `sk_<id>`，文案键 `bhoot.sk.<id>`（名字）/ `bhoot.sk.<id>.d`（描述，渲染层自己定）。
 */
import type { Rng } from '../../../_kit/src/td';

export type SkillId =
  | 'agni'
  | 'kulfi'
  | 'bijli'
  | 'lahsun'
  | 'rai'
  | 'donali'
  | 'nimbu'
  | 'tappa'
  | 'tez'
  | 'mirchi'
  | 'teekha'
  | 'jugnu'
  | 'patang'
  | 'namak'
  | 'dhol'
  | 'deewar'
  | 'lepa'
  | 'chai';
export type EvoId = 'anaar' | 'toofan' | 'jhund' | 'baazi' | 'nagada';
export type CardId = SkillId | EvoId;
export type Rarity = 'common' | 'rare' | 'epic' | 'evo';
/** 构筑标签：同标签的卡持有越多，同标签的其他卡越容易出。 */
export type Tag = 'fire' | 'storm' | 'swarm' | 'sky' | 'guard' | 'shot' | 'stat';

export const MAX_LV = 5;
export const ACTIVE_SLOTS = 6;

export interface SkillDef {
  id: SkillId;
  name: string;
  rarity: Exclude<Rarity, 'evo'>;
  /** 主动类占格子。 */
  active: boolean;
  /** 最高等级；0 = 可以无限拿（chai）。 */
  max: number;
  tags: Tag[];
  desc: string;
}

const def = (
  id: SkillId,
  name: string,
  rarity: SkillDef['rarity'],
  active: boolean,
  tags: Tag[],
  desc: string,
  max = MAX_LV,
): SkillDef => ({ id, name, rarity, active, max, tags, desc });

export const SKILLS: Record<SkillId, SkillDef> = {
  agni: def('agni', 'Agni', 'rare', true, ['fire'], '命中点燃，持续伤害；5 级：燃烧的鬼死时小爆炸'),
  kulfi: def(
    'kulfi',
    'Kulfi',
    'rare',
    true,
    ['storm'],
    '命中减速（带小范围），被减速的鬼更怕打；5 级：一定概率冻住 1.5 秒',
  ),
  bijli: def('bijli', 'Bijli', 'rare', true, ['storm'], '命中有几率放连锁闪电'),
  lahsun: def('lahsun', 'Lahsun', 'rare', true, ['swarm'], '命中留一团蒜味毒雾，叠层持续伤害'),
  rai: def('rai', 'Rai Split', 'rare', true, ['fire', 'shot'], '命中后分裂成几颗小弹'),
  donali: def('donali', 'Do-Nali', 'rare', true, ['sky', 'shot'], '每级多一发（扇形）'),
  nimbu: def('nimbu', 'Nimbu Teer', 'common', true, ['shot'], '每级多穿透一只，伤害小幅提升'),
  tappa: def('tappa', 'Tappa', 'rare', true, ['shot'], '碰到屏幕边或打中后弹向另一只鬼'),
  tez: def('tez', 'Tez Haath', 'common', false, ['stat'], '射速 +'),
  mirchi: def('mirchi', 'Mirchi Power', 'common', false, ['stat'], '伤害 +'),
  teekha: def('teekha', 'Teekha', 'rare', false, ['stat'], '暴击率 / 暴击伤害'),
  jugnu: def('jugnu', 'Jugnu', 'epic', true, ['swarm'], '萤火虫绕着炮车转，撞到鬼造成伤害'),
  patang: def('patang', 'Patang', 'epic', true, ['sky'], '风筝定时往鬼堆扔小鞭炮'),
  namak: def(
    'namak',
    'Namak Rekha',
    'rare',
    true,
    ['guard'],
    '墙根一条盐线：踩上去（包括贴墙啃的）持续掉血 + 减速',
  ),
  dhol: def('dhol', 'Dhol', 'epic', true, ['guard'], '每几秒一圈冲击波，把靠墙的鬼推回去'),
  deewar: def('deewar', 'Deewar', 'common', false, ['guard'], '墙最大血 + 立即回血'),
  lepa: def('lepa', 'Lepa', 'common', false, ['guard'], '墙自动回血'),
  chai: def('chai', 'Chai Break', 'common', false, [], '墙立即回血（可重复拿）', 0),
};
export const SKILL_IDS = Object.keys(SKILLS) as SkillId[];

export interface EvoDef {
  id: EvoId;
  name: string;
  /** 需要满级的那张。 */
  a: SkillId;
  /** 需要至少 1 级的那张。 */
  b: SkillId;
  desc: string;
}
export const EVOS: Record<EvoId, EvoDef> = {
  anaar: {
    id: 'anaar',
    name: 'Anaar',
    a: 'agni',
    b: 'rai',
    desc: '火花喷泉：分裂弹 +2 且全带火，燃烧爆炸范围更大、更疼',
  },
  toofan: {
    id: 'toofan',
    name: 'Toofan',
    a: 'kulfi',
    b: 'bijli',
    desc: '冻结概率翻倍；冻住的鬼被闪电打中会碎裂溅射',
  },
  jhund: {
    id: 'jhund',
    name: 'Jugnu Jhund',
    a: 'jugnu',
    b: 'lahsun',
    desc: '萤火虫数量翻倍，撞到的鬼中毒',
  },
  baazi: { id: 'baazi', name: 'Patang Baazi', a: 'patang', b: 'donali', desc: '三只风筝' },
  nagada: {
    id: 'nagada',
    name: 'Dhol Nagada',
    a: 'dhol',
    b: 'namak',
    desc: '冲击波带盐：击退之外还造成伤害并减速',
  },
};
export const EVO_IDS = Object.keys(EVOS) as EvoId[];
export const CARD_IDS: CardId[] = [...SKILL_IDS, ...EVO_IDS];

/** 每级数值（下标 = 等级 - 1）。伤害类的百分比都是相对“炮的单发基础伤害”（不含暴击、多管折算）。 */
export const NUM = {
  /** 伤害加成（加算）。 */
  mirchi: [0.2, 0.4, 0.6, 0.8, 1.05],
  /** 射速加成。 */
  tez: [0.14, 0.28, 0.42, 0.56, 0.75],
  critChance: [0.15, 0.25, 0.35, 0.45, 0.55],
  critMult: [1.8, 2.0, 2.2, 2.4, 2.8],
  /** 多管：n 级 = 1 + n 发，这是整轮齐射的总伤害倍率（平摊到每一发）。 */
  donaliTotal: [1.4, 1.75, 2.1, 2.4, 2.75],
  /** 多管相邻两发的夹角（度）。 */
  donaliGap: 6,
  /** 穿透：每级 +1 穿透，另外伤害加成（乘算）。 */
  nimbuDmg: [0.06, 0.12, 0.18, 0.24, 0.32],
  /** 弹射次数 / 找下一只的距离 / 每次弹射后的伤害系数。 */
  tappaN: [1, 1, 2, 2, 2],
  tappaRange: [200, 230, 260, 290, 330],
  tappaKeep: [0.5, 0.65, 0.6, 0.7, 0.8],
  /** 分裂：小弹数量 / 每颗小弹伤害。 */
  raiN: [2, 2, 3, 3, 4],
  raiDmg: [0.3, 0.4, 0.4, 0.5, 0.55],
  /** 火：每秒伤害，持续 burnSec；满级死亡爆炸。 */
  burnDps: [0.3, 0.42, 0.54, 0.68, 0.85],
  burnSec: 3,
  burnBlastR: 90,
  burnBlastDmg: 1.2,
  /** 进化 Anaar：爆炸半径 / 伤害、额外小弹。 */
  anaarBlastR: 150,
  anaarBlastDmg: 1.8,
  anaarSeeds: 2,
  /** 冰：减速比例，持续 chillSec；命中点周围 chillR 内的鬼一起减速；被减速的鬼受到的伤害 +frost；满级冻结概率。 */
  chill: [0.2, 0.27, 0.34, 0.4, 0.46],
  chillR: [60, 70, 80, 90, 105],
  frost: [0.06, 0.09, 0.12, 0.15, 0.2],
  chillSec: 2,
  freezeChance: 0.12,
  freezeSec: 1.5,
  /** 雷：触发概率 / 跳几只 / 每跳伤害 / 跳跃距离。 */
  boltChance: [0.18, 0.22, 0.26, 0.3, 0.36],
  boltJumps: [2, 3, 3, 4, 5],
  boltDmg: [0.6, 0.7, 0.8, 0.9, 1.05],
  boltRange: 210,
  /** 进化 Toofan：碎裂溅射。 */
  shatterR: 115,
  shatterDmg: 3,
  /** 蒜：毒雾半径 / 层数上限 / 每层每秒伤害；雾持续 cloudSec，每 cloudTick 秒给雾里的鬼叠一层。 */
  cloudR: [58, 64, 70, 76, 86],
  poisonMax: [3, 4, 5, 6, 8],
  poisonDps: [0.09, 0.1, 0.11, 0.12, 0.14],
  cloudSec: 2.6,
  cloudTick: 0.5,
  poisonSec: 3,
  /** 萤火虫环：数量 / 每次撞击伤害。 */
  jugnuN: [2, 3, 3, 4, 5],
  jugnuDmg: [1.0, 1.3, 1.6, 1.9, 2.4],
  /** 风筝：扔鞭炮间隔（秒）/ 爆炸伤害 / 半径。 */
  patangEvery: [3.2, 2.9, 2.6, 2.3, 2.0],
  patangDmg: [1.6, 2.0, 2.4, 2.8, 3.4],
  patangR: 100,
  /** 盐线：带宽 / 每秒伤害 / 减速。 */
  saltH: [44, 52, 60, 68, 80],
  saltDps: [0.5, 0.7, 0.9, 1.1, 1.4],
  saltSlow: [0.2, 0.25, 0.3, 0.35, 0.42],
  /** 鼓：间隔 / 击退距离。 */
  dholEvery: [6, 5.5, 5, 4.5, 4],
  dholPush: [90, 105, 120, 135, 160],
  /** 进化 Nagada：冲击波伤害、附带的减速。 */
  nagadaDmg: 2.5,
  nagadaSlow: 0.4,
  nagadaSlowSec: 2.5,
  /** 墙：最大血加成（每级）/ 立即回血（占最大血）。 */
  deewarMax: 0.15,
  deewarHeal: 0.2,
  /** 墙每秒回血（占最大血）。 */
  lepa: [0.006, 0.009, 0.012, 0.015, 0.019],
  chaiHeal: 0.25,
} as const;

/** 取某级的数值；0 级返回 0。 */
export const at = (list: readonly number[], lv: number) =>
  lv <= 0 ? 0 : list[Math.min(list.length, lv) - 1]!;

export interface Card {
  id: CardId;
  /** 选了之后会变成几级（进化卡、chai 恒为 1）。 */
  level: number;
  rarity: Rarity;
  evo: boolean;
  /** 第一次拿到（会占一个主动格子的话渲染层可以标 NEW）。 */
  isNew: boolean;
}

/** 一局里的构筑状态：每张卡的等级 + 已进化的。 */
export interface Build {
  lv: Partial<Record<SkillId, number>>;
  evo: Partial<Record<EvoId, boolean>>;
}
export const newBuild = (): Build => ({ lv: {}, evo: {} });
export const lvOf = (b: Build, id: SkillId) => b.lv[id] ?? 0;
export const activeCount = (b: Build) =>
  SKILL_IDS.reduce((s, id) => s + (SKILLS[id].active && lvOf(b, id) > 0 ? 1 : 0), 0);

/** 现在能拿的进化。 */
export function readyEvos(b: Build): EvoId[] {
  return EVO_IDS.filter(
    (e) => !b.evo[e] && lvOf(b, EVOS[e].a) >= SKILLS[EVOS[e].a].max && lvOf(b, EVOS[e].b) >= 1,
  );
}

const RARITY_W = { common: 10, rare: 7, epic: 4 } as const;

/** 某张卡现在的出卡权重；0 = 不会出。 */
export function cardWeight(b: Build, id: SkillId): number {
  const d = SKILLS[id];
  const have = lvOf(b, id);
  if (d.max > 0 && have >= d.max) return 0;
  if (d.active && have === 0 && activeCount(b) >= ACTIVE_SLOTS) return 0;
  // chai 只是保底：别的卡越少它越常见
  if (id === 'chai') return 2.5;
  let w: number = RARITY_W[d.rarity];
  // 已经有的卡更容易再出（往深里走）
  if (have > 0) w *= 1.9;
  // 同标签的等级越高越容易出
  let kin = 0;
  for (const o of SKILL_IDS) {
    if (o === id) continue;
    const l = lvOf(b, o);
    if (l > 0 && SKILLS[o].tags.some((t) => d.tags.includes(t))) kin += l;
  }
  w *= 1 + 0.3 * Math.min(8, kin);
  // 进化的另一半：对方 3 级以上时明显更容易出
  for (const e of EVO_IDS) {
    if (b.evo[e]) continue;
    const { a, b: other } = EVOS[e];
    if ((id === a && lvOf(b, other) >= 1) || (id === other && lvOf(b, a) >= 3)) w *= 2.2;
  }
  return w;
}

/**
 * 抽 n 张不重复的卡。进化条件满足时第一张必是金色进化卡。
 * avoid：换一批时尽量不出刚才那几张。
 */
export function drawCards(rng: Rng, b: Build, n = 3, avoid: readonly CardId[] = []): Card[] {
  const out: Card[] = [];
  const evo = readyEvos(b);
  if (evo.length) {
    const e = evo.find((x) => !avoid.includes(x)) ?? evo[0]!;
    out.push({ id: e, level: 1, rarity: 'evo', evo: true, isNew: true });
  }
  let pool = SKILL_IDS.filter((id) => cardWeight(b, id) > 0);
  const fresh = pool.filter((id) => !avoid.includes(id));
  if (fresh.length >= n - out.length) pool = fresh;
  while (out.length < n && pool.length) {
    const i = rng.weighted(pool.map((id) => cardWeight(b, id)));
    const id = pool[i]!;
    pool.splice(i, 1);
    const have = lvOf(b, id);
    out.push({
      id,
      level: SKILLS[id].max === 0 ? 1 : have + 1,
      rarity: SKILLS[id].rarity,
      evo: false,
      isNew: have === 0,
    });
  }
  return out;
}

/** 把一张卡记进构筑里（数值效果由 World 负责）。 */
export function applyCard(b: Build, c: Card) {
  if (c.evo) b.evo[c.id as EvoId] = true;
  else b.lv[c.id as SkillId] = (b.lv[c.id as SkillId] ?? 0) + 1;
}
