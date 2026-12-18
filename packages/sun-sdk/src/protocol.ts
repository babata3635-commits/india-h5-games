import type { PriceItem, SunItem } from './types';

/** 协议主版本号，见 docs/contracts/sdk-protocol.md */
export const PROTOCOL_VERSION = 1 as const;
export const PROTO = 'sun-sdk' as const;
export const SDK_VERSION = '1.0.0';

export const TIMEOUTS = {
  init: 5_000,
  spend: 120_000,
} as const;

export interface Envelope<T extends string = string, P = unknown> {
  proto: typeof PROTO;
  v: typeof PROTOCOL_VERSION;
  id?: string;
  type: T;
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
  | { ok: true; result: unknown }
  | { ok: false; error: { code: ErrorCode; message?: string } };

export type GameToHostType = 'init' | 'spend' | 'progress' | 'gameOver';
export type HostToGameType = 'response' | 'pause' | 'resume' | 'balance';

export function makeEnvelope<P>(type: string, payload?: P, id?: string): Envelope<string, P> {
  const env: Envelope<string, P> = { proto: PROTO, v: PROTOCOL_VERSION, type };
  if (id !== undefined) env.id = id;
  if (payload !== undefined) env.payload = payload;
  return env;
}

/** 是否是 sun-sdk 的消息（不检查版本号）。 */
export function isEnvelope(data: unknown): data is Envelope {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { proto?: unknown }).proto === PROTO &&
    typeof (data as { type?: unknown }).type === 'string'
  );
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
