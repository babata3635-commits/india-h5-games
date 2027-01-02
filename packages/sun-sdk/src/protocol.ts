import type { RoundRequest } from '@khelo/sun-rounds';
import type { ItemAdsInfo, PlayFeeInfo, PriceItem, SpendGives, SunItem } from './types';

/** 协议主版本号，见 docs/contracts/sdk-protocol.md */
export const PROTOCOL_VERSION = 1 as const;
/**
 * 消息类型前缀。沿用 khelo24 现有桥接协议（khelo-bridge.js）的 `khelo24:` 前缀，
 * 线上的消息 type 形如 `khelo24:spend`。
 */
export const PREFIX = 'khelo24:' as const;
export const SDK_VERSION = '1.0.0';

export const TIMEOUTS = {
  // 大厅在页面 HTML 一到就让游戏开始加载（抢跑），游戏的 init 可能比大厅脚本早到好几秒，要等得起
  init: 15_000,
  /** 含玩家看确认弹窗、兑换 Key 或看一条广告的时间 */
  spend: 300_000,
  round: 20_000,
  party: 15_000,
  /** 开局：余额不够时含玩家看「阳光不够」面板的时间 */
  play: 600_000, // 大厅可能正开着“Sun 不够”的弹窗等玩家操作
  playEnd: 10_000,
} as const;

export interface Envelope<P = unknown> {
  /** `khelo24:<name>` */
  type: string;
  v: typeof PROTOCOL_VERSION;
  id?: string;
  payload?: P;
}

// 游戏 → 大厅
export interface InitPayload {
  gameId: string;
  sdkVersion: string;
}
export interface SpendPayload {
  item: SunItem;
  level?: number;
  clientOrderId: string;
  /** 看广告换道具：这一局这种道具的 Sun 购买次数用完了，只能看视频 */
  sunUsed?: boolean;
  /** 看广告换道具：这一局的视频次数用完了，只能花 Sun */
  adUsed?: boolean;
  /** 花 Sun 和看视频各给几个：选择框里标「+1」「+2」。不带就不标 */
  gives?: SpendGives;
}
/**
 * 结算面板右上角在游戏画面里的位置（大厅把活动金蛋挂在那儿，和左上角的回主页按钮对称）。
 * x / y 是角上那颗圆按钮的中心、size 是它的直径，都是占游戏 iframe 宽 / 高的比例（0–1；size 按宽算）。
 * 面板关掉时发 null。
 */
export interface PanelCornerPayload {
  x: number;
  y: number;
  size: number;
  /** 面板中线和最下面那颗按钮下方的空位（大厅把注册好礼按钮放在那儿）：中心点，同样是比例。老游戏包不报 */
  under?: { x: number; y: number };
}
export interface ProgressPayload {
  level: number;
  score: number;
  /** 可选：玩家累计已通过的关卡数（有关卡的游戏报，大厅的游客试玩限制用） */
  cleared?: number;
  /** 可选：这一局的获胜用时（毫秒），只在 gameOver 里报。比最快用时的游戏才报（克朗棋：困难档、经典局赢了） */
  timeMs?: number;
  /** 可选：这一局赢了没有（过关 = true），只在 gameOver 里报。大厅记进这一局的 cleared，用来算真实通过率 */
  won?: boolean;
}
/** 走到了哪一步（只做统计）：ready 加载完、菜单出来了（每次打开都报）；新玩家的 play 开始第一局，move1 / move5 自己走完第 1 / 5 步；real 玩家真的在操作了（不是自动开局，也不是误点） */
export const PLAY_STEPS = ['ready', 'play', 'move1', 'move5', 'real'] as const;
export type PlayStep = (typeof PLAY_STEPS)[number];
export interface StepPayload {
  step: PlayStep;
}

/**
 * 开局费（经营核心 v2，docs/contracts/economy-v2.md）。
 * start：开一局，大厅收开局费（先阳光桶、后钱包），ok 才能开始；party = 好友房间码（不收费）。
 * end：这一局结束（gameOver 会自动带上，游戏一般不用单独发）。
 */
export type PlayPayload =
  | { op: 'start'; clientPlayId: string; level?: number; party?: string }
  | { op: 'end'; score: number; level: number; cleared?: boolean };
