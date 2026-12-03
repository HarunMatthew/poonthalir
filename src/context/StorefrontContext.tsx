import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { DEFAULT_SETTINGS, fetchStorefrontData } from '../lib/dataService';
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
  error: string | null;
  mode: BackendMode;
  settings: StoreSettings;
  categories: Category[];
  activeCampaign: MonthlyCampaign | null;
  products: Product[];
  promotions: Promotion[];
  holidays: StoreHoliday[];
  cashfreeEnabled: boolean;
  cashfreeMode: 'sandbox' | 'production';
  reload: () => Promise<void>;
}

const StorefrontContext = createContext<StorefrontContextValue | null>(null);

export function StorefrontProvider({ children }: { children: React.ReactNode }) {
  const { syncProducts } = useCart();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<BackendMode>('local-api');
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeCampaign, setActiveCampaign] = useState<MonthlyCampaign | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [holidays, setHolidays] = useState<StoreHoliday[]>([]);
  const [cashfreeEnabled, setCashfreeEnabled] = useState(false);
  const [cashfreeMode, setCashfreeMode] = useState<'sandbox' | 'production'>('sandbox');

  const reload = useCallback(async () => {
    setLoading(true);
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
      setCashfreeEnabled(!isSupabase && Boolean(payload.cashfree_enabled));
      setCashfreeMode(payload.cashfree_mode === 'production' ? 'production' : 'sandbox');
      setMode(payload.mode);
      syncProducts(payload.products);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load store catalog.');
    } finally {
      setLoading(false);
    }
  }, [syncProducts]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return (
    <StorefrontContext.Provider
      value={{
        loading,
        error,
        mode,
        settings,
        categories,
        activeCampaign,
        products,
        promotions,
        holidays,
        cashfreeEnabled,
        cashfreeMode,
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
