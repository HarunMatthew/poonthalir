-- POONTHALIR SUPERMARKET - Advanced Features Expansion
-- Run after 004_multilingual_whatsapp_reports.sql
-- Adds: Promotions Engine, Loyalty & Rewards, Suppliers/Purchases/Stock Movements,
-- Cost & Profit Tracking, Expiry Tracking, Reviews, Feedback, Stock Alerts,
-- Refunds, Cancellation Requests, Order Status History, and Idempotency Protection.

-- 1. Extend products and product_variants for Inventory, Cost/Profit, Barcode & Expiry
alter table public.products
  add column if not exists sku text,
  add column if not exists barcode text,
  add column if not exists cost_price numeric(10, 2) check (cost_price is null or cost_price >= 0),
  add column if not exists expiry_date date;

alter table public.product_variants
  add column if not exists cost_price numeric(10, 2) check (cost_price is null or cost_price >= 0),
  add column if not exists expiry_date date,
  add column if not exists low_stock_threshold integer not null default 10 check (low_stock_threshold >= 0);

-- 2. Suppliers & Purchase Entries
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact_person text,
  phone text,
  email text,
  address text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.products
  add column if not exists supplier_id uuid references public.suppliers(id) on delete set null;

create table if not exists public.purchase_entries (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid references public.suppliers(id) on delete set null,
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete set null,
  quantity integer not null check (quantity > 0),
  unit_cost numeric(10, 2) not null check (unit_cost >= 0),
  total_cost numeric(10, 2) not null check (total_cost >= 0),
  invoice_no text,
  expiry_date date,
  notes text,
  created_by_admin text,
  created_at timestamptz not null default now()
);

-- 3. Stock Movements & Product Activity Audit History
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete set null,
  movement_type text not null check (
    movement_type in (
      'order_deduction',
      'order_cancel_restore',
      'purchase_in',
      'manual_adjustment',
      'bulk_update',
      'csv_import'
    )
  ),
  quantity_delta integer not null,
  stock_after integer not null check (stock_after >= 0),
  reason text,
  reference_id text,
  admin_email text,
  created_at timestamptz not null default now()
);

create index if not exists idx_stock_movements_product on public.stock_movements(product_id, created_at desc);

create table if not exists public.product_activity_logs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  action text not null,
  summary text not null,
  admin_email text,
  created_at timestamptz not null default now()
);

-- 4. Promotions & Coupons Engine
create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  title text not null,
  title_ta text,
  title_hi text,
  promo_type text not null check (
    promo_type in (
      'coupon_percent',
      'coupon_fixed',
      'bogo',
      'buy_2_get_1',
      'combo_bundle',
      'min_cart_discount',
      'category_offer',
      'brand_offer',
      'festival_campaign',
      'first_order',
      'customer_specific'
    )
  ),
  discount_value numeric(10, 2) not null default 0 check (discount_value >= 0),
  max_discount numeric(10, 2) check (max_discount is null or max_discount >= 0),
  min_cart_value numeric(10, 2) not null default 0 check (min_cart_value >= 0),
  category_id uuid references public.categories(id) on delete set null,
  brand_name text,
  target_product_ids jsonb not null default '[]'::jsonb,
  target_mobile text,
  buy_qty integer not null default 1 check (buy_qty >= 1),
  get_qty integer not null default 1 check (get_qty >= 1),
  start_date date not null,
  end_date date not null,
  usage_limit integer check (usage_limit is null or usage_limit >= 1),
  usage_count integer not null default 0 check (usage_count >= 0),
  per_customer_limit integer check (per_customer_limit is null or per_customer_limit >= 1),
  auto_apply boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint promo_dates_valid check (end_date >= start_date)
);

create index if not exists idx_promotions_active_dates on public.promotions(is_active, start_date, end_date);

create table if not exists public.promotion_redemptions (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid not null references public.promotions(id) on delete cascade,
  order_id uuid not null references public.customer_orders(id) on delete cascade,
  customer_mobile text not null,
  discount_amount numeric(10, 2) not null check (discount_amount >= 0),
  created_at timestamptz not null default now(),
  constraint unique_promo_per_order unique (promotion_id, order_id)
);

-- 5. Loyalty Rules & Customer Rewards
alter table public.store_settings
  add column if not exists loyalty_enabled boolean not null default true,
  add column if not exists loyalty_points_per_100 integer not null default 5 check (loyalty_points_per_100 >= 0),
  add column if not exists loyalty_point_value_inr numeric(10, 2) not null default 1 check (loyalty_point_value_inr >= 0),
  add column if not exists loyalty_max_redeem_percent integer not null default 25 check (loyalty_max_redeem_percent between 0 and 100),
  add column if not exists loyalty_min_redeem_points integer not null default 20 check (loyalty_min_redeem_points >= 0),
  add column if not exists referral_bonus_points integer not null default 50 check (referral_bonus_points >= 0),
  add column if not exists birthday_coupon_discount numeric(5, 2) not null default 10 check (birthday_coupon_discount between 0 and 100);

create table if not exists public.loyalty_accounts (
  id uuid primary key default gen_random_uuid(),
  customer_mobile text not null unique,
  customer_name text not null,
  points_balance integer not null default 0 check (points_balance >= 0),
  lifetime_points integer not null default 0 check (lifetime_points >= 0),
  tier text not null default 'bronze' check (tier in ('bronze', 'silver', 'gold', 'platinum')),
  birthday_mmdd text,
  referral_code text not null unique,
  referred_by_mobile text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.loyalty_accounts(id) on delete cascade,
  order_id uuid references public.customer_orders(id) on delete set null,
  tx_type text not null check (
    tx_type in ('earn', 'redeem', 'referral_bonus', 'birthday_bonus', 'admin_adjustment', 'cancel_reverse')
  ),
  points_delta integer not null,
  description text not null,
  created_at timestamptz not null default now()
);

