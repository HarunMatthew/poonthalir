export type DealTag =
  | 'todays_special'
  | 'best_deal'
  | 'limited_time'
  | 'super_saver'
  | 'monthly_offer';

export type ProductUnit = string;

export type AdminRole = 'super_admin' | 'admin' | 'editor';

export type OrderStatus =
  | 'new_order'
  | 'accepted'
  | 'preparing'
  | 'ready_for_pickup'
  | 'collected'
  | 'cancelled';

export type PaymentMethod = 'pay_at_store';

export type PaymentStatus = 'pending_payment' | 'paid_at_store' | 'refunded';

export type AppLanguage = 'en' | 'ta' | 'hi';

export type NotificationStatus = 'pending' | 'sent' | 'delivered' | 'failed';

export type NotificationEvent =
  | 'order_created'
  | 'accepted'
  | 'preparing'
  | 'ready_for_pickup'
  | 'cancelled'
  | 'pickup_reminder'
  | 'back_in_stock'
  | 'special_offer';

export type PromotionType =
  | 'coupon_percent'
  | 'coupon_fixed'
  | 'bogo'
  | 'buy_2_get_1'
  | 'combo_bundle'
  | 'min_cart_discount'
  | 'category_offer'
  | 'brand_offer'
  | 'festival_campaign'
  | 'first_order'
  | 'customer_specific';

export type LoyaltyTier = 'bronze' | 'silver' | 'gold' | 'platinum';

export interface AdminUser {
  id: string;
  email: string;
  full_name: string;
  role: AdminRole;
  is_active: boolean;
  created_at: string;
}

