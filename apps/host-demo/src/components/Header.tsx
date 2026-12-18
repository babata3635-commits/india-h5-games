'use client';

import Link from 'next/link';
import { fmt, useI18n } from '@/lib/i18n';
import { useWallet } from '@/lib/wallet';

export function Header() {
  const { t, lang, setLang } = useI18n();
  const { balance, openRedeem, isMock } = useWallet();
  return (
    <header className="header">
      <Link href="/" className="brand" aria-label="khelo24">
        <span className="brand-sun" aria-hidden>
          ☀
        </span>
        <span>
          khelo<b>24</b>
        </span>
      </Link>
      <div className="header-right">
        <button
          className="lang"
          onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
          aria-label="Language"
          data-testid="lang-toggle"
        >
          {lang === 'en' ? 'हिं' : 'EN'}
        </button>
        <button
          className="balance"
          onClick={() => void openRedeem()}
          data-testid="balance"
          title={t('nav.redeem')}
        >
          <span aria-hidden>☀</span>
          <span data-testid="balance-value">{balance === null ? '—' : fmt(balance)}</span>
          <span className="plus" aria-hidden>
            +
          </span>
          {isMock && <span className="badge">{t('common.test_mode')}</span>}
        </button>
      </div>
    </header>
  );
}
