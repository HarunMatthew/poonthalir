import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowLeftRight,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Heart,
  ListPlus,
  MessageCircle,
  Minus,
  Plus,
  Share2,
  ShoppingBag,
  Star,
  Store,
  Tag,
} from 'lucide-react';
import { CustomerLayout, useShareProduct } from '../components/CustomerLayout';
import { ProductCard } from '../components/ProductCard';
import { OfferCountdown } from '../components/OfferCountdown';
import { useStorefront } from '../context/StorefrontContext';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { useToast } from '../context/ToastContext';
import {
  fetchProductReviews,
  submitProductReview,
  subscribeStockAlert,
} from '../lib/dataService';
import {
  buildWhatsAppShareUrl,
  buildWhatsAppUrl,
  cleanMobileDigits,
  formatCurrency,
  formatDateShort,
  formatWeightLabel,
  getActiveVariants,
  getDefaultVariant,
  getEffectiveProductPricing,
  getLocalizedProductCategoryName,
  getLocalizedProductDescription,
  getLocalizedProductName,
  isProductAvailableForSale,
  isValidIndianMobile,
  sortProductsAlphabetically,
} from '../lib/utils';
import type { AppLanguage, ProductReview } from '../types';

export function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { products, settings, loading } = useStorefront();
  const { addToCart, getItemQuantity } = useCart();
  const {
    isWishlisted,
    toggleWishlist,
    recordViewed,
    isComparing,
    toggleCompare,
    shoppingLists,
    addItemToShoppingList,
  } = useWishlist();
  const { showToast } = useToast();
  const handleShare = useShareProduct();

  const [qty, setQty] = useState(1);
  const [selectedListId, setSelectedListId] = useState(shoppingLists[0]?.id || '');
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [revOrderNumber, setRevOrderNumber] = useState('');
  const [revMobile, setRevMobile] = useState('');
  const [revRating, setRevRating] = useState(5);
  const [revText, setRevText] = useState('');
  const [submittingRev, setSubmittingRev] = useState(false);

  const [alertMobile, setAlertMobile] = useState('');
  const [submittingAlert, setSubmittingAlert] = useState(false);
  const [alertSubscribed, setAlertSubscribed] = useState(false);

  const product = useMemo(() => products.find((p) => p.id === id) || null, [products, id]);
  const activeVariants = useMemo(() => (product ? getActiveVariants(product) : []), [product]);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);

  useEffect(() => {
    if (product) {
      recordViewed(product.id);
      if (product.has_variants) {
        setSelectedVariantId(getDefaultVariant(product)?.id || null);
      } else {
        setSelectedVariantId(null);
      }
      setQty(1);
      setAlertSubscribed(false);
      fetchProductReviews(product.id)
        .then(setReviews)
        .catch(() => setReviews([]));
    }
  }, [product, recordViewed]);

  const selectedVariant = useMemo(() => {
    if (!product?.has_variants) return null;
    return activeVariants.find((v) => v.id === selectedVariantId) || activeVariants[0] || null;
  }, [product, activeVariants, selectedVariantId]);

  const frequentlyBoughtTogether = useMemo(() => {
    if (!product) return [];
    return sortProductsAlphabetically(
      products.filter(
        (p) =>
          p.id !== product.id &&
          isProductAvailableForSale(p) &&
          p.category_id !== product.category_id
      ),
      i18n.language
    ).slice(0, 3);
  }, [i18n.language, products, product]);

  const related = useMemo(() => {
    if (!product) return [];
    return sortProductsAlphabetically(
      products.filter(
        (p) =>
          p.id !== product.id &&
          p.is_published &&
          p.category_id === product.category_id
      ),
      i18n.language
    ).slice(0, 4);
  }, [i18n.language, products, product]);

  if (loading) {
    return (
      <CustomerLayout>
        <div className="mx-auto max-w-6xl px-4 py-12">
          <div className="h-96 rounded-2xl bg-[#151515] animate-pulse" />
        </div>
      </CustomerLayout>
    );
  }

  if (!product) {
    return (
      <CustomerLayout>
        <div className="mx-auto max-w-2xl px-4 py-16 text-center">
          <h1 className="font-display text-3xl font-bold text-white">{t('product.notFoundTitle')}</h1>
          <p className="mt-2 text-sm text-[#BDBDBD]">{t('product.notFoundDesc')}</p>
          <Link to="/products" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-3 text-xs font-bold uppercase tracking-wider text-[#0B0B0B]">
            {t('product.browseAll')}
          </Link>
        </div>
      </CustomerLayout>
    );
  }

  const displayImage = selectedVariant?.image_url || product.image_url || '/images/products/rice.jpg';
  const pricing = getEffectiveProductPricing(product, selectedVariant);
  const displayMrp = pricing.mrp;
  const displaySelling = pricing.sellingPrice;
  const displayDiscount = pricing.discountPercentage;
  const isOfferActive = pricing.isOfferActive;
  const offerStatus = pricing.offerStatus;
  const displayStock = selectedVariant ? selectedVariant.stock_quantity : product.stock_quantity;
  const rawLabel = selectedVariant ? selectedVariant.variant_name : product.quantity_label;
  const displayLabel = formatWeightLabel(rawLabel, i18n.language);
  const displayExpiry = selectedVariant?.offer_expiry_date || product.offer_expiry_date;

  const localizedName = getLocalizedProductName(product, i18n.language);
  const localizedDesc = getLocalizedProductDescription(product, i18n.language);
  const localizedCategory = getLocalizedProductCategoryName(product, i18n.language);
  const wishlisted = isWishlisted(product.id);
  const comparing = isComparing(product.id);
  const available = product.is_published && displayStock > 0 && (!product.has_variants || Boolean(selectedVariant));
  const inCartQty = getItemQuantity(product.id, selectedVariant?.id || null);
  const savings = isOfferActive ? Math.max(0, displayMrp - displaySelling) : 0;
  const showAlertOptIn = displayStock <= product.low_stock_threshold;

  const handleAlertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidIndianMobile(alertMobile)) {
      showToast(t('checkout.errMobile'), 'error');
      return;
    }
    setSubmittingAlert(true);
    try {
      await subscribeStockAlert({
        product_id: product.id,
        variant_id: selectedVariant?.id || null,
        customer_mobile: cleanMobileDigits(alertMobile),
        preferred_language: (['en', 'ta', 'hi'].includes(i18n.language) ? i18n.language : 'en') as AppLanguage,
        alert_type: displayStock <= 0 ? 'back_in_stock' : 'low_stock',
      });
      setAlertSubscribed(true);
      showToast(t('product.notifySuccess', { mobile: cleanMobileDigits(alertMobile) }), 'success');
    } catch (err) {
      showToast('Alert failed', 'error', err instanceof Error ? err.message : 'Unable to subscribe');
    } finally {
      setSubmittingAlert(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revOrderNumber.trim() || !isValidIndianMobile(revMobile) || revText.trim().length < 5) {
      showToast(t('common.validationError'), 'error', t('common.reviewValidationErr'));
      return;
    }
    setSubmittingRev(true);
    try {
      const created = await submitProductReview({
        product_id: product.id,
        order_number: revOrderNumber.trim(),
        customer_mobile: cleanMobileDigits(revMobile),
        rating: revRating,
        review_text: revText.trim(),
      });
      setReviews((prev) => [created, ...prev]);
      setRevOrderNumber('');
      setRevText('');
      showToast(t('common.reviewPublished'), 'success');
    } catch (err) {
      showToast(t('common.reviewVerifyFailed'), 'error', err instanceof Error ? err.message : t('common.reviewVerifyFailed'));
    } finally {
      setSubmittingRev(false);
    }
  };

  const fbtBundlePrice =
    displaySelling +
    frequentlyBoughtTogether.reduce((s, p) => {
      const defVar = getDefaultVariant(p);
      return s + getEffectiveProductPricing(p, defVar).sellingPrice;
    }, 0);

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <Link to="/products" className="inline-flex items-center gap-2 text-xs font-semibold text-[#BDBDBD] hover:text-[#F5D76E] mb-6">
          <ArrowLeft className="h-4 w-4" />
          {t('product.backToAll')}
        </Link>

        <div className="grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-6 luxury-card rounded-2xl overflow-hidden relative aspect-square bg-[#0E0E0E]">
            <img src={displayImage} alt={`${localizedName} (${displayLabel})`} className="h-full w-full object-cover" />
            {displayDiscount > 0 && (
              <span className="absolute top-4 left-4 rounded-full bg-[#D4AF37] px-3.5 py-1 text-xs font-extrabold text-[#0B0B0B]">
                {t('product.off', { percent: displayDiscount })}
              </span>
            )}
            <span className="absolute bottom-4 left-4 rounded-xl bg-[#0B0B0B]/90 border border-[#D4AF37]/40 px-3.5 py-1.5 text-xs font-bold text-[#F5D76E]">
              {t('product.selected', { label: displayLabel })}
            </span>
          </div>

          <div className="lg:col-span-6 space-y-5">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#D4AF37]">
                <span>{product.brand}</span>
                {localizedCategory && <><span>•</span><span>{localizedCategory}</span></>}
                {(selectedVariant?.sku || product.sku) && (
                  <><span>•</span><span className="text-[#BDBDBD]">SKU: {selectedVariant?.sku || product.sku}</span></>
                )}
              </div>

              <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-white leading-tight">
                {localizedName}
              </h1>

              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#151515] border border-[#D4AF37]/30 px-3 py-1 text-xs font-semibold text-[#F5D76E]">
                  <Tag className="h-3.5 w-3.5" />
                  {t(`product.dealTags.${product.deal_tag}`)}
                </div>
                {reviews.length > 0 && (
                  <div className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-3 py-1 text-xs font-bold text-emerald-300">
                    <Star className="h-3.5 w-3.5 fill-current" />
                    {t('product.reviewsAvg', {
                      avg: (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1),
                      count: reviews.length,
                    })}
                  </div>
                )}
                {displayExpiry && <OfferCountdown expiryDate={displayExpiry} />}
              </div>
            </div>

            <p className="text-sm sm:text-base text-[#BDBDBD] leading-relaxed">{localizedDesc}</p>

            {product.has_variants && activeVariants.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-[0.18em] text-[#D4AF37]">
                    {t('product.selectWeight')}
                  </span>
                  <span className="text-xs font-semibold text-[#F5D76E]">{displayLabel}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {activeVariants.map((v) => {
                    const selected = selectedVariant?.id === v.id;
                    const out = v.stock_quantity <= 0;
                    const vLabel = formatWeightLabel(v.variant_name, i18n.language);
                    const vPricing = getEffectiveProductPricing(product, v);
                    return (
                      <button
                        key={v.id}
                        type="button"
                        disabled={out}
                        onClick={() => {
                          setSelectedVariantId(v.id);
                          setQty(1);
                        }}
                        className={`rounded-xl p-3 text-left border transition-all ${
                          out
                            ? 'bg-[#0B0B0B]/40 border-white/10 text-[#BDBDBD]/40 cursor-not-allowed'
                            : selected
                            ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B]'
                            : 'bg-[#151515] border-[#D4AF37]/30 text-white hover:border-[#F5D76E]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-sm font-extrabold">{vLabel}</span>
                          {selected && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                        </div>
                        <div className="mt-1 flex items-baseline gap-1.5">
                          <span className={`text-sm font-bold ${selected ? 'text-[#0B0B0B]' : 'text-[#F5D76E]'}`}>
                            {formatCurrency(vPricing.sellingPrice)}
                          </span>
                          {vPricing.isOfferActive && vPricing.mrp > vPricing.sellingPrice && (
                            <span className={`text-[11px] line-through ${selected ? 'text-[#0B0B0B]/65' : 'text-[#BDBDBD]/70'}`}>
                              {formatCurrency(vPricing.mrp)}
                            </span>
                          )}
                        </div>
                        <span className={`block text-[10px] mt-1 font-medium ${out ? 'text-red-400' : selected ? 'text-[#0B0B0B]/80 font-semibold' : 'text-emerald-400'}`}>
                          {out ? t('product.outOfStock') : t('product.inStockPickup', { count: v.stock_quantity, label: vLabel })}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="luxury-card rounded-2xl p-5 space-y-2">
              <div className="flex items-baseline gap-3 flex-wrap">
                <span className="text-3xl font-bold text-[#F5D76E]">{formatCurrency(displaySelling)}</span>
                {isOfferActive && displayMrp > displaySelling && (
                  <span className="text-base text-[#BDBDBD]/70 line-through">
                    {t('product.mrp', { price: formatCurrency(displayMrp) })}
                  </span>
                )}
                {isOfferActive && displayDiscount > 0 && (
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-xs font-bold text-emerald-400">
                    {t('product.off', { percent: displayDiscount })}
                  </span>
                )}
                {offerStatus === 'upcoming' && (
                  <span className="rounded-full bg-sky-500/15 border border-sky-500/30 px-2.5 py-0.5 text-xs font-bold text-sky-300">
                    Upcoming Offer
                  </span>
                )}
              </div>
              {savings > 0 && (
                <p className="text-xs font-semibold text-emerald-400">
                  {t('product.save', { amount: formatCurrency(savings) })}
                </p>
              )}
              <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-[#BDBDBD]">
                {isOfferActive && displayExpiry ? (
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarClock className="h-3.5 w-3.5 text-[#D4AF37]" />
                    {t('product.validTill', { date: formatDateShort(displayExpiry) })}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[#BDBDBD]/80">
                    MRP: {formatCurrency(displayMrp)}
                  </span>
                )}
                <span className="font-semibold text-white">
                  {displayStock > 0 ? t('product.inStockPickup', { count: displayStock, label: displayLabel }) : t('product.outOfStock')}
                </span>
              </div>
            </div>

            {available ? (
              <div className="space-y-3">
                <div className="flex items-center gap-4">
                  <div className="inline-flex items-center rounded-xl border border-[#D4AF37]/40 bg-[#151515] p-1">
                    <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#F5D76E]" aria-label="Decrease quantity">
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-10 text-center text-sm font-bold text-white">{qty}</span>
                    <button type="button" onClick={() => setQty((q) => Math.min(displayStock, q + 1))} className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#F5D76E]" aria-label="Increase quantity">
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => addToCart(product, qty, selectedVariant)}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-3.5 text-xs sm:text-sm font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E] min-h-[44px]"
                  >
                    <ShoppingBag className="h-4 w-4" />
                    {t('product.addVariantToCart', { label: displayLabel })}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      addToCart(product, qty, selectedVariant);
                      navigate('/checkout');
                    }}
                    className="inline-flex items-center justify-center rounded-xl border border-[#D4AF37] bg-[#151515] px-4 py-3.5 text-xs sm:text-sm font-bold uppercase tracking-wider text-[#F5D76E] hover:bg-[#D4AF37]/15 min-h-[44px]"
                  >
                    {t('productDetail.buyNow')}
                  </button>
                </div>

                {/* Mobile Sticky Purchase Bar */}
                <div className="fixed bottom-safe-offset inset-x-0 z-30 lg:hidden bg-[#151515]/95 backdrop-blur-xl border-t border-[#D4AF37]/35 px-3 py-2.5 flex items-center justify-between gap-2 shadow-2xl no-print">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#F5D76E] leading-tight">{formatCurrency(displaySelling)}</p>
                    <p className="text-[10px] text-[#BDBDBD] truncate">{displayLabel}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => addToCart(product, qty, selectedVariant)}
                      className="rounded-xl bg-[#D4AF37] px-3.5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-[#0B0B0B]"
                    >
                      {t('product.addToCart')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        addToCart(product, qty, selectedVariant);
                        navigate('/checkout');
                      }}
                      className="rounded-xl border border-[#D4AF37] bg-[#0B0B0B] px-3.5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-[#F5D76E]"
                    >
                      {t('productDetail.buyNow')}
                    </button>
                  </div>
                </div>

                {inCartQty > 0 && (
                  <div className="flex items-center justify-between rounded-xl bg-[#151515] border border-[#D4AF37]/30 px-4 py-2.5 text-xs">
                    <span className="text-[#F5D76E] font-semibold">
                      {t('product.inCartStatus', { count: inCartQty, label: displayLabel })}
                    </span>
                    <Link to="/cart" className="font-bold text-white underline hover:text-[#F5D76E]">
                      {t('product.viewCartCheckout')}
                    </Link>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm font-semibold text-red-300">
                {t('product.unavailable')}
              </div>
            )}

            {/* Low-Stock / Back-in-Stock WhatsApp Opt-In */}
            {showAlertOptIn && (
              <form onSubmit={handleAlertSubmit} className="luxury-card rounded-2xl p-4 space-y-2.5 border-amber-400/35">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <BellRing className="h-4 w-4" />
                  {t('product.notifyTitle')}
                </p>
                <p className="text-xs text-[#BDBDBD]">{t('product.notifyDesc')}</p>
                {alertSubscribed ? (
                  <p className="text-xs font-bold text-emerald-400">
                    {t('product.notifySuccess', { mobile: cleanMobileDigits(alertMobile) })}
                  </p>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={alertMobile}
                      onChange={(e) => setAlertMobile(cleanMobileDigits(e.target.value))}
                      placeholder="9876543210"
                      className="flex-1 rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={submittingAlert}
                      className="rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-bold text-[#0B0B0B]"
                    >
                      {t('product.notifyBtn')}
                    </button>
                  </div>
                )}
              </form>
            )}

            {/* Add to Custom Shopping List */}
            {shoppingLists.length > 0 && (
              <div className="flex items-center gap-2">
                <select
                  value={selectedListId}
                  onChange={(e) => setSelectedListId(e.target.value)}
                  className="flex-1 rounded-xl bg-[#151515] border border-[#D4AF37]/25 px-3 py-2.5 text-xs text-white"
                >
                  {shoppingLists.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => addItemToShoppingList(selectedListId, product.id, selectedVariant?.id || null, qty)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/40 bg-[#151515] px-4 py-2.5 text-xs font-semibold text-[#F5D76E]"
                >
                  <ListPlus className="h-4 w-4" />
                  {t('product.addToListBtn')}
                </button>
              </div>
            )}

            <div className="rounded-2xl bg-[#151515] border border-[#D4AF37]/20 p-4 text-xs text-[#BDBDBD] space-y-2">
              <p className="flex items-center gap-2 font-semibold text-white">
                <Store className="h-4 w-4 text-[#D4AF37]" />
                {t('hero.pickupTag')}
              </p>
              <p>{settings.address}</p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <a
                href={buildWhatsAppUrl(settings.whatsapp_number, `${localizedName} (${displayLabel})`, displaySelling, i18n.language)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4AF37]/40 bg-[#151515] px-3 py-3 text-xs font-semibold text-[#F5D76E]"
              >
                <MessageCircle className="h-4 w-4" />
                {t('common.whatsapp')}
              </a>
              <a
                href={buildWhatsAppShareUrl(`${localizedName} (${displayLabel}) — ₹${displaySelling} at ${settings.store_name}: ${window.location.href}`)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-3 text-xs font-semibold text-emerald-300"
              >
                <Share2 className="h-4 w-4" />
                {t('product.shareWhatsapp')}
              </a>
              <button
                type="button"
                onClick={() => toggleWishlist(product.id)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-3 text-xs font-semibold ${
                  wishlisted ? 'border-[#F5D76E] bg-[#D4AF37] text-[#0B0B0B]' : 'border-[#D4AF37]/40 bg-[#151515] text-white'
                }`}
              >
                <Heart className={`h-4 w-4 ${wishlisted ? 'fill-current' : 'text-[#D4AF37]'}`} />
                {t('nav.wishlist').split(' ')[0]}
              </button>
              <button
                type="button"
                onClick={() => toggleCompare(product.id)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-3 text-xs font-semibold ${
                  comparing ? 'border-[#F5D76E] bg-[#D4AF37] text-[#0B0B0B]' : 'border-[#D4AF37]/40 bg-[#151515] text-white'
                }`}
              >
                <ArrowLeftRight className="h-4 w-4" />
                {comparing ? t('product.comparingBtn') : t('product.compareBtn')}
              </button>
            </div>
          </div>
        </div>

        {/* Frequently Bought Together */}
        {frequentlyBoughtTogether.length > 0 && (
          <section className="mt-14 pt-10 border-t border-[#D4AF37]/15 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">{t('product.fbtTitle')}</h2>
                <p className="text-xs text-[#BDBDBD]">{t('product.fbtSubtitle')}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  addToCart(product, 1, selectedVariant, true);
                  for (const item of frequentlyBoughtTogether) {
                    const defV = item.has_variants ? getDefaultVariant(item) : null;
                    addToCart(item, 1, defV, true);
                  }
                  showToast(t('toasts.addedToCart'), 'success', t('product.fbtTitle'));
                }}
                className="rounded-xl bg-[#D4AF37] px-5 py-3 text-xs font-bold uppercase text-[#0B0B0B] hover:bg-[#F5D76E]"
              >
                {t('product.addBundleBtn')} ({formatCurrency(fbtBundlePrice)})
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {frequentlyBoughtTogether.map((p) => (
                <ProductCard key={p.id} product={p} onShare={handleShare} />
              ))}
            </div>
          </section>
        )}

        {/* Verified Customer Reviews */}
        <section className="mt-14 pt-10 border-t border-[#D4AF37]/15 grid lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="font-display text-2xl font-bold text-white">{t('product.reviewsTitle')}</h2>
            {reviews.length === 0 ? (
              <div className="luxury-card rounded-2xl p-6 text-xs text-[#BDBDBD]">{t('product.noReviews')}</div>
            ) : (
              <div className="space-y-3">
                {reviews.map((rev) => (
                  <div key={rev.id} className="luxury-card rounded-2xl p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-white text-sm">{rev.customer_name}</span>
                        {rev.is_verified_purchase && (
                          <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                            {t('product.verifiedBuyer')}
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-bold text-[#F5D76E]">{'★'.repeat(rev.rating)}</span>
                    </div>
                    <p className="text-xs text-[#BDBDBD] leading-relaxed">{rev.review_text}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleReviewSubmit} className="lg:col-span-5 luxury-card rounded-2xl p-5 space-y-3 h-fit">
            <h3 className="font-bold text-white text-sm">{t('product.writeReviewTitle')}</h3>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={revOrderNumber}
                onChange={(e) => setRevOrderNumber(e.target.value.toUpperCase())}
                placeholder={t('product.reviewOrderPlaceholder')}
                className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-xs text-white uppercase"
              />
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                required
                value={revMobile}
                onChange={(e) => setRevMobile(cleanMobileDigits(e.target.value))}
                placeholder="9876543210"
                className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRevRating(star)}
                  className={`text-lg ${star <= revRating ? 'text-[#F5D76E]' : 'text-white/20'}`}
                  aria-label={`${star} stars`}
                >
                  ★
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              required
              value={revText}
              onChange={(e) => setRevText(e.target.value)}
              placeholder={t('product.reviewTextPlaceholder')}
              className="w-full rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={submittingRev}
              className="w-full rounded-xl bg-[#D4AF37] py-2.5 text-xs font-bold uppercase text-[#0B0B0B]"
            >
              {t('product.submitReviewBtn')}
            </button>
          </form>
        </section>

        {related.length > 0 && (
          <div className="mt-14 pt-10 border-t border-[#D4AF37]/15">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mb-6">
              {t('product.moreFrom', { category: localizedCategory })}
            </h2>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
              {related.map((p) => (
                <ProductCard key={p.id} product={p} onShare={handleShare} />
              ))}
            </div>
          </div>
        )}
      </div>
    </CustomerLayout>
  );
}
