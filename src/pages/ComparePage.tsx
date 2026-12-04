import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeftRight, ArrowRight, ShoppingBag, Star, Trash2 } from 'lucide-react';
import { CustomerLayout } from '../components/CustomerLayout';
import { useStorefront } from '../context/StorefrontContext';
import { useWishlist } from '../context/WishlistContext';
import { useCart } from '../context/CartContext';
import {
  formatCurrency,
  formatDateShort,
  formatWeightLabel,
  getDefaultVariant,
  getEffectiveProductPricing,
  getLocalizedProductName,
  sortProductsAlphabetically,
} from '../lib/utils';

export function ComparePage() {
  const { t, i18n } = useTranslation();
  const { products } = useStorefront();
  const { compareIds, toggleCompare, clearCompare } = useWishlist();
  const { addToCart } = useCart();

  const items = useMemo(() => {
    const map = new Map(products.map((p) => [p.id, p]));
    return sortProductsAlphabetically(
      compareIds.map((id) => map.get(id)).filter((p): p is NonNullable<typeof p> => Boolean(p)),
      i18n.language
    );
  }, [compareIds, i18n.language, products]);

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
              {t('compare.subtitle')}
            </p>
            <h1 className="mt-1.5 font-display text-3xl sm:text-4xl font-bold text-white">
              {t('compare.title')}
            </h1>
          </div>
          {items.length > 0 && (
            <button
              type="button"
              onClick={clearCompare}
              className="self-start sm:self-auto text-xs font-semibold text-red-300 underline"
            >
              {t('compare.clearAll')}
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <div className="luxury-card rounded-2xl p-12 text-center max-w-lg mx-auto">
            <ArrowLeftRight className="h-10 w-10 text-[#D4AF37] mx-auto" />
            <h2 className="mt-4 font-display text-2xl font-bold text-white">{t('compare.emptyTitle')}</h2>
            <p className="mt-2 text-sm text-[#BDBDBD]">{t('compare.emptyDesc')}</p>
            <Link
              to="/products"
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-3 text-xs font-bold uppercase text-[#0B0B0B]"
            >
              {t('cart.browseProducts')}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : (
          <div className="luxury-card rounded-2xl overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#D4AF37]/20">
                  <th className="p-4 text-xs uppercase tracking-wider text-[#BDBDBD] w-44">Attribute</th>
                  {items.map((p) => (
                    <th key={p.id} className="p-4 align-top min-w-[200px]">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <img
                            src={p.image_url || '/images/products/rice.jpg'}
                            alt={p.name}
                            className="h-20 w-20 rounded-xl object-cover border border-[#D4AF37]/25"
                          />
                          <button
                            type="button"
                            onClick={() => toggleCompare(p.id)}
                            aria-label="Remove from compare"
                            className="text-red-400 hover:text-red-300"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                        <p className="text-[11px] uppercase tracking-wider text-[#D4AF37]">{p.brand}</p>
                        <Link to={`/products/${p.id}`} className="block text-sm font-bold text-white hover:text-[#F5D76E]">
                          {getLocalizedProductName(p, i18n.language)}
                        </Link>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                <tr>
                  <td className="p-4 text-xs font-semibold text-[#BDBDBD]">{t('compare.rowPrice')}</td>
                  {items.map((p) => (
                    <td key={p.id} className="p-4 font-bold text-[#F5D76E] text-base">
                      {formatCurrency(getEffectiveProductPricing(p, getDefaultVariant(p)).sellingPrice)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 text-xs font-semibold text-[#BDBDBD]">{t('compare.rowMrp')}</td>
                  {items.map((p) => {
                    const pr = getEffectiveProductPricing(p, getDefaultVariant(p));
                    return (
                      <td key={p.id} className={`p-4 text-[#BDBDBD] ${pr.isOfferActive ? 'line-through' : ''}`}>
                        {formatCurrency(pr.mrp)}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="p-4 text-xs font-semibold text-[#BDBDBD]">{t('compare.rowDiscount')}</td>
                  {items.map((p) => (
                    <td key={p.id} className="p-4 text-emerald-400 font-bold">
                      {getEffectiveProductPricing(p, getDefaultVariant(p)).discountPercentage}%
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 text-xs font-semibold text-[#BDBDBD]">{t('compare.rowWeight')}</td>
                  {items.map((p) => (
                    <td key={p.id} className="p-4 text-white">
                      {formatWeightLabel(p.quantity_label, i18n.language)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 text-xs font-semibold text-[#BDBDBD]">{t('compare.rowStock')}</td>
                  {items.map((p) => (
                    <td key={p.id} className="p-4 text-white">
                      {p.stock_quantity > 0 ? t('catalog.inStockOnly') : t('product.outOfStock')}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 text-xs font-semibold text-[#BDBDBD]">{t('compare.rowRating')}</td>
                  {items.map((p) => (
                    <td key={p.id} className="p-4 text-[#F5D76E]">
                      {(p.rating_count || 0) > 0 ? (
                        <span className="inline-flex items-center gap-1 font-bold">
                          <Star className="h-3.5 w-3.5 fill-current" />
                          {p.rating_avg} ({p.rating_count})
                        </span>
                      ) : (
                        <span className="text-[#BDBDBD] text-xs">—</span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 text-xs font-semibold text-[#BDBDBD]">{t('compare.rowExpiry')}</td>
                  {items.map((p) => (
                    <td key={p.id} className="p-4 text-xs text-[#BDBDBD]">
                      {formatDateShort(p.offer_expiry_date)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-4 text-xs font-semibold text-[#BDBDBD]">{t('compare.rowAction')}</td>
                  {items.map((p) => {
                    const defVar = p.has_variants ? getDefaultVariant(p) : null;
                    return (
                      <td key={p.id} className="p-4">
                        <button
                          type="button"
                          disabled={p.stock_quantity <= 0}
                          onClick={() => addToCart(p, 1, defVar)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3.5 py-2 text-xs font-bold text-[#0B0B0B] disabled:opacity-40"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" />
                          {t('product.addToCart')}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </CustomerLayout>
  );
}

