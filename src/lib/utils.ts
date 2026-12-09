import type {
  AppLanguage,
  Category,
  DealTag,
  OrderStatus,
  PaymentStatus,
  Product,
  ProductVariant,
  Promotion,
} from '../types';

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount);
}

export function optimizeProductImageUrl(url: string | null | undefined, width = 480): string {
  const raw = String(url || '').trim();
  if (!raw) return '/images/products/rice.jpg';
  if (
    raw.startsWith('https://res.cloudinary.com/') &&
    raw.includes('/image/upload/') &&
    !raw.includes('/image/upload/f_') &&
    !raw.includes('/image/upload/q_') &&
    !raw.includes('/image/upload/w_')
  ) {
    return raw.replace('/image/upload/', `/image/upload/f_auto,q_auto,w_${width},c_limit/`);
  }
  return raw;
}

export function calculateDiscount(originalPrice: number, offerPrice: number): number {
  if (!originalPrice || originalPrice <= 0 || offerPrice >= originalPrice) return 0;
  return Math.round(((originalPrice - offerPrice) / originalPrice) * 100);
}

export function getLocalizedProductName(product: Pick<Product, 'name' | 'name_ta' | 'name_hi'>, lang: string): string {
  if (lang === 'ta' && product.name_ta?.trim()) return product.name_ta;
  if (lang === 'hi' && product.name_hi?.trim()) return product.name_hi;
  return product.name;
}

const PRODUCT_COLLATORS: Record<string, Intl.Collator> = {
  en: new Intl.Collator('en', { sensitivity: 'base', numeric: true }),
  ta: new Intl.Collator('ta', { sensitivity: 'base', numeric: true }),
  hi: new Intl.Collator('hi', { sensitivity: 'base', numeric: true }),
};

export function compareProductsAlphabetically(
  a: Pick<Product, 'id' | 'name' | 'name_ta' | 'name_hi'>,
  b: Pick<Product, 'id' | 'name' | 'name_ta' | 'name_hi'>,
  lang: string
): number {
  const normLang = lang === 'ta' || lang === 'hi' ? lang : 'en';
  const collator = PRODUCT_COLLATORS[normLang] || PRODUCT_COLLATORS.en;
  const nameA = getLocalizedProductName(a, normLang).trim();
  const nameB = getLocalizedProductName(b, normLang).trim();
  const cmp = collator.compare(nameA, nameB);
  if (cmp !== 0) return cmp;
  const enCmp = PRODUCT_COLLATORS.en.compare(a.name.trim(), b.name.trim());
  if (enCmp !== 0) return enCmp;
  return String(a.id).localeCompare(String(b.id));
}

export function sortProductsAlphabetically<
  T extends Pick<Product, 'id' | 'name' | 'name_ta' | 'name_hi'>
>(products: readonly T[], lang: string): T[] {
  return [...products].sort((a, b) => compareProductsAlphabetically(a, b, lang));
}

export function getLocalizedProductDescription(
  product: Pick<Product, 'description' | 'description_ta' | 'description_hi'>,
  lang: string
): string {
  if (lang === 'ta' && product.description_ta?.trim()) return product.description_ta;
  if (lang === 'hi' && product.description_hi?.trim()) return product.description_hi;
  return product.description || '';
}

export function getLocalizedCategoryName(
  category: Pick<Category, 'name' | 'name_ta' | 'name_hi'>,
  lang: string
): string {
  if (lang === 'ta' && category.name_ta?.trim()) return category.name_ta;
  if (lang === 'hi' && category.name_hi?.trim()) return category.name_hi;
  return category.name;
}

export function getLocalizedCategoryDescription(
  category: Pick<Category, 'description' | 'description_ta' | 'description_hi'>,
  lang: string
): string {
  if (lang === 'ta' && category.description_ta?.trim()) return category.description_ta;
  if (lang === 'hi' && category.description_hi?.trim()) return category.description_hi;
  return category.description || '';
}

export function getLocalizedProductCategoryName(product: Product, lang: string): string {
  if (lang === 'ta' && product.category_name_ta?.trim()) return product.category_name_ta;
  if (lang === 'hi' && product.category_name_hi?.trim()) return product.category_name_hi;
  return product.category_name || '';
}

export function getLocalizedPromoTitle(promo: Pick<Promotion, 'title' | 'title_ta' | 'title_hi'>, lang: string): string {
  if (lang === 'ta' && promo.title_ta?.trim()) return promo.title_ta;
  if (lang === 'hi' && promo.title_hi?.trim()) return promo.title_hi;
  return promo.title;
}

