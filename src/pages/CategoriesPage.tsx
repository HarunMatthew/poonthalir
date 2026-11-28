import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  Coffee,
  Flame,
  Home,
  Milk,
  ShoppingBasket,
  Sparkles,
  Wheat,
  type LucideIcon,
} from 'lucide-react';
import { CustomerLayout } from '../components/CustomerLayout';
import { useStorefront } from '../context/StorefrontContext';
import {
  getLocalizedCategoryDescription,
  getLocalizedCategoryName,
  isProductAvailableForSale,
} from '../lib/utils';

const ICON_MAP: Record<string, LucideIcon> = {
  ShoppingBasket,
  Wheat,
  Flame,
  Coffee,
  Sparkles,
  Home,
  Milk,
};

export function CategoriesPage() {
  const { t, i18n } = useTranslation();
  const { categories, products, loading } = useStorefront();

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of products) {
      if (isProductAvailableForSale(p) && p.category_id) {
        map[p.category_id] = (map[p.category_id] || 0) + 1;
      }
    }
    return map;
  }, [products]);

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <div className="mb-10">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
            {t('catalog.browseAisles')}
          </p>
          <h1 className="mt-1.5 font-display text-3xl sm:text-4xl font-bold text-white">
            {t('catalog.productCategories')}
          </h1>
          <p className="mt-1.5 text-sm text-[#BDBDBD]">{t('catalog.categoriesDesc')}</p>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-52 rounded-2xl bg-[#151515] animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {categories.map((cat) => {
              const Icon = ICON_MAP[cat.icon_name] || ShoppingBasket;
              const itemCount = counts[cat.id] || 0;
              const locName = getLocalizedCategoryName(cat, i18n.language);
              const locDesc = getLocalizedCategoryDescription(cat, i18n.language);
              return (
                <Link
                  key={cat.id}
                  to={`/products?category=${encodeURIComponent(cat.slug)}`}
                  className="group luxury-card gold-glow-hover rounded-2xl overflow-hidden flex flex-col"
                >
                  <div className="relative h-36 bg-[#101010] overflow-hidden">
                    <img
                      src={cat.image_url || '/images/products/rice.jpg'}
                      alt={locName}
                      loading="lazy"
                      className="h-full w-full object-cover opacity-75 group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#151515] via-[#151515]/30 to-transparent" />
                    <div className="absolute top-3 left-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B0B0B]/85 border border-[#D4AF37]/45 text-[#F5D76E]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <span className="absolute top-3 right-3 rounded-full bg-[#0B0B0B]/85 border border-white/10 px-3 py-1 text-xs font-semibold text-[#F5D76E]">
                      {t('catalog.itemsCount', { count: itemCount })}
                    </span>
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <h2 className="text-lg font-bold text-white group-hover:text-[#F5D76E] transition-colors">
                        {locName}
                      </h2>
                      <p className="mt-1 text-xs sm:text-sm text-[#BDBDBD] leading-relaxed">
                        {locDesc}
                      </p>
                    </div>
                    <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#D4AF37] group-hover:text-[#F5D76E]">
                      {t('catalog.browseAisle')}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </CustomerLayout>
  );
}
