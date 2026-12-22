"use client";
// 好友和好友互转 Sun（sun-api 的 /v1/friends、/v1/transfers，接口见 docs/contracts/friends-api.md）。
// 只在服务端钱包（设置了 NEXT_PUBLIC_SUN_API）时可用；本地钱包没有好友功能。
import { getHttpWallet, setServerBalance, SUN_API } from "./server-wallet";

const TOKEN = "k24_sun_token"; // 和 server-wallet.ts 用同一个 token

/** level：对方的 VIP 等级，游客（没注册）是 null */
export type FriendPeer = { code: string; name: string | null; avatar: string | null; level: number | null; at: number };
export type Friend = FriendPeer & { canSendAt: number };
export type TransferRules = {
  enabled: boolean;
  minAmount: number;
  maxAmount: number;
  dailySendCap: number;
  dailySendCount: number;
  dailyReceiveCap: number;
  friendMinHours: number;
  maxFriends: number;
  paidSunTransferable: boolean;
  accountReadyAt: number;
  /** 转出前要玩完的局数门槛和已玩局数（economy v2；旧服务端没有） */
  minPlays?: number;
  plays?: number;
  balance: number;
  transferable: number;
  today: { sent: number; sentCount: number; received: number };
};
export type FriendsOverview = {
  code: string;
  friends: Friend[];
  incoming: FriendPeer[];
  outgoing: FriendPeer[];
  transfer: TransferRules;
};
export type TransferItem = { id: string; direction: "in" | "out"; amount: number; code: string | null; name: string | null; avatar: string | null; createdAt: number };

export class FriendsError extends Error {
  constructor(public code: string, message: string, public data: Record<string, unknown> = {}) {
    super(message);
  }
}

function token(): string {
  try { return localStorage.getItem(TOKEN) ?? ""; } catch { return ""; }
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const go = () =>
    fetch(`${SUN_API}/v1${path}`, {
      method,
      headers: { authorization: `Bearer ${token()}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  let res: Response;
  try {
    // 没有 token 或 token 过期时，交给 SDK 按它的规则重新登录（不自己发游客登录，免得把注册账号顶掉）
    if (!token()) await getHttpWallet().getWallet();
    res = await go();
    if (res.status === 401) {
      await getHttpWallet().getWallet();
      res = await go();
    }
  } catch {
    throw new FriendsError("NETWORK", "network error");
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new FriendsError(String(data.error ?? res.status), String(data.message ?? ""), data);
  return data as T;
}

export const getFriends = () => call<FriendsOverview>("GET", "/friends");
export const requestFriend = (code: string) => call<{ status: "friends" | "requested" }>("POST", "/friends/request", { code });
export const respondFriend = (code: string, accept: boolean) => call<{ status: string }>("POST", "/friends/respond", { code, accept });
export const removeFriend = (code: string) => call<{ status: string }>("POST", "/friends/remove", { code });
export const getTransfers = (limit = 10) => call<{ items: TransferItem[]; nextCursor: string | null }>("GET", `/transfers?limit=${limit}`);

/** 转 Sun 给好友。clientTransferId 由调用方生成一次，重试时复用，保证不会重复转。 */
export async function sendSun(toCode: string, amount: number, clientTransferId: string) {
  const r = await call<{ transferId: string; amount: number; toCode: string; balance: number }>("POST", "/transfers", { toCode, amount, clientTransferId });
  setServerBalance(r.balance);
  return r;
}

/** 玩家 ID（8 位数字，好友码就是它）显示成 1234 5678 */
export function formatCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : code;
}

/** 用户输入 → 规范玩家 ID；不合法返回 null */
export function parseCode(input: string): string | null {
  const s = input.replace(/[\s-]/g, "");
  return /^[1-9]\d{7}$/.test(s) ? s : null;
}

/** 玩家资料卡（GET /v1/players/:id）。relation：我和他的关系。 */
export type PlayerCard = {
  playerId: string;
  name: string | null;
  avatar: string | null;
  bio: string | null;
  level: number | null;
  registered: boolean;
  balance: number;
  relation: "self" | "friend" | "requested" | "incoming" | "none" | "closed";
  canSendAt: number | null;
};
export const getPlayer = (playerId: string) => call<PlayerCard>("GET", `/players/${encodeURIComponent(playerId)}`);

/** 任何地方点头像/名字都调这个：弹出玩家资料卡（components/PlayerCardHost.tsx 监听）。 */
export function openPlayer(playerId: string | null | undefined) {
  if (!playerId || typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("k24:player", { detail: playerId }));
}
