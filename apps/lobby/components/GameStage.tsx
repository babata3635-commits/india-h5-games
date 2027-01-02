"use client";
// Immersive game stage: adaptive portrait/landscape viewport, touch-lock,
// draggable float ball in fullscreen, theater mode and a loading skeleton.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { GameDefinition } from "@/data/games";
import GameRenderer from "@/components/GameRenderer";
import { FestivalEntry } from "@/components/Festival";
import FullscreenButton from "@/components/FullscreenButton";
import ItemBar from "@/components/ItemBar";
import { getUser, useStore } from "@/lib/store";
import { useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import GuestGate from "@/components/GuestGate";
import { GUEST_GATE_ON, GUEST_SECONDS, addGuestSeconds, badgeDue, checkLevelProgress, gateMode, guestLimitReached, guestSeconds, type GateReason } from "@/lib/guest-gate";
import type { PanelCornerPayload, PlayStep, ProgressPayload, SpendPrompt } from "@khelo/sun-sdk";
import { SERVER_WALLET } from "@/lib/server-wallet";
import HowToPlay, { HowToButton, hasHowTo, hasSeenHowTo, markHowToSeen } from "@/components/HowToPlay";
import SignupBadge, { SIGNUP_BADGE_STYLES, badgeSub, type SignupBadgeStyle } from "@/components/SignupBadge";
import PopupAd from "@/components/PopupAd";
import { claimGuestStartBonus } from "@/lib/guest-bonus";
import { useBanner, usePromo, type Promo } from "@/lib/promo";
import SiteNotice from "@/components/SiteNotice";
import ScreenAd from "@/components/ScreenAd";
import MoreGamesSheet from "@/components/MoreGamesSheet";
import MoreGamesPanel from "@/components/MoreGamesPanel";
import { houseSlides, rotate, slidesFor } from "@/lib/screen-ads";
import { allGames } from "@/data/games";
import Link from "next/link";
import { recordAdShown, recordRoundDone, shouldShowAd, type AdTrigger } from "@/lib/ads";
import { track } from "@/lib/track";
import { newScope, promoHref, reportSeen, reportTap } from "@/lib/promo-stats";
import { beginSteps, recordStep } from "@/lib/play-steps";
import { markLandingUsed, startVisit, type Visit } from "@/lib/visit";
import { takeLite, type LiteState } from "@/lib/lite";
import { NO_AUTO_HOWTO } from "@/data/howto";
import { markGameLoaded } from "@/components/DeferImg";
import RecordPeek from "@/components/RecordPeek";
import type RecordTop10Modal from "@/components/RecordTop10";
import { STAGE_WINDOWED_EVENT } from "@/lib/records";
import { useRoundRecord } from "@/lib/round-record";

// 排行榜弹窗单独成块：打完第一局才下载，不和游戏抢网速
const loadRecordModal = () => import("@/components/RecordTop10").then((m) => m.default);

const FS_TIP_KEY = "k24_fs_tip_seen";
function dismissFsTip(set: (v: boolean) => void) {
  set(false);
  try { localStorage.setItem(FS_TIP_KEY, "1"); } catch { /* private mode */ }
}
function FullIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </svg>
  );
}

/** 过关面板按钮开着：填了跳转网址，或注册真的有奖励（奖励设成 0 时不能说"注册得好礼"） */
const badgeOn = (p: Promo | null) => !!p?.signupBadge?.enabled && (!!p.signupBadge.link || p.bonus.register > 0);
/** 按钮是我们自己的注册按钮：这时不再弹整屏注册提示 */
const badgeSignsUp = (p: Promo | null) => badgeOn(p) && !!p?.signupBadge?.enabled && !p.signupBadge.link;

function useTheater() {
  const [theater, setTheater] = useState(false);
  useEffect(() => {
    document.documentElement.classList.toggle("k24-theater", theater);
    return () => document.documentElement.classList.remove("k24-theater");
  }, [theater]);
  return [theater, () => setTheater((v) => !v)] as const;
}

// 顶部横幅小广告：用户 2026-12-28 定先不放。电脑端左侧竖幅不受影响
const TOP_BANNER = false;

