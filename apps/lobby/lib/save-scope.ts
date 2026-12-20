"use client";
// 本地存档按账号分开（和 games/_kit/src/storage.ts 同一规则，改一处要同步另一处）：
// 当前账号 = sun-api 登录 token 里的 userId；本地钱包模式用 k24_session。
export function saveScope(): string {
  try {
    const m = /^v\d+\.([^.]+)\./.exec(localStorage.getItem("k24_sun_token") ?? "");
    if (m) return m[1]!;
    return localStorage.getItem("k24_session") || "anon";
  } catch {
    return "anon";
  }
}

/** 当前账号的存档键 */
export const scopedKey = (key: string) => `k24s:${saveScope()}:${key}`;

export function readNum(key: string): number {
  try { return Number(localStorage.getItem(scopedKey(key)) || 0); } catch { return 0; }
}
export function writeNum(key: string, n: number) {
  try { localStorage.setItem(scopedKey(key), String(n)); } catch { /* 无痕模式 */ }
}
