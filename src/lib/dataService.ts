import { isSupabaseConfigured, supabase } from './supabase';
import type {
  AdminDashboardPayload,
  AdminUser,
  AppLanguage,
  Category,
  CreateOrderRequest,
  CreateOrderResponse,
  CustomerFeedback,
  CustomerHubPayload,
  CustomerOrder,
  LoyaltyAccount,
  MonthlyCampaign,
  NotificationEvent,
  OrderStatus,
  PaymentStatus,
  PickupSlot,
  PickupSlotAvailability,
  Product,
  ProductReview,
  ProductVariant,
  Promotion,
  PromotionEvalResponse,
  StorefrontPayload,
  StoreHoliday,
  StoreSettings,
  Supplier,
  WhatsAppAdminOverview,
  WhatsAppNotificationLog,
  WhatsAppNotificationSettings,
  WhatsAppSenderProfile,
  WhatsAppTemplateRecord,
} from '../types';

const AUTH_SESSION_KEY = 'poonthalir_local_admin_token';
const CUSTOMER_SESSION_KEY = 'poonthalir_customer_token';
const PAYMENT_TOKEN_PREFIX = 'poonthalir_upi_token_';
const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, '') || '';

export const DEFAULT_SETTINGS: StoreSettings = {
  id: 1,
  store_name: 'POONTHALIR SUPERMART',
  legal_name: null,
  gstin: null,
  tagline: 'More Savings. More Happiness. Every Month.',
  logo_url: null,
  phone: '+91 9944118433',
  whatsapp_number: '919944118433',
  email: 'care@poonthalirsupermarket.com',
  address: 'Near India 1 ATM, Thandicombu, Dindigul, Tamil Nadu',
  maps_url: 'https://maps.google.com/?q=Near+India+1+ATM+Thandicombu+Dindigul',
  opening_hours: 'Mon – Sun: 7:30 AM – 10:00 PM',
  instagram_url: 'https://instagram.com/poonthalirsupermarket',
  facebook_url: 'https://facebook.com/poonthalirsupermarket',
  advance_booking_days: 7,
  pickup_instructions:
    'Collect your packed order from our Store Pickup Express Counter using your Order ID during your selected pickup slot.',
  timezone: 'Asia/Kolkata',
  minimum_order_value: 0,
  whatsapp_notifications_enabled: true,
  whatsapp_template_en: 'poonthalir_order_update_en',
  whatsapp_template_ta: 'poonthalir_order_update_ta',
  whatsapp_template_hi: 'poonthalir_order_update_hi',
  loyalty_enabled: true,
  loyalty_points_per_100: 5,
  loyalty_point_value_inr: 1,
  loyalty_max_redeem_percent: 25,
  loyalty_min_redeem_points: 20,
  referral_bonus_points: 50,
  birthday_coupon_discount: 10,
};

function getLocalToken(): string | null {
  try {
    return window.sessionStorage.getItem(AUTH_SESSION_KEY);
  } catch {
    return null;
  }
}

