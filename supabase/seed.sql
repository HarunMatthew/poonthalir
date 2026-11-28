-- POONTHALIR SUPERMARKET - Tamil Nadu Supermarket Catalogue, Pickup Slots & Campaign Seed
-- Run after 001_initial_schema.sql and 002_ordering_pickup_system.sql

insert into public.store_settings (
  id, store_name, tagline, logo_url, phone, whatsapp_number, email, address, maps_url,
  opening_hours, instagram_url, facebook_url, advance_booking_days, pickup_instructions, timezone
)
values (
  1,
  'POONTHALIR SUPERMARKET',
  'More Savings. More Happiness. Every Month.',
  null,
  '+91 98765 43210',
  '919876543210',
  'care@poonthalirsupermarket.com',
  '42 Anna Salai, R.S. Puram, Coimbatore, Tamil Nadu 641002',
  'https://maps.google.com/?q=RS+Puram+Coimbatore+Tamil+Nadu',
  'Mon – Sun: 7:30 AM – 10:00 PM',
  'https://instagram.com/poonthalirsupermarket',
  'https://facebook.com/poonthalirsupermarket',
  7,
  'Collect your packed order directly from the POONTHALIR Store Pickup Express Counter. Pay via Cash, UPI, or Card when collecting your order.',
  'Asia/Kolkata'
)
on conflict (id) do update set
  address = excluded.address,
  maps_url = excluded.maps_url,
  opening_hours = excluded.opening_hours,
  advance_booking_days = excluded.advance_booking_days,
  pickup_instructions = excluded.pickup_instructions,
  timezone = excluded.timezone;

-- 15 Tamil Nadu Supermarket Categories
insert into public.categories (name, slug, description, image_url, icon_name, display_order, is_active)
values
  ('Rice and Grains', 'rice-and-grains', 'Ponni, Idli Rice, Sona Masoori, and Aged Basmati staples.', '/images/products/rice.jpg', 'Wheat', 1, true),
  ('Dals and Pulses', 'dals-and-pulses', 'Farm-fresh Toor Dal, Urad Dal, Moong Dal, and Chana.', '/images/products/flour.jpg', 'ShoppingBasket', 2, true),
  ('Cooking Oils', 'cooking-oils', 'Cold-pressed Gingelly Oil, Groundnut Oil, and Sunflower Oil.', '/images/products/oil.jpg', 'Flame', 3, true),
  ('Spices and Masalas', 'spices-and-masalas', 'Salem Turmeric, Guntur Chilli, and aromatic Sambar Powder.', '/images/products/snacks.jpg', 'Sparkles', 4, true),
  ('Sugar and Salt', 'sugar-and-salt', 'Crystal Cane Sugar, Organic Palm Jaggery, and Rock Salt.', '/images/products/sugar.jpg', 'ShoppingBasket', 5, true),
  ('Atta and Flour', 'atta-and-flour', 'Stone-ground Whole Wheat Chakki Atta and Ragi Flour.', '/images/products/flour.jpg', 'Wheat', 6, true),
  ('Biscuits', 'biscuits', 'Crisp butter cookies, digestive biscuits, and cream packs.', '/images/products/biscuits.jpg', 'Coffee', 7, true),
  ('Chocolates', 'chocolates', 'Artisan dark chocolates, hazelnut bars, and gift packs.', '/images/products/biscuits.jpg', 'Sparkles', 8, true),
  ('Snacks', 'snacks', 'Roasted cashews, spiced mixtures, and crisp savoury bites.', '/images/products/snacks.jpg', 'Coffee', 9, true),
  ('Tea and Coffee', 'tea-and-coffee', 'Traditional Tamil Nadu Degree Filter Coffee and Nilgiri Tea.', '/images/products/biscuits.jpg', 'Coffee', 10, true),
  ('Milk and Dairy', 'milk-and-dairy', 'Fresh Aavin-grade milk, A2 Cow Ghee, curd, and paneer.', '/images/products/dairy.jpg', 'Milk', 11, true),
  ('Soaps and Personal Care', 'soaps-and-personal-care', 'Mysore sandal soaps, botanical shampoos, and grooming.', '/images/products/soap.jpg', 'Sparkles', 12, true),
  ('Detergents and Home Care', 'detergents-and-home-care', 'Concentrated liquid detergents and fabric care.', '/images/products/detergent.jpg', 'Home', 13, true),
  ('Household Essentials', 'household-essentials', 'Kitchen storage, cleaning tools, and daily utility supplies.', '/images/products/detergent.jpg', 'Home', 14, true),
  ('Beverages', 'beverages', 'Badam mix, rose milk syrup, fruit juices, and health drinks.', '/images/products/biscuits.jpg', 'Coffee', 15, true)
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  image_url = excluded.image_url,
  display_order = excluded.display_order;