export function formatWeightLabel(label: string, lang: AppLanguage | string): string {
  if (!label) return label;
  if (lang === 'ta') {
    return label
      .replace(/\bKG\b/gi, 'கிலோ')
      .replace(/\bML\b/gi, 'மி.லி')
      .replace(/\bG\b/gi, 'கிராம்')
      .replace(/\bL\b/gi, 'லிட்டர்')
      .replace(/\bLITRES?\b/gi, 'லிட்டர்')
      .replace(/\bPACKETS?\b/gi, 'பாக்கெட்')
      .replace(/\bPIECES?\b/gi, 'எண்ணம்')
      .replace(/\bBOX\b/gi, 'பெட்டி')
      .replace(/\bDOZEN\b/gi, 'டஜன்');
  }
  if (lang === 'hi') {
    return label
      .replace(/\bKG\b/gi, 'किलो')
      .replace(/\bML\b/gi, 'मि.ली')
      .replace(/\bG\b/gi, 'ग्राम')
      .replace(/\bL\b/gi, 'लीटर')
      .replace(/\bLITRES?\b/gi, 'लीटर')
      .replace(/\bPACKETS?\b/gi, 'पैकेट')
      .replace(/\bPIECES?\b/gi, 'पीस')
      .replace(/\bBOX\b/gi, 'बॉक्स')
      .replace(/\bDOZEN\b/gi, 'दर्जन');
  }
  return label;
}

// Typo-tolerant Levenshtein distance (bounded for fast live search)
export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

export function searchProductScore(product: Product, rawQuery: string, lang: string): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 1;
  const haystack = [
    product.name,
    getLocalizedProductName(product, lang),
    product.brand,
    product.category_name || '',
    getLocalizedProductCategoryName(product, lang),
    product.quantity_label,
    product.sku || '',
    product.barcode || '',
  ]
    .join(' ')
    .toLowerCase();

  if (haystack.includes(q)) return 100;

  const qTokens = q.split(/\s+/).filter(Boolean);
  const words = haystack.split(/[\s\-(),./]+/).filter((w) => w.length >= 2);
  let matchedScore = 0;

  for (const tok of qTokens) {
    if (haystack.includes(tok)) {
      matchedScore += 50;
      continue;
    }
    if (tok.length < 3) continue;
    let bestWordScore = 0;
    const maxDist = tok.length <= 4 ? 1 : 2;
    for (const w of words) {
      if (Math.abs(w.length - tok.length) > maxDist && !w.startsWith(tok.slice(0, 2))) continue;
      const sliceTarget = w.length > tok.length + 1 ? w.slice(0, tok.length + 1) : w;
      const dist = levenshteinDistance(tok, sliceTarget);
      if (dist <= maxDist) {
        bestWordScore = Math.max(bestWordScore, 35 - dist * 10);
      }
    }
    if (bestWordScore === 0) return 0;
    matchedScore += bestWordScore;
  }

  return matchedScore;
}

export function getIstDateIso(offsetDays = 0): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const baseDate = new Date();
  if (offsetDays !== 0) {
    baseDate.setTime(baseDate.getTime() + offsetDays * 86400000);
  }
  return formatter.format(baseDate);
}

export function getTodayIso(): string {
  return getIstDateIso(0);
}

export function isValidIndianMobile(value: string): boolean {
  const clean = value.replace(/[^0-9]/g, '');
  return /^[6-9]\d{9}$/.test(clean);
}

export function cleanMobileDigits(value: string): string {
  return value.replace(/[^0-9]/g, '').slice(0, 10);
}

export function isOfferExpired(product: Pick<Product, 'offer_expiry_date'>): boolean {
  if (!product.offer_expiry_date) return false;
  return product.offer_expiry_date < getTodayIso();
}

export function isOfferScheduled(product: Pick<Product, 'offer_start_date'>): boolean {
  if (!product.offer_start_date) return false;
  return product.offer_start_date > getTodayIso();
}

export function isVariantActiveAndValid(variant: ProductVariant): boolean {
  return Boolean(variant.is_active);
}

export function getActiveVariants(product: Product): ProductVariant[] {
  if (!product.has_variants || !product.variants) return [];
  return product.variants.filter((v) => isVariantActiveAndValid(v));
}

export function getDefaultVariant(product: Product): ProductVariant | null {
  const active = getActiveVariants(product);
  if (active.length === 0) return null;
  return active.find((v) => v.stock_quantity > 0) || active[0];
}

