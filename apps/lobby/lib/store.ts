"use client";
// SunQQ local account store. All data persists in localStorage, scoped per user ID.
// Swap the AuthBackend implementation (lib/backend.ts) for Supabase/Firebase later.
import { useEffect, useState } from "react";
import { vipRedeemBonus, vipStatus, vipTier, spentFromTotals, type VipStatus } from "@khelo/sun-vip";
import { SERVER_WALLET, serverBalance, serverLedger, serverRedeem, serverVip } from "./server-wallet";
import { track } from "./track";
import { recordServerPlay, serverFavorites, serverHistory, serverMe, signOutServer, toggleServerFavorite, type Me } from "./account";

export type AuthMethod = "phone" | "email" | "google" | "id" | "guest";
export type User = {
  uid: string;
  nickname: string;
  avatar: string;
  method: AuthMethod;
  contact: string;
  createdAt: number;
  reviveCards: number;
  /** 旧版"充值 ₹500 解锁"的 VIP 标记，已不用；等级见 getVip() */
  vip?: boolean;
  totalRechargeInr: number;
};
export type TxType = "welcome" | "recharge" | "redeem" | "item" | "bet" | "win" | "play" | "gift";
export type Transaction = { id: string; type: TxType; sun: number; inr?: number; note: string; at: number };
export type HistoryItem = { slug: string; title: string; thumb?: string; at: number; plays?: number };

const USERS = "k24_users";
const SESSION = "k24_session";
const REDEEMED = "k24_redeemed_keys"; // device-wide, unscoped on purpose
const EVT = "k24:store";
export const WELCOME_BONUS = 5000;

