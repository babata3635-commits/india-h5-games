import type { ContentfulStatusCode } from 'hono/utils/http-status';

export type ErrorCode =
  | 'BAD_REQUEST'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'RATE_LIMITED'
  | 'KEY_INVALID'
  | 'KEY_USED'
  | 'INSUFFICIENT'
  | 'DAILY_LIMIT'
  | 'ORDER_MISMATCH'
  | 'SESSION_NOT_FOUND'
  | 'SESSION_EXPIRED'
  | 'PAY_UNAVAILABLE'
  | 'PAY_PROVIDER'
  | 'OTP_UNAVAILABLE'
  | 'PASSWORD_WRONG'
  | 'OTP_INVALID'
  | 'OTP_EXPIRED'
  | 'IDENTITY_TAKEN'
  | 'USERNAME_TAKEN'
  | 'SIGNUP_LIMIT'
  | 'ACCOUNT_DELETED'
  | 'ACCOUNT_BANNED'
  | 'GOOGLE_UNAVAILABLE'
  | 'GOOGLE_INVALID'
  | 'ROUND_CONFLICT'
  | 'WAGER_DISABLED'
  | 'WAGER_FUNDS'
  | 'WAGER_REGION'
  | 'REGION_BLOCKED'
  | 'TRANSFER_DISABLED'
  | 'TRANSFER_FUNDS'
  | 'TRANSFER_TOO_SOON'
  | 'NOT_FRIENDS'
  | 'FRIEND_LIMIT'
  | 'PARTY_UNAVAILABLE'
  | 'PARTY_TICKET'
  | 'ROOM_NOT_FOUND'
  | 'CONFIG'
  | 'INTERNAL';

const STATUS: Record<ErrorCode, ContentfulStatusCode> = {
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  KEY_INVALID: 400,
  KEY_USED: 409,
  INSUFFICIENT: 402,
  DAILY_LIMIT: 429,
  ORDER_MISMATCH: 409,
  SESSION_NOT_FOUND: 404,
  SESSION_EXPIRED: 410,
  PAY_UNAVAILABLE: 409,
  PAY_PROVIDER: 502,
  OTP_UNAVAILABLE: 503,
  // 不用 401：前端把 401 当成登录失效
  PASSWORD_WRONG: 400,
  OTP_INVALID: 400,
  OTP_EXPIRED: 410,
  IDENTITY_TAKEN: 409,
  USERNAME_TAKEN: 409,
  SIGNUP_LIMIT: 429,
  ACCOUNT_DELETED: 403,
  ACCOUNT_BANNED: 403,
  GOOGLE_UNAVAILABLE: 503,
  GOOGLE_INVALID: 401,
  ROUND_CONFLICT: 409,
  WAGER_DISABLED: 403,
  WAGER_FUNDS: 402,
  WAGER_REGION: 451,
  // 不用 401（前端当成登录失效）；403 和封号一样是“不让用”
  REGION_BLOCKED: 403,
  TRANSFER_DISABLED: 403,
  TRANSFER_FUNDS: 402,
  TRANSFER_TOO_SOON: 403,
  NOT_FRIENDS: 403,
  FRIEND_LIMIT: 409,
  PARTY_UNAVAILABLE: 503,
  // 不用 401：游戏拿新票重试，不要触发大厅的“登录失效”
  PARTY_TICKET: 403,
  ROOM_NOT_FOUND: 404,
  CONFIG: 500,
  INTERNAL: 500,
};

export class ApiError extends Error {
  readonly status: ContentfulStatusCode;
  constructor(
    readonly code: ErrorCode,
    message?: string,
    readonly extra?: Record<string, unknown>,
  ) {
    super(message ?? code);
    this.status = STATUS[code];
  }
}

export const bad = (message: string) => new ApiError('BAD_REQUEST', message);
