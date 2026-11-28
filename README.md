# POONTHALIR SUPERMARKET – Online Ordering & Store Pickup Platform

A luxury black-and-gold, mobile-first supermarket ordering and store pickup booking application tailored for Tamil Nadu supermarket shoppers.

## Business Rules

- **Store Pickup Only**: No delivery address fields, shipping charges, or home delivery options.
- **Pay at Store Only**: Customers pay directly at **POONTHALIR SUPERMARKET** when collecting their order (`Pending Payment`, `Paid at Store`, `Refunded`).
- **Guest Checkout**: No customer registration or login required. Requires customer full name + validated 10-digit Indian mobile number (`^[6-9]\d{9}$`).
- **Strict Admin Separation**: Zero admin links or management controls appear anywhere in customer-facing pages. Access `/admin` directly for authenticated staff management.

## Customer Pages

- `/` — Home (Brand hero, search bar, store pickup steps, 15 Tamil Nadu categories, featured products, best deals, special offers, recently added products, contact)
- `/offers` — Monthly Mega Offers
- `/products` — All Products (search, category filter, price/discount sorting)
- `/products/:id` — Product Details (MRP, offer price, discount %, unit & stock, Add to Cart)
- `/categories` — All 15 Tamil Nadu Supermarket Categories
- `/cart` — Shopping Cart
- `/checkout` — Store Pickup Date & Time Slot Booking (`Asia/Kolkata` IST) + Guest Details
- `/order-confirmation/:orderNumber` — Order Confirmation & Pickup Counter Details
- `/track-order` — Guest Order Tracking (requires Order ID + Mobile Number)

## Protected Admin Dashboard (`/admin`)

- **Overview**: Total products, active offers, new orders, today's pickup orders, pending orders, ready-for-pickup orders, collected orders, low stock alerts.
- **Pickup Orders**: Search by order #, name, or mobile; filter by date & status; view item price snapshots; accept, prepare, mark ready, mark collected & paid at store, or cancel (auto-restores stock & slot capacity).
- **Products & Stock**: Full CRUD, image upload/replace, MRP/offer price with auto discount %, units (`kg`, `g`, `litre`, `ml`, `packet`, `piece`), stock & low-stock alerts.
- **Pickup Slots & Holidays**: Configure time slots, max capacities, enable/disable slots, inspect daily bookings, and block holiday dates.
- **Campaigns, Categories & Settings**: Monthly campaign banners, 15 categories, store hours, and advance booking window.

## Supabase Setup

1. Create a Supabase project and run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql).
2. Run [`supabase/migrations/002_ordering_pickup_system.sql`](supabase/migrations/002_ordering_pickup_system.sql) for orders, pickup slots, holidays, atomic `create_pickup_order` RPC, and privacy-safe RLS.
3. Run [`supabase/seed.sql`](supabase/seed.sql) for the Tamil Nadu supermarket catalogue and pickup slots.
4. Create an admin user in Supabase Auth and insert their UUID into `public.admin_users`.
5. Configure `.env` from `.env.example` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).

## Running Locally (Companion SQLite Server)

```bash
npm install
npm run api
# In another terminal:
npm run dev
```

Configure `ADMIN_USERNAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in `.env` for initial administrator provisioning.