const isBrowser = () => typeof window !== "undefined";
function read<T>(key: string, fallback: T): T {
  if (!isBrowser()) return fallback;
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function write(key: string, value: unknown) {
  if (!isBrowser()) return;
  localStorage.setItem(key, JSON.stringify(value));
  window.dispatchEvent(new CustomEvent(EVT));
  window.dispatchEvent(new CustomEvent("sun:balance"));
}

const scope = (name: string) => `k24_${currentUid() || "anon"}_${name}`;

// ---------- accounts ----------
export function getUsers(): Record<string, User> { return read(USERS, {} as Record<string, User>); }
export function currentUid(): string | null { return isBrowser() ? localStorage.getItem(SESSION) : null; }
/**
 * 当前登录的用户。服务端钱包模式下只有注册账号才算"已登录"（游客账号是隐式的，页头显示登录按钮），
 * 游客也要看的地方（个人中心）用 getAccountUser()。
 */
export function getUser(): User | null {
  if (SERVER_WALLET) { const u = getAccountUser(); return u && u.method !== "guest" ? u : null; }
  const uid = currentUid(); return uid ? getUsers()[uid] || null : null;
}

function meToUser(m: Me): User {
  const method: AuthMethod = !m.registered ? "guest" : m.phone ? "phone" : m.email ? "email" : m.google ? "google" : m.loginId ? "id" : "guest";
  return {
    uid: m.shortId,
    nickname: m.nickname || `${m.registered ? "Player" : "Guest"}${m.shortId.slice(-4)}`,
    avatar: m.avatar || "🏏",
    method,
    contact: m.phone || m.email || (m.google ? "Google" : m.username ? `@${m.username}` : ""),
    createdAt: m.createdAt,
    reviveCards: 0,
    vip: false,
    totalRechargeInr: 0,
  };
}
/** 包括游客在内的当前账号（服务端模式）；本地模式等同 getUser()。 */
export function getAccountUser(): User | null {
  if (!SERVER_WALLET) return getUser();
  const m = serverMe();
  return m ? meToUser(m) : null;
}

function newUid() { return String(Math.floor(10000000 + Math.random() * 89999999)); }

export function updateUser(patch: Partial<User>): User | null {
  const u = getUser(); if (!u) return null;
  const users = getUsers(); const next = { ...u, ...patch }; users[u.uid] = next; write(USERS, users); return next;
}

export function signIn(method: AuthMethod, contact: string): { user: User; isNew: boolean } {
  const users = getUsers();
  const norm = method === "email" ? contact.trim().toLowerCase() : contact.replace(/\s+/g, "");
  let existing: User | undefined;
  if (method === "guest") {
    const guestUid = isBrowser() ? localStorage.getItem("k24_guest_uid") : null;
    existing = guestUid ? users[guestUid] : undefined;
  } else {
    existing = Object.values(users).find((u) => u.method === method && u.contact === norm);
  }
  if (existing) { localStorage.setItem(SESSION, existing.uid); write(USERS, users); return { user: existing, isNew: false }; }
  const uid = newUid();
  const user: User = {
    uid, method, contact: method === "guest" ? "" : norm,
    nickname: method === "guest" ? `Guest${uid.slice(-4)}` : `Player${uid.slice(-4)}`,
    avatar: "🏏", createdAt: Date.now(), reviveCards: 1, vip: false, totalRechargeInr: 0,
  };
  users[uid] = user;
  localStorage.setItem(SESSION, uid);
  if (method === "guest") localStorage.setItem("k24_guest_uid", uid);
  write(USERS, users);
  addSun(WELCOME_BONUS, { type: "welcome", note: "Welcome bonus" });
  return { user, isNew: true };
}
export function logout() {
  if (!isBrowser()) return;
  if (SERVER_WALLET) { void signOutServer(); return; }
  localStorage.removeItem(SESSION); write(USERS, getUsers());
}

// ---------- wallet ----------
// 设置了 NEXT_PUBLIC_SUN_API（SERVER_WALLET）时，余额和流水来自服务端（lib/server-wallet.ts），
// 这里的 getBalance 只是读显示用的缓存，addSun / spendSun / redeemKey 一律不生效：
// 前端不能自己加减余额。没设置时沿用下面的浏览器本地钱包，只供本地开发。
const SERVER_TX_TYPE = { redeem: "redeem", spend: "item", adjust: "welcome", bonus: "welcome", purchase: "recharge", bet: "bet", win: "win", transfer_out: "gift", transfer_in: "gift" } as const;
export function getBalance(): number { return SERVER_WALLET ? serverBalance() : Number(read(scope("balance"), 0)); }
export function getTransactions(): Transaction[] {
  if (SERVER_WALLET) return serverLedger().map((t) => ({ id: t.id, type: SERVER_TX_TYPE[t.type] ?? "item", sun: t.sun, note: t.note, at: t.at }));
  return read(scope("tx"), [] as Transaction[]);
}
export function spendSun(amount: number, note: string): boolean {
  if (SERVER_WALLET) return false; // 服务端钱包只能通过阳光 SDK 按道具扣费（POST /v1/spend）
  if (getBalance() < amount) return false;
  addSun(-amount, { type: "item", note });
  return true;
}
export function addSun(amount: number, tx?: Omit<Transaction, "id" | "at" | "sun">): number {
  if (SERVER_WALLET) return getBalance(); // 服务端钱包：前端不能改余额
  const type = tx?.type;
  const next = getBalance() + amount;
  if (isBrowser()) localStorage.setItem(scope("balance"), JSON.stringify(next));
  if (tx) {
    const list = getTransactions();
    list.unshift({ ...tx, sun: amount, id: `TX${Date.now()}${Math.floor(Math.random() * 1000)}`, at: Date.now() });
    if (isBrowser()) localStorage.setItem(scope("tx"), JSON.stringify(list.slice(0, 200)));
  }
  if (type === "recharge" && tx?.inr) {
    const u = getUser();
    if (u) updateUser({ totalRechargeInr: u.totalRechargeInr + tx.inr });
  }
  write(scope("balance"), next);
  return next;
}
// ---------- VIP 等级 ----------
// 规则在 @khelo/sun-vip：按累计消耗定 1–10 级，等级越高兑换 Key 加赠越多。
// 服务端钱包时等级由 sun-api 算（GET /v1/wallet 的 vip）；本地钱包按本地流水算，只供开发。
// 只有登录（注册）账号有等级，游客返回 null（用户定）。
export function getVip(): VipStatus | null {
  if (SERVER_WALLET) {
    const v = getUser() ? serverVip() : null;
    return v ? { ...v, playBonusPct: v.playBonusPct ?? vipTier(v.level).playBonusPct } : null;
  }
  const u = getUser();
  if (!u || u.method === "guest") return null;
  const t = { spend: 0, bet: 0, win: 0 };
  for (const x of read(scope("tx"), [] as Transaction[])) {
    if (x.type === "item" && x.sun < 0) t.spend += x.sun;
    else if (x.type === "bet") t.bet += x.sun;
    else if (x.type === "win") t.win += x.sun;
  }
  return vipStatus(spentFromTotals(t));
}

export function isFirstRechargeUsed(): boolean { return read(scope("first_recharge"), false); }
export function markFirstRechargeUsed() { write(scope("first_recharge"), true); }

// ---------- favorites & history ----------
export function getFavorites(): string[] { return SERVER_WALLET ? serverFavorites() : read(scope("favs"), [] as string[]); }
export function toggleFavorite(slug: string): boolean {
  if (SERVER_WALLET) return toggleServerFavorite(slug);
  const list = getFavorites(); const i = list.indexOf(slug);
  if (i >= 0) list.splice(i, 1); else list.unshift(slug);
  write(scope("favs"), list); return i < 0;
}
export function getHistory(): HistoryItem[] {
  if (SERVER_WALLET) return serverHistory().map((h) => ({ slug: h.slug, title: h.slug, at: h.at, plays: h.plays }));
  return read(scope("history"), [] as HistoryItem[]);
}
export function recordPlay(item: Omit<HistoryItem, "at">) {
  if (SERVER_WALLET) { recordServerPlay(item.slug); return; }
  const list = getHistory().filter((h) => h.slug !== item.slug);
  list.unshift({ ...item, at: Date.now() }); write(scope("history"), list.slice(0, 50));
}

// ---------- drama key redemption ----------
export function getRedeemedKeys(): string[] { return read(REDEEMED, [] as string[]); }
export function rememberRedeemedKey(key: string) { write(REDEEMED, [...getRedeemedKeys(), key.trim().toUpperCase()]); }
// Checksum per drama-site spec: ASCII sum of the first three characters of the key
// (K, H, tier digit) mod 36, mapped onto 0-9A-Z; must equal the last character.
const KEY_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export function keyChecksum(key: string) {
  const sum = [...key.slice(0, 3)].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return KEY_ALPHABET[sum % 36];
}
export type RedeemResult = { ok: boolean; amount?: number; /** VIP 加赠 */ vipBonus?: number; reason?: string; code?: "KEY_INVALID" | "KEY_USED" | "RATE_LIMITED" | "ACCOUNT_BANNED" | "NETWORK" | "UNKNOWN" };
export function validateRedeemKey(raw: string): RedeemResult {
  const key = raw.trim().toUpperCase();
  const m = /^KH(100|200)-([0-9A-Z]{4})$/.exec(key);
  if (!m) return { ok: false, reason: "Key format must be KH100-XXXX or KH200-XXXX." };
  if (keyChecksum(key) !== key[key.length - 1]) return { ok: false, reason: "This key failed checksum validation." };
  if (getRedeemedKeys().includes(key)) return { ok: false, reason: "This key has already been redeemed on this device." };
  return { ok: true, amount: m[1] === "100" ? 100000 : 200000 };
}
export function redeemKey(raw: string): RedeemResult {
  if (SERVER_WALLET) return { ok: false, reason: "Use redeemKeyAsync with the server wallet." };
  const res = validateRedeemKey(raw);
  if (!res.ok || !res.amount) return res;
  const key = raw.trim().toUpperCase();
  rememberRedeemedKey(key);
  const vip = getVip();
  addSun(res.amount, { type: "redeem", note: `Drama key ${key}` });
  const vipBonus = vip ? vipRedeemBonus(vip.level, res.amount) : 0;
  if (vip && vipBonus > 0) addSun(vipBonus, { type: "welcome", note: `Rank ${vip.level} +${vip.redeemBonusPct}%` });
  return { ...res, vipBonus };
}

/**
 * 兑换 Key（界面统一用这个）。
 * 服务端钱包：直接交给 POST /v1/keys/redeem，前端不做任何校验。
 * 本地钱包（仅开发）：沿用上面的旧 KH100/KH200 规则。
 */
export async function redeemKeyAsync(raw: string): Promise<RedeemResult> {
  if (!SERVER_WALLET) {
    const res = redeemKey(raw);
    return res.ok ? res : { ...res, code: /already/.test(res.reason ?? "") ? "KEY_USED" : "KEY_INVALID" };
  }
  const r = await serverRedeem(raw);
  if (r.ok) {
    // 服务端已经记了兑换并回传；这里发浏览器像素，用同一个 id 去重
    track("redeem", { value: r.amount, id: r.redemptionId ? `redeem-${r.redemptionId}` : undefined });
    return { ok: true, amount: r.amount, vipBonus: r.vipBonus };
  }
  const code = r.code === "KEY_USED" || r.code === "RATE_LIMITED" || r.code === "ACCOUNT_BANNED" || r.code === "NETWORK" || r.code === "KEY_INVALID" ? r.code : "UNKNOWN";
  return { ok: false, code, reason: code };
}

// ---------- React hook ----------
export function useStore<T>(selector: () => T, fallback: T): T {
  const [value, setValue] = useState<T>(fallback);
  useEffect(() => {
    const sync = () => setValue(selector());
    sync();
    window.addEventListener(EVT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(EVT, sync); window.removeEventListener("storage", sync); };
  }, []);
  return value;
}
