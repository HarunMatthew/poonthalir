import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Clock,
  Coffee,
  Flame,
  Home,
  MessageCircle,
  Milk,
  ShoppingBasket,
  Sparkles,
  Store,
  Wallet,
  Wheat,
  type LucideIcon,
} from 'lucide-react';
import { CustomerLayout, useShareProduct } from '../components/CustomerLayout';
import { HeroSection } from '../components/HeroSection';
import { ProductCard } from '../components/ProductCard';
import { ProductSkeletonGrid } from '../components/ProductSkeletonGrid';
import { ContactSection } from '../components/ContactSection';
import { useStorefront } from '../context/StorefrontContext';
import { useWishlist } from '../context/WishlistContext';
import { buildWhatsAppUrl, getLocalizedCategoryName, hasActiveProductOffer, isProductAvailableForSale, optimizeProductImageUrl, sortProductsAlphabetically } from '../lib/utils';

const FALLBACK_CATEGORY_SHORTCUTS = [
  { key: 'rice', name: 'Rice', query: 'Rice', image: '/images/products/rice.jpg', icon: Wheat },
  { key: 'biscuits', name: 'Biscuits', query: 'Biscuits', image: '/images/products/biscuits.jpg', icon: ShoppingBasket },
  { key: 'masala', name: 'Masala', query: 'Masala', image: '/images/products/flour.jpg', icon: Flame },
  { key: 'oil', name: 'Oil', query: 'Oil', image: '/images/products/oil.jpg', icon: ShoppingBasket },
  { key: 'snacks', name: 'Snacks', query: 'Snacks', image: '/images/products/snacks.jpg', icon: ShoppingBasket },
  { key: 'beverages', name: 'Beverages', query: 'Tea', image: '/images/products/dairy.jpg', icon: Coffee },
  { key: 'personal-care', name: 'Personal Care', query: 'Soap', image: '/images/products/soap.jpg', icon: Sparkles },
  { key: 'home-care', name: 'Home Care', query: 'Detergent', image: '/images/products/detergent.jpg', icon: Home },
] as const;

const ICON_MAP: Record<string, LucideIcon> = {
  ShoppingBasket,
  Wheat,
  Flame,
  Coffee,
  Sparkles,
  Home,
  Milk,
};

