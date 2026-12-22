/**
 * Bhoot Bhagao 的技能卡：定义、每级数值、合成配方、出卡权重。纯数据 + 纯函数，不依赖 World。
 *
 * 三层合成：18 张技能卡 → 12 个进化（每个主动技能一个：a 满级 + b 至少 1 级）→ 6 个终极 maha（两个进化合成）。
 * 一局里每次升级从这里抽 3 张卡。主动类（流派 4 + 弹道形态 4 + 伙伴/装置 4）最多同时持有
 * ACTIVE_SLOTS 种，被动类不限。每张卡最多 MAX_LV 级。合成卡（进化金卡 / 终极金紫卡）是一次性的，
 * 不占格子，条件满足后下一次选卡必出；选合成卡不消耗这次升级（World 会马上再出一批）。
 * 出卡会照顾“正在凑的合成”：第一张普通卡大概率是离得最近的合成还缺的那张，所以构筑可以规划。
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
export type EvoId =
  | 'anaar'
  | 'toofan'
  | 'garaj'
  | 'chutney'
  | 'tadka'
  | 'chaunali'
  | 'barchhi'
  | 'gilli'
  | 'jhund'
  | 'baazi'
  | 'nagada'
  | 'sendha';
export type MahaId = 'aatish' | 'barfani' | 'jungle' | 'topkhana' | 'mela' | 'kila';
export type MergeId = EvoId | MahaId;
export type CardId = SkillId | EvoId | MahaId;
export type Rarity = 'common' | 'rare' | 'epic' | 'evo' | 'maha';
/** 构筑标签：同标签的卡持有越多，同标签的其他卡越容易出。 */
export type Tag = 'fire' | 'storm' | 'swarm' | 'sky' | 'guard' | 'shot' | 'stat';

export const MAX_LV = 5;
export const ACTIVE_SLOTS = 6;