// 全屏时最顶上的窄条：返回主页、金蛋入口、退出全屏。单独占一条、不盖在游戏上：
// 放在画面里（原来的悬浮球）玩的时候容易误按（12-22 用户反馈）
// 金蛋（12-28 美术调整）：进游戏和玩的时候在这条里，不再盖在游戏画面上（原来的大金蛋会压住各款游戏的标题）。
// 不在玩的时候是"金蛋 + 活动名"的金色小胶囊，玩的时候缩成一个小蛋，少分心。
// 结算面板出来时金蛋挂到面板右上角（见 CornerEgg），这条里就不放了；没报面板位置的游戏仍是胶囊。
function ExitBar({ onExit, label, home, homeLabel, playing, onPanel, children }: { onExit: () => void; label: string; home: string; homeLabel: string; playing: boolean; onPanel: boolean; children?: ReactNode }) {
  return (
    <div className="flex h-7 shrink-0 items-center justify-end gap-2 px-1.5">
      <Link href={home} prefetch={false} aria-label={homeLabel} data-testid="bar-home" className="grid h-7 w-10 shrink-0 place-items-center rounded-full text-base font-black text-[#ffc93c]">←</Link>
      {!playing && !onPanel && <FestivalEntry pill />}
      {playing && !onPanel && <FestivalEntry className="relative !h-7 !w-9 [&_.fz-entry-egg]:!h-[22px] [&_.fz-entry-egg]:!mt-1 [&_.fz-entry-egg]:!w-[19px] [&_[data-testid=festival-dot]]:!right-[-8px] [&_[data-testid=festival-dot]]:!top-[5px]" />}
      <SiteNotice place="bar" />
      {/* 我的最好成绩和名次（打完第一局才有）；后台有滚动公告时（不再是第 2 个元素）让位 */}
      <div className="flex min-w-0 flex-1 justify-center [&:not(:nth-child(2))]:hidden">{children}</div>
      <button type="button" onClick={onExit} data-testid="exit-fullscreen" className="ml-auto flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 text-[#c2cce2]">
        <svg viewBox="0 0 24 24" className="h-[14px] w-[14px]" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /></svg>
        <span className="text-[11px] font-bold leading-none">{label}</span>
      </button>
    </div>
  );
}

/**
 * 挂在游戏结算面板右上角的金蛋，和面板左上角的回主页按钮对称（用户 2026-12-28 定）。
 * 位置是游戏报来的（占游戏画面的比例），比回主页按钮大一圈。
 */
function CornerEgg({ at }: { at: PanelCornerPayload }) {
  return (
    <div className="k24-corner-egg pointer-events-none absolute z-[5] aspect-square" style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%`, width: `${at.size * 125}%` }} data-testid="corner-egg">
      <FestivalEntry className="pointer-events-auto !h-full !w-full [&_.fz-entry-egg]:!h-[86%] [&_.fz-entry-egg]:!w-[68%] [&_[data-testid=festival-dot]]:!right-[4%] [&_[data-testid=festival-dot]]:!top-[2%]" />
    </div>
  );
}

/**
 * 过关面板「下一关」下方的注册好礼按钮。位置是游戏报来的（占游戏画面的比例），
 * 宽度按角上圆按钮的大小换算，跟着面板一起缩放。
 */
function UnderBadge({ at, size, ...badge }: { at: { x: number; y: number }; size: number; look: SignupBadgeStyle; text: string; sub: string; href?: string; tag?: string; onClick: () => void }) {
  return (
    <div className="absolute z-[5] -translate-x-1/2 -translate-y-1/2" style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%`, width: `${size * 600}%` }}>
      <SignupBadge {...badge} />
    </div>
  );
}

