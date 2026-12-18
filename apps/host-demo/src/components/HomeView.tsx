'use client';

import Link from 'next/link';
import { GAMES } from '@/lib/games';
import { useI18n } from '@/lib/i18n';
import { useWallet } from '@/lib/wallet';

export function HomeView() {
  const { t, lang } = useI18n();
  const { openRedeem } = useWallet();
  return (
    <main className="page">
      <section className="banner">
        <div className="banner-text">
          <h1>{t('home.banner.title')}</h1>
          <p>{t('home.banner.body')}</p>
          <div className="row wrap">
            <button
              className="btn btn-primary"
              onClick={() => void openRedeem()}
              data-testid="banner-redeem"
            >
              {t('home.banner.cta')}
            </button>
            <Link className="btn btn-ghost" href="/recharge/">
              {t('nav.recharge')}
            </Link>
          </div>
        </div>
        <div className="banner-art" aria-hidden>
          <span>☀</span>
        </div>
      </section>

      <h2 className="section-title">{t('home.games')}</h2>
      <section className="grid">
        {GAMES.map((g) => (
          <Link
            key={g.slug}
            href={`/play/${g.slug}/`}
            className="card"
            data-testid={`game-${g.slug}`}
          >
            <img src={g.cover} alt="" width={640} height={400} loading="lazy" />
            <div className="card-body">
              <h3>{g.title}</h3>
              <p>{g.tagline[lang]}</p>
              <span className="btn btn-primary btn-small">▶ {t('home.play')}</span>
            </div>
          </Link>
        ))}
        <div className="card card-soon">
          <div className="card-body">
            <p>{t('home.more')}</p>
          </div>
        </div>
      </section>
    </main>
  );
}
