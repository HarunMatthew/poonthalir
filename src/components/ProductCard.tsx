import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeftRight, Heart, Minus, Plus, Share2, ShoppingBag, Star, Tag } from 'lucide-react';
import type { Product } from '../types';
import {
  formatCurrency,
  formatWeightLabel,
  getActiveVariants,
  getDefaultVariant,
  getEffectiveProductPricing,
  getLocalizedProductCategoryName,
  getLocalizedProductName,
  optimizeProductImageUrl,
} from '../lib/utils';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { OfferCountdown } from './OfferCountdown';

interface ProductCardProps {
  product: Product;
  onShare?: (product: Product) => void;
}

export function ProductCard({ product, onShare }: ProductCardProps) {
  const { t, i18n } = useTranslation();
  const { addToCart, updateQuantity, getItemQuantity, items } = useCart();
  const { isWishlisted, toggleWishlist, isComparing, toggleCompare } = useWishlist();

  const activeVariants = getActiveVariants(product);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(
    () => getDefaultVariant(product)?.id || null
  );

  useEffect(() => {
    if (product.has_variants && activeVariants.length > 0) {
      if (!activeVariants.some((v) => v.id === selectedVariantId)) {
        setSelectedVariantId(getDefaultVariant(product)?.id || null);
      }
    } else {
      setSelectedVariantId(null);
    }
  }, [product, activeVariants, selectedVariantId]);

  const selectedVariant = product.has_variants
    ? activeVariants.find((v) => v.id === selectedVariantId) || activeVariants[0] || null
    : null;

  const displayImage = optimizeProductImageUrl(
    selectedVariant?.image_url || product.image_url || '/images/products/rice.jpg',
    480
  );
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
  const localizedCategory = getLocalizedProductCategoryName(product, i18n.language);
  const wishlisted = isWishlisted(product.id);
  const comparing = isComparing(product.id);

  const qtyInCart = getItemQuantity(product.id, selectedVariant?.id || null);
  const cartItem = items.find(
    (i) => i.product.id === product.id && (i.variant?.id || null) === (selectedVariant?.id || null)
  );
  const savings = isOfferActive ? Math.max(0, displayMrp - displaySelling) : 0;
  const outOfStock = displayStock <= 0;

  return (
    <article className="group luxury-card gold-glow-hover rounded-2xl overflow-hidden flex flex-col h-full">
      <Link
        to={`/products/${product.id}`}
        className="relative aspect-square w-full overflow-hidden bg-[#0E0E0E] block shrink-0"
      >
        <img
          src={displayImage}
          alt={`${product.brand} ${localizedName}`}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#151515]/85 via-transparent to-black/35" />

        {isOfferActive && displayDiscount > 0 && (
          <div className="absolute top-2 left-2 sm:top-3 sm:left-3 max-w-[48%] truncate rounded-full bg-[#D4AF37] px-2 sm:px-3 py-0.5 sm:py-1 text-[10px] sm:text-xs font-extrabold tracking-wide text-[#0B0B0B] shadow-lg">
            {t('product.off', { percent: displayDiscount })}
          </div>
        )}

        <div className="absolute top-2 right-2 sm:top-3 sm:right-3 max-w-[48%] flex flex-col items-end gap-1">
          {isOfferActive ? (
            <div className="hidden sm:inline-flex max-w-full items-center gap-1 rounded-full bg-[#0B0B0B]/85 border border-[#D4AF37]/40 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#F5D76E] backdrop-blur-sm">
              <Tag className="h-2.5 w-2.5 shrink-0" />
              <span className="truncate">{t(`product.dealTags.${product.deal_tag}`)}</span>
            </div>
          ) : offerStatus === 'upcoming' ? (
            <div className="hidden sm:inline-flex max-w-full items-center gap-1 rounded-full bg-[#0B0B0B]/85 border border-sky-400/40 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-sky-300 backdrop-blur-sm">
              <Tag className="h-2.5 w-2.5 shrink-0" />
              <span className="truncate">Upcoming Offer</span>
            </div>
          ) : null}
          {(product.rating_count || 0) > 0 && (
            <div className="inline-flex items-center gap-0.5 sm:gap-1 rounded-full bg-[#0B0B0B]/90 border border-emerald-500/40 px-1.5 sm:px-2 py-0.5 text-[10px] font-bold text-emerald-300">
              <Star className="h-2.5 w-2.5 fill-current" />
              {product.rating_avg}
            </div>
          )}
        </div>

        <div className="absolute bottom-2 right-2 sm:bottom-3 sm:right-3 flex items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleCompare(product.id);
            }}
            aria-label={t('product.compareBtn')}
            title={t('product.compareBtn')}
            className={`hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-sm transition-colors ${
              comparing
                ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B]'
                : 'bg-[#0B0B0B]/85 border-[#D4AF37]/35 text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B]'
            }`}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleWishlist(product.id);
            }}
            aria-label={wishlisted ? t('product.removeWishlist') : t('product.addWishlist')}
            className={`inline-flex h-7 w-7 sm:h-9 sm:w-9 items-center justify-center rounded-full border backdrop-blur-sm transition-colors ${
              wishlisted
                ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B]'
                : 'bg-[#0B0B0B]/85 border-[#D4AF37]/35 text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B]'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${wishlisted ? 'fill-current' : ''}`} />
          </button>

          {onShare && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onShare(product);
              }}
              aria-label={t('product.share')}
              className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#0B0B0B]/85 border border-[#D4AF37]/35 text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] transition-colors backdrop-blur-sm"
            >
              <Share2 className="h-4 w-4" />
            </button>
          )}
        </div>

        <span className="absolute bottom-2 left-2 sm:bottom-3 sm:left-3 rounded-lg bg-[#0B0B0B]/85 border border-white/10 px-2 sm:px-2.5 py-0.5 sm:py-1 text-[10px] sm:text-[11px] font-medium text-white backdrop-blur-sm max-w-[55%] truncate">
          {displayLabel}
        </span>
      </Link>

      <div className="flex flex-1 flex-col p-2 sm:p-5">
        <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] uppercase tracking-[0.12em] text-[#D4AF37] font-semibold">
          <span className="truncate">{product.brand}</span>
          {localizedCategory && (
            <span className="hidden sm:inline text-[#BDBDBD]/80 font-normal truncate">{localizedCategory}</span>
          )}
        </div>

        <Link
          to={`/products/${product.id}`}
          className="mt-1 sm:mt-1.5 text-xs sm:text-base font-semibold text-white leading-snug line-clamp-2 break-words group-hover:text-[#F5D76E] transition-colors min-h-[2.6em]"
        >
          {localizedName}
        </Link>

        {product.has_variants && activeVariants.length > 0 && (
          <div className="mt-2 sm:mt-3 flex flex-wrap gap-1 sm:gap-1.5" aria-label={t('product.selectWeight')}>
            {activeVariants.map((v) => {
              const active = selectedVariant?.id === v.id;
              const disabled = v.stock_quantity <= 0;
              return (
                <button
                  key={v.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => setSelectedVariantId(v.id)}
                  className={`rounded-md sm:rounded-lg px-1.5 sm:px-2.5 py-0.5 sm:py-1 text-[10px] sm:text-[11px] font-bold border transition-colors ${
                    disabled
                      ? 'bg-[#0B0B0B]/50 border-white/10 text-[#BDBDBD]/40 line-through cursor-not-allowed'
                      : active
                      ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B]'
                      : 'bg-[#0B0B0B] border-[#D4AF37]/30 text-[#F5D76E] hover:border-[#F5D76E]'
                  }`}
                >
                  {formatWeightLabel(v.variant_name, i18n.language)}
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-1.5 sm:mt-3 flex items-baseline gap-1 sm:gap-2.5 flex-wrap">
          <span className="text-sm sm:text-2xl font-bold text-[#F5D76E]">
            {formatCurrency(displaySelling)}
          </span>
          {isOfferActive && displayMrp > displaySelling && (
            <span className="text-[11px] sm:text-sm text-[#BDBDBD]/70 line-through">
              {formatCurrency(displayMrp)}
            </span>
          )}
          {savings > 0 && (
            <span className="hidden sm:inline text-[11px] font-semibold text-emerald-400">
              {t('product.save', { amount: formatCurrency(savings) })}
            </span>
          )}
        </div>

        <div className="mt-1.5 sm:mt-2 flex flex-wrap items-center justify-between gap-1 text-[10px] sm:text-xs">
          {outOfStock ? (
            <span className="text-red-400 font-semibold">{t('product.outOfStock')}</span>
          ) : displayStock <= product.low_stock_threshold ? (
            <span className="text-amber-300 font-medium truncate">
              {t('product.lowStock', { count: displayStock, label: displayLabel })}
            </span>
          ) : (
            <span className="text-[#BDBDBD] truncate">{t('product.inStock', { label: displayLabel })}</span>
          )}
          {isOfferActive && product.deal_tag === 'limited_time' && displayExpiry && (
            <OfferCountdown expiryDate={displayExpiry} />
          )}
        </div>

        <div className="mt-auto pt-2 sm:pt-4">
          {outOfStock ? (
            <Link
              to={`/products/${product.id}`}
              className="w-full inline-flex items-center justify-center rounded-lg sm:rounded-xl border border-amber-400/35 bg-[#0B0B0B] px-2 sm:px-4 py-1.5 sm:py-3 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-amber-300 hover:bg-amber-400/10"
            >
              {t('product.notifyBtn')}
            </Link>
          ) : qtyInCart > 0 && cartItem ? (
            <div className="flex items-center justify-between rounded-lg sm:rounded-xl border border-[#D4AF37] bg-[#0B0B0B] p-0.5 sm:p-1">
              <button
                type="button"
                onClick={() => updateQuantity(cartItem.cartKey, qtyInCart - 1)}
                aria-label="Decrease quantity"
                className="inline-flex h-7 w-7 sm:h-10 sm:w-10 items-center justify-center rounded-md sm:rounded-lg bg-[#151515] text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] transition-colors shrink-0"
              >
                <Minus className="h-3 w-3 sm:h-4 sm:w-4" />
              </button>
              <span className="text-[11px] sm:text-sm font-bold text-[#F5D76E] px-1 text-center truncate">
                {qtyInCart}
              </span>
              <button
                type="button"
                onClick={() => updateQuantity(cartItem.cartKey, qtyInCart + 1)}
                aria-label="Increase quantity"
                className="inline-flex h-7 w-7 sm:h-10 sm:w-10 items-center justify-center rounded-md sm:rounded-lg bg-[#D4AF37] text-[#0B0B0B] hover:bg-[#F5D76E] transition-colors shrink-0"
              >
                <Plus className="h-3 w-3 sm:h-4 sm:w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => addToCart(product, 1, selectedVariant)}
              className="w-full inline-flex items-center justify-center gap-1 sm:gap-2 rounded-lg sm:rounded-xl bg-[#D4AF37] px-2 sm:px-4 py-1.5 sm:py-3 text-[11px] sm:text-sm font-bold text-[#0B0B0B] hover:bg-[#F5D76E] active:scale-[0.98] transition-all"
            >
              <ShoppingBag className="h-3 w-3 sm:h-4 sm:w-4 shrink-0" />
              <span className="truncate">{t('product.addToCart')}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