export interface EffectivePricing {
  mrp: number;
  offerPrice: number;
  sellingPrice: number;
  isOfferActive: boolean;
  offerStatus: 'none' | 'upcoming' | 'active' | 'expired' | 'disabled';
  discountPercentage: number;
}

export function getEffectiveProductPricing(
  product: Pick<
    Product,
    'original_price' | 'offer_price' | 'offer_start_date' | 'offer_expiry_date' | 'offer_enabled'
  >,
  variant?: Pick<
    ProductVariant,
    'mrp_price' | 'offer_price' | 'offer_start_date' | 'offer_expiry_date' | 'offer_enabled'
  > | null
): EffectivePricing {
  const mrp = Number(variant ? variant.mrp_price : product.original_price) || 0;
  const rawOffer = Number(variant ? variant.offer_price : product.offer_price) || 0;
  const offerEnabled = variant
    ? variant.offer_enabled !== false
    : product.offer_enabled !== false;
  const startDate = String(
    (variant ? variant.offer_start_date : product.offer_start_date) || ''
  ).trim();
  const expiryDate = String(
    (variant ? variant.offer_expiry_date : product.offer_expiry_date) || ''
  ).trim();
  const today = getTodayIso();

  if (!(mrp > 0)) {
    return {
      mrp: 0,
      offerPrice: 0,
      sellingPrice: 0,
      isOfferActive: false,
      offerStatus: 'none',
      discountPercentage: 0,
    };
  }

  if (!(rawOffer > 0) || !(rawOffer < mrp)) {
    return {
      mrp,
      offerPrice: mrp,
      sellingPrice: mrp,
      isOfferActive: false,
      offerStatus: 'none',
      discountPercentage: 0,
    };
  }

  if (!offerEnabled) {
    return {
      mrp,
      offerPrice: rawOffer,
      sellingPrice: mrp,
      isOfferActive: false,
      offerStatus: 'disabled',
      discountPercentage: 0,
    };
  }

  if (startDate && today < startDate) {
    return {
      mrp,
      offerPrice: rawOffer,
      sellingPrice: mrp,
      isOfferActive: false,
      offerStatus: 'upcoming',
      discountPercentage: 0,
    };
  }

  if (expiryDate && today > expiryDate) {
    return {
      mrp,
      offerPrice: rawOffer,
      sellingPrice: mrp,
      isOfferActive: false,
      offerStatus: 'expired',
      discountPercentage: 0,
    };
  }

  return {
    mrp,
    offerPrice: rawOffer,
    sellingPrice: rawOffer,
    isOfferActive: true,
    offerStatus: 'active',
    discountPercentage: Math.max(1, Math.round(((mrp - rawOffer) / mrp) * 100)),
  };
}

export function hasActiveProductOffer(product: Product): boolean {
  if (!product.is_published) return false;
  if (product.has_variants) {
    const activeVars = getActiveVariants(product);
    if (activeVars.length > 0) {
      return activeVars.some((v) => getEffectiveProductPricing(product, v).isOfferActive);
    }
  }
  return getEffectiveProductPricing(product).isOfferActive;
}

export function isOfferCurrentlyActive(product: Product): boolean {
  return hasActiveProductOffer(product);
}

export function isProductAvailableForSale(product: Product): boolean {
  if (!product.is_published) return false;
  if (product.has_variants) {
    const active = getActiveVariants(product);
    return active.some((v) => v.stock_quantity > 0);
  }
  return product.stock_quantity > 0;
}

export function getTotalAvailableStock(product: Product): number {
  if (product.has_variants && product.variants) {
    return getActiveVariants(product).reduce((sum, v) => sum + v.stock_quantity, 0);
  }
  return product.stock_quantity;
}

