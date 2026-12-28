"use client";
// 注册账号（sun-api）：手机号/邮箱验证码、Google 登录、个人资料、收藏、最近玩过、登出、注销。
// 只在服务端钱包模式（设置了 NEXT_PUBLIC_SUN_API）下使用。所有判断都在 sun-api，前端只负责展示。
// 接口见 docs/contracts/account-api.md。
//
// 这个文件不能 import lib/store.ts（store 要 import 它）。
import type { Lang } from "./i18n";
import { announceBonus, type BonusReply } from "./guest-bonus";
import { forgetLastAccount, rememberAccount } from "./last-account";
import { forgetAutoPassword } from "./auto-password";
import { deviceDigest } from "./device-digest";
import { identify, syncAttribution, track } from "./track";
import {
  ACCOUNT_LOST,
  SERVER_WALLET,
  SUN_API,
  currentToken,
  getHttpWallet,
  hasAccountToken,
  refreshLedger,
  refreshWallet,
  setServerBalance,
  setSessionToken,
  toServerTx,
  type LedgerRow,
  type ServerTx,
  type ServerTxType,
} from "./server-wallet";

export type Me = {
  userId: string;
  shortId: string;
  registered: boolean;
  registeredAt: number | null;
  createdAt: number;
  nickname: string | null;
  /** 个人签名，最多 50 个字符 */
  bio?: string | null;
  avatar: string | null;
  lang: Lang | null;
  phone: string | null;
  email: string | null;
  google: boolean;
  /** ID + 密码登录用的 8 位 ID；没设过密码为 null */
  loginId?: string | null;
  /** 8 位数字玩家 ID：识别、加好友、转阳光、登录 */
  playerId?: string;
  /** 自定义用户名（可登录） */
  username?: string | null;
  balance: number;
  stars: number;
  /** 被禁用/拉黑时有值：账号只读 */
  ban?: { kind: "suspended" | "blacklisted"; until: number | null; reason: string | null; since: number | null } | null;
};
export type AuthMethods = { password?: boolean; phone: boolean; whatsapp?: boolean; email: boolean; googleClientId: string | null; testMode: boolean };
export type ApiFail = { ok: false; code: string; message?: string; retryAfter?: number; attemptsLeft?: number };
export type SignIn = { ok: true; isNew: boolean; upgraded: boolean; merged: number; linked: boolean; loginId?: string };

const ME_CACHE = "k24_me_cache";
const EVT = "k24:store";

let me: Me | null = null;
let favs: string[] | null = null;
let history: { slug: string; plays: number; at: number }[] | null = null;

function emit() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(EVT));
}

function readCache(): Me | null {
  try {
    const v = localStorage.getItem(ME_CACHE);
    return v ? (JSON.parse(v) as Me) : null;
  } catch { return null; }
}

/** 当前账号（游客也有）。刷新页面时先用上次缓存，refreshMe() 之后是服务端的最新值。 */
export function serverMe(): Me | null {
  if (!SERVER_WALLET || typeof window === "undefined") return null;
  if (!me) me = readCache();
  // 缓存的是注册账号，但 token 已经不是了（登出 / 被吊销）：不再显示
  if (me?.registered && !hasAccountToken()) return null;
  return me;
}

function setMe(next: Me | null) {
  me = next;
  try {
    if (next) localStorage.setItem(ME_CACHE, JSON.stringify(next));
    else localStorage.removeItem(ME_CACHE);
  } catch { /* ignore */ }
  if (next?.registered && next.loginId) rememberAccount({ loginId: next.loginId, username: next.username ?? null });
  if (next) setServerBalance(next.balance);
  emit();
}

