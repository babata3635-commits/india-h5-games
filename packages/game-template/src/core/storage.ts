/**
 * 本地存档（关卡进度、最高分、教程是否看过、上次的下注额等）。
 * 按账号分开存：键前面加上当前登录账号的 userId（大厅和游戏同源，直接读大厅存的登录 token），
 * 换账号登录后，新账号从头开始，不会继承上一个账号的进度。
 * 无痕模式下 localStorage 可能不可用，所以都包一层。
 */

/** 当前账号：sun-api token 里的 userId（游客 v1 / 注册 v2 都是 `vN.<userId>.…`）；本地钱包用大厅的 k24_session。 */
export function saveScope(): string {
  try {
    const tok = localStorage.getItem('k24_sun_token') ?? '';
    const m = /^v\d+\.([^.]+)\./.exec(tok);
    if (m) return m[1]!;
    return localStorage.getItem('k24_session') || 'anon';
  } catch {
    return 'anon';
  }
}

/** 存档在 localStorage 里的真实键名 */
export const scopedKey = (key: string) => `k24s:${saveScope()}:${key}`;

export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(scopedKey(key));
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function saveJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(scopedKey(key), JSON.stringify(value));
  } catch {
    /* 忽略 */
  }
}