export interface Category {
  id: string;
  name: string;
  name_ta?: string | null;
  name_hi?: string | null;
  slug: string;
  description: string | null;
  description_ta?: string | null;
  description_hi?: string | null;
  image_url: string | null;
  icon_name: string;
  display_order: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  variant_name: string;
  weight_value: string;
  weight_unit: string;
  mrp_price: number;
  offer_price: number;
  cost_price?: number | null;
  discount_percentage: number;
  stock_quantity: number;
  low_stock_threshold?: number;
  sku: string | null;
  barcode: string | null;
  expiry_date?: string | null;
  image_url: string | null;
  offer_start_date: string | null;
  offer_expiry_date: string | null;
  is_active: boolean;
  display_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface Product {
  id: string;
  name: string;
  name_ta?: string | null;
  name_hi?: string | null;
  brand: string;
  category_id: string | null;
  category_name?: string | null;
  category_name_ta?: string | null;
  category_name_hi?: string | null;
  category_slug?: string | null;
  quantity_label: string;
  unit: ProductUnit;
  stock_quantity: number;
  low_stock_threshold: number;
  sku?: string | null;
  barcode?: string | null;
  cost_price?: number | null;
  expiry_date?: string | null;
  supplier_id?: string | null;
  rating_avg?: number;
  rating_count?: number;
  sales_count?: number;
  description: string | null;
  description_ta?: string | null;
  description_hi?: string | null;
  image_url: string | null;
  original_price: number;
  offer_price: number;
  discount_percentage: number;
  offer_start_date: string;
  offer_expiry_date: string;
  deal_tag: DealTag;
  is_published: boolean;
  is_featured: boolean;
  has_variants: boolean;
  variants?: ProductVariant[];
  created_at?: string;
  updated_at?: string;
}

export interface Supplier {
  id: string;
  name: string;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface PurchaseEntry {
  id: string;
  supplier_id: string | null;
  supplier_name?: string | null;
  product_id: string;
  product_name?: string;
  variant_id: string | null;
  variant_name?: string | null;
  quantity: number;
  unit_cost: number;
  total_cost: number;
  invoice_no: string | null;
  expiry_date: string | null;
  notes: string | null;
  created_by_admin: string | null;
  created_at: string;
}

export interface StockMovement {
  id: string;
  product_id: string;
  product_name?: string;
  variant_id: string | null;
  variant_name?: string | null;
  movement_type:
    | 'order_deduction'
    | 'order_cancel_restore'
    | 'purchase_in'
    | 'manual_adjustment'
    | 'bulk_update'
    | 'csv_import';
  quantity_delta: number;
  stock_after: number;
  reason: string | null;
  reference_id: string | null;
  admin_email: string | null;
  created_at: string;
}

export interface ProductActivityLog {
  id: string;
  product_id: string;
  product_name?: string;
  action: string;
  summary: string;
  admin_email: string | null;
  created_at: string;
}

export interface Promotion {
  id: string;
  code: string | null;
  title: string;
  title_ta?: string | null;
  title_hi?: string | null;
  promo_type: PromotionType;
  discount_value: number;
  max_discount: number | null;
  min_cart_value: number;
  category_id: string | null;
  brand_name: string | null;
  target_product_ids: string[];
  target_mobile?: string | null;
  buy_qty: number;
  get_qty: number;
  start_date: string;
  end_date: string;
  usage_limit: number | null;
  usage_count: number;
  per_customer_limit: number | null;
  auto_apply: boolean;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface PromotionEvalResponse {
  subtotal: number;
  total_discount: number;
  auto_discount: number;
  coupon_discount: number;
  applied_promotions: {
    id: string;
    code: string | null;
    title: string;
    promo_type: PromotionType;
    discount_amount: number;
  }[];
  coupon_error: string | null;
  loyalty?: {
    enabled: boolean;
    account_exists: boolean;
    points_balance: number;
    tier: LoyaltyTier;
    tier_discount_percent: number;
    tier_discount_amount: number;
    max_redeemable_points: number;
    point_value_inr: number;
    points_redeemed: number;
    loyalty_discount: number;
    estimated_points_earned: number;
  };
  final_total: number;
}

export interface LoyaltyAccount {
  id: string;
  customer_mobile: string;
  customer_name: string;
  points_balance: number;
  lifetime_points: number;
  tier: LoyaltyTier;
  birthday_mmdd: string | null;
  referral_code: string;
  referred_by_mobile: string | null;
  created_at: string;
  updated_at: string;
}

export interface LoyaltyTransaction {
  id: string;
  account_id: string;
  order_id: string | null;
  tx_type: 'earn' | 'redeem' | 'referral_bonus' | 'birthday_bonus' | 'admin_adjustment' | 'cancel_reverse';
  points_delta: number;
  description: string;
  created_at: string;
}

export interface ProductReview {
  id: string;
  product_id: string;
  order_number?: string;
  customer_name: string;
  rating: number;
  review_text: string;
  is_verified_purchase: boolean;
  is_approved: boolean;
  created_at: string;
}

export interface CustomerFeedback {
  id: string;
  customer_name: string;
  customer_mobile: string;
  order_number: string | null;
  feedback_type: 'feedback' | 'complaint' | 'suggestion';
  message: string;
  status: 'open' | 'in_review' | 'resolved';
  admin_reply: string | null;
  created_at: string;
  updated_at?: string;
}

export interface StockAlert {
  id: string;
  product_id: string;
  product_name?: string;
  variant_id: string | null;
  variant_name?: string | null;
  customer_mobile: string;
  preferred_language: AppLanguage;
  alert_type: 'low_stock' | 'back_in_stock';
  status: 'active' | 'notified';
  created_at: string;
  notified_at: string | null;
}

export interface OrderStatusHistoryEntry {
  id: string;
  order_id: string;
  from_status: string | null;
  to_status: string;
  note: string | null;
  changed_by: string;
  created_at: string;
}

export interface MonthlyCampaign {
  id: string;
  title: string;
  subtitle: string | null;
  badge_text: string;
  banner_url: string | null;
  start_date: string;
  end_date: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface StoreSettings {
  id: number;
  store_name: string;
  tagline: string;
  logo_url: string | null;
  phone: string;
  whatsapp_number: string;
  email: string | null;
  address: string;
  maps_url: string | null;
  opening_hours: string;
  instagram_url: string | null;
  facebook_url: string | null;
  advance_booking_days: number;
  pickup_instructions: string;
  timezone: string;
  minimum_order_value: number;
  whatsapp_notifications_enabled: boolean;
  whatsapp_template_en: string;
  whatsapp_template_ta: string;
  whatsapp_template_hi: string;
  loyalty_enabled?: boolean;
  loyalty_points_per_100?: number;
  loyalty_point_value_inr?: number;
  loyalty_max_redeem_percent?: number;
  loyalty_min_redeem_points?: number;
  referral_bonus_points?: number;
  birthday_coupon_discount?: number;
  updated_at?: string;
}

export interface PickupSlot {
  id: string;
  label: string;
  start_time: string;
  end_time: string;
  max_capacity: number;
  is_active: boolean;
  display_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface PickupSlotAvailability {
  id: string;
  label: string;
  start_time: string;
  end_time: string;
  max_capacity: number;
  booked_count: number;
  remaining_capacity: number;
  is_expired: boolean;
  is_available: boolean;
}

export interface StoreHoliday {
  id: string;
  holiday_date: string;
  reason: string;
  is_closed: boolean;
  created_at?: string;
}

export interface OrderItemSnapshot {
  id: string;
  order_id: string;
  product_id: string | null;
  variant_id?: string | null;
  product_name: string;
  product_brand: string;
  unit_label: string;
  variant_name?: string | null;
  variant_sku?: string | null;
  quantity: number;
  unit_mrp: number;
  unit_price: number;
  line_total: number;
}

export interface WhatsAppNotificationLog {
  id: string;
  order_id: string | null;
  event_type: NotificationEvent;
  language: AppLanguage;
  recipient_mobile: string;
  template_name: string;
  message_preview: string;
  status: NotificationStatus;
  provider_message_id: string | null;
  error_message: string | null;
  attempts: number;
  created_at: string;
  updated_at: string;
}

export interface CustomerOrder {
  id: string;
  order_number: string;
  customer_name: string;
  customer_mobile: string;
  order_notes: string | null;
  pickup_date: string;
  pickup_slot_id: string | null;
  pickup_slot_label: string;
  subtotal: number;
  total_amount: number;
  promo_code?: string | null;
  promotion_id?: string | null;
  promo_discount?: number;
  loyalty_points_used?: number;
  loyalty_discount?: number;
  loyalty_points_earned?: number;
  cancel_reason?: string | null;
  cancellation_requested?: boolean;
  cancel_request_reason?: string | null;
  refund_amount?: number;
  refund_notes?: string | null;
  admin_notes?: string | null;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  order_status: OrderStatus;
  preferred_language?: AppLanguage;
  whatsapp_consent?: boolean;
  future_meta?: Record<string, unknown>;
  created_at: string;
  updated_at?: string;
  items?: OrderItemSnapshot[];
  notifications?: WhatsAppNotificationLog[];
  status_history?: OrderStatusHistoryEntry[];
}

export interface CartItem {
  cartKey: string;
  product: Product;
  variant: ProductVariant | null;
  quantity: number;
}

export interface ShoppingList {
  id: string;
  name: string;
  created_at: string;
  items: {
    product_id: string;
    variant_id: string | null;
    quantity: number;
  }[];
}

export interface CreateOrderRequest {
  customer_name: string;
  customer_mobile: string;
  order_notes?: string;
  pickup_date: string;
  pickup_slot_id: string;
  preferred_language: AppLanguage;
  whatsapp_consent: boolean;
  coupon_code?: string;
  loyalty_points_to_redeem?: number;
  referral_code?: string;
  birthday_mmdd?: string;
  idempotency_key: string;
  items: { product_id: string; variant_id?: string | null; quantity: number }[];
}

export interface CreateOrderResponse {
  order_id: string;
  order_number: string;
  subtotal: number;
  promo_discount: number;
  loyalty_discount: number;
  loyalty_points_used: number;
  loyalty_points_earned: number;
  total_amount: number;
  pickup_date: string;
  pickup_slot_label: string;
  customer_token?: string;
  whatsapp_notification?: {
    status: NotificationStatus | 'skipped';
    error_message?: string | null;
    message_preview?: string;
  };
}

export interface CustomerHubPayload {
  customer_name: string;
  customer_mobile_masked: string;
  orders: CustomerOrder[];
  loyalty: LoyaltyAccount | null;
  loyalty_transactions: LoyaltyTransaction[];
  frequently_purchased: {
    product_id: string;
    variant_id: string | null;
    product_name: string;
    variant_name: string | null;
    times_ordered: number;
    total_qty: number;
  }[];
  feedback: CustomerFeedback[];
}

export type BackendMode = 'supabase' | 'local-api' | 'unconfigured';

export interface StorefrontPayload {
  settings: StoreSettings;
  categories: Category[];
  activeCampaign: MonthlyCampaign | null;
  products: Product[];
  promotions: Promotion[];
  holidays: StoreHoliday[];
  mode: BackendMode;
}

export interface AdminDashboardPayload {
  settings: StoreSettings;
  categories: Category[];
  campaigns: MonthlyCampaign[];
  products: Product[];
  orders: CustomerOrder[];
  pickupSlots: PickupSlot[];
  holidays: StoreHoliday[];
  promotions: Promotion[];
  suppliers: Supplier[];
  purchaseEntries: PurchaseEntry[];
  stockMovements: StockMovement[];
  productActivityLogs: ProductActivityLog[];
  loyaltyAccounts: LoyaltyAccount[];
  loyaltyTransactions: LoyaltyTransaction[];
  reviews: ProductReview[];
  feedback: CustomerFeedback[];
  stockAlerts: StockAlert[];
  broadcastNotifications: WhatsAppNotificationLog[];
  whatsappConfigured?: boolean;
  mode: BackendMode;
}