-- Pickup Time Slots (Asia/Kolkata)
insert into public.pickup_slots (label, start_time, end_time, max_capacity, is_active, display_order)
values
  ('8:00 AM – 10:00 AM (Morning Express)', '08:00', '10:00', 15, true, 1),
  ('10:00 AM – 12:00 PM (Mid-Morning)', '10:00', '12:00', 20, true, 2),
  ('12:00 PM – 2:00 PM (Afternoon)', '12:00', '14:00', 15, true, 3),
  ('4:00 PM – 6:00 PM (Evening)', '16:00', '18:00', 25, true, 4),
  ('6:00 PM – 8:00 PM (Prime Evening)', '18:00', '20:00', 30, true, 5),
  ('8:00 PM – 9:30 PM (Late Pickup)', '20:00', '21:30', 15, true, 6)
on conflict do nothing;

insert into public.monthly_campaigns (title, subtitle, badge_text, banner_url, start_date, end_date, is_active)
values (
  'Tamil Nadu Mega Monthly Harvest Sale',
  'Order online & pick up fresh from our Coimbatore store counter. Zero delivery fees. Pay at store.',
  'Monthly Mega Edition',
  '/images/hero-banner.jpg',
  current_date - interval '5 days',
  current_date + interval '25 days',
  true
)
on conflict do nothing;

-- Realistic Tamil Nadu Supermarket Products
insert into public.products (
  name, brand, category_id, quantity_label, unit, stock_quantity, low_stock_threshold,
  description, image_url, original_price, offer_price, offer_start_date, offer_expiry_date,
  deal_tag, is_published, is_featured
)
select
  p.name, p.brand, c.id, p.quantity_label, p.unit, p.stock_qty, 10,
  p.description, p.image_url, p.original_price, p.offer_price,
  (current_date - interval '5 days')::date, (current_date + interval '25 days')::date,
  p.deal_tag, true, p.is_featured
