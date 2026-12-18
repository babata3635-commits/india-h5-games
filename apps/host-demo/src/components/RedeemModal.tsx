'use client';

import type { SpendPrompt } from '@khelo/sun-sdk';
import { useCallback, useState } from 'react';
import { fmt, useI18n } from '@/lib/i18n';
import type { RedeemResult } from '@/lib/wallet';
import { Modal } from './Modal';

/** Key 兑换窗口。need 有值表示是因为余额不足被引导过来的。 */
export function RedeemModal({
  need,
  isMock,
  redeem,
  onClose,
}: {
  need?: SpendPrompt;
  isMock: boolean;
  redeem(code: string): Promise<RedeemResult>;
  onClose(redeemed: boolean): void;
}) {
  const { t } = useI18n();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [credited, setCredited] = useState<number | null>(null);
  const [redeemed, setRedeemed] = useState(false);

  const close = useCallback(() => onClose(redeemed), [onClose, redeemed]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !code.trim()) return;
    setBusy(true);
    setError(null);
    const r = await redeem(code);
    setBusy(false);
    if (r.ok) {
      setCredited(r.credited);
      setRedeemed(true);
      setCode('');
    } else {
      const key = `redeem.err.${r.code}` as Parameters<typeof t>[0];
      const msg = t(key);
      setError(msg === key ? t('redeem.err.UNKNOWN') : msg);
    }
  };

  return (
    <Modal title={t('redeem.title')} onClose={close} testId="redeem-modal">
      {credited !== null ? (
        <div className="redeem-success" data-testid="redeem-success">
          <div className="sun-burst" aria-hidden>
            ☀
          </div>
          <p className="big">{t('redeem.success', { n: fmt(credited) })}</p>
          <button className="btn btn-primary" onClick={close} data-testid="redeem-done">
            {t('redeem.done')}
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="redeem-form">
          {need && (
            <p className="notice" data-testid="redeem-need">
              {t('redeem.need', {
                price: fmt(need.price),
                balance: fmt(need.balance),
                item: t(`item.${need.item}`),
              })}
            </p>
          )}
          <p className="muted">{t('redeem.hint')}</p>
          <input
            className="input"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder={t('redeem.placeholder')}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={40}
            aria-label={t('redeem.title')}
            data-testid="redeem-input"
          />
          {error && (
            <p className="error" role="alert" data-testid="redeem-error">
              {error}
            </p>
          )}
          <button
            className="btn btn-primary"
            disabled={busy || !code.trim()}
            data-testid="redeem-submit"
          >
            {busy ? t('redeem.working') : t('redeem.submit')}
          </button>
          {isMock && <p className="muted small">{t('redeem.mock')}</p>}
        </form>
      )}
    </Modal>
  );
}
