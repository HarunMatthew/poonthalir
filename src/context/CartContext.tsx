import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CartItem, Product, ProductVariant } from '../types';
import { getLocalizedProductName } from '../lib/utils';
import { useToast } from './ToastContext';

const CART_SESSION_KEY = 'poonthalir_guest_cart_v2';

export function buildCartKey(productId: string, variantId?: string | null): string {
  return `${productId}::${variantId || 'base'}`;
}

interface CartContextValue {
  items: CartItem[];
  totalItems: number;
  subtotal: number;
  totalMrp: number;
  totalSavings: number;
  addToCart: (product: Product, quantity?: number, variant?: ProductVariant | null, silent?: boolean) => void;
  updateQuantity: (cartKey: string, quantity: number) => void;
  removeFromCart: (cartKey: string) => void;
  clearCart: () => void;
  getItemQuantity: (productId: string, variantId?: string | null) => number;
  syncProducts: (latestProducts: Product[]) => void;
}

const CartContext = createContext<CartContextValue | null>(null);

function loadInitialCart(): CartItem[] {
  try {
    const raw = window.sessionStorage.getItem(CART_SESSION_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { showToast } = useToast();
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState<CartItem[]>(loadInitialCart);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(CART_SESSION_KEY, JSON.stringify(items));
    } catch {
      // Ignore storage errors
    }
  }, [items]);

  const addToCart = useCallback(
    (product: Product, quantity = 1, variant: ProductVariant | null = null, silent = false) => {
      const locName = getLocalizedProductName(product, i18n.language);
      if (product.has_variants && !variant) {
        if (!silent) {
          showToast(t('toasts.selectWeight'), 'info', t('toasts.selectWeightDesc', { name: locName }));
        }
        return;
      }

      const maxStock = variant ? variant.stock_quantity : product.stock_quantity;
      const label = variant ? variant.variant_name : product.quantity_label;

      if (maxStock <= 0) {
        if (!silent) {
          showToast(t('toasts.outOfStock'), 'error', `${locName} (${label})`);
        }
        return;
      }

      const cartKey = buildCartKey(product.id, variant?.id);

      setItems((prev) => {
        const existing = prev.find((i) => i.cartKey === cartKey);
        const currentQty = existing ? existing.quantity : 0;
        const targetQty = Math.min(maxStock, currentQty + quantity);

        if (currentQty >= maxStock) {
          if (!silent) {
            showToast(t('toasts.maxStock'), 'info', t('toasts.onlyLeft', { count: maxStock, label }));
          }
          return prev;
        }

        if (existing) {
          return prev.map((i) =>
            i.cartKey === cartKey ? { cartKey, product, variant, quantity: targetQty } : i
          );
        }
        return [...prev, { cartKey, product, variant, quantity: targetQty }];
      });

      if (!silent) {
        showToast(t('toasts.addedToCart'), 'success', `${locName} — ${label}`);
      }
    },
    [i18n.language, showToast, t]
  );

  const updateQuantity = useCallback(
    (cartKey: string, quantity: number) => {
      if (quantity <= 0) {
        setItems((prev) => prev.filter((i) => i.cartKey !== cartKey));
        return;
      }

      setItems((prev) =>
        prev.map((i) => {
          if (i.cartKey !== cartKey) return i;
          const maxStock = i.variant ? i.variant.stock_quantity : i.product.stock_quantity;
          const clamped = Math.min(maxStock, quantity);
          if (quantity > maxStock) {
            const label = i.variant ? i.variant.variant_name : i.product.quantity_label;
            showToast(t('toasts.stockLimit'), 'info', t('toasts.onlyLeft', { count: maxStock, label }));
          }
          return { ...i, quantity: clamped };
        })
      );
    },
    [showToast, t]
  );

  const removeFromCart = useCallback((cartKey: string) => {
    setItems((prev) => prev.filter((i) => i.cartKey !== cartKey));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const getItemQuantity = useCallback(
    (productId: string, variantId?: string | null) => {
      const key = buildCartKey(productId, variantId);
      return items.find((i) => i.cartKey === key)?.quantity || 0;
    },
    [items]
  );

  const syncProducts = useCallback((latestProducts: Product[]) => {
    if (!latestProducts.length) return;
    const map = new Map(latestProducts.map((p) => [p.id, p]));
    setItems((prev) =>
      prev
        .map((item) => {
          const fresh = map.get(item.product.id);
          if (!fresh || !fresh.is_published) return null;
          if (item.variant) {
            const freshVar = (fresh.variants || []).find((v) => v.id === item.variant!.id);
            if (!freshVar || !freshVar.is_active || freshVar.stock_quantity <= 0) return null;
            return {
              cartKey: item.cartKey,
              product: fresh,
              variant: freshVar,
              quantity: Math.min(item.quantity, freshVar.stock_quantity),
            };
          }
          if (fresh.stock_quantity <= 0) return null;
          return {
            cartKey: item.cartKey,
            product: fresh,
            variant: null,
            quantity: Math.min(item.quantity, fresh.stock_quantity),
          };
        })
        .filter((item): item is CartItem => item !== null)
    );
  }, []);

  const totals = useMemo(() => {
    let totalItems = 0;
    let subtotal = 0;
    let totalMrp = 0;
    for (const item of items) {
      const unitOffer = item.variant ? Number(item.variant.offer_price) : Number(item.product.offer_price);
      const unitMrp = item.variant ? Number(item.variant.mrp_price) : Number(item.product.original_price);
      totalItems += item.quantity;
      subtotal += unitOffer * item.quantity;
      totalMrp += unitMrp * item.quantity;
    }
    subtotal = Number(subtotal.toFixed(2));
    totalMrp = Number(totalMrp.toFixed(2));
    const totalSavings = Math.max(0, Number((totalMrp - subtotal).toFixed(2)));
    return { totalItems, subtotal, totalMrp, totalSavings };
  }, [items]);

  return (
    <CartContext.Provider
      value={{
        items,
        ...totals,
        addToCart,
        updateQuantity,
        removeFromCart,
        clearCart,
        getItemQuantity,
        syncProducts,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
