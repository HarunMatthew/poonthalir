import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, fetchStorefrontData } from '../lib/dataService';
import { loadCachedStorefront, saveCachedStorefront } from '../lib/storefrontCache';
import type {
  BackendMode,
  Category,
  MonthlyCampaign,
  Product,
  Promotion,
  StoreHoliday,
  StoreSettings,
} from '../types';
import { useCart } from './CartContext';

interface StorefrontContextValue {
  loading: boolean;
  isRefreshing: boolean;
  isUsingCache: boolean;
  hasServerResponded: boolean;
  error: string | null;
  mode: BackendMode;
  settings: StoreSettings;
  categories: Category[];
  activeCampaign: MonthlyCampaign | null;
  products: Product[];
  promotions: Promotion[];
  holidays: StoreHoliday[];
  onlinePaymentEnabled: boolean;
  payuEnabled: boolean;
  payuMode: 'test' | 'production';
  reload: () => Promise<void>;
}

const StorefrontContext = createContext<StorefrontContextValue | null>(null);

export function StorefrontProvider({ children }: { children: React.ReactNode }) {
  const { syncProducts } = useCart();
  const initialCacheRef = useRef(loadCachedStorefront());
  const cachedInit = initialCacheRef.current;

  const [loading, setLoading] = useState<boolean>(() => !cachedInit);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(true);
  const [isUsingCache, setIsUsingCache] = useState<boolean>(() => Boolean(cachedInit));
  const [hasServerResponded, setHasServerResponded] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<BackendMode>('local-api');
  const [settings, setSettings] = useState<StoreSettings>(() => cachedInit?.settings || DEFAULT_SETTINGS);
  const [categories, setCategories] = useState<Category[]>(() => cachedInit?.categories || []);
  const [activeCampaign, setActiveCampaign] = useState<MonthlyCampaign | null>(
    () => cachedInit?.activeCampaign || null
  );
  const [products, setProducts] = useState<Product[]>(() => cachedInit?.products || []);
  const [promotions, setPromotions] = useState<Promotion[]>(() => cachedInit?.promotions || []);
  const [holidays, setHolidays] = useState<StoreHoliday[]>(() => cachedInit?.holidays || []);
  const [payuEnabled, setPayuEnabled] = useState(false);
  const [payuMode, setPayuMode] = useState<'test' | 'production'>('test');
  const hasCachedOrLoadedRef = useRef<boolean>(Boolean(cachedInit));

  const reload = useCallback(async () => {
    const hasExistingCatalog = hasCachedOrLoadedRef.current;
    if (!hasExistingCatalog) {
      setLoading(true);
    }
    setIsRefreshing(true);
    setError(null);
    try {
      const payload = await fetchStorefrontData();
      setSettings(payload.settings);
      setCategories(payload.categories);
      setActiveCampaign(payload.activeCampaign);
      setProducts(payload.products);
      setPromotions(payload.promotions || []);
      setHolidays(payload.holidays);
      const isSupabase = payload.mode === 'supabase';
      setPayuEnabled(!isSupabase && Boolean(payload.payu_enabled ?? payload.online_payment_enabled));
      setPayuMode(payload.payu_mode === 'production' ? 'production' : 'test');
      setMode(payload.mode);
      setHasServerResponded(true);
      setIsUsingCache(false);
      hasCachedOrLoadedRef.current = true;

      saveCachedStorefront({
        settings: payload.settings,
        categories: payload.categories,
        activeCampaign: payload.activeCampaign,
        products: payload.products,
        promotions: payload.promotions || [],
        holidays: payload.holidays,
      });

      syncProducts(payload.products);
    } catch (err) {
      // Preserve existing cached products during temporary backend wake-up; report error cleanly
      setError(err instanceof Error ? err.message : 'Unable to load store catalog.');
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [syncProducts]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return (
    <StorefrontContext.Provider
      value={{
        loading,
        isRefreshing,
        isUsingCache,
        hasServerResponded,
        error,
        mode,
        settings,
        categories,
        activeCampaign,
        products,
        promotions,
        holidays,
        onlinePaymentEnabled: payuEnabled,
        payuEnabled,
        payuMode,
        reload,
      }}
    >
      {children}
    </StorefrontContext.Provider>
  );
}

export function useStorefront() {
  const ctx = useContext(StorefrontContext);
  if (!ctx) throw new Error('useStorefront must be used within StorefrontProvider');
  return ctx;
}
