-- POONTHALIR SUPERMARKET - Supabase PostgreSQL Schema, RLS Policies & Storage Setup
-- Run this script in your Supabase SQL Editor.

create extension if not exists "pgcrypto";

-- 1. ADMIN USERS (Role-Based Access Control)
create table if not exists public.admin_users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role text not null default 'admin' check (role in ('super_admin', 'admin', 'editor')),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Helper function to check active admin role safely under RLS
create or replace function public.is_active_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_users
    where id = auth.uid()
      and is_active = true
      and role in ('super_admin', 'admin', 'editor')
  );
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_users
    where id = auth.uid()
      and is_active = true
      and role = 'super_admin'
  );
$$;

-- 2. CATEGORIES
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  description text,
  image_url text,
  icon_name text not null default 'ShoppingBag',
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. MONTHLY CAMPAIGNS
create table if not exists public.monthly_campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subtitle text,
  badge_text text not null default 'Monthly Mega Offers',
  banner_url text,
  start_date date not null,
  end_date date not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campaign_dates_valid check (end_date >= start_date)
);

-- 4. PRODUCTS
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  brand text not null,
  category_id uuid references public.categories(id) on delete set null,
  quantity_label text not null,
  description text,
  image_url text,
  original_price numeric(10, 2) not null check (original_price > 0),
  offer_price numeric(10, 2) not null check (offer_price > 0 and offer_price <= original_price),
  discount_percentage integer not null default 0 check (discount_percentage >= 0 and discount_percentage <= 100),
  offer_start_date date not null,
  offer_expiry_date date not null,
  deal_tag text not null default 'monthly_offer' check (
    deal_tag in ('todays_special', 'best_deal', 'limited_time', 'super_saver', 'monthly_offer')
  ),
  is_published boolean not null default true,
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_offer_dates_valid check (offer_expiry_date >= offer_start_date)
);

-- 5. STORE SETTINGS (Singleton Row)
create table if not exists public.store_settings (
  id integer primary key default 1 check (id = 1),
  store_name text not null default 'POONTHALIR SUPERMARKET',
  tagline text not null default 'More Savings. More Happiness. Every Month.',
  logo_url text,
  phone text not null default '+91 98765 43210',
  whatsapp_number text not null default '919876543210',
  email text default 'care@poonthalirsupermarket.com',
  address text not null default '42 Golden Avenue, MG Road, Thrissur, Kerala 680001',
  maps_url text default 'https://maps.google.com/?q=Thrissur+Kerala',
  opening_hours text not null default 'Daily: 7:30 AM – 10:30 PM',
  instagram_url text default 'https://instagram.com',
  facebook_url text default 'https://facebook.com',
  updated_at timestamptz not null default now()
);

-- Automatically compute discount_percentage and updated_at
create or replace function public.sync_product_fields()
returns trigger
language plpgsql
as $$
begin
  new.discount_percentage := round(((new.original_price - new.offer_price) / new.original_price) * 100);
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_sync_product_fields on public.products;
create trigger trg_sync_product_fields
before insert or update on public.products
for each row execute function public.sync_product_fields();

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_categories_updated_at on public.categories;
create trigger trg_categories_updated_at
before update on public.categories
for each row execute function public.touch_updated_at();

drop trigger if exists trg_campaigns_updated_at on public.monthly_campaigns;
create trigger trg_campaigns_updated_at
before update on public.monthly_campaigns
for each row execute function public.touch_updated_at();

drop trigger if exists trg_store_settings_updated_at on public.store_settings;
create trigger trg_store_settings_updated_at
before update on public.store_settings
for each row execute function public.touch_updated_at();

-- Ensure only one campaign is active at a time when activated
create or replace function public.ensure_single_active_campaign()
returns trigger
language plpgsql
as $$
begin
  if new.is_active = true then
    update public.monthly_campaigns
    set is_active = false
    where id <> new.id and is_active = true;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_single_active_campaign on public.monthly_campaigns;
create trigger trg_single_active_campaign
before insert or update of is_active on public.monthly_campaigns
for each row execute function public.ensure_single_active_campaign();

-- ENABLE ROW LEVEL SECURITY
alter table public.admin_users enable row level security;
alter table public.categories enable row level security;
alter table public.monthly_campaigns enable row level security;
alter table public.products enable row level security;
alter table public.store_settings enable row level security;

-- RLS POLICIES: admin_users
create policy "Admins can view own admin record"
  on public.admin_users for select
  using (auth.uid() = id or public.is_super_admin());

create policy "Super admins can manage admin users"
  on public.admin_users for all
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- RLS POLICIES: categories
create policy "Public can read active categories"
  on public.categories for select
  using (is_active = true or public.is_active_admin());

create policy "Admins can insert categories"
  on public.categories for insert
  with check (public.is_active_admin());

create policy "Admins can update categories"
  on public.categories for update
  using (public.is_active_admin())
  with check (public.is_active_admin());

create policy "Admins can delete categories"
  on public.categories for delete
  using (public.is_active_admin());

-- RLS POLICIES: monthly_campaigns
create policy "Public can read active campaigns"
  on public.monthly_campaigns for select
  using (is_active = true or public.is_active_admin());

create policy "Admins can insert campaigns"
  on public.monthly_campaigns for insert
  with check (public.is_active_admin());

create policy "Admins can update campaigns"
  on public.monthly_campaigns for update
  using (public.is_active_admin())
  with check (public.is_active_admin());

create policy "Admins can delete campaigns"
  on public.monthly_campaigns for delete
  using (public.is_active_admin());

-- RLS POLICIES: products
create policy "Public can read published products"
  on public.products for select
  using (is_published = true or public.is_active_admin());

create policy "Admins can insert products"
  on public.products for insert
  with check (public.is_active_admin());

create policy "Admins can update products"
  on public.products for update
  using (public.is_active_admin())
  with check (public.is_active_admin());

create policy "Admins can delete products"
  on public.products for delete
  using (public.is_active_admin());

-- RLS POLICIES: store_settings
create policy "Public can read store settings"
  on public.store_settings for select
  using (true);

create policy "Admins can update store settings"
  on public.store_settings for all
  using (public.is_active_admin())
  with check (public.is_active_admin());

-- STORAGE BUCKET FOR PRODUCT, CAMPAIGN & LOGO UPLOADS
insert into storage.buckets (id, name, public)
values ('poonthalir-media', 'poonthalir-media', true)
on conflict (id) do nothing;

create policy "Public read poonthalir-media"
  on storage.objects for select
  using (bucket_id = 'poonthalir-media');

create policy "Admins upload poonthalir-media"
  on storage.objects for insert
  with check (bucket_id = 'poonthalir-media' and public.is_active_admin());

create policy "Admins update poonthalir-media"
  on storage.objects for update
  using (bucket_id = 'poonthalir-media' and public.is_active_admin());

create policy "Admins delete poonthalir-media"
  on storage.objects for delete
  using (bucket_id = 'poonthalir-media' and public.is_active_admin());

