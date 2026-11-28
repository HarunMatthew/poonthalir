-- POONTHALIR SUPERMARKET - Online Ordering & Store Pickup System Migration
-- Adds stock/units to products, pickup_slots, store_holidays, customer_orders, order_items, pickup_bookings
-- Includes atomic backend transaction RPCs & strict Row Level Security.

-- 1. Extend store_settings for pickup configuration
alter table public.store_settings
  add column if not exists advance_booking_days integer not null default 7 check (advance_booking_days >= 1 and advance_booking_days <= 30),
  add column if not exists pickup_instructions text not null default 'Collect your order directly from the POONTHALIR Pickup Express Counter. Pay via Cash, UPI, or Card at the store counter.',
  add column if not exists timezone text not null default 'Asia/Kolkata';

-- 2. Extend products for units & inventory management
alter table public.products
  add column if not exists unit text not null default 'packet' check (unit in ('kg', 'g', 'litre', 'ml', 'packet', 'piece')),
  add column if not exists stock_quantity integer not null default 50 check (stock_quantity >= 0),
  add column if not exists low_stock_threshold integer not null default 10 check (low_stock_threshold >= 0);

-- 3. PICKUP SLOTS (Admin-configurable time windows & capacity)
create table if not exists public.pickup_slots (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  start_time time not null,
  end_time time not null,
  max_capacity integer not null default 15 check (max_capacity >= 1),
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pickup_slot_time_valid check (end_time > start_time)
);

-- 4. STORE HOLIDAYS / BLOCKED DATES
create table if not exists public.store_holidays (
  id uuid primary key default gen_random_uuid(),
  holiday_date date not null unique,
  reason text not null default 'Store Holiday',
  is_closed boolean not null default true,
  created_at timestamptz not null default now()
);

-- 5. CUSTOMER ORDERS (Store Pickup Only, Guest Checkout, Pay at Store)
create table if not exists public.customer_orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_name text not null,
  customer_mobile text not null check (customer_mobile ~ '^[6-9][0-9]{9}$'),
  order_notes text,
  pickup_date date not null,
  pickup_slot_id uuid references public.pickup_slots(id) on delete set null,
  pickup_slot_label text not null,
  subtotal numeric(10, 2) not null check (subtotal >= 0),
  total_amount numeric(10, 2) not null check (total_amount >= 0),
  payment_method text not null default 'pay_at_store' check (payment_method in ('pay_at_store')),
  payment_status text not null default 'pending_payment' check (payment_status in ('pending_payment', 'paid_at_store', 'refunded')),
  order_status text not null default 'new_order' check (
    order_status in ('new_order', 'accepted', 'preparing', 'ready_for_pickup', 'collected', 'cancelled')
  ),
  -- Extensible metadata column for future online payments, WhatsApp/SMS dispatch IDs, loyalty points
  future_meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customer_orders_pickup_date on public.customer_orders(pickup_date);
create index if not exists idx_customer_orders_status on public.customer_orders(order_status);
create index if not exists idx_customer_orders_mobile on public.customer_orders(customer_mobile);

-- 6. ORDER ITEMS (Historical Price & Product Snapshot)
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.customer_orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  product_brand text not null,
  unit_label text not null,
  quantity integer not null check (quantity > 0),
  unit_mrp numeric(10, 2) not null check (unit_mrp >= 0),
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  line_total numeric(10, 2) not null check (line_total >= 0)
);

create index if not exists idx_order_items_order_id on public.order_items(order_id);

-- 7. PICKUP BOOKINGS (Concurrency-safe slot reservation tracking)
create table if not exists public.pickup_bookings (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.customer_orders(id) on delete cascade,
  pickup_date date not null,
  pickup_slot_id uuid not null references public.pickup_slots(id) on delete restrict,
  status text not null default 'booked' check (status in ('booked', 'cancelled')),
  created_at timestamptz not null default now()
);

create index if not exists idx_pickup_bookings_date_slot on public.pickup_bookings(pickup_date, pickup_slot_id) where status = 'booked';

-- Updated_at triggers
drop trigger if exists trg_pickup_slots_updated_at on public.pickup_slots;
create trigger trg_pickup_slots_updated_at
before update on public.pickup_slots
for each row execute function public.touch_updated_at();

drop trigger if exists trg_customer_orders_updated_at on public.customer_orders;
create trigger trg_customer_orders_updated_at
before update on public.customer_orders
for each row execute function public.touch_updated_at();

