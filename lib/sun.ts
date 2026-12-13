"use client";
export const SUN_BALANCE_KEY = "sun_balance";
export const FIRST_RECHARGE_KEY = "first_recharge_used";
export const REDEEMED_KEYS = "sun_redeemed_keys";

export function getBalance(): number { if (typeof window === "undefined") return 0; return Number(localStorage.getItem(SUN_BALANCE_KEY) || 0); }
export function addSun(amount: number): number { const next = getBalance() + amount; localStorage.setItem(SUN_BALANCE_KEY, String(next)); window.dispatchEvent(new CustomEvent("sun:balance")); return next; }
export function isFirstRechargeUsed(): boolean { if (typeof window === "undefined") return false; return localStorage.getItem(FIRST_RECHARGE_KEY) === "true"; }
export function markFirstRechargeUsed(): void { localStorage.setItem(FIRST_RECHARGE_KEY, "true"); }
export function getRedeemedKeys(): string[] { if (typeof window === "undefined") return []; return JSON.parse(localStorage.getItem(REDEEMED_KEYS) || "[]"); }
export function rememberRedeemedKey(key: string): void { const list = getRedeemedKeys(); list.push(key.toUpperCase()); localStorage.setItem(REDEEMED_KEYS, JSON.stringify(list)); }

export type RedeemResult = { ok: boolean; amount?: 100000 | 200000; reason?: string };
export function validateRedeemKey(input: string): RedeemResult {
  const key = input.trim().toUpperCase();
  const match = /^(KH)(100|200)-([0-9A-Z])$/.exec(key);
  if (!match) return { ok: false, reason: "Key format must be KH100-XXXX or KH200-XXXX." };
  const [, prefix, tier, check] = match;
  // Checksum per drama-site spec: ASCII sum of the first three characters (K, H, tier digit) mod 36.
  const sum = [...prefix.slice(0, 3)].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  if (alphabet[sum % 36] !== check) return { ok: false, reason: "This key failed checksum validation." };
  return { ok: true, amount: tier === "100" ? 100000 : 200000 };
}
