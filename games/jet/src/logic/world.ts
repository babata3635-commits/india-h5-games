/**
 * Jugaad Jet 的纯逻辑（不依赖 Phaser）：竖版弹幕射击。
 *
 * 坐标 = 逻辑像素，场地 W×H（720×1280），原点在左上，y 向下。固定步长 DT = 1/60 秒，
 * 逻辑里不用 Math.random：同一关 + 同一串输入（每步的 target、何时放炸弹）结果永远一样。
 * 角度都是 atan2(dy, dx)：0 朝右，π/2 朝下，-π/2 朝上。
 *
 * 数值：玩家每发子弹的伤害 = stage.power × 武器系数，敌人血量 = REF_DPS × power × “几秒打死”，
 * 所以关卡越往后数字越大，但手感只取决于“敌人血量 / 玩家秒伤”这个比值。
 * 分数不跟 power 走（击杀分 + 宝石 + 过关奖励），方便服务端做上限校验。
 *
 * 渲染层只需要：每帧调 step(target)，按 id 同步 enemies / bullets / ebullets / pickups / beams，
 * 再把返回的事件拿去播音效和特效。
 */
import { makeRng, type Rng } from '../../../_kit/src/td';

export const W = 720;
export const H = 1280;
export const DT = 1 / 60;

/** 玩家判定点半径（立绘有 120px 高，判定点很小是这类游戏的惯例）。 */
export const PLAYER_R = 9;
export const PLAYER_SPEED = 2400;
export const MAX_HP = 3;
export const MAX_BOMBS = 5;
/**
 * 炸弹怎么来（用户 2027-01-01 定，为了让道具广告有人看）：每局开局就有 FREE_BOMBS 个，之后没有免费补给箱；
 * 补给箱花 Sun 买给 CRATE_GIVES.sun 个，看视频给 CRATE_GIVES.ad 个。
 */
export const FREE_BOMBS = 2;
export const CRATE_GIVES = { sun: 1, ad: 2 } as const;
export const MAX_LEVEL = 8;
export const INVULN_HIT = 1.6;
export const INVULN_BOMB = 2;
export const INVULN_REVIVE = 3;
export const MAGNET_R = 140;
/** 黄金战机试驾：几秒、伤害倍率、翼下两发金弹各占火力的几成、道具的吸附距离和下落速度。 */
export const GOLD_SECS = 15;
export const GOLD_DMG = 1.35;
const GOLD_SIDE = 0.15;
const GOLD_MAGNET = 260;
const GOLD_VY = 170;

/**
 * 三架可选飞机：总体强度差不多，各有长短（数值用 bot 跑 100 关调过）。
 * truck 卡车彩绘机（默认，平均）；titli 轻快小飞机（判定点小、好躲，火力弱一点）；
 * garuda 金色新型战机（看广告解锁）：多 1 颗心、开局多 1 个炸弹，判定点大、火力弱 12%。
 * bot 一次通过率（第 45–100 关抽 6 关各 16 次，开局炸弹 1 / 1 / 2 个时测的）：truck 77%、titli 83%、garuda 85%。
 */
export type ShipId = 'truck' | 'titli' | 'garuda';
export const SHIP_IDS: readonly ShipId[] = ['truck', 'titli', 'garuda'];
export interface ShipDef {
  /** 判定点半径。 */
  r: number;
  hp: number;
  /** 开局几个炸弹。 */
  bombs: number;
  /** 伤害倍数（子弹和大道具都算）。 */
  dmg: number;
  /** 怎么解锁：0 = 一开始就有；数字 = 过第几关；'ad' = 看一次广告。 */
  unlock: number | 'ad';
}
export const SHIPS: Record<ShipId, ShipDef> = {
  truck: { r: PLAYER_R, hp: MAX_HP, bombs: FREE_BOMBS, dmg: 1, unlock: 0 },
  titli: { r: 6, hp: MAX_HP, bombs: FREE_BOMBS, dmg: 0.9, unlock: 10 },
  garuda: { r: 14, hp: MAX_HP + 1, bombs: FREE_BOMBS + 1, dmg: 0.88, unlock: 'ad' },
};
export const PICK_R = 44;
/** 场上敌弹上限：到了就不再发新的。 */
export const EB_CAP = 250;
/** 参考秒伤（每 1 点 power）：spark 3 级贴脸全中。敌人血量以它为单位。 */
export const REF_DPS = 18;
/** 敌弹 / 敌机判定比画面小一圈：碰撞半径 = r × 这个系数 + PLAYER_R。 */
export const EB_HIT = 0.7;
export const BODY_HIT = 0.75;
/** 被打中时清掉这个范围内的敌弹。 */
export const HIT_CLEAR_R = 240;
export const BOSS_Y = 230;
export const BOSS_R = { mini: 68, big: 96, huge: 112, final: 120 } as const;
/** 炸弹对 Boss 造成最大血量的这个比例。 */
export const BOMB_BOSS_FRAC = 0.06;
/** 炸弹对普通敌人的伤害：相当于参考秒伤打这么多秒（tank / carrier 这种厚的炸不死）。 */
export const BOMB_SEC = 3;

/**
 * 武器：第一章（1–50 关，城市上空）是烟花三件套 spark / chakri / rocket；
 * 第二章（51–100 关，冲上太空）换成 laser（穿透激光）/ bijli（连锁闪电）/ drone（环绕无人机）。
 */
export type WeaponType = 'spark' | 'chakri' | 'rocket' | 'laser' | 'bijli' | 'drone';
export const CH_WEAPONS: readonly (readonly WeaponType[])[] = [
  ['spark', 'chakri', 'rocket'],
  ['laser', 'bijli', 'drone'],
];
/** rock（陨石，被打碎会裂成 shard）、shard、warp（会瞬移的外星探头）只在第二章出现。 */
export type EnemyKind =
  | 'puff'
  | 'zig'
  | 'gunner'
  | 'diver'
  | 'spinner'
  | 'tank'
  | 'mine'
  | 'carrier'
  | 'rock'
  | 'shard'
  | 'warp'
  | 'kite'
  | 'zapper'
  | 'boss';
export type MobKind = Exclude<EnemyKind, 'boss'>;
export type BossArche =
  | 'chimney'
  | 'pankha'
  | 'genset'
  | 'tanker'
  | 'kabaad'
  | 'raavan'
  | 'satellite'
  | 'comet'
  | 'ufo'
  | 'golem'
  | 'grahan';
/**
 * 玩家子弹：spark 直射、chakri 扇形弹、rocket 追踪火箭、stream 细直射（rocket / drone 附带），
 * laser 穿透激光、orb 无人机的追踪光球、sx 大道具打出来的子弹（样子看 skin）。
 */
export type BulletKind = 'spark' | 'chakri' | 'rocket' | 'stream' | 'laser' | 'orb' | 'sx';
export type EBulletKind = 'small' | 'round' | 'big';
export type PickupKind =
  | 'p'
  | 'w_spark'
  | 'w_chakri'
  | 'w_rocket'
  | 'w_laser'
  | 'w_bijli'
  | 'w_drone'
  | 'gem'
  | 'heart'
  | 'bomb'
  /** 大道具：吃到后 SUPER_SECS 秒超级武器，样子和威力按 StageDef.superTier 分 10 档。 */
  | 'super'
  /** 黄金战机试驾：吃到后变身 GOLD_SECS 秒，火力加强。 */
  | 'gold';
export type Formation = 'line' | 'vee' | 'column' | 'snake' | 'arc' | 'diag' | 'scatter';

export const EB_R: Record<EBulletKind, number> = { small: 7, round: 11, big: 17 };

/** 普通敌人：r 画面半径，hp = 参考秒伤要打几秒，score 击杀分。 */
export const KINDS: Record<MobKind, { r: number; hp: number; score: number; desc: string }> = {
  puff: { r: 22, hp: 0.12, score: 10, desc: '小烟雾无人机，直直往下飞（也会走弧线、斜线）' },
  zig: { r: 22, hp: 0.16, score: 15, desc: '左右摆的蛇形机' },
  gunner: { r: 30, hp: 0.8, score: 40, desc: '飞进来悬停，朝玩家打瞄准弹，几秒后飞走' },
  diver: { r: 26, hp: 0.45, score: 30, desc: '进场停一下（dash 事件），然后朝玩家当时的位置俯冲' },
  spinner: { r: 34, hp: 1.4, score: 60, desc: '悬停，转着圈放环形弹' },
  tank: { r: 52, hp: 4.5, score: 120, desc: '又大又慢，打扇形弹，必掉 p' },
  mine: { r: 28, hp: 0.6, score: 30, desc: '慢慢飘下来，被打爆时放一圈子弹' },
  carrier: { r: 60, hp: 6, score: 150, desc: '慢速母舰，悬停着不断放出 puff' },
  rock: { r: 40, hp: 1.6, score: 60, desc: '斜着砸下来的陨石，打碎裂成三块碎片' },
  shard: { r: 16, hp: 0.07, score: 5, desc: '陨石碎片：往外弹开再往下掉' },
  warp: { r: 28, hp: 0.7, score: 50, desc: '外星探头：闪现、开一扇瞄准弹、再闪到别处，三次后离开' },
  kite: { r: 26, hp: 0.5, score: 35, desc: '风筝机器人：从侧面横着荡过去，一路往下撒子弹' },
  zapper: {
    r: 30,
    hp: 0.9,
    score: 55,
    desc: '激光探头：悬停、慢慢跟着玩家挪，停下预警后往下打一道激光，两次后离开',
  },
};
/** 只在第二章出现的敌人。 */
export const CH2_ONLY: ReadonlySet<MobKind> = new Set(['rock', 'shard', 'warp', 'zapper']);
/** 只在第一章出现的敌人。 */
export const CH1_ONLY: ReadonlySet<MobKind> = new Set(['kite']);

export const BOSSES: Record<BossArche, { name: string; desc: string }> = {
  chimney: { name: 'Dhuan Dada', desc: '大烟囱：扇形弹 + 瞄准连发，后面加环形弹和光柱' },
  pankha: { name: 'Toofan Pankha', desc: '巨型吊扇：螺旋弹，会放小兵' },
  genset: { name: 'Genset Raja', desc: '柴油发电机：竖直光柱（先预警）+ 瞄准连发' },
  tanker: { name: 'Tanker Tau', desc: '油罐车：放小兵 + 大扇形弹墙' },
  kabaad: { name: 'Kabaad King', desc: '废铁机甲：慢速大环形弹 + 快速瞄准弹 + 地雷' },
  raavan: { name: 'Dhuaan Samraat', desc: '第 50 关大 Boss：一排大烟囱的烟雾皇帝，4 个阶段' },
  satellite: { name: 'Satellite Seth', desc: '坏掉的卫星：太阳能板光柱 + 环形弹' },
  comet: { name: 'Pucchal Comet', desc: '彗星兽：左右猛冲，从天上下流星雨' },
  ufo: { name: 'UFO Uncle', desc: '飞碟：放外星探头，螺旋弹' },
  golem: { name: 'Pathar Golem', desc: '陨石巨人：放陨石、推子弹墙' },
  grahan: { name: 'Eclipse King', desc: '第 100 关最终 Boss：月球上的日食机器，5 个阶段' },
};
export const BOSS_ORDER: BossArche[] = ['chimney', 'pankha', 'genset', 'tanker', 'kabaad'];
export const SCORE = {
  miniBoss: 800,
  boss: 2000,
  finalBoss: 5000,
  gem: 25,
  /** 满级后再吃 p。 */
  pMax: 50,
  clearPerHp: 100,
  noHit: 300,
} as const;

