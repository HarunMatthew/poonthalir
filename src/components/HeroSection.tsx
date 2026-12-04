import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Calendar, Search, Sparkles, Store } from 'lucide-react';
import type { MonthlyCampaign } from '../types';
import { useStorefront } from '../context/StorefrontContext';
import {
  formatCurrency,
  formatDateShort,
  getLocalizedProductName,
  isProductAvailableForSale,
} from '../lib/utils';

interface HeroSectionProps {
  campaign: MonthlyCampaign | null;
  activeOfferCount: number;
}

export function HeroSection({ campaign, activeOfferCount }: HeroSectionProps) {
  const { t, i18n } = useTranslation();
  const { products } = useStorefront();
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [focused, setFocused] = useState(false);
  const bannerUrl = campaign?.banner_url || '/images/hero-banner.jpg';

  const suggestions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter((p) => {
        if (!isProductAvailableForSale(p)) return false;
        const locName = getLocalizedProductName(p, i18n.language).toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          locName.includes(q) ||
          p.brand.toLowerCase().includes(q)
        );
      })
      .slice(0, 5);
  }, [products, searchTerm, i18n.language]);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchTerm.trim();
    navigate(trimmed ? `/products?q=${encodeURIComponent(trimmed)}` : '/products');
  };

  return (
    <section className="relative overflow-hidden bg-[#0B0B0B] border-b border-[#D4AF37]/20">
      <div className="absolute inset-0">
        <img
          src={bannerUrl}
          alt={campaign?.title || t('hero.titleHighlight')}
          className="h-full w-full object-cover object-center opacity-40 scale-[1.01]"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0B0B0B] via-[#0B0B0B]/88 to-[#0B0B0B]/55" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B0B] via-transparent to-[#0B0B0B]/50" />
      </div>

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16 lg:py-24">
        <div className="max-w-3xl">
          <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-[#D4AF37]/45 bg-[#151515]/90 px-4 py-1.5 text-xs font-semibold text-[#F5D76E] backdrop-blur-md mb-5">
            <Sparkles className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span className="uppercase tracking-[0.16em]">
              {campaign?.badge_text || t('hero.badgeDefault')}
            </span>
            {campaign && (
              <>
                <span className="text-[#D4AF37]/50">•</span>
                <span className="inline-flex items-center gap-1 text-[#BDBDBD] font-normal">
                  <Calendar className="h-3 w-3 text-[#D4AF37]" />
                  {formatDateShort(campaign.start_date)} – {formatDateShort(campaign.end_date)}
                </span>
              </>
            )}
          </div>

          <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.08]">
            {t('hero.titlePrefix')}{' '}
            <span className="text-[#F5D76E] block sm:inline">{t('hero.titleHighlight')}</span>
          </h1>

          <p className="mt-3.5 text-base sm:text-xl text-[#F5D76E]/90 font-medium tracking-wide">
            {t('brand.tagline')}
          </p>

          {/* Hero Search Bar with Instant Suggestions */}
          <form onSubmit={handleHeroSearch} className="mt-6 max-w-xl relative">
            <div className="flex items-center gap-1.5 sm:gap-2 rounded-2xl bg-[#151515]/95 border border-[#D4AF37]/40 p-1.5 shadow-xl backdrop-blur-md">
              <Search className="ml-2 sm:ml-3 h-4 w-4 text-[#D4AF37] shrink-0" />
              <input
                type="search"
                value={searchTerm}
                onFocus={() => setFocused(true)}
                onBlur={() => window.setTimeout(() => setFocused(false), 180)}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t('nav.searchPlaceholder')}
                className="flex-1 min-w-0 bg-transparent px-1.5 sm:px-2 py-2 text-xs sm:text-sm text-white placeholder-[#BDBDBD]/65 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#D4AF37] px-3 sm:px-5 py-2 sm:py-2.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E] transition-colors shrink-0"
              >
                {t('nav.searchBtn')}
              </button>
            </div>

            {focused && suggestions.length > 0 && (
              <div className="absolute left-0 right-0 mt-2 z-30 rounded-xl bg-[#151515] border border-[#D4AF37]/40 shadow-2xl overflow-hidden divide-y divide-white/5">
                {suggestions.map((p) => (
                  <Link
                    key={p.id}
                    to={`/products/${p.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-white/5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={p.image_url || '/images/products/rice.jpg'}
                        alt={p.name}
                        className="h-8 w-8 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-medium text-white truncate">
                          {getLocalizedProductName(p, i18n.language)}
                        </p>
                        <p className="text-[11px] text-[#BDBDBD] truncate">{p.brand}</p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#F5D76E] shrink-0">
                      {formatCurrency(p.offer_price)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </form>

          <div className="mt-6 rounded-2xl bg-[#151515]/85 backdrop-blur-md border border-[#D4AF37]/30 p-4 sm:p-5 max-w-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
                  <Store className="h-3.5 w-3.5" />
                  {t('hero.pickupTag')}
                </p>
                <h2 className="mt-1 text-base sm:text-lg font-semibold text-white">
                  {campaign ? campaign.title : t('hero.campaignDefault')}
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[#BDBDBD] leading-relaxed">
                  {campaign?.subtitle || t('hero.campaignDescDefault')}
                </p>
              </div>
              <div className="shrink-0 rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-center">
                <span className="block text-xl font-bold text-[#F5D76E]">{activeOfferCount}</span>
                <span className="block text-[10px] uppercase tracking-wider text-[#BDBDBD]">
                  {t('hero.productsCount')}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-7 flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
            <Link
              to="/products"
              className="inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#D4AF37] px-7 py-3.5 text-sm font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E] transition-all shadow-[0_10px_30px_-10px_rgba(212,175,55,0.55)]"
            >
              {t('hero.shopAll')}
              <ArrowRight className="h-4 w-4" />
            </Link>

            <Link
              to="/offers"
              className="inline-flex items-center justify-center gap-2.5 rounded-xl border border-[#D4AF37]/45 bg-[#151515]/90 px-6 py-3.5 text-sm font-semibold text-white hover:border-[#F5D76E] hover:text-[#F5D76E] transition-colors"
            >
              {t('hero.exploreOffers')}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