/** 调 sun-api。需要登录的接口会先确保有 token（没有就游客登录）。 */
async function api<T>(method: string, path: string, body?: unknown, opts: { auth?: boolean } = {}): Promise<{ ok: true; data: T } | ApiFail> {
  const auth = opts.auth ?? true;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (auth) {
    if (!currentToken()) await getHttpWallet().login();
    headers.authorization = `Bearer ${currentToken() ?? ""}`;
  } else if (currentToken()) {
    // 登录接口也带上当前 token：游客会被升级 / 并入，注册账号是绑定
    headers.authorization = `Bearer ${currentToken()}`;
  }
  let res: Response;
  try {
    res = await fetch(`${SUN_API}/v1${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    return { ok: false, code: "NETWORK" };
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    if (res.status === 401 && auth) {
      const wasAccount = hasAccountToken();
      setSessionToken(null);
      if (wasAccount) forgetAccount();
    }
    return {
      ok: false,
      code: String(data.error ?? res.status),
      message: typeof data.message === "string" ? data.message : undefined,
      retryAfter: typeof data.retryAfter === "number" ? data.retryAfter : Number(res.headers.get("retry-after")) || undefined,
      attemptsLeft: typeof data.attemptsLeft === "number" ? data.attemptsLeft : undefined,
    };
  }
  return { ok: true, data: data as T };
}

export async function refreshMe(): Promise<Me | null> {
  if (!SERVER_WALLET) return null;
  const r = await api<Me>("GET", "/me");
  if (r.ok) setMe(r.data);
  return r.ok ? r.data : serverMe();
}

let methodsCache: Promise<AuthMethods | null> | null = null;
export function authMethods(): Promise<AuthMethods | null> {
  methodsCache ??= api<AuthMethods>("GET", "/auth/methods", undefined, { auth: false }).then((r) => (r.ok ? r.data : null));
  return methodsCache;
}

export type OtpChannel = "phone" | "email";
export async function sendOtp(channel: OtpChannel, target: string, via: "sms" | "whatsapp" = "sms") {
  return api<{ otpId: string; expiresAt: number; resendAfter: number; devCode?: string }>("POST", "/auth/otp/send", channel === "phone" ? { channel, target, via } : { channel, target }, { auth: false });
}

type SignInData = { token?: string; userId: string; isNew: boolean; upgraded: boolean; merged: number; linked: boolean; loginId?: string; bonus?: BonusReply | null };
async function afterSignIn(r: { ok: true; data: SignInData } | ApiFail, method: "otp" | "password" | "google"): Promise<SignIn | ApiFail> {
  if (!r.ok) return r;
  // 埋点：新注册/游客升级记 sign_up（id 和服务端回传一致），老账号登录记 login
  identify(r.data.userId);
  if (r.data.isNew || r.data.upgraded) track("sign_up", { method, id: `signup-${r.data.userId}` });
  else track("login", { method });
  syncAttribution();
  if (r.data.token) setSessionToken(r.data.token);
  favs = null;
  history = null;
  await Promise.all([refreshMe(), refreshWallet(), refreshLedger(), refreshFavorites(), refreshHistory()]);
  announceBonus(r.data.bonus, "register"); // 注册奖励：动画 + 余额
  return { ok: true, isNew: r.data.isNew, upgraded: r.data.upgraded, merged: r.data.merged, linked: r.data.linked, loginId: r.data.loginId };
}

export async function verifyOtp(otpId: string, code: string) {
  return afterSignIn(await api<SignInData>("POST", "/auth/otp/verify", { otpId, code }, { auth: false }), "otp");
}

/** 设密码注册（可带自定义用户名）：登录名是 8 位玩家 ID（结果里的 loginId）或用户名。游客会被升级，注册账号是加一个密码登录方式。 */
export async function passwordRegister(password: string, username?: string) {
  // dev：设备摘要，服务端按它限每台设备用用户名建号的个数（谷歌、邮箱不限）
  const dev = await deviceDigest();
  return afterSignIn(await api<SignInData>("POST", "/auth/password/register", { password, ...(username ? { username } : {}), ...(dev ? { dev } : {}) }, { auth: false }), "password");
}

/** login = 8 位玩家 ID 或用户名 */
export async function passwordLogin(login: string, password: string) {
  return afterSignIn(await api<SignInData>("POST", "/auth/password/login", { login, password }, { auth: false }), "password");
}

export async function setUsername(username: string) {
  const r = await api<{ username: string }>("PUT", "/me/username", { username });
  if (r.ok) await refreshMe();
  return r;
}

export async function changePassword(oldPassword: string, newPassword: string) {
  return api<{ loginId: string }>("PUT", "/me/password", { oldPassword, newPassword });
}

export async function googleSignIn(idToken: string) {
  return afterSignIn(await api<SignInData>("POST", "/auth/google", { idToken }, { auth: false }), "google");
}

/** 本地清掉注册账号的痕迹，回到游客。 */
function forgetAccount() {
  setMe(null);
  favs = null;
  history = null;
  setServerBalance(0);
  emit();
  void refreshMe(); // 拿到新的游客账号
  void refreshWallet();
}

export async function signOutServer() {
  if (hasAccountToken()) await api("POST", "/auth/logout");
  setSessionToken(null);
  forgetAccount();
}

export async function deleteServerAccount(): Promise<boolean> {
  const r = await api("POST", "/me/delete", { confirm: "DELETE" });
  if (!r.ok) return false;
  forgetLastAccount(); // 号已注销：不要再提示"登录回这个号"
  forgetAutoPassword();
  setSessionToken(null);
  forgetAccount();
  return true;
}

export async function saveProfile(patch: { nickname?: string; avatar?: string; lang?: Lang; bio?: string }) {
  const r = await api<Me>("PUT", "/me", patch);
  if (r.ok) setMe(r.data);
  return r;
}

// ---------- 收藏、最近玩过 ----------

export function serverFavorites(): string[] { return favs ?? []; }
export async function refreshFavorites() {
  const r = await api<{ items: { slug: string }[] }>("GET", "/me/favorites");
  if (r.ok) { favs = r.data.items.map((i) => i.slug); emit(); }
}
/** 乐观更新：先改界面，失败再改回来。返回 true = 加入收藏。 */
export function toggleServerFavorite(slug: string): boolean {
  const list = [...serverFavorites()];
  const i = list.indexOf(slug);
  const add = i < 0;
  if (add) list.unshift(slug); else list.splice(i, 1);
  favs = list;
  emit();
  void api(add ? "PUT" : "DELETE", `/me/favorites/${encodeURIComponent(slug)}`).then((r) => { if (!r.ok) void refreshFavorites(); });
  return add;
}

export function serverHistory() { return history ?? []; }
export async function refreshHistory() {
  const r = await api<{ items: { slug: string; plays: number; at: number }[] }>("GET", "/me/history?limit=50");
  if (r.ok) { history = r.data.items; emit(); }
}
export function recordServerPlay(slug: string) {
  const prev = serverHistory().find((h) => h.slug === slug);
  history = [{ slug, plays: (prev?.plays ?? 0) + 1, at: Date.now() }, ...serverHistory().filter((h) => h.slug !== slug)];
  emit();
  void api("POST", "/me/history", { slug });
}

// ---------- 流水（个人中心的分类记录） ----------

export async function ledgerPage(type: ServerTxType | null, cursor: string | null) {
  const q = new URLSearchParams({ limit: "20" });
  if (type) q.set("type", type);
  if (cursor) q.set("cursor", cursor);
  const r = await api<{ items: LedgerRow[]; nextCursor: string | null }>("GET", `/wallet/ledger?${q}`);
  return r.ok ? { items: r.data.items.map(toServerTx) as ServerTx[], nextCursor: r.data.nextCursor } : null;
}

/** 启动时调用一次：拉账号、收藏、最近玩过，监听"账号被登出"。 */
let started = false;
export function startAccountSync() {
  if (!SERVER_WALLET || started || typeof window === "undefined") return;
  started = true;
  window.addEventListener(ACCOUNT_LOST, () => forgetAccount());
  void refreshMe();
  void refreshFavorites();
  void refreshHistory();
}
