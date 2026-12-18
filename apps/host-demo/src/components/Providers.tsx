'use client';

import { useEffect } from 'react';
import { I18nProvider } from '@/lib/i18n';
import { WalletProvider } from '@/lib/wallet';

export function Providers({ children }: { children: React.ReactNode }) {
  // PWA：只在生产环境注册 service worker
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* 注册失败不影响使用 */
      });
    }
  }, []);

  return (
    <I18nProvider>
      <WalletProvider>{children}</WalletProvider>
    </I18nProvider>
  );
}
