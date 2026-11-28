import React, { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeftRight, X } from 'lucide-react';
import { Header } from './Header';
import { Footer } from './Footer';
import { MobileBottomBar } from './MobileBottomBar';
import { useStorefront } from '../context/StorefrontContext';
import { useWishlist } from '../context/WishlistContext';
import { useToast } from '../context/ToastContext';
import { buildWhatsAppShareUrl, getLocalizedProductName } from '../lib/utils';
import type { Product } from '../types';

export function CustomerLayout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { settings, mode, loading } = useStorefront();
  const { compareIds, clearCompare } = useWishlist();

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-white flex flex-col">
      <Header settings={settings} />
      {mode === 'unconfigured' && !loading && (
        <div className="bg-[#151515] border-b border-[#D4AF37]/30 px-4 py-2 text-center text-xs text-[#F5D76E]">
          Setup notice: Configure Supabase credentials in <code className="text-white">.env</code> or start the local companion API server.
        </div>
      )}
      <main className="flex-1 pb-24 lg:pb-0">{children}</main>

      {/* Floating Compare Bar */}
      {compareIds.length > 0 && (
        <div className="fixed bottom-safe-offset lg:bottom-5 right-3 left-3 sm:left-auto z-40 flex items-center justify-between gap-3 rounded-2xl bg-[#151515]/95 border border-[#D4AF37]/50 px-4 py-2.5 shadow-2xl backdrop-blur-md no-print">
          <Link
            to="/compare"
            className="inline-flex items-center gap-2 text-xs font-bold text-[#F5D76E] hover:underline"
          >
            <ArrowLeftRight className="h-4 w-4 text-[#D4AF37]" />
            {t('compare.compareNow', { count: compareIds.length })}
          </Link>
          <button
            type="button"
            onClick={clearCompare}
            aria-label={t('compare.clearAll')}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#0B0B0B] text-[#BDBDBD] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <Footer settings={settings} />
      <MobileBottomBar />
    </div>
  );
}

export function useShareProduct() {
  const { settings } = useStorefront();
  const { showToast } = useToast();
  const { t, i18n } = useTranslation();

  return useCallback(
    async (product: Product) => {
      const locName = getLocalizedProductName(product, i18n.language);
      const shareUrl = `${window.location.origin}/products/${encodeURIComponent(product.id)}`;
      const shareText = `${locName} (${product.quantity_label}) — ₹${product.offer_price} (${product.discount_percentage}% OFF) • ${settings.store_name}\n${shareUrl}`;

      if (navigator.share) {
        try {
          await navigator.share({
            title: `${locName} — ${settings.store_name}`,
            text: shareText,
            url: shareUrl,
          });
          showToast(t('toasts.shared'), 'success');
          return;
        } catch (err) {
          if ((err as Error).name === 'AbortError') return;
        }
      }

      try {
        await navigator.clipboard.writeText(shareText);
        showToast(t('toasts.linkCopied'), 'success', t('toasts.shareHint'));
      } catch {
        window.open(buildWhatsAppShareUrl(shareText), '_blank', 'noopener,noreferrer');
      }
    },
    [i18n.language, settings.store_name, showToast, t]
  );
}