-- ENABLE RLS
alter table public.pickup_slots enable row level security;
alter table public.store_holidays enable row level security;
alter table public.customer_orders enable row level security;
alter table public.order_items enable row level security;
alter table public.pickup_bookings enable row level security;

-- RLS POLICIES: pickup_slots & store_holidays (Public read active slots & holidays, Admin full CRUD)
create policy "Public can read active pickup slots"
  on public.pickup_slots for select
  using (is_active = true or public.is_active_admin());

create policy "Admins manage pickup slots"
  on public.pickup_slots for all
  using (public.is_active_admin())
  with check (public.is_active_admin());

create policy "Public can read store holidays"
  on public.store_holidays for select
  using (true);

create policy "Admins manage store holidays"
  on public.store_holidays for all
  using (public.is_active_admin())
  with check (public.is_active_admin());

-- RLS POLICIES: customer_orders, order_items, pickup_bookings (NEVER allow public SELECT *)
create policy "Admins can view and manage orders"
  on public.customer_orders for all
  using (public.is_active_admin())
  with check (public.is_active_admin());

create policy "Admins can view and manage order items"
  on public.order_items for all
  using (public.is_active_admin())
  with check (public.is_active_admin());

create policy "Admins can view and manage pickup bookings"
  on public.pickup_bookings for all
  using (public.is_active_admin())
  with check (public.is_active_admin());