-- 6. Reviews, Customer Feedback, Stock Alerts
create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  order_number text not null,
  customer_mobile text not null,
  customer_name text not null,
  rating integer not null check (rating between 1 and 5),
  review_text text not null,
  is_verified_purchase boolean not null default true,
  is_approved boolean not null default true,
  created_at timestamptz not null default now(),
  constraint unique_verified_review unique (product_id, order_number, customer_mobile)
);

create index if not exists idx_product_reviews_product on public.product_reviews(product_id, is_approved);

create table if not exists public.customer_feedback (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  customer_mobile text not null,
  order_number text,
  feedback_type text not null default 'feedback' check (feedback_type in ('feedback', 'complaint', 'suggestion')),
  message text not null,
  status text not null default 'open' check (status in ('open', 'in_review', 'resolved')),
  admin_reply text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.stock_alerts (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete cascade,
  customer_mobile text not null,
  preferred_language text not null default 'en' check (preferred_language in ('en', 'ta', 'hi')),
  alert_type text not null default 'back_in_stock' check (alert_type in ('low_stock', 'back_in_stock')),
  status text not null default 'active' check (status in ('active', 'notified')),
  created_at timestamptz not null default now(),
  notified_at timestamptz
);

-- 7. Extended Order Columns & Status History
alter table public.customer_orders
  add column if not exists promo_code text,
  add column if not exists promotion_id uuid references public.promotions(id) on delete set null,
  add column if not exists promo_discount numeric(10, 2) not null default 0,
  add column if not exists loyalty_points_used integer not null default 0,
  add column if not exists loyalty_discount numeric(10, 2) not null default 0,
  add column if not exists loyalty_points_earned integer not null default 0,
  add column if not exists cancel_reason text,
  add column if not exists cancellation_requested boolean not null default false,
  add column if not exists cancel_request_reason text,
  add column if not exists refund_amount numeric(10, 2) not null default 0,
  add column if not exists refund_notes text,
  add column if not exists admin_notes text,
  add column if not exists idempotency_key text unique;

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.customer_orders(id) on delete cascade,
  from_status text,
  to_status text not null,
  note text,
  changed_by text not null default 'system',
  created_at timestamptz not null default now()
);

-- Expand WhatsApp notifications event types & allow non-order broadcasts (back_in_stock, special_offer)
alter table public.whatsapp_notifications
  alter column order_id drop not null;

alter table public.whatsapp_notifications
  drop constraint if exists whatsapp_notifications_event_type_check;

alter table public.whatsapp_notifications
  add constraint whatsapp_notifications_event_type_check check (
    event_type in (
      'order_created',
      'accepted',
      'preparing',
      'ready_for_pickup',
      'cancelled',
      'pickup_reminder',
      'back_in_stock',
      'special_offer'
    )
  );

-- 8. RLS Policies (Strict privacy & admin role enforcement)
alter table public.suppliers enable row level security;
alter table public.purchase_entries enable row level security;
alter table public.stock_movements enable row level security;
alter table public.product_activity_logs enable row level security;
alter table public.promotions enable row level security;
alter table public.promotion_redemptions enable row level security;
alter table public.loyalty_accounts enable row level security;
alter table public.loyalty_transactions enable row level security;
alter table public.product_reviews enable row level security;
alter table public.customer_feedback enable row level security;
alter table public.stock_alerts enable row level security;
alter table public.order_status_history enable row level security;

-- Public reads ONLY active promotions (non-customer-specific) & approved reviews (without exposing customer_mobile via view or select list)
create policy "Public reads active non-private promotions"
  on public.promotions for select
  using (is_active = true and target_mobile is null);

create policy "Public reads approved reviews"
  on public.product_reviews for select
  using (is_approved = true);

-- Admin full control policies (never exposing cost_price, customer mobiles, or internal logs to anon)
create policy "Admins manage suppliers" on public.suppliers for all using (public.is_active_admin()) with check (public.is_active_admin());
create policy "Admins manage purchase entries" on public.purchase_entries for all using (public.is_active_admin()) with check (public.is_active_admin());
create policy "Admins manage stock movements" on public.stock_movements for all using (public.is_active_admin()) with check (public.is_active_admin());
create policy "Admins manage product activity" on public.product_activity_logs for all using (public.is_active_admin()) with check (public.is_active_admin());
create policy "Admins manage promotions" on public.promotions for all using (public.is_active_admin()) with check (public.is_active_admin());
create policy "Admins manage promo redemptions" on public.promotion_redemptions for all using (public.is_active_admin()) with check (public.is_active_admin());
create policy "Admins manage loyalty accounts" on public.loyalty_accounts for all using (public.is_active_admin()) with check (public.is_active_admin());
create policy "Admins manage loyalty tx" on public.loyalty_transactions for all using (public.is_active_admin()) with check (public.is_active_admin());
create policy "Admins manage reviews" on public.product_reviews for all using (public.is_active_admin()) with check (public.is_active_admin());
create policy "Admins manage feedback" on public.customer_feedback for all using (public.is_active_admin()) with check (public.is_active_admin());
create policy "Admins manage stock alerts" on public.stock_alerts for all using (public.is_active_admin()) with check (public.is_active_admin());
create policy "Admins manage order status history" on public.order_status_history for all using (public.is_active_admin()) with check (public.is_active_admin());

