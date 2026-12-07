import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Award, Check, Clock, Copy, Flame, Share2, Sparkles, Tag } from 'lucide-react';
import { CustomerLayout, useShareProduct } from '../components/CustomerLayout';
import { ProductCard } from '../components/ProductCard';
import { ProductSkeletonGrid } from '../components/ProductSkeletonGrid';
import { useStorefront } from '../context/StorefrontContext';
import {
  buildWhatsAppShareUrl,
  formatDateShort,
  getLocalizedPromoTitle,
  hasActiveProductOffer,
  isProductAvailableForSale,
  sortProductsAlphabetically,
} from '../lib/utils';
import type { DealTag } from '../types';

export function OffersPage() {
  const { t, i18n } = useTranslation();
  const { activeCampaign, products, promotions, settings, loading, hasServerResponded, error, reload } = useStorefront();
  const awaitingInitialCatalog = loading || (!hasServerResponded && products.length === 0 && !error);
  const handleShare = useShareProduct();
  const [tab, setTab] = useState<'all' | DealTag>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const tabs: { key: 'all' | DealTag; label: string; icon: typeof Sparkles }[] = [
    { key: 'all', label: t('catalog.offerTabs.all'), icon: Sparkles },
    { key: 'todays_special', label: t('catalog.offerTabs.todays_special'), icon: Sparkles },
    { key: 'best_deal', label: t('catalog.offerTabs.best_deal'), icon: Award },
    { key: 'limited_time', label: t('catalog.offerTabs.limited_time'), icon: Clock },
    { key: 'super_saver', label: t('catalog.offerTabs.super_saver'), icon: Flame },
  ];

  const offerProducts = useMemo(() => {
    const active = products.filter((p) => isProductAvailableForSale(p) && hasActiveProductOffer(p));
    const filtered = tab === 'all' ? active : active.filter((p) => p.deal_tag === tab);
    return sortProductsAlphabetically(filtered, i18n.language);
  }, [i18n.language, products, tab]);

  const handleCopyCode = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Ignore clipboard error
    }
  };

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
        <div className="luxury-card rounded-2xl p-6 sm:p-8 relative overflow-hidden">
          <div className="relative z-10 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-3 py-1 text-xs font-semibold text-[#F5D76E]">
              <Sparkles className="h-3.5 w-3.5" />
              {activeCampaign?.badge_text || t('hero.badgeDefault')}
            </span>
            <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold text-white">
              {activeCampaign?.title || t('nav.offers')}
            </h1>
            <p className="mt-2 text-sm text-[#BDBDBD]">
              {activeCampaign?.subtitle || t('hero.campaignDescDefault')}
            </p>
            {activeCampaign && (
              <p className="mt-3 text-xs font-semibold text-[#F5D76E]">
                {t('product.validTill', { date: formatDateShort(activeCampaign.end_date) })}
              </p>
            )}
          </div>
        </div>

        {/* Active Coupons, BOGO & Combo Bundles */}
        {promotions.length > 0 && (
          <section className="space-y-4">
            <h2 className="flex items-center gap-2 font-display text-2xl font-bold text-white">
              <Tag className="h-5 w-5 text-[#D4AF37]" />
              {t('catalog.promosHeading')}
            </h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {promotions.map((promo) => {
                const title = getLocalizedPromoTitle(promo, i18n.language);
                const shareMsg = `${settings.store_name} Offer: ${title}${promo.code ? ` (Code: ${promo.code})` : ''} • Valid till ${formatDateShort(promo.end_date)} • ${window.location.origin}/offers`;
                return (
                  <div key={promo.id} className="luxury-card rounded-2xl p-5 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/35 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#F5D76E]">
                          {promo.promo_type.replace(/_/g, ' ')}
                        </span>
                        <span className="text-[11px] text-[#BDBDBD]">
                          {t('product.validTill', { date: formatDateShort(promo.end_date, i18n.language) })}
                        </span>
                      </div>
                      <h3 className="mt-2 font-semibold text-white">{title}</h3>
                      {promo.min_cart_value > 0 && (
                        <p className="mt-1 text-xs text-[#BDBDBD]">Min Cart: ₹{promo.min_cart_value}</p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                      {promo.code ? (
                        <button
                          type="button"
                          onClick={() => void handleCopyCode(promo.id, promo.code!)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3 py-1.5 text-xs font-extrabold text-[#0B0B0B]"
                        >
                          {copiedId === promo.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {copiedId === promo.id ? t('catalog.copied') : `${promo.code} • ${t('catalog.copyCode')}`}
                        </button>
                      ) : (
                        <span className="text-xs font-bold text-emerald-400">
                          {t('catalog.autoPromoBadge')}
                        </span>
                      )}

                      <a
                        href={buildWhatsAppShareUrl(shareMsg)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl border border-[#D4AF37]/30 px-3 py-1.5 text-xs text-[#F5D76E] hover:bg-[#D4AF37]/10"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        {t('catalog.shareOffer')}
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <div className="flex items-center gap-2 overflow-x-auto pb-2">
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`shrink-0 inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B]'
                    : 'bg-[#151515] border-[#D4AF37]/25 text-[#BDBDBD] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {awaitingInitialCatalog ? (
          <ProductSkeletonGrid count={8} message="Preparing your shopping experience..." />
        ) : error && products.length === 0 ? (
          <div className="luxury-card rounded-2xl p-10 text-center">
            <p className="text-sm text-amber-200">Unable to reach store server right now. Please try again.</p>
            <button
              type="button"
              onClick={() => void reload()}
              className="mt-4 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0B0B0B]"
            >
              {t('toasts.retry')}
            </button>
          </div>
        ) : offerProducts.length === 0 ? (
          <div className="luxury-card rounded-2xl p-10 text-center text-[#BDBDBD]">
            {t('catalog.emptyTitle')}
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-5">
            {offerProducts.map((product) => (
              <ProductCard key={product.id} product={product} onShare={handleShare} />
            ))}
          </div>
        )}
      </div>
    </CustomerLayout>
  );
}