export interface WaveDef {
  /** 关内时间（秒）。场上清空时会提前放下一波。 */
  t: number;
  kind: MobKind;
  form: Formation;
  count: number;
  /** 队形中心 x；arc / diag 不用。 */
  x: number;
  /** 悬停类（gunner / spinner / carrier）的悬停高度、diver 的停顿高度、arc 的入场高度。 */
  y: number;
  /** arc / diag 从哪一侧进：-1 左，1 右。 */
  side: -1 | 1;
  /** column / snake / arc / diag / scatter 里前后两架的间隔（秒）。 */
  gap: number;
  /** line / vee 里相邻两架的横向间距。 */
  spread: number;
  hpMul: number;
  /** 这一波中间那架带的道具（打掉才掉）。 */
  drop: PickupKind | null;
}
export interface BossDef {
  arche: BossArche;
  mini: boolean;
  /** 第 100 关的最终 Boss。 */
  final?: boolean;
  /** 几个阶段（默认小 Boss 2、大 Boss 3）。 */
  phases?: number;
  /** 血量 = 参考秒伤打这么多秒。 */
  hpSec: number;
}
export interface StageDef {
  n: number;
  seed: number;
  /** 0 = 第一章（城市上空，1–50 关），1 = 第二章（太空，51–100 关）。决定武器和画面。 */
  chapter: 0 | 1;
  /** 这一关的大道具是第几档（0–9）；-1 = 这一关不出。 */
  superTier: number;
  /** 玩家伤害基数（敌人血量同步涨）。 */
  power: number;
  /** 敌人血量系数。 */
  hpK: number;
  /** 敌弹速度系数（上限 1.5）。 */
  bulletSpeed: number;
  /** 敌弹数量系数（0.6–1.45）。 */
  density: number;
  /** 敌人开火频率系数。 */
  rate: number;
  /** puff / zig 顺手打一发瞄准弹的概率。 */
  pester: number;
  waves: WaveDef[];
  /** 小陷阱（按 t 排好序）。 */
  traps: TrapDef[];
  /** 第几秒从天上掉黄金战机试驾道具；null = 这关没有。 */
  goldAt: number | null;
  boss: BossDef | null;
}
/** 无尽模式：第 i 段（一段 = 一串波次 + 一个 Boss），打完接下一段，玩家状态不重置。 */
export type EndlessGen = (segment: number) => StageDef;

export interface Player {
  x: number;
  y: number;
  hp: number;
  /** 还剩几秒无敌。 */
  invuln: number;
}
export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  maxHp: number;
  /** 朝向（diver 瞄准方向、spinner 自转、其余为飞行方向）。 */
  angle: number;
  age: number;
  score: number;
  /** 带着的道具（渲染层可以给它加个光圈）。 */
  carry: PickupKind | null;
  /** Boss 或 carrier 放出来的小兵。 */
  minion: boolean;
  /** 进场中的 Boss：不吃伤害。 */
  shield: boolean;
  dead: boolean;
  // —— 以下是内部状态 ——
  path: 'down' | 'sine' | 'arc' | 'hover' | 'dive' | 'warp' | 'kite' | 'zap';
  /** 0 进场，1 悬停 / 停顿，2 离场 / 俯冲。 */
  mode: number;
  sp: number;
  dx: number;
  x0: number;
  ax: number;
  ay: number;
  ph: number;
  dir: number;
  tm: number;
  cd: number;
  n: number;
}
export interface Boss extends Enemy {
  arche: BossArche;
  mini: boolean;
  final: boolean;
  /** 当前阶段，从 0 开始。 */
  phase: number;
  phases: number;
  cds: number[];
  spin: number;
  ring: number;
  flip: number;
}
export interface Bullet {
  id: number;
  kind: BulletKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  angle: number;
  dmg: number;
  life: number;
  tg: Enemy | null;
  /** 会自己找目标（rocket / orb / 火箭雨）。 */
  home: boolean;
  /** 穿透：已经打过的敌人 id（null = 打中就消失）。 */
  pierce: number[] | null;
  /** 范围伤害半径（巨型烟花炮），0 = 没有。 */
  aoe: number;
  /** 渲染用的图名（sx 子弹用）。 */
  skin: string;
  dead: boolean;
}
export interface EBullet {
  id: number;
  kind: EBulletKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dead: boolean;
}
export interface Pickup {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dead: boolean;
}
/** 竖直光柱：warn > 0 时只是预警，之后 on = true 持续 life 秒，期间碰到就掉血。 */
export interface Beam {
  id: number;
  x: number;
  w: number;
  /** 光柱顶端（Boss 的 y）。 */
  y: number;
  warn: number;
  life: number;
  on: boolean;
  dead: boolean;
  /** 哪个敌人打的（zapper）：它被打掉时还没亮的光柱一起消失。 */
  owner?: number;
}

/**
 * 小陷阱：wire（第一章，高压电线，整条横着往下压，留一个缺口要钻过去）、
 * gate（第二章，激光门，整条横着往下压，一闪一闪，灭的时候才能穿过去）。碰到掉一颗心；炸弹能清掉。
 */
export type TrapKind = 'wire' | 'gate';
export interface TrapDef {
  t: number;
  kind: TrapKind;
  /** 缺口中心 x（gate 不用）。 */
  gx: number;
  /** 缺口宽度（gate 不用）。 */
  gw: number;
}
export interface Trap {
  id: number;
  kind: TrapKind;
  y: number;
  vy: number;
  gx: number;
  gw: number;
  age: number;
  /** gate：亮着（碰到会掉血）；warn = 快亮了。wire 恒为 true。 */
  on: boolean;
  warn: boolean;
  dead: boolean;
}
/** 陷阱的半厚度（判定用）。 */
export const TRAP_HALF = 9;
export const WIRE_VY = 150;
export const GATE_VY = 130;
/** 激光门一轮：先灭 GATE_OFF 秒，再预警 GATE_WARN 秒，再亮 GATE_ON 秒。 */
export const GATE_OFF = 1.4;
export const GATE_WARN = 0.45;
export const GATE_ON = 0.85;
export const GATE_CYCLE = GATE_OFF + GATE_WARN + GATE_ON;
/** 第 age 秒的激光门：0 = 灭，1 = 预警，2 = 亮。 */
export function gatePhase(age: number) {
  const t = age % GATE_CYCLE;
  return t < GATE_OFF ? 0 : t < GATE_OFF + GATE_WARN ? 1 : 2;
}

export type Ev =
  | { t: 'spawn'; id: number; kind: EnemyKind }
  | { t: 'hit'; id: number; dmg: number; x: number; y: number }
  | { t: 'kill'; id: number; kind: EnemyKind; x: number; y: number; score: number; r: number }
  /** 玩家开火（约每 0.1 秒最多一次，给音效用）。 */
  | { t: 'shoot'; weapon: WeaponType; level: number }
  /** 敌人开火（同样节流）。 */
  | { t: 'ebShoot'; kind: EBulletKind; x: number; y: number }
  | { t: 'drop'; id: number; kind: PickupKind; x: number; y: number }
  | { t: 'pickup'; kind: PickupKind; x: number; y: number }
  /** 武器换了或升 / 降级了。 */
  | { t: 'weapon'; type: WeaponType; level: number; up: boolean }
  | { t: 'playerHit'; hp: number; x: number; y: number }
  | { t: 'bomb'; x: number; y: number }
  | { t: 'revive' }
  /** diver 停住瞄准，0.75 秒后俯冲。 */
  | { t: 'dash'; id: number }
  | { t: 'bossIn'; id: number; arche: BossArche; mini: boolean; final: boolean }
  | { t: 'bossPhase'; id: number; phase: number }
  | { t: 'bossDown'; id: number; x: number; y: number; mini: boolean }
  | { t: 'beamWarn'; id: number; x: number; w: number; dur: number }
  | { t: 'beam'; id: number; x: number; w: number; dur: number }
  /** 闪电：pts 是折线各点 [x0,y0,x1,y1,…]；big = 大道具的闪电风暴。 */
  | { t: 'zap'; pts: number[]; big: boolean }
  /** 巨型烟花炮的炮弹炸开。 */
  | { t: 'blast'; x: number; y: number; r: number }
  /** 吃到大道具 / 大道具用完。 */
  | { t: 'superOn'; tier: number }
  | { t: 'superOff' }
  /** warp 敌人闪到新位置。 */
  | { t: 'blink'; id: number; x: number; y: number }
  /** 陷阱出现（给预警提示和音效用）。 */
  | { t: 'trap'; id: number; kind: TrapKind }
  /** 捡到大道具，攒着的变成 n 个。 */
  | { t: 'superStock'; n: number }
  /** 变身黄金战机 / 时间到变回来。 */
  | { t: 'goldOn' }
  | { t: 'goldOff' }
  /** 屏幕中间的大字：'warning'（Boss 要来了）、'segment'（无尽模式进入第 n 段）。 */
  | { t: 'waveText'; text: 'warning' | 'segment'; n: number }
  | { t: 'won' }
  | { t: 'lost' };

export type State = 'play' | 'won' | 'lost';

// ———————————————————— 武器 ————————————————————

/** 各等级的总威力：1 级 1.0，8 级 2.75。 */
const lv = (level: number) => 1 + 0.25 * (level - 1);
const SPARK_N = [1, 2, 2, 3, 3, 4, 5, 5];
const SPARK_BIG = [0, 0, 1, 0, 1, 0, 0, 1];
const CHAKRI_N = [3, 3, 5, 5, 7, 7, 9, 9];
const CHAKRI_DEG = [18, 26, 36, 46, 54, 62, 70, 78];
const ROCKET_N = [1, 2, 2, 3, 3, 4, 4, 5];
const SPARK_EVERY = 5;
const CHAKRI_EVERY = 8;
const STREAM_EVERY = 6;
const ROCKET_EVERY = 36;
/** 相对 spark 的总秒伤：chakri 总量大但散，rocket 总量小但自己找目标。 */
const CHAKRI_TOTAL = 1.7;
const STREAM_TOTAL = 0.3;
const ROCKET_TOTAL = 0.5;
const ROCKET_SPEED = 760;
const ROCKET_TURN = 6;

// 第二章武器
/** laser：穿透，一发能打一串，所以单发总量比 spark 低。 */
const LASER_N = [1, 1, 2, 2, 3, 3, 3, 4];
const LASER_EVERY = 4;
const LASER_TOTAL = 0.78;
/** bijli：自己找最近的敌人连锁，不会打空，所以总量低一点。 */
const BIJLI_CHAIN = [2, 2, 3, 3, 4, 4, 5, 6];
const BIJLI_EVERY = 9;
const BIJLI_TOTAL = 0.95;
const BIJLI_RANGE = 1000;
const BIJLI_HOP = 280;
/** drone：环绕飞机的小无人机发追踪光球 + 机头细直射。 */
const DRONE_N = [1, 2, 2, 2, 3, 3, 4, 4];
const ORB_EVERY = 20;
const ORB_TOTAL = 0.55;
const ORB_SPEED = 900;
const DRONE_R = 74;

/** 某武器某等级的理论秒伤（每 1 点 power，全部命中）。给调数值和结算界面用。 */
export function weaponDps(type: WeaponType, level: number) {
  const base = (60 / SPARK_EVERY) * lv(level);
  switch (type) {
    case 'spark':
      return base;
    case 'chakri':
      return base * CHAKRI_TOTAL;
    case 'rocket':
      return base * (STREAM_TOTAL + ROCKET_TOTAL);
    case 'laser':
      return base * LASER_TOTAL;
    case 'bijli':
      return base * BIJLI_TOTAL;
    case 'drone':
      return base * (STREAM_TOTAL + ORB_TOTAL);
  }
}

// ———————————————————— 大道具 ————————————————————

export const SUPER_SECS = 8;
/**
 * 道具冷却（用户 2026-12-28 定：道具可以攒着自己点，用一次冷却一会儿，威力越大冷却越长，最长 20 秒）。
 * 炸弹 6 秒；大道具从开的那一刻算，第 0 档 11 秒、每档 +1 秒，第 9 档 20 秒（其中 8 秒是生效时间）。
 */
export const BOMB_CD = 6;
export const superCd = (tier: number) => Math.min(20, 11 + clamp(tier, 0, 9));
/** 大道具最多攒几个。 */
export const MAX_SUPERS = 3;
/**
 * 10 档大道具：每 10 关升一档（第 1–10 关第 0 档……第 91–100 关第 9 档），样子和威力都变。
 * dps = 每 1 点 power 的额外秒伤（主武器照常开火），越往后越猛。
 */
export const SUPERS = [
  { id: 'twin', dps: 26, desc: '火花加倍：一排大火花齐射' },
  { id: 'cyclone', dps: 30, desc: '风火轮旋风：六个风火轮绕着飞机转，挡子弹、绞敌人' },
  { id: 'rain', dps: 34, desc: '窜天猴火箭雨：两侧不停飞出追踪火箭' },
  { id: 'cannon', dps: 40, desc: '巨型烟花炮：大炮弹撞上就炸一大片' },
  { id: 'peacock', dps: 46, desc: '孔雀开屏：大扇面羽毛弹，开屏时清掉全屏子弹' },
  { id: 'megalaser', dps: 52, desc: '激光大炮：飞机正上方一道粗激光，一直烧' },
  { id: 'storm', dps: 58, desc: '闪电风暴：天上不停劈闪电，全屏敌人都挨' },
  { id: 'squad', dps: 64, desc: '无人机编队：六架僚机排成雁阵一起开火' },
  { id: 'sunbeam', dps: 70, desc: '太阳光束：超宽光柱，光柱里的子弹全部烧掉' },
  { id: 'blackhole', dps: 80, desc: '黑洞：往上飘的黑洞吸掉子弹、吞噬敌人' },
] as const;
export type SuperId = (typeof SUPERS)[number]['id'];
export const SUPER_TIERS = SUPERS.length;
/** 连续伤害（光柱、旋风、黑洞）每几步结算一次，免得每帧都冒“被打”事件。 */
const SUPER_TICK = 6;

