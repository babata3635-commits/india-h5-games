"use client";
import { HeaderSiteNotice } from "@/components/SiteNotice";
import { useCountUp } from "@/lib/count-up";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { LANGS, useI18n } from "@/lib/i18n";
import { useUI } from "@/lib/ui";
import { backend } from "@/lib/backend";
import { serverMe } from "@/lib/account";
import { confirmLogout } from "@/lib/auto-password";
import { friendsText } from "@/lib/friends-text";
import { SUPPORT_MAILTO } from "@/data/legal/config";
import { SERVER_WALLET } from "@/lib/server-wallet";
import { getBalance, getUser, getVip, useStore, type User } from "@/lib/store";
import { VipAvatar, VipTag } from "@/components/VipBadge";
import { setMusicOn, useMusicOff } from "@/lib/music";
import { PAY_ENABLED } from "@/lib/pay-flag";
import { SunMark } from "@/components/SunMark";
import { SantaHat } from "@/components/Xmas";
import SunBucket from "@/components/SunBucket";
import { FestivalEntry } from "@/components/Festival";
import { walletSun } from "@/lib/compact-sun";

const STYLES = `
.k24-logo{background:linear-gradient(90deg,#ffc93c,#ff6ec7,#7c5cff,#38e1ff,#ffc93c);background-size:300% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:k24-flow 6s linear infinite;filter:drop-shadow(0 0 10px rgba(255,110,199,.45))}
@keyframes k24-flow{to{background-position:300% 0}}
.k24-shimmer{position:relative;overflow:hidden}
.k24-shimmer:after{content:"";position:absolute;inset:0;background:linear-gradient(110deg,transparent 30%,rgba(255,255,255,.45) 50%,transparent 70%);transform:translateX(-120%);animation:k24-shine 2.6s ease-in-out infinite}
@keyframes k24-shine{60%,100%{transform:translateX(120%)}}
.k24-sun-img{position:relative;display:block;animation:k24-sun-breathe 3.2s ease-in-out infinite}
.k24-sun-img img{display:block;width:100%;height:100%}
.k24-sun-glow{position:absolute;inset:0}
.k24-sun-glow-a{animation:k24-sun-glow-a 3.2s ease-in-out infinite}
.k24-sun-glow-a img{filter:drop-shadow(0 0 7px rgba(155,92,255,.75))}
.k24-sun-glow-b{opacity:0;animation:k24-sun-glow-b 3.2s ease-in-out infinite}
.k24-sun-glow-b img{filter:drop-shadow(0 0 13px rgba(255,201,60,.95))}
.k24-sun-glow-c{opacity:0}
.k24-sun-glow-c img{filter:drop-shadow(0 0 16px rgba(255,214,90,1))}
@keyframes k24-sun-breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.05)}}
@keyframes k24-sun-glow-a{0%,100%{opacity:1}50%{opacity:0}}
@keyframes k24-sun-glow-b{0%,100%{opacity:0}50%{opacity:1}}
.k24-sun-pop{animation:k24-sun-pop .6s cubic-bezier(.3,1.6,.5,1),k24-sun-breathe 3.2s ease-in-out .6s infinite}
.k24-sun-pop .k24-sun-glow-a{animation-delay:.6s}
.k24-sun-pop .k24-sun-glow-b{animation-delay:.6s}
.k24-sun-pop .k24-sun-glow-c{animation:k24-sun-pop-glow .6s ease-out}
@keyframes k24-sun-pop{0%{transform:scale(1) rotate(0)}30%{transform:scale(.82) rotate(-12deg)}65%{transform:scale(1.2) rotate(10deg)}100%{transform:scale(1) rotate(0)}}
@keyframes k24-sun-pop-glow{0%,100%{opacity:0}65%{opacity:1}}
.k24-sun-burst i{position:absolute;left:50%;top:50%;width:5px;height:5px;margin:-2.5px;border-radius:9px;background:#ffd23f;box-shadow:0 0 6px #ffc93c;transform:rotate(var(--a)) translateY(0);opacity:0;animation:k24-sun-ray .7s ease-out forwards}
@keyframes k24-sun-ray{0%{opacity:1;transform:rotate(var(--a)) translateY(-10px) scale(1)}100%{opacity:0;transform:rotate(var(--a)) translateY(-30px) scale(.4)}}
@media (prefers-reduced-motion:reduce){.k24-sun-img,.k24-sun-pop,.k24-sun-glow{animation:none!important}.k24-sun-glow-a img{filter:drop-shadow(0 0 8px rgba(155,92,255,.8))}.k24-sun-burst{display:none}}
`;

