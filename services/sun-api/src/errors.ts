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
  | 'OTP_INVALID'
  | 'OTP_EXPIRED'
  | 'IDENTITY_TAKEN'
  | 'ACCOUNT_DELETED'
  | 'ACCOUNT_BANNED'
  | 'GOOGLE_UNAVAILABLE'
  | 'GOOGLE_INVALID'
  | 'ROUND_CONFLICT'
  | 'WAGER_DISABLED'
  | 'WAGER_FUNDS'
  | 'WAGER_REGION'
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
  OTP_INVALID: 400,
  OTP_EXPIRED: 410,
  IDENTITY_TAKEN: 409,
  ACCOUNT_DELETED: 403,
  ACCOUNT_BANNED: 403,
  GOOGLE_UNAVAILABLE: 503,
  GOOGLE_INVALID: 401,
  ROUND_CONFLICT: 409,
  WAGER_DISABLED: 403,
  WAGER_FUNDS: 402,
  WAGER_REGION: 451,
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
