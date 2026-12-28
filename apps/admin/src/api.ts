export interface Conn {
  baseUrl: string;
  token: string;
}

const STORE = 'sun-admin:conn';

/** 管理员 token 只放在 sessionStorage：关掉标签页就没了。 */
export function loadConn(): Conn | null {
  try {
    return JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as Conn | null;
  } catch {
    return null;
  }
}
export function saveConn(c: Conn | null) {
  if (c) sessionStorage.setItem(STORE, JSON.stringify(c));
  else sessionStorage.removeItem(STORE);
}

export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function api<T>(conn: Conn, method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${conn.baseUrl.replace(/\/$/, '')}/v1${path}`, {
      method,
      headers: {
        authorization: `Bearer ${conn.token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('NETWORK', '连不上服务，请检查地址和 ALLOWED_ORIGINS 配置', 0);
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok)
    throw new ApiError(String(data.error ?? res.status), errorText(data, res.status), res.status);
  return data as T;
}

function errorText(data: Record<string, unknown>, status: number): string {
  const known: Record<string, string> = {
    UNAUTHORIZED: '管理员 token 不对',
    RATE_LIMITED: '尝试太多次，请稍后再试',
    NOT_FOUND: '没有找到',
    INSUFFICIENT: '余额不够，不能减成负数',
    CONFIG: '服务端密钥没有配置好',
  };
  return known[String(data.error)] ?? String(data.message ?? `请求失败（${status}）`);
}

export const ITEMS = [
  'revive',
  'skip_level',
  'extra_moves',
  'hint',
  'reroll',
  'shield',
  'unlock',
] as const;
export const ITEM_NAMES: Record<string, string> = {
  revive: '复活',
  skip_level: '跳关',
  extra_moves: '加步数',
  hint: '提示',
  reroll: '重摇',
  shield: '护盾',
  unlock: '解锁',
};

export const fmt = (n: number) => n.toLocaleString('en-US');
export const fmtTime = (ms: number | null | undefined) =>
  ms ? new Date(ms).toLocaleString('zh-CN', { hour12: false }) : '—';

export function toCsv(rows: (string | number)[][]): string {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(esc).join(',')).join('\n') + '\n';
}

export function download(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
