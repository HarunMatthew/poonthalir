import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowUpDown, Filter, PackageOpen, Search, SlidersHorizontal, X } from 'lucide-react';
import { CustomerLayout, useShareProduct } from '../components/CustomerLayout';
import { ProductCard } from '../components/ProductCard';
import { ProductSkeletonGrid } from '../components/ProductSkeletonGrid';
import { useStorefront } from '../context/StorefrontContext';
import {
  compareProductsAlphabetically,
  getEffectiveProductPricing,
  getLocalizedCategoryName,
  isProductAvailableForSale,
  searchProductScore,
} from '../lib/utils';

type SortOption = 'name_asc' | 'featured' | 'popularity' | 'discount_desc' | 'price_asc' | 'price_desc' | 'rating_desc';
type AvailabilityFilter = 'in_stock' | 'low_stock' | 'all_published';
const PAGE_SIZE = 12;

export function ProductsPage() {
  const { t, i18n } = useTranslation();
  const { products, categories, loading, hasServerResponded, error, reload } = useStorefront();
  const awaitingInitialCatalog = loading || (!hasServerResponded && products.length === 0 && !error);
  const handleShare = useShareProduct();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState(searchParams.get('q') || '');
  const [categorySlug, setCategorySlug] = useState(searchParams.get('category') || 'all');
  const [brandFilter, setBrandFilter] = useState('all');
  const [maxPrice, setMaxPrice] = useState<number>(0);
  const [minDiscount, setMinDiscount] = useState<number>(0);
  const [availability, setAvailability] = useState<AvailabilityFilter>('in_stock');
  const [sortBy, setSortBy] = useState<SortOption>('name_asc');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [search, categorySlug, brandFilter, maxPrice, minDiscount, availability, sortBy]);

  useEffect(() => {
    setSearch(searchParams.get('q') || '');
    setCategorySlug(searchParams.get('category') || 'all');
  }, [searchParams]);

  const activeCatalogProducts = useMemo(
    () => products.filter((p) => p.is_published),
    [products]
  );

  const uniqueBrands = useMemo(
    () => [...new Set(activeCatalogProducts.map((p) => p.brand).filter(Boolean))].sort(),
    [activeCatalogProducts]
  );

  const filtered = useMemo(() => {
    const q = search.trim();
    const list = activeCatalogProducts
      .map((p) => ({
        product: p,
        pricing: getEffectiveProductPricing(p),
        score: searchProductScore(p, q, i18n.language),
      }))
      .filter(({ product: p, pricing, score }) => {
        if (q && score <= 0) return false;
        if (categorySlug !== 'all' && p.category_slug !== categorySlug) return false;
        if (brandFilter !== 'all' && p.brand !== brandFilter) return false;
        if (maxPrice > 0 && pricing.sellingPrice > maxPrice) return false;
        if (minDiscount > 0 && pricing.discountPercentage < minDiscount) return false;
        if (availability === 'in_stock' && !isProductAvailableForSale(p)) return false;
        if (availability === 'low_stock' && (p.stock_quantity <= 0 || p.stock_quantity > p.low_stock_threshold)) {
          return false;
        }
        return true;
      });

    return list
      .sort((a, b) => {
        if (sortBy === 'name_asc') return compareProductsAlphabetically(a.product, b.product, i18n.language);
        if (q && b.score !== a.score) return b.score - a.score;
        if (sortBy === 'popularity') return (b.product.sales_count || 0) - (a.product.sales_count || 0);
        if (sortBy === 'discount_desc') return b.pricing.discountPercentage - a.pricing.discountPercentage;
        if (sortBy === 'price_asc') return a.pricing.sellingPrice - b.pricing.sellingPrice;
        if (sortBy === 'price_desc') return b.pricing.sellingPrice - a.pricing.sellingPrice;
        if (sortBy === 'rating_desc') return (b.product.rating_avg || 0) - (a.product.rating_avg || 0);
        if (sortBy === 'featured') {
          const featDiff = Number(b.product.is_featured) - Number(a.product.is_featured);
          if (featDiff !== 0) return featDiff;
        }
        return compareProductsAlphabetically(a.product, b.product, i18n.language);
      })
      .map((entry) => entry.product);
  }, [activeCatalogProducts, availability, brandFilter, categorySlug, i18n.language, maxPrice, minDiscount, search, sortBy]);

  const selectCategory = (slug: string) => {
    setCategorySlug(slug);
    const next = new URLSearchParams(searchParams);
    if (slug === 'all') next.delete('category');
    else next.set('category', slug);
    setSearchParams(next, { replace: true });
  };

  const resetAllFilters = () => {
    setSearch('');
    selectCategory('all');
    setBrandFilter('all');
    setMaxPrice(0);
    setMinDiscount(0);
    setAvailability('in_stock');
    setSortBy('name_asc');
  };

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
              {t('catalog.pickupCatalogue')}
            </p>
            <h1 className="mt-1.5 font-display text-3xl sm:text-4xl font-bold text-white">
              {t('catalog.allProducts')} <span className="text-[#F5D76E]">{t('catalog.supermarketProducts')}</span>
            </h1>
            <p className="mt-1 text-sm text-[#BDBDBD]">
              {t('catalog.showingCount', { count: filtered.length })}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative sm:w-64">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#D4AF37]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('nav.searchPlaceholder')}
                className="w-full rounded-xl bg-[#151515] border border-[#D4AF37]/25 pl-10 pr-9 py-2.5 text-sm text-white placeholder-[#BDBDBD]/60 focus:outline-none focus:border-[#F5D76E]"
              />
              {search && (
                <button type="button" onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-[#BDBDBD] hover:text-white" aria-label="Clear search">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="relative">
              <ArrowUpDown className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#D4AF37]" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label={t('catalog.sortFeatured')}
                className="w-full sm:w-48 appearance-none rounded-xl bg-[#151515] border border-[#D4AF37]/25 pl-9 pr-8 py-2.5 text-sm text-white"
              >
                <option value="name_asc">A–Z (Alphabetical)</option>
                <option value="featured">{t('catalog.sortFeatured')}</option>
                <option value="popularity">{t('catalog.sortPopularity')}</option>
                <option value="discount_desc">{t('catalog.sortDiscount')}</option>
                <option value="price_asc">{t('catalog.sortPriceAsc')}</option>
                <option value="price_desc">{t('catalog.sortPriceDesc')}</option>
                <option value="rating_desc">{t('catalog.sortRating')}</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setFiltersOpen((p) => !p)}
              className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition-colors ${
                filtersOpen ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B]' : 'bg-[#151515] border-[#D4AF37]/30 text-[#F5D76E]'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              {t('catalog.filtersToggle')}
            </button>
          </div>
        </div>

        {/* Multi-Attribute Filter Panel */}
        {filtersOpen && (
          <div className="luxury-card rounded-2xl p-4 sm:p-5 mb-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#D4AF37] mb-1">
                {t('catalog.allCategories')}
              </label>
              <div className="relative">
                <Filter className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#D4AF37]" />
                <select
                  value={categorySlug}
                  onChange={(e) => selectCategory(e.target.value)}
                  className="w-full appearance-none rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/25 pl-8 pr-4 py-2 text-xs text-white"
                >
                  <option value="all">{t('catalog.allCategories')}</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.slug}>
                      {getLocalizedCategoryName(cat, i18n.language)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#D4AF37] mb-1">
                {t('catalog.allBrands')}
              </label>
              <select
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/25 px-3 py-2 text-xs text-white"
              >
                <option value="all">{t('catalog.allBrands')}</option>
                {uniqueBrands.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#D4AF37] mb-1">
                {t('catalog.priceFilter')} &amp; {t('catalog.discountFilter')}
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/25 px-2.5 py-2 text-xs text-white"
                >
                  <option value={0}>{t('catalog.anyPrice')}</option>
                  <option value={150}>≤ ₹150</option>
                  <option value={300}>≤ ₹300</option>
                  <option value={500}>≤ ₹500</option>
                  <option value={1000}>≤ ₹1,000</option>
                </select>
                <select
                  value={minDiscount}
                  onChange={(e) => setMinDiscount(Number(e.target.value))}
                  className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/25 px-2.5 py-2 text-xs text-white"
                >
                  <option value={0}>{t('catalog.anyDiscount')}</option>
                  <option value={10}>10%+ OFF</option>
                  <option value={20}>20%+ OFF</option>
                  <option value={30}>30%+ OFF</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#D4AF37] mb-1">
                {t('catalog.availabilityFilter')}
              </label>
              <div className="flex gap-2">
                <select
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value as AvailabilityFilter)}
                  className="flex-1 rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/25 px-3 py-2 text-xs text-white"
                >
                  <option value="in_stock">{t('catalog.inStockOnly')}</option>
                  <option value="low_stock">{t('catalog.lowStockOnly')}</option>
                  <option value="all_published">{t('catalog.includeOutOfStock')}</option>
                </select>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="rounded-xl border border-white/15 px-3 py-2 text-xs text-[#BDBDBD] hover:text-white"
                >
                  {t('catalog.resetFilters')}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-7">
          <button
            type="button"
            onClick={() => selectCategory('all')}
            className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold border transition-colors ${
              categorySlug === 'all' ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B]' : 'bg-[#151515] border-[#D4AF37]/20 text-[#BDBDBD] hover:text-white'
            }`}
          >
            {t('catalog.all', { count: activeCatalogProducts.length })}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => selectCategory(cat.slug)}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold border transition-colors ${
                categorySlug === cat.slug ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B]' : 'bg-[#151515] border-[#D4AF37]/20 text-[#BDBDBD] hover:text-white'
              }`}
            >
              {getLocalizedCategoryName(cat, i18n.language)}
            </button>
          ))}
        </div>

        {awaitingInitialCatalog ? (
          <ProductSkeletonGrid count={8} message="Preparing your shopping experience..." />
        ) : error && products.length === 0 ? (
          <div className="luxury-card rounded-2xl p-10 text-center max-w-lg mx-auto">
            <p className="text-sm text-amber-200">Unable to reach store server right now. Please try again.</p>
            <button
              type="button"
              onClick={() => void reload()}
              className="mt-4 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0B0B0B]"
            >
              {t('toasts.retry')}
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="luxury-card rounded-2xl p-12 text-center max-w-lg mx-auto">
            <PackageOpen className="h-10 w-10 text-[#D4AF37] mx-auto" />
            <h2 className="mt-4 text-lg font-semibold text-white">{t('catalog.emptyTitle')}</h2>
            <p className="mt-1.5 text-sm text-[#BDBDBD]">{t('catalog.emptyDesc')}</p>
            <button
              type="button"
              onClick={resetAllFilters}
              className="mt-5 rounded-xl border border-[#D4AF37] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B]"
            >
              {t('catalog.resetFilters')}
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-5">
              {filtered.slice(0, visibleCount).map((product) => (
                <ProductCard key={product.id} product={product} onShare={handleShare} />
              ))}
            </div>
            {filtered.length > visibleCount && (
              <div className="mt-8 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                  className="inline-flex items-center justify-center rounded-xl border border-[#D4AF37]/45 bg-[#151515] px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] transition-colors min-h-[44px]"
                >
                  {t('catalog.loadMore', { remaining: filtered.length - visibleCount })}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </CustomerLayout>
  );
}
