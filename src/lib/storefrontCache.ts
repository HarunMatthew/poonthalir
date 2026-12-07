import type {
  Category,
  MonthlyCampaign,
  Product,
  Promotion,
  StoreHoliday,
  StoreSettings,
} from '../types';

export const STOREFRONT_CACHE_KEY = 'poonthalir_storefront_cache_v1';
export const STOREFRONT_CACHE_VERSION = 1;
export const STOREFRONT_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface CachedStorefrontSnapshot {
  version: number;
  cachedAt: number;
  settings: StoreSettings;
  categories: Category[];
  activeCampaign: MonthlyCampaign | null;
  products: Product[];
  promotions: Promotion[];
  holidays: StoreHoliday[];
}

export function loadCachedStorefront(): CachedStorefrontSnapshot | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(STOREFRONT_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedStorefrontSnapshot> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.version !== STOREFRONT_CACHE_VERSION ||
      typeof parsed.cachedAt !== 'number' ||
      !Number.isFinite(parsed.cachedAt) ||
      Date.now() - parsed.cachedAt > STOREFRONT_CACHE_TTL_MS ||
      !parsed.settings ||
      typeof parsed.settings !== 'object' ||
      !Array.isArray(parsed.categories) ||
      !Array.isArray(parsed.products)
    ) {
      window.localStorage.removeItem(STOREFRONT_CACHE_KEY);
      return null;
    }

    return {
      version: STOREFRONT_CACHE_VERSION,
      cachedAt: parsed.cachedAt,
      settings: parsed.settings,
      categories: parsed.categories,
      activeCampaign: parsed.activeCampaign ?? null,
      products: parsed.products,
      promotions: Array.isArray(parsed.promotions) ? parsed.promotions : [],
      holidays: Array.isArray(parsed.holidays) ? parsed.holidays : [],
    };
  } catch {
    try {
      window.localStorage.removeItem(STOREFRONT_CACHE_KEY);
    } catch {
      // Ignore storage cleanup errors
    }
    return null;
  }
}

export function saveCachedStorefront(snapshot: {
  settings: StoreSettings;
  categories: Category[];
  activeCampaign: MonthlyCampaign | null;
  products: Product[];
  promotions: Promotion[];
  holidays: StoreHoliday[];
}): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    // Persist ONLY non-sensitive public browsing data (never credentials, tokens, or private/payment state)
    const entry: CachedStorefrontSnapshot = {
      version: STOREFRONT_CACHE_VERSION,
      cachedAt: Date.now(),
      settings: snapshot.settings,
      categories: snapshot.categories,
      activeCampaign: snapshot.activeCampaign ?? null,
      products: snapshot.products,
      promotions: snapshot.promotions || [],
      holidays: snapshot.holidays || [],
    };
    window.localStorage.setItem(STOREFRONT_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

export function clearCachedStorefront(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STOREFRONT_CACHE_KEY);
    }
  } catch {
    // Ignore storage cleanup errors
  }
}