export function StorefrontPage() {
  const { t, i18n } = useTranslation();
  const { loading, isRefreshing, isUsingCache, hasServerResponded, error, settings, categories, activeCampaign, products, reload } = useStorefront();
  const { recentIds } = useWishlist();
  const handleShare = useShareProduct();
  const awaitingInitialCatalog = loading || (!hasServerResponded && products.length === 0 && !error);

  const availableProducts = useMemo(
    () => sortProductsAlphabetically(products.filter((p) => isProductAvailableForSale(p)), i18n.language),
    [i18n.language, products]
  );

  const featuredProducts = useMemo(
    () => availableProducts.filter((p) => p.is_featured).slice(0, 8),
    [availableProducts]
  );

  const bestDeals = useMemo(
    () => availableProducts.filter((p) => hasActiveProductOffer(p)).slice(0, 4),
    [availableProducts]
  );

  const recentlyAdded = useMemo(() => availableProducts.slice(0, 4), [availableProducts]);

  const specialOffers = useMemo(
    () =>
      availableProducts
        .filter((p) => hasActiveProductOffer(p) && ['todays_special', 'limited_time', 'super_saver'].includes(p.deal_tag))
        .slice(0, 4),
    [availableProducts]
  );

  const popularRepeatBuys = useMemo(() => {
    const withSales = [...availableProducts].sort((a, b) => (b.sales_count || 0) - (a.sales_count || 0));
    return sortProductsAlphabetically(withSales.slice(0, 4), i18n.language);
  }, [availableProducts, i18n.language]);

  const recentlyViewed = useMemo(() => {
    const map = new Map(availableProducts.map((p) => [p.id, p]));
    return sortProductsAlphabetically(
      recentIds.map((id) => map.get(id)).filter((p): p is NonNullable<typeof p> => Boolean(p)).slice(0, 4),
      i18n.language
    );
  }, [availableProducts, i18n.language, recentIds]);

  const recommendedProducts = useMemo(() => {
    const recentCats = new Set(recentlyViewed.map((p) => p.category_id).filter(Boolean));
    const pool = recentCats.size > 0
      ? availableProducts.filter((p) => recentCats.has(p.category_id) && !recentIds.includes(p.id))
      : availableProducts.filter((p) => (p.rating_avg || 0) > 0 || p.discount_percentage >= 15);
    return (pool.length ? pool : availableProducts).slice(0, 4);
  }, [availableProducts, recentIds, recentlyViewed]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of availableProducts) {
      if (p.category_id) counts[p.category_id] = (counts[p.category_id] || 0) + 1;
    }
    return counts;
  }, [availableProducts]);

  const popularBrands = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of availableProducts) {
      if (p.brand) counts.set(p.brand, (counts.get(p.brand) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([brand, count]) => ({ brand, count }));
  }, [availableProducts]);

  const aisleGroups = useMemo(() => {
    const defs = [
      { key: 'daily', slugs: ['milk-and-dairy', 'tea-and-coffee', 'beverages', 'household-essentials'], titleKey: 'homeSections.dailyEssentials' },
      { key: 'rice', slugs: ['rice-and-grains', 'dals-and-pulses', 'atta-and-flour'], titleKey: 'homeSections.riceAndGrains' },
      { key: 'masala', slugs: ['spices-and-masalas'], titleKey: 'homeSections.masalaAndSpices' },
      { key: 'oil', slugs: ['cooking-oils', 'sugar-and-salt'], titleKey: 'homeSections.oilsAndEssentials' },
      { key: 'snacks', slugs: ['snacks', 'biscuits', 'chocolates'], titleKey: 'homeSections.snacksAndTraditional' },
    ];
    return defs
      .map((d) => ({
        ...d,
        items: availableProducts.filter((p) => p.category_slug && d.slugs.includes(p.category_slug)).slice(0, 4),
      }))
      .filter((d) => d.items.length > 0);
  }, [availableProducts]);

  return (
    <CustomerLayout>
      <HeroSection campaign={activeCampaign} activeOfferCount={availableProducts.length} />

      {/* Store Pickup 3-Step Strip */}
      <section className="bg-[#101010] border-b border-[#D4AF37]/15 py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="luxury-card rounded-2xl p-5 flex items-start gap-4">
              <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/40 text-[#F5D76E]">
                <ShoppingBasket className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">{t('steps.step1Title')}</h2>
                <p className="mt-1 text-xs text-[#BDBDBD] leading-relaxed">{t('steps.step1Desc')}</p>
              </div>
            </div>
            <div className="luxury-card rounded-2xl p-5 flex items-start gap-4">
              <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/40 text-[#F5D76E]">
                <Clock className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">{t('steps.step2Title')}</h2>
                <p className="mt-1 text-xs text-[#BDBDBD] leading-relaxed">{t('steps.step2Desc')}</p>
              </div>
            </div>
            <div className="luxury-card rounded-2xl p-5 flex items-start gap-4">
              <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/40 text-[#F5D76E]">
                <Wallet className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">{t('steps.step3Title')}</h2>
                <p className="mt-1 text-xs text-[#BDBDBD] leading-relaxed">
                  {t('steps.step3Desc', { storeName: settings.store_name })}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Product Categories — Horizontal Scroll on Mobile, Grid on Desktop */}
      <section className="py-10 sm:py-16 bg-[#0B0B0B] border-b border-[#D4AF37]/15">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between gap-4 mb-5 sm:mb-8">
            <div>
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
                {t('sections.aislesSubtitle')}
              </p>
              <h2 className="mt-1 font-display text-2xl sm:text-4xl font-bold text-white">
                {t('sections.shopByCategory')} <span className="text-[#F5D76E]">{t('sections.categoryAccent')}</span>
              </h2>
            </div>
            <Link to="/categories" className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#F5D76E] hover:underline shrink-0">
              {t('sections.allCategories')}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="flex sm:grid sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4 overflow-x-auto sm:overflow-visible snap-x snap-mandatory pb-2 sm:pb-0 no-scrollbar">
            {categories.length > 0
              ? categories.slice(0, 10).map((cat) => {
                  const Icon = ICON_MAP[cat.icon_name] || ShoppingBasket;
                  return (
                    <Link
                      key={cat.id}
                      to={`/products?category=${encodeURIComponent(cat.slug)}`}
                      className="group luxury-card gold-glow-hover rounded-2xl overflow-hidden flex flex-col w-[132px] sm:w-auto shrink-0 snap-start"
                    >
                      <div className="relative h-20 sm:h-28 bg-[#101010] overflow-hidden">
                        <img
                          src={optimizeProductImageUrl(cat.image_url || '/images/products/rice.jpg', 360)}
                          alt={getLocalizedCategoryName(cat, i18n.language)}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover opacity-75 group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#151515] via-[#151515]/30 to-transparent" />
                        <div className="absolute top-2 left-2 inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg bg-[#0B0B0B]/85 border border-[#D4AF37]/40 text-[#F5D76E]">
                          <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        </div>
                        {hasServerResponded && (
                          <span className="absolute top-2 right-2 rounded-full bg-[#0B0B0B]/85 px-2 py-0.5 text-[10px] font-semibold text-[#BDBDBD]">
                            {categoryCounts[cat.id] || 0}
                          </span>
                        )}
                      </div>
                      <div className="p-2.5 sm:p-3.5">
                        <h3 className="text-xs sm:text-sm font-semibold text-white group-hover:text-[#F5D76E] line-clamp-1">
                          {getLocalizedCategoryName(cat, i18n.language)}
                        </h3>
                      </div>
                    </Link>
                  );
                })
              : FALLBACK_CATEGORY_SHORTCUTS.map((cat) => {
                  const Icon = cat.icon;
                  return (
                    <Link
                      key={cat.key}
                      to={`/products?q=${encodeURIComponent(cat.query)}`}
                      className="group luxury-card gold-glow-hover rounded-2xl overflow-hidden flex flex-col w-[132px] sm:w-auto shrink-0 snap-start"
                    >
                      <div className="relative h-20 sm:h-28 bg-[#101010] overflow-hidden">
                        <img
                          src={cat.image}
                          alt={cat.name}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover opacity-75 group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#151515] via-[#151515]/30 to-transparent" />
                        <div className="absolute top-2 left-2 inline-flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg bg-[#0B0B0B]/85 border border-[#D4AF37]/40 text-[#F5D76E]">
                          <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                        </div>
                      </div>
                      <div className="p-2.5 sm:p-3.5">
                        <h3 className="text-xs sm:text-sm font-semibold text-white group-hover:text-[#F5D76E] line-clamp-1">
                          {cat.name}
                        </h3>
                      </div>
                    </Link>
                  );
                })}
          </div>
        </div>
      </section>

      {/* Mobile & Desktop Quick WhatsApp Order/Enquiry Strip */}
      <section className="py-4 bg-[#101010] border-b border-[#D4AF37]/15">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="luxury-card rounded-2xl p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400">
                <MessageCircle className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-white truncate">{t('common.whatsappNeedHelp')}</p>
                <p className="text-[11px] sm:text-xs text-[#BDBDBD] line-clamp-1">{t('common.whatsappQuickHelp')}</p>
              </div>
            </div>
            <a
              href={buildWhatsAppUrl(settings.whatsapp_number, undefined, undefined, i18n.language)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-[#0B0B0B] hover:bg-emerald-400 transition-colors shrink-0"
            >
              <MessageCircle className="h-4 w-4" />
              {t('contact.chatWhatsapp')}
            </a>
          </div>
        </div>
      </section>

      {/* Supermarket Promotional Showcase Banner (visible cleanly even while backend wakes up) */}
      <section className="py-6 sm:py-8 bg-[#0B0B0B] border-b border-[#D4AF37]/15">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="luxury-card rounded-2xl overflow-hidden border border-[#D4AF37]/30 relative">
            <img
              src={optimizeProductImageUrl(activeCampaign?.banner_url || '/images/hero-banner.jpg', 1200)}
              alt={activeCampaign?.title || settings.store_name}
              loading="lazy"
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover opacity-20 pointer-events-none"
            />
            <div className="relative p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-[#0B0B0B]/95 via-[#121212]/90 to-[#0B0B0B]/80">
              <div className="max-w-2xl space-y-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#F5D76E]">
                  <Sparkles className="h-3 w-3" />
                  {activeCampaign?.badge_text || 'Your Everyday Supermarket'}
                </span>
                <h2 className="font-display text-xl sm:text-3xl font-bold text-white">
                  {activeCampaign?.title || `${settings.store_name} — Monthly Grocery Showcase`}
                </h2>
                <p className="text-xs sm:text-sm text-[#BDBDBD]">
                  {activeCampaign?.subtitle ||
                    'Explore staples, cooking oils, spices, biscuits, snacks, and household essentials for express store pickup.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Link
                  to="/offers"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E] transition-colors"
                >
                  Monthly Offers
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  to="/products"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/40 bg-[#151515] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#F5D76E] hover:bg-[#D4AF37]/15 transition-colors"
                >
                  All Products
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Products */}
      <section className="py-10 sm:py-16 bg-[#0B0B0B] border-b border-[#D4AF37]/15">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-5 sm:mb-8 px-1 sm:px-0">
            <div>
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
                {t('sections.handpickedSubtitle')}
              </p>
              <h2 className="mt-1 font-display text-2xl sm:text-4xl font-bold text-white">
                {t('sections.featured')} <span className="text-[#F5D76E]">{t('sections.productsAccent')}</span>
              </h2>
            </div>
            <div className="flex items-center gap-3">
              {isUsingCache && isRefreshing && (
                <span className="text-[11px] font-medium text-[#BDBDBD]">
                  Updating live stock...
                </span>
              )}
              <Link to="/products" className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#F5D76E] hover:underline shrink-0">
                {hasServerResponded || availableProducts.length > 0
                  ? t('sections.viewAll', { count: availableProducts.length })
                  : 'View All'}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {awaitingInitialCatalog ? (
            <ProductSkeletonGrid count={4} message="Preparing your shopping experience..." />
          ) : error && availableProducts.length === 0 ? (
            <div className="luxury-card rounded-2xl p-8 text-center">
              <p className="text-sm text-amber-200">Unable to reach store server right now. Please try again.</p>
              <button type="button" onClick={() => void reload()} className="mt-4 rounded-xl bg-[#D4AF37] px-5 py-2 text-xs font-bold text-[#0B0B0B]">
                {t('toasts.retry')}
              </button>
            </div>
          ) : featuredProducts.length === 0 && hasServerResponded ? (
            <div className="luxury-card rounded-2xl p-8 text-center text-sm text-[#BDBDBD]">
              {t('catalog.emptyTitle')}
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
              {featuredProducts.map((product) => (
                <ProductCard key={product.id} product={product} onShare={handleShare} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Best Deals */}
      {(bestDeals.length > 0 || awaitingInitialCatalog) && (
        <section className="py-10 sm:py-16 bg-[#101010] border-b border-[#D4AF37]/15">
          <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between gap-4 mb-5 sm:mb-8 px-1 sm:px-0">
              <div>
                <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
                  {t('sections.maxSavingsSubtitle')}
                </p>
                <h2 className="mt-1 font-display text-2xl sm:text-4xl font-bold text-white">
                  {t('sections.bestDeals')} <span className="text-[#F5D76E]">{t('sections.dealsAccent')}</span>
                </h2>
              </div>
              <Link to="/offers" className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#F5D76E] hover:underline shrink-0">
                {t('sections.allMonthlyOffers')}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {awaitingInitialCatalog ? (
              <ProductSkeletonGrid count={4} message="" />
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
                {bestDeals.map((product) => (
                  <ProductCard key={product.id} product={product} onShare={handleShare} />
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Popular & Repeat Buys */}
      {popularRepeatBuys.length > 0 && (
        <section className="py-10 sm:py-16 bg-[#0B0B0B] border-b border-[#D4AF37]/15">
          <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between gap-4 mb-5 sm:mb-8 px-1 sm:px-0">
              <div>
                <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
                  {t('sections.popularSubtitle')}
                </p>
                <h2 className="mt-1 font-display text-2xl sm:text-4xl font-bold text-white">
                  {t('sections.frequentlyPurchased')} <span className="text-[#F5D76E]">{t('sections.frequentAccent')}</span>
                </h2>
              </div>
              <Link to="/rewards" className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#F5D76E] hover:underline shrink-0">
                {t('nav.rewards')}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
              {popularRepeatBuys.map((product) => (
                <ProductCard key={product.id} product={product} onShare={handleShare} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Recommended For You */}
      {recommendedProducts.length > 0 && (
        <section className="py-10 sm:py-16 bg-[#101010] border-b border-[#D4AF37]/15">
          <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
            <div className="mb-5 sm:mb-8 px-1 sm:px-0">
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
                {t('sections.recommendedSubtitle')}
              </p>
              <h2 className="mt-1 font-display text-2xl sm:text-4xl font-bold text-white">
                {t('sections.recommendedTitle')} <span className="text-[#F5D76E]">{t('sections.recommendedAccent')}</span>
              </h2>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
              {recommendedProducts.map((product) => (
                <ProductCard key={product.id} product={product} onShare={handleShare} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Special Offers */}
      {specialOffers.length > 0 && (
        <section className="py-10 sm:py-16 bg-[#0B0B0B] border-b border-[#D4AF37]/15">
          <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between gap-4 mb-5 sm:mb-8 px-1 sm:px-0">
              <div>
                <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
                  {t('sections.curatedSubtitle')}
                </p>
                <h2 className="mt-1 font-display text-2xl sm:text-4xl font-bold text-white">
                  {t('sections.specialOffers')} <span className="text-[#F5D76E]">{t('sections.offersAccent')}</span>
                </h2>
              </div>
              <Link to="/offers" className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#F5D76E] hover:underline shrink-0">
                {t('sections.exploreDeals')}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
              {specialOffers.map((product) => (
                <ProductCard key={product.id} product={product} onShare={handleShare} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Recently Added Products */}
      {(recentlyAdded.length > 0 || awaitingInitialCatalog) && (
        <section className="py-10 sm:py-16 bg-[#101010] border-b border-[#D4AF37]/15">
          <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between gap-4 mb-5 sm:mb-8 px-1 sm:px-0">
              <div>
                <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
                  {t('sections.freshSubtitle')}
                </p>
                <h2 className="mt-1 font-display text-2xl sm:text-4xl font-bold text-white">
                  {t('sections.recentlyAdded')} <span className="text-[#F5D76E]">{t('sections.addedAccent')}</span>
                </h2>
              </div>
              <Link to="/products" className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#F5D76E] hover:underline shrink-0">
                {t('sections.browseCatalogue')}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {awaitingInitialCatalog ? (
              <ProductSkeletonGrid count={4} message="" />
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
                {recentlyAdded.map((product) => (
                  <ProductCard key={product.id} product={product} onShare={handleShare} />
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Recently Viewed Products */}
      {recentlyViewed.length > 0 && (
        <section className="py-10 sm:py-16 bg-[#0B0B0B] border-b border-[#D4AF37]/15">
          <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
            <div className="mb-5 sm:mb-8 px-1 sm:px-0">
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
                {t('sections.recentlyViewedSubtitle')}
              </p>
              <h2 className="mt-1 font-display text-2xl sm:text-4xl font-bold text-white">
                {t('sections.recentlyViewed')} <span className="text-[#F5D76E]">{t('sections.viewedAccent')}</span>
              </h2>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
              {recentlyViewed.map((product) => (
                <ProductCard key={product.id} product={product} onShare={handleShare} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Popular Tamil Nadu Grocery Brands (from live catalog) */}
      {popularBrands.length > 0 && (
        <section className="py-8 sm:py-12 bg-[#0B0B0B] border-b border-[#D4AF37]/15">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between gap-4 mb-4 sm:mb-6">
              <div>
                <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
                  {t('homeSections.brandsSubtitle')}
                </p>
                <h2 className="mt-1 font-display text-xl sm:text-3xl font-bold text-white">
                  {t('homeSections.popularBrands')}
                </h2>
              </div>
              <Link to="/products" className="text-xs font-bold uppercase tracking-wider text-[#F5D76E] hover:underline shrink-0">
                {t('sections.viewAll', { count: availableProducts.length })}
              </Link>
            </div>
            <div className="flex gap-2.5 overflow-x-auto pb-2 no-scrollbar">
              {popularBrands.map(({ brand, count }) => (
                <Link
                  key={brand}
                  to={`/products?q=${encodeURIComponent(brand)}`}
                  className="shrink-0 rounded-xl bg-[#151515] border border-[#D4AF37]/25 px-4 py-2.5 hover:border-[#F5D76E] transition-colors"
                >
                  <p className="text-xs sm:text-sm font-bold text-white whitespace-nowrap">{brand}</p>
                  <p className="text-[10px] text-[#BDBDBD]">{t('catalog.itemsCount', { count })}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Curated Category Aisles (Rice, Masala, Oils, Daily Essentials, Snacks) */}
      {aisleGroups.map((aisle, idx) => (
        <section
          key={aisle.key}
          className={`py-10 sm:py-14 border-b border-[#D4AF37]/15 ${idx % 2 === 0 ? 'bg-[#101010]' : 'bg-[#0B0B0B]'}`}
        >
          <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between gap-4 mb-5 sm:mb-7 px-1 sm:px-0">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                {t(aisle.titleKey)}
              </h2>
              <Link
                to={`/products?category=${encodeURIComponent(aisle.slugs[0])}`}
                className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#F5D76E] hover:underline shrink-0"
              >
                {t('sections.viewAll', { count: aisle.items.length })}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
              {aisle.items.map((product) => (
                <ProductCard key={product.id} product={product} onShare={handleShare} />
              ))}
            </div>
          </div>
        </section>
      ))}

      {/* Store Pickup Information Banner */}
      <section className="py-12 bg-[#0B0B0B] border-b border-[#D4AF37]/15">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="luxury-card rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#F5D76E]">
                <Store className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
                  {t('sections.counterTitle')}
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-white">
                  {t('sections.counterHeading', { storeName: settings.store_name })}
                </h2>
                <p className="mt-1.5 text-sm text-[#BDBDBD] max-w-2xl leading-relaxed">
                  {t('brand.payAtStoreShort')}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <Link to="/track-order" className="rounded-xl border border-[#D4AF37]/45 px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#F5D76E] hover:bg-[#D4AF37]/10">
                {t('sections.trackExisting')}
              </Link>
              <Link to="/cart" className="rounded-xl bg-[#D4AF37] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E]">
                {t('sections.goToCart')}
              </Link>
            </div>
          </div>
        </div>
      </section>

      <ContactSection settings={settings} />
    </CustomerLayout>
  );
}