function setLocalToken(token: string | null) {
  try {
    if (token) window.sessionStorage.setItem(AUTH_SESSION_KEY, token);
    else window.sessionStorage.removeItem(AUTH_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getCustomerToken(): string | null {
  try {
    return window.sessionStorage.getItem(CUSTOMER_SESSION_KEY);
  } catch {
    return null;
  }
}

export function setCustomerToken(token: string | null) {
  try {
    if (token) window.sessionStorage.setItem(CUSTOMER_SESSION_KEY, token);
    else window.sessionStorage.removeItem(CUSTOMER_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

async function apiRequest<T>(path: string, options: RequestInit = {}, useCustomerAuth = false): Promise<T> {
  const token = useCustomerAuth ? getCustomerToken() : getLocalToken();
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const targetUrl = path.startsWith('http') ? path : `${API_BASE}${path}`;
  const response = await fetch(targetUrl, { ...options, credentials: 'include', headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data as T;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

function mapSupabaseProduct(row: Record<string, unknown>): Product {
  const cat = row.categories as {
    name?: string;
    name_ta?: string | null;
    name_hi?: string | null;
    slug?: string;
  } | null;
  const rawVariants = (row.product_variants as ProductVariant[] | null) || [];
  const variants = [...rawVariants].sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
  return {
    ...(row as unknown as Product),
    category_name: cat?.name ?? null,
    category_name_ta: cat?.name_ta ?? null,
    category_name_hi: cat?.name_hi ?? null,
    category_slug: cat?.slug ?? null,
    variants,
  };
}

// ============================================================================
// PUBLIC STOREFRONT & PROMOTION / LOYALTY EVALUATION
// ============================================================================
let inFlightStorefrontRequest: Promise<StorefrontPayload> | null = null;

function isTransientColdStartError(status?: number, err?: unknown): boolean {
  if (typeof status === 'number') {
    return status === 429 || status === 502 || status === 503 || status === 504;
  }
  if (err && typeof err === 'object') {
    const name = (err as { name?: string }).name || '';
    if (name === 'AbortError' || name === 'TimeoutError' || name === 'TypeError') return true;
  }
  return true;
}

function backoffWithJitterMs(attemptIndex: number): number {
  const base = Math.min(4000, 750 * Math.pow(2, attemptIndex));
  const jitter = base * (Math.random() * 0.4 - 0.2);
  return Math.max(400, Math.round(base + jitter));
}

export async function fetchStorefrontData(options?: { maxAttempts?: number; timeoutMs?: number }): Promise<StorefrontPayload> {
  if (inFlightStorefrontRequest) {
    return inFlightStorefrontRequest;
  }

  const runFetch = async (): Promise<StorefrontPayload> => {
    if (isSupabaseConfigured && supabase) {
      const [settingsRes, categoriesRes, campaignRes, productsRes, promoRes, holidaysRes] = await Promise.all([
        supabase.from('store_settings').select('*').eq('id', 1).maybeSingle(),
        supabase.from('categories').select('*').eq('is_active', true).order('display_order', { ascending: true }).order('name', { ascending: true }),
        supabase.from('monthly_campaigns').select('*').eq('is_active', true).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('products').select('*, categories(name, name_ta, name_hi, slug), product_variants(*)').eq('is_published', true).order('name', { ascending: true }),
        supabase.from('promotions').select('*').eq('is_active', true).is('target_mobile', null),
        supabase.from('store_holidays').select('*').order('holiday_date', { ascending: true }),
      ]);

      if (settingsRes.error) throw settingsRes.error;
      if (categoriesRes.error) throw categoriesRes.error;
      if (campaignRes.error) throw campaignRes.error;
      if (productsRes.error) throw productsRes.error;
      if (holidaysRes.error) throw holidaysRes.error;

      const products = (productsRes.data || []).map((row) => mapSupabaseProduct(row as Record<string, unknown>));
      return {
        settings: { ...DEFAULT_SETTINGS, ...(settingsRes.data as Partial<StoreSettings>) },
        categories: (categoriesRes.data as Category[]) || [],
        activeCampaign: (campaignRes.data as MonthlyCampaign) || null,
        products,
        promotions: (promoRes.data as Promotion[]) || [],
        holidays: (holidaysRes.data as StoreHoliday[]) || [],
        mode: 'supabase',
      };
    }

    const maxAttempts = Math.max(1, Math.min(5, options?.maxAttempts ?? 4));
    const timeoutMs = Math.max(3000, options?.timeoutMs ?? 15000);
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), timeoutMs);
      try {
        const targetUrl = `${API_BASE}/api/storefront`;
        const response = await fetch(targetUrl, {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          signal: controller.signal,
        });
        window.clearTimeout(timer);

        const data = (await response.json().catch(() => ({}))) as Omit<StorefrontPayload, 'mode'> & { error?: string };
        if (!response.ok) {
          const errMsg = data?.error || `Storefront unavailable (${response.status})`;
          lastError = new Error(errMsg);
          if (attempt < maxAttempts - 1 && isTransientColdStartError(response.status)) {
            await new Promise((r) => window.setTimeout(r, backoffWithJitterMs(attempt)));
            continue;
          }
          throw lastError;
        }

        return { ...data, mode: 'local-api' };
      } catch (err) {
        window.clearTimeout(timer);
        lastError = err instanceof Error ? err : new Error('Unable to reach server.');
        if (attempt < maxAttempts - 1 && isTransientColdStartError(undefined, err)) {
          await new Promise((r) => window.setTimeout(r, backoffWithJitterMs(attempt)));
          continue;
        }
        throw lastError;
      }
    }

    throw lastError || new Error('Unable to load store catalog.');
  };

  inFlightStorefrontRequest = runFetch().finally(() => {
    inFlightStorefrontRequest = null;
  });
  return inFlightStorefrontRequest;
}

export async function evaluatePromotionsAndLoyalty(payload: {
  items: { product_id: string; variant_id?: string | null; quantity: number }[];
  coupon_code?: string;
  customer_mobile?: string;
  loyalty_points_to_redeem?: number;
}): Promise<PromotionEvalResponse> {
  return apiRequest<PromotionEvalResponse>('/api/promotions/evaluate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchPickupSlotAvailability(
  date: string
): Promise<{ date: string; is_holiday: boolean; holiday_reason: string | null; slots: PickupSlotAvailability[] }> {
  if (isSupabaseConfigured && supabase) {
    const [slotsRes, holidayRes] = await Promise.all([
      supabase.rpc('get_pickup_slot_availability', { p_date: date }),
      supabase.from('store_holidays').select('*').eq('holiday_date', date).eq('is_closed', true).maybeSingle(),
    ]);
    if (slotsRes.error) throw new Error(slotsRes.error.message);
    return {
      date,
      is_holiday: Boolean(holidayRes.data),
      holiday_reason: (holidayRes.data as StoreHoliday | null)?.reason || null,
      slots: (slotsRes.data as PickupSlotAvailability[]) || [],
    };
  }
  return apiRequest(`/api/pickup-slots?date=${encodeURIComponent(date)}`);
}

export async function createPickupOrder(payload: CreateOrderRequest): Promise<CreateOrderResponse> {
  if (isSupabaseConfigured && supabase) {
    if (payload.payment_method && payload.payment_method !== 'pay_at_store') {
      throw new Error('Online payments are unavailable in Supabase mode. Please select Pay at Store.');
    }
    const { data, error } = await supabase.rpc('create_pickup_order', {
      p_customer_name: payload.customer_name,
      p_customer_mobile: payload.customer_mobile,
      p_order_notes: payload.order_notes || '',
      p_pickup_date: payload.pickup_date,
      p_pickup_slot_id: payload.pickup_slot_id,
      p_items: payload.items,
      p_preferred_language: payload.preferred_language || 'en',
      p_whatsapp_consent: payload.whatsapp_consent ?? true,
    });
    if (error) throw new Error(error.message);
    return data as CreateOrderResponse;
  }
  const res = await apiRequest<CreateOrderResponse>('/api/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (res.customer_token) {
    setCustomerToken(res.customer_token);
  }
  if (res.payment_token && res.order_number) {
    setPaymentToken(res.order_number, res.payment_token);
  }
  return res;
}

export function getPaymentToken(orderNumber: string): string | null {
  try {
    return window.sessionStorage.getItem(`${PAYMENT_TOKEN_PREFIX}${orderNumber.toUpperCase()}`);
  } catch {
    return null;
  }
}

export function setPaymentToken(orderNumber: string, token: string | null) {
  try {
    const key = `${PAYMENT_TOKEN_PREFIX}${orderNumber.toUpperCase()}`;
    if (token) window.sessionStorage.setItem(key, token);
    else window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

function buildPaymentAuthHeaders(orderNumber: string): Record<string, string> {
  const payTok = getPaymentToken(orderNumber);
  if (payTok) return { Authorization: `Bearer ${payTok}` };
  return {};
}

export async function createPayuOrder(
  orderNumber: string,
  options?: { retry?: boolean; customerEmail?: string }
): Promise<{
  payment: import('../types').PayuPaymentRecord;
  checkout_url: string;
  form_params: Record<string, string>;
  payu_mode: 'test' | 'production';
}> {
  return apiRequest(
    '/api/payu/create-order',
    {
      method: 'POST',
      headers: buildPaymentAuthHeaders(orderNumber),
      body: JSON.stringify({
        order_number: orderNumber,
        retry: Boolean(options?.retry),
        ...(options?.customerEmail ? { customer_email: options.customerEmail } : {}),
      }),
    },
    !getPaymentToken(orderNumber)
  );
}

export async function verifyPayuOrder(orderNumber: string): Promise<{
  settled: boolean;
  late_after_expiry?: boolean;
  can_retry?: boolean;
  payment: import('../types').PayuPaymentRecord;
  order_payment_status: string;
  order_status?: string;
  order_total: number;
}> {
  return apiRequest(
    `/api/payu/verify/${encodeURIComponent(orderNumber)}`,
    {
      method: 'GET',
      headers: buildPaymentAuthHeaders(orderNumber),
    },
    !getPaymentToken(orderNumber)
  );
}

export async function verifyCashfreeOrder(orderNumber: string): Promise<{
  settled: boolean;
  historical?: boolean;
  payment: import('../types').CashfreePaymentRecord;
  order_payment_status: string;
  order_total: number;
}> {
  return apiRequest(
    `/api/cashfree/verify/${encodeURIComponent(orderNumber)}`,
    {
      method: 'GET',
      headers: buildPaymentAuthHeaders(orderNumber),
    },
    !getPaymentToken(orderNumber)
  );
}

export async function trackGuestOrder(orderNumber: string, customerMobile: string): Promise<CustomerOrder> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.rpc('track_guest_order', {
      p_order_number: orderNumber.trim().toUpperCase(),
      p_mobile: customerMobile,
    });
    if (error) throw new Error(error.message);
    return data as CustomerOrder;
  }
  const res = await apiRequest<{ order: CustomerOrder; customer_token?: string }>('/api/orders/track', {
    method: 'POST',
    body: JSON.stringify({ order_number: orderNumber, customer_mobile: customerMobile }),
  });
  if (res.customer_token) {
    setCustomerToken(res.customer_token);
  }
  return res.order;
}

export async function fetchCustomerHub(credentials?: {
  order_number: string;
  customer_mobile: string;
}): Promise<CustomerHubPayload> {
  const res = await apiRequest<{ hub: CustomerHubPayload; customer_token?: string }>(
    '/api/customer/hub',
    {
      method: 'POST',
      body: JSON.stringify(credentials || {}),
    },
    true
  );
  if (res.customer_token) {
    setCustomerToken(res.customer_token);
  }
  return res.hub;
}

export async function requestOrderCancellation(payload: {
  order_number: string;
  customer_mobile: string;
  reason: string;
}): Promise<CustomerOrder> {
  const res = await apiRequest<{ order: CustomerOrder }>('/api/customer/cancel-request', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.order;
}

export async function updateCustomerBirthday(birthday_mmdd: string): Promise<LoyaltyAccount> {
  const res = await apiRequest<{ loyalty: LoyaltyAccount }>(
    '/api/customer/loyalty/profile',
    {
      method: 'POST',
      body: JSON.stringify({ birthday_mmdd }),
    },
    true
  );
  return res.loyalty;
}

export async function fetchProductReviews(productId: string): Promise<ProductReview[]> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase
      .from('product_reviews')
      .select('id, product_id, customer_name, rating, review_text, is_verified_purchase, is_approved, created_at')
      .eq('product_id', productId)
      .eq('is_approved', true)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as ProductReview[]) || [];
  }
  const res = await apiRequest<{ reviews: ProductReview[] }>(`/api/products/${productId}/reviews`);
  return res.reviews;
}

export async function submitProductReview(payload: {
  product_id: string;
  order_number: string;
  customer_mobile: string;
  rating: number;
  review_text: string;
}): Promise<ProductReview> {
  const res = await apiRequest<{ review: ProductReview }>('/api/customer/reviews', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.review;
}

export async function subscribeStockAlert(payload: {
  product_id: string;
  variant_id?: string | null;
  customer_mobile: string;
  preferred_language: AppLanguage;
  alert_type: 'low_stock' | 'back_in_stock';
}): Promise<{ alert_id: string; already_subscribed: boolean }> {
  return apiRequest('/api/stock-alerts', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitCustomerFeedback(payload: {
  customer_name: string;
  customer_mobile: string;
  order_number?: string;
  feedback_type: 'feedback' | 'complaint' | 'suggestion';
  message: string;
}): Promise<{ id: string; status: string }> {
  return apiRequest('/api/customer/feedback', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ============================================================================
// ADMIN AUTHENTICATION
// ============================================================================
export async function loginAdmin(email: string, password: string): Promise<AdminUser> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) throw new Error(error?.message || 'Invalid credentials');
    const { data: adminRow, error: adminErr } = await supabase
      .from('admin_users')
      .select('*')
      .eq('id', data.user.id)
      .maybeSingle();
    if (adminErr || !adminRow || !adminRow.is_active) {
      await supabase.auth.signOut();
      throw new Error('Access denied. This user is not an active Poonthalir administrator.');
    }
    return adminRow as AdminUser;
  }

  const res = await apiRequest<{ token: string; admin: AdminUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setLocalToken(res.token);
  return res.admin;
}

export async function getCurrentAdminSession(): Promise<AdminUser | null> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase.auth.getSession();
    if (!data.session?.user) return null;
    const { data: adminRow } = await supabase
      .from('admin_users')
      .select('*')
      .eq('id', data.session.user.id)
      .eq('is_active', true)
      .maybeSingle();
    return (adminRow as AdminUser) || null;
  }
  if (!getLocalToken()) return null;
  try {
    const res = await apiRequest<{ admin: AdminUser }>('/api/auth/session');
    return res.admin;
  } catch {
    setLocalToken(null);
    return null;
  }
}

export async function logoutAdmin(): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    await supabase.auth.signOut();
    return;
  }
  setLocalToken(null);
  try {
    await apiRequest('/api/auth/logout', { method: 'POST' });
  } catch {
    // Ignore logout network error
  }
}

// ============================================================================
// ADMIN DASHBOARD & OPERATIONS
// ============================================================================
export async function fetchAdminDashboard(): Promise<AdminDashboardPayload> {
  const data = await apiRequest<Omit<AdminDashboardPayload, 'mode'>>('/api/admin/dashboard');
  return { ...data, mode: isSupabaseConfigured ? 'supabase' : 'local-api' };
}

export async function uploadMediaImage(file: File, folder: 'products' | 'campaigns' | 'branding'): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose a valid image file (PNG, JPG, WEBP).');
  if (file.size > 5 * 1024 * 1024) throw new Error('Image size must be 5MB or smaller.');
  if (isSupabaseConfigured && supabase) {
    const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
    const filePath = `${folder}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from('poonthalir-media').upload(filePath, file, { cacheControl: '3600', upsert: false });
    if (error) throw new Error(error.message);
    return supabase.storage.from('poonthalir-media').getPublicUrl(filePath).data.publicUrl;
  }
  const dataUrl = await fileToDataUrl(file);
  const res = await apiRequest<{ url: string }>('/api/admin/upload', {
    method: 'POST',
    body: JSON.stringify({ filename: file.name, contentType: file.type, folder, dataUrl }),
  });
  return res.url;
}

export interface CustomerAuthUser {
  id: string;
  name: string;
  email: string;
  mobile?: string | null;
  role?: string;
}

export async function registerCustomerAccount(input: {
  name: string;
  email: string;
  password: string;
  mobile?: string;
}): Promise<{ user: CustomerAuthUser }> {
  return apiRequest<{ user: CustomerAuthUser }>('/api/customer/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function loginCustomerAccount(email: string, password: string): Promise<{ user: CustomerAuthUser }> {
  return apiRequest<{ user: CustomerAuthUser }>('/api/customer/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function getCustomerAuthSession(): Promise<CustomerAuthUser | null> {
  try {
    const res = await apiRequest<{ user: CustomerAuthUser | null }>('/api/customer/auth/session');
    return res.user || null;
  } catch {
    return null;
  }
}

export async function logoutCustomerAccount(): Promise<void> {
  await apiRequest('/api/customer/auth/logout', { method: 'POST' });
}

export type VariantDraftInput = {
  id?: string;
  variant_name: string;
  weight_value: string;
  weight_unit: string;
  mrp_price: number;
  offer_price: number;
  cost_price?: number | null;
  stock_quantity: number;
  low_stock_threshold?: number;
  sku?: string | null;
  barcode?: string | null;
  expiry_date?: string | null;
  image_url?: string | null;
  offer_start_date?: string | null;
  offer_expiry_date?: string | null;
  offer_enabled?: boolean;
  is_active: boolean;
  display_order: number;
};

export type ProductInput = Omit<
  Product,
  | 'id'
  | 'discount_percentage'
  | 'created_at'
  | 'updated_at'
  | 'category_name'
  | 'category_name_ta'
  | 'category_name_hi'
  | 'category_slug'
  | 'variants'
  | 'rating_avg'
  | 'rating_count'
  | 'sales_count'
> & {
  variants?: VariantDraftInput[];
};

export async function createProduct(input: ProductInput): Promise<Product> {
  const res = await apiRequest<{ product: Product }>('/api/admin/products', { method: 'POST', body: JSON.stringify(input) });
  return res.product;
}

export async function updateProduct(id: string, input: ProductInput): Promise<Product> {
  const res = await apiRequest<{ product: Product }>(`/api/admin/products/${id}`, { method: 'PUT', body: JSON.stringify(input) });
  return res.product;
}

export async function translateProductName(input: {
  name: string;
  brand?: string;
}): Promise<{ name_ta: string; name_hi: string; provider: string; preserved_tokens?: string[] }> {
  return apiRequest('/api/admin/products/translate-name', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function deleteProduct(id: string): Promise<void> {
  await apiRequest(`/api/admin/products/${id}`, { method: 'DELETE' });
}

export async function bulkUpdateProducts(
  updates: { product_id?: string; variant_id?: string; offer_price?: number; stock_quantity?: number }[]
): Promise<{ count: number }> {
  return apiRequest('/api/admin/products/bulk-update', { method: 'POST', body: JSON.stringify({ updates }) });
}

export async function bulkImportProductsCsv(rows: Record<string, string>[]): Promise<{ created: number; updated: number }> {
  return apiRequest('/api/admin/products/bulk-import', { method: 'POST', body: JSON.stringify({ rows }) });
}

export interface SimpleBulkImportRowPayload {
  rowNumber: number;
  image_filename: string;
  product_name: string;
  mrp: number;
  offer_price: number | string;
  image_data_url: string;
}

export interface SimpleBulkImportFailedRow {
  rowNumber: number;
  image_filename: string;
  product_name: string;
  mrp: string | number;
  offer_price: string | number;
  error: string;
}

export interface SimpleBulkImportResponse {
  ok: boolean;
  succeeded: {
    rowNumber: number;
    id: string;
    product_name: string;
    image_url: string;
    mrp: number;
    offer_price: number;
    discount_percentage: number;
  }[];
  failed: SimpleBulkImportFailedRow[];
}

export async function simpleBulkImportProducts(rows: SimpleBulkImportRowPayload[]): Promise<SimpleBulkImportResponse> {
  return apiRequest('/api/admin/products/simple-bulk-import', {
    method: 'POST',
    body: JSON.stringify({ rows }),
  });
}

export interface ExcelBulkImportFailedRow {
  rowNumber: number;
  product_name: string;
  brand: string;
  category: string;
  pack_size: string;
  unit: string;
  image_filename: string;
  error: string;
}

export interface ExcelBulkImportResponse {
  ok: boolean;
  succeeded: {
    id: string;
    name: string;
    brand: string;
    variants_count: number;
    has_variants: boolean;
    image_url: string;
  }[];
  failed: ExcelBulkImportFailedRow[];
}

export async function excelBulkImportProducts(groups: unknown[]): Promise<ExcelBulkImportResponse> {
  return apiRequest('/api/admin/products/excel-bulk-import', {
    method: 'POST',
    body: JSON.stringify({ groups }),
  });
}

export async function createSupplier(input: Omit<Supplier, 'id' | 'is_active' | 'created_at' | 'updated_at'>): Promise<Supplier> {
  const res = await apiRequest<{ supplier: Supplier }>('/api/admin/suppliers', { method: 'POST', body: JSON.stringify(input) });
  return res.supplier;
}

export async function deleteSupplier(id: string): Promise<void> {
  await apiRequest(`/api/admin/suppliers/${id}`, { method: 'DELETE' });
}

export async function createPurchaseEntry(input: {
  supplier_id?: string | null;
  product_id: string;
  variant_id?: string | null;
  quantity: number;
  unit_cost: number;
  invoice_no?: string;
  expiry_date?: string;
  notes?: string;
}): Promise<void> {
  await apiRequest('/api/admin/purchases', { method: 'POST', body: JSON.stringify(input) });
}

export async function adjustProductStock(input: {
  product_id: string;
  variant_id?: string | null;
  quantity_delta: number;
  reason: string;
}): Promise<void> {
  await apiRequest('/api/admin/stock-adjust', { method: 'POST', body: JSON.stringify(input) });
}

export type PromotionInput = Omit<Promotion, 'id' | 'usage_count' | 'created_at' | 'updated_at'>;

export async function createPromotion(input: PromotionInput): Promise<Promotion> {
  const res = await apiRequest<{ promotion: Promotion }>('/api/admin/promotions', { method: 'POST', body: JSON.stringify(input) });
  return res.promotion;
}

export async function updatePromotion(id: string, input: PromotionInput): Promise<Promotion> {
  const res = await apiRequest<{ promotion: Promotion }>(`/api/admin/promotions/${id}`, { method: 'PUT', body: JSON.stringify(input) });
  return res.promotion;
}

export async function deletePromotion(id: string): Promise<void> {
  await apiRequest(`/api/admin/promotions/${id}`, { method: 'DELETE' });
}

export async function updateAdminOrder(
  id: string,
  updates: {
    order_status?: OrderStatus;
    payment_status?: PaymentStatus;
    cancel_reason?: string;
    admin_notes?: string;
    refund_amount?: number;
    refund_notes?: string;
  }
): Promise<CustomerOrder> {
  const res = await apiRequest<{ order: CustomerOrder }>(`/api/admin/orders/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
  return res.order;
}

export async function retryOrderWhatsAppNotification(
  orderId: string,
  eventType: NotificationEvent
): Promise<WhatsAppNotificationLog> {
  const res = await apiRequest<{ notification: WhatsAppNotificationLog }>(`/api/admin/orders/${orderId}/notify`, {
    method: 'POST',
    body: JSON.stringify({ event_type: eventType }),
  });
  return res.notification;
}

export async function sendWhatsAppBroadcast(payload: {
  event_type: 'back_in_stock' | 'special_offer';
  product_id?: string;
  language: AppLanguage;
  message: string;
}): Promise<{ sent_count: number; logs: WhatsAppNotificationLog[] }> {
  return apiRequest('/api/admin/notifications/broadcast', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getWhatsAppAdminOverview(filters?: {
  status?: string;
  event_type?: string;
  language?: string;
  search?: string;
}): Promise<WhatsAppAdminOverview> {
  const qs = new URLSearchParams();
  if (filters?.status && filters.status !== 'all') qs.set('status', filters.status);
  if (filters?.event_type && filters.event_type !== 'all') qs.set('event_type', filters.event_type);
  if (filters?.language && filters.language !== 'all') qs.set('language', filters.language);
  if (filters?.search) qs.set('search', filters.search);
  const query = qs.toString();
  return apiRequest<WhatsAppAdminOverview>(`/api/admin/whatsapp/overview${query ? `?${query}` : ''}`);
}

export async function testWhatsAppConnection(senderId?: string): Promise<{
  ok: boolean;
  connection_status: string;
  error?: string | null;
  verified_name?: string;
  display_phone_number?: string;
  sender?: WhatsAppSenderProfile;
}> {
  return apiRequest('/api/admin/whatsapp/test-connection', {
    method: 'POST',
    body: JSON.stringify(senderId ? { sender_id: senderId } : {}),
  });
}

export async function createWhatsAppSender(payload: {
  display_name: string;
  phone_number: string;
  phone_number_id: string;
  waba_id?: string;
  api_version?: string;
  token_env_key?: string;
  is_active?: boolean;
  is_default?: boolean;
  is_enabled?: boolean;
  verification_status?: 'pending' | 'verified' | 'invalid';
}): Promise<WhatsAppSenderProfile> {
  const res = await apiRequest<{ sender: WhatsAppSenderProfile }>('/api/admin/whatsapp/senders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.sender;
}

export async function updateWhatsAppSender(
  id: string,
  payload: Partial<{
    display_name: string;
    waba_id: string;
    api_version: string;
    is_enabled: boolean;
    is_active: boolean;
    is_default: boolean;
    verification_status: 'pending' | 'verified' | 'invalid';
  }>
): Promise<WhatsAppSenderProfile> {
  const res = await apiRequest<{ sender: WhatsAppSenderProfile }>(`/api/admin/whatsapp/senders/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.sender;
}

export async function updateWhatsAppSettings(
  payload: Partial<WhatsAppNotificationSettings>
): Promise<WhatsAppNotificationSettings> {
  const res = await apiRequest<{ settings: WhatsAppNotificationSettings }>('/api/admin/whatsapp/settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return res.settings;
}

export async function updateWhatsAppTemplate(
  id: string,
  payload: Partial<Pick<WhatsAppTemplateRecord, 'meta_template_name' | 'body_template' | 'meta_status' | 'is_enabled'>>
): Promise<WhatsAppTemplateRecord> {
  const res = await apiRequest<{ template: WhatsAppTemplateRecord }>(`/api/admin/whatsapp/templates/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return res.template;
}

export async function previewWhatsAppTemplate(payload: {
  body_template: string;
  customer_name?: string;
  order_number?: string;
  order_total?: string;
  payment_status?: string;
  pickup_slot?: string;
  items_summary?: string;
  refund_amount?: string;
}): Promise<string> {
  const res = await apiRequest<{ preview: string }>('/api/admin/whatsapp/templates/preview', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.preview;
}

export async function retryWhatsAppNotificationById(id: string): Promise<WhatsAppNotificationLog> {
  const res = await apiRequest<{ notification: WhatsAppNotificationLog }>(
    `/api/admin/whatsapp/notifications/${id}/retry`,
    { method: 'POST' }
  );
  return res.notification;
}

export async function adjustLoyaltyPoints(payload: {
  account_id: string;
  points_delta: number;
  description: string;
}): Promise<void> {
  await apiRequest('/api/admin/loyalty/adjust', { method: 'POST', body: JSON.stringify(payload) });
}

export async function updateFeedbackStatus(
  id: string,
  updates: { status: CustomerFeedback['status']; admin_reply?: string }
): Promise<void> {
  await apiRequest(`/api/admin/feedback/${id}`, { method: 'PATCH', body: JSON.stringify(updates) });
}

export async function moderateProductReview(id: string, is_approved: boolean): Promise<void> {
  await apiRequest(`/api/admin/reviews/${id}`, { method: 'PATCH', body: JSON.stringify({ is_approved }) });
}

export async function deleteProductReview(id: string): Promise<void> {
  await apiRequest(`/api/admin/reviews/${id}`, { method: 'DELETE' });
}

export type PickupSlotInput = Omit<PickupSlot, 'id' | 'created_at' | 'updated_at'>;

export async function createPickupSlot(input: PickupSlotInput): Promise<PickupSlot> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('pickup_slots').insert(input).select('*').single();
    if (error) throw new Error(error.message);
    return data as PickupSlot;
  }
  const res = await apiRequest<{ slot: PickupSlot }>('/api/admin/pickup-slots', { method: 'POST', body: JSON.stringify(input) });
  return res.slot;
}
export async function updatePickupSlot(id: string, input: PickupSlotInput): Promise<PickupSlot> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('pickup_slots').update(input).eq('id', id).select('*').single();
    if (error) throw new Error(error.message);
    return data as PickupSlot;
  }
  const res = await apiRequest<{ slot: PickupSlot }>(`/api/admin/pickup-slots/${id}`, { method: 'PUT', body: JSON.stringify(input) });
  return res.slot;
}
export async function deletePickupSlot(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('pickup_slots').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  await apiRequest(`/api/admin/pickup-slots/${id}`, { method: 'DELETE' });
}
export async function createStoreHoliday(holiday_date: string, reason: string): Promise<StoreHoliday> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('store_holidays').insert({ holiday_date, reason, is_closed: true }).select('*').single();
    if (error) throw new Error(error.message);
    return data as StoreHoliday;
  }
  const res = await apiRequest<{ holiday: StoreHoliday }>('/api/admin/holidays', { method: 'POST', body: JSON.stringify({ holiday_date, reason }) });
  return res.holiday;
}
export async function deleteStoreHoliday(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('store_holidays').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  await apiRequest(`/api/admin/holidays/${id}`, { method: 'DELETE' });
}

export type CategoryInput = Omit<Category, 'id' | 'created_at' | 'updated_at'>;
export async function createCategory(input: CategoryInput): Promise<Category> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('categories').insert(input).select('*').single();
    if (error) throw new Error(error.message);
    return data as Category;
  }
  const res = await apiRequest<{ category: Category }>('/api/admin/categories', { method: 'POST', body: JSON.stringify(input) });
  return res.category;
}
export async function updateCategory(id: string, input: CategoryInput): Promise<Category> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('categories').update(input).eq('id', id).select('*').single();
    if (error) throw new Error(error.message);
    return data as Category;
  }
  const res = await apiRequest<{ category: Category }>(`/api/admin/categories/${id}`, { method: 'PUT', body: JSON.stringify(input) });
  return res.category;
}
export async function deleteCategory(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('categories').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  await apiRequest(`/api/admin/categories/${id}`, { method: 'DELETE' });
}

