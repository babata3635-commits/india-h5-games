"use client";
// Compatibility shim: the wallet now lives in lib/store.ts (per-account, persisted locally).
export {
  getBalance,
  addSun,
  isFirstRechargeUsed,
  markFirstRechargeUsed,
  getRedeemedKeys,
  rememberRedeemedKey,
  validateRedeemKey,
  redeemKey,
  keyChecksum,
} from "./store";
export type { RedeemResult } from "./store";