// ———————————————————— Boss 招式 ————————————————————

type Atk =
  /** 扇形：n 发，相邻夹角 gap（弧度）；aimed 时对准玩家，否则朝下并左右交替偏一点。 */
  | {
      a: 'fan';
      n: number;
      gap: number;
      every: number;
      speed: number;
      kind: EBulletKind;
      aimed: boolean;
    }
  /** 环形：n 发均匀一圈，每次转一个偏移。 */
  | { a: 'ring'; n: number; every: number; speed: number; kind: EBulletKind }
  /** 螺旋：arms 条臂，每 every 秒各出一发，角度按 turn（弧度/秒）转。 */
  | { a: 'spiral'; arms: number; turn: number; every: number; speed: number; kind: EBulletKind }
  /** 瞄准连发：同一方向 n 发，速度递减，飞出来是一串。 */
  | { a: 'burst'; n: number; every: number; speed: number; kind: EBulletKind }
  /** 竖直光柱：lanes 道，第一道对准玩家当前位置，先预警 warn 秒。 */
  | { a: 'beam'; lanes: number; every: number }
  | { a: 'minion'; kind: MobKind; n: number; every: number }
  /** 流星雨：从屏幕顶上一排 n 颗直直落下，留一个比较宽的缝。 */
  | { a: 'rain'; n: number; every: number; speed: number; kind: EBulletKind }
  /** 子弹墙：从 Boss 身边往下推一整排，中间开一个缝（缝的位置随机）。 */
  | { a: 'wall'; n: number; every: number; speed: number; kind: EBulletKind };

const BEAM_WARN = 0.95;
const BEAM_LIFE = 0.7;
const BEAM_W = 110;

/** 每个原型至少 3 个阶段；小 Boss 只用前两个，大 Boss 用 BossDef.phases 个（raavan 4、grahan 5）。 */
const BOSS_PHASES: Record<BossArche, Atk[][]> = {
  raavan: [
    [
      { a: 'fan', n: 9, gap: 0.2, every: 1.9, speed: 230, kind: 'round', aimed: false },
      { a: 'burst', n: 3, every: 2.4, speed: 330, kind: 'small' },
    ],
    [
      { a: 'spiral', arms: 3, turn: 1.4, every: 0.22, speed: 220, kind: 'small' },
      { a: 'minion', kind: 'zig', n: 3, every: 6 },
    ],
    [
      { a: 'beam', lanes: 2, every: 3.8 },
      { a: 'ring', n: 14, every: 2.2, speed: 190, kind: 'big' },
    ],
    [
      { a: 'spiral', arms: 4, turn: -1.8, every: 0.2, speed: 230, kind: 'small' },
      { a: 'fan', n: 5, gap: 0.22, every: 1.7, speed: 280, kind: 'round', aimed: true },
      { a: 'wall', n: 12, every: 4.2, speed: 170, kind: 'round' },
    ],
  ],
  satellite: [
    [
      { a: 'beam', lanes: 1, every: 3.4 },
      { a: 'ring', n: 10, every: 2.2, speed: 200, kind: 'small' },
    ],
    [
      { a: 'beam', lanes: 2, every: 3.6 },
      { a: 'burst', n: 4, every: 1.9, speed: 340, kind: 'small' },
    ],
    [
      { a: 'spiral', arms: 3, turn: 1.6, every: 0.2, speed: 230, kind: 'small' },
      { a: 'beam', lanes: 2, every: 4 },
    ],
  ],
  comet: [
    [
      { a: 'fan', n: 3, gap: 0.22, every: 1.5, speed: 310, kind: 'small', aimed: true },
      { a: 'rain', n: 7, every: 3, speed: 240, kind: 'round' },
    ],
    [
      { a: 'rain', n: 8, every: 2.8, speed: 250, kind: 'round' },
      { a: 'ring', n: 10, every: 2.6, speed: 190, kind: 'small' },
    ],
    [
      { a: 'rain', n: 10, every: 2, speed: 290, kind: 'round' },
      { a: 'burst', n: 4, every: 1.7, speed: 350, kind: 'small' },
    ],
  ],
  ufo: [
    [
      { a: 'minion', kind: 'warp', n: 2, every: 5.5 },
      { a: 'burst', n: 3, every: 1.8, speed: 330, kind: 'small' },
    ],
    [
      { a: 'spiral', arms: 3, turn: -1.5, every: 0.22, speed: 220, kind: 'small' },
      { a: 'minion', kind: 'warp', n: 1, every: 6 },
    ],
    [
      { a: 'spiral', arms: 4, turn: 1.2, every: 0.26, speed: 220, kind: 'small' },
      { a: 'fan', n: 5, gap: 0.24, every: 1.8, speed: 270, kind: 'round', aimed: true },
    ],
  ],
  golem: [
    [
      { a: 'ring', n: 12, every: 2.4, speed: 160, kind: 'big' },
      { a: 'minion', kind: 'rock', n: 1, every: 5 },
    ],
    [
      { a: 'wall', n: 11, every: 3.4, speed: 180, kind: 'round' },
      { a: 'fan', n: 5, gap: 0.22, every: 1.6, speed: 280, kind: 'round', aimed: true },
    ],
    [
      { a: 'wall', n: 12, every: 3, speed: 190, kind: 'round' },
      { a: 'ring', n: 12, every: 2.6, speed: 170, kind: 'big' },
    ],
  ],
  grahan: [
    [
      { a: 'ring', n: 14, every: 2.1, speed: 200, kind: 'round' },
      { a: 'burst', n: 4, every: 2, speed: 340, kind: 'small' },
    ],
    [
      { a: 'spiral', arms: 2, turn: 2, every: 0.16, speed: 240, kind: 'small' },
      { a: 'beam', lanes: 1, every: 3.8 },
    ],
    [
      { a: 'wall', n: 12, every: 3.6, speed: 180, kind: 'round' },
      { a: 'minion', kind: 'warp', n: 2, every: 6 },
    ],
    [
      { a: 'rain', n: 8, every: 2.6, speed: 250, kind: 'round' },
      { a: 'fan', n: 5, gap: 0.22, every: 2, speed: 260, kind: 'round', aimed: true },
    ],
    [
      { a: 'spiral', arms: 4, turn: 1.3, every: 0.22, speed: 230, kind: 'small' },
      { a: 'beam', lanes: 2, every: 4.2 },
      { a: 'ring', n: 12, every: 2.8, speed: 170, kind: 'big' },
    ],
  ],
  chimney: [
    [
      { a: 'fan', n: 5, gap: 0.2, every: 1.6, speed: 250, kind: 'round', aimed: true },
      { a: 'burst', n: 3, every: 2.7, speed: 330, kind: 'small' },
    ],
    [
      { a: 'ring', n: 12, every: 2.0, speed: 210, kind: 'round' },
      { a: 'fan', n: 3, gap: 0.24, every: 1.3, speed: 290, kind: 'small', aimed: true },
    ],
    [
      { a: 'beam', lanes: 1, every: 3.6 },
      { a: 'ring', n: 10, every: 2.3, speed: 220, kind: 'round' },
      { a: 'burst', n: 4, every: 2.1, speed: 340, kind: 'small' },
    ],
  ],
  pankha: [
    [{ a: 'spiral', arms: 2, turn: 1.7, every: 0.17, speed: 230, kind: 'small' }],
    [
      { a: 'spiral', arms: 3, turn: -1.3, every: 0.24, speed: 220, kind: 'small' },
      { a: 'minion', kind: 'puff', n: 2, every: 4.5 },
    ],
    [
      { a: 'spiral', arms: 2, turn: 2.3, every: 0.15, speed: 250, kind: 'small' },
      { a: 'ring', n: 10, every: 2.8, speed: 170, kind: 'big' },
    ],
  ],
  genset: [
    [
      { a: 'burst', n: 4, every: 1.9, speed: 330, kind: 'small' },
      { a: 'beam', lanes: 1, every: 4.2 },
    ],
    [
      { a: 'beam', lanes: 2, every: 3.7 },
      { a: 'fan', n: 5, gap: 0.22, every: 1.7, speed: 250, kind: 'round', aimed: true },
    ],
    [
      { a: 'beam', lanes: 3, every: 3.5 },
      { a: 'ring', n: 12, every: 2.1, speed: 210, kind: 'round' },
    ],
  ],
  tanker: [
    [
      { a: 'minion', kind: 'zig', n: 3, every: 5 },
      { a: 'fan', n: 7, gap: 0.26, every: 1.8, speed: 230, kind: 'round', aimed: false },
    ],
    [
      { a: 'minion', kind: 'gunner', n: 1, every: 7 },
      { a: 'ring', n: 14, every: 2.2, speed: 200, kind: 'round' },
    ],
    [
      { a: 'spiral', arms: 2, turn: 1.5, every: 0.2, speed: 230, kind: 'small' },
      { a: 'fan', n: 5, gap: 0.2, every: 1.9, speed: 270, kind: 'round', aimed: true },
    ],
  ],
  kabaad: [
    [
      { a: 'ring', n: 10, every: 2.3, speed: 160, kind: 'big' },
      { a: 'burst', n: 3, every: 1.6, speed: 320, kind: 'small' },
    ],
    [
      { a: 'fan', n: 3, gap: 0.2, every: 1.25, speed: 300, kind: 'small', aimed: true },
      { a: 'minion', kind: 'mine', n: 2, every: 6 },
    ],
    [
      { a: 'spiral', arms: 4, turn: 0.9, every: 0.32, speed: 190, kind: 'round' },
      { a: 'beam', lanes: 1, every: 4.4 },
    ],
  ],
};
/** Boss 各阶段有哪些招（给渲染层 / 文档看）。 */
export function bossAttacks(arche: BossArche, phase: number): string[] {
  return (BOSS_PHASES[arche][phase] ?? []).map((a) => a.a);
}

/** Boss 怎么移动：sway 左右慢晃（默认）、eight 画 8 字、sweep 左右猛冲。 */
const BOSS_MOVE: Partial<Record<BossArche, 'eight' | 'sweep'>> = {
  comet: 'sweep',
  ufo: 'eight',
  grahan: 'eight',
};

/** 激光探头打的光柱宽度。 */
const ZAP_W = 34;
const HOVER_TIME: Partial<Record<MobKind, number>> = { gunner: 5, spinner: 7, carrier: 13 };
const DOWN = Math.PI / 2;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function compact<T extends { dead: boolean }>(list: T[]) {
  let j = 0;
  for (let i = 0; i < list.length; i++) {
    const o = list[i]!;
    if (!o.dead) list[j++] = o;
  }
  list.length = j;
}

interface Spawn {
  at: number;
  kind: MobKind;
  x: number;
  y: number;
  wave: WaveDef;
  carry: PickupKind | null;
  ph: number;
}

