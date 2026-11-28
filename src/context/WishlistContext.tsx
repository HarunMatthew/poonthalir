import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from './ToastContext';
import type { ShoppingList } from '../types';

const WISHLIST_KEY = 'poonthalir_wishlist_ids_v1';
const RECENT_KEY = 'poonthalir_recent_viewed_ids_v1';
const SAVED_LATER_KEY = 'poonthalir_saved_for_later_v1';
const SHOPPING_LISTS_KEY = 'poonthalir_shopping_lists_v1';
const COMPARE_KEY = 'poonthalir_compare_ids_v1';

export interface SavedForLaterEntry {
  product_id: string;
  variant_id: string | null;
  quantity: number;
}

interface WishlistContextValue {
  wishlistIds: string[];
  recentIds: string[];
  savedForLater: SavedForLaterEntry[];
  shoppingLists: ShoppingList[];
  compareIds: string[];
  isWishlisted: (productId: string) => boolean;
  toggleWishlist: (productId: string) => void;
  recordViewed: (productId: string) => void;
  saveItemForLater: (product_id: string, variant_id: string | null, quantity: number) => void;
  removeSavedForLater: (product_id: string, variant_id: string | null) => void;
  createShoppingList: (name: string) => ShoppingList;
  deleteShoppingList: (listId: string) => void;
  addItemToShoppingList: (listId: string, product_id: string, variant_id: string | null, quantity?: number) => void;
  removeItemFromShoppingList: (listId: string, product_id: string, variant_id: string | null) => void;
  isComparing: (productId: string) => boolean;
  toggleCompare: (productId: string) => void;
  clearCompare: () => void;
}

