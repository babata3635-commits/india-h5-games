'use client';

import { SunHost, findPrice, iframeChannel, type PriceItem } from '@khelo/sun-sdk';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { findGame, gameUrl } from '@/lib/games';
import { fmt, useI18n } from '@/lib/i18n';
import { useWallet } from '@/lib/wallet';
import { ITEM_ICON } from './SpendConfirmModal';

/** 游戏页：iframe 加载游戏，用 SunHost 处理游戏发来的扣费请求。 */
export function PlayView({ slug }: { slug: string }) {
  const game = findGame(slug);
  const { t, lang } = useI18n();
  const wallet = useWallet();
  const { ready, backend, balance, modalOpen } = wallet;

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const frameWrapRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<SunHost | null>(null);
  const [prices, setPrices] = useState<PriceItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  // 回调放在 ref 里：钱包状态变化时不用重建 SunHost（重建会让游戏重新加载）
  const walletRef = useRef(wallet);
  walletRef.current = wallet;
  const langRef = useRef(lang);
  langRef.current = lang;

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!game || !ready || !backend || !iframe) return;

    const { url, origin } = gameUrl(game, {
      dev: process.env.NODE_ENV === 'development',
      hostOrigin: window.location.origin,
      lang: langRef.current,
    });

    // 先建好 SunHost 再设置 iframe 地址，保证不会漏掉游戏的 init 消息
    const host = new SunHost({
      gameId: game.gameId,
      channel: iframeChannel(iframe, origin),
      wallet: backend,
      ui: {
        confirmSpend: (p) => walletRef.current.confirmSpend(p),
        promptRedeem: (p) => walletRef.current.openRedeem(p),
      },
      onBalance: (b) => walletRef.current.setBalance(b),
      onError: (e) => console.warn('[lobby] SunHost error', e),
    });
    hostRef.current = host;
    iframe.src = url;
    backend.getPrices(game.gameId).then(setPrices, () => setPrices([]));

    return () => {
      host.destroy();
      hostRef.current = null;
      iframe.removeAttribute('src');
      setLoaded(false);
    };
  }, [game, ready, backend]);

  // 余额变化（例如在大厅兑换了 Key）推给游戏
  useEffect(() => {
    if (balance !== null && loaded) hostRef.current?.pushBalance(balance);
  }, [balance, loaded]);

  // 切换语言时通知游戏
  useEffect(() => {
    if (loaded) hostRef.current?.pushLang(lang);
  }, [lang, loaded]);

  // 大厅有弹窗时暂停游戏
  useEffect(() => {
    if (!loaded) return;
    if (modalOpen) hostRef.current?.pause();
    else hostRef.current?.resume();
  }, [modalOpen, loaded]);

  if (!game) {
    return (
      <main className="page narrow">
        <p className="notice">{t('play.notfound')}</p>
        <Link className="btn btn-primary" href="/">
          {t('play.back')}
        </Link>
      </main>
    );
  }

  const fullscreen = () => {
    const el = frameWrapRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.().catch(() => undefined);
  };

  return (
    <main className="play">
      <div className="play-stage">
        <div className="play-bar">
          <Link href="/" className="btn btn-ghost btn-small">
            ‹ {t('play.back')}
          </Link>
          <strong>{game.title}</strong>
          <button className="btn btn-ghost btn-small" onClick={fullscreen}>
            ⛶ <span className="hide-mobile">{t('play.fullscreen')}</span>
          </button>
        </div>
        <div className="frame-wrap" ref={frameWrapRef}>
          {!loaded && <div className="frame-loading" aria-hidden />}
          <iframe
            ref={iframeRef}
            title={game.title}
            data-testid="game-frame"
            allow="autoplay; fullscreen; gamepad"
            onLoad={() => iframeRef.current?.src && setLoaded(true)}
          />
        </div>
      </div>

      <aside className="play-side">
        <section className="panel">
          <h3>{t('play.wallet')}</h3>
          <div className="wallet-big" data-testid="side-balance">
            ☀ {balance === null ? '—' : fmt(balance)}
          </div>
          <button
            className="btn btn-primary"
            onClick={() => void wallet.openRedeem()}
            data-testid="side-redeem"
          >
            {t('nav.redeem')}
          </button>
        </section>
        <section className="panel">
          <h3>{t('play.items')}</h3>
          <ul className="items">
            {game.items.map((item) => {
              const price = findPrice(prices, item);
              return (
                <li key={item}>
                  <span aria-hidden>{ITEM_ICON[item]}</span>
                  <span>{t(`item.${item}`)}</span>
                  <b>{price === undefined ? '—' : `☀ ${fmt(price)}`}</b>
                </li>
              );
            })}
          </ul>
        </section>
        <section className="panel">
          <h3>{t('play.how')}</h3>
          <p className="muted">{t('play.how.body')}</p>
        </section>
      </aside>
    </main>
  );
}
