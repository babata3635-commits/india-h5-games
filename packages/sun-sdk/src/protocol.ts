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
export type RoundPayload = DistributiveOmit<RoundRequest, 'gameId'>;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type GameToHostType =
  'init' | 'spend' | 'progress' | 'gameOver' | 'round' | 'reveal' | 'openRedeem';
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