export class World {
  stage: StageDef;
  /** 无尽模式当前第几段（从 0 开始）；战役模式恒为 0。 */
  segment = 0;
  state: State = 'play';
  time = 0;
  /** 当前关（段）内的时间：场上清空时会往前跳到下一波。 */
  stageT = 0;
  score = 0;
  /** 玩家被打中的次数。 */
  hits = 0;
  kills = 0;
  bombs = FREE_BOMBS;
  player: Player = { x: W / 2, y: H - 240, hp: MAX_HP, invuln: 0 };
  /** 选的飞机。 */
  readonly ship: ShipId;
  /** 这架飞机的判定点半径、血量上限。 */
  readonly pr: number;
  readonly maxHp: number;
  private readonly dmgK: number;
  weapon: { type: WeaponType; level: number } = { type: 'spark', level: 2 };
  enemies: Enemy[] = [];
  /** 玩家子弹。 */
  bullets: Bullet[] = [];
  /** 敌弹。 */
  ebullets: EBullet[] = [];
  pickups: Pickup[] = [];
  beams: Beam[] = [];
  traps: Trap[] = [];
  /** 场上的 Boss（它同时也在 enemies 里，kind = 'boss'）。 */
  boss: Boss | null = null;
  /** 大道具还剩几秒（0 = 没开）和档位。 */
  superT = 0;
  /** 黄金战机试驾还剩几秒（0 = 没在试驾）。 */
  goldT = 0;
  private goldDone = false;
  /** 攒着还没用的大道具（每个记着档位）。 */
  supers: number[] = [];
  /** 炸弹、大道具还要冷却几秒，和这次冷却一共几秒（画按钮上的进度圈用）。 */
  bombCd = 0;
  bombCdMax = BOMB_CD;
  superCdT = 0;
  superCdMax = 1;
  superTier = -1;
  /** 给渲染层画的：大道具的环绕物 / 僚机（风火轮旋风、无人机编队）的位置。 */
  orbs: { x: number; y: number }[] = [];
  /** drone 武器的小无人机位置（别的武器时是空的）。 */
  drones: { x: number; y: number }[] = [];
  /** 大道具光柱（激光大炮 / 太阳光束）：中心 x、宽度；null = 没有。 */
  column: { x: number; w: number } | null = null;
  /** 黑洞：null = 没有。 */
  hole: { x: number; y: number; r: number } | null = null;

  private readonly endless: EndlessGen | null;
  private rng: Rng;
  private nextId = 1;
  private tick = 0;
  private ev: Ev[] = [];
  private waveIdx = 0;
  private trapIdx = 0;
  private spawns: Spawn[] = [];
  private bossState: 'none' | 'warn' | 'in' | 'done' = 'none';
  private bossWait = 0;
  private ending = -1;
  private lastShootEv = -99;
  private lastEbEv = -99;
  private superTick = 0;

  constructor(stage: StageDef | null, endless: EndlessGen | null = null, ship: ShipId = 'truck') {
    this.endless = endless;
    const sd = SHIPS[ship] ?? SHIPS.truck;
    this.ship = SHIPS[ship] ? ship : 'truck';
    this.pr = sd.r;
    this.maxHp = sd.hp;
    this.dmgK = sd.dmg;
    this.bombs = sd.bombs;
    this.player.hp = sd.hp;
    const first = stage ?? endless?.(0);
    if (!first) throw new Error('World needs a stage or an endless generator');
    this.stage = first;
    this.rng = makeRng(first.seed);
    this.bossState = first.boss ? 'none' : 'done';
    this.weapon.type = CH_WEAPONS[first.chapter]![0]!;
  }

  /** 这一章能用的三种武器。 */
  get weapons() {
    return CH_WEAPONS[this.stage.chapter]!;
  }

  get isEndless() {
    return this.endless !== null;
  }
  /** 还剩几秒无敌（= player.invuln）。 */
  get invuln() {
    return this.player.invuln;
  }
  /** 当前武器的每发伤害基数（= stage.power）。 */
  get power() {
    return this.stage.power;
  }

  /** 3 星 = 一次没被打中；2 星 = 只被打中 1 次；其余 1 星。没过关 0 星。 */
  stars() {
    if (this.state !== 'won') return 0;
    return this.hits === 0 ? 3 : this.hits === 1 ? 2 : 1;
  }
  /** 过关奖励：剩余血量 × 100，一次没被打中再 +300。 */
  clearBonus() {
    return this.player.hp * SCORE.clearPerHp + (this.hits === 0 ? SCORE.noHit : 0);
  }
  /** 结算分：过关时 = score + 过关奖励；没过关 / 无尽模式 = score。 */
  finalScore() {
    return this.score + (this.state === 'won' ? this.clearBonus() : 0);
  }

  /** 伤害倍率：飞机自己的 × 黄金战机试驾。 */
  private get atk() {
    return this.dmgK * (this.goldT > 0 ? GOLD_DMG : 1);
  }

  // ———————————————————— 外部操作 ————————————————————

  /** 放炸弹（Mega Anaar）。事件会跟下一次 step 一起返回。 */
  useBomb(): boolean {
    if (this.state !== 'play' || this.bombs <= 0 || this.bombCd > 0) return false;
    this.bombs--;
    this.bombCd = this.bombCdMax = BOMB_CD;
    const p = this.player;
    this.ev.push({ t: 'bomb', x: p.x, y: p.y });
    this.clearThreats();
    const dmg = Math.round(REF_DPS * this.stage.power * this.stage.hpK * BOMB_SEC);
    for (const e of [...this.enemies]) {
      if (e.dead || e.y < -e.r || e.shield) continue;
      this.damage(e, e.kind === 'boss' ? Math.ceil(e.maxHp * BOMB_BOSS_FRAC) : dmg, e.x, e.y, true);
    }
    p.invuln = Math.max(p.invuln, INVULN_BOMB);
    return true;
  }
  /** 现在能不能放大道具：有攒着的、不在冷却、上一个已经放完。 */
  canSuper() {
    return (
      this.state === 'play' && this.supers.length > 0 && this.superCdT <= 0 && this.superT <= 0
    );
  }
  /** 放一个攒着的大道具（先放档位最高的）。 */
  useSuper(): boolean {
    if (!this.canSuper()) return false;
    let k = 0;
    for (let i = 1; i < this.supers.length; i++) if (this.supers[i]! > this.supers[k]!) k = i;
    const tier = this.supers.splice(k, 1)[0]!;
    this.startSuper(tier);
    this.superCdT = this.superCdMax = superCd(tier);
    return true;
  }
  addBombs(n: number) {
    this.bombs = clamp(this.bombs + n, 0, MAX_BOMBS);
  }
  /** 复活：满血、清弹、3 秒无敌。次数上限由场景管。 */
  revive() {
    if (this.state !== 'lost') return false;
    this.state = 'play';
    this.player.hp = this.maxHp;
    this.player.invuln = INVULN_REVIVE;
    this.clearThreats();
    this.ev.push({ t: 'revive' });
    return true;
  }

  // ———————————————————— 主循环 ————————————————————