export interface PlayStartOk {
  /** 本局实际收的；免费局、好友对战、大厅没开收费时为 0 */
  fee: number;
  free: boolean;
  /** 钱包余额（不含阳光桶） */
  balance?: number;
  freeLeft?: number;
}

// 大厅 → 游戏
export interface InitResult {
  userId: string;
  balance: number;
  prices: PriceItem[];
  sessionId: string;
  /** 大厅支持开局费时才有；没有这个字段时 SDK 的 startPlay() 直接放行 */
  play?: PlayFeeInfo;
  /** 大厅给这个游戏开了「看广告换道具」时才有 */
  ads?: ItemAdsInfo;
}
export interface SpendOkResult {
  /** 看广告拿的道具没有 ticket 和订单（空字符串） */
  ticket: string;
  orderId: string;
  balance: number;
  /** true = 这次是看广告拿的，没花 Sun */
  ad?: boolean;
}
export type ErrorCode = 'cancelled' | 'insufficient' | 'error';
export type ResponsePayload =
  { ok: true; result: unknown } | { ok: false; error: { code: ErrorCode; message?: string } };

/** 竞猜对局请求：和钱包的 RoundRequest 一样，只是不带 gameId（大厅填） */
/**
 * 游戏发来的对局请求：不带 gameId（由大厅填）。variant: 'max' 表示 Max 版（押注翻倍），
 * 大厅把 gameId 换成 `<gameId>-max`，服务端那边是独立的竞猜配置和对局。
 */
export type RoundPayload = DistributiveOmit<RoundRequest, 'gameId'> & { variant?: RoundVariant };
export type RoundVariant = 'max';

/** 按 variant 算出真正的 gameId；variant 不认识就返回 null。 */
export function roundGameId(gameId: string, variant: unknown): string | null {
  if (variant === undefined || variant === null) return gameId;
  if (variant === 'max') return `${gameId}-max`;
  return null;
}

/** 去掉 variant、填上 gameId，得到发给钱包的请求。 */
export function toRoundRequest(p: RoundPayload, gameId: string): RoundRequest {
  const { variant: _v, ...rest } = p as RoundPayload & Record<string, unknown>;
  return { ...rest, gameId } as RoundRequest;
}
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type GameToHostType =
  | 'init'
  | 'spend'
  | 'progress'
  | 'gameOver'
  | 'step'
  | 'round'
  | 'reveal'
  | 'openRedeem'
  | 'openGames'
  | 'corner'
  | 'party'
  | 'share'
  | 'play';
/** 大厅 → 游戏的 pause：quiet = 大厅自己要出声（放视频），游戏除了暂停还要先静音，resume 时恢复 */
export interface PausePayload {
  quiet?: boolean;
}

export type HostToGameType = 'response' | 'pause' | 'resume' | 'balance' | 'lang';

/** 生成一条消息；name 是不带前缀的短名（例如 'spend'）。 */
export function makeEnvelope<P>(name: string, payload?: P, id?: string): Envelope<P> {
  const env: Envelope<P> = { type: `${PREFIX}${name}`, v: PROTOCOL_VERSION };
  if (id !== undefined) env.id = id;
  if (payload !== undefined) env.payload = payload;
  return env;
}

/** 是否是 SDK v1 的消息：type 以 `khelo24:` 开头且带版本号（旧桥接消息没有 v，会被忽略）。 */
export function isEnvelope(data: unknown): data is Envelope {
  if (typeof data !== 'object' || data === null) return false;
  const d = data as { type?: unknown; v?: unknown };
  return typeof d.type === 'string' && d.type.startsWith(PREFIX) && typeof d.v === 'number';
}

/** 取消息的短名：`khelo24:spend` → `spend`。 */
export function kindOf(msg: Envelope): string {
  return msg.type.slice(PREFIX.length);
}

/** 一条双向消息通道。浏览器里由 window/iframe 适配，测试里可以直接连两个通道。 */
export interface Channel {
  send(msg: Envelope): void;
  onMessage(cb: (msg: Envelope) => void): () => void;
}

let counter = 0;
export function randomId(prefix = ''): string {
  counter = (counter + 1) % 1_000_000;
  const rnd = Math.random().toString(36).slice(2, 10);
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${rnd}`;
}