-- ============================================================================
-- BACKEND RPC: Get Pickup Slot Availability (Asia/Kolkata aware, privacy-safe)
-- ============================================================================
create or replace function public.get_pickup_slot_availability(p_date date)
returns table (
  id uuid,
  label text,
  start_time time,
  end_time time,
  max_capacity integer,
  booked_count bigint,
  remaining_capacity integer,
  is_expired boolean,
  is_available boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_now_ist timestamp := (now() at time zone 'Asia/Kolkata');
  v_today_ist date := v_now_ist::date;
  v_time_ist time := v_now_ist::time;
  v_is_holiday boolean;
begin
  select exists(
    select 1 from public.store_holidays where holiday_date = p_date and is_closed = true
  ) into v_is_holiday;

  return query
  select
    s.id,
    s.label,
    s.start_time,
    s.end_time,
    s.max_capacity,
    coalesce(b.cnt, 0) as booked_count,
    greatest(0, s.max_capacity - coalesce(b.cnt, 0)::integer) as remaining_capacity,
    (p_date < v_today_ist or (p_date = v_today_ist and s.end_time <= (v_time_ist + interval '30 minutes'))) as is_expired,
    (
      not v_is_holiday
      and s.is_active = true
      and not (p_date < v_today_ist or (p_date = v_today_ist and s.end_time <= (v_time_ist + interval '30 minutes')))
      and coalesce(b.cnt, 0) < s.max_capacity
    ) as is_available
  from public.pickup_slots s
  left join (
    select pickup_slot_id, count(*) as cnt
    from public.pickup_bookings
    where pickup_date = p_date and status = 'booked'
    group by pickup_slot_id
  ) b on b.pickup_slot_id = s.id
  where s.is_active = true
  order by s.display_order asc, s.start_time asc;
end;
$$;

-- ============================================================================
-- BACKEND RPC: Atomic Store Pickup Order Creation (Concurrency & Stock Safe)
-- ============================================================================
create or replace function public.create_pickup_order(
  p_customer_name text,
  p_customer_mobile text,
  p_order_notes text,
  p_pickup_date date,
  p_pickup_slot_id uuid,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now_ist timestamp := (now() at time zone 'Asia/Kolkata');
  v_today_ist date := v_now_ist::date;
  v_time_ist time := v_now_ist::time;
  v_advance_days integer;
  v_slot public.pickup_slots%rowtype;
  v_booked_count integer;
  v_is_holiday boolean;
  v_item jsonb;
  v_product public.products%rowtype;
  v_qty integer;
  v_subtotal numeric(10, 2) := 0;
  v_order_id uuid := gen_random_uuid();
  v_order_number text;
  v_clean_mobile text := regexp_replace(coalesce(p_customer_mobile, ''), '[^0-9]', '', 'g');
begin
  if length(trim(coalesce(p_customer_name, ''))) < 2 then
    raise exception 'Customer full name is required.';
  end if;

  if v_clean_mobile !~ '^[6-9][0-9]{9}$' then
    raise exception 'Please enter a valid 10-digit Indian mobile number.';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Your cart is empty.';
  end if;

  select advance_booking_days into v_advance_days from public.store_settings where id = 1;
  v_advance_days := coalesce(v_advance_days, 7);

  if p_pickup_date < v_today_ist or p_pickup_date > (v_today_ist + v_advance_days) then
    raise exception 'Selected pickup date is outside the allowed booking window.';
  end if;

  select exists(
    select 1 from public.store_holidays where holiday_date = p_pickup_date and is_closed = true
  ) into v_is_holiday;
  if v_is_holiday then
    raise exception 'Store is closed on the selected pickup date.';
  end if;

  -- Lock pickup slot row to prevent race-condition double booking
  select * into v_slot from public.pickup_slots where id = p_pickup_slot_id and is_active = true for update;
  if not found then
    raise exception 'Selected pickup time slot is unavailable.';
  end if;

  if p_pickup_date = v_today_ist and v_slot.end_time <= (v_time_ist + interval '30 minutes') then
    raise exception 'Selected pickup time slot has already passed or closed for today.';
  end if;

  select count(*) into v_booked_count
  from public.pickup_bookings
  where pickup_date = p_pickup_date and pickup_slot_id = p_pickup_slot_id and status = 'booked';

  if v_booked_count >= v_slot.max_capacity then
    raise exception 'Selected pickup time slot is now full. Please pick another slot.';
  end if;

  -- First pass: validate stock & compute authoritative subtotal using current DB prices
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty is null or v_qty <= 0 then
      raise exception 'Invalid item quantity.';
    end if;

    select * into v_product
    from public.products
    where id = (v_item->>'product_id')::uuid and is_published = true
    for update;

    if not found then
      raise exception 'One or more products in your cart are no longer available.';
    end if;

    if v_product.stock_quantity < v_qty then
      raise exception 'Insufficient stock for "%". Only % left.', v_product.name, v_product.stock_quantity;
    end if;

    v_subtotal := v_subtotal + (v_product.offer_price * v_qty);
  end loop;

  v_order_number := 'PTL-' || to_char(v_now_ist, 'YYYYMMDD') || '-' || upper(substr(replace(v_order_id::text, '-', ''), 1, 5));

  insert into public.customer_orders (
    id, order_number, customer_name, customer_mobile, order_notes,
    pickup_date, pickup_slot_id, pickup_slot_label,
    subtotal, total_amount, payment_method, payment_status, order_status
  )
  values (
    v_order_id, v_order_number, trim(p_customer_name), v_clean_mobile, nullif(trim(coalesce(p_order_notes, '')), ''),
    p_pickup_date, v_slot.id, v_slot.label,
    v_subtotal, v_subtotal, 'pay_at_store', 'pending_payment', 'new_order'
  );

  -- Second pass: insert historical order item snapshots and deduct stock
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::integer;
    select * into v_product from public.products where id = (v_item->>'product_id')::uuid;

    insert into public.order_items (
      order_id, product_id, product_name, product_brand, unit_label,
      quantity, unit_mrp, unit_price, line_total
    )
    values (
      v_order_id, v_product.id, v_product.name, v_product.brand, v_product.quantity_label,
      v_qty, v_product.original_price, v_product.offer_price, v_product.offer_price * v_qty
    );

    update public.products
    set stock_quantity = stock_quantity - v_qty
    where id = v_product.id;
  end loop;

  insert into public.pickup_bookings (order_id, pickup_date, pickup_slot_id, status)
  values (v_order_id, p_pickup_date, v_slot.id, 'booked');

  return jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'total_amount', v_subtotal,
    'pickup_date', p_pickup_date,
    'pickup_slot_label', v_slot.label
  );
end;
$$;

-- ============================================================================
-- BACKEND RPC: Privacy-Safe Guest Order Tracking (Requires Order # + Mobile)
-- ============================================================================
create or replace function public.track_guest_order(p_order_number text, p_mobile text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_clean_mobile text := regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g');
  v_order public.customer_orders%rowtype;
  v_items jsonb;
begin
  select * into v_order
  from public.customer_orders
  where upper(order_number) = upper(trim(coalesce(p_order_number, '')))
    and customer_mobile = v_clean_mobile;

  if not found then
    return null;
  end if;

  select coalesce(jsonb_agg(to_jsonb(oi)), '[]'::jsonb)
  into v_items
  from public.order_items oi
  where oi.order_id = v_order.id;

  return to_jsonb(v_order) || jsonb_build_object('items', v_items);
end;
$$;

grant execute on function public.get_pickup_slot_availability(date) to anon, authenticated;
grant execute on function public.create_pickup_order(text, text, text, date, uuid, jsonb) to anon, authenticated;
grant execute on function public.track_guest_order(text, text) to anon, authenticated;

