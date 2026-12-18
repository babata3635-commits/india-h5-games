'use client';

import { fmt, useI18n } from '@/lib/i18n';
import { useWallet } from '@/lib/wallet';

// 仅展示：真实支付还没接。档位沿用 khelo24 现有规则（₹1 = 1,000 Sun，首充 ₹50 = 150,000 Sun）。
const TIERS = [
  { inr: 50, sun: 150_000, first: true },
  { inr: 100, sun: 100_000 },
  { inr: 200, sun: 200_000 },
  { inr: 500, sun: 500_000 },
];

export function RechargeView() {
  const { t } = useI18n();
  const { openRedeem } = useWallet();
  return (
    <main className="page narrow">
      <h1 className="section-title">{t('recharge.title')}</h1>
      <p className="notice">{t('recharge.soon')}</p>
      <div className="tiers">
        {TIERS.map((tier) => (
          <div key={tier.inr} className="tier" aria-disabled>
            {tier.first && <span className="badge">{t('recharge.first')}</span>}
            <div className="big">☀ {fmt(tier.sun)}</div>
            <div className="muted">₹{tier.inr}</div>
          </div>
        ))}
      </div>
      <button className="btn btn-primary" onClick={() => void openRedeem()}>
        {t('nav.redeem')}
      </button>
    </main>
  );
}
