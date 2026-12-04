import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Bookmark, Heart, ListPlus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { CustomerLayout, useShareProduct } from '../components/CustomerLayout';
import { ProductCard } from '../components/ProductCard';
import { useStorefront } from '../context/StorefrontContext';
import { useWishlist } from '../context/WishlistContext';
import { useCart } from '../context/CartContext';
import { formatCurrency, getDefaultVariant, getEffectiveProductPricing, getLocalizedProductName, isProductAvailableForSale, sortProductsAlphabetically } from '../lib/utils';

export function WishlistPage() {
  const { t, i18n } = useTranslation();
  const { products } = useStorefront();
  const { addToCart } = useCart();
  const {
    wishlistIds,
    savedForLater,
    removeSavedForLater,
    shoppingLists,
    createShoppingList,
    deleteShoppingList,
    removeItemFromShoppingList,
  } = useWishlist();
  const handleShare = useShareProduct();
  const [tab, setTab] = useState<'wishlist' | 'saved' | 'lists'>('wishlist');
  const [newListName, setNewListName] = useState('');

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const wishlistedProducts = useMemo(
    () =>
      sortProductsAlphabetically(
        wishlistIds
          .map((id) => productMap.get(id))
          .filter((p): p is NonNullable<typeof p> => Boolean(p && isProductAvailableForSale(p))),
        i18n.language
      ),
    [i18n.language, productMap, wishlistIds]
  );

  const handleCreateList = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    createShoppingList(newListName);
    setNewListName('');
  };

  return (
    <CustomerLayout>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37]">
            {t('wishlist.subtitle')}
          </p>
          <h1 className="mt-1.5 font-display text-3xl sm:text-4xl font-bold text-white">
            {t('wishlist.title')}
          </h1>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-2">
          <button
            type="button"
            onClick={() => setTab('wishlist')}
            className={`shrink-0 inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold border transition-colors ${
              tab === 'wishlist'
                ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B]'
                : 'bg-[#151515] border-[#D4AF37]/25 text-[#BDBDBD]'
            }`}
          >
            <Heart className="h-3.5 w-3.5" />
            {t('wishlist.tabWishlist', { count: wishlistedProducts.length })}
          </button>
          <button
            type="button"
            onClick={() => setTab('saved')}
            className={`shrink-0 inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold border transition-colors ${
              tab === 'saved'
                ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B]'
                : 'bg-[#151515] border-[#D4AF37]/25 text-[#BDBDBD]'
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" />
            {t('wishlist.tabSavedLater', { count: savedForLater.length })}
          </button>
          <button
            type="button"
            onClick={() => setTab('lists')}
            className={`shrink-0 inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold border transition-colors ${
              tab === 'lists'
                ? 'bg-[#D4AF37] border-[#F5D76E] text-[#0B0B0B]'
                : 'bg-[#151515] border-[#D4AF37]/25 text-[#BDBDBD]'
            }`}
          >
            <ListPlus className="h-3.5 w-3.5" />
            {t('wishlist.tabLists', { count: shoppingLists.length })}
          </button>
        </div>

        {tab === 'wishlist' &&
          (wishlistedProducts.length === 0 ? (
            <div className="luxury-card rounded-2xl p-12 text-center max-w-lg mx-auto">
              <Heart className="h-10 w-10 text-[#D4AF37] mx-auto" />
              <h2 className="mt-4 font-display text-2xl font-bold text-white">{t('wishlist.emptyTitle')}</h2>
              <p className="mt-2 text-sm text-[#BDBDBD]">{t('wishlist.emptyDesc')}</p>
              <Link
                to="/products"
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-6 py-3 text-xs font-bold uppercase text-[#0B0B0B]"
              >
                {t('cart.browseProducts')}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
              {wishlistedProducts.map((product) => (
                <ProductCard key={product.id} product={product} onShare={handleShare} />
              ))}
            </div>
          ))}

        {tab === 'saved' &&
          (savedForLater.length === 0 ? (
            <div className="luxury-card rounded-2xl p-12 text-center max-w-lg mx-auto">
              <Bookmark className="h-10 w-10 text-[#D4AF37] mx-auto" />
              <p className="mt-4 text-sm text-[#BDBDBD]">{t('wishlist.emptySavedDesc')}</p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {savedForLater.map((entry) => {
                const prod = productMap.get(entry.product_id);
                if (!prod) return null;
                const variant = entry.variant_id
                  ? (prod.variants || []).find((v) => v.id === entry.variant_id) || null
                  : null;
                const price = getEffectiveProductPricing(prod, variant).sellingPrice;
                return (
                  <div
                    key={`${entry.product_id}::${entry.variant_id || 'base'}`}
                    className="luxury-card rounded-2xl p-4 flex items-center gap-4"
                  >
                    <img
                      src={variant?.image_url || prod.image_url || '/images/products/rice.jpg'}
                      alt={prod.name}
                      className="h-16 w-16 rounded-xl object-cover border border-[#D4AF37]/25 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {getLocalizedProductName(prod, i18n.language)}
                      </p>
                      <p className="text-xs text-[#F5D76E]">
                        {variant?.variant_name || prod.quantity_label} • {formatCurrency(price)}
                      </p>
                      <div className="mt-2.5 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            addToCart(prod, entry.quantity, variant);
                            removeSavedForLater(entry.product_id, entry.variant_id);
                          }}
                          className="rounded-lg bg-[#D4AF37] px-3 py-1.5 text-[11px] font-bold text-[#0B0B0B]"
                        >
                          {t('wishlist.moveToCart')}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSavedForLater(entry.product_id, entry.variant_id)}
                          aria-label="Remove"
                          className="rounded-lg border border-red-500/30 p-1.5 text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

        {tab === 'lists' && (
          <div className="space-y-6">
            <form onSubmit={handleCreateList} className="luxury-card rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder={t('wishlist.createListPlaceholder')}
                className="flex-1 rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/30 px-4 py-2.5 text-sm text-white"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold uppercase text-[#0B0B0B]"
              >
                <Plus className="h-4 w-4" />
                {t('wishlist.createListBtn')}
              </button>
            </form>

            <div className="grid md:grid-cols-2 gap-5">
              {shoppingLists.map((list) => (
                <div key={list.id} className="luxury-card rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
                    <div>
                      <h3 className="font-display text-xl font-bold text-white">{list.name}</h3>
                      <p className="text-xs text-[#BDBDBD]">{t('common.listItemsCount', { count: list.items.length })}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {list.items.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            for (const item of list.items) {
                              const prod = productMap.get(item.product_id);
                              if (!prod || !isProductAvailableForSale(prod)) continue;
                              const variant = item.variant_id
                                ? (prod.variants || []).find((v) => v.id === item.variant_id) || getDefaultVariant(prod)
                                : getDefaultVariant(prod);
                              addToCart(prod, item.quantity, variant, true);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-3 py-1.5 text-xs font-bold text-[#0B0B0B]"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" />
                          {t('wishlist.addListToCart')}
                        </button>
                      )}
                      {shoppingLists.length > 1 && (
                        <button
                          type="button"
                          onClick={() => deleteShoppingList(list.id)}
                          className="rounded-lg border border-red-500/30 p-2 text-red-400"
                          aria-label="Delete list"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {list.items.length === 0 ? (
                    <p className="text-xs text-[#BDBDBD]">{t('wishlist.emptyList')}</p>
                  ) : (
                    <div className="divide-y divide-white/10">
                      {list.items.map((item) => {
                        const prod = productMap.get(item.product_id);
                        if (!prod) return null;
                        const variant = item.variant_id
                          ? (prod.variants || []).find((v) => v.id === item.variant_id) || null
                          : null;
                        return (
                          <div
                            key={`${item.product_id}::${item.variant_id || 'base'}`}
                            className="py-2.5 flex items-center justify-between gap-2 text-xs"
                          >
                            <Link to={`/products/${prod.id}`} className="font-semibold text-white hover:text-[#F5D76E]">
                              {getLocalizedProductName(prod, i18n.language)} (
                              {variant?.variant_name || prod.quantity_label}) × {item.quantity}
                            </Link>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[#F5D76E] font-bold">
                                {formatCurrency(getEffectiveProductPricing(prod, variant).sellingPrice * item.quantity)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  removeItemFromShoppingList(list.id, item.product_id, item.variant_id)
                                }
                                className="text-red-400"
                                aria-label="Remove item"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </CustomerLayout>
  );
}