export default function GameStage({ game }: { game: GameDefinition }) {
  const [theater, toggleTheater] = useTheater();
  const [fullscreen, setFullscreen] = useState(false);
  const [loaded, setLoaded] = useState(game.component !== undefined); // internal games need no iframe load gate
  const poster = game.thumb;
  // 这次打开的加载、停留时间（见 lib/visit.ts）。放在最前面：后面的 effect 会往里记步骤
  // 广告访客"先加载游戏"时，这条记录和游戏加载好的埋点已经由页面里的小脚本先做了（lib/lite.ts）：接着用，不重复
  const visit = useRef<Visit | null>(null);
  const lite = useRef<LiteState | null>(null);
  useEffect(() => {
    const early = takeLite(game.slug);
    if (early) markLandingUsed();
    const v = early?.visit ?? startVisit(game.slug);
    lite.current = early;
    visit.current = v;
    return () => { v.end(); visit.current = null; lite.current = null; };
  }, [game.slug]);
  const portrait = game.orientation !== "landscape";
  // 首次游戏指引：后台开了「自动弹玩法说明」时，这台设备第一次打开这款游戏自动弹出（默认关，用户 2026-12-29 定）
  const promo = usePromo();
  const guided = hasHowTo(game.slug);
  const [howto, setHowto] = useState(false);
  const autoHowto = NO_AUTO_HOWTO.has(game.slug) ? false : promo ? !!promo.popups?.howto : null; // null = 后台配置还没到
  const played = useRef(""); // 已经在玩的游戏：配置来得晚也不再盖住画面
  useEffect(() => {
    if (!guided || autoHowto === null || hasSeenHowTo(game.slug)) return;
    if (autoHowto && played.current !== game.slug) { setHowto(true); return; }
    // 不自动弹：当作已经看过，新玩家漏斗（开始第一局、走第 1 步…）从这里起算
    beginSteps(game.slug);
    markHowToSeen(game.slug);
  }, [guided, autoHowto, game.slug]);
  const closeHowto = useCallback(() => { if (!hasSeenHowTo(game.slug)) beginSteps(game.slug); markHowToSeen(game.slug); setHowto(false); }, [game.slug]);

  // 游客注册提示（见 lib/guest-gate.ts）
  const { t } = useI18n();
  const { modalOpen, openRedeem } = useUI();
  const isGuest = useStore(() => { const u = getUser(); return !u || u.method === "guest"; }, false);
  const guest = GUEST_GATE_ON && isGuest;
  const guestRef = useRef(guest);
  guestRef.current = guest;
  const sdk = !!game.sdkGameId;
  const mode = gateMode(game.slug, sdk);
  const [hit, setHit] = useState<GateReason | null>(null); // 正在提示注册的原因
  const skipped = useRef(false); // 这次进游戏已经选过"继续以游客身份玩"：不再按关卡/时长提示
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    setHit(null);
    skipped.current = false;
    setLeft(GUEST_SECONDS - guestSeconds(game.slug));
  }, [game.slug, sdk]);
  const gated = guest && hit !== null;
  const gatedRef = useRef(gated);
  gatedRef.current = gated;

  // 弹窗广告（后台「运营设置」）：进游戏时、一局结束时，按频率限制弹出（用上面的 promo）
  // 游戏界面挂屏广告：手机端游戏上方横幅、电脑端竖屏游戏左侧竖幅、右侧其他游戏卡片。所有游戏页（含竞猜）都放；只给游客看时注册用户不显示；全屏时不显示
  const banner = useBanner();
  // 玩家点广告上的 X：这次进游戏不再放广告，并自动全屏（支持全屏 API 的用真全屏；iPhone Safari 不支持普通元素全屏，用页面内铺满）
  const [adsClosed, setAdsClosed] = useState(false);
  // 进游戏默认就是全屏（页面内铺满，不用玩家点）：用户 2026-12-28 定，手机电脑、所有游戏都一样
  const [immersive, setImmersive] = useState(true);
  // 正在玩一局：金蛋收到顶上的窄条里；进游戏的主页和一局结束时是画面右上方的大金蛋（用户 2026-12-28 定）
  const [phase, setPhase] = useState<"menu" | "play" | "over">("menu");
  const playing = phase === "play";
  const onPlayStart = useCallback(() => { played.current = game.slug; visit.current?.mark("play"); setPhase("play"); setBadge(null); }, [game.slug]);
  // 游戏结算面板右上角的位置（游戏报来的；面板关了是 null）：有面板时金蛋挂在那儿，注册好礼按钮挂在它下面。
  // 不看是否在玩：有的游戏"步数用完"之类的面板出来时这一局还没报结束
  const [corner, setCorner] = useState<PanelCornerPayload | null>(null);
  const onPanel = !!corner;
  // 注册好礼按钮：每过几关，结算面板上出现一次；开新的一局就收起。rounds、shown 是这次进游戏的局数、出现次数
  const [badge, setBadge] = useState<SignupBadgeStyle | null>(null);
  const rounds = useRef(0);
  const badgeShown = useRef(0);
  const [gamesOpen, setGamesOpen] = useState(false); // 游戏里点了「更多游戏」
  const openGames = useCallback(() => setGamesOpen(true), []);
  const closeGames = useCallback(() => setGamesOpen(false), []);
  useEffect(() => { setAdsClosed(false); setImmersive(true); setGamesOpen(false); setPhase("menu"); setCorner(null); setBadge(null); rounds.current = 0; badgeShown.current = 0; }, [game.slug]);
  const full = fullscreen || immersive;
  // 进入全屏：支持全屏 API 的用真全屏；iPhone Safari 不支持普通元素全屏，用页面内铺满。全屏时广告横幅被盖住（不显示）
  const enterFull = useCallback(() => {
    const el = document.getElementById("k24-stage");
    const req = el && document.fullscreenEnabled && el.requestFullscreen ? el.requestFullscreen() : null;
    if (req) req.catch(() => setImmersive(true));
    else setImmersive(true);
  }, []);
  const closeAds = useCallback(() => {
    setAdsClosed(true);
    enterFull();
  }, [enterFull]);
  // 手机端右上角的全屏按钮（取代原来的 ? 玩法说明，改版第 12 条）；第一次进游戏页时冒一个"点这里全屏玩"的提示
  const [fsTip, setFsTip] = useState(false);
  useEffect(() => {
    if (howto || full) return;
    try { if (localStorage.getItem(FS_TIP_KEY)) return; } catch { return; }
    // 提示盖在游戏右上角（声音键那里）：出现后玩家一点游戏（焦点进了 iframe，这边收到 blur）就收起，不挡操作
    const onBlur = () => dismissFsTip(setFsTip);
    const show = window.setTimeout(() => { setFsTip(true); window.addEventListener("blur", onBlur); }, 1500);
    const hide = window.setTimeout(() => dismissFsTip(setFsTip), 6000);
    return () => { window.clearTimeout(show); window.clearTimeout(hide); window.removeEventListener("blur", onBlur); };
  }, [howto, full]);
  const tapFull = useCallback(() => { dismissFsTip(setFsTip); enterFull(); }, [enterFull]);
  const exitFull = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    setImmersive(false);
  }, []);
  useEffect(() => {
    if (!immersive) return;
    document.documentElement.classList.add("k24-immersive");
    return () => document.documentElement.classList.remove("k24-immersive");
  }, [immersive]);
  const layoutOn = banner.enabled && (isGuest || banner.showToRegistered) && !full;
  const bannerOn = layoutOn && !adsClosed;
  const { lang, href } = useI18n();
  const [start, setStart] = useState(0); // 每次从随机一张开始（只在浏览器里定，避免和服务端渲染对不上）
  useEffect(() => { setStart(Math.floor(Math.random() * 1000)); }, [game.slug]);
  const barSlides = rotate(slidesFor(banner.enabled ? banner.creatives : [], houseSlides(allGames, game.slug, "banner", lang === "hi")), start);
  // 右侧"其他游戏"：6 款自研游戏（不含竞猜和当前这款），从随机位置开始
  const otherGames = allGames.filter((g) => g.exclusive && g.slug !== game.slug);
  const moreGames = rotate(otherGames, start).slice(0, 6);
  const sideSlides = rotate(slidesFor(banner.enabled ? banner.side : [], houseSlides(allGames.filter((g) => !moreGames.includes(g)), game.slug, "poster", lang === "hi")), start);
  const sideOn = bannerOn && portrait;
  const panelOn = layoutOn && portrait; // 右侧游戏卡片不是广告，关掉广告后仍保留 // 横屏游戏占满宽度，两侧没地方：电脑端也用顶部横幅
  const [ad, setAd] = useState(false);
  const adRef = useRef(false);
  adRef.current = ad;
  const promoRef = useRef(promo);
  promoRef.current = promo;
  const isGuestRef = useRef(isGuest);
  isGuestRef.current = isGuest;
  const tryAd = useCallback((trigger: AdTrigger) => {
    if (adRef.current || !shouldShowAd(promoRef.current?.ads, trigger, !isGuestRef.current)) return;
    recordAdShown();
    setAd(true);
  }, []);
  const closeAd = useCallback(() => setAd(false), []);

  const autoGate = !!promo?.popups?.guestGate; // 后台「自动弹窗 → 游客注册提示」，默认关
  const modalRef = useRef(modalOpen);
  modalRef.current = modalOpen;
  useEffect(() => {
    if (!guest || gated || mode !== "time" || !loaded || !autoGate) return;
    const id = window.setInterval(() => {
      if (skipped.current || document.visibilityState !== "visible" || modalRef.current || adRef.current) return;
      const n = addGuestSeconds(game.slug, 1);
      setLeft(GUEST_SECONDS - n);
      if (n >= GUEST_SECONDS) setHit("time");
    }, 1000);
    return () => window.clearInterval(id);
  }, [guest, gated, mode, loaded, autoGate, game.slug]);
  const onProgress = useCallback((p: ProgressPayload) => {
    if (guestRef.current && checkLevelProgress(game.slug, p) && !skipped.current && promoRef.current?.popups?.guestGate && !badgeSignsUp(promoRef.current)) setHit("levels"); // 后台开了才弹；开了注册好礼按钮就不弹，免得两个注册提示叠在一起
  }, [game.slug]);
  // 游客要花 Sun 时余额不够（送的 Sun 花完了）：挡住要求注册，不直接弹兑换窗口。
  // 游戏那边的扣费先挂着：注册/登录后（拿到注册奖励）当作"可能够了"让游戏再试一次；
  // 点"我有 Key"就打开兑换窗口，兑换结果交回游戏。
  const { promptRedeem } = useUI();
  const pending = useRef<{ resolve: (ok: boolean) => void; prompt: SpendPrompt | null } | null>(null);
  const settle = useCallback((ok: boolean) => {
    const p = pending.current;
    pending.current = null;
    p?.resolve(ok);
  }, []);
  const onOutOfSun = useCallback((prompt: SpendPrompt | null) => {
    if (!guestRef.current) return null;
    settle(false);
    setHit("sun");
    return new Promise<boolean>((resolve) => { pending.current = { resolve, prompt }; });
  }, [settle]);
  // 注册提示弹过之后，游客在有关卡的游戏里用道具要先注册
  const onBeforeSpend = useCallback((prompt: SpendPrompt) => {
    if (!guestRef.current || gateMode(game.slug, sdk) !== "levels" || !guestLimitReached(game.slug, sdk)) return null;
    settle(false);
    setHit("items");
    return new Promise<boolean>((resolve) => { pending.current = { resolve, prompt }; });
  }, [game.slug, sdk, settle]);
  const adAfterGate = useRef(false); // 一局结束时正在提示注册：广告等提示关掉再弹，不叠在一起
  const skipGate = useCallback(() => {
    skipped.current = true;
    setHit(null);
    settle(false);
    if (adAfterGate.current) { adAfterGate.current = false; tryAd("over"); }
  }, [settle, tryAd]);
  const gateRedeem = useCallback(() => {
    setHit(null);
    const p = pending.current;
    pending.current = null;
    if (p?.prompt) void promptRedeem(p.prompt).then(p.resolve);
    else { p?.resolve(false); openRedeem(); }
  }, [openRedeem, promptRedeem]);
  // 登录了：等保存 ID 的窗口关掉，再让游戏接着花 Sun（会重新查余额）
  useEffect(() => {
    if (guest || modalOpen) return;
    setHit(null);
    settle(true);
    if (adAfterGate.current) { adAfterGate.current = false; tryAd("over"); }
  }, [guest, modalOpen, settle, tryAd]);
  useEffect(() => () => settle(false), [game.slug, settle]);
  const onGameOver = useCallback((p: ProgressPayload) => {
    setPhase("over");
    rounds.current++;
    const cfg = promoRef.current?.signupBadge;
    if (cfg?.enabled && badgeOn(promoRef.current) && (guestRef.current || (!!cfg.link && cfg.showToRegistered !== false)) && badgeDue(game.slug, cfg.every, p, rounds.current)) {
      setBadge(cfg.look === "rotate" ? SIGNUP_BADGE_STYLES[badgeShown.current % SIGNUP_BADGE_STYLES.length] : cfg.look);
      badgeShown.current++;
    } else setBadge(null);
    track("game_over", { game: game.slug });
    recordRoundDone();
    window.setTimeout(() => { if (gatedRef.current || (!guestRef.current && modalRef.current)) adAfterGate.current = true; else tryAd("over"); }, 1200); // 让结算画面先出来
  }, [tryAd, game.slug]);

  const badgeCfg = promo?.signupBadge?.enabled ? promo.signupBadge : null;
  const partner = !!badgeCfg?.link; // 填了跳转链接：这颗按钮是商家广告，注册用户也能看
  const showBadge = badge && badgeCfg && (guest || (partner && badgeCfg.showToRegistered !== false)) && !!corner?.under && !gated && !gamesOpen && !howto ? badge : null;
  const badgeScope = useRef(""); // 每出现一次算一次展示
  useEffect(() => { badgeScope.current = badge ? newScope() : ""; }, [badge]);
  useEffect(() => {
    if (!showBadge) return;
    track("badge_show", { game: game.slug });
    if (partner && badgeCfg?.id) reportSeen("badge", badgeCfg.id, badgeScope.current, badgeCfg.pixel);
  }, [showBadge, game.slug, partner, badgeCfg?.id, badgeCfg?.pixel]);

  const onStep = useCallback((s: PlayStep) => {
    if (s === "ready") visit.current?.mark("ready");
    else if (s === "real") {
      // 游戏每次打开只报一次；大厅接手前报的那次小脚本已经发了，补收到时跳过
      if (lite.current?.sent.real) lite.current.sent.real = false;
      else track("real_play", { game: game.slug });
    }
    else recordStep(game.slug, s);
  }, [game.slug]);

  // 游戏加载好了：页面上被按住的图片（挂屏广告、更多游戏的封面）可以开始下载了
  useEffect(() => { if (loaded) return markGameLoaded(); }, [loaded]);

  // 埋点：游戏加载好算开始一局（每次打开游戏页记一次）
  const startedRef = useRef("");
  useEffect(() => {
    if (!loaded || startedRef.current === game.slug) return;
    startedRef.current = game.slug;
    visit.current?.mark("load");
    if (lite.current?.sent.load) lite.current.sent.load = false; // 小脚本在游戏加载好的那一刻已经发了
    else track("game_start", { game: game.slug });
  }, [loaded, game.slug]);

  // 游客第一次启动游戏：领见面礼（服务端按 IP 限制），领到先放动画；然后看要不要弹进场广告
  const enteredRef = useRef("");
  useEffect(() => {
    if (!loaded || howto || !promo || enteredRef.current === game.slug) return; // 等后台配置到了、首次指引关掉再说
    enteredRef.current = game.slug;
    let timer = 0;
    void (isGuest ? claimGuestStartBonus() : Promise.resolve(false)).then((granted) => {
      timer = window.setTimeout(() => {
        tryAd("enter");
        if (!sdk) recordRoundDone(); // 外部游戏不报"一局结束"：进过一次算一局
      }, granted ? 3300 : 800);
    });
    return () => window.clearTimeout(timer);
  }, [loaded, howto, promo, isGuest, game.slug, sdk, tryAd]);

  // 游戏记录（排行）：打完第一局才去拿成绩和名次、下载排行榜弹窗，新玩家进游戏时不多一个请求
  const record = useRoundRecord(game.sdkGameId, isGuest);
  const [Records, setRecords] = useState<typeof RecordTop10Modal | null>(null); // 打开着的排行榜弹窗
  const hasRecord = record !== null;
  useEffect(() => { if (hasRecord) void loadRecordModal().catch(() => undefined); }, [hasRecord]); // 入口出来了：先下好，点开不用等
  const openRecords = useCallback(() => { void loadRecordModal().then((m) => setRecords(() => m), () => undefined); }, []);
  // 关掉排行榜后游戏仍然停着，等玩家自己点「继续」（用户 2027-01-02 定）：手还没回到游戏上就接着动，会白白输一局。
  // 只有确定停在结算面板上（一局结束了、面板还开着）才直接恢复，那里本来就没有东西在动
  const [waitResume, setWaitResume] = useState(false);
  const onResult = useRef(false);
  onResult.current = phase === "over" && corner !== null;
  const closeRecords = useCallback(() => { setRecords(null); setWaitResume(!onResult.current); }, []);
  const resumeGame = useCallback(() => {
    setWaitResume(false);
    document.querySelector<HTMLIFrameElement>("#k24-stage iframe")?.focus(); // 电脑上接着用键盘玩
  }, []);
  useEffect(() => { setRecords(null); setWaitResume(false); }, [game.slug]);
  const peek = <RecordPeek board={record} onOpen={openRecords} />;
  // 退出了全屏：游戏下面的记录榜可以加载了
  useEffect(() => { if (!full) window.dispatchEvent(new Event(STAGE_WINDOWED_EVENT)); }, [full]);

  useEffect(() => {
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);


  return (
    <>
      <style>{`
/* 游戏页：停掉页头的流光动画和毛玻璃，它们会一直占用手机 GPU，和游戏抢帧 */
.k24-logo,.k24-shimmer:after,.k24-sun-img,.k24-sun-glow{animation:none!important}
.k24-sun-glow-a img{filter:drop-shadow(0 0 8px rgba(155,92,255,.8))}
.k24-sun-img.k24-sun-pop{animation:k24-sun-pop .6s cubic-bezier(.3,1.6,.5,1)!important}
.k24-sun-pop .k24-sun-glow-c{animation:k24-sun-pop-glow .6s ease-out!important}
header.sticky{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;background:#0c1530!important}
.k24-theater .k24-hide-theater{display:none!important}
.k24-theater .k24-stage-wrap{max-width:100%!important;padding-left:0!important;padding-right:0!important}
@media (max-width:767.98px){[data-site-footer]{display:none}}
html.k24-immersive,html.k24-immersive body{overflow:hidden!important;overscroll-behavior:none}
.k24-corner-egg{animation:k24-corner-egg .45s cubic-bezier(.3,1.6,.5,1) both}
@keyframes k24-corner-egg{from{opacity:0;transform:translate(-50%,-50%) scale(.3)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
.k24-theater .k24-stage-box{border-radius:0!important;border-left:none!important;border-right:none!important}
`}</style>
      <div className="k24-stage-wrap mx-auto w-full max-w-6xl px-0 pb-1 sm:px-6 md:pb-4 lg:px-0">
        {/* 自研游戏在游戏里通过阳光 SDK 花 Sun，不显示站外道具栏。
            接了服务端钱包后道具栏整体不显示：这些道具（双倍卡、24h VIP 等）钱包 API v1 不支持。 */}
        {!game.sdkGameId && !SERVER_WALLET && <ItemBar />}
        <div id="k24-stage" className={`k24-stage-box mt-1 rounded-3xl border border-[#253a68] bg-[#0f1a38] p-2 sm:mt-3 sm:p-4 ${full ? "flex h-[100dvh] flex-col max-md:!m-0 max-md:!rounded-none max-md:!border-0 max-md:!p-0 max-md:!pt-[env(safe-area-inset-top)]" : ""} ${immersive ? "fixed inset-0 z-[55] !m-0 !rounded-none !border-0 !p-0 !pt-[env(safe-area-inset-top)]" : ""}`}>
          {full && <ExitBar onExit={exitFull} label={t("exitFullScreen")} home={href("/")} homeLabel={t("backHome")} playing={playing} onPanel={onPanel}>{peek}</ExitBar>}
          <div className={`mb-2 items-center justify-between gap-2 sm:mb-3 ${full ? "hidden" : "flex"}`}>
            {/* 全屏时这一行整行收起，换成一条窄的退出条，把高度让给游戏（否则 iPhone 上游戏左右留缝） */}
            {/* 返回主页；手机端这一行是：返回 · 挂屏广告 · 玩法说明（搜索、Theater、全屏只在电脑端） */}
            <Link href={href("/")} prefetch={false} aria-label={t("backHome")} data-testid="stage-home" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#1e3160] text-base font-black text-[#ffc93c] hover:bg-[#243a6e] md:flex md:w-auto md:gap-1 md:px-3 md:text-xs">←<span className="hidden md:inline">{t("backHome")}</span></Link>
            {/* 我的最好成绩和名次；更宽的屏幕上游戏下面就有完整的榜，这里不重复 */}
            <div className="mr-auto min-w-0 md:hidden">{peek}</div>
            {TOP_BANNER && bannerOn && <ScreenAd slides={barSlides} rotateSec={banner.enabled ? banner.rotateSec : 5} variant="bar" testId="ad-banner" onClose={closeAds} className={`min-w-0 flex-1 md:max-w-[440px] ${sideOn ? "lg:hidden" : ""}`} />}
            <div className="flex shrink-0 items-center gap-2">
              {guest && autoGate && mode === "time" && !gated && left !== null && left > 0 && left <= 120 && (() => {
                const clock = `${Math.floor(Math.max(0, left) / 60)}:${String(Math.max(0, left) % 60).padStart(2, "0")}`;
                const label = t("gateLeft").replace("{m}:{s}", clock);
                return <span title={label} aria-label={label} className="whitespace-nowrap rounded-full bg-[#3a2408] px-3 py-1.5 text-xs font-black tabular-nums text-[#ffc93c]" data-testid="guest-timer">⏳ {clock}</span>;
              })()}
              {/* 节日活动（砸金蛋）入口：后台开着才有。这一行全屏时整行收起，所以全屏时它自动不见 */}
              {!onPanel && <FestivalEntry className="relative !h-9 !w-9" />}
              <span className="relative md:hidden">
                <button type="button" onClick={full ? exitFull : tapFull} aria-label={t("fullScreen")} aria-pressed={full} data-testid="stage-fullscreen" className="k24-round-btn">
                  <FullIcon />
                </button>
                {fsTip && (
                  <span role="status" data-testid="fullscreen-tip" className="k24-tip pointer-events-none absolute right-0 top-[calc(100%+8px)] z-30 w-max max-w-[60vw] rounded-xl px-3 py-2 text-xs font-black">{t("fullScreenTip")}</span>
                )}
              </span>
              <button onClick={toggleTheater} className={`hidden rounded-full px-4 py-2 md:inline-block text-xs font-black transition-colors ${theater ? "bg-[#ffc93c] text-[#1d2b53]" : "bg-[#1e3160] text-[#ffc93c] hover:bg-[#243a6e]"}`}> Theater {theater ? "✕" : "▭"}</button>
              <span className="hidden md:inline"><FullscreenButton /></span>
            </div>
          </div>

          <div className={`flex items-stretch justify-center gap-6 ${full ? "min-h-0 flex-1" : ""}`}>
          {sideOn && <ScreenAd slides={sideSlides} rotateSec={banner.enabled ? banner.rotateSec : 5} variant="side" testId="ad-side-left" onClose={closeAds} className="hidden w-[220px] shrink-0 lg:block xl:w-[250px]" />}
          {/* 手机端竖屏游戏：高度 = 屏幕高度减去页头和广告栏那一行，进游戏不用滑动 */}
          <div className={`relative w-full overflow-hidden bg-black touch-none overscroll-none ${full ? "h-full" : portrait ? "h-[calc(100dvh-158px)] rounded-2xl sm:h-[calc(100dvh-184px)] md:aspect-[9/16] md:h-auto md:max-h-[82dvh] md:w-auto md:max-w-[420px]" : "aspect-video rounded-2xl"}`}>
            {!loaded && (
              <div data-k24-loading className="absolute inset-0 z-10 grid place-items-center" style={{ background: `linear-gradient(rgba(10,7,15,.92),rgba(10,7,15,.96)), url("${poster}") center/cover` }}>
                <div className="w-56 text-center">
                  <div className="text-5xl animate-bounce">{game.emoji}</div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15"><div className="k24-loadbar h-full rounded-full bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f]" /></div>
                  <div className="mt-2 text-[10px] font-bold text-[#c2cce2]">Loading {game.title}…</div>
                </div>
              </div>
            )}
            {!full && <SiteNotice place="game" />}
            {howto && !gated && <HowToPlay game={game} onClose={closeHowto} />}
            {gated && <GuestGate mode={hit} onSkip={skipGate} onRedeem={hit === "sun" ? gateRedeem : undefined} />}
            <GameRenderer component={game.component} iframeUrl={game.iframeUrl} devUrl={game.devUrl} sdkGameId={game.sdkGameId} title={game.title} onLoad={() => setLoaded(true)} onProgress={onProgress} onGameOver={onGameOver} onStep={onStep} onOutOfSun={onOutOfSun} onBeforeSpend={onBeforeSpend} onOpenGames={openGames} onPanelCorner={setCorner} onPlayStart={onPlayStart} paused={gated || ad || gamesOpen || (!!Records && !!record) || waitResume} />
            {onPanel && !gated && !gamesOpen && !howto && <CornerEgg at={corner} />}
            {showBadge && corner?.under && badgeCfg && promo && (
              <UnderBadge at={corner.under} size={corner.size} look={showBadge} href={badgeCfg.link ? promoHref("badge", badgeCfg.id ?? "", badgeCfg.link) : undefined} tag={partner ? t("adLabel") : undefined}
                text={badgeCfg[lang === "hi" ? "textHi" : lang === "en" ? "textEn" : "textHl"]}
                sub={badgeSub(badgeCfg[lang === "hi" ? "subHi" : lang === "en" ? "subEn" : "subHl"] ?? "", promo.bonus.register, badgeCfg.link ?? "")}
                // 先出注册说明（金额、条款、一键注册），不直接建号：按钮挨着「下一关」，可能误点
                onClick={() => { track("badge_tap", { game: game.slug }); if (partner) reportTap("badge", badgeCfg.id ?? "", badgeCfg.pixel); else setHit("levels"); }} />
            )}
            {waitResume && (
              <div data-testid="resume-wait" className="absolute inset-0 z-20 grid place-items-center bg-[#0c1530]/60">
                <button type="button" autoFocus onClick={resumeGame} data-testid="resume-game" className="k24-candy flex items-center gap-3 px-9 py-3.5 text-2xl">
                  <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" aria-hidden><path d="M7 5l12 7-12 7z" /></svg>
                  {t("resumeGame")}
                </button>
              </div>
            )}
            {gamesOpen && !gated && <MoreGamesSheet games={otherGames} onClose={closeGames} />}
          </div>
          {panelOn && <MoreGamesPanel games={moreGames} className="hidden w-[220px] shrink-0 lg:block xl:w-[250px]" />}
          </div>
          {/* 放在游戏框里：真全屏时也看得见 */}
          {Records && record && <Records board={record} onClose={closeRecords} />}
        </div>
      </div>
      {/* 玩法说明从游戏框顶栏挪到游戏下面（后台可以开第一次进游戏自动弹出） */}
      {guided && <div className="mx-auto hidden w-full max-w-6xl justify-end px-3 sm:px-6 md:flex lg:px-0"><HowToButton onClick={() => setHowto(true)} /></div>}
      {ad && promo?.ads.enabled && <PopupAd cfg={promo.ads} onClose={closeAd} />}
    </>
  );
}
