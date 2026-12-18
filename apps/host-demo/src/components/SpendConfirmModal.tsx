'use client';

import type { SpendPrompt, SunItem } from '@khelo/sun-sdk';
import { fmt, useI18n } from '@/lib/i18n';
import { Modal } from './Modal';

export const ITEM_ICON: Record<SunItem, string> = {
  revive: '💖',
  skip_level: '⏭️',
  extra_moves: '➕',
  hint: '💡',
  reroll: '🎲',
  shield: '🛡️',
};

/** 统一扣费确认弹窗：所有游戏的 Sun 消耗都经过这里。 */
export function SpendConfirmModal({
  prompt,
  onClose,
}: {
  prompt: SpendPrompt;
  onClose(ok: boolean): void;
}) {
  const { t } = useI18n();
  return (
    <Modal title={t('spend.title')} onClose={() => onClose(false)} testId="spend-modal">
      <div className="spend">
        <div className="spend-item">
          <span className="spend-icon" aria-hidden>
            {ITEM_ICON[prompt.item]}
          </span>
          <div>
            <div className="big">{t(`item.${prompt.item}`)}</div>
            {prompt.level !== undefined && (
              <div className="muted">{t('spend.level', { n: prompt.level })}</div>
            )}
          </div>
          <div className="spend-price">☀ {fmt(prompt.price)}</div>
        </div>
        <dl className="spend-rows">
          <div>
            <dt>{t('spend.balance')}</dt>
            <dd>☀ {fmt(prompt.balance)}</dd>
          </div>
          <div>
            <dt>{t('spend.after')}</dt>
            <dd>☀ {fmt(prompt.balance - prompt.price)}</dd>
          </div>
        </dl>
        <div className="row">
          <button
            className="btn btn-ghost"
            onClick={() => onClose(false)}
            data-testid="spend-cancel"
          >
            {t('spend.cancel')}
          </button>
          <button
            className="btn btn-primary"
            onClick={() => onClose(true)}
            data-testid="spend-confirm"
            autoFocus
          >
            {t('spend.confirm', { price: fmt(prompt.price) })}
          </button>
        </div>
      </div>
    </Modal>
  );
}