export function getCountdownString(expiryDate: string): string | null {
  if (!expiryDate) return null;
  const target = new Date(`${expiryDate}T23:59:59+05:30`).getTime();
  const diff = target - Date.now();
  if (diff <= 0) return null;
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  const secs = Math.floor((diff % 60000) / 1000);
  return `${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export function daysUntilDate(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const today = new Date(`${getTodayIso()}T00:00:00Z`).getTime();
  const target = new Date(`${dateStr}T00:00:00Z`).getTime();
  if (Number.isNaN(target)) return null;
  return Math.round((target - today) / 86400000);
}

export function formatDateShort(dateStr: string, lang = 'en'): string {
  if (!dateStr) return '—';
  const parsed = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(parsed.getTime())) return dateStr;
  const locale = lang === 'ta' ? 'ta-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
  return parsed.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateFriendly(dateStr: string, lang = 'en'): string {
  if (!dateStr) return '—';
  const today = getIstDateIso(0);
  const tomorrow = getIstDateIso(1);
  const parsed = new Date(dateStr + 'T00:00:00');
  const locale = lang === 'ta' ? 'ta-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
  const dayLabel = parsed.toLocaleDateString(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const todayLabel = lang === 'ta' ? 'இன்று' : lang === 'hi' ? 'आज' : 'Today';
  const tomorrowLabel = lang === 'ta' ? 'நாளை' : lang === 'hi' ? 'कल' : 'Tomorrow';
  if (dateStr === today) return `${todayLabel} (${dayLabel})`;
  if (dateStr === tomorrow) return `${tomorrowLabel} (${dayLabel})`;
  return dayLabel;
}

export function buildWhatsAppUrl(
  whatsappNumber: string,
  productName?: string,
  offerPrice?: number,
  lang: string = 'en'
): string {
  const cleanNumber = (whatsappNumber || '919944118433').replace(/[^0-9]/g, '');
  let message = '';
  if (productName) {
    if (lang === 'ta') {
      message = `வணக்கம் POONTHALIR SUPERMART, ${productName}${offerPrice ? ` (சலுகை விலை: ₹${offerPrice})` : ''} பற்றி மேலும் விவரம் தேவை.`;
    } else if (lang === 'hi') {
      message = `नमस्ते POONTHALIR SUPERMART, मुझे ${productName}${offerPrice ? ` (ऑफ़र मूल्य: ₹${offerPrice})` : ''} के बारे में अधिक जानकारी चाहिए।`;
    } else {
      message = `Hello Poonthalir Supermart, I am interested in ${productName}${offerPrice ? ` (Offer Price: ₹${offerPrice})` : ''}. Please share more details about this offer.`;
    }
  } else {
    if (lang === 'ta') {
      message = `வணக்கம் POONTHALIR SUPERMART, கடை பிக்கப் சலுகைகள் குறித்து விவரம் தேவை.`;
    } else if (lang === 'hi') {
      message = `नमस्ते POONTHALIR SUPERMART, मुझे स्टोर पिकअप ऑफ़र के बारे में जानकारी चाहिए।`;
    } else {
      message = `Hello Poonthalir Supermart, I would like to enquire about store pickup offers.`;
    }
  }
  return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(message)}`;
}

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function toCsvString(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
}

export function parseCsvObjects(csvText: string): Record<string, string>[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const parseLine = (line: string) => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = parseLine(lines[0]).map((h) => h.trim());
  return lines.slice(1).map((l) => {
    const vals = parseLine(l);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? '';
    });
    return obj;
  });
}

export const DEAL_TAG_LABELS: Record<DealTag, string> = {
  todays_special: "Today's Special",
  best_deal: 'Best Deal',
  limited_time: 'Limited Time',
  super_saver: 'Super Saver',
  monthly_offer: 'Monthly Offer',
};

export const PRESET_UNITS = ['KG', 'G', 'L', 'ML', 'PACKET', 'PIECE', 'BOX', 'DOZEN'] as const;

export const VARIANT_QUICK_PRESETS: { label: string; weight_value: string; weight_unit: string }[] = [
  { label: '1 KG', weight_value: '1', weight_unit: 'KG' },
  { label: '500 G', weight_value: '500', weight_unit: 'G' },
  { label: '250 G', weight_value: '250', weight_unit: 'G' },
  { label: '100 G', weight_value: '100', weight_unit: 'G' },
  { label: '1 L', weight_value: '1', weight_unit: 'L' },
  { label: '500 ML', weight_value: '500', weight_unit: 'ML' },
  { label: '250 ML', weight_value: '250', weight_unit: 'ML' },
  { label: '1 PACKET', weight_value: '1', weight_unit: 'PACKET' },
  { label: '1 PIECE', weight_value: '1', weight_unit: 'PIECE' },
  { label: '1 BOX', weight_value: '1', weight_unit: 'BOX' },
  { label: '1 DOZEN', weight_value: '1', weight_unit: 'DOZEN' },
];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  new_order: 'New Order',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready_for_pickup: 'Ready for Pickup',
  collected: 'Collected',
  cancelled: 'Cancelled',
};

export const ORDER_STATUS_FLOW: OrderStatus[] = [
  'new_order',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'collected',
];

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending_payment: 'Pending Payment',
  paid_at_store: 'Paid at Store',
  paid_upi: 'Paid via UPI',
  paid_cashfree: 'Paid via Cashfree',
  paid_payu: 'Paid via PayU',
  refunded: 'Refunded',
};