from (
  values
    ('Thanjavur Aged Ponni Boiled Rice', 'Poonthalir Select', 'rice-and-grains', '10 kg', 'kg', 42, 'Silky, non-sticky Thanjavur Ponni rice ideal for daily South Indian meals.', '/images/products/rice.jpg', 780.00, 625.00, 'super_saver', true),
    ('Salem Soft Idli Rice', 'Cauvery Mills', 'rice-and-grains', '5 kg', 'kg', 55, 'Specially parboiled short-grain rice for pillowy idlis and crispy dosas.', '/images/products/rice.jpg', 340.00, 265.00, 'best_deal', true),
    ('Kurnool Sona Masoori Steam Rice', 'Golden Harvest', 'rice-and-grains', '10 kg', 'kg', 30, 'Lightweight aromatic daily rice with low starch.', '/images/products/rice.jpg', 690.00, 560.00, 'monthly_offer', false),
    ('Royal Reserve Aged Basmati Rice', 'Poonthalir Select', 'rice-and-grains', '5 kg', 'kg', 28, 'Extra-long slender grains aged 24 months for biryani and pulao.', '/images/products/rice.jpg', 799.00, 549.00, 'super_saver', true),
    ('Unpolished Farm Toor Dal (Thuvaram Paruppu)', 'Kongu Farms', 'dals-and-pulses', '1 kg', 'kg', 64, 'Stone-cleaned golden toor dal for rich, frothy sambar.', '/images/products/flour.jpg', 195.00, 152.00, 'best_deal', true),
    ('Whole White Urad Dal (Ulundhu)', 'Kongu Farms', 'dals-and-pulses', '1 kg', 'kg', 48, 'High-yield urad dal for fluffy idli and medu vada batter.', '/images/products/flour.jpg', 180.00, 144.00, 'monthly_offer', false),
    ('Cold-Pressed Virgin Sunflower Oil', 'GoldHarvest', 'cooking-oils', '1 Litre', 'litre', 70, 'Light, heart-friendly daily cooking oil fortified with Vitamins A & D.', '/images/products/oil.jpg', 185.00, 149.00, 'best_deal', true),
    ('Chekku Cold-Pressed Gingelly (Sesame) Oil', 'Idhayam Heritage', 'cooking-oils', '1 Litre', 'litre', 35, 'Traditional wooden-pressed gingelly oil with palm jaggery richness.', '/images/products/oil.jpg', 420.00, 349.00, 'todays_special', true),
    ('Erode Salem Turmeric Powder', 'SpiceVault TN', 'spices-and-masalas', '200 g', 'g', 80, 'High-curcumin pure Erode turmeric milled at cool temperatures.', '/images/products/snacks.jpg', 85.00, 62.00, 'monthly_offer', false),
    ('Guntur Stemless Chilli Powder', 'SpiceVault TN', 'spices-and-masalas', '200 g', 'g', 75, 'Vibrant red colour and balanced heat for authentic Tamil curries.', '/images/products/snacks.jpg', 110.00, 84.00, 'monthly_offer', false),
    ('Traditional Kongu Sambar Powder', 'Annapoorna Spices', 'spices-and-masalas', '250 g', 'g', 50, 'Slow-roasted coriander, red chilli, fenugreek, and curry leaf blend.', '/images/products/snacks.jpg', 145.00, 109.00, 'todays_special', true),
    ('Pure Sulphurless Crystal Sugar', 'Madhuram Gold', 'sugar-and-salt', '2 kg', 'kg', 90, 'Sparkling clean white cane sugar hygienically sealed.', '/images/products/sugar.jpg', 140.00, 98.00, 'monthly_offer', false),
    ('Udangudi Karupatti (Palm Jaggery)', 'Nellai Organics', 'sugar-and-salt', '500 g', 'g', 8, 'Pure mineral-rich palm jaggery blocks from Tiruchendur.', '/images/products/sugar.jpg', 240.00, 189.00, 'limited_time', true),
    ('Stone-Ground Chakki Whole Wheat Atta', 'Annapoorna Mills', 'atta-and-flour', '5 kg', 'kg', 40, '100% MP Sharbati wheat milled slow for soft chapatis.', '/images/products/flour.jpg', 360.00, 259.00, 'super_saver', true),
    ('Artisan Kashmiri Butter Biscuits', 'Imperial Bakehouse', 'biscuits', '400 g Tin', 'packet', 32, 'Crisp golden butter cookies with subtle cardamom notes.', '/images/products/biscuits.jpg', 280.00, 185.00, 'todays_special', true),
    ('Roasted Hazelnut Dark Chocolate', 'Velvet Cocoa', 'chocolates', '150 g Bar', 'piece', 45, '70% single-origin dark chocolate with roasted Piedmont hazelnuts.', '/images/products/biscuits.jpg', 260.00, 195.00, 'limited_time', false),
    ('Roasted Pepper Cashews & Almonds', 'Malabar Crown', 'snacks', '500 g', 'g', 22, 'Whole W180 cashews and California almonds lightly roasted.', '/images/products/snacks.jpg', 720.00, 499.00, 'limited_time', true),
    ('Kumbakonam Degree Filter Coffee Blend', 'Kaveri Roasters', 'tea-and-coffee', '500 g', 'g', 60, '80:20 Arabica-Peaberry & Chicory roast for thick frothy degree coffee.', '/images/products/biscuits.jpg', 350.00, 279.00, 'best_deal', true),
    ('Farm Fresh A2 Bilona Cow Ghee', 'Nilgiri Heritage', 'milk-and-dairy', '500 ml', 'ml', 24, 'Slow-churned cultured A2 cow ghee with golden granular aroma.', '/images/products/dairy.jpg', 540.00, 429.00, 'todays_special', true),
    ('Mysore Sandal & Saffron Luxury Soap', 'Kaveri Botanicals', 'soaps-and-personal-care', 'Pack of 4', 'packet', 50, 'Triple-milled moisturising bathing bars with pure sandalwood oil.', '/images/products/soap.jpg', 340.00, 219.00, 'best_deal', false),
    ('Ultra-Concentrate Liquid Detergent', 'SparklePro', 'detergents-and-home-care', '2 Litres', 'litre', 38, 'Deep-enzyme stain removal gentle on colours and hand wash.', '/images/products/detergent.jpg', 490.00, 329.00, 'super_saver', false),
    ('Stainless Steel Spice & Storage Canister Set', 'Poonthalir Home', 'household-essentials', 'Set of 3', 'piece', 18, 'Airtight food-grade steel containers for kitchen pantry.', '/images/products/detergent.jpg', 899.00, 649.00, 'limited_time', false),
    ('Nilgiri Badam & Saffron Milk Mix', 'Nilgiri Heritage', 'beverages', '500 g', 'g', 40, 'Instant almond & saffron milk powder enriched with cardamom.', '/images/products/biscuits.jpg', 320.00, 249.00, 'monthly_offer', false)
) as p(name, brand, cat_slug, quantity_label, unit, stock_qty, description, image_url, original_price, offer_price, deal_tag, is_featured)
join public.categories c on c.slug = p.cat_slug;