export interface SkillDef {
  id: SkillId;
  name: string;
  rarity: Exclude<Rarity, 'evo' | 'maha'>;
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
  agni: def(
    'agni',
    'Agni',
    'rare',
    true,
    ['fire'],
    '命中点燃，持续伤害；5 级：燃烧的鬼死时小爆炸，被炸到的也烧起来',
  ),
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
const evo = (id: EvoId, name: string, a: SkillId, b: SkillId, desc: string): EvoDef => ({
  id,
  name,
  a,
  b,
  desc,
});
export const EVOS: Record<EvoId, EvoDef> = {
  anaar: evo(
    'anaar',
    'Anaar',
    'agni',
    'rai',
    '火花喷泉：分裂弹 +2 且全带火，燃烧伤害 ×3，燃烧爆炸更大更疼',
  ),
  toofan: evo('toofan', 'Toofan', 'kulfi', 'bijli', '冻结概率翻倍；冻住的鬼被闪电打中会碎裂溅射'),
  garaj: evo(
    'garaj',
    'Garaj',
    'bijli',
    'mirchi',
    '天雷：每隔几秒一道落雷劈向最壮的鬼，范围伤害 + 短暂麻痹',
  ),
  chutney: evo(
    'chutney',
    'Chutney',
    'lahsun',
    'mirchi',
    '沸腾辣蒜酱：定时在鬼堆里泼一大滩毒潭，持续伤害 + 叠毒 + 减速',
  ),
  tadka: evo('tadka', 'Tadka', 'rai', 'teekha', '爆芥子：暴击率 +15%，暴击命中时炸出一整圈小弹'),
  chaunali: evo('chaunali', 'Chaunali', 'donali', 'tez', '四管炮：每轮齐射后紧跟一轮补射'),
  barchhi: evo('barchhi', 'Barchhi', 'nimbu', 'teekha', '柠檬光矛：定时射出一道贯穿整列的光矛'),
  gilli: evo('gilli', 'Gilli', 'tappa', 'nimbu', '大弹球：定时打出一颗满场弹的大球，越弹越疼'),
  jhund: evo(
    'jhund',
    'Jugnu Jhund',
    'jugnu',
    'lahsun',
    '萤火虫数量翻倍（多出来的飞外圈大轨道），撞到的鬼中毒',
  ),
  baazi: evo('baazi', 'Patang Baazi', 'patang', 'donali', '三只风筝'),
  nagada: evo('nagada', 'Dhol Nagada', 'dhol', 'namak', '冲击波带盐：击退之外还造成伤害并减速'),
  sendha: evo(
    'sendha',
    'Sendha',
    'namak',
    'deewar',
    '盐晶：墙根周期性冒出一排晶刺，扎伤并定住靠墙的鬼，同时往上射一排盐晶碎片',
  ),
};
export const EVO_IDS = Object.keys(EVOS) as EvoId[];

export interface MahaDef {
  id: MahaId;
  name: string;
  /** 两个进化都做出来之后才能合成。 */
  a: EvoId;
  b: EvoId;
  desc: string;
}
const maha = (id: MahaId, name: string, a: EvoId, b: EvoId, desc: string): MahaDef => ({
  id,
  name,
  a,
  b,
  desc,
});
export const MAHAS: Record<MahaId, MahaDef> = {
  aatish: maha('aatish', 'Aatishbaazi', 'anaar', 'tadka', '漫天烟花：定时一轮火箭从天而降轮番轰炸'),
  barfani: maha(
    'barfani',
    'Barfani Toofan',
    'toofan',
    'garaj',
    '冰雹雷暴：定时一场冰雹夹着落雷，砸、冻、劈',
  ),
  jungle: maha(
    'jungle',
    'Jugnu Jungle',
    'jhund',
    'chutney',
    '萤火虫风暴：一大群萤火虫从墙根扫过全场',
  ),
  topkhana: maha(
    'topkhana',
    'Topkhana',
    'chaunali',
    'barchhi',
    '巨型光炮：蓄力后一道跟着炮车走的粗光柱',
  ),
  mela: maha('mela', 'Patang Mela', 'baazi', 'gilli', '风筝弹球嘉年华：风筝狂撒鞭炮和大弹球'),
  kila: maha(
    'kila',
    'Kila',
    'nagada',
    'sendha',
    '要塞震波：全宽晶墙从墙根升起，推着鬼往上走，走到头碎成一排晶片继续往上飞',
  ),
};
export const MAHA_IDS = Object.keys(MAHAS) as MahaId[];
export const MERGE_IDS: MergeId[] = [...EVO_IDS, ...MAHA_IDS];
export const CARD_IDS: CardId[] = [...SKILL_IDS, ...EVO_IDS, ...MAHA_IDS];
export const isEvo = (id: CardId): id is EvoId => id in EVOS;
export const isMaha = (id: CardId): id is MahaId => id in MAHAS;
/** 每个进化属于哪个终极（一对一）。 */
export const MAHA_OF = Object.fromEntries(
  MAHA_IDS.flatMap((m) => [
    [MAHAS[m].a, m],
    [MAHAS[m].b, m],
  ]),
) as Record<EvoId, MahaId>;

/** 每级数值（下标 = 等级 - 1）。伤害类的百分比都是相对“炮的单发基础伤害”（不含暴击、多管折算）。 */
export const NUM = {
  /** 伤害加成（加算）。 */
  mirchi: [0.2, 0.4, 0.6, 0.8, 1.05],
  /** 射速加成。 */
  tez: [0.14, 0.28, 0.42, 0.56, 0.75],
  critChance: [0.15, 0.25, 0.35, 0.45, 0.55],
  critMult: [1.8, 2.0, 2.2, 2.4, 2.8],
  /** 多管：n 级 = 1 + n 发，这是整轮齐射的总伤害倍率（平摊到每一发）。 */
  donaliTotal: [1.35, 1.65, 1.95, 2.2, 2.5],
  /** 多管相邻两发的夹角（度）。 */
  donaliGap: 6,
  /** 穿透：每级 +1 穿透，另外伤害加成（乘算）。 */
  nimbuDmg: [0.04, 0.08, 0.12, 0.16, 0.2],
  /** 每穿过一只，剩下的伤害系数。 */
  nimbuKeep: 0.85,
  /** 弹射次数 / 找下一只的距离 / 每次弹射后的伤害系数。 */
  tappaN: [1, 2, 2, 3, 3],
  tappaRange: [200, 230, 260, 290, 330],
  tappaKeep: [0.6, 0.65, 0.7, 0.75, 0.85],
  /** 碰屏幕边反弹后的伤害系数。 */
  tappaWall: 0.6,
  /** 分裂：小弹数量 / 每颗小弹伤害。 */
  raiN: [2, 3, 3, 4, 5],
  raiDmg: [0.3, 0.4, 0.45, 0.5, 0.6],
  /** 小弹撒开的扇面上限（弧度）：实际 = min(它, 0.5 + 0.42 × 颗数)，颗数越多越宽。 */
  raiArc: 2.6,
  /** 火：每秒伤害，持续 burnSec；满级死亡爆炸。 */
  burnDps: [0.6, 0.8, 1.0, 1.25, 1.5],
  burnSec: 4,
  burnBlastR: 105,
  burnBlastDmg: 1.6,
  /** 进化 Anaar：爆炸半径 / 伤害、额外小弹。 */
  anaarBlastR: 150,
  anaarBlastDmg: 2.2,
  anaarSeeds: 2,
  /** Anaar 之后燃烧伤害的倍率。 */
  anaarBurn: 3,
  /** 冰：减速比例，持续 chillSec；命中点周围 chillR 内的鬼一起减速；被减速的鬼受到的伤害 +frost；满级冻结概率。 */
  chill: [0.2, 0.27, 0.34, 0.4, 0.46],
  chillR: [60, 70, 80, 90, 105],
  frost: [0.05, 0.07, 0.09, 0.12, 0.15],
  chillSec: 2,
  freezeChance: 0.12,
  freezeSec: 1.5,
  /** 雷：触发概率 / 跳几只 / 每跳伤害 / 跳跃距离。 */
  boltChance: [0.18, 0.22, 0.26, 0.3, 0.36],
  boltJumps: [2, 3, 3, 4, 5],
  boltDmg: [0.55, 0.65, 0.75, 0.85, 0.95],
  boltRange: 210,
  /** 进化 Toofan：碎裂溅射。 */
  shatterR: 115,
  shatterDmg: 3,
  /** 蒜：毒雾半径 / 层数上限 / 每层每秒伤害；雾持续 cloudSec，每 cloudTick 秒给雾里的鬼叠一层。 */
  cloudR: [58, 64, 70, 76, 86],
  poisonMax: [3, 4, 5, 6, 8],
  poisonDps: [0.13, 0.15, 0.17, 0.19, 0.22],
  cloudSec: 2.6,
  cloudTick: 0.5,
  poisonSec: 3,
  /** 萤火虫环：数量 / 每次撞击伤害。 */
  jugnuN: [2, 3, 3, 4, 5],
  jugnuDmg: [1.2, 1.6, 2.0, 2.4, 3.0],
  /** 风筝：扔鞭炮间隔（秒）/ 爆炸伤害 / 半径。 */
  patangEvery: [2.6, 2.3, 2.0, 1.8, 1.5],
  /** Baazi：三只风筝，每只扔得慢一点（间隔 × 这个）。 */
  baaziSlow: 1.4,
  patangDmg: [2.0, 2.5, 3.0, 3.5, 4.2],
  patangR: 100,
  /** 盐线：带宽 / 每秒伤害 / 减速。 */
  saltH: [44, 52, 60, 68, 80],
  saltDps: [0.8, 1.1, 1.4, 1.7, 2.1],
  saltSlow: [0.2, 0.25, 0.3, 0.35, 0.42],
  /** 鼓：间隔 / 击退距离。 */
  dholEvery: [6, 5.5, 5, 4.5, 4],
  dholPush: [90, 105, 120, 135, 160],
  /** 鼓声自带的小伤害（× 炮弹伤害）。 */
  dholDmg: [1.2, 1.5, 1.8, 2.2, 2.6],
  /** 进化 Nagada：冲击波伤害、附带的减速。 */
  nagadaDmg: 6.5,
  nagadaSlow: 0.4,
  nagadaSlowSec: 2.5,
  /** 墙：最大血加成（每级）/ 立即回血（占最大血）。 */
  deewarMax: 0.15,
  deewarHeal: 0.2,
  /** 墙每秒回血（占最大血）。 */
  lepa: [0.006, 0.009, 0.012, 0.015, 0.019],
  chaiHeal: 0.25,

  // —— v2 进化（伤害都是“炮的单发基础伤害”的倍数）——
  /** Garaj 天雷：间隔 / 伤害 / 半径 / 麻痹秒数；另外闪电链多跳 2 只。 */
  garajEvery: 2.4,
  garajDmg: 5,
  garajR: 100,
  garajStun: 0.5,
  garajJumps: 2,
  /** Chutney 毒潭：间隔 / 持续 / 半径 / 每秒伤害 / 减速；潭里每 0.5 秒叠 2 层毒。 */
  chutneyEvery: 4.5,
  chutneySec: 5,
  chutneyR: 160,
  chutneyDps: 2.6,
  chutneySlow: 0.35,
  /** Tadka 爆芥子：暴击命中炸一圈几颗小弹 / 内置冷却。 */
  tadkaN: 10,
  /** Tadka 另外加的暴击率。 */
  tadkaCrit: 0.15,
  tadkaCd: 0.18,
  /** Chaunali 四管炮：补射延迟 / 补射伤害比例。 */
  chaunaliDelay: 0.1,
  chaunaliDmg: 0.5,
  /** Barchhi 光矛：间隔 / 伤害 / 宽度 / 光留在场上几秒（只是给渲染看的）。 */
  barchhiEvery: 2.2,
  barchhiDmg: 5,
  barchhiW: 54,
  barchhiSec: 0.3,
  /** Gilli 大弹球：间隔 / 初始伤害 / 每弹一次伤害倍率 / 最多弹几次 / 半径 / 速度。 */
  gilliEvery: 3.6,
  gilliDmg: 1.4,
  gilliGrow: 1.08,
  gilliBounces: 10,
  gilliR: 20,
  gilliSpeed: 820,
  /** Sendha 盐晶：间隔 / 伤害 / 够得着离墙多远 / 定身秒数 / 晶刺留在场上几秒。 */
  sendhaEvery: 4,
  sendhaDmg: 7.5,
  sendhaReach: 200,
  sendhaStun: 1,
  sendhaSec: 0.8,
  /** 晶刺冒出来的同时往上射一排盐晶碎片：几片 / 伤害 / 穿透。 */
  sendhaShards: 7,
  sendhaShardDmg: 4.2,
  sendhaShardPierce: 2,
  /** Jhund：外圈萤火虫的轨道是内圈的几倍大。 */
  jhundOuter: 1.9,

  // —— v2 终极 ——
  /** Aatish 烟花轰炸：间隔 / 火箭数 / 每颗间隔 / 飞行时间 / 伤害 / 半径。 */
  aatishEvery: 7,
  aatishN: 12,
  aatishGap: 0.16,
  aatishFly: 0.55,
  aatishDmg: 6,
  aatishR: 125,
  /** Barfani 冰雹雷暴：间隔 / 持续 / 冰雹间隔、伤害、半径、冻结概率 / 落雷间隔。 */
  barfaniEvery: 10,
  barfaniSec: 4,
  hailGap: 0.1,
  hailDmg: 1.0,
  hailR: 70,
  hailFreeze: 0.18,
  hailFall: 0.4,
  barfaniBolt: 0.6,
  /** Jungle 萤火虫风暴：间隔 / 扫过全场用时 / 带高 / 伤害。 */
  jungleEvery: 5.5,
  jungleSec: 1.8,
  jungleH: 170,
  jungleDmg: 11,
  /** 风暴叮精英 / Boss 的伤害倍率。 */
  jungleBig: 2.5,
  /** Topkhana 巨型光炮：间隔 / 蓄力 / 照射时长 / 宽度 / 每 0.1 秒伤害。 */
  topEvery: 8,
  topCharge: 0.7,
  topSec: 1.5,
  topW: 150,
  topTick: 2.2,
  /** Mela 嘉年华：间隔 / 持续 / 每只风筝扔鞭炮的间隔 / 一共放几颗大弹球。 */
  melaEvery: 10,
  melaSec: 3,
  melaThrow: 0.6,
  melaBalls: 6,
  /** Kila 要塞震波：间隔 / 晶墙走多远 / 用时 / 伤害 / 之后的减速和秒数。 */
  kilaEvery: 8,
  kilaReach: 360,
  kilaSec: 1.2,
  kilaDmg: 12,
  kilaSlow: 0.5,
  kilaSlowSec: 3,
  /** 晶墙走到头碎成一排碎片接着往上飞：几片 / 伤害 / 穿透。 */
  kilaShards: 12,
  kilaShardDmg: 6,
  kilaShardPierce: 4,
} as const;

/** 取某级的数值；0 级返回 0。 */
export const at = (list: readonly number[], lv: number) =>
  lv <= 0 ? 0 : list[Math.min(list.length, lv) - 1]!;

export interface Need {
  /** 缺的技能（要升到 need 级）或者缺的进化（need = 1）。 */
  id: SkillId | EvoId;
  have: number;
  need: number;
}
/** 一个还没做出来的合成离现在有多远。 */
export interface MergeStep {
  id: MergeId;
  maha: boolean;
  /** 条件已经满足：下一次选卡必出。 */
  ready: boolean;
  /** 还缺什么（已经满足的不列）。终极会把还没做的两个进化和它们缺的技能一起列出来。 */
  missing: Need[];
  /** 还要拿几张卡才 ready（技能等级差 + 还没做的进化数）。 */
  dist: number;
  /** 已经投进去多少（用来判断“玩家是不是在凑这个”）。 */
  invested: number;
  /** 需要新的主动技能但格子满了：这局做不出来了。 */
  blocked: boolean;
}
/** 选某张卡会推进哪个合成（给选卡界面标“再拿 N 张就能合成 X”）。 */
export interface MergeHint {
  id: MergeId;
  maha: boolean;
  /** 选了这张之后还差几张；0 = 选了就能合成（下一次选卡出合成卡）。 */
  left: number;
  ready: boolean;
}

export interface Card {
  id: CardId;
  /** 选了之后会变成几级（合成卡、chai 恒为 1）。 */
  level: number;
  rarity: Rarity;
  /** 进化金卡。 */
  evo: boolean;
  /** 终极金紫卡。 */
  maha: boolean;
  /** 第一次拿到（会占一个主动格子的话渲染层可以标 NEW）。 */
  isNew: boolean;
  /** 这张卡推进的合成（没有就是 null）。 */
  hint: MergeHint | null;
  /** 这张卡加几级：一般是 1；偶尔出“双倍卡”是 2（界面标 +2，level 已经按加完之后算）。 */
  plus: number;
}

/** 一局里的构筑状态：每张卡的等级 + 已做出来的进化 / 终极。 */
export interface Build {
  lv: Partial<Record<SkillId, number>>;
  evo: Partial<Record<EvoId, boolean>>;
  maha: Partial<Record<MahaId, boolean>>;
}
export const newBuild = (): Build => ({ lv: {}, evo: {}, maha: {} });
export const lvOf = (b: Build, id: SkillId) => b.lv[id] ?? 0;
export const activeCount = (b: Build) =>
  SKILL_IDS.reduce((s, id) => s + (SKILLS[id].active && lvOf(b, id) > 0 ? 1 : 0), 0);
export const evoCount = (b: Build) => EVO_IDS.reduce((s, e) => s + (b.evo[e] ? 1 : 0), 0);
export const mahaCount = (b: Build) => MAHA_IDS.reduce((s, m) => s + (b.maha?.[m] ? 1 : 0), 0);

/** 现在能拿的进化。 */
export function readyEvos(b: Build): EvoId[] {
  return EVO_IDS.filter(
    (e) => !b.evo[e] && lvOf(b, EVOS[e].a) >= SKILLS[EVOS[e].a].max && lvOf(b, EVOS[e].b) >= 1,
  );
}
/** 现在能拿的终极。 */
export function readyMahas(b: Build): MahaId[] {
  return MAHA_IDS.filter((m) => !b.maha?.[m] && !!b.evo[MAHAS[m].a] && !!b.evo[MAHAS[m].b]);
}
/** 现在能拿的合成卡：终极排前面。 */
export const readyMerges = (b: Build): MergeId[] => [...readyMahas(b), ...readyEvos(b)];

function evoNeeds(b: Build, e: EvoId, into: Map<SkillId, Need>) {
  const d = EVOS[e];
  for (const [id, need] of [
    [d.a, SKILLS[d.a].max],
    [d.b, 1],
  ] as const) {
    const cur = into.get(id);
    if (cur) cur.need = Math.max(cur.need, need);
    else into.set(id, { id, have: lvOf(b, id), need });
  }
}
function stepOf(b: Build, id: MergeId): MergeStep {
  const needs = new Map<SkillId, Need>();
  const missing: Need[] = [];
  let invested = 0;
  const m = isMaha(id);
  if (m) {
    for (const e of [MAHAS[id].a, MAHAS[id].b]) {
      if (b.evo[e]) invested += 7;
      else {
        missing.push({ id: e, have: 0, need: 1 });
        evoNeeds(b, e, needs);
      }
    }
  } else evoNeeds(b, id, needs);
  let dist = missing.length;
  let fresh = 0;
  for (const n of needs.values()) {
    invested += Math.min(n.have, n.need);
    if (n.have >= n.need) continue;
    dist += n.need - n.have;
    missing.push(n);
    if (n.have === 0 && SKILLS[n.id as SkillId].active) fresh++;
  }
  // 技能排前面、缺得多的排前面，进化排后面
  missing.sort((x, y) => +(x.id in EVOS) - +(y.id in EVOS) || y.need - y.have - (x.need - x.have));
  return {
    id,
    maha: m,
    ready: dist === 0,
    missing,
    dist,
    invested,
    blocked: fresh > ACTIVE_SLOTS - activeCount(b),
  };
}

/** 排序用：还差几张，投入越多越靠前（做了一半的终极排在刚沾边的进化前面）。 */
const rank = (s: MergeStep) => (s.ready ? -99 : s.dist - 0.5 * s.invested);

/**
 * 离得最近的几个合成（还没做出来的）：ready 的在最前，然后按“还差几张”从少到多（投入多的优先）。
 * 只列已经有投入的；一张相关的卡都没有时返回空。做不出来的（主动格子不够）不列。
 */
export function nextMerges(b: Build, n = 3): MergeStep[] {
  const out: MergeStep[] = [];
  for (const id of MERGE_IDS) {
    if (isMaha(id) ? b.maha?.[id] : b.evo[id]) continue;
    const s = stepOf(b, id);
    if (s.invested > 0 && !s.blocked) out.push(s);
  }
  out.sort((x, y) => rank(x) - rank(y) || x.dist - y.dist || +x.maha - +y.maha);
  return out.slice(0, n);
}
/** 某一个合成的进度（不管有没有投入）；已经做出来的返回 null。 */
export function mergeStep(b: Build, id: MergeId): MergeStep | null {
  if (isMaha(id) ? b.maha?.[id] : b.evo[id]) return null;
  return stepOf(b, id);
}

/** 选这张卡会推进哪个合成：挑选了之后离得最近的那个；不推进任何合成返回 null。 */
export function mergeHint(b: Build, card: CardId): MergeHint | null {
  if (isMaha(card)) return null;
  let best: MergeHint | null = null;
  const consider = (id: MergeId) => {
    const s = mergeStep(b, id);
    if (!s || s.blocked) return;
    const hit = s.missing.find((m) => m.id === card);
    if (!hit) return;
    const left = s.dist - 1;
    if (!best || left < best.left || (left === best.left && !best.maha && s.maha && left === 0))
      best = { id, maha: s.maha, left, ready: left === 0 };
  };
  if (isEvo(card)) consider(MAHA_OF[card]);
  else for (const id of MERGE_IDS) consider(id);
  return best;
}

const RARITY_W = { common: 10, rare: 8, epic: 6 } as const;
/** 每张普通卡有多大概率是“双倍卡”（一次 +2 级）。 */
export const DOUBLE_P = 0.14;
/** 第一张普通卡有多大概率直接从“正在凑的合成还缺的卡”里出。 */
export const FOCUS_P = 0.9;

/**
 * 正在凑的合成还缺哪些技能卡：最近的 2 个合成；最近的那个如果是进化而且已经投了 2 张以上，
 * 把它所属的终极还缺的也算上（这样终极的另一半也会被送到手边）。
 */
export function focusSkills(b: Build): SkillId[] {
  const out: SkillId[] = [];
  const add = (s: MergeStep | null) => {
    if (!s || s.blocked) return;
    for (const m of s.missing)
      if (!(m.id in EVOS) && !out.includes(m.id as SkillId)) out.push(m.id as SkillId);
  };
  const near = nextMerges(b, 2);
  for (const s of near) add(s);
  const top = near[0];
  if (top && !top.maha && top.invested >= 2) add(mergeStep(b, MAHA_OF[top.id as EvoId]));
  return out;
}

/** 某张卡现在的出卡权重；0 = 不会出。focus 不传就现算。 */
export function cardWeight(b: Build, id: SkillId, focus: readonly SkillId[] = focusSkills(b)) {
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
  w *= 1 + 0.2 * Math.min(8, kin);
  // 正在凑的合成还缺它
  if (focus.includes(id)) w *= 2.4;
  return w;
}

const mk = (b: Build, id: CardId): Card => {
  if (isMaha(id))
    return {
      id,
      level: 1,
      rarity: 'maha',
      evo: false,
      maha: true,
      isNew: true,
      hint: null,
      plus: 1,
    };
  if (isEvo(id))
    return {
      id,
      level: 1,
      rarity: 'evo',
      evo: true,
      maha: false,
      isNew: true,
      hint: mergeHint(b, id),
      plus: 1,
    };
  const have = lvOf(b, id);
  return {
    id,
    level: SKILLS[id].max === 0 ? 1 : have + 1,
    rarity: SKILLS[id].rarity,
    evo: false,
    maha: false,
    isNew: have === 0,
    hint: mergeHint(b, id),
    plus: 1,
  };
};
/** 按现在的构筑造一张卡（测试 / 调试 / 教学关用）。 */
export const makeCard = mk;

/**
 * 抽 n 张不重复的卡。合成条件满足时前面必是合成卡（终极优先，最多 2 张，至少留 1 张普通卡）。
 * 第一张普通卡有 FOCUS_P 的概率直接从“正在凑的合成还缺的卡”里出。
 * avoid：换一批时尽量不出刚才那几张（合成卡不受影响）。
 */
export function drawCards(rng: Rng, b: Build, n = 3, avoid: readonly CardId[] = []): Card[] {
  const out: Card[] = [];
  for (const id of readyMerges(b).slice(0, Math.max(0, Math.min(2, n - 1)))) out.push(mk(b, id));
  const focus = focusSkills(b);
  let pool = SKILL_IDS.filter((id) => cardWeight(b, id, focus) > 0);
  const fresh = pool.filter((id) => !avoid.includes(id));
  if (fresh.length >= n - out.length) pool = fresh;
  let first = true;
  while (out.length < n && pool.length) {
    let from = pool;
    if (first) {
      const hot = pool.filter((id) => focus.includes(id));
      if (hot.length && rng.next() < FOCUS_P) from = hot;
    }
    first = false;
    const id = from[rng.weighted(from.map((x) => cardWeight(b, x, focus)))]!;
    pool.splice(pool.indexOf(id), 1);
    const c = mk(b, id);
    // 双倍卡：一次加两级（只有离满级还差两级以上的才会出）
    if (SKILLS[id].max - lvOf(b, id) >= 2 && rng.next() < DOUBLE_P) {
      c.plus = 2;
      c.level++;
    }
    out.push(c);
  }
  return out;
}

/** 把一张卡记进构筑里（数值效果由 World 负责）。 */
export function applyCard(b: Build, c: Card) {
  if (isMaha(c.id)) (b.maha ??= {})[c.id] = true;
  else if (isEvo(c.id)) b.evo[c.id] = true;
  else {
    const max = SKILLS[c.id].max;
    const next = (b.lv[c.id] ?? 0) + Math.max(1, c.plus ?? 1);
    b.lv[c.id] = max > 0 ? Math.min(max, next) : next;
  }
}
