'use client';
// 整页（个人中心、好友）顶部的返回/关闭条：手机上、尤其是装成 App 后没有浏览器的返回键，页面自己要带。
import { useRouter } from 'next/navigation';
import { useI18n } from '@/lib/i18n';
import { backGuards } from '@/lib/back-close';

export function PageBack({ title }: { title?: string }) {
  const router = useRouter();
  const { lang, href } = useI18n();
  const hi = lang === 'hi';
  // 有上一页就回上一页（多半是首页或游戏页），直接打开这个地址进来的回首页
  const back = () => {
    if (window.history.length - backGuards() > 1) router.back();
    else router.push(href('/'));
  };
  const home = () => router.push(href('/'));
  return (
    <div className="mb-3 flex items-center justify-between gap-3" data-testid="page-back-bar">
      <button
        type="button"
        onClick={back}
        data-testid="page-back"
        aria-label={hi ? 'वापस' : 'Back'}
        className="flex h-10 items-center gap-1.5 rounded-full border border-white/25 bg-white/10 pl-3 pr-4 text-sm font-black text-white shadow-lg active:scale-95"
      >
        <span aria-hidden className="text-lg leading-none">
          ‹
        </span>
        {hi ? 'वापस' : 'Back'}
      </button>
      {title && (
        <div className="min-w-0 flex-1 truncate text-center text-sm font-black text-white">
          {title}
        </div>
      )}
      <button
        type="button"
        onClick={home}
        data-testid="page-close"
        aria-label={{ en: 'Close', hi: 'बंद करें', hl: 'Band karo' }[lang]}
        className="grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-white/15 text-xl font-black leading-none text-white shadow-lg active:scale-95"
      >
        ×
      </button>
    </div>
  );
}