const WishlistContext = createContext<WishlistContextValue | null>(null);

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function WishlistProvider({ children }: { children: React.ReactNode }) {
  const { showToast } = useToast();
  const { t } = useTranslation();

  const [wishlistIds, setWishlistIds] = useState<string[]>(() => readJson<string[]>(WISHLIST_KEY, []));
  const [recentIds, setRecentIds] = useState<string[]>(() => readJson<string[]>(RECENT_KEY, []));
  const [savedForLater, setSavedForLater] = useState<SavedForLaterEntry[]>(() =>
    readJson<SavedForLaterEntry[]>(SAVED_LATER_KEY, [])
  );
  const [shoppingLists, setShoppingLists] = useState<ShoppingList[]>(() =>
    readJson<ShoppingList[]>(SHOPPING_LISTS_KEY, [
      { id: 'monthly-essentials', name: 'Monthly Ration', created_at: new Date().toISOString(), items: [] },
    ])
  );
  const [compareIds, setCompareIds] = useState<string[]>(() => readJson<string[]>(COMPARE_KEY, []));

  useEffect(() => {
    try {
      window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(wishlistIds));
    } catch {
      // Ignore
    }
  }, [wishlistIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify(recentIds));
    } catch {
      // Ignore
    }
  }, [recentIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SAVED_LATER_KEY, JSON.stringify(savedForLater));
    } catch {
      // Ignore
    }
  }, [savedForLater]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SHOPPING_LISTS_KEY, JSON.stringify(shoppingLists));
    } catch {
      // Ignore
    }
  }, [shoppingLists]);

  useEffect(() => {
    try {
      window.localStorage.setItem(COMPARE_KEY, JSON.stringify(compareIds));
    } catch {
      // Ignore
    }
  }, [compareIds]);

  const isWishlisted = useCallback((productId: string) => wishlistIds.includes(productId), [wishlistIds]);

  const toggleWishlist = useCallback(
    (productId: string) => {
      setWishlistIds((prev) => {
        const exists = prev.includes(productId);
        if (exists) {
          showToast(t('toasts.removedWishlist'), 'info');
          return prev.filter((id) => id !== productId);
        }
        showToast(t('toasts.addedWishlist'), 'success');
        return [productId, ...prev];
      });
    },
    [showToast, t]
  );

  const recordViewed = useCallback((productId: string) => {
    setRecentIds((prev) => [productId, ...prev.filter((id) => id !== productId)].slice(0, 10));
  }, []);

  const saveItemForLater = useCallback(
    (product_id: string, variant_id: string | null, quantity: number) => {
      setSavedForLater((prev) => {
        const idx = prev.findIndex((i) => i.product_id === product_id && i.variant_id === variant_id);
        if (idx >= 0) {
          return prev.map((entry, i) => (i === idx ? { ...entry, quantity } : entry));
        }
        return [{ product_id, variant_id, quantity }, ...prev];
      });
      showToast(t('toasts.savedForLater'), 'info');
    },
    [showToast, t]
  );

  const removeSavedForLater = useCallback((product_id: string, variant_id: string | null) => {
    setSavedForLater((prev) =>
      prev.filter((i) => !(i.product_id === product_id && i.variant_id === variant_id))
    );
  }, []);

  const createShoppingList = useCallback(
    (name: string): ShoppingList => {
      const created: ShoppingList = {
        id: crypto.randomUUID ? crypto.randomUUID() : `list-${Date.now()}`,
        name: name.trim(),
        created_at: new Date().toISOString(),
        items: [],
      };
      setShoppingLists((prev) => [created, ...prev]);
      showToast(t('toasts.listCreated'), 'success', created.name);
      return created;
    },
    [showToast, t]
  );

  const deleteShoppingList = useCallback((listId: string) => {
    setShoppingLists((prev) => prev.filter((l) => l.id !== listId));
  }, []);

  const addItemToShoppingList = useCallback(
    (listId: string, product_id: string, variant_id: string | null, quantity = 1) => {
      setShoppingLists((prev) =>
        prev.map((l) => {
          if (l.id !== listId) return l;
          const exists = l.items.some((i) => i.product_id === product_id && i.variant_id === variant_id);
          if (exists) {
            return {
              ...l,
              items: l.items.map((i) =>
                i.product_id === product_id && i.variant_id === variant_id
                  ? { ...i, quantity: i.quantity + quantity }
                  : i
              ),
            };
          }
          return { ...l, items: [...l.items, { product_id, variant_id, quantity }] };
        })
      );
      showToast(t('toasts.addedToList'), 'success');
    },
    [showToast, t]
  );

  const removeItemFromShoppingList = useCallback(
    (listId: string, product_id: string, variant_id: string | null) => {
      setShoppingLists((prev) =>
        prev.map((l) =>
          l.id === listId
            ? {
                ...l,
                items: l.items.filter(
                  (i) => !(i.product_id === product_id && i.variant_id === variant_id)
                ),
              }
            : l
        )
      );
    },
    []
  );

  const isComparing = useCallback((productId: string) => compareIds.includes(productId), [compareIds]);

  const toggleCompare = useCallback(
    (productId: string) => {
      setCompareIds((prev) => {
        if (prev.includes(productId)) {
          return prev.filter((id) => id !== productId);
        }
        if (prev.length >= 4) {
          showToast(t('compare.maxItems'), 'info');
          return prev;
        }
        showToast(t('compare.addedCompare'), 'success');
        return [...prev, productId];
      });
    },
    [showToast, t]
  );

  const clearCompare = useCallback(() => setCompareIds([]), []);

  return (
    <WishlistContext.Provider
      value={{
        wishlistIds,
        recentIds,
        savedForLater,
        shoppingLists,
        compareIds,
        isWishlisted,
        toggleWishlist,
        recordViewed,
        saveItemForLater,
        removeSavedForLater,
        createShoppingList,
        deleteShoppingList,
        addItemToShoppingList,
        removeItemFromShoppingList,
        isComparing,
        toggleCompare,
        clearCompare,
      }}
    >
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist must be used within WishlistProvider');
  return ctx;
}
