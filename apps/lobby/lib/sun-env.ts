// sun-api 的地址和当前登录 token：很小、不依赖别的模块。
// 广告访客的"先加载游戏"脚本（lite/entry.ts）和大厅共用埋点代码（lib/track.ts、lib/visit.ts），
// 它们只需要这两样；从这里拿，那段脚本就不会把整个钱包（lib/server-wallet.ts）一起打包进去。
export const SUN_API = (process.env.NEXT_PUBLIC_SUN_API ?? "").replace(/\/$/, "");

/** 存登录 token 的 localStorage 键（lib/server-wallet.ts、lib/early-boot.ts 用同一个） */
export const TOKEN_KEY = "k24_sun_token";

export function currentToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}
