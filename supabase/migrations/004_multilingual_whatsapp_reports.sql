-- POONTHALIR SUPERMARKET - Multilingual Product/Category Support, Minimum Order, WhatsApp Notifications
-- Run after 003_product_variants.sql

-- 1. Multilingual columns on products (Brand names remain unchanged; names/descriptions support EN/TA/HI)
alter table public.products
  add column if not exists name_ta text,
  add column if not exists name_hi text,
  add column if not exists description_ta text,
  add column if not exists description_hi text;

-- 2. Multilingual columns on categories
alter table public.categories
  add column if not exists name_ta text,
  add column if not exists name_hi text,
  add column if not exists description_ta text,
  add column if not exists description_hi text;

-- 3. Store settings extensions: minimum order value & WhatsApp template settings (NO API secrets here!)
alter table public.store_settings
  add column if not exists minimum_order_value numeric(10, 2) not null default 0 check (minimum_order_value >= 0),
  add column if not exists whatsapp_notifications_enabled boolean not null default true,
  add column if not exists whatsapp_template_en text not null default 'poonthalir_order_update_en',
  add column if not exists whatsapp_template_ta text not null default 'poonthalir_order_update_ta',
  add column if not exists whatsapp_template_hi text not null default 'poonthalir_order_update_hi';

-- 4. Customer orders: preferred language & WhatsApp opt-in consent
alter table public.customer_orders
  add column if not exists preferred_language text not null default 'en' check (preferred_language in ('en', 'ta', 'hi')),
  add column if not exists whatsapp_consent boolean not null default true;

-- 5. WhatsApp Notifications Audit & Retry Table
create table if not exists public.whatsapp_notifications (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.customer_orders(id) on delete cascade,
  event_type text not null check (
    event_type in ('order_created', 'accepted', 'preparing', 'ready_for_pickup', 'cancelled')
  ),
  language text not null default 'en' check (language in ('en', 'ta', 'hi')),
  recipient_mobile text not null,
  template_name text not null,
  message_preview text not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'delivered', 'failed')),
  provider_message_id text,
  error_message text,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint unique_order_notification_event unique (order_id, event_type)
);

create index if not exists idx_whatsapp_notifications_order_id on public.whatsapp_notifications(order_id);
create index if not exists idx_whatsapp_notifications_status on public.whatsapp_notifications(status);

drop trigger if exists trg_whatsapp_notifications_updated_at on public.whatsapp_notifications;
create trigger trg_whatsapp_notifications_updated_at
before update on public.whatsapp_notifications
for each row execute function public.touch_updated_at();

alter table public.whatsapp_notifications enable row level security;

create policy "Admins manage whatsapp notifications"
  on public.whatsapp_notifications for all
  using (public.is_active_admin())
  with check (public.is_active_admin());

-- 6. Update create_pickup_order RPC to enforce minimum_order_value and store preferred_language & whatsapp_consent
create or replace function public.create_pickup_order(
  p_customer_name text,
  p_customer_mobile text,
  p_order_notes text,
  p_pickup_date date,
  p_pickup_slot_id uuid,
  p_items jsonb,
  p_preferred_language text default 'en',
  p_whatsapp_consent boolean default true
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
  v_min_order numeric(10, 2);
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
  v_lang text := case when p_preferred_language in ('en', 'ta', 'hi') then p_preferred_language else 'en' end;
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

  select advance_booking_days, minimum_order_value
  into v_advance_days, v_min_order
  from public.store_settings where id = 1;
  v_advance_days := coalesce(v_advance_days, 7);
  v_min_order := coalesce(v_min_order, 0);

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

  if v_min_order > 0 and v_subtotal < v_min_order then
    raise exception 'Minimum order value for store pickup is Rs. %.', v_min_order;
  end if;

  v_order_number := 'PTL-' || to_char(v_now_ist, 'YYYYMMDD') || '-' || upper(substr(replace(v_order_id::text, '-', ''), 1, 5));

  insert into public.customer_orders (
    id, order_number, customer_name, customer_mobile, order_notes,
    pickup_date, pickup_slot_id, pickup_slot_label,
    subtotal, total_amount, payment_method, payment_status, order_status,
    preferred_language, whatsapp_consent
  )
  values (
    v_order_id, v_order_number, trim(p_customer_name), v_clean_mobile, nullif(trim(coalesce(p_order_notes, '')), ''),
    p_pickup_date, v_slot.id, v_slot.label,
    v_subtotal, v_subtotal, 'pay_at_store', 'pending_payment', 'new_order',
    v_lang, coalesce(p_whatsapp_consent, true)
  );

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