  /** 推进一个 DT。target 是手指对应的场地坐标（null = 没按着，飞机不动）。 */
  step(target: { x: number; y: number } | null): Ev[] {
    if (this.state !== 'play') return this.flush();
    this.tick++;
    this.time += DT;
    this.stageT += DT;
    const p = this.player;
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - DT);
    if (this.bombCd > 0) this.bombCd = Math.max(0, this.bombCd - DT);
    if (this.superCdT > 0) this.superCdT = Math.max(0, this.superCdT - DT);
    if (this.goldT > 0) {
      this.goldT = Math.max(0, this.goldT - DT);
      if (this.goldT === 0) this.ev.push({ t: 'goldOff' });
    }
    if (target) {
      const dx = target.x - p.x;
      const dy = target.y - p.y;
      const d = Math.hypot(dx, dy);
      const max = PLAYER_SPEED * DT;
      const k = d > max ? max / d : 1;
      p.x = clamp(p.x + dx * k, 24, W - 24);
      p.y = clamp(p.y + dy * k, 60, H - 40);
    }
    this.runWaves();
    if (this.ending < 0) {
      this.fire();
      if (this.superT > 0) this.runSuper();
    }
    this.moveBullets();
    this.moveEnemies();
    this.moveEBullets();
    this.moveBeams();
    this.moveTraps();
    this.movePickups();
    compact(this.enemies);
    compact(this.bullets);
    compact(this.ebullets);
    compact(this.pickups);
    compact(this.beams);
    compact(this.traps);
    this.checkPlayerHit();
    this.checkClear();
    return this.flush();
  }

  private flush() {
    const out = this.ev;
    this.ev = [];
    return out;
  }

  // ———————————————————— 波次 ————————————————————

  private runWaves() {
    const waves = this.stage.waves;
    // 场上空了就别干等
    if (
      this.waveIdx < waves.length &&
      this.enemies.length === 0 &&
      this.spawns.length === 0 &&
      waves[this.waveIdx]!.t - this.stageT > 1.2
    )
      this.stageT = waves[this.waveIdx]!.t - 1.2;
    while (this.waveIdx < waves.length && waves[this.waveIdx]!.t <= this.stageT)
      this.launch(waves[this.waveIdx++]!);
    const g = this.stage.goldAt;
    if (g !== null && !this.goldDone && this.stageT >= g) {
      this.goldDone = true;
      this.drop('gold', W / 2, 40);
    }
    const traps = this.stage.traps;
    while (this.trapIdx < traps.length && traps[this.trapIdx]!.t <= this.stageT) {
      const d = traps[this.trapIdx++]!;
      const tr: Trap = {
        id: this.nextId++,
        kind: d.kind,
        y: -20,
        vy: (d.kind === 'wire' ? WIRE_VY : GATE_VY) * Math.min(1.2, this.stage.bulletSpeed),
        gx: d.gx,
        gw: d.gw,
        age: 0,
        on: d.kind === 'wire',
        warn: false,
        dead: false,
      };
      this.traps.push(tr);
      this.ev.push({ t: 'trap', id: tr.id, kind: tr.kind });
    }
    if (this.spawns.length) {
      let j = 0;
      for (const s of this.spawns) {
        if (s.at <= this.stageT) this.spawnMob(s.kind, s.x, s.y, s.wave, s.carry, s.ph);
        else this.spawns[j++] = s;
      }
      this.spawns.length = j;
    }
    // Boss：波次放完、场上清空（或等了 8 秒）就预警，1.6 秒后进场
    if (this.bossState === 'none' && this.waveIdx >= waves.length && this.spawns.length === 0) {
      this.bossWait += DT;
      if (this.enemies.length === 0 || this.bossWait > 8) {
        this.bossState = 'warn';
        this.bossWait = 1.6;
        this.ev.push({ t: 'waveText', text: 'warning', n: this.stage.n });
      }
    } else if (this.bossState === 'warn') {
      this.bossWait -= DT;
      if (this.bossWait <= 0) this.spawnBoss(this.stage.boss!);
    }
  }

  private launch(w: WaveDef) {
    const n = w.count;
    const mid = (n - 1) / 2;
    const carryAt = Math.floor(mid);
    const ph = this.rng.range(0, Math.PI * 2);
    for (let i = 0; i < n; i++) {
      let x = w.x;
      let y = -40;
      let at = 0;
      switch (w.form) {
        case 'line':
          x = w.x + (i - mid) * w.spread;
          break;
        case 'vee':
          // 中间那架打头，两翼依次晚一点
          x = w.x + (i - mid) * w.spread;
          at = Math.abs(i - mid) * 0.22;
          break;
        case 'column':
        case 'snake':
          at = i * w.gap;
          break;
        case 'arc':
          x = w.side < 0 ? -30 : W + 30;
          y = w.y;
          at = i * w.gap;
          break;
        case 'diag':
          x = w.side < 0 ? 70 : W - 70;
          at = i * w.gap;
          break;
        case 'scatter':
          x = this.rng.range(70, W - 70);
          at = i * w.gap;
          break;
      }
      this.spawns.push({
        at: this.stageT + at,
        kind: w.kind,
        x: clamp(x, w.form === 'arc' ? -40 : 40, w.form === 'arc' ? W + 40 : W - 40),
        y,
        wave: w,
        carry: i === carryAt ? w.drop : null,
        ph,
      });
    }
  }

  private mobHp(kind: MobKind, hpMul: number) {
    const s = this.stage;
    return Math.max(1, Math.round(REF_DPS * s.power * KINDS[kind].hp * s.hpK * hpMul));
  }

  private makeEnemy(kind: EnemyKind, x: number, y: number, r: number, hp: number): Enemy {
    return {
      id: this.nextId++,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      r,
      hp,
      maxHp: hp,
      angle: DOWN,
      age: 0,
      score: 0,
      carry: null,
      minion: false,
      shield: false,
      dead: false,
      path: 'down',
      mode: 0,
      sp: 0,
      dx: 0,
      x0: x,
      ax: x,
      ay: 0,
      ph: 0,
      dir: 1,
      tm: 0,
      cd: 0,
      n: 0,
    };
  }

  private spawnMob(
    kind: MobKind,
    x: number,
    y: number,
    w: WaveDef | null,
    carry: PickupKind | null,
    ph: number,
  ) {
    const k = KINDS[kind];
    const e = this.makeEnemy(kind, x, y, k.r, this.mobHp(kind, w?.hpMul ?? 1));
    const s = this.stage;
    e.score = k.score;
    e.carry = carry;
    e.ph = ph;
    const form = w?.form ?? 'line';
    switch (kind) {
      case 'puff':
      case 'zig': {
        e.sp = kind === 'puff' ? 200 : 170;
        if (form === 'arc') {
          e.path = 'arc';
          e.dir = w!.side;
          e.sp = 280;
        } else if (form === 'diag') {
          e.dx = -w!.side * 125;
        } else if (kind === 'zig' || form === 'snake') {
          e.path = 'sine';
          // 一串里每架出生时间不同、相位相同，飞出来就是一条蛇
          e.ph = form === 'snake' ? 0 : ph + x * 0.01;
          e.dx = form === 'snake' ? 150 : 90;
          e.x0 = clamp(x, 60 + e.dx, W - 60 - e.dx);
        }
        // 偶尔顺手打一发
        e.cd = this.rng.next() < s.pester ? this.rng.range(0.9, 2.2) : Infinity;
        break;
      }
      case 'gunner':
      case 'spinner':
      case 'carrier':
        e.path = 'hover';
        e.ax = x;
        e.ay = (w?.y ?? 260) + this.rng.range(-20, 20);
        e.tm = HOVER_TIME[kind]!;
        e.cd = kind === 'carrier' ? 1.2 : this.rng.range(0.5, 1.1);
        break;
      case 'diver':
        e.path = 'dive';
        e.ay = (w?.y ?? 200) + this.rng.range(-40, 40);
        break;
      case 'tank':
        e.sp = 46;
        e.cd = 1.6;
        break;
      case 'mine':
        e.sp = 88;
        e.dx = this.rng.range(-28, 28);
        break;
      case 'rock':
        // 斜着砸下来：从哪边进就往另一边偏
        e.sp = 150 + this.rng.range(0, 40);
        e.dx = (x < W / 2 ? 1 : -1) * this.rng.range(30, 90);
        e.cd = Infinity;
        break;
      case 'shard':
        e.sp = 200;
        e.cd = Infinity;
        break;
      case 'warp':
        // 不从顶上飞进来：直接闪现在上半场
        e.path = 'warp';
        e.x = clamp(x, 70, W - 70);
        e.y = (w?.y ?? 240) + this.rng.range(-40, 60);
        e.tm = 1.6;
        e.cd = 0.8;
        break;
      case 'kite': {
        // 从一侧横着荡进来：side -1 从左边进
        e.path = 'kite';
        e.dir = (w?.side ?? 1) < 0 ? 1 : -1;
        e.x = e.dir > 0 ? -40 : W + 40;
        e.ay = (w?.y ?? 260) + this.rng.range(-30, 30);
        e.y = e.ay;
        e.sp = 175 + this.rng.range(0, 30);
        e.cd = 0.9;
        break;
      }
      case 'zapper':
        e.path = 'zap';
        e.ay = (w?.y ?? 220) + this.rng.range(-20, 30);
        e.cd = 1.3;
        break;
    }
    this.enemies.push(e);
    this.ev.push({ t: 'spawn', id: e.id, kind });
    return e;
  }

  private spawnBoss(def: BossDef) {
    const s = this.stage;
    const hp = Math.max(1, Math.round(REF_DPS * s.power * def.hpSec * s.hpK));
    const r = def.final
      ? BOSS_R.final
      : def.mini
        ? BOSS_R.mini
        : def.phases && def.phases > 3
          ? BOSS_R.huge
          : BOSS_R.big;
    const base = this.makeEnemy('boss', W / 2, -140, r, hp);
    const b: Boss = {
      ...base,
      arche: def.arche,
      mini: def.mini,
      final: !!def.final,
      phase: 0,
      phases: Math.min(BOSS_PHASES[def.arche].length, def.phases ?? (def.mini ? 2 : 3)),
      cds: [],
      spin: 0,
      ring: 0,
      flip: 1,
    };
    b.score = def.final ? SCORE.finalBoss : def.mini ? SCORE.miniBoss : SCORE.boss;
    b.shield = true;
    this.boss = b;
    this.bossState = 'in';
    this.enemies.push(b);
    this.ev.push({ t: 'spawn', id: b.id, kind: 'boss' });
    this.ev.push({ t: 'bossIn', id: b.id, arche: b.arche, mini: b.mini, final: b.final });
  }

  // ———————————————————— 玩家开火 ————————————————————

  private shot(
    kind: BulletKind,
    x: number,
    y: number,
    ang: number,
    speed: number,
    r: number,
    dmg: number,
  ) {
    this.bullets.push({
      id: this.nextId++,
      kind,
      x,
      y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      r,
      angle: ang,
      dmg: Math.max(1, Math.round(dmg)),
      life: 2.4,
      tg: null,
      home: kind === 'rocket' || kind === 'orb',
      pierce: kind === 'laser' ? [] : null,
      aoe: 0,
      skin: '',
      dead: false,
    });
    return this.bullets[this.bullets.length - 1]!;
  }

  private fire() {
    const { type, level } = this.weapon;
    const p = this.player;
    const pw = this.stage.power * this.atk;
    const L = level - 1;
    const total = lv(level);
    let fired = false;
    // 试驾时翼下多两发金弹，拿什么武器都有
    if (this.goldT > 0 && this.tick % SPARK_EVERY === 0) {
      for (const s of [-1, 1])
        this.shot('spark', p.x + s * 44, p.y - 10, -DOWN, 1500, 9, pw * total * GOLD_SIDE);
      fired = true;
    }
    if (type === 'spark') {
      if (this.tick % SPARK_EVERY === 0) {
        const n = SPARK_N[L]!;
        const big = SPARK_BIG[L] === 1;
        for (let i = 0; i < n; i++)
          this.shot(
            'spark',
            p.x + (i - (n - 1) / 2) * 18,
            p.y - 40,
            -DOWN,
            1500,
            big ? 9 : 6,
            (pw * total) / n,
          );
        fired = true;
      }
    } else if (type === 'chakri') {
      if (this.tick % CHAKRI_EVERY === 0) {
        const n = CHAKRI_N[L]!;
        const spread = (CHAKRI_DEG[L]! * Math.PI) / 180;
        const dmg = (pw * total * CHAKRI_TOTAL * CHAKRI_EVERY) / SPARK_EVERY / n;
        for (let i = 0; i < n; i++)
          this.shot(
            'chakri',
            p.x,
            p.y - 36,
            -DOWN + (i / (n - 1) - 0.5) * spread,
            1200,
            L % 2 ? 9 : 7,
            dmg,
          );
        fired = true;
      }
    } else if (type === 'laser') {
      if (this.tick % LASER_EVERY === 0) {
        const n = LASER_N[L]!;
        const dmg = (pw * total * LASER_TOTAL * LASER_EVERY) / SPARK_EVERY / n;
        for (let i = 0; i < n; i++)
          this.shot('laser', p.x + (i - (n - 1) / 2) * 26, p.y - 46, -DOWN, 2300, 6 + L * 0.6, dmg);
        fired = true;
      }
    } else if (type === 'bijli') {
      if (this.tick % BIJLI_EVERY === 0) {
        const n = BIJLI_CHAIN[L]!;
        const dmg = (pw * total * BIJLI_TOTAL * BIJLI_EVERY) / SPARK_EVERY;
        if (!this.chain(p.x, p.y - 50, n, dmg, BIJLI_RANGE, false))
          this.shot('stream', p.x, p.y - 40, -DOWN, 1500, 5, dmg / n);
        fired = true;
      }
    } else if (type === 'drone') {
      const n = DRONE_N[L]!;
      this.orbitDrones(n);
      if (this.tick % STREAM_EVERY === 0) {
        const dmg = (pw * total * STREAM_TOTAL * STREAM_EVERY) / SPARK_EVERY;
        this.shot('stream', p.x, p.y - 40, -DOWN, 1500, 5, dmg);
        fired = true;
      }
      if (this.tick % ORB_EVERY === 0) {
        const dmg = (pw * total * ORB_TOTAL * ORB_EVERY) / SPARK_EVERY / n;
        for (const o of this.drones) this.shot('orb', o.x, o.y, -DOWN, ORB_SPEED, 8, dmg);
        fired = true;
      }
    } else {
      if (this.tick % STREAM_EVERY === 0) {
        const n = level >= 4 ? 2 : 1;
        const dmg = (pw * total * STREAM_TOTAL * STREAM_EVERY) / SPARK_EVERY / n;
        for (let i = 0; i < n; i++)
          this.shot('stream', p.x + (i - (n - 1) / 2) * 20, p.y - 40, -DOWN, 1500, 5, dmg);
        fired = true;
      }
      if (this.tick % ROCKET_EVERY === 0) {
        const n = ROCKET_N[L]!;
        const dmg = (pw * total * ROCKET_TOTAL * ROCKET_EVERY) / SPARK_EVERY / n;
        for (let i = 0; i < n; i++) {
          const off = n === 1 ? 0 : (i / (n - 1) - 0.5) * 2;
          this.shot('rocket', p.x + off * 26, p.y - 20, -DOWN + off * 0.9, ROCKET_SPEED, 9, dmg);
        }
        fired = true;
      }
    }
    if (type !== 'drone') this.drones.length = 0;
    if (fired && this.tick - this.lastShootEv >= 6) {
      this.lastShootEv = this.tick;
      this.ev.push({ t: 'shoot', weapon: type, level });
    }
  }

  private nearest(x: number, y: number): Enemy | null {
    let best: Enemy | null = null;
    let bd = Infinity;
    for (const e of this.enemies) {
      if (e.dead || e.shield || e.y < 0 || e.y > H) continue;
      const d = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  /** 连锁闪电：从 (x, y) 找 range 内最近的敌人，再一跳一跳连到 n 个。没有目标返回 false。 */
  private chain(x: number, y: number, n: number, dmg: number, range: number, big: boolean) {
    const pts = [x, y];
    const hit: Enemy[] = [];
    let cx = x;
    let cy = y;
    let lim = range;
    for (let k = 0; k < n; k++) {
      let best: Enemy | null = null;
      let bd = lim * lim;
      for (const e of this.enemies) {
        if (e.dead || e.shield || e.y < 0 || e.y > H || hit.includes(e)) continue;
        if (k === 0 && e.y > y) continue;
        const d = (e.x - cx) * (e.x - cx) + (e.y - cy) * (e.y - cy);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      if (!best) break;
      hit.push(best);
      pts.push(Math.round(best.x), Math.round(best.y));
      cx = best.x;
      cy = best.y;
      lim = BIJLI_HOP;
    }
    if (!hit.length) return false;
    this.ev.push({ t: 'zap', pts, big });
    // dmg 是整条链的总量：连到的少，每个分得多（但最多分一半，链长还是有用）
    const each = dmg / Math.max(hit.length, n * 0.5);
    for (const e of hit) this.damage(e, Math.max(1, Math.round(each)), e.x, e.y, false);
    return true;
  }

  /** drone 武器：n 架小无人机绕着飞机转。 */
  private orbitDrones(n: number) {
    const p = this.player;
    const d = this.drones;
    d.length = n;
    for (let i = 0; i < n; i++) {
      const a = this.time * 2.6 + (i / n) * Math.PI * 2;
      d[i] = { x: p.x + Math.cos(a) * DRONE_R, y: p.y + Math.sin(a) * DRONE_R * 0.6 };
    }
  }

  // ———————————————————— 大道具 ————————————————————

  private startSuper(tier: number) {
    this.superTier = clamp(tier, 0, SUPER_TIERS - 1);
    this.superT = SUPER_SECS;
    this.superTick = 0;
    const p = this.player;
    p.invuln = Math.max(p.invuln, 1);
    // 孔雀开屏、太阳光束、黑洞：一开就清屏
    if (this.superTier === 4 || this.superTier >= 8) this.clearThreats();
    this.ev.push({ t: 'superOn', tier: this.superTier });
  }

  private endSuper() {
    this.superT = 0;
    this.orbs.length = 0;
    this.column = null;
    this.hole = null;
    this.ev.push({ t: 'superOff' });
  }

  /** 每步跑一次：按档位放大道具的子弹 / 光柱 / 闪电 / 黑洞。 */
  private runSuper() {
    this.superT -= DT;
    if (this.superT <= 0) {
      this.endSuper();
      return;
    }
    const tk = this.superTick++;
    const p = this.player;
    const sup = SUPERS[this.superTier]!;
    /** 每 1 步的伤害量（按 dps 算）。 */
    const per = this.stage.power * this.atk * sup.dps * DT;
    const every = (n: number) => tk % n === 0;
    const sx = (
      x: number,
      y: number,
      ang: number,
      sp: number,
      r: number,
      dmg: number,
      skin: string,
    ) => {
      const b = this.shot('sx', x, y, ang, sp, r, dmg);
      b.skin = skin;
      return b;
    };
    switch (sup.id) {
      case 'twin': {
        if (every(5))
          for (let i = 0; i < 6; i++)
            sx(p.x + (i - 2.5) * 22, p.y - 50, -DOWN, 1600, 10, (per * 5) / 6, 'sx_twin');
        break;
      }
      case 'cyclone': {
        this.ring6(p.x, p.y, 112, 5.5, 6);
        if (every(SUPER_TICK)) this.orbHits(36, per * SUPER_TICK * 0.5);
        // 六个风火轮轮流往前甩出小风火轮
        if (every(4)) {
          const o = this.orbs[(tk / 4) % 6]!;
          sx(o.x, o.y, -DOWN + (o.x - p.x) / 600, 1150, 10, per * 4 * 0.9, 'b_chakri');
        }
        break;
      }
      case 'rain': {
        if (every(5)) {
          const side = (tk / 5) % 2 ? 1 : -1;
          const b = sx(
            p.x + side * 60,
            p.y,
            -DOWN + side * 0.7,
            ROCKET_SPEED,
            10,
            per * 5,
            'sx_rocket',
          );
          b.home = true;
        }
        break;
      }
      case 'cannon': {
        if (every(24)) {
          const b = sx(p.x, p.y - 60, -DOWN, 950, 20, per * 24 * 0.35, 'sx_shell');
          b.aoe = 170;
          b.life = 0.75;
        }
        break;
      }
      case 'peacock': {
        if (every(7)) {
          const n = 11;
          for (let i = 0; i < n; i++)
            sx(
              p.x,
              p.y - 40,
              -DOWN + (i / (n - 1) - 0.5) * 1.5,
              1150,
              11,
              ((per * 7) / n) * 2.2,
              'sx_feather',
            );
        }
        if (every(60)) this.clearThreats();
        break;
      }
      case 'megalaser':
      case 'sunbeam': {
        const wide = sup.id === 'sunbeam';
        this.column = { x: p.x, w: wide ? 230 : 130 };
        if (every(SUPER_TICK)) this.columnHits(per * SUPER_TICK, wide);
        break;
      }
      case 'storm': {
        if (every(18)) {
          let n = 0;
          for (const e of this.enemies) {
            if (e.dead || e.shield || e.y < 0 || e.y > p.y || n >= 12) continue;
            n++;
            this.ev.push({
              t: 'zap',
              pts: [Math.round(e.x + this.rng.range(-80, 80)), 0, Math.round(e.x), Math.round(e.y)],
              big: true,
            });
            this.damage(
              e,
              Math.max(1, Math.round((per * 18) / Math.max(1, Math.min(4, n)))),
              e.x,
              e.y,
              false,
            );
          }
          if (n === 0)
            this.ev.push({
              t: 'zap',
              pts: [
                Math.round(this.rng.range(80, W - 80)),
                0,
                Math.round(this.rng.range(80, W - 80)),
                Math.round(p.y - 300),
              ],
              big: true,
            });
        }
        break;
      }
      case 'squad': {
        // 六架僚机排成雁阵跟在两侧
        const o = this.orbs;
        o.length = 6;
        for (let i = 0; i < 6; i++) {
          const side = i % 2 ? 1 : -1;
          const k = Math.floor(i / 2) + 1;
          o[i] = { x: clamp(p.x + side * k * 62, 20, W - 20), y: p.y + k * 34 };
        }
        if (every(6))
          for (const q of o) {
            const b = sx(q.x, q.y - 20, -DOWN, 1500, 8, (per * 6) / 6, 'sx_orb');
            b.home = tk % 12 === 0;
          }
        break;
      }
      case 'blackhole': {
        // 黑洞从飞机前方生成，往上飘，并慢慢被最近的敌人（或 Boss）吸过去
        if (!this.hole || this.hole.y < -100 || every(132))
          this.hole = { x: p.x, y: p.y - 380, r: 190 };
        const h = this.hole;
        const tg = this.boss && !this.boss.shield ? this.boss : this.nearest(h.x, h.y);
        h.y -= (tg && Math.abs(tg.y - h.y) < 40 ? 0 : 170) * DT;
        if (tg) h.x += (tg.x - h.x) * 0.04;
        for (const b of this.ebullets) {
          const dx = h.x - b.x;
          const dy = h.y - b.y;
          if (dx * dx + dy * dy < h.r * h.r * 1.3) b.dead = true;
        }
        if (every(SUPER_TICK)) {
          const dmg = per * SUPER_TICK;
          for (const e of [...this.enemies]) {
            if (e.dead || e.shield) continue;
            const dx = h.x - e.x;
            const dy = h.y - e.y;
            const d = Math.hypot(dx, dy);
            if (d > h.r + e.r) continue;
            // 小怪被吸过去
            if (e.kind !== 'boss' && d > 1) {
              e.x += (dx / d) * 16;
              e.y += (dy / d) * 16;
            }
            this.damage(
              e,
              Math.max(1, Math.round(dmg * (e.kind === 'boss' ? 1 : 1.4))),
              e.x,
              e.y,
              false,
            );
          }
        }
        break;
      }
    }
  }

  /** 大道具的环绕物：n 个绕 (x, y) 转。 */
  private ring6(x: number, y: number, r: number, spin: number, n: number) {
    const o = this.orbs;
    o.length = n;
    for (let i = 0; i < n; i++) {
      const a = this.time * spin + (i / n) * Math.PI * 2;
      o[i] = { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
    }
  }

  /** 环绕物碰到的敌弹消失，碰到的敌人挨打。 */
  private orbHits(rad: number, dmg: number) {
    for (const b of this.ebullets)
      for (const o of this.orbs) {
        const dx = o.x - b.x;
        const dy = o.y - b.y;
        if (dx * dx + dy * dy < (rad + b.r) * (rad + b.r)) {
          b.dead = true;
          break;
        }
      }
    for (const e of [...this.enemies]) {
      if (e.dead || e.shield) continue;
      for (const o of this.orbs) {
        const dx = o.x - e.x;
        const dy = o.y - e.y;
        if (dx * dx + dy * dy < (rad + e.r) * (rad + e.r)) {
          this.damage(e, Math.max(1, Math.round(dmg)), e.x, e.y, false);
          break;
        }
      }
    }
  }

  /** 光柱里的敌人挨打；太阳光束还烧掉光柱里的子弹。 */
  private columnHits(dmg: number, burn: boolean) {
    const c = this.column!;
    const p = this.player;
    for (const e of [...this.enemies]) {
      if (e.dead || e.shield || e.y > p.y || e.y < -e.r) continue;
      if (Math.abs(e.x - c.x) < c.w / 2 + e.r * 0.6)
        this.damage(e, Math.max(1, Math.round(dmg)), e.x, e.y, false);
    }
    if (burn)
      for (const b of this.ebullets) if (b.y < p.y && Math.abs(b.x - c.x) < c.w / 2) b.dead = true;
  }

  private moveBullets() {
    const enemies = this.enemies;
    for (const b of this.bullets) {
      if (b.home) {
        b.life -= DT;
        if (b.life <= 0) {
          b.dead = true;
          continue;
        }
        if (!b.tg || b.tg.dead || b.tg.y > H || b.tg.y < 0) b.tg = this.nearest(b.x, b.y);
        if (b.tg) {
          let d = Math.atan2(b.tg.y - b.y, b.tg.x - b.x) - b.angle;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          const sp = Math.hypot(b.vx, b.vy);
          b.angle += clamp(d, -ROCKET_TURN * DT, ROCKET_TURN * DT);
          b.vx = Math.cos(b.angle) * sp;
          b.vy = Math.sin(b.angle) * sp;
        }
      } else if (b.aoe) {
        b.life -= DT;
        if (b.life <= 0) {
          this.blast(b);
          continue;
        }
      }
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      if (b.y < -30 || b.y > H + 30 || b.x < -30 || b.x > W + 30) {
        b.dead = true;
        continue;
      }
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i]!;
        if (e.dead || e.y < -e.r * 0.5) continue;
        const dx = e.x - b.x;
        const dy = e.y - b.y;
        const rr = e.r + b.r;
        if (dx * dx + dy * dy < rr * rr) {
          if (b.aoe) {
            this.blast(b);
            break;
          }
          if (b.pierce) {
            if (b.pierce.includes(e.id)) continue;
            b.pierce.push(e.id);
            this.damage(e, b.dmg, b.x, b.y, false);
            continue;
          }
          b.dead = true;
          this.damage(e, b.dmg, b.x, b.y, false);
          break;
        }
      }
    }
  }

  /** 巨型烟花炮弹炸开：范围内的敌人都挨满额伤害，敌弹也清掉。 */
  private blast(b: Bullet) {
    b.dead = true;
    this.ev.push({ t: 'blast', x: b.x, y: b.y, r: b.aoe });
    for (const eb of this.ebullets) {
      const dx = eb.x - b.x;
      const dy = eb.y - b.y;
      if (dx * dx + dy * dy < b.aoe * b.aoe) eb.dead = true;
    }
    for (const e of [...this.enemies]) {
      if (e.dead || e.shield) continue;
      const dx = e.x - b.x;
      const dy = e.y - b.y;
      const rr = b.aoe + e.r;
      if (dx * dx + dy * dy < rr * rr) this.damage(e, b.dmg, e.x, e.y, false);
    }
  }

  // ———————————————————— 伤害、击杀、掉落 ————————————————————

  private damage(e: Enemy, dmg: number, x: number, y: number, byBomb: boolean) {
    if (e.dead || e.shield) return;
    e.hp -= dmg;
    this.ev.push({ t: 'hit', id: e.id, dmg, x, y });
    if (e.hp <= 0) {
      e.hp = 0;
      this.kill(e, byBomb);
    } else if (e === this.boss) this.checkPhase(this.boss);
  }

  private kill(e: Enemy, byBomb: boolean) {
    e.dead = true;
    this.kills++;
    this.score += e.score;
    this.ev.push({ t: 'kill', id: e.id, kind: e.kind, x: e.x, y: e.y, score: e.score, r: e.r });
    if (e === this.boss) {
      const b = this.boss;
      this.boss = null;
      this.bossState = 'done';
      this.ev.push({ t: 'bossDown', id: b.id, x: b.x, y: b.y, mini: b.mini });
      this.clearThreats();
      for (const m of this.enemies) if (m.minion && !m.dead) this.kill(m, true);
      const gems = b.final ? 16 : b.mini ? 4 : 8;
      for (let i = 0; i < gems; i++) {
        const a = (i / gems) * Math.PI * 2;
        this.drop('gem', b.x + Math.cos(a) * 50, b.y + Math.sin(a) * 50);
      }
      this.drop('p', b.x, b.y);
      return;
    }
    if (e.kind === 'rock') {
      // 陨石碎成三块往外弹
      for (let k = 0; k < 3; k++) {
        const m = this.spawnMob('shard', e.x, e.y, null, null, 0);
        const a = DOWN + (k - 1) * 0.9;
        m.dx = Math.cos(a) * 170;
        m.sp = 150 + Math.sin(a) * 120;
        m.minion = e.minion;
      }
    }
    if (e.kind === 'mine' && !byBomb) {
      const s = this.stage;
      const n = clamp(Math.round(8 * s.density), 6, 12);
      this.ring(e.x, e.y, n, this.rng.range(0, 6.28), 190, 'small');
    }
    if (e.kind === 'zapper')
      for (const b of this.beams) if (b.owner === e.id && !b.on) b.dead = true;
    if (e.carry) this.drop(e.carry, e.x, e.y);
    if (e.minion && this.bossState === 'in') return;
    const r = this.rng.next();
    switch (e.kind) {
      case 'puff':
        if (r < 0.12) this.drop('gem', e.x, e.y);
        break;
      case 'zig':
        if (r < 0.15) this.drop('gem', e.x, e.y);
        break;
      case 'diver':
      case 'mine':
      case 'warp':
      case 'kite':
      case 'zapper':
        if (r < 0.3) this.drop('gem', e.x, e.y);
        break;
      case 'rock':
        if (r < 0.5) this.drop('gem', e.x, e.y);
        break;
      case 'gunner':
        if (r < 0.05 && this.player.hp < this.maxHp) this.drop('heart', e.x, e.y);
        else if (r < 0.5) this.drop('gem', e.x, e.y);
        break;
      case 'spinner':
        if (r < 0.08 && this.player.hp < this.maxHp) this.drop('heart', e.x, e.y);
        else this.drop('gem', e.x, e.y);
        break;
      case 'tank':
        if (e.carry !== 'p') this.drop('p', e.x, e.y);
        this.drop('gem', e.x - 30, e.y);
        break;
      case 'carrier':
        if (r < 0.15) this.drop('bomb', e.x, e.y);
        else if (r < 0.3 && this.player.hp < this.maxHp) this.drop('heart', e.x, e.y);
        else if (r < 0.65) this.drop(`w_${this.rng.pick(this.weapons)}` as PickupKind, e.x, e.y);
        else this.drop('p', e.x, e.y);
        this.drop('gem', e.x + 30, e.y);
        this.drop('gem', e.x - 30, e.y);
        break;
    }
  }

  private drop(kind: PickupKind, x: number, y: number) {
    const p: Pickup = {
      id: this.nextId++,
      kind,
      x: clamp(x, 30, W - 30),
      y: Math.max(y, 40),
      vx: 0,
      vy: 115,
      r: kind === 'gem' ? 16 : kind === 'super' || kind === 'gold' ? 30 : 24,
      dead: false,
    };
    this.pickups.push(p);
    this.ev.push({ t: 'drop', id: p.id, kind, x: p.x, y: p.y });
  }

  /** 清掉所有敌弹和光柱。 */
  private clearThreats() {
    for (const b of this.ebullets) b.dead = true;
    for (const b of this.beams) b.dead = true;
    for (const t of this.traps) t.dead = true;
    this.ebullets.length = 0;
    this.beams.length = 0;
    this.traps.length = 0;
  }

  // ———————————————————— 敌弹 ————————————————————

  private eb(x: number, y: number, ang: number, speed: number, kind: EBulletKind) {
    if (this.ebullets.length >= EB_CAP) return;
    const v = speed * this.stage.bulletSpeed;
    this.ebullets.push({
      id: this.nextId++,
      kind,
      x,
      y,
      vx: Math.cos(ang) * v,
      vy: Math.sin(ang) * v,
      r: EB_R[kind],
      dead: false,
    });
    if (this.tick - this.lastEbEv >= 8) {
      this.lastEbEv = this.tick;
      this.ev.push({ t: 'ebShoot', kind, x, y });
    }
  }
  private aim(x: number, y: number) {
    return Math.atan2(this.player.y - y, this.player.x - x);
  }
  /** n 发扇形，相邻夹角 gap。 */
  private fan(
    x: number,
    y: number,
    center: number,
    n: number,
    gap: number,
    speed: number,
    kind: EBulletKind,
  ) {
    for (let i = 0; i < n; i++) this.eb(x, y, center + (i - (n - 1) / 2) * gap, speed, kind);
  }
  private ring(x: number, y: number, n: number, offset: number, speed: number, kind: EBulletKind) {
    for (let i = 0; i < n; i++) this.eb(x, y, offset + (i / n) * Math.PI * 2, speed, kind);
  }
  /** 同一方向一串，后面的慢一点。 */
  private burst(x: number, y: number, ang: number, n: number, speed: number, kind: EBulletKind) {
    for (let i = 0; i < n; i++) this.eb(x, y, ang, speed * (1 - i * 0.11), kind);
  }

  private moveEBullets() {
    for (const b of this.ebullets) {
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      if (b.y > H + 30 || b.y < -60 || b.x < -30 || b.x > W + 30) b.dead = true;
    }
  }

  private moveBeams() {
    for (const b of this.beams) {
      if (!b.on) {
        b.warn -= DT;
        if (b.warn <= 0) {
          b.on = true;
          this.ev.push({ t: 'beam', id: b.id, x: b.x, w: b.w, dur: b.life });
        }
      } else {
        b.life -= DT;
        if (b.life <= 0) b.dead = true;
      }
    }
  }

  private moveTraps() {
    for (const t of this.traps) {
      t.age += DT;
      t.y += t.vy * DT;
      if (t.kind === 'gate') {
        const ph = gatePhase(t.age);
        t.on = ph === 2;
        t.warn = ph === 1;
      }
      if (t.y > H + 40) t.dead = true;
    }
  }

  /** (x, y) 这一刻碰不碰到陷阱 t。 */
  trapHits(t: Trap, x: number, y: number, r = this.pr) {
    if (!t.on || Math.abs(y - t.y) > TRAP_HALF + r) return false;
    return t.kind === 'gate' || Math.abs(x - t.gx) > t.gw / 2 - r;
  }

  // ———————————————————— 敌人 ————————————————————

  /** 离玩家太近、或已经飞到玩家身后的敌人不开火。 */
  private canFire(e: Enemy) {
    return e.y > 30 && e.y < this.player.y - 200 && e.x > 0 && e.x < W;
  }

  private moveEnemies() {
    const s = this.stage;
    const list = this.enemies;
    // 过程中可能有新敌人加进来（carrier / Boss 放小兵），它们下一步再动
    const count = list.length;
    for (let i = 0; i < count; i++) {
      const e = list[i]!;
      if (e.dead) continue;
      const px = e.x;
      const py = e.y;
      e.age += DT;
      if (e.kind === 'boss') {
        this.moveBoss(e as Boss);
      } else {
        switch (e.path) {
          case 'down':
            // tank 磨蹭 13 秒还没被打掉就加速开走，免得越攒越多
            if (e.kind === 'tank' && e.age > 13 && e.sp < 170) e.sp += 60 * DT;
            if (e.kind === 'shard') {
              e.sp += 420 * DT;
              e.dx *= 0.985;
            }
            e.y += e.sp * DT;
            e.x += e.dx * DT;
            break;
          case 'sine':
            e.y += e.sp * DT;
            e.x = e.x0 + e.dx * Math.sin(e.age * 2.2 + e.ph);
            break;
          case 'arc': {
            const a = (e.dir < 0 ? 0 : Math.PI) - e.dir * 0.85 * e.age;
            e.x += Math.cos(a) * e.sp * DT;
            e.y += Math.sin(a) * e.sp * DT;
            e.angle = a;
            break;
          }
          case 'hover':
            if (e.mode === 0) {
              e.y += 340 * DT;
              if (e.y >= e.ay) {
                e.y = e.ay;
                e.mode = 1;
              }
            } else if (e.mode === 1) {
              const amp = e.kind === 'carrier' ? 110 : 28;
              const om = e.kind === 'carrier' ? 0.5 : 1.3;
              e.x = clamp(e.ax + amp * Math.sin((e.age - 1) * om + e.ph), e.r, W - e.r);
              e.tm -= DT;
              if (e.tm <= 0) e.mode = 2;
            } else {
              e.y -= 300 * DT;
            }
            break;
          case 'warp':
            // tm：还要停多久；n：已经闪了几次。闪三次后往上飞走
            e.tm -= DT;
            if (e.mode === 2) e.y -= 380 * DT;
            else if (e.tm <= 0) {
              if (++e.n >= 3) e.mode = 2;
              else {
                e.x = this.rng.range(80, W - 80);
                e.y = this.rng.range(150, Math.min(520, this.player.y - 320));
                e.tm = 1.6;
                e.cd = 0.7;
                this.ev.push({ t: 'blink', id: e.id, x: e.x, y: e.y });
              }
            }
            break;
          case 'kite':
            // 横着荡：上下起伏，略微往下沉
            e.x += e.dir * e.sp * DT;
            e.ay += 14 * DT;
            e.y = e.ay + 56 * Math.sin(e.age * 2.6 + e.ph);
            e.angle = e.dir * 0.35 * Math.cos(e.age * 2.6 + e.ph);
            break;
          case 'zap':
            // mode 0 下来；1 跟着玩家慢慢挪（tm > 0 时在蓄力，不动）；2 往上走
            if (e.mode === 0) {
              e.y += 320 * DT;
              if (e.y >= e.ay) {
                e.y = e.ay;
                e.mode = 1;
              }
            } else if (e.mode === 1) {
              if (e.tm > 0) e.tm -= DT;
              else {
                const d = this.player.x - e.x;
                e.x += clamp(d, -95 * DT, 95 * DT);
              }
            } else e.y -= 300 * DT;
            break;
          case 'dive':
            if (e.mode === 0) {
              e.y += 360 * DT;
              if (e.y >= e.ay) {
                e.mode = 1;
                e.tm = 0.75;
                this.ev.push({ t: 'dash', id: e.id });
              }
            } else if (e.mode === 1) {
              e.angle = this.aim(e.x, e.y);
              e.tm -= DT;
              if (e.tm <= 0) {
                e.mode = 2;
                // 只往下冲：玩家在它上面时就直冲下去
                if (Math.sin(e.angle) < 0.3) e.angle = DOWN;
                e.sp = 820 * Math.min(1.25, s.bulletSpeed);
              }
            } else {
              e.x += Math.cos(e.angle) * e.sp * DT;
              e.y += Math.sin(e.angle) * e.sp * DT;
            }
            break;
        }
        this.mobFire(e);
        if (e.age > 1 && (e.y > H + 80 || e.y < -130 || e.x < -150 || e.x > W + 150)) e.dead = true;
      }
      e.vx = (e.x - px) / DT;
      e.vy = (e.y - py) / DT;
    }
  }

  private mobFire(e: Enemy) {
    const s = this.stage;
    switch (e.kind) {
      case 'puff':
      case 'zig':
        if (e.age >= e.cd) {
          e.cd = Infinity;
          // 太空里的扭扭机顺手开一小扇
          if (this.canFire(e))
            if (s.chapter === 1 && e.kind === 'zig')
              this.fan(e.x, e.y, this.aim(e.x, e.y), 3, 0.26, 240, 'small');
            else this.eb(e.x, e.y, this.aim(e.x, e.y), 250, 'small');
        }
        break;
      case 'kite':
        // 一路往下撒：只在场地里面、玩家上方才撒
        e.cd -= DT;
        if (e.cd <= 0) {
          e.cd = 0.62 / s.rate;
          if (this.canFire(e) && e.x > 40 && e.x < W - 40) {
            this.eb(e.x, e.y + 18, DOWN, 210, 'small');
            if (s.density >= 1.1) this.eb(e.x, e.y + 18, DOWN, 150, 'small');
          }
        }
        break;
      case 'zapper':
        if (e.mode !== 1 || e.tm > 0) break;
        e.cd -= DT;
        if (e.cd <= 0) {
          if (e.n >= 2) {
            e.mode = 2;
            break;
          }
          e.n++;
          e.cd = 2.4 / Math.sqrt(s.rate);
          const warn = 0.9;
          const life = 0.65;
          e.tm = warn + life;
          const beam: Beam = {
            id: this.nextId++,
            x: e.x,
            w: ZAP_W,
            y: e.y + 20,
            warn,
            life,
            on: false,
            dead: false,
            owner: e.id,
          };
          this.beams.push(beam);
          this.ev.push({ t: 'beamWarn', id: beam.id, x: beam.x, w: ZAP_W, dur: warn });
        }
        break;
      case 'gunner':
        if (e.mode !== 1) break;
        e.cd -= DT;
        if (e.cd <= 0) {
          e.cd = 1.7 / s.rate;
          if (this.canFire(e))
            this.burst(
              e.x,
              e.y + 10,
              this.aim(e.x, e.y),
              s.density < 0.8 ? 1 : s.density < 1.1 ? 2 : 3,
              290,
              'round',
            );
        }
        break;
      case 'spinner':
        e.angle += 1.5 * DT;
        if (e.mode !== 1) break;
        e.cd -= DT;
        if (e.cd <= 0) {
          e.cd = 1.5 / s.rate;
          e.n++;
          if (this.canFire(e))
            this.ring(
              e.x,
              e.y,
              clamp(Math.round(8 * s.density), 6, 14),
              e.ph + e.n * 0.3,
              200,
              'small',
            );
        }
        break;
      case 'tank':
        e.cd -= DT;
        if (e.cd <= 0) {
          e.cd = 2.7 / s.rate;
          if (this.canFire(e))
            this.fan(
              e.x,
              e.y + 20,
              this.aim(e.x, e.y),
              s.density < 0.9 ? 3 : 5,
              0.21,
              230,
              'round',
            );
        }
        break;
      case 'warp':
        if (e.mode === 2) break;
        e.cd -= DT;
        if (e.cd <= 0) {
          e.cd = Infinity;
          if (this.canFire(e))
            this.fan(e.x, e.y, this.aim(e.x, e.y), s.density < 1 ? 3 : 5, 0.22, 240, 'small');
        }
        break;
      case 'carrier':
        if (e.mode !== 1) break;
        e.cd -= DT;
        if (e.cd <= 0 && e.n < 8) {
          e.cd = 2.4;
          e.n += 2;
          for (const side of [-1, 1]) {
            const m = this.spawnMob(
              'puff',
              clamp(e.x + side * 44, 40, W - 40),
              e.y + 30,
              null,
              null,
              0,
            );
            m.hp = m.maxHp = this.mobHp('puff', 1);
            m.minion = true;
            m.dx = side * 40;
          }
        }
        break;
    }
  }

  private moveBoss(b: Boss) {
    const s = this.stage;
    if (b.mode === 0) {
      b.y += 130 * DT;
      if (b.y >= BOSS_Y) {
        b.y = BOSS_Y;
        b.mode = 1;
        b.shield = false;
        b.tm = 0.8;
        b.age = 0;
        this.resetAtk(b);
      }
      return;
    }
    const move = BOSS_MOVE[b.arche];
    const amp = W / 2 - b.r - 20;
    if (move === 'sweep') {
      // 慢慢挪到一边，再猛冲到另一边
      const c = (b.age * 0.32) % 1;
      const u = c < 0.7 ? c / 0.7 : 1 - (c - 0.7) / 0.3;
      b.x = W / 2 + Math.cos(u * Math.PI) * -1 * amp * 0.95;
      b.y = BOSS_Y + Math.sin(b.age * 1.3) * 20;
    } else if (move === 'eight') {
      b.x = W / 2 + Math.sin(b.age * 0.5) * Math.min(amp, 200);
      b.y = BOSS_Y + 20 + Math.sin(b.age * 1.0) * 46;
    } else {
      b.x = W / 2 + Math.sin(b.age * 0.55) * Math.min(amp, b.mini ? 170 : 200);
      b.y = BOSS_Y + Math.sin(b.age * 0.9) * 24;
    }
    if (b.tm > 0) {
      b.tm -= DT;
      return;
    }
    const dens = s.density * (b.mini ? 0.8 : 1);
    const dn = (n: number, lo: number, cap: number) => clamp(Math.round(n * dens), lo, cap);
    const atks = BOSS_PHASES[b.arche][b.phase]!;
    for (let i = 0; i < atks.length; i++) {
      const a = atks[i]!;
      b.cds[i]! -= DT;
      if (b.cds[i]! > 0) continue;
      const y = b.y + b.r * 0.4;
      switch (a.a) {
        case 'fan': {
          b.cds[i]! += a.every / s.rate;
          b.flip = -b.flip;
          const n = dn(a.n, 3, a.n + 2);
          // 不瞄准的弹墙每次左右错开半个间隔，上一轮的缝这一轮就是子弹
          const c = a.aimed ? this.aim(b.x, y) : DOWN + b.flip * a.gap * 0.25;
          this.fan(b.x, y, c, n, a.gap, a.speed, a.kind);
          break;
        }
        case 'ring':
          b.cds[i]! += a.every / s.rate;
          b.ring += 0.37;
          this.ring(b.x, y, dn(a.n, 8, 18), b.ring, a.speed, a.kind);
          break;
        case 'spiral': {
          b.cds[i]! += a.every / clamp(dens, 0.7, 1.25);
          b.spin += a.turn * a.every;
          for (let k = 0; k < a.arms; k++)
            this.eb(b.x, y, b.spin + (k / a.arms) * Math.PI * 2, a.speed, a.kind);
          break;
        }
        case 'burst':
          b.cds[i]! += a.every / s.rate;
          this.burst(b.x, y, this.aim(b.x, y), dn(a.n, 2, a.n + 1), a.speed, a.kind);
          break;
        case 'beam': {
          b.cds[i]! += a.every;
          const lanes = b.mini ? Math.min(a.lanes, 2) : a.lanes;
          const xs = [clamp(this.player.x, BEAM_W / 2, W - BEAM_W / 2)];
          // 其余几道随机，但彼此至少隔 190px：总有站得下的缝
          for (let k = 1, tries = 0; k < lanes && tries < 20; tries++) {
            const x = this.rng.range(BEAM_W / 2, W - BEAM_W / 2);
            if (xs.every((o) => Math.abs(o - x) >= BEAM_W + 80)) {
              xs.push(x);
              k++;
            }
          }
          for (const x of xs) {
            const beam: Beam = {
              id: this.nextId++,
              x,
              w: BEAM_W,
              y: b.y,
              warn: BEAM_WARN,
              life: BEAM_LIFE,
              on: false,
              dead: false,
            };
            this.beams.push(beam);
            this.ev.push({ t: 'beamWarn', id: beam.id, x, w: BEAM_W, dur: BEAM_WARN });
          }
          break;
        }
        case 'rain': {
          b.cds[i]! += a.every / s.rate;
          const n = dn(a.n, 5, a.n + 3);
          // 缝留在玩家附近一点点偏开的地方：要挪一下才躲得过
          const gap = clamp(this.player.x + this.rng.range(-160, 160), 90, W - 90);
          for (let k = 0; k < n; k++) {
            const x = ((k + 0.5) / n) * W;
            if (Math.abs(x - gap) < 95) continue;
            this.eb(x, -10 - this.rng.range(0, 60), DOWN, a.speed, a.kind);
          }
          break;
        }
        case 'wall': {
          b.cds[i]! += a.every / s.rate;
          const n = a.n;
          const gap = this.rng.range(110, W - 110);
          for (let k = 0; k < n; k++) {
            const x = ((k + 0.5) / n) * W;
            if (Math.abs(x - gap) < 100) continue;
            this.eb(x, y, DOWN, a.speed, a.kind);
          }
          break;
        }
        case 'minion': {
          b.cds[i]! += a.every;
          let alive = 0;
          for (const e of this.enemies) if (e.minion && !e.dead) alive++;
          if (alive >= 4) break;
          for (let k = 0; k < a.n; k++) {
            const off = (k - (a.n - 1) / 2) * 110;
            const m = this.spawnMob(a.kind, clamp(b.x + off, 60, W - 60), b.y + 20, null, null, k);
            m.minion = true;
            m.score = 0;
            if (m.path === 'hover') m.ay = b.y + 190;
          }
          break;
        }
      }
    }
  }

  private resetAtk(b: Boss) {
    const atks = BOSS_PHASES[b.arche][b.phase]!;
    b.cds = atks.map((a, i) => (a.a === 'beam' || a.a === 'minion' ? 1.2 : 0.2) + i * 0.45);
  }

  private checkPhase(b: Boss) {
    const next = b.phase + 1;
    if (next >= b.phases) return;
    if (b.hp / b.maxHp > 1 - next / b.phases) return;
    b.phase = next;
    b.tm = 1.1;
    this.resetAtk(b);
    this.clearThreats();
    // 打 Boss 也有大道具：进第 2 阶段时掉一个
    this.drop(next === 1 && this.stage.superTier >= 0 ? 'super' : 'p', b.x, b.y + 40);
    this.ev.push({ t: 'bossPhase', id: b.id, phase: next });
  }

  // ———————————————————— 道具 ————————————————————

  private movePickups() {
    const p = this.player;
    const all = this.ending >= 0;
    for (const k of this.pickups) {
      const dx = p.x - k.x;
      const dy = p.y - k.y;
      const d = Math.hypot(dx, dy);
      if (d < PICK_R) {
        k.dead = true;
        this.collect(k);
        continue;
      }
      if (all || d < (k.kind === 'gold' ? GOLD_MAGNET : MAGNET_R)) {
        const v = all ? 1500 : 560;
        k.vx = (dx / d) * v;
        k.vy = (dy / d) * v;
      } else {
        k.vx = 0;
        k.vy = k.kind === 'gold' ? GOLD_VY : 115;
      }
      k.x += k.vx * DT;
      k.y += k.vy * DT;
      if (k.y > H + 40) k.dead = true;
    }
  }

  private collect(k: Pickup) {
    const w = this.weapon;
    this.ev.push({ t: 'pickup', kind: k.kind, x: k.x, y: k.y });
    const levelUp = () => {
      if (w.level >= MAX_LEVEL) {
        this.score += SCORE.pMax;
        return;
      }
      w.level++;
      this.ev.push({ t: 'weapon', type: w.type, level: w.level, up: true });
    };
    switch (k.kind) {
      case 'p':
        levelUp();
        break;
      case 'gold':
        this.goldT = GOLD_SECS;
        this.ev.push({ t: 'goldOn' });
        break;
      case 'super':
        // 攒起来自己点（满了就当宝石）
        if (this.supers.length < MAX_SUPERS) {
          this.supers.push(clamp(this.stage.superTier, 0, SUPER_TIERS - 1));
          this.ev.push({ t: 'superStock', n: this.supers.length });
        } else this.score += SCORE.gem;
        break;
      case 'w_spark':
      case 'w_chakri':
      case 'w_rocket':
      case 'w_laser':
      case 'w_bijli':
      case 'w_drone': {
        const type = k.kind.slice(2) as WeaponType;
        // 同类型的武器牌当 p 用
        if (type === w.type) levelUp();
        else {
          w.type = type;
          this.ev.push({ t: 'weapon', type, level: w.level, up: true });
        }
        break;
      }
      case 'gem':
        this.score += SCORE.gem;
        break;
      case 'heart':
        if (this.player.hp < this.maxHp) this.player.hp++;
        else this.score += SCORE.gem;
        break;
      case 'bomb':
        if (this.bombs < MAX_BOMBS) this.bombs++;
        else this.score += SCORE.gem;
        break;
    }
  }

  // ———————————————————— 玩家被打中 ————————————————————

  private checkPlayerHit() {
    const p = this.player;
    if (p.invuln > 0 || this.ending >= 0) return;
    let hit = false;
    for (const b of this.ebullets) {
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const rr = this.pr + b.r * EB_HIT;
      if (dx * dx + dy * dy < rr * rr) {
        hit = true;
        break;
      }
    }
    if (!hit)
      for (const e of this.enemies) {
        if (e.dead) continue;
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const rr = this.pr + e.r * BODY_HIT;
        if (dx * dx + dy * dy < rr * rr) {
          hit = true;
          break;
        }
      }
    if (!hit)
      for (const b of this.beams) {
        if (b.on && p.y > b.y && Math.abs(p.x - b.x) < b.w / 2 + this.pr - 4) {
          hit = true;
          break;
        }
      }
    if (!hit)
      for (const t of this.traps)
        if (this.trapHits(t, p.x, p.y)) {
          hit = true;
          break;
        }
    if (!hit) return;
    this.hits++;
    p.hp--;
    p.invuln = INVULN_HIT;
    const w = this.weapon;
    if (w.level > 1) {
      w.level--;
      this.ev.push({ t: 'weapon', type: w.type, level: w.level, up: false });
    }
    for (const b of this.ebullets) {
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      if (dx * dx + dy * dy < HIT_CLEAR_R * HIT_CLEAR_R) b.dead = true;
    }
    compact(this.ebullets);
    this.ev.push({ t: 'playerHit', hp: p.hp, x: p.x, y: p.y });
    if (p.hp <= 0) {
      this.state = 'lost';
      this.ev.push({ t: 'lost' });
    }
  }

  // ———————————————————— 过关 ————————————————————

  private checkClear() {
    if (this.state !== 'play') return;
    if (this.ending >= 0) {
      this.ending -= DT;
      if (this.ending > 0) return;
      this.ending = -1;
      if (this.endless) {
        // 无尽：接下一段，玩家状态带过去，送一颗炸弹
        this.segment++;
        this.stage = this.endless(this.segment);
        this.stageT = 0;
        this.waveIdx = 0;
        this.trapIdx = 0;
        this.bossWait = 0;
        this.bossState = this.stage.boss ? 'none' : 'done';
        this.addBombs(1);
        this.ev.push({ t: 'waveText', text: 'segment', n: this.segment + 1 });
      } else {
        this.state = 'won';
        this.ev.push({ t: 'won' });
      }
      return;
    }
    if (
      this.bossState === 'done' &&
      this.waveIdx >= this.stage.waves.length &&
      this.spawns.length === 0 &&
      this.enemies.length === 0
    ) {
      // 留 1.2 秒把道具吸过来、放完爆炸
      this.ending = 1.2;
      this.clearThreats();
    }
  }
}