function SearchBox({ className = "", autoFocus = false }: { className?: string; autoFocus?: boolean }) {
  const { t, href } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const home = href("/");
  const [q, setQ] = useState("");
  useEffect(() => { setQ(new URLSearchParams(window.location.search).get("q") || ""); }, []);
  function change(v: string) {
    setQ(v);
    if (pathname === home) {
      window.dispatchEvent(new CustomEvent("k24:search", { detail: v }));
      window.history.replaceState(null, "", v ? `${home}?q=${encodeURIComponent(v)}` : home);
    }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (pathname !== home) router.push(q ? `${home}?q=${encodeURIComponent(q)}` : home);
  }
  return (
    <form onSubmit={submit} className={`flex items-center gap-2 rounded-full border border-[#2f4a82] bg-[#14234a] px-4 focus-within:border-[#ff8a1f] ${className}`}>
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[#ffc93c]" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></svg>
      <input autoFocus={autoFocus} aria-label="Search games" value={q} onChange={(e) => change(e.target.value)} placeholder={t("search")} className="w-full bg-transparent py-2 text-sm text-white outline-none placeholder:text-[#7183ad] placeholder-shown:text-ellipsis" />
    </form>
  );
}

function useOutsideClose(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open, close]);
  return ref;
}

export default function PortalHeader() {
  const { t, lang, switchLang, href } = useI18n();
  const { openAuth, openRedeem } = useUI();
  const user = useStore<User | null>(getUser, null);
  const balance = useCountUp(useStore(getBalance, 0));
  const vip = useStore(getVip, null);
  const musicOff = useMusicOff();
  const [menu, setMenu] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const menuRef = useOutsideClose(menu, () => setMenu(false));
  const langRef = useOutsideClose(langOpen, () => setLangOpen(false));
  const [langOpenM, setLangOpenM] = useState(false);
  const langRefM = useOutsideClose(langOpenM, () => setLangOpenM(false));
  // 游戏页手机端不要搜索那一行（游戏框上方放广告栏），把位置让给游戏
  const onGamePage = /^(\/hi)?\/game\//.test(usePathname() || "");
  const [pop, setPop] = useState(0); // 点了几次太阳标志（每次换 key 重新播放动画）
  // 手机端搜索收成一个图标，点开才展开搜索框（网址里带了搜索词时默认展开）
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => { if (new URLSearchParams(window.location.search).get("q")) setSearchOpen(true); }, []);

  // 钱包余额胶囊。wide：手机第二行，占满半行，数字写全
  const wallet = (wide = false) => (
    <div className={`flex items-center rounded-full border border-[#2f4a82] bg-[#14234a] p-1 ${wide ? "h-[38px] min-w-0 flex-1 justify-between" : "shrink-0"}`}>
      <span className={`min-w-0 px-2 text-xs font-black text-[#ffc93c] sm:px-3 ${wide ? "text-sm" : ""} whitespace-nowrap`} title={t("sunValue")}><SunMark /> <span data-testid={wide ? "header-balance-m" : "header-balance"} title={balance.toLocaleString("en-IN")}>{walletSun(balance)}</span></span>
      {PAY_ENABLED && <Link href="/recharge" className="whitespace-nowrap rounded-full bg-gradient-to-r from-[#ffc93c] to-[#ff8a1f] px-2.5 py-1 text-[11px] font-black text-white sm:px-3" aria-label={t("recharge")}><span className="sm:hidden">+</span><span className="hidden sm:inline">{t("recharge")}</span></Link>}
    </div>
  );

  // 语言按钮：手机非游戏页放在第一行最左边（标志居中），其他情况在右边
  const langPicker = (desk = true) => {
    const open = desk ? langOpen : langOpenM;
    const setOpen = desk ? setLangOpen : setLangOpenM;
    return (
      <div ref={desk ? langRef : langRefM} className="relative">
        {/* 固定显示 EN，不随当前语言变（12-23 用户要求）；菜单里照样标出当前语言 */}
        <button onClick={() => setOpen((o) => !o)} className="shrink-0 whitespace-nowrap rounded-full border border-[#2f4a82] px-2.5 py-1.5 text-xs font-bold text-[#dbe3f4] lg:px-3 lg:py-2 lg:text-[13px]" aria-label="Language"><span className="hidden sm:inline">🌐 </span>EN</button>
        {open && (
          <div className={`absolute ${desk ? "right-0" : "left-0"} mt-2 w-44 overflow-hidden rounded-xl border border-[#2f4a82] bg-[#14234a] shadow-2xl`}>
            {LANGS.map((l) => (
              <button key={l.id} onClick={() => { switchLang(l.id); setOpen(false); }} className={`block w-full px-4 py-2.5 text-left text-sm font-bold ${l.id === lang ? "bg-[#1e3160] text-[#ffc93c]" : "text-[#dbe3f4] hover:bg-[#1e3160]"}`}>{l.label}</button>
            ))}
          </div>
        )}
      </div>
    );
  };

  // 手机搜索收成一个图标，点开在下面展开搜索框
  const searchBtn = (
    <button type="button" onClick={() => setSearchOpen((o) => !o)} aria-expanded={searchOpen} aria-label={t("search")} data-testid="search-toggle" className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border ${searchOpen ? "border-[#ffc93c]/70 text-[#ffc93c]" : "border-[#2f4a82] text-[#dbe3f4]"}`}>
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></svg>
    </button>
  );

  // 电脑端在第一行；手机非游戏页和搜索图标一起放在余额右边
  const muteBtn = (
    <button data-testid="mute-toggle" onClick={() => setMusicOn(musicOff)} aria-pressed={!musicOff} aria-label={musicOff ? t("musicOff") : t("musicOn")} title={musicOff ? t("musicOff") : t("musicOn")}
      className={`relative grid h-8 w-8 shrink-0 place-items-center rounded-full border transition ${musicOff ? "border-[#2f4a82] text-[#7a88aa]" : "border-[#ffc93c]/70 text-[#ffc93c] shadow-[0_0_12px_rgba(255,201,60,.35)]"}`}>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
        <path d="M9 17.5V6.2l10-2.2v11" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
        <ellipse cx="6.6" cy="17.6" rx="3" ry="2.4" /><ellipse cx="16.6" cy="15.4" rx="3" ry="2.4" />
        {musicOff && <path d="M3 3l18 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />}
      </svg>
    </button>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-[#253a68] bg-[#0c1530]/90 backdrop-blur-xl">
      {/* 放最前面：语言菜单、阳光桶等打开时盖在它上面 */}
      <HeaderSiteNotice />
      <style>{STYLES}</style>
      {/* z-20：第一行的语言、头像下拉菜单要盖在第二行（阳光桶、余额）上面 */}
      <div className="relative z-20 mx-auto flex h-16 max-w-7xl items-center gap-2 px-3 sm:gap-3 sm:px-6">
        {!onGamePage && <div className="md:hidden">{langPicker(false)}</div>}
        {/* 手机非游戏页：标志 + SunQQ 居中（12-22 用户要求）；电脑端和游戏页在最左 */}
        <Link href={href("/")} prefetch={onGamePage ? false : undefined} aria-label="SunQQ" onClick={() => setPop((n) => n + 1)} className={`flex shrink-0 items-center gap-2 ${onGamePage ? "" : "absolute left-1/2 -translate-x-1/2 md:static md:translate-x-0"}`}>
          {/* 太阳标志：平时轻轻呼吸发光，点一下弹跳 + 光芒散开（系统开了"减少动态"时不动） */}
          <span className="k24-sun relative grid h-[38px] w-[38px] place-items-center" data-testid="logo-sun">
            {/* 光晕是三张叠在下面的同一个图标（紫、金、点击时的亮金），只变透明度；整体只做缩放。
                这样动画全由 GPU 合成，不用每帧重算模糊（原来直接给 filter 做动画，挂着首页手机会发烫） */}
            <span key={pop} className={`k24-sun-img h-[38px] w-[38px] ${pop ? "k24-sun-pop" : ""}`}>
              {(["a", "b", "c"] as const).map((g) => (
                <span key={g} aria-hidden className={`k24-sun-glow k24-sun-glow-${g}`}><img src="/icons/icon.svg" alt="" width={38} height={38} /></span>
              ))}
              <img src="/icons/icon.svg" alt="" width={38} height={38} className="relative" />
            </span>
            <SantaHat className="absolute left-[9px] top-[-10px] w-[28px] rotate-[12deg]" />
            {pop > 0 && (
              <span key={`b${pop}`} aria-hidden className="k24-sun-burst pointer-events-none absolute inset-0">
                {Array.from({ length: 8 }, (_, i) => <i key={i} style={{ ["--a" as string]: `${i * 45}deg` }} />)}
              </span>
            )}
          </span>
          {/* 手机首页等页面也显示 SunQQ 字样（12-22 用户要求）；游戏页手机端只放图标，把位置给阳光桶和余额 */}
          <span className={`k24-logo text-xl font-black tracking-[-.04em] ${onGamePage ? "hidden sm:block" : ""}`}>SunQQ</span>
        </Link>
        {/* 节日活动入口：后台开着才有。手机上贴在居中的 logo 右边（绝对定位，不挤别的东西）；游戏页的入口在游戏框上面那一行（GameStage） */}
        {!onGamePage && <FestivalEntry className="absolute left-[calc(50%+62px)] top-1/2 -translate-y-1/2 md:relative md:left-auto md:top-auto md:translate-y-0" />}
        <SearchBox className="mx-1 hidden w-[220px] shrink md:flex" />
        <div className="ml-auto flex min-w-0 items-center gap-1.5 sm:gap-2">
          {/* 电脑端（和手机游戏页）阳光桶、余额在第一行；手机其他页面在第二行，右边跟着搜索和音乐 */}
          <div className={`min-w-0 items-center gap-1.5 sm:gap-2 ${onGamePage ? "flex" : "hidden md:flex"}`}>
            <SunBucket />
            {wallet()}
          </div>
          {/* 顶部 Key 兑换按钮已去掉：兑换在个人中心和头像菜单里（改版第 9 条）。阳光桶接口好了放在余额旁边 */}
          <span className="hidden md:block">{muteBtn}</span>
          <span className={onGamePage ? "block" : "hidden md:block"}>{langPicker()}</span>
          {user ? (
            <div ref={menuRef} className="relative">
              <button onClick={() => setMenu((m) => !m)} className="flex items-center gap-1.5 rounded-full border border-[#2f4a82] bg-[#14234a] py-1 pl-1 pr-2">
                {vip ? <VipAvatar level={vip.level} size={28}>{user.avatar}</VipAvatar> : <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-[#7c5cff] to-[#ff8a1f] text-sm">{user.avatar}</span>}
                <span className="text-[10px] text-[#a8b5d6]">▾</span>
              </button>
              {menu && (
                <div className="absolute right-0 mt-2 w-56 overflow-hidden rounded-xl border border-[#2f4a82] bg-[#14234a] shadow-2xl">
                  <div className="border-b border-[#253a68] px-4 py-3">
                    <div className="flex items-center gap-1.5"><span className="truncate text-sm font-black text-white">{user.nickname}</span>{vip && <VipTag level={vip.level} height={16} />}</div>
                    <div className="text-[10px] text-[#7183ad]">{t("uid")} {user.uid}</div>
                  </div>
                  <Link href="/profile" onClick={() => setMenu(false)} className="block px-4 py-2.5 text-sm font-bold text-[#dbe3f4] hover:bg-[#1e3160]">👤 {t("profile")}</Link>
                  {SERVER_WALLET && <Link href="/friends" onClick={() => setMenu(false)} className="block px-4 py-2.5 text-sm font-bold text-[#dbe3f4] hover:bg-[#1e3160]">🤝 {friendsText(lang).menu}</Link>}
                  {PAY_ENABLED && <Link href="/recharge" onClick={() => setMenu(false)} className="block px-4 py-2.5 text-sm font-bold text-[#dbe3f4] hover:bg-[#1e3160]"><SunMark /> {t("rechargeCenter")}</Link>}
                  <button onClick={() => { setMenu(false); openRedeem(); }} className="block w-full px-4 py-2.5 text-left text-sm font-bold text-[#dbe3f4] hover:bg-[#1e3160]">🎁 {t("redeemKey")}</button>
                  <a href={SUPPORT_MAILTO} onClick={() => setMenu(false)} className="block px-4 py-2.5 text-sm font-bold text-[#dbe3f4] hover:bg-[#1e3160]">✉️ {t("helpFeedback")}</a>
                  <button onClick={() => { setMenu(false); if (confirmLogout(serverMe()?.loginId, lang, t("logoutConfirm"))) void backend.signOut(); }} className="block w-full border-t border-[#253a68] px-4 py-2.5 text-left text-sm font-bold text-[#ff7a9a] hover:bg-[#1e3160]">{t("logout")}</button>
                </div>
              )}
            </div>
          ) : (
            <button onClick={() => openAuth()} aria-label={t("login")} className="shrink-0 whitespace-nowrap rounded-full bg-white px-3 py-1.5 text-xs font-black text-[#0c1530] lg:px-4 lg:py-2 lg:text-[13px] hover:bg-[#ffc93c]">
              <span className="hidden sm:inline">{t("login")}</span>
              <svg viewBox="0 0 24 24" className="h-4 w-4 sm:hidden" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></svg>
            </button>
          )}
        </div>
      </div>
      {!onGamePage && (
        <div className="md:hidden">
          <div className="flex items-center gap-2 px-3 pb-2.5" data-testid="header-wallet-row">
            <SunBucket wide />
            {wallet(true)}
            {searchBtn}
            {muteBtn}
          </div>
          {searchOpen && <div className="px-3 pb-3"><SearchBox className="w-full" autoFocus /></div>}
        </div>
      )}
    </header>
  );
}
