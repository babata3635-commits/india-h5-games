"use client";
// 后台「运营设置」里的公开部分：新人奖励金额（弹窗文案里显示）、弹窗广告配置、人气展示。
// 来自 sun-api GET /v1/promo，每次打开页面拉一次；没有服务端（本地钱包）时奖励为 0、没有广告。
import { useEffect, useState } from "react";
import { SUN_API } from "@/lib/server-wallet";
import type { HypeConfig } from "@/lib/hype";
import type { TrackingConfig } from "@/lib/track";
import type { SignupBadgeStyle } from "@/components/SignupBadge";
import type { PartnerPixel } from "@/lib/partner-pixel";

export type AdCreative = { id: string; image: string; link: string; weight: number; enabled: boolean; advertiser?: string; /** 商家自己的像素 */ pixel?: PartnerPixel };
export type AdsConfig =
  | { enabled: false }
  | {
      enabled: true;
      onEnterGame: boolean;
      onGameOver: boolean;
      showToRegistered: boolean;
      minIntervalSec: number;
      maxPerDay: number;
      closeAfterSec: number;
      source: "images" | "code";
      creatives: AdCreative[];
      code: string;
    };
/** 游戏界面挂屏广告（后台「运营设置 → 游戏界面挂屏广告」）：手机端顶部横幅 creatives、电脑端两侧竖幅 side；空 = 放自家游戏图 */
export type BannerConfig = { enabled: false } | { enabled: true; showToRegistered: boolean; rotateSec: number; creatives: AdCreative[]; side: AdCreative[] };
/** 还没拉到配置（或本地钱包没有服务端）时：开着、放自家游戏图 */
export const DEFAULT_BANNER: BannerConfig = { enabled: true, showToRegistered: true, rotateSec: 5, creatives: [], side: [] };
/** 节日活动（后台「节日活动」）：active = 现在开着；testers = 有测试账号，登录的人要再问一次 /v1/festival */
export type FestivalFlag = { active: boolean; testers?: boolean; eventId?: string; titleEn?: string; titleHi?: string; endAt?: number | null };
/** 过关面板上的注册好礼按钮（后台「运营设置 → 注册好礼按钮」）。金额用 bonus.register */
export type SignupBadgeConfig = { enabled: false } | { enabled: true; every: number; look: SignupBadgeStyle | "rotate"; textHl: string; textEn: string; textHi: string; /** 点击打开的网址，空 = 注册 SunQQ 账号 */ link?: string; /** 有 link 时：统计用的广告编号、注册用户也显示、商家像素 */ id?: string; showToRegistered?: boolean; pixel?: PartnerPixel; /** 第二行小字，{sun} = 注册送的数 */ subHl?: string; subEn?: string; subHi?: string };
/** 会自己弹出来的窗口（后台「运营设置 → 自动弹窗」），没有这一项 = 全关 */
export type PopupsConfig = { howto: boolean; guestGate: boolean };
export type Promo = { bonus: { guestStart: number; register: number }; ads: AdsConfig; hype: HypeConfig; tracking?: TrackingConfig; banner?: BannerConfig; festival?: FestivalFlag; signupBadge?: SignupBadgeConfig; popups?: PopupsConfig };

const EMPTY: Promo = { bonus: { guestStart: 0, register: 0 }, ads: { enabled: false }, hype: { enabled: false } };
let cached: Promo | null = null;
let loading: Promise<Promo> | null = null;

export function loadPromo(): Promise<Promo> {
  if (cached) return Promise.resolve(cached);
  if (!SUN_API) return Promise.resolve(EMPTY);
  const get = () => fetch(`${SUN_API}/v1/promo`).then((r) => (r.ok ? (r.json() as Promise<Promo>) : EMPTY));
  // <head> 里的抢跑脚本（lib/early-promo.ts）已经在拿了就用它的；它没拿到（返回 null）再自己拿一次
  const early = typeof window === "undefined" ? undefined : (window as unknown as { __k24promo?: Promise<Promo | null> }).__k24promo;
  loading ??= (early ? early.then((p) => p ?? get()) : get())
    .catch(() => EMPTY)
    .then((p) => (cached = p?.bonus && p?.ads ? { ...p, hype: p.hype ?? { enabled: false } } : EMPTY))
    .finally(() => { loading = null; });
  return loading;
}

export function usePromo(): Promo | null {
  const [p, setP] = useState<Promo | null>(cached);
  useEffect(() => {
    let live = true;
    void loadPromo().then((x) => { if (live) setP(x); });
    return () => { live = false; };
  }, []);
  return p;
}

/** 注册送多少 Sun（0 = 没有注册奖励或还没拉到）。 */
export function useSignupBonus(): number {
  return usePromo()?.bonus.register ?? 0;
}

/** 人气展示配置（没开或还没拉到时 enabled:false） */
export function useHype(): HypeConfig {
  return usePromo()?.hype ?? { enabled: false };
}

/** 游戏界面挂屏广告配置 */
export function useBanner(): BannerConfig {
  const b = usePromo()?.banner;
  return b ? (b.enabled ? { ...b, creatives: b.creatives ?? [], side: b.side ?? [] } : b) : DEFAULT_BANNER;
}