export type CampaignInput = Omit<MonthlyCampaign, 'id' | 'created_at' | 'updated_at'>;
export async function createCampaign(input: CampaignInput): Promise<MonthlyCampaign> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('monthly_campaigns').insert(input).select('*').single();
    if (error) throw new Error(error.message);
    return data as MonthlyCampaign;
  }
  const res = await apiRequest<{ campaign: MonthlyCampaign }>('/api/admin/campaigns', { method: 'POST', body: JSON.stringify(input) });
  return res.campaign;
}
export async function updateCampaign(id: string, input: CampaignInput): Promise<MonthlyCampaign> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('monthly_campaigns').update(input).eq('id', id).select('*').single();
    if (error) throw new Error(error.message);
    return data as MonthlyCampaign;
  }
  const res = await apiRequest<{ campaign: MonthlyCampaign }>(`/api/admin/campaigns/${id}`, { method: 'PUT', body: JSON.stringify(input) });
  return res.campaign;
}
export async function deleteCampaign(id: string): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    const { error } = await supabase.from('monthly_campaigns').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }
  await apiRequest(`/api/admin/campaigns/${id}`, { method: 'DELETE' });
}

export async function saveStoreSettings(input: Omit<StoreSettings, 'id' | 'updated_at'>): Promise<StoreSettings> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.from('store_settings').upsert({ id: 1, ...input }).select('*').single();
    if (error) throw new Error(error.message);
    return data as StoreSettings;
  }
  const res = await apiRequest<{ settings: StoreSettings }>('/api/admin/settings', { method: 'PUT', body: JSON.stringify(input) });
  return res.settings;
}