-- Additional Multi-Variant Tamil Nadu Example Product: Sakthi Chilli Powder
insert into public.products (
  name, brand, category_id, quantity_label, unit, stock_quantity, low_stock_threshold,
  description, image_url, original_price, offer_price, offer_start_date, offer_expiry_date,
  deal_tag, is_published, is_featured, has_variants
)
select
  'Sakthi Chilli Powder',
  'Sakthi Masala',
  id,
  '250 G – 1 KG',
  'g',
  100,
  10,
  'Authentic sun-dried Guntur chilli powder packed in multiple household weights.',
  '/images/products/snacks.jpg',
  100.00,
  95.00,
  (current_date - interval '5 days')::date,
  (current_date + interval '25 days')::date,
  'best_deal',
  true,
  true,
  true
from public.categories where slug = 'spices-and-masalas'
on conflict do nothing;

insert into public.product_variants (
  product_id, variant_name, weight_value, weight_unit, mrp_price, offer_price, stock_quantity, sku, is_active, display_order
)
select p.id, v.variant_name, v.weight_value, v.weight_unit, v.mrp_price, v.offer_price, v.stock_qty, v.sku, true, v.disp_order
from public.products p
cross join (
  values
    ('1 KG', '1', 'KG', 400.00, 360.00, 20, 'SAK-CHL-1KG', 1),
    ('500 G', '500', 'G', 200.00, 185.00, 30, 'SAK-CHL-500G', 2),
    ('250 G', '250', 'G', 100.00, 95.00, 50, 'SAK-CHL-250G', 3)
) as v(variant_name, weight_value, weight_unit, mrp_price, offer_price, stock_qty, sku, disp_order)
where p.name = 'Sakthi Chilli Powder';

