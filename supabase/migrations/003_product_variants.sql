-- POONTHALIR SUPERMARKET - Product Variants & Weight Selection System Migration
-- Adds product_variants table, links to products & order_items, updates create_pickup_order RPC.

-- 1. Flag on products to distinguish Single Product vs Product with Multiple Variants
alter table public.products
  add column if not exists has_variants boolean not null default false;

-- Allow flexible units (presets + custom units) on products & variants
alter table public.products
  drop constraint if exists products_unit_check;

-- 2. PRODUCT VARIANTS TABLE
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_name text not null,
  weight_value text not null,
  weight_unit text not null,
  mrp_price numeric(10, 2) not null check (mrp_price > 0),
  offer_price numeric(10, 2) not null check (offer_price > 0 and offer_price <= mrp_price),
  discount_percentage integer not null default 0 check (discount_percentage >= 0 and discount_percentage <= 100),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  sku text,
  barcode text,
  image_url text,
  offer_start_date date,
  offer_expiry_date date,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint variant_offer_dates_valid check (
    offer_expiry_date is null or offer_start_date is null or offer_expiry_date >= offer_start_date
  )
);

create index if not exists idx_product_variants_product_id on public.product_variants(product_id);
create index if not exists idx_product_variants_active on public.product_variants(product_id, is_active);

-- Automatically compute variant discount_percentage & updated_at
create or replace function public.sync_variant_fields()
returns trigger
language plpgsql
as $$
begin
  new.discount_percentage := round(((new.mrp_price - new.offer_price) / new.mrp_price) * 100);
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_sync_variant_fields on public.product_variants;
create trigger trg_sync_variant_fields
before insert or update on public.product_variants
for each row execute function public.sync_variant_fields();

-- 3. Extend order_items with variant_id and historical variant snapshot fields
alter table public.order_items
  add column if not exists variant_id uuid references public.product_variants(id) on delete set null,
  add column if not exists variant_name text,
  add column if not exists variant_sku text;

create index if not exists idx_order_items_variant_id on public.order_items(variant_id);

-- 4. RLS for product_variants
alter table public.product_variants enable row level security;

create policy "Public can read active product variants"
  on public.product_variants for select
  using (is_active = true or public.is_active_admin());

create policy "Admins manage product variants"
  on public.product_variants for all
  using (public.is_active_admin())
  with check (public.is_active_admin());

-- 5. Update create_pickup_order RPC to support both variant-level & single-product stock/pricing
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
  v_variant public.product_variants%rowtype;
  v_variant_id uuid;
  v_qty integer;
  v_unit_mrp numeric(10, 2);
  v_unit_price numeric(10, 2);
  v_unit_label text;
  v_variant_name text;
  v_variant_sku text;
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

  select * into v_slot from public.pickup_slots where id = p_pickup_slot_id and is_active = true for update;
  if not found then
    raise exception 'Selected pickup time slot is unavailable.';
  end if;

  if p_pickup_date = v_today_ist and v_slot.end_time <= (v_time_ist + interval '30 minutes') then
    raise exception 'Selected pickup time slot has already closed for today.';
  end if;

  select count(*) into v_booked_count
  from public.pickup_bookings
  where pickup_date = p_pickup_date and pickup_slot_id = p_pickup_slot_id and status = 'booked';

  if v_booked_count >= v_slot.max_capacity then
    raise exception 'Selected pickup time slot is now full. Please pick another slot.';
  end if;

  -- First pass: validate stock and compute authoritative subtotal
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

    v_variant_id := nullif(v_item->>'variant_id', '')::uuid;

    if v_variant_id is not null or v_product.has_variants = true then
      if v_variant_id is null then
        raise exception 'Please select a weight/pack variant for "%".', v_product.name;
      end if;

      select * into v_variant
      from public.product_variants
      where id = v_variant_id and product_id = v_product.id and is_active = true
      for update;

      if not found then
        raise exception 'Selected variant for "%" is unavailable.', v_product.name;
      end if;

      if v_variant.offer_expiry_date is not null and v_variant.offer_expiry_date < v_today_ist then
        raise exception 'Offer for "% (%)" has expired.', v_product.name, v_variant.variant_name;
      end if;

      if v_variant.stock_quantity < v_qty then
        raise exception 'Insufficient stock for "% (%)". Only % left.', v_product.name, v_variant.variant_name, v_variant.stock_quantity;
      end if;

      v_subtotal := v_subtotal + (v_variant.offer_price * v_qty);
    else
      if v_product.stock_quantity < v_qty then
        raise exception 'Insufficient stock for "%". Only % left.', v_product.name, v_product.stock_quantity;
      end if;
      v_subtotal := v_subtotal + (v_product.offer_price * v_qty);
    end if;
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
    v_variant_id := nullif(v_item->>'variant_id', '')::uuid;

    if v_variant_id is not null then
      select * into v_variant from public.product_variants where id = v_variant_id;
      v_unit_mrp := v_variant.mrp_price;
      v_unit_price := v_variant.offer_price;
      v_unit_label := v_variant.variant_name;
      v_variant_name := v_variant.variant_name;
      v_variant_sku := v_variant.sku;

      update public.product_variants
      set stock_quantity = stock_quantity - v_qty
      where id = v_variant.id;
    else
      v_unit_mrp := v_product.original_price;
      v_unit_price := v_product.offer_price;
      v_unit_label := v_product.quantity_label;
      v_variant_name := null;
      v_variant_sku := null;

      update public.products
      set stock_quantity = stock_quantity - v_qty
      where id = v_product.id;
    end if;

    insert into public.order_items (
      order_id, product_id, variant_id, product_name, product_brand,
      unit_label, variant_name, variant_sku,
      quantity, unit_mrp, unit_price, line_total
    )
    values (
      v_order_id, v_product.id, v_variant_id, v_product.name, v_product.brand,
      v_unit_label, v_variant_name, v_variant_sku,
      v_qty, v_unit_mrp, v_unit_price, v_unit_price * v_qty
    );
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

