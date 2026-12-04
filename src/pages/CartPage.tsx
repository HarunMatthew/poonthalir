import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  ListPlus,
  Minus,
  Plus,
  ShoppingBag,
  Store,
  Tag,
  Trash2,
} from 'lucide-react';
import { CustomerLayout } from '../components/CustomerLayout';
import { useCart } from '../context/CartContext';
import { useStorefront } from '../context/StorefrontContext';
import { useWishlist } from '../context/WishlistContext';
import { evaluatePromotionsAndLoyalty } from '../lib/dataService';
import {
  formatCurrency,
  formatWeightLabel,
  getEffectiveProductPricing,
  getLocalizedProductName,
  getLocalizedPromoTitle,
} from '../lib/utils';
import type { PromotionEvalResponse } from '../types';

const COUPON_SESSION_KEY = 'poonthalir_active_coupon';

export function CartPage() {
  const { t, i18n } = useTranslation();
  const { items, totalItems, subtotal, totalMrp, totalSavings, addToCart, updateQuantity, removeFromCart, clearCart } =
    useCart();
  const { settings, promotions, products } = useStorefront();
  const { savedForLater, saveItemForLater, removeSavedForLater, shoppingLists, addItemToShoppingList } = useWishlist();

  const [couponInput, setCouponInput] = useState(() => {
    try {
      return window.sessionStorage.getItem(COUPON_SESSION_KEY) || '';
    } catch {
      return '';
    }
  });
  const [appliedCode, setAppliedCode] = useState(couponInput);
  const [evalRes, setEvalRes] = useState<PromotionEvalResponse | null>(null);

  useEffect(() => {
    try {
      if (appliedCode) window.sessionStorage.setItem(COUPON_SESSION_KEY, appliedCode);
      else window.sessionStorage.removeItem(COUPON_SESSION_KEY);
    } catch {
      // Ignore
    }
  }, [appliedCode]);

  useEffect(() => {
    if (items.length === 0) {
      setEvalRes(null);
      return;
    }
    let cancelled = false;
    evaluatePromotionsAndLoyalty({
      items: items.map((i) => ({ product_id: i.product.id, variant_id: i.variant?.id || null, quantity: i.quantity })),
      coupon_code: appliedCode || undefined,
    })
      .then((res) => {
        if (!cancelled) setEvalRes(res);
      })
      .catch(() => {
        if (!cancelled) setEvalRes(null);
      });
    return () => {
      cancelled = true;
    };
  }, [items, appliedCode]);

  const minOrder = Number(settings.minimum_order_value || 0);
  const belowMinimum = minOrder > 0 && subtotal < minOrder;
  const remaining = Math.max(0, minOrder - subtotal);
  const promoDiscount = evalRes?.total_discount || 0;
  const finalEstimated = evalRes ? evalRes.final_total : subtotal;
  const codePromos = promotions.filter((p) => p.code);

  const handleApplyCoupon = (e: React.FormEvent) => {
    e.preventDefault();
    setAppliedCode(couponInput.trim().toUpperCase());
  };

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
              {t('cart.subtitle')}
            </p>
            <h1 className="mt-1.5 font-display text-3xl sm:text-4xl font-bold text-white">
              {t('cart.title')}
            </h1>
            <p className="mt-1 text-sm text-[#BDBDBD]">
              {t('cart.itemsReady', { count: totalItems })}
            </p>
          </div>
          {items.length > 0 && (
            <button type="button" onClick={clearCart} className="self-start sm:self-auto text-xs font-semibold text-red-300 hover:text-red-200 underline">
              {t('cart.clearCart')}
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <div className="luxury-card rounded-2xl p-12 text-center max-w-lg mx-auto">
            <div className="inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0B0B0B] border border-[#D4AF37]/35 text-[#F5D76E]">
              <ShoppingBag className="h-8 w-8" />
            </div>
            <h2 className="mt-5 font-display text-2xl font-bold text-white">{t('cart.emptyTitle')}</h2>
            <p className="mt-2 text-sm text-[#BDBDBD]">{t('cart.emptyDesc')}</p>
            <Link to="/products" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E]">
              {t('cart.browseProducts')}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : (
          <div className="grid lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8 space-y-4">
              {items.map((item) => {
                const { cartKey, product, variant, quantity } = item;
                const itemImg = variant?.image_url || product.image_url || '/images/products/rice.jpg';
                const pricing = getEffectiveProductPricing(product, variant);
                const unitOffer = pricing.sellingPrice;
                const unitMrp = pricing.mrp;
                const rawPack = variant ? variant.variant_name : product.quantity_label;
                const packLabel = formatWeightLabel(rawPack, i18n.language);
                const locName = getLocalizedProductName(product, i18n.language);

                return (
                  <div key={cartKey} className="luxury-card rounded-2xl p-4 sm:p-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                      <Link to={`/products/${product.id}`} className="h-24 w-24 shrink-0 rounded-xl overflow-hidden bg-[#0E0E0E] border border-[#D4AF37]/20">
                        <img src={itemImg} alt={locName} className="h-full w-full object-cover" />
                      </Link>

                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">{product.brand}</span>
                          <span className="rounded-md bg-[#D4AF37]/15 border border-[#D4AF37]/40 px-2 py-0.5 text-[11px] font-bold text-[#F5D76E]">{packLabel}</span>
                        </div>
                        <Link to={`/products/${product.id}`} className="mt-1 block text-base font-semibold text-white hover:text-[#F5D76E]">
                          {locName}
                        </Link>
                        <div className="mt-2 flex items-baseline gap-2.5">
                          <span className="text-lg font-bold text-[#F5D76E]">{formatCurrency(unitOffer)}</span>
                          {unitMrp > unitOffer && (
                            <span className="text-xs text-[#BDBDBD]/70 line-through">
                              {t('product.mrp', { price: formatCurrency(unitMrp) })}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4">
                        <div className="inline-flex items-center rounded-xl border border-[#D4AF37]/40 bg-[#0B0B0B] p-1">
                          <button type="button" onClick={() => updateQuantity(cartKey, quantity - 1)} aria-label="Decrease quantity" className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#F5D76E]">
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-8 text-center text-sm font-bold text-white">{quantity}</span>
                          <button type="button" onClick={() => updateQuantity(cartKey, quantity + 1)} aria-label="Increase quantity" className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#F5D76E]">
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="text-right min-w-[76px]">
                          <p className="text-sm font-bold text-white">{formatCurrency(unitOffer * quantity)}</p>
                        </div>

                        <button type="button" onClick={() => removeFromCart(cartKey)} aria-label="Remove item" className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-red-500/25 bg-[#0B0B0B] text-red-400 hover:bg-red-500 hover:text-white">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/10 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          saveItemForLater(product.id, variant?.id || null, quantity);
                          removeFromCart(cartKey);
                        }}
                        className="inline-flex items-center gap-1.5 text-[#BDBDBD] hover:text-[#F5D76E]"
                      >
                        <Bookmark className="h-3.5 w-3.5 text-[#D4AF37]" />
                        {t('cart.saveForLater')}
                      </button>

                      {shoppingLists[0] && (
                        <button
                          type="button"
                          onClick={() =>
                            addItemToShoppingList(shoppingLists[0].id, product.id, variant?.id || null, quantity)
                          }
                          className="inline-flex items-center gap-1.5 text-[#BDBDBD] hover:text-[#F5D76E]"
                        >
                          <ListPlus className="h-3.5 w-3.5 text-[#D4AF37]" />
                          {t('cart.addToList')} ({shoppingLists[0].name})
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <aside className="lg:col-span-4 luxury-card rounded-2xl p-6 space-y-5 sticky top-28">
              <h2 className="font-display text-2xl font-bold text-white">{t('cart.summaryTitle')}</h2>

              {/* Coupon Application */}
              <form onSubmit={handleApplyCoupon} className="space-y-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                  {t('cart.couponLabel')}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder={t('cart.couponPlaceholder')}
                    className="flex-1 rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-xs text-white uppercase"
                  />
                  <button type="submit" className="rounded-xl bg-[#D4AF37] px-3.5 py-2 text-xs font-bold text-[#0B0B0B]">
                    {t('cart.applyCoupon')}
                  </button>
                </div>
                {appliedCode && (
                  <div className="flex items-center justify-between text-xs">
                    <span className={evalRes?.coupon_error ? 'text-red-300' : 'text-emerald-400'}>
                      {evalRes?.coupon_error || t('common.couponApplied', { code: appliedCode })}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCouponInput('');
                        setAppliedCode('');
                      }}
                      className="text-[#BDBDBD] underline"
                    >
                      {t('cart.removeCoupon')}
                    </button>
                  </div>
                )}
                {codePromos.length > 0 && (
                  <div className="pt-1 space-y-1">
                    <p className="text-[10px] uppercase tracking-wider text-[#BDBDBD]">{t('cart.availableCoupons')}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {codePromos.slice(0, 4).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setCouponInput(p.code || '');
                            setAppliedCode(p.code || '');
                          }}
                          title={getLocalizedPromoTitle(p, i18n.language)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0B0B0B] border border-[#D4AF37]/30 px-2 py-1 text-[10px] font-bold text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B]"
                        >
                          <Tag className="h-2.5 w-2.5" />
                          {p.code}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </form>

              <div className="space-y-3 text-sm border-y border-white/10 py-4">
                <div className="flex justify-between text-[#BDBDBD]">
                  <span>{t('cart.totalMrp', { count: totalItems })}</span>
                  <span>{formatCurrency(totalMrp)}</span>
                </div>
                <div className="flex justify-between text-emerald-400 font-medium">
                  <span>{t('cart.monthlySavings')}</span>
                  <span>-{formatCurrency(totalSavings)}</span>
                </div>
                {promoDiscount > 0 && (
                  <div className="flex justify-between text-emerald-400 font-semibold">
                    <span>{t('cart.promoDiscount')}</span>
                    <span>-{formatCurrency(promoDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#BDBDBD]">
                  <span>{t('cart.pickupFee')}</span>
                  <span className="text-emerald-400 font-semibold">{t('cart.free')}</span>
                </div>
              </div>

              <div className="flex items-baseline justify-between">
                <span className="text-base font-semibold text-white">{t('cart.totalPayable')}</span>
                <span className="text-2xl font-bold text-[#F5D76E]">{formatCurrency(finalEstimated)}</span>
              </div>

              {belowMinimum && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-400/40 p-3.5 flex items-start gap-2.5 text-xs text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-300" />
                  <span>
                    {t('cart.minOrderWarning', { amount: formatCurrency(minOrder), remaining: formatCurrency(remaining) })}
                  </span>
                </div>
              )}

              <div className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 p-3.5 text-xs text-[#BDBDBD] space-y-1">
                <p className="flex items-center gap-1.5 font-semibold text-[#F5D76E]">
                  <Store className="h-3.5 w-3.5" />
                  {t('hero.pickupTag')}
                </p>
                <p>{t('cart.pickupNotice', { storeName: settings.store_name })}</p>
              </div>

              {belowMinimum ? (
                <button type="button" disabled className="w-full rounded-xl bg-white/10 px-5 py-3.5 text-sm font-bold uppercase tracking-wider text-[#BDBDBD] cursor-not-allowed">
                  {t('cart.bookPickup')}
                </button>
              ) : (
                <Link to="/checkout" className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-3.5 text-sm font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E] transition-colors">
                  {t('cart.bookPickup')}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}
            </aside>
          </div>
        )}

        {savedForLater.length > 0 && (
          <section className="mt-10 space-y-4">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Bookmark className="h-4 w-4 text-[#D4AF37]" />
              {t('cart.savedForLaterTitle')} ({savedForLater.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {savedForLater.map((entry) => {
                const p = products.find((prod) => prod.id === entry.product_id);
                if (!p) return null;
                const variant = entry.variant_id ? p.variants?.find((v) => v.id === entry.variant_id) || null : null;
                const price = getEffectiveProductPricing(p, variant).sellingPrice;
                const label = variant ? variant.variant_name : p.quantity_label;
                return (
                  <div key={`${entry.product_id}-${entry.variant_id || 'base'}`} className="luxury-card rounded-2xl p-4 flex items-center gap-3">
                    <img
                      src={variant?.image_url || p.image_url || '/images/products/rice.jpg'}
                      alt={getLocalizedProductName(p, i18n.language)}
                      className="h-14 w-14 rounded-xl object-cover shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-white truncate">{getLocalizedProductName(p, i18n.language)}</p>
                      <p className="text-[11px] text-[#BDBDBD]">{formatWeightLabel(label, i18n.language)} • {formatCurrency(price)}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            addToCart(p, entry.quantity || 1, variant);
                            removeSavedForLater(entry.product_id, entry.variant_id);
                          }}
                          className="rounded-lg bg-[#D4AF37] px-2.5 py-1 text-[10px] font-bold text-[#0B0B0B]"
                        >
                          {t('cart.moveToCart')}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSavedForLater(entry.product_id, entry.variant_id)}
                          className="text-[10px] text-[#BDBDBD] hover:text-red-300"
                        >
                          {t('cart.remove')}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </CustomerLayout>
  );
}
