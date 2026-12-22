import type { RoundRequest } from '@khelo/sun-rounds';
import type { PriceItem, SunItem } from './types';

/** 协议主版本号，见 docs/contracts/sdk-protocol.md */
export const PROTOCOL_VERSION = 1 as const;
/**
 * 消息类型前缀。沿用 khelo24 现有桥接协议（khelo-bridge.js）的 `khelo24:` 前缀，
 * 线上的消息 type 形如 `khelo24:spend`。
 */
export const PREFIX = 'khelo24:' as const;
export const SDK_VERSION = '1.0.0';

export const TIMEOUTS = {
  init: 5_000,
  spend: 120_000,
  round: 20_000,
  party: 15_000,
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
}
export interface ProgressPayload {
  level: number;
  score: number;
  /** 可选：玩家累计已通过的关卡数（有关卡的游戏报，大厅的游客试玩限制用） */
  cleared?: number;
}
/** 新玩家走到了哪一步（只做统计）：play 开始第一局，move1 / move5 自己走完第 1 / 5 步 */
export const PLAY_STEPS = ['play', 'move1', 'move5'] as const;
export type PlayStep = (typeof PLAY_STEPS)[number];
export interface StepPayload {
  step: PlayStep;
}

// 大厅 → 游戏
export interface InitResult {
  userId: string;
  balance: number;
  prices: PriceItem[];
  sessionId: string;
}
export interface SpendOkResult {
  ticket: string;
  orderId: string;
  balance: number;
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
  | 'party'
  | 'share';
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
