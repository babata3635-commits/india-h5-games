"use client";
// 这台设备上次登录的注册账号（只记 8 位 ID 和用户名，不记密码）。
// 为什么要记：登出后再点"注册"类按钮（任务大厅签到、砸金蛋、Sun 不够……）原来会一键新建账号，
// 玩家以为是"重新登录"，结果进了一个新号：阳光瓶是满的、签到和看视频重置、又弹注册送 Sun。
// 现在记得上次的号，登录窗口就先显示"登录回这个号"，不自动建新号；想要新号可以点"注册"。
const KEY = "k24_last_account";

export type LastAccount = { loginId: string; username: string | null };

export function lastAccount(): LastAccount | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null") as LastAccount | null;
    return v && typeof v.loginId === "string" && /^\d{8}$/.test(v.loginId) ? v : null;
  } catch { return null; }
}

export function rememberAccount(a: LastAccount) {
  try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* 无痕模式等：不存 */ }
}

export function forgetLastAccount() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
