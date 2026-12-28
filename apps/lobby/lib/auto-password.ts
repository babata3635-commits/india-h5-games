"use client";
// 一键注册时自动生成的密码，在这台设备上记着，直到玩家自己改密码。
// 为什么要记：一键注册的号只有 8 位 ID + 随机密码，密码只在建号那一下显示一次。
// 玩家没记下就退出，就再也登不回去（12-25 账号 74425555：注册 30 秒后退出，登不上）。
// 记着以后：退出前再把 ID 和密码给他看一遍；回到登录页自动填好密码；个人中心能看到密码。
// 只存在本机 localStorage，不上传；玩家改了密码或注销账号就删掉。
import type { Lang } from "@/lib/i18n";

const KEY = "k24_auto_pw";

export type AutoPassword = { loginId: string; password: string };

export function autoPassword(loginId?: string | null): AutoPassword | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null") as AutoPassword | null;
    if (!v || typeof v.loginId !== "string" || typeof v.password !== "string") return null;
    if (loginId !== undefined && v.loginId !== loginId) return null;
    return v;
  } catch { return null; }
}

export function rememberAutoPassword(loginId: string, password: string) {
  try { localStorage.setItem(KEY, JSON.stringify({ loginId, password })); } catch { /* 无痕模式等：不存 */ }
}

export function forgetAutoPassword(loginId?: string | null) {
  try {
    if (loginId && autoPassword(loginId) === null) return; // 记的是别的号，不动
    localStorage.removeItem(KEY);
  } catch { /* ignore */ }
}

const fmtId = (id: string) => `${id.slice(0, 4)} ${id.slice(4)}`;

/**
 * 退出登录前确认。号是一键注册的、密码还没改过：把 ID 和密码再显示一遍，让玩家记下来。
 * 返回 false 表示玩家取消。
 */
export function confirmLogout(loginId: string | null | undefined, lang: Lang, plainText: string): boolean {
  const auto = loginId ? autoPassword(loginId) : null;
  if (!auto) return window.confirm(plainText);
  const msg = lang === "hi"
    ? `लॉग आउट से पहले यह लिख लें — वापस लॉग इन करने के लिए ज़रूरी है:\n\nID: ${fmtId(auto.loginId)}\nपासवर्ड: ${auto.password}\n\nलिख लिया? लॉग आउट करें?`
    : lang === "hl"
    ? `Log out se pehle ye likh lo — wapas Login karne ke liye chahiye:\n\nID: ${fmtId(auto.loginId)}\nPassword: ${auto.password}\n\nLikh liya? Abhi log out karna hai?`
    : `Write this down before you log out — you need it to log back in:\n\nID: ${fmtId(auto.loginId)}\nPassword: ${auto.password}\n\nSaved it? Log out now?`;
  return window.confirm(msg);
}
