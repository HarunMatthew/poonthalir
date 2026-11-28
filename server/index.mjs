import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import {
  evaluateCartPricing,
  generateReferralCode,
  normalizePromo,
  tierForLifetimePoints,
} from './helpers.mjs';
import { createDatabase } from './db.mjs';
import { initSchema, seedInitialData } from './initDb.mjs';
import { createBetterAuth } from './auth.mjs';
import {
  deleteCloudinaryImage,
  isCloudinaryConfigured,
  uploadImageToCloudinary,
  validateImageDataUrl,
} from './cloudinary.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || process.env.API_PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const DB_PATH = path.join(__dirname, 'poonthalir.db');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const AUTH_SECRET =
  process.env.BETTER_AUTH_SECRET ||
  process.env.LOCAL_AUTH_SECRET ||
  crypto.createHash('sha256').update(__dirname + '-poonthalir-local-dev').digest('hex');

const BETTER_AUTH_URL =
  process.env.BETTER_AUTH_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  `http://127.0.0.1:${PORT}`;

const db = createDatabase({ dbPath: DB_PATH });

function getIstNow() {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(formatter.formatToParts(new Date()).map((p) => [p.type, p.value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const hour = parts.hour === '24' ? '00' : parts.hour;
  const time = `${hour}:${parts.minute}:${parts.second}`;
  return { date, time };
}

function addMinutesToTime(hhmmss, minutesToAdd) {
  const [h, m] = hhmmss.split(':').map(Number);
  const total = h * 60 + m + minutesToAdd;
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}:00`;
}

function addDaysToIso(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, original] = String(stored).split(':');
  if (!salt || !original) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(original, 'hex');
  if (candidate.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(candidate, originalBuf);
}

function signToken(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', AUTH_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

await initSchema(db);
await seedInitialData(db, { getIstNow, addDaysToIso, hashPassword });
const IS_PROD = process.env.NODE_ENV === 'production';

function buildAllowedOrigins() {
  const extra = String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const devOrigins = IS_PROD
    ? []
    : [
        'http://127.0.0.1:5173',
        'http://localhost:5173',
        'http://127.0.0.1:8787',
        'http://localhost:8787',
      ];
  return [
    ...new Set(
      [
        BETTER_AUTH_URL,
        process.env.RENDER_EXTERNAL_URL,
        process.env.FRONTEND_URL,
        ...extra,
        ...devOrigins,
      ]
        .filter(Boolean)
        .map((o) => o.replace(/\/+$/, ''))
    ),
  ];
}

const ALLOWED_ORIGINS = buildAllowedOrigins();

const { auth: betterAuthInstance, handler: betterAuthHandler, getSessionFromReq } = createBetterAuth(db, {
  secret: AUTH_SECRET,
  baseURL: BETTER_AUTH_URL,
  allowedOrigins: ALLOWED_ORIGINS,
});


// ============================================================================
// SERVER-SIDE WHATSAPP DISPATCHER (Never exposes tokens)
// ============================================================================
function buildLocalizedWhatsAppPreview(order, items, eventType) {
  const lang = order.preferred_language || 'en';
  const itemLines = items
    .map((i) => `• ${i.product_name} (${i.variant_name || i.unit_label}) × ${i.quantity} = ₹${i.line_total}`)
    .join('\n');

  const statusMap = {
    en: {
      order_created: 'Order Received',
      accepted: 'Accepted by Store',
      preparing: 'Preparing your items',
      ready_for_pickup: 'Ready for Pickup at Counter',
      pickup_reminder: 'Friendly Pickup Reminder — Please collect your order during your booked slot',
      cancelled: 'Order Cancelled',
    },
    ta: {
      order_created: 'ஆர்டர் பெறப்பட்டது',
      accepted: 'கடையால் ஏற்றுக்கொள்ளப்பட்டது',
      preparing: 'பொருட்கள் தயார் செய்யப்படுகின்றன',
      ready_for_pickup: 'கவுண்டரில் பெறத் தயார்',
      pickup_reminder: 'பிக்கப் நினைவூட்டல் — உங்கள் ஆர்டரை உரிய நேரத்தில் பெற்றுக்கொள்ளவும்',
      cancelled: 'ஆர்டர் ரத்து செய்யப்பட்டது',
    },
    hi: {
      order_created: 'ऑर्डर प्राप्त हुआ',
      accepted: 'स्टोर द्वारा स्वीकृत',
      preparing: 'ऑर्डर तैयार हो रहा है',
      ready_for_pickup: 'काउंटर पर पिकअप के लिए तैयार',
      pickup_reminder: 'पिकअप अनुस्मारक — कृपया अपने बुक किए गए समय पर ऑर्डर प्राप्त करें',
      cancelled: 'ऑर्डर रद्द कर दिया गया',
    },
  };
  const statusText = statusMap[lang]?.[eventType] || statusMap.en[eventType] || eventType;

  if (lang === 'ta') {
    return `POONTHALIR SUPERMART\nவணக்கம் ${order.customer_name},\nஆர்டர் எண்: ${order.order_number}\nநிலை: ${statusText}\n\nபொருட்கள்:\n${itemLines}\n\nமொத்தம்: ₹${order.total_amount}\nபிக்கப் தேதி: ${order.pickup_date}\nநேரம்: ${order.pickup_slot_label}\nகட்டணம்: கடையில் செலுத்தவும்`;
  }
  if (lang === 'hi') {
    return `POONTHALIR SUPERMART\nनमस्ते ${order.customer_name},\nऑर्डर आईडी: ${order.order_number}\nस्थिति: ${statusText}\n\nआइटम:\n${itemLines}\n\nकुल राशि: ₹${order.total_amount}\nपिकअप तारीख: ${order.pickup_date}\nसमय: ${order.pickup_slot_label}\nभुगतान: स्टोर पर भुगतान करें`;
  }
  return `POONTHALIR SUPERMART\nHello ${order.customer_name},\nOrder ID: ${order.order_number}\nStatus: ${statusText}\n\nItems:\n${itemLines}\n\nOrder Total: ₹${order.total_amount}\nPickup Date: ${order.pickup_date}\nPickup Time: ${order.pickup_slot_label}\nPayment: Pay at Store`;
}

async function sendViaMetaCloudApi({ to, templateName, lang, bodyParams, textFallback }) {
  const waToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!waToken || !waPhoneId) {
    return {
      status: 'failed',
      providerId: null,
      errorMsg:
        'WhatsApp Business Cloud API credentials (WHATSAPP_ACCESS_TOKEN & WHATSAPP_PHONE_NUMBER_ID) are not configured on the server.',
    };
  }
  try {
    const payload = bodyParams
      ? {
          messaging_product: 'whatsapp',
          to,
          type: 'template',
          template: {
            name: templateName,
            language: { code: lang },
            components: [{ type: 'body', parameters: bodyParams.map((text) => ({ type: 'text', text })) }],
          },
        }
      : { messaging_product: 'whatsapp', to, type: 'text', text: { body: textFallback } };

    const graphRes = await fetch(`https://graph.facebook.com/v21.0/${waPhoneId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${waToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const graphJson = await graphRes.json().catch(() => ({}));
    if (graphRes.ok) {
      return { status: 'sent', providerId: graphJson?.messages?.[0]?.id || null, errorMsg: null };
    }
    return {
      status: 'failed',
      providerId: null,
      errorMsg: graphJson?.error?.message || `WhatsApp Cloud API returned HTTP ${graphRes.status}`,
    };
  } catch (err) {
    return { status: 'failed', providerId: null, errorMsg: err?.message || 'Network error calling WhatsApp Cloud API' };
  }
}

async function dispatchWhatsAppNotification(orderId, eventType, forceRetry = false) {
  const settings = (await db.get('SELECT * FROM store_settings WHERE id = 1'));
  const order = (await db.get('SELECT * FROM customer_orders WHERE id = ?', orderId));
  if (!order) throw new Error('Order not found');
  if (!settings?.whatsapp_notifications_enabled || !order.whatsapp_consent) return null;

  const existing = (await db.get('SELECT * FROM whatsapp_notifications WHERE order_id = ? AND event_type = ?', orderId, eventType));

  if (existing && (existing.status === 'sent' || existing.status === 'delivered') && !forceRetry) {
    return existing;
  }

  const items = (await db.all('SELECT * FROM order_items WHERE order_id = ?', orderId));
  const lang = order.preferred_language || 'en';
  const templateName =
    lang === 'ta'
      ? settings.whatsapp_template_ta || 'poonthalir_order_update_ta'
      : lang === 'hi'
      ? settings.whatsapp_template_hi || 'poonthalir_order_update_hi'
      : settings.whatsapp_template_en || 'poonthalir_order_update_en';

  const preview = buildLocalizedWhatsAppPreview(order, items, eventType);
  const recipient = `91${order.customer_mobile}`;
  const itemSummary = items.map((i) => `${i.product_name} (${i.variant_name || i.unit_label}) x${i.quantity}`).join(', ');

  const result = await sendViaMetaCloudApi({
    to: recipient,
    templateName,
    lang,
    bodyParams: [
      order.customer_name,
      order.order_number,
      itemSummary,
      `₹${order.total_amount}`,
      `${order.pickup_date} (${order.pickup_slot_label})`,
      eventType,
    ],
  });

  if (existing) {
    (await db.run(`UPDATE whatsapp_notifications SET
        language = ?, recipient_mobile = ?, template_name = ?, message_preview = ?,
        status = ?, provider_message_id = ?, error_message = ?,
        attempts = attempts + 1, updated_at = datetime('now')
       WHERE id = ?`, lang, recipient, templateName, preview, result.status, result.providerId, result.errorMsg, existing.id));
    return (await db.get('SELECT * FROM whatsapp_notifications WHERE id = ?', existing.id));
  }

  const notifId = crypto.randomUUID();
  (await db.run(`INSERT INTO whatsapp_notifications (
      id, order_id, event_type, language, recipient_mobile, template_name,
      message_preview, status, provider_message_id, error_message, attempts
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`, notifId, orderId, eventType, lang, recipient, templateName, preview, result.status, result.providerId, result.errorMsg));

  return (await db.get('SELECT * FROM whatsapp_notifications WHERE id = ?', notifId));
}

async function dispatchStandaloneWhatsApp({ eventType, mobile, lang, message }) {
  const settings = (await db.get('SELECT * FROM store_settings WHERE id = 1'));
  const cleanMob = String(mobile || '').replace(/[^0-9]/g, '').slice(-10);
  const recipient = `91${cleanMob}`;
  const useLang = ['en', 'ta', 'hi'].includes(lang) ? lang : 'en';
  const templateName =
    useLang === 'ta'
      ? settings?.whatsapp_template_ta || 'poonthalir_order_update_ta'
      : useLang === 'hi'
      ? settings?.whatsapp_template_hi || 'poonthalir_order_update_hi'
      : settings?.whatsapp_template_en || 'poonthalir_order_update_en';

  const result = await sendViaMetaCloudApi({
    to: recipient,
    templateName,
    lang: useLang,
    textFallback: message,
  });

  const id = crypto.randomUUID();
  (await db.run(`INSERT INTO whatsapp_notifications (
      id, order_id, event_type, language, recipient_mobile, template_name,
      message_preview, status, provider_message_id, error_message, attempts
    ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, 1)`, id, eventType, useLang, recipient, templateName, message, result.status, result.providerId, result.errorMsg));

  return (await db.get('SELECT * FROM whatsapp_notifications WHERE id = ?', id));
}

function sendJson(res, status, data) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(status).json(data);
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') {
    return req.body;
  }
  return {};
}

function normalizeSettings(row) {
  if (!row) return row;
  return {
    ...row,
    whatsapp_notifications_enabled: Boolean(row.whatsapp_notifications_enabled),
    minimum_order_value: Number(row.minimum_order_value || 0),
    loyalty_enabled: Boolean(row.loyalty_enabled),
    loyalty_points_per_100: Number(row.loyalty_points_per_100 ?? 5),
    loyalty_point_value_inr: Number(row.loyalty_point_value_inr ?? 1),
    loyalty_max_redeem_percent: Number(row.loyalty_max_redeem_percent ?? 25),
    loyalty_min_redeem_points: Number(row.loyalty_min_redeem_points ?? 20),
    referral_bonus_points: Number(row.referral_bonus_points ?? 50),
    birthday_coupon_discount: Number(row.birthday_coupon_discount ?? 10),
  };
}

function normalizeCategory(row) {
  return { ...row, is_active: Boolean(row.is_active) };
}

function normalizeVariant(row, includeAdminFields = false) {
  const base = {
    id: row.id,
    product_id: row.product_id,
    variant_name: row.variant_name,
    weight_value: row.weight_value,
    weight_unit: row.weight_unit,
    mrp_price: Number(row.mrp_price),
    offer_price: Number(row.offer_price),
    discount_percentage: Number(row.discount_percentage),
    stock_quantity: Number(row.stock_quantity),
    low_stock_threshold: Number(row.low_stock_threshold ?? 10),
    sku: row.sku,
    barcode: row.barcode,
    expiry_date: row.expiry_date || null,
    image_url: row.image_url,
    offer_start_date: row.offer_start_date,
    offer_expiry_date: row.offer_expiry_date,
    is_active: Boolean(row.is_active),
    display_order: Number(row.display_order || 0),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
  if (includeAdminFields) {
    base.cost_price = row.cost_price !== null && row.cost_price !== undefined ? Number(row.cost_price) : null;
  }
  return base;
}

async function hydrateProducts(products, { onlyActiveVariants = false, includeAdminFields = false } = {}) {
  if (!products.length) return [];
  const allVariants = onlyActiveVariants
    ? await db.all('SELECT * FROM product_variants WHERE is_active = 1 ORDER BY display_order ASC, mrp_price DESC')
    : await db.all('SELECT * FROM product_variants ORDER BY display_order ASC, mrp_price DESC');

  const variantsByProduct = {};
  for (const v of allVariants) {
    if (!variantsByProduct[v.product_id]) variantsByProduct[v.product_id] = [];
    variantsByProduct[v.product_id].push(normalizeVariant(v, includeAdminFields));
  }

  const reviewMap = Object.fromEntries(
    (
      await db.all(
        `SELECT product_id, ROUND(AVG(rating), 1) AS avg_rating, COUNT(*) AS cnt
         FROM product_reviews WHERE is_approved = 1 GROUP BY product_id`
      )
    ).map((r) => [r.product_id, { avg: Number(r.avg_rating), cnt: Number(r.cnt) }])
  );

  const salesMap = Object.fromEntries(
    (
      await db.all(
        `SELECT oi.product_id, SUM(oi.quantity) AS qty
         FROM order_items oi
         JOIN customer_orders o ON o.id = oi.order_id
         WHERE o.order_status <> 'cancelled' AND oi.product_id IS NOT NULL
         GROUP BY oi.product_id`
      )
    ).map((s) => [s.product_id, Number(s.qty)])
  );

  return products.map((row) => {
    const rev = reviewMap[row.id];
    const obj = {
      id: row.id,
      name: row.name,
      name_ta: row.name_ta,
      name_hi: row.name_hi,
      brand: row.brand,
      category_id: row.category_id,
      category_name: row.category_name,
      category_name_ta: row.category_name_ta,
      category_name_hi: row.category_name_hi,
      category_slug: row.category_slug,
      quantity_label: row.quantity_label,
      unit: row.unit,
      stock_quantity: Number(row.stock_quantity),
      low_stock_threshold: Number(row.low_stock_threshold),
      sku: row.sku || null,
      barcode: row.barcode || null,
      expiry_date: row.expiry_date || null,
      rating_avg: rev?.avg || 0,
      rating_count: rev?.cnt || 0,
      sales_count: salesMap[row.id] || 0,
      description: row.description,
      description_ta: row.description_ta,
      description_hi: row.description_hi,
      image_url: row.image_url,
      original_price: Number(row.original_price),
      offer_price: Number(row.offer_price),
      discount_percentage: Number(row.discount_percentage),
      offer_start_date: row.offer_start_date,
      offer_expiry_date: row.offer_expiry_date,
      deal_tag: row.deal_tag,
      is_published: Boolean(row.is_published),
      is_featured: Boolean(row.is_featured),
      has_variants: Boolean(row.has_variants),
      variants: variantsByProduct[row.id] || [],
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
    if (includeAdminFields) {
      obj.cost_price = row.cost_price !== null && row.cost_price !== undefined ? Number(row.cost_price) : null;
      obj.supplier_id = row.supplier_id || null;
    }
    return obj;
  });
}

function normalizeCampaign(row) {
  return { ...row, is_active: Boolean(row.is_active) };
}
function normalizeSlot(row) {
  return { ...row, is_active: Boolean(row.is_active) };
}
function normalizeHoliday(row) {
  return { ...row, is_closed: Boolean(row.is_closed) };
}

async function requireAdmin(req, res) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const session = verifyToken(token);
  if (!session || !session.sub || session.type !== 'admin') {
    sendJson(res, 401, { error: 'Unauthorized. Please log in as an administrator.' });
    return null;
  }
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const revoked = await db.get('SELECT token_hash FROM revoked_tokens WHERE token_hash = ?', tokenHash);
  if (revoked) {
    sendJson(res, 401, { error: 'Session expired or logged out. Please sign in again.' });
    return null;
  }
  const admin = (await db.get('SELECT id, username, email, full_name, role, is_active, created_at FROM admin_users WHERE id = ? AND is_active = 1', session.sub));
  if (!admin || !['super_admin', 'admin', 'editor'].includes(admin.role)) {
    sendJson(res, 403, { error: 'Access denied. Admin account is inactive or unauthorized.' });
    return null;
  }
  return { ...admin, is_active: Boolean(admin.is_active) };
}

function slugify(text) {
  return String(text || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

async function getSlotAvailabilityForDate(pickupDate) {
  const { date: todayIst, time: timeIst } = getIstNow();
  const cutoffTime = addMinutesToTime(timeIst, 30);
  const holiday = (await db.get('SELECT * FROM store_holidays WHERE holiday_date = ? AND is_closed = 1', pickupDate));
  const isHoliday = Boolean(holiday);
  const slots = (await db.all('SELECT * FROM pickup_slots WHERE is_active = 1 ORDER BY display_order ASC, start_time ASC'));
  const counts = (await db.all(`SELECT pickup_slot_id, COUNT(*) AS cnt FROM pickup_bookings WHERE pickup_date = ? AND status = 'booked' GROUP BY pickup_slot_id`, pickupDate));
  const countMap = Object.fromEntries(counts.map((c) => [c.pickup_slot_id, Number(c.cnt)]));

  return slots.map((s) => {
    const bookedCount = countMap[s.id] || 0;
    const endFormatted = s.end_time.length === 5 ? `${s.end_time}:00` : s.end_time;
    const isExpired = pickupDate < todayIst || (pickupDate === todayIst && endFormatted <= cutoffTime);
    const remaining = Math.max(0, Number(s.max_capacity) - bookedCount);
    return {
      id: s.id,
      label: s.label,
      start_time: s.start_time,
      end_time: s.end_time,
      max_capacity: Number(s.max_capacity),
      booked_count: bookedCount,
      remaining_capacity: remaining,
      is_expired: isExpired,
      is_available: !isHoliday && !isExpired && remaining > 0,
    };
  });
}

async function attachItemsToOrders(orders, includeNotifications = false) {
  if (!orders.length) return [];
  const results = [];
  for (const o of orders) {
    const items = await db.all('SELECT * FROM order_items WHERE order_id = ?', o.id);
    const status_history = await db.all('SELECT * FROM order_status_history WHERE order_id = ? ORDER BY created_at ASC', o.id);
    const notifications = includeNotifications
      ? await db.all('SELECT * FROM whatsapp_notifications WHERE order_id = ? ORDER BY created_at DESC', o.id)
      : null;
    results.push({
      ...o,
      whatsapp_consent: Boolean(o.whatsapp_consent),
      cancellation_requested: Boolean(o.cancellation_requested),
      promo_discount: Number(o.promo_discount || 0),
      loyalty_points_used: Number(o.loyalty_points_used || 0),
      loyalty_discount: Number(o.loyalty_discount || 0),
      loyalty_points_earned: Number(o.loyalty_points_earned || 0),
      refund_amount: Number(o.refund_amount || 0),
      future_meta: (() => {
        try {
          return JSON.parse(o.future_meta || '{}');
        } catch {
          return {};
        }
      })(),
      items,
      status_history,
      ...(notifications ? { notifications } : {}),
    });
  }
  return results;
}

async function syncProductSummaryFromVariants(productId, executor = db) {
  const variants = await executor.all('SELECT * FROM product_variants WHERE product_id = ? AND is_active = 1', productId);
  if (!variants.length) return;
  let totalStock = 0;
  let minOffer = Infinity;
  let minMrp = 0;
  for (const v of variants) {
    totalStock += Number(v.stock_quantity);
    if (Number(v.offer_price) < minOffer) {
      minOffer = Number(v.offer_price);
      minMrp = Number(v.mrp_price);
    }
  }
  const disc = Math.round(((minMrp - minOffer) / minMrp) * 100);
  const label = variants.length === 1 ? variants[0].variant_name : `${variants[variants.length - 1].variant_name} – ${variants[0].variant_name}`;
  await executor.run(
    `UPDATE products SET original_price = ?, offer_price = ?, discount_percentage = ?, stock_quantity = ?, quantity_label = ?, updated_at = datetime('now') WHERE id = ?`,
    minMrp, minOffer, disc, totalStock, label, productId
  );
}

async function recordStockMovement({ productId, variantId, movementType, quantityDelta, stockAfter, reason, referenceId, adminEmail }, executor = db) {
  await executor.run(
    `INSERT INTO stock_movements (id, product_id, variant_id, movement_type, quantity_delta, stock_after, reason, reference_id, admin_email)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    crypto.randomUUID(), productId, variantId || null, movementType, quantityDelta, Math.max(0, stockAfter), reason || null, referenceId || null, adminEmail || null
  );
}

async function recordProductActivity({ productId, action, summary, adminEmail }, executor = db) {
  await executor.run(
    `INSERT INTO product_activity_logs (id, product_id, action, summary, admin_email) VALUES (?, ?, ?, ?, ?)`,
    crypto.randomUUID(), productId, action, summary, adminEmail || null
  );
}

async function saveProductVariants(productId, variantsInput, executor = db) {
  const existingRows = await executor.all('SELECT id FROM product_variants WHERE product_id = ?', productId);
  const existingIds = new Set(existingRows.map((r) => r.id));
  const incomingIds = new Set();

  const insertSql = `
    INSERT INTO product_variants (
      id, product_id, variant_name, weight_value, weight_unit,
      mrp_price, offer_price, cost_price, discount_percentage, stock_quantity, low_stock_threshold,
      sku, barcode, expiry_date, image_url, offer_start_date, offer_expiry_date,
      is_active, display_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  const updateSql = `
    UPDATE product_variants SET
      variant_name = ?, weight_value = ?, weight_unit = ?,
      mrp_price = ?, offer_price = ?, cost_price = ?, discount_percentage = ?, stock_quantity = ?, low_stock_threshold = ?,
      sku = ?, barcode = ?, expiry_date = ?, image_url = ?, offer_start_date = ?, offer_expiry_date = ?,
      is_active = ?, display_order = ?, updated_at = datetime('now')
    WHERE id = ? AND product_id = ?
  `;

  for (let idx = 0; idx < variantsInput.length; idx += 1) {
    const v = variantsInput[idx];
    const mrp = Number(v.mrp_price);
    const offer = Number(v.offer_price);
    const cost = v.cost_price !== null && v.cost_price !== undefined && v.cost_price !== '' ? Number(v.cost_price) : null;
    const stock = Math.max(0, Math.floor(Number(v.stock_quantity ?? 0)));
    const lowThresh = Math.max(0, Math.floor(Number(v.low_stock_threshold ?? 10)));
    const disc = Math.round(((mrp - offer) / mrp) * 100);
    const wVal = String(v.weight_value || '').trim();
    const wUnit = String(v.weight_unit || 'KG').trim().toUpperCase();
    const vName = String(v.variant_name || `${wVal} ${wUnit}`).trim();
    const isAct = v.is_active === false ? 0 : 1;

    if (v.id && existingIds.has(v.id)) {
      incomingIds.add(v.id);
      await executor.run(
        updateSql,
        vName, wVal || vName, wUnit, mrp, offer, cost, disc, stock, lowThresh,
        v.sku ? String(v.sku).trim() : null,
        v.barcode ? String(v.barcode).trim() : null,
        v.expiry_date || null,
        v.image_url ? String(v.image_url).trim() : null,
        v.offer_start_date || null,
        v.offer_expiry_date || null,
        isAct,
        Number(v.display_order ?? idx + 1),
        v.id,
        productId
      );
    } else {
      const newId = crypto.randomUUID();
      incomingIds.add(newId);
      await executor.run(
        insertSql,
        newId, productId, vName, wVal || vName, wUnit, mrp, offer, cost, disc, stock, lowThresh,
        v.sku ? String(v.sku).trim() : null,
        v.barcode ? String(v.barcode).trim() : null,
        v.expiry_date || null,
        v.image_url ? String(v.image_url).trim() : null,
        v.offer_start_date || null,
        v.offer_expiry_date || null,
        isAct,
        Number(v.display_order ?? idx + 1)
      );
    }
  }

  for (const oldId of existingIds) {
    if (!incomingIds.has(oldId)) {
      const refCount = (await executor.get('SELECT COUNT(*) AS cnt FROM order_items WHERE variant_id = ?', oldId)).cnt;
      if (refCount > 0) {
        await executor.run('UPDATE product_variants SET is_active = 0 WHERE id = ?', oldId);
      } else {
        await executor.run('DELETE FROM product_variants WHERE id = ?', oldId);
      }
    }
  }
}

async function resolveCartItemsFromDb(items, todayIst, executor = db) {
  const resolved = [];
  let subtotal = 0;
  for (const item of items) {
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty <= 0) throw new Error('Invalid item quantity.');
    const product = await executor.get('SELECT * FROM products WHERE id = ? AND is_published = 1', String(item.product_id || ''));
    if (!product) throw new Error('One or more items in your cart are no longer available.');

    const variantId = item.variant_id ? String(item.variant_id) : null;
    if (variantId || product.has_variants) {
      if (!variantId) throw new Error(`Please select a weight/pack variant for "${product.name}".`);
      const variant = await executor.get('SELECT * FROM product_variants WHERE id = ? AND product_id = ? AND is_active = 1', variantId, product.id);
      if (!variant) throw new Error(`Selected variant for "${product.name}" is no longer available.`);
      if (variant.offer_expiry_date && variant.offer_expiry_date < todayIst) {
        throw new Error(`Offer for "${product.name} (${variant.variant_name})" has expired.`);
      }
      if (Number(variant.stock_quantity) < qty) {
        throw new Error(`Insufficient stock for "${product.name} (${variant.variant_name})". Only ${variant.stock_quantity} remaining.`);
      }
      const lineTotal = Number((Number(variant.offer_price) * qty).toFixed(2));
      subtotal = Number((subtotal + lineTotal).toFixed(2));
      resolved.push({ product, variant, qty, lineTotal });
    } else {
      if (Number(product.stock_quantity) < qty) {
        throw new Error(`Insufficient stock for "${product.name}". Only ${product.stock_quantity} remaining.`);
      }
      const lineTotal = Number((Number(product.offer_price) * qty).toFixed(2));
      subtotal = Number((subtotal + lineTotal).toFixed(2));
      resolved.push({ product, variant: null, qty, lineTotal });
    }
  }
  return { resolvedItems: resolved, subtotal };
}

async function getOrCreateLoyaltyAccount({ mobile, name, referralCodeUsed, birthdayMmdd }, executor = db) {
  let account = await executor.get('SELECT * FROM loyalty_accounts WHERE customer_mobile = ?', mobile);
  if (!account) {
    const id = crypto.randomUUID();
    const myCode = generateReferralCode(mobile);
    let referrerMobile = null;
    if (referralCodeUsed) {
      const refOwner = await executor.get('SELECT * FROM loyalty_accounts WHERE upper(referral_code) = ?', String(referralCodeUsed).trim().toUpperCase());
      if (refOwner && refOwner.customer_mobile !== mobile) {
        referrerMobile = refOwner.customer_mobile;
      }
    }
    await executor.run(
      `INSERT INTO loyalty_accounts (id, customer_mobile, customer_name, points_balance, lifetime_points, tier, birthday_mmdd, referral_code, referred_by_mobile)
       VALUES (?, ?, ?, 0, 0, 'bronze', ?, ?, ?)`,
      id, mobile, name, birthdayMmdd || null, myCode, referrerMobile
    );
    account = await executor.get('SELECT * FROM loyalty_accounts WHERE id = ?', id);
  } else if (birthdayMmdd && !account.birthday_mmdd) {
    await executor.run(`UPDATE loyalty_accounts SET birthday_mmdd = ?, updated_at = datetime('now') WHERE id = ?`, birthdayMmdd, account.id);
    account = await executor.get('SELECT * FROM loyalty_accounts WHERE id = ?', account.id);
  }
  return account;
}

const app = express();
app.set('trust proxy', 1);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      if (ALLOWED_ORIGINS.includes(normalized)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  })
);

function createRateLimiter({ windowMs, max, keyPrefix }) {
  const hits = new Map();
  return function checkRateLimit(req, res) {
    const now = Date.now();
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${clientIp}`;
    const entry = hits.get(key);
    if (!entry || now > entry.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      if (hits.size > 5000) {
        for (const [k, v] of hits.entries()) {
          if (now > v.resetAt) hits.delete(k);
        }
      }
      return true;
    }
    entry.count += 1;
    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      sendJson(res, 429, { error: 'Too many requests. Please try again later.' });
      return false;
    }
    return true;
  };
}

const WINDOW_15M = 15 * 60 * 1000;
const limitAdminLogin = createRateLimiter({ windowMs: WINDOW_15M, max: 10, keyPrefix: 'admin_login' });
const limitCustomerLogin = createRateLimiter({ windowMs: WINDOW_15M, max: 15, keyPrefix: 'cust_login' });
const limitCustomerRegister = createRateLimiter({ windowMs: WINDOW_15M, max: 10, keyPrefix: 'cust_reg' });
const limitOrderCreate = createRateLimiter({ windowMs: WINDOW_15M, max: 20, keyPrefix: 'order_create' });
const limitOrderTrack = createRateLimiter({ windowMs: WINDOW_15M, max: 30, keyPrefix: 'order_track' });

// Mount Better Auth before express.json() so it handles its own raw body parsing
app.all(/^\/api\/auth\/better(\/.*)?$/, (req, res) => betterAuthHandler(req, res));

app.use(express.json({ limit: '8mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

app.use(async (req, res, next) => {
  if (!req.path.startsWith('/api')) return next();
  const url = new URL(req.originalUrl || req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const method = req.method || 'GET';

  try {
    if (pathname === '/api/health' && method === 'GET') {
      try {
        const health = await db.healthCheck();
        return sendJson(res, 200, {
          ok: true,
          mode: health.mode,
          cloudinary: isCloudinaryConfigured(),
          betterAuth: true,
          uptime: Math.round(process.uptime()),
        });
      } catch (healthErr) {
        return sendJson(res, 503, { ok: false, error: healthErr?.message || 'Database unavailable' });
      }
    }

    // Customer Better Auth endpoints (alongside guest checkout)
    if (pathname === '/api/customer/auth/register' && method === 'POST') {
      if (!limitCustomerRegister(req, res)) return;
      const body = await readBody(req);
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const mobile = String(body.mobile || '').replace(/[^0-9]/g, '');
      if (!name || !email || password.length < 6) {
        return sendJson(res, 400, { error: 'Name, valid email, and password (min 6 chars) are required.' });
      }
      if (mobile && !/^[6-9]\d{9}$/.test(mobile)) {
        return sendJson(res, 400, { error: 'Please enter a valid 10-digit Indian mobile number.' });
      }
      const result = await betterAuthInstance.api.signUpEmail({
        body: { name, email, password, mobile: mobile || undefined },
        asResponse: true,
      });
      const setCookie = result.headers.getSetCookie?.() || [];
      if (setCookie.length) res.setHeader('Set-Cookie', setCookie);
      const data = await result.json().catch(() => ({}));
      if (!result.ok) return sendJson(res, result.status, { error: data.message || 'Registration failed.' });
      if (mobile) {
        await getOrCreateLoyaltyAccount({ mobile, name });
      }
      return sendJson(res, 201, { user: data.user, token: data.token });
    }

    if (pathname === '/api/customer/auth/login' && method === 'POST') {
      if (!limitCustomerLogin(req, res)) return;
      const body = await readBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!email || !password) {
        return sendJson(res, 400, { error: 'Email and password are required.' });
      }
      const result = await betterAuthInstance.api.signInEmail({
        body: { email, password },
        asResponse: true,
      });
      const setCookie = result.headers.getSetCookie?.() || [];
      if (setCookie.length) res.setHeader('Set-Cookie', setCookie);
      const data = await result.json().catch(() => ({}));
      if (!result.ok) return sendJson(res, result.status, { error: data.message || 'Invalid credentials.' });
      return sendJson(res, 200, { user: data.user, token: data.token });
    }

    if (pathname === '/api/customer/auth/session' && method === 'GET') {
      const session = await getSessionFromReq(req);
      return sendJson(res, 200, { user: session?.user || null, session: session?.session || null });
    }

    if (pathname === '/api/customer/auth/logout' && method === 'POST') {
      const result = await betterAuthInstance.api.signOut({
        headers: req.headers,
        asResponse: true,
      });
      const setCookie = result.headers.getSetCookie?.() || [];
      if (setCookie.length) res.setHeader('Set-Cookie', setCookie);
      return sendJson(res, 200, { ok: true });
    }

    // Storefront Public Data (NEVER exposes cost_price, supplier_id, target_mobile promos, or customer mobiles)
    if (pathname === '/api/storefront' && method === 'GET') {
      const { date: todayIst } = getIstNow();
      const settings = normalizeSettings((await db.get('SELECT * FROM store_settings WHERE id = 1')));
      const categories = (await db.all('SELECT * FROM categories WHERE is_active = 1 ORDER BY display_order ASC, name ASC')).map(normalizeCategory);
      const campaignRow = (await db.get('SELECT * FROM monthly_campaigns WHERE is_active = 1 ORDER BY updated_at DESC LIMIT 1'));
      const rawProducts = (await db.all(`SELECT p.*, c.name AS category_name, c.name_ta AS category_name_ta, c.name_hi AS category_name_hi, c.slug AS category_slug
           FROM products p LEFT JOIN categories c ON c.id = p.category_id
           WHERE p.is_published = 1 ORDER BY p.is_featured DESC, p.created_at DESC`));
      const products = await hydrateProducts(rawProducts, { onlyActiveVariants: true, includeAdminFields: false });
      const promotions = (await db.all(`SELECT * FROM promotions
           WHERE is_active = 1 AND target_mobile IS NULL AND start_date <= ? AND end_date >= ?
           ORDER BY created_at DESC`, todayIst, todayIst))
        .map(normalizePromo);
      const holidays = (await db.all('SELECT * FROM store_holidays ORDER BY holiday_date ASC')).map(normalizeHoliday);

      return sendJson(res, 200, {
        settings,
        categories,
        activeCampaign: campaignRow ? normalizeCampaign(campaignRow) : null,
        products,
        promotions,
        holidays,
      });
    }

    // Public Product Reviews (anonymized mobile)
    if (pathname.match(/^\/api\/products\/[^/]+\/reviews$/) && method === 'GET') {
      const productId = pathname.split('/')[3];
      const reviews = (await db.all(`SELECT id, product_id, customer_name, rating, review_text, is_verified_purchase, is_approved, created_at
           FROM product_reviews WHERE product_id = ? AND is_approved = 1 ORDER BY created_at DESC`, productId))
        .map((r) => ({ ...r, is_verified_purchase: Boolean(r.is_verified_purchase), is_approved: Boolean(r.is_approved) }));
      return sendJson(res, 200, { reviews });
    }

    // Submit Verified Purchase Review (requires valid Order ID + Mobile containing product)
    if (pathname === '/api/customer/reviews' && method === 'POST') {
      const body = await readBody(req);
      const productId = String(body.product_id || '').trim();
      const orderNumber = String(body.order_number || '').trim().toUpperCase();
      const cleanMobile = String(body.customer_mobile || '').replace(/[^0-9]/g, '');
      const rating = Number(body.rating);
      const reviewText = String(body.review_text || '').trim();

      if (!productId || !orderNumber || !/^[6-9]\d{9}$/.test(cleanMobile)) {
        return sendJson(res, 400, { error: 'Order ID and 10-digit mobile number are required to verify purchase.' });
      }
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return sendJson(res, 400, { error: 'Rating must be between 1 and 5 stars.' });
      }
      if (reviewText.length < 5) {
        return sendJson(res, 400, { error: 'Please write at least 5 characters for your review.' });
      }

      const order = (await db.get(`SELECT * FROM customer_orders WHERE upper(order_number) = ? AND customer_mobile = ? AND order_status <> 'cancelled'`, orderNumber, cleanMobile));
      if (!order) {
        return sendJson(res, 403, { error: 'No matching non-cancelled order found for that Order ID and mobile number.' });
      }
      const bought = (await db.get('SELECT id FROM order_items WHERE order_id = ? AND product_id = ?', order.id, productId));
      if (!bought) {
        return sendJson(res, 403, { error: 'This product was not found in the specified order.' });
      }

      const existing = (await db.get('SELECT id FROM product_reviews WHERE product_id = ? AND upper(order_number) = ? AND customer_mobile = ?', productId, orderNumber, cleanMobile));
      if (existing) {
        return sendJson(res, 400, { error: 'You have already submitted a verified review for this item on this order.' });
      }

      const id = crypto.randomUUID();
      (await db.run(`INSERT INTO product_reviews (id, product_id, order_number, customer_mobile, customer_name, rating, review_text, is_verified_purchase, is_approved)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)`, id, productId, orderNumber, cleanMobile, order.customer_name, rating, reviewText));

      const saved = (await db.get('SELECT id, product_id, customer_name, rating, review_text, is_verified_purchase, is_approved, created_at FROM product_reviews WHERE id = ?', id));
      return sendJson(res, 201, { review: { ...saved, is_verified_purchase: true, is_approved: true } });
    }

    // Opt-in to Low-Stock / Back-in-Stock WhatsApp Alerts
    if (pathname === '/api/stock-alerts' && method === 'POST') {
      const body = await readBody(req);
      const productId = String(body.product_id || '').trim();
      const variantId = body.variant_id ? String(body.variant_id) : null;
      const cleanMobile = String(body.customer_mobile || '').replace(/[^0-9]/g, '');
      const lang = ['en', 'ta', 'hi'].includes(body.preferred_language) ? body.preferred_language : 'en';
      const alertType = body.alert_type === 'low_stock' ? 'low_stock' : 'back_in_stock';

      if (!productId || !/^[6-9]\d{9}$/.test(cleanMobile)) {
        return sendJson(res, 400, { error: 'Valid product and 10-digit Indian mobile number are required.' });
      }
      const existing = (await db.get(`SELECT id FROM stock_alerts WHERE product_id = ? AND COALESCE(variant_id, '') = COALESCE(?, '') AND customer_mobile = ? AND status = 'active'`, productId, variantId, cleanMobile));
      if (existing) {
        return sendJson(res, 200, { alert_id: existing.id, already_subscribed: true });
      }
      const id = crypto.randomUUID();
      (await db.run(`INSERT INTO stock_alerts (id, product_id, variant_id, customer_mobile, preferred_language, alert_type, status)
         VALUES (?, ?, ?, ?, ?, ?, 'active')`, id, productId, variantId, cleanMobile, lang, alertType));
      return sendJson(res, 201, { alert_id: id, already_subscribed: false });
    }

    // Customer Feedback / Complaints
    if (pathname === '/api/customer/feedback' && method === 'POST') {
      const body = await readBody(req);
      const customerName = String(body.customer_name || '').trim();
      const cleanMobile = String(body.customer_mobile || '').replace(/[^0-9]/g, '');
      const orderNumber = body.order_number ? String(body.order_number).trim().toUpperCase() : null;
      const feedbackType = ['feedback', 'complaint', 'suggestion'].includes(body.feedback_type) ? body.feedback_type : 'feedback';
      const message = String(body.message || '').trim();

      if (customerName.length < 2 || !/^[6-9]\d{9}$/.test(cleanMobile) || message.length < 5) {
        return sendJson(res, 400, { error: 'Please enter your name, 10-digit mobile, and message (min 5 characters).' });
      }
      const id = crypto.randomUUID();
      (await db.run(`INSERT INTO customer_feedback (id, customer_name, customer_mobile, order_number, feedback_type, message, status)
         VALUES (?, ?, ?, ?, ?, ?, 'open')`, id, customerName, cleanMobile, orderNumber, feedbackType, message));
      return sendJson(res, 201, { id, status: 'open' });
    }

    // Live Promotion & Loyalty Preview Evaluator (Server-side calculation, never mutates DB)
    if (pathname === '/api/promotions/evaluate' && method === 'POST') {
      const body = await readBody(req);
      const items = Array.isArray(body.items) ? body.items : [];
      if (!items.length) {
        return sendJson(res, 200, {
          subtotal: 0,
          total_discount: 0,
          auto_discount: 0,
          coupon_discount: 0,
          applied_promotions: [],
          coupon_error: null,
          final_total: 0,
        });
      }
      const { date: todayIst } = getIstNow();
      try {
        const { resolvedItems, subtotal } = await resolveCartItemsFromDb(items, todayIst);
        const cleanMobile = String(body.customer_mobile || '').replace(/[^0-9]/g, '');
        const evaluation = await evaluateCartPricing({
          db,
          todayIst,
          resolvedItems,
          subtotal,
          couponCode: body.coupon_code || '',
          cleanMobile: /^[6-9]\d{9}$/.test(cleanMobile) ? cleanMobile : '',
          requestedRedeemPoints: Number(body.loyalty_points_to_redeem || 0),
        });
        return sendJson(res, 200, evaluation);
      } catch (err) {
        return sendJson(res, 400, { error: err?.message || 'Unable to evaluate promotions.' });
      }
    }

    if (pathname === '/api/pickup-slots' && method === 'GET') {
      const dateParam = url.searchParams.get('date') || getIstNow().date;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
        return sendJson(res, 400, { error: 'Invalid date format. Expected YYYY-MM-DD.' });
      }
      const slots = await getSlotAvailabilityForDate(dateParam);
      const holiday = (await db.get('SELECT * FROM store_holidays WHERE holiday_date = ? AND is_closed = 1', dateParam));
      return sendJson(res, 200, {
        date: dateParam,
        is_holiday: Boolean(holiday),
        holiday_reason: holiday?.reason || null,
        slots,
      });
    }

    // Guest Order Placement (Transactional + Idempotent + Promotions + Loyalty + Stock Movements)
    if (pathname === '/api/orders' && method === 'POST') {
      if (!limitOrderCreate(req, res)) return;
      const body = await readBody(req);
      const customerName = String(body.customer_name || '').trim();
      const cleanMobile = String(body.customer_mobile || '').replace(/[^0-9]/g, '');
      const orderNotes = String(body.order_notes || '').trim() || null;
      const pickupDate = String(body.pickup_date || '').trim();
      const pickupSlotId = String(body.pickup_slot_id || '').trim();
      const preferredLanguage = ['en', 'ta', 'hi'].includes(body.preferred_language) ? body.preferred_language : 'en';
      const whatsappConsent = body.whatsapp_consent === false ? 0 : 1;
      const idempotencyKey = body.idempotency_key ? String(body.idempotency_key).trim() : null;
      const couponCode = String(body.coupon_code || '').trim();
      const referralCode = String(body.referral_code || '').trim();
      const birthdayMmdd = /^\d{2}-\d{2}$/.test(String(body.birthday_mmdd || '')) ? String(body.birthday_mmdd) : null;
      const requestedPoints = Math.max(0, Math.floor(Number(body.loyalty_points_to_redeem || 0)));
      const items = Array.isArray(body.items) ? body.items : [];

      if (idempotencyKey) {
        const dupOrder = (await db.get('SELECT * FROM customer_orders WHERE idempotency_key = ?', idempotencyKey));
        if (dupOrder) {
          return sendJson(res, 200, {
            order_id: dupOrder.id,
            order_number: dupOrder.order_number,
            subtotal: dupOrder.subtotal,
            promo_discount: dupOrder.promo_discount,
            loyalty_discount: dupOrder.loyalty_discount,
            loyalty_points_used: dupOrder.loyalty_points_used,
            loyalty_points_earned: dupOrder.loyalty_points_earned,
            total_amount: dupOrder.total_amount,
            pickup_date: dupOrder.pickup_date,
            pickup_slot_label: dupOrder.pickup_slot_label,
            customer_token: signToken({ type: 'customer', mobile: dupOrder.customer_mobile, exp: Date.now() + 86400000 }),
          });
        }
      }

      if (customerName.length < 2) return sendJson(res, 400, { error: 'Please enter your full name.' });
      if (!/^[6-9]\d{9}$/.test(cleanMobile)) return sendJson(res, 400, { error: 'Please enter a valid 10-digit Indian mobile number.' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(pickupDate) || !pickupSlotId) return sendJson(res, 400, { error: 'Please select a valid pickup date and time slot.' });
      if (items.length === 0) return sendJson(res, 400, { error: 'Your shopping cart is empty.' });

      const { date: todayIst, time: timeIst } = getIstNow();
      const settings = normalizeSettings((await db.get('SELECT * FROM store_settings WHERE id = 1')));
      const maxDate = addDaysToIso(todayIst, Number(settings?.advance_booking_days || 7));
      const minOrder = Number(settings?.minimum_order_value || 0);

      if (pickupDate < todayIst || pickupDate > maxDate) {
        return sendJson(res, 400, { error: 'Selected pickup date is outside the allowed booking window.' });
      }

      let orderId;
      let orderNumber;
      let subtotal = 0;
      let finalTotal = 0;
      let promoDiscount = 0;
      let loyaltyDiscount = 0;
      let loyaltyPointsUsed = 0;
      let loyaltyPointsEarned = 0;
      let slotLabel = '';

      try {
        await db.transaction(async (tx) => {
          const holiday = await tx.get('SELECT * FROM store_holidays WHERE holiday_date = ? AND is_closed = 1', pickupDate);
          if (holiday) throw new Error(`Store is closed on ${pickupDate} (${holiday.reason}).`);

          const slot = await tx.get('SELECT * FROM pickup_slots WHERE id = ? AND is_active = 1', pickupSlotId);
          if (!slot) throw new Error('Selected pickup time slot is unavailable.');
          slotLabel = slot.label;

          const endFormatted = slot.end_time.length === 5 ? `${slot.end_time}:00` : slot.end_time;
          const cutoffTime = addMinutesToTime(timeIst, 30);
          if (pickupDate === todayIst && endFormatted <= cutoffTime) {
            throw new Error('Selected pickup time slot has already closed for today. Please choose a later slot.');
          }

          const bookedRow = await tx.get(`SELECT COUNT(*) AS cnt FROM pickup_bookings WHERE pickup_date = ? AND pickup_slot_id = ? AND status = 'booked'`, pickupDate, pickupSlotId);
          if (Number(bookedRow.cnt) >= Number(slot.max_capacity)) {
            throw new Error('Selected pickup time slot is now full. Please select another slot.');
          }

          const resolved = await resolveCartItemsFromDb(items, todayIst, tx);
          const resolvedItems = resolved.resolvedItems;
          subtotal = resolved.subtotal;

          if (minOrder > 0 && subtotal < minOrder) {
            throw new Error(`Minimum order value for store pickup is ₹${minOrder}.`);
          }

          const evalRes = await evaluateCartPricing({
            db: tx,
            todayIst,
            resolvedItems,
            subtotal,
            couponCode,
            cleanMobile,
            requestedRedeemPoints: requestedPoints,
          });

          if (couponCode && evalRes.coupon_error) {
            throw new Error(evalRes.coupon_error);
          }

          promoDiscount = evalRes.promo_discount;
          loyaltyDiscount = evalRes.loyalty.loyalty_discount;
          loyaltyPointsUsed = evalRes.loyalty.points_redeemed;
          loyaltyPointsEarned = evalRes.loyalty.estimated_points_earned;
          finalTotal = evalRes.final_total;

          orderId = crypto.randomUUID();
          const dateTag = todayIst.replace(/-/g, '');
          const suffix = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
          orderNumber = `PTL-${dateTag}-${suffix}`;

          const priorOrders = (await tx.get(`SELECT COUNT(*) AS cnt FROM customer_orders WHERE customer_mobile = ? AND order_status <> 'cancelled'`, cleanMobile)).cnt;

          await tx.run(`INSERT INTO customer_orders (
              id, order_number, customer_name, customer_mobile, order_notes,
              pickup_date, pickup_slot_id, pickup_slot_label,
              subtotal, total_amount, promo_code, promotion_id, promo_discount,
              loyalty_points_used, loyalty_discount, loyalty_points_earned, idempotency_key,
              payment_method, payment_status, order_status, preferred_language, whatsapp_consent
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pay_at_store', 'pending_payment', 'new_order', ?, ?)`, orderId, orderNumber, customerName, cleanMobile, orderNotes,
            pickupDate, slot.id, slot.label, subtotal, finalTotal,
            evalRes.primary_promotion?.code || couponCode || null,
            evalRes.primary_promotion?.id || null,
            promoDiscount, loyaltyPointsUsed, loyaltyDiscount, loyaltyPointsEarned, idempotencyKey,
            preferredLanguage, whatsappConsent);

          for (const ap of evalRes.applied_promotions) {
            await tx.run(`INSERT INTO promotion_redemptions (id, promotion_id, order_id, customer_mobile, discount_amount)
               VALUES (?, ?, ?, ?, ?)`, crypto.randomUUID(), ap.id, orderId, cleanMobile, ap.discount_amount);
            await tx.run(`UPDATE promotions SET usage_count = usage_count + 1 WHERE id = ?`, ap.id);
          }

          const insertItemSql = `INSERT INTO order_items (
              id, order_id, product_id, variant_id, product_name, product_brand,
              unit_label, variant_name, variant_sku, quantity, unit_mrp, unit_price, line_total
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
          const deductProdSql = `UPDATE products SET stock_quantity = stock_quantity - ?, updated_at = datetime('now') WHERE id = ? AND stock_quantity >= ?`;
          const deductVarSql = `UPDATE product_variants SET stock_quantity = stock_quantity - ?, updated_at = datetime('now') WHERE id = ? AND stock_quantity >= ?`;

          const touchedProducts = new Set();
          for (const entry of resolvedItems) {
            const { product, variant, qty, lineTotal } = entry;
            await tx.run(
              insertItemSql,
              crypto.randomUUID(), orderId, product.id, variant ? variant.id : null,
              product.name, product.brand, variant ? variant.variant_name : product.quantity_label,
              variant ? variant.variant_name : null, variant ? variant.sku : product.sku || null,
              qty, variant ? variant.mrp_price : product.original_price,
              variant ? variant.offer_price : product.offer_price, lineTotal
            );
            if (variant) {
              const ch = await tx.run(deductVarSql, qty, variant.id, qty);
              if (ch.changes === 0) throw new Error(`Insufficient stock for "${product.name} (${variant.variant_name})".`);
              const afterVar = await tx.get('SELECT stock_quantity FROM product_variants WHERE id = ?', variant.id);
              await recordStockMovement({
                productId: product.id,
                variantId: variant.id,
                movementType: 'order_deduction',
                quantityDelta: -qty,
                stockAfter: afterVar.stock_quantity,
                reason: `Pickup order ${orderNumber}`,
                referenceId: orderId,
              }, tx);
              touchedProducts.add(product.id);
            } else {
              const ch = await tx.run(deductProdSql, qty, product.id, qty);
              if (ch.changes === 0) throw new Error(`Insufficient stock for "${product.name}".`);
              const afterProd = await tx.get('SELECT stock_quantity FROM products WHERE id = ?', product.id);
              await recordStockMovement({
                productId: product.id,
                variantId: null,
                movementType: 'order_deduction',
                quantityDelta: -qty,
                stockAfter: afterProd.stock_quantity,
                reason: `Pickup order ${orderNumber}`,
                referenceId: orderId,
              }, tx);
            }
          }
          for (const pid of touchedProducts) await syncProductSummaryFromVariants(pid, tx);

          await tx.run(`INSERT INTO pickup_bookings (id, order_id, pickup_date, pickup_slot_id, status) VALUES (?, ?, ?, ?, 'booked')`, crypto.randomUUID(), orderId, pickupDate, slot.id);

          await tx.run(`INSERT INTO order_status_history (id, order_id, from_status, to_status, note, changed_by)
             VALUES (?, ?, NULL, 'new_order', 'Order booked for store pickup', 'customer')`, crypto.randomUUID(), orderId);

          // Loyalty Points Account & Ledger Updates
          if (settings.loyalty_enabled) {
            const acc = await getOrCreateLoyaltyAccount({
              mobile: cleanMobile,
              name: customerName,
              referralCodeUsed: priorOrders === 0 ? referralCode : '',
              birthdayMmdd,
            }, tx);
            let newBalance = Number(acc.points_balance);
            let newLifetime = Number(acc.lifetime_points);

            if (loyaltyPointsUsed > 0) {
              newBalance = Math.max(0, newBalance - loyaltyPointsUsed);
              await tx.run(`INSERT INTO loyalty_transactions (id, account_id, order_id, tx_type, points_delta, description)
                 VALUES (?, ?, ?, 'redeem', ?, ?)`, crypto.randomUUID(), acc.id, orderId, -loyaltyPointsUsed, `Redeemed on order ${orderNumber}`);
            }
            if (loyaltyPointsEarned > 0) {
              newBalance += loyaltyPointsEarned;
              newLifetime += loyaltyPointsEarned;
              await tx.run(`INSERT INTO loyalty_transactions (id, account_id, order_id, tx_type, points_delta, description)
                 VALUES (?, ?, ?, 'earn', ?, ?)`, crypto.randomUUID(), acc.id, orderId, loyaltyPointsEarned, `Earned from order ${orderNumber}`);
            }
            if (priorOrders === 0 && acc.referred_by_mobile && settings.referral_bonus_points > 0) {
              const refAcc = await tx.get('SELECT * FROM loyalty_accounts WHERE customer_mobile = ?', acc.referred_by_mobile);
              if (refAcc) {
                const refBonus = Number(settings.referral_bonus_points);
                await tx.run(`UPDATE loyalty_accounts SET points_balance = points_balance + ?, lifetime_points = lifetime_points + ?, tier = ?, updated_at = datetime('now') WHERE id = ?`, refBonus, refBonus, tierForLifetimePoints(Number(refAcc.lifetime_points) + refBonus), refAcc.id);
                await tx.run(`INSERT INTO loyalty_transactions (id, account_id, order_id, tx_type, points_delta, description)
                   VALUES (?, ?, ?, 'referral_bonus', ?, ?)`, crypto.randomUUID(), refAcc.id, orderId, refBonus, `Referral reward from ${customerName}`);

                newBalance += refBonus;
                newLifetime += refBonus;
                await tx.run(`INSERT INTO loyalty_transactions (id, account_id, order_id, tx_type, points_delta, description)
                   VALUES (?, ?, ?, 'referral_bonus', ?, ?)`, crypto.randomUUID(), acc.id, orderId, refBonus, `Welcome referral bonus (${referralCode.toUpperCase()})`);
              }
            }

            await tx.run(`UPDATE loyalty_accounts SET customer_name = ?, points_balance = ?, lifetime_points = ?, tier = ?, updated_at = datetime('now') WHERE id = ?`, customerName, newBalance, newLifetime, tierForLifetimePoints(newLifetime), acc.id);
          }
        });
      } catch (err) {
        return sendJson(res, 400, { error: err?.message || 'Unable to place order.' });
      }

      let notifResult = null;
      if (whatsappConsent) {
        notifResult = await dispatchWhatsAppNotification(orderId, 'order_created');
      }

      const customerToken = signToken({ type: 'customer', mobile: cleanMobile, exp: Date.now() + 86400000 });
      return sendJson(res, 201, {
        order_id: orderId,
        order_number: orderNumber,
        subtotal,
        promo_discount: promoDiscount,
        loyalty_discount: loyaltyDiscount,
        loyalty_points_used: loyaltyPointsUsed,
        loyalty_points_earned: loyaltyPointsEarned,
        total_amount: finalTotal,
        pickup_date: pickupDate,
        pickup_slot_label: slotLabel,
        customer_token: customerToken,
        whatsapp_notification: notifResult
          ? { status: notifResult.status, error_message: notifResult.error_message, message_preview: notifResult.message_preview }
          : { status: 'skipped' },
      });
    }

    // Track single order with verified (order_number, customer_mobile)
    if (pathname === '/api/orders/track' && method === 'POST') {
      if (!limitOrderTrack(req, res)) return;
      const body = await readBody(req);
      const orderNumber = String(body.order_number || '').trim().toUpperCase();
      const cleanMobile = String(body.customer_mobile || '').replace(/[^0-9]/g, '');
      if (!orderNumber || !/^[6-9]\d{9}$/.test(cleanMobile)) {
        return sendJson(res, 400, { error: 'Please enter both your Order ID and 10-digit mobile number.' });
      }
      const order = (await db.get('SELECT * FROM customer_orders WHERE upper(order_number) = ? AND customer_mobile = ?', orderNumber, cleanMobile));
      if (!order) {
        return sendJson(res, 404, { error: 'No matching order found for that Order ID and mobile number.' });
      }
      const [hydrated] = await attachItemsToOrders([order], false);
      const customerToken = signToken({ type: 'customer', mobile: cleanMobile, exp: Date.now() + 86400000 });
      return sendJson(res, 200, { order: hydrated, customer_token: customerToken });
    }

    // Customer Hub (Purchase History, Loyalty Balance, Frequently Purchased, Feedback) - Strictly Verified!
    if (pathname === '/api/customer/hub' && method === 'POST') {
      const body = await readBody(req);
      const header = req.headers.authorization || '';
      const rawTok = header.startsWith('Bearer ') ? header.slice(7) : '';
      const parsedTok = verifyToken(rawTok);

      let verifiedMobile = '';
      if (parsedTok && parsedTok.type === 'customer' && /^[6-9]\d{9}$/.test(parsedTok.mobile)) {
        verifiedMobile = parsedTok.mobile;
      } else {
        const orderNumber = String(body.order_number || '').trim().toUpperCase();
        const cleanMobile = String(body.customer_mobile || '').replace(/[^0-9]/g, '');
        if (!orderNumber || !/^[6-9]\d{9}$/.test(cleanMobile)) {
          return sendJson(res, 401, { error: 'Verify with an Order ID and 10-digit mobile number to view your history and rewards.' });
        }
        const matchOrder = (await db.get('SELECT id FROM customer_orders WHERE upper(order_number) = ? AND customer_mobile = ?', orderNumber, cleanMobile));
        if (!matchOrder) {
          return sendJson(res, 404, { error: 'No matching order found for that Order ID and mobile number.' });
        }
        verifiedMobile = cleanMobile;
      }

      const ordersRaw = (await db.all('SELECT * FROM customer_orders WHERE customer_mobile = ? ORDER BY created_at DESC LIMIT 30', verifiedMobile));
      const orders = await attachItemsToOrders(ordersRaw, false);
      const loyalty = (await db.get('SELECT * FROM loyalty_accounts WHERE customer_mobile = ?', verifiedMobile)) || null;
      const loyaltyTransactions = loyalty
        ? (await db.all('SELECT * FROM loyalty_transactions WHERE account_id = ? ORDER BY created_at DESC LIMIT 25', loyalty.id))
        : [];
      const freqRows = (await db.all(`SELECT oi.product_id, oi.variant_id, oi.product_name, oi.variant_name,
                  COUNT(DISTINCT o.id) AS times_ordered, SUM(oi.quantity) AS total_qty
           FROM order_items oi
           JOIN customer_orders o ON o.id = oi.order_id
           WHERE o.customer_mobile = ? AND o.order_status <> 'cancelled' AND oi.product_id IS NOT NULL
           GROUP BY oi.product_id, oi.variant_id
           ORDER BY times_ordered DESC, total_qty DESC LIMIT 10`, verifiedMobile));
      const feedback = (await db.all('SELECT * FROM customer_feedback WHERE customer_mobile = ? ORDER BY created_at DESC LIMIT 15', verifiedMobile));

      const newToken = signToken({ type: 'customer', mobile: verifiedMobile, exp: Date.now() + 86400000 });
      return sendJson(res, 200, {
        customer_token: newToken,
        hub: {
          customer_name: orders[0]?.customer_name || loyalty?.customer_name || 'Customer',
          customer_mobile_masked: `******${verifiedMobile.slice(-4)}`,
          orders,
          loyalty,
          loyalty_transactions: loyaltyTransactions,
          frequently_purchased: freqRows,
          feedback,
        },
      });
    }

    // Customer Order Cancellation Request (verified by Order ID + Mobile)
    if (pathname === '/api/customer/cancel-request' && method === 'POST') {
      const body = await readBody(req);
      const orderNumber = String(body.order_number || '').trim().toUpperCase();
      const cleanMobile = String(body.customer_mobile || '').replace(/[^0-9]/g, '');
      const reason = String(body.reason || '').trim();
      if (!orderNumber || !/^[6-9]\d{9}$/.test(cleanMobile) || reason.length < 3) {
        return sendJson(res, 400, { error: 'Order ID, 10-digit mobile number, and cancellation reason are required.' });
      }
      const order = (await db.get('SELECT * FROM customer_orders WHERE upper(order_number) = ? AND customer_mobile = ?', orderNumber, cleanMobile));
      if (!order) return sendJson(res, 404, { error: 'Order not found.' });
      if (['collected', 'cancelled'].includes(order.order_status)) {
        return sendJson(res, 400, { error: `Order cannot be cancelled because it is already ${order.order_status}.` });
      }

      (await db.run(`UPDATE customer_orders SET cancellation_requested = 1, cancel_request_reason = ?, updated_at = datetime('now') WHERE id = ?`, reason, order.id));
      (await db.run(`INSERT INTO order_status_history (id, order_id, from_status, to_status, note, changed_by)
         VALUES (?, ?, ?, ?, ?, 'customer')`, crypto.randomUUID(), order.id, order.order_status, order.order_status, `Customer requested cancellation: ${reason}`));

      const updated = (await db.get('SELECT * FROM customer_orders WHERE id = ?', order.id));
      return sendJson(res, 200, { order: (await attachItemsToOrders([updated], false))[0] });
    }

    // Update verified customer birthday (MM-DD) for birthday coupons
    if (pathname === '/api/customer/loyalty/profile' && method === 'POST') {
      const header = req.headers.authorization || '';
      const tok = verifyToken(header.startsWith('Bearer ') ? header.slice(7) : '');
      if (!tok || tok.type !== 'customer') return sendJson(res, 401, { error: 'Customer session expired.' });
      const body = await readBody(req);
      const bday = /^\d{2}-\d{2}$/.test(String(body.birthday_mmdd || '')) ? String(body.birthday_mmdd) : null;
      if (!bday) return sendJson(res, 400, { error: 'Please select a valid birthday month & day (MM-DD).' });
      (await db.run(`UPDATE loyalty_accounts SET birthday_mmdd = ?, updated_at = datetime('now') WHERE customer_mobile = ?`, bday, tok.mobile));
      const account = (await db.get('SELECT * FROM loyalty_accounts WHERE customer_mobile = ?', tok.mobile));
      return sendJson(res, 200, { loyalty: account });
    }

    // Admin Auth
    if (pathname === '/api/auth/login' && method === 'POST') {
      if (!limitAdminLogin(req, res)) return;
      const body = await readBody(req);
      const identifier = String(body.email || body.username || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!identifier || !password) return sendJson(res, 400, { error: 'Username/email and password are required.' });
      const user = (await db.get('SELECT * FROM admin_users WHERE lower(username) = ? OR lower(email) = ?', identifier, identifier));
      if (!user || !verifyPassword(password, user.password_hash)) {
        return sendJson(res, 401, { error: 'Invalid credentials.' });
      }
      if (!user.is_active) return sendJson(res, 403, { error: 'This admin account is deactivated.' });
      const token = signToken({
        jti: crypto.randomUUID(),
        type: 'admin',
        sub: user.id,
        email: user.email,
        role: user.role,
        exp: Date.now() + 7 * 86400000,
      });
      return sendJson(res, 200, {
        token,
        admin: {
          id: user.id,
          username: user.username || null,
          email: user.email,
          full_name: user.full_name,
          role: user.role,
          is_active: Boolean(user.is_active),
          created_at: user.created_at,
        },
      });
    }

    if (pathname === '/api/auth/session' && method === 'GET') {
      const admin = await requireAdmin(req, res);
      if (!admin) return;
      return sendJson(res, 200, { admin });
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice(7) : '';
      if (token) {
        const session = verifyToken(token);
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        const exp = session?.exp || Date.now() + 7 * 86400000;
        await db.run('INSERT INTO revoked_tokens (token_hash, expires_at) VALUES (?, ?) ON CONFLICT DO NOTHING', tokenHash, exp);
      }
      return sendJson(res, 200, { ok: true });
    }

    // =========================================================================
    // PROTECTED ADMIN ROUTES
    // =========================================================================
    if (pathname.startsWith('/api/admin')) {
      const admin = await requireAdmin(req, res);
      if (!admin) return;

      if (pathname === '/api/admin/dashboard' && method === 'GET') {
        const settings = normalizeSettings((await db.get('SELECT * FROM store_settings WHERE id = 1')));
        const categories = (await db.all('SELECT * FROM categories ORDER BY display_order ASC, name ASC')).map(normalizeCategory);
        const campaigns = (await db.all('SELECT * FROM monthly_campaigns ORDER BY created_at DESC')).map(normalizeCampaign);
        const rawProducts = (await db.all(`SELECT p.*, c.name AS category_name, c.name_ta AS category_name_ta, c.name_hi AS category_name_hi, c.slug AS category_slug
             FROM products p LEFT JOIN categories c ON c.id = p.category_id ORDER BY p.created_at DESC`));
        const products = await hydrateProducts(rawProducts, { onlyActiveVariants: false, includeAdminFields: true });
        const ordersRaw = (await db.all('SELECT * FROM customer_orders ORDER BY created_at DESC'));
        const orders = await attachItemsToOrders(ordersRaw, true);
        const pickupSlots = (await db.all('SELECT * FROM pickup_slots ORDER BY display_order ASC, start_time ASC')).map(normalizeSlot);
        const holidays = (await db.all('SELECT * FROM store_holidays ORDER BY holiday_date ASC')).map(normalizeHoliday);
        const promotions = (await db.all('SELECT * FROM promotions ORDER BY created_at DESC')).map(normalizePromo);
        const suppliers = (await db.all('SELECT * FROM suppliers ORDER BY name ASC')).map((s) => ({ ...s, is_active: Boolean(s.is_active) }));
        const purchaseEntries = (await db.all(`SELECT pe.*, s.name AS supplier_name, p.name AS product_name, pv.variant_name AS variant_name
             FROM purchase_entries pe
             LEFT JOIN suppliers s ON s.id = pe.supplier_id
             LEFT JOIN products p ON p.id = pe.product_id
             LEFT JOIN product_variants pv ON pv.id = pe.variant_id
             ORDER BY pe.created_at DESC LIMIT 100`));
        const stockMovements = (await db.all(`SELECT sm.*, p.name AS product_name, pv.variant_name AS variant_name
             FROM stock_movements sm
             LEFT JOIN products p ON p.id = sm.product_id
             LEFT JOIN product_variants pv ON pv.id = sm.variant_id
             ORDER BY sm.created_at DESC LIMIT 150`));
        const productActivityLogs = (await db.all(`SELECT pal.*, p.name AS product_name
             FROM product_activity_logs pal
             LEFT JOIN products p ON p.id = pal.product_id
             ORDER BY pal.created_at DESC LIMIT 100`));
        const loyaltyAccounts = (await db.all('SELECT * FROM loyalty_accounts ORDER BY lifetime_points DESC'));
        const loyaltyTransactions = (await db.all('SELECT * FROM loyalty_transactions ORDER BY created_at DESC LIMIT 100'));
        const reviews = (await db.all('SELECT * FROM product_reviews ORDER BY created_at DESC LIMIT 100'))
          .map((r) => ({ ...r, is_verified_purchase: Boolean(r.is_verified_purchase), is_approved: Boolean(r.is_approved) }));
        const feedback = (await db.all('SELECT * FROM customer_feedback ORDER BY created_at DESC LIMIT 100'));
        const stockAlerts = (await db.all(`SELECT sa.*, p.name AS product_name, pv.variant_name AS variant_name
             FROM stock_alerts sa
             LEFT JOIN products p ON p.id = sa.product_id
             LEFT JOIN product_variants pv ON pv.id = sa.variant_id
             ORDER BY sa.created_at DESC LIMIT 100`));
        const broadcastNotifications = (await db.all('SELECT * FROM whatsapp_notifications WHERE order_id IS NULL ORDER BY created_at DESC LIMIT 100'));

        return sendJson(res, 200, {
          settings,
          categories,
          campaigns,
          products,
          orders,
          pickupSlots,
          holidays,
          promotions,
          suppliers,
          purchaseEntries,
          stockMovements,
          productActivityLogs,
          loyaltyAccounts,
          loyaltyTransactions,
          reviews,
          feedback,
          stockAlerts,
          broadcastNotifications,
          whatsappConfigured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
        });
      }

      if (pathname === '/api/admin/upload' && method === 'POST') {
        const body = await readBody(req);
        const dataUrl = String(body.dataUrl || '');
        const folderName = ['products', 'campaigns', 'branding'].includes(body.folder) ? body.folder : 'products';

        let parsed;
        try {
          parsed = validateImageDataUrl(dataUrl);
        } catch (err) {
          return sendJson(res, 400, { error: err?.message || 'Invalid image file.' });
        }

        if (isCloudinaryConfigured()) {
          try {
            const uploaded = await uploadImageToCloudinary(dataUrl, {
              folder: `poonthalir/${folderName}`,
            });
            return sendJson(res, 201, {
              url: uploaded.url,
              public_id: uploaded.publicId,
              storage: 'cloudinary',
            });
          } catch (err) {
            console.error('[Cloudinary Upload Error]', err?.message || err);
            return sendJson(res, 502, { error: `Cloud image upload failed: ${err?.message || 'Cloudinary error'}` });
          }
        }

        const filename = `${crypto.randomUUID()}${parsed.ext}`;
        fs.writeFileSync(path.join(UPLOADS_DIR, filename), parsed.buffer);
        return sendJson(res, 201, { url: `/uploads/${filename}`, storage: 'local' });
      }

      // Promotions CRUD
      if (pathname === '/api/admin/promotions' && method === 'POST') {
        const body = await readBody(req);
        if (!body.title || !body.promo_type || !body.start_date || !body.end_date) {
          return sendJson(res, 400, { error: 'Title, type, start date, and end date are required.' });
        }
        const id = crypto.randomUUID();
        const code = body.code ? String(body.code).trim().toUpperCase() : null;
        (await db.run(`INSERT INTO promotions (
            id, code, title, title_ta, title_hi, promo_type, discount_value, max_discount, min_cart_value,
            category_id, brand_name, target_product_ids, target_mobile, buy_qty, get_qty,
            start_date, end_date, usage_limit, per_customer_limit, auto_apply, is_active
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, code, String(body.title).trim(), body.title_ta || null, body.title_hi || null,
          body.promo_type, Number(body.discount_value || 0),
          body.max_discount ? Number(body.max_discount) : null,
          Number(body.min_cart_value || 0),
          body.category_id || null,
          body.brand_name ? String(body.brand_name).trim() : null,
          JSON.stringify(Array.isArray(body.target_product_ids) ? body.target_product_ids : []),
          body.target_mobile ? String(body.target_mobile).replace(/[^0-9]/g, '') : null,
          Math.max(1, Number(body.buy_qty || 1)),
          Math.max(1, Number(body.get_qty || 1)),
          body.start_date, body.end_date,
          body.usage_limit ? Number(body.usage_limit) : null,
          body.per_customer_limit ? Number(body.per_customer_limit) : null,
          body.auto_apply ? 1 : 0,
          body.is_active === false ? 0 : 1));
        return sendJson(res, 201, { promotion: normalizePromo((await db.get('SELECT * FROM promotions WHERE id = ?', id))) });
      }

      if (pathname.startsWith('/api/admin/promotions/') && method === 'PUT') {
        const id = pathname.split('/').pop();
        const body = await readBody(req);
        const code = body.code ? String(body.code).trim().toUpperCase() : null;
        (await db.run(`UPDATE promotions SET
            code = ?, title = ?, title_ta = ?, title_hi = ?, promo_type = ?, discount_value = ?,
            max_discount = ?, min_cart_value = ?, category_id = ?, brand_name = ?,
            target_product_ids = ?, target_mobile = ?, buy_qty = ?, get_qty = ?,
            start_date = ?, end_date = ?, usage_limit = ?, per_customer_limit = ?,
            auto_apply = ?, is_active = ?, updated_at = datetime('now')
           WHERE id = ?`, code, String(body.title || '').trim(), body.title_ta || null, body.title_hi || null,
          body.promo_type, Number(body.discount_value || 0),
          body.max_discount ? Number(body.max_discount) : null,
          Number(body.min_cart_value || 0),
          body.category_id || null,
          body.brand_name ? String(body.brand_name).trim() : null,
          JSON.stringify(Array.isArray(body.target_product_ids) ? body.target_product_ids : []),
          body.target_mobile ? String(body.target_mobile).replace(/[^0-9]/g, '') : null,
          Math.max(1, Number(body.buy_qty || 1)),
          Math.max(1, Number(body.get_qty || 1)),
          body.start_date, body.end_date,
          body.usage_limit ? Number(body.usage_limit) : null,
          body.per_customer_limit ? Number(body.per_customer_limit) : null,
          body.auto_apply ? 1 : 0,
          body.is_active === false ? 0 : 1,
          id));
        return sendJson(res, 200, { promotion: normalizePromo((await db.get('SELECT * FROM promotions WHERE id = ?', id))) });
      }

      if (pathname.startsWith('/api/admin/promotions/') && method === 'DELETE') {
        const id = pathname.split('/').pop();
        (await db.run('DELETE FROM promotions WHERE id = ?', id));
        return sendJson(res, 200, { ok: true });
      }

      // Suppliers CRUD
      if (pathname === '/api/admin/suppliers' && method === 'POST') {
        const body = await readBody(req);
        if (!body.name) return sendJson(res, 400, { error: 'Supplier name is required.' });
        const id = crypto.randomUUID();
        (await db.run(`INSERT INTO suppliers (id, name, contact_person, phone, email, address, notes, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`, id, String(body.name).trim(), body.contact_person || null, body.phone || null, body.email || null, body.address || null, body.notes || null));
        const s = (await db.get('SELECT * FROM suppliers WHERE id = ?', id));
        return sendJson(res, 201, { supplier: { ...s, is_active: Boolean(s.is_active) } });
      }

      if (pathname.startsWith('/api/admin/suppliers/') && method === 'DELETE') {
        (await db.run('DELETE FROM suppliers WHERE id = ?', pathname.split('/').pop()));
        return sendJson(res, 200, { ok: true });
      }

      // Purchase Entry (Atomic stock increase + cost price update + stock movement log)
      if (pathname === '/api/admin/purchases' && method === 'POST') {
        const body = await readBody(req);
        const productId = String(body.product_id || '');
        const variantId = body.variant_id ? String(body.variant_id) : null;
        const qty = Math.floor(Number(body.quantity || 0));
        const unitCost = Number(body.unit_cost || 0);
        if (!productId || qty <= 0 || unitCost < 0) {
          return sendJson(res, 400, { error: 'Product, positive quantity, and valid unit cost are required.' });
        }
        const totalCost = Number((qty * unitCost).toFixed(2));
        const id = crypto.randomUUID();

        try {
          await db.transaction(async (tx) => {
            await tx.run(`INSERT INTO purchase_entries (id, supplier_id, product_id, variant_id, quantity, unit_cost, total_cost, invoice_no, expiry_date, notes, created_by_admin)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, body.supplier_id || null, productId, variantId, qty, unitCost, totalCost, body.invoice_no || null, body.expiry_date || null, body.notes || null, admin.email);

            let stockAfter = 0;
            if (variantId) {
              await tx.run(`UPDATE product_variants SET stock_quantity = stock_quantity + ?, cost_price = ?, expiry_date = COALESCE(?, expiry_date), updated_at = datetime('now') WHERE id = ?`, qty, unitCost, body.expiry_date || null, variantId);
              stockAfter = (await tx.get('SELECT stock_quantity FROM product_variants WHERE id = ?', variantId)).stock_quantity;
              await syncProductSummaryFromVariants(productId, tx);
            } else {
              await tx.run(`UPDATE products SET stock_quantity = stock_quantity + ?, cost_price = ?, expiry_date = COALESCE(?, expiry_date), supplier_id = COALESCE(?, supplier_id), updated_at = datetime('now') WHERE id = ?`, qty, unitCost, body.expiry_date || null, body.supplier_id || null, productId);
              stockAfter = (await tx.get('SELECT stock_quantity FROM products WHERE id = ?', productId)).stock_quantity;
            }

            await recordStockMovement({
              productId,
              variantId,
              movementType: 'purchase_in',
              quantityDelta: qty,
              stockAfter,
              reason: `Purchase Invoice ${body.invoice_no || id.slice(0, 6)}`,
              referenceId: id,
              adminEmail: admin.email,
            }, tx);
            await recordProductActivity({
              productId,
              action: 'purchase_in',
              summary: `Added +${qty} units @ ₹${unitCost} (Invoice: ${body.invoice_no || 'N/A'})`,
              adminEmail: admin.email,
            }, tx);
          });
        } catch (err) {
          return sendJson(res, 400, { error: err?.message || 'Unable to save purchase entry.' });
        }

        // Notify waiting back-in-stock subscribers if WhatsApp configured (logged cleanly)
        const waiting = (await db.all(`SELECT * FROM stock_alerts WHERE product_id = ? AND status = 'active'`, productId));
        const prodRow = (await db.get('SELECT name FROM products WHERE id = ?', productId));
        for (const w of waiting) {
          await dispatchStandaloneWhatsApp({
            eventType: 'back_in_stock',
            mobile: w.customer_mobile,
            lang: w.preferred_language,
            message: `POONTHALIR SUPERMART: Good news! "${prodRow?.name}" is now back in stock for Store Pickup.`,
          });
          (await db.run(`UPDATE stock_alerts SET status = 'notified', notified_at = datetime('now') WHERE id = ?`, w.id));
        }

        return sendJson(res, 201, { id, ok: true });
      }

      // Manual Stock Adjustment
      if (pathname === '/api/admin/stock-adjust' && method === 'POST') {
        const body = await readBody(req);
        const productId = String(body.product_id || '');
        const variantId = body.variant_id ? String(body.variant_id) : null;
        const delta = Math.floor(Number(body.quantity_delta || 0));
        const reason = String(body.reason || 'Manual stock audit adjustment').trim();
        if (!productId || delta === 0) return sendJson(res, 400, { error: 'Product and non-zero delta required.' });

        try {
          await db.transaction(async (tx) => {
            let stockAfter = 0;
            if (variantId) {
              const cur = await tx.get('SELECT stock_quantity FROM product_variants WHERE id = ?', variantId);
              if (!cur || cur.stock_quantity + delta < 0) throw new Error('Stock cannot become negative.');
              await tx.run(`UPDATE product_variants SET stock_quantity = stock_quantity + ?, updated_at = datetime('now') WHERE id = ?`, delta, variantId);
              stockAfter = cur.stock_quantity + delta;
              await syncProductSummaryFromVariants(productId, tx);
            } else {
              const cur = await tx.get('SELECT stock_quantity FROM products WHERE id = ?', productId);
              if (!cur || cur.stock_quantity + delta < 0) throw new Error('Stock cannot become negative.');
              await tx.run(`UPDATE products SET stock_quantity = stock_quantity + ?, updated_at = datetime('now') WHERE id = ?`, delta, productId);
              stockAfter = cur.stock_quantity + delta;
            }
            await recordStockMovement({
              productId,
              variantId,
              movementType: 'manual_adjustment',
              quantityDelta: delta,
              stockAfter,
              reason,
              adminEmail: admin.email,
            }, tx);
            await recordProductActivity({
              productId,
              action: 'stock_adjustment',
              summary: `Stock ${delta > 0 ? `+${delta}` : delta} -> ${stockAfter} (${reason})`,
              adminEmail: admin.email,
            }, tx);
          });
        } catch (err) {
          return sendJson(res, 400, { error: err?.message || 'Stock adjustment failed.' });
        }
        return sendJson(res, 200, { ok: true });
      }

      // Bulk Price & Stock Updates
      if (pathname === '/api/admin/products/bulk-update' && method === 'POST') {
        const body = await readBody(req);
        const updates = Array.isArray(body.updates) ? body.updates : [];
        if (!updates.length) return sendJson(res, 400, { error: 'No product updates supplied.' });

        try {
          await db.transaction(async (tx) => {
            for (const u of updates) {
              if (u.variant_id) {
                const v = await tx.get('SELECT * FROM product_variants WHERE id = ?', u.variant_id);
                if (!v) continue;
                const nextOffer = u.offer_price !== undefined ? Math.min(v.mrp_price, Math.max(1, Number(u.offer_price))) : v.offer_price;
                const nextStock = u.stock_quantity !== undefined ? Math.max(0, Math.floor(Number(u.stock_quantity))) : v.stock_quantity;
                const disc = Math.round(((v.mrp_price - nextOffer) / v.mrp_price) * 100);
                await tx.run(`UPDATE product_variants SET offer_price = ?, discount_percentage = ?, stock_quantity = ?, updated_at = datetime('now') WHERE id = ?`, nextOffer, disc, nextStock, v.id);
                if (nextStock !== v.stock_quantity) {
                  await recordStockMovement({
                    productId: v.product_id,
                    variantId: v.id,
                    movementType: 'bulk_update',
                    quantityDelta: nextStock - v.stock_quantity,
                    stockAfter: nextStock,
                    reason: 'Bulk inventory update',
                    adminEmail: admin.email,
                  }, tx);
                }
                await syncProductSummaryFromVariants(v.product_id, tx);
              } else if (u.product_id) {
                const p = await tx.get('SELECT * FROM products WHERE id = ?', u.product_id);
                if (!p) continue;
                const nextOffer = u.offer_price !== undefined ? Math.min(p.original_price, Math.max(1, Number(u.offer_price))) : p.offer_price;
                const nextStock = u.stock_quantity !== undefined ? Math.max(0, Math.floor(Number(u.stock_quantity))) : p.stock_quantity;
                const disc = Math.round(((p.original_price - nextOffer) / p.original_price) * 100);
                await tx.run(`UPDATE products SET offer_price = ?, discount_percentage = ?, stock_quantity = ?, updated_at = datetime('now') WHERE id = ?`, nextOffer, disc, nextStock, p.id);
                if (nextStock !== p.stock_quantity) {
                  await recordStockMovement({
                    productId: p.id,
                    variantId: null,
                    movementType: 'bulk_update',
                    quantityDelta: nextStock - p.stock_quantity,
                    stockAfter: nextStock,
                    reason: 'Bulk inventory update',
                    adminEmail: admin.email,
                  }, tx);
                }
              }
            }
          });
        } catch (err) {
          return sendJson(res, 400, { error: err?.message || 'Bulk update failed.' });
        }
        return sendJson(res, 200, { ok: true, count: updates.length });
      }

      // Bulk CSV Import
      if (pathname === '/api/admin/products/bulk-import' && method === 'POST') {
        const body = await readBody(req);
        const rows = Array.isArray(body.rows) ? body.rows : [];
        if (!rows.length) return sendJson(res, 400, { error: 'No CSV rows supplied.' });
        const { date: todayIst } = getIstNow();
        const defaultStart = todayIst;
        const defaultExpiry = addDaysToIso(todayIst, 30);
        const cats = (await db.all('SELECT id, slug, name FROM categories'));

        let createdCount = 0;
        let updatedCount = 0;
        try {
          await db.transaction(async (tx) => {
            for (const row of rows) {
              const name = String(row.name || '').trim();
              const brand = String(row.brand || 'Poonthalir Select').trim();
              const mrp = Number(row.original_price || row.mrp_price || 0);
              const offer = Number(row.offer_price || 0);
              const stock = Math.max(0, Math.floor(Number(row.stock_quantity || 0)));
              const cost = row.cost_price ? Number(row.cost_price) : null;
              if (!name || !(mrp > 0) || !(offer > 0) || offer > mrp) continue;

              const disc = Math.round(((mrp - offer) / mrp) * 100);
              const matchedCat = cats.find((c) => c.slug === row.category_slug || c.name.toLowerCase() === String(row.category_name || '').toLowerCase());
              const existing = row.sku
                ? await tx.get('SELECT * FROM products WHERE sku = ?', String(row.sku).trim())
                : await tx.get('SELECT * FROM products WHERE lower(name) = lower(?) AND lower(brand) = lower(?)', name, brand);

              if (existing) {
                await tx.run(`UPDATE products SET original_price = ?, offer_price = ?, cost_price = COALESCE(?, cost_price), discount_percentage = ?, stock_quantity = ?, updated_at = datetime('now') WHERE id = ?`, mrp, offer, cost, disc, stock, existing.id);
                await recordStockMovement({
                  productId: existing.id,
                  movementType: 'csv_import',
                  quantityDelta: stock - existing.stock_quantity,
                  stockAfter: stock,
                  reason: 'CSV bulk import update',
                  adminEmail: admin.email,
                }, tx);
                updatedCount++;
              } else {
                const id = crypto.randomUUID();
                await tx.run(`INSERT INTO products (
                    id, name, name_ta, name_hi, brand, category_id, quantity_label, unit, stock_quantity, low_stock_threshold,
                    sku, barcode, cost_price, expiry_date, description, image_url, original_price, offer_price, discount_percentage,
                    offer_start_date, offer_expiry_date, deal_tag, is_published, is_featured, has_variants
                  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 10, ?, ?, ?, ?, ?, '/images/products/rice.jpg', ?, ?, ?, ?, ?, 'monthly_offer', 1, 0, 0)`, id, name, row.name_ta || null, row.name_hi || null, brand, matchedCat?.id || cats[0]?.id || null,
                  row.quantity_label || '1 PACKET', String(row.unit || 'PACKET').toUpperCase(), stock,
                  row.sku || null, row.barcode || null, cost, row.expiry_date || null,
                  row.description || '', mrp, offer, disc, defaultStart, row.offer_expiry_date || defaultExpiry);
                await recordStockMovement({
                  productId: id,
                  movementType: 'csv_import',
                  quantityDelta: stock,
                  stockAfter: stock,
                  reason: 'CSV bulk import create',
                  adminEmail: admin.email,
                }, tx);
                createdCount++;
              }
            }
          });
        } catch (err) {
          return sendJson(res, 400, { error: err?.message || 'CSV import failed.' });
        }
        return sendJson(res, 200, { ok: true, created: createdCount, updated: updatedCount });
      }

      // Products CRUD (with cost_price, sku, barcode, expiry_date, supplier_id, activity log)
      if (pathname === '/api/admin/products' && method === 'POST') {
        const body = await readBody(req);
        const hasVariants = Boolean(body.has_variants);
        const variants = Array.isArray(body.variants) ? body.variants : [];
        if (!body.name || !body.brand) return sendJson(res, 400, { error: 'Product name and brand are required.' });
        if (hasVariants) {
          if (variants.length === 0) return sendJson(res, 400, { error: 'Add at least one variant.' });
          for (const v of variants) {
            if (!v.variant_name || !(Number(v.mrp_price) > 0) || !(Number(v.offer_price) > 0) || Number(v.offer_price) > Number(v.mrp_price)) {
              return sendJson(res, 400, { error: 'Invalid variant pricing.' });
            }
          }
        } else {
          if (!body.quantity_label || !(Number(body.original_price) > 0) || !(Number(body.offer_price) > 0) || Number(body.offer_price) > Number(body.original_price)) {
            return sendJson(res, 400, { error: 'Invalid product pricing or missing pack size.' });
          }
        }

        const id = crypto.randomUUID();
        await db.transaction(async (tx) => {
          const orig = hasVariants ? Math.min(...variants.map((v) => Number(v.mrp_price))) : Number(body.original_price);
          const offer = hasVariants ? Math.min(...variants.map((v) => Number(v.offer_price))) : Number(body.offer_price);
          const stock = hasVariants ? variants.reduce((s, v) => s + Math.max(0, Number(v.stock_quantity || 0)), 0) : Math.max(0, Number(body.stock_quantity ?? 50));
          const disc = Math.round(((orig - offer) / orig) * 100);
          const qtyLabel = hasVariants ? variants.map((v) => v.variant_name).join(' / ') : String(body.quantity_label).trim();
          const costPrice = body.cost_price !== undefined && body.cost_price !== '' && body.cost_price !== null ? Number(body.cost_price) : null;

          await tx.run(`INSERT INTO products (
              id, name, name_ta, name_hi, brand, category_id, quantity_label, unit, stock_quantity, low_stock_threshold,
              sku, barcode, cost_price, expiry_date, supplier_id,
              description, description_ta, description_hi, image_url, original_price, offer_price, discount_percentage,
              offer_start_date, offer_expiry_date, deal_tag, is_published, is_featured, has_variants
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, String(body.name).trim(), body.name_ta || null, body.name_hi || null, String(body.brand).trim(),
            body.category_id || null, qtyLabel, body.unit || 'KG', stock, Math.max(0, Number(body.low_stock_threshold ?? 10)),
            body.sku || null, body.barcode || null, costPrice, body.expiry_date || null, body.supplier_id || null,
            body.description || null, body.description_ta || null, body.description_hi || null,
            body.image_url || '/images/products/rice.jpg', orig, offer, disc,
            body.offer_start_date, body.offer_expiry_date, body.deal_tag || 'monthly_offer',
            body.is_published === false ? 0 : 1, body.is_featured ? 1 : 0, hasVariants ? 1 : 0);
          if (hasVariants) {
            await saveProductVariants(id, variants, tx);
            await syncProductSummaryFromVariants(id, tx);
          }
          await recordProductActivity({ productId: id, action: 'created', summary: `Created product ${body.name}`, adminEmail: admin.email }, tx);
        });
        const created = (await db.get('SELECT p.*, c.name AS category_name, c.name_ta AS category_name_ta, c.name_hi AS category_name_hi, c.slug AS category_slug FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.id = ?', id));
        return sendJson(res, 201, { product: (await hydrateProducts([created], { onlyActiveVariants: false, includeAdminFields: true }))[0] });
      }

      if (pathname.startsWith('/api/admin/products/') && method === 'PUT') {
        const id = pathname.split('/').pop();
        const body = await readBody(req);
        const hasVariants = Boolean(body.has_variants);
        const variants = Array.isArray(body.variants) ? body.variants : [];
        if (!body.name || !body.brand) return sendJson(res, 400, { error: 'Product name and brand are required.' });

        const prevProduct = await db.get('SELECT stock_quantity, image_url FROM products WHERE id = ?', id);
        const nextImageUrl = body.image_url || '/images/products/rice.jpg';

        await db.transaction(async (tx) => {
          const prev = prevProduct;
          const orig = hasVariants ? Math.min(...variants.map((v) => Number(v.mrp_price))) : Number(body.original_price);
          const offer = hasVariants ? Math.min(...variants.map((v) => Number(v.offer_price))) : Number(body.offer_price);
          const stock = hasVariants ? variants.reduce((s, v) => s + Math.max(0, Number(v.stock_quantity || 0)), 0) : Math.max(0, Number(body.stock_quantity ?? 50));
          const disc = Math.round(((orig - offer) / orig) * 100);
          const qtyLabel = hasVariants ? variants.map((v) => v.variant_name).join(' / ') : String(body.quantity_label).trim();
          const costPrice = body.cost_price !== undefined && body.cost_price !== '' && body.cost_price !== null ? Number(body.cost_price) : null;

          await tx.run(`UPDATE products SET
              name = ?, name_ta = ?, name_hi = ?, brand = ?, category_id = ?, quantity_label = ?, unit = ?,
              stock_quantity = ?, low_stock_threshold = ?, sku = ?, barcode = ?, cost_price = ?, expiry_date = ?, supplier_id = ?,
              description = ?, description_ta = ?, description_hi = ?, image_url = ?, original_price = ?, offer_price = ?,
              discount_percentage = ?, offer_start_date = ?, offer_expiry_date = ?, deal_tag = ?,
              is_published = ?, is_featured = ?, has_variants = ?, updated_at = datetime('now')
             WHERE id = ?`, String(body.name).trim(), body.name_ta || null, body.name_hi || null, String(body.brand).trim(),
            body.category_id || null, qtyLabel, body.unit || 'KG', stock, Math.max(0, Number(body.low_stock_threshold ?? 10)),
            body.sku || null, body.barcode || null, costPrice, body.expiry_date || null, body.supplier_id || null,
            body.description || null, body.description_ta || null, body.description_hi || null,
            nextImageUrl, orig, offer, disc,
            body.offer_start_date, body.offer_expiry_date, body.deal_tag || 'monthly_offer',
            body.is_published === false ? 0 : 1, body.is_featured ? 1 : 0, hasVariants ? 1 : 0, id);
          if (hasVariants) {
            await saveProductVariants(id, variants, tx);
            await syncProductSummaryFromVariants(id, tx);
          } else if (prev && prev.stock_quantity !== stock) {
            await recordStockMovement({
              productId: id,
              movementType: 'manual_adjustment',
              quantityDelta: stock - prev.stock_quantity,
              stockAfter: stock,
              reason: 'Product edit stock update',
              adminEmail: admin.email,
            }, tx);
          }
          await recordProductActivity({ productId: id, action: 'updated', summary: `Updated product details/pricing`, adminEmail: admin.email }, tx);
        });

        if (prevProduct?.image_url && prevProduct.image_url !== nextImageUrl) {
          await deleteCloudinaryImage(prevProduct.image_url);
        }

        const updated = (await db.get('SELECT p.*, c.name AS category_name, c.name_ta AS category_name_ta, c.name_hi AS category_name_hi, c.slug AS category_slug FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.id = ?', id));
        return sendJson(res, 200, { product: (await hydrateProducts([updated], { onlyActiveVariants: false, includeAdminFields: true }))[0] });
      }

      if (pathname.startsWith('/api/admin/products/') && method === 'DELETE') {
        const id = pathname.split('/').pop();
        const existingProd = await db.get('SELECT image_url FROM products WHERE id = ?', id);
        const existingVars = await db.all('SELECT image_url FROM product_variants WHERE product_id = ?', id);
        await db.run('DELETE FROM products WHERE id = ?', id);
        if (existingProd?.image_url) await deleteCloudinaryImage(existingProd.image_url);
        for (const v of existingVars) {
          if (v.image_url) await deleteCloudinaryImage(v.image_url);
        }
        return sendJson(res, 200, { ok: true });
      }

      // Admin Broadcast (Special Offer Announcements / Back-in-stock manual)
      if (pathname === '/api/admin/notifications/broadcast' && method === 'POST') {
        const body = await readBody(req);
        const eventType = body.event_type === 'back_in_stock' ? 'back_in_stock' : 'special_offer';
        const message = String(body.message || '').trim();
        const lang = ['en', 'ta', 'hi'].includes(body.language) ? body.language : 'en';
        if (!message) return sendJson(res, 400, { error: 'Announcement message is required.' });

        let recipients = [];
        if (eventType === 'back_in_stock' && body.product_id) {
          recipients = (await db.all(`SELECT DISTINCT customer_mobile AS mobile FROM stock_alerts WHERE product_id = ? AND status = 'active'`, body.product_id));
        } else {
          recipients = (await db.all(`SELECT DISTINCT customer_mobile AS mobile FROM customer_orders WHERE whatsapp_consent = 1 ORDER BY created_at DESC LIMIT 50`));
        }
        const logs = [];
        for (const r of recipients) {
          const log = await dispatchStandaloneWhatsApp({ eventType, mobile: r.mobile, lang, message });
          logs.push(log);
        }
        return sendJson(res, 200, { sent_count: logs.length, logs });
      }

      // Pickup Reminder / Notify Retry for Specific Order
      if (pathname.match(/^\/api\/admin\/orders\/[^/]+\/notify$/) && method === 'POST') {
        const orderId = pathname.split('/')[4];
        const body = await readBody(req);
        const notification = await dispatchWhatsAppNotification(orderId, body.event_type || 'order_created', true);
        return sendJson(res, 200, { notification });
      }

      // Order Management + Notes + Refunds + Status History + WhatsApp Dispatch
      if (pathname.startsWith('/api/admin/orders/') && method === 'PATCH') {
        const id = pathname.split('/').pop();
        const body = await readBody(req);
        const existing = (await db.get('SELECT * FROM customer_orders WHERE id = ?', id));
        if (!existing) return sendJson(res, 404, { error: 'Order not found.' });

        const nextOrderStatus = body.order_status || existing.order_status;
        const nextPaymentStatus = body.payment_status || existing.payment_status;
        const cancelReason = body.cancel_reason !== undefined ? body.cancel_reason : existing.cancel_reason;
        const adminNotes = body.admin_notes !== undefined ? body.admin_notes : existing.admin_notes;
        const refundAmount = body.refund_amount !== undefined ? Number(body.refund_amount || 0) : existing.refund_amount;
        const refundNotes = body.refund_notes !== undefined ? body.refund_notes : existing.refund_notes;

        await db.transaction(async (tx) => {
          await tx.run(`UPDATE customer_orders
             SET order_status = ?, payment_status = ?, cancel_reason = ?, admin_notes = ?,
                 refund_amount = ?, refund_notes = ?, cancellation_requested = CASE WHEN ? = 'cancelled' THEN 0 ELSE cancellation_requested END,
                 updated_at = datetime('now')
             WHERE id = ?`, nextOrderStatus, nextPaymentStatus, cancelReason, adminNotes, refundAmount, refundNotes, nextOrderStatus, id);

          if (existing.order_status !== nextOrderStatus) {
            await tx.run(`INSERT INTO order_status_history (id, order_id, from_status, to_status, note, changed_by)
               VALUES (?, ?, ?, ?, ?, ?)`, crypto.randomUUID(), id, existing.order_status, nextOrderStatus,
              cancelReason || body.status_note || `Updated to ${nextOrderStatus}`, admin.email);
          }

          if (existing.order_status !== 'cancelled' && nextOrderStatus === 'cancelled') {
            const items = await tx.all('SELECT * FROM order_items WHERE order_id = ?', id);
            const restoreProdSql = 'UPDATE products SET stock_quantity = stock_quantity + ? WHERE id = ?';
            const restoreVarSql = 'UPDATE product_variants SET stock_quantity = stock_quantity + ? WHERE id = ?';
            const touched = new Set();

            for (const item of items) {
              if (item.variant_id) {
                await tx.run(restoreVarSql, item.quantity, item.variant_id);
                const afterV = await tx.get('SELECT stock_quantity FROM product_variants WHERE id = ?', item.variant_id);
                if (item.product_id && afterV) {
                  await recordStockMovement({
                    productId: item.product_id,
                    variantId: item.variant_id,
                    movementType: 'order_cancel_restore',
                    quantityDelta: item.quantity,
                    stockAfter: afterV.stock_quantity,
                    reason: `Order ${existing.order_number} cancelled`,
                    referenceId: id,
                    adminEmail: admin.email,
                  }, tx);
                  touched.add(item.product_id);
                }
              } else if (item.product_id) {
                await tx.run(restoreProdSql, item.quantity, item.product_id);
                const afterP = await tx.get('SELECT stock_quantity FROM products WHERE id = ?', item.product_id);
                if (afterP) {
                  await recordStockMovement({
                    productId: item.product_id,
                    variantId: null,
                    movementType: 'order_cancel_restore',
                    quantityDelta: item.quantity,
                    stockAfter: afterP.stock_quantity,
                    reason: `Order ${existing.order_number} cancelled`,
                    referenceId: id,
                    adminEmail: admin.email,
                  }, tx);
                }
              }
            }
            for (const pid of touched) await syncProductSummaryFromVariants(pid, tx);
            await tx.run("UPDATE pickup_bookings SET status = 'cancelled' WHERE order_id = ?", id);
          }
        });

        const eventMap = { accepted: 'accepted', preparing: 'preparing', ready_for_pickup: 'ready_for_pickup', cancelled: 'cancelled' };
        const ev = existing.order_status !== nextOrderStatus ? eventMap[nextOrderStatus] : null;
        if (ev) await dispatchWhatsAppNotification(id, ev);

        const updated = (await db.get('SELECT * FROM customer_orders WHERE id = ?', id));
        return sendJson(res, 200, { order: (await attachItemsToOrders([updated], true))[0] });
      }

      // Loyalty Admin Adjustment
      if (pathname === '/api/admin/loyalty/adjust' && method === 'POST') {
        const body = await readBody(req);
        const accountId = String(body.account_id || '');
        const delta = Math.floor(Number(body.points_delta || 0));
        const desc = String(body.description || 'Admin loyalty points adjustment').trim();
        const acc = (await db.get('SELECT * FROM loyalty_accounts WHERE id = ?', accountId));
        if (!acc || delta === 0) return sendJson(res, 400, { error: 'Account and non-zero points required.' });
        const nextBal = Math.max(0, Number(acc.points_balance) + delta);
        const nextLife = delta > 0 ? Number(acc.lifetime_points) + delta : Number(acc.lifetime_points);
        (await db.run(`UPDATE loyalty_accounts SET points_balance = ?, lifetime_points = ?, tier = ?, updated_at = datetime('now') WHERE id = ?`, nextBal, nextLife, tierForLifetimePoints(nextLife), acc.id));
        (await db.run(`INSERT INTO loyalty_transactions (id, account_id, tx_type, points_delta, description) VALUES (?, ?, 'admin_adjustment', ?, ?)`, crypto.randomUUID(), acc.id, delta, desc));
        return sendJson(res, 200, { ok: true });
      }

      // Feedback & Reviews Moderation
      if (pathname.startsWith('/api/admin/feedback/') && method === 'PATCH') {
        const id = pathname.split('/').pop();
        const body = await readBody(req);
        (await db.run(`UPDATE customer_feedback SET status = ?, admin_reply = ?, updated_at = datetime('now') WHERE id = ?`, body.status || 'resolved', body.admin_reply || null, id));
        return sendJson(res, 200, { ok: true });
      }

      if (pathname.startsWith('/api/admin/reviews/') && method === 'PATCH') {
        const id = pathname.split('/').pop();
        const body = await readBody(req);
        (await db.run('UPDATE product_reviews SET is_approved = ? WHERE id = ?', body.is_approved ? 1 : 0, id));
        return sendJson(res, 200, { ok: true });
      }

      if (pathname.startsWith('/api/admin/reviews/') && method === 'DELETE') {
        (await db.run('DELETE FROM product_reviews WHERE id = ?', pathname.split('/').pop()));
        return sendJson(res, 200, { ok: true });
      }

      // Pickup Slots CRUD
      if (pathname === '/api/admin/pickup-slots' && method === 'POST') {
        const body = await readBody(req);
        if (!body.label || !body.start_time || !body.end_time || body.end_time <= body.start_time) {
          return sendJson(res, 400, { error: 'Valid slot label and times required.' });
        }
        const id = crypto.randomUUID();
        (await db.run(`INSERT INTO pickup_slots (id, label, start_time, end_time, max_capacity, is_active, display_order) VALUES (?, ?, ?, ?, ?, ?, ?)`, id, String(body.label).trim(), body.start_time, body.end_time, Math.max(1, Number(body.max_capacity || 15)), body.is_active === false ? 0 : 1, Number(body.display_order || 0)));
        return sendJson(res, 201, { slot: normalizeSlot((await db.get('SELECT * FROM pickup_slots WHERE id = ?', id))) });
      }

      if (pathname.startsWith('/api/admin/pickup-slots/') && method === 'PUT') {
        const id = pathname.split('/').pop();
        const body = await readBody(req);
        if (!body.label || !body.start_time || !body.end_time || body.end_time <= body.start_time) {
          return sendJson(res, 400, { error: 'Invalid pickup slot configuration.' });
        }
        (await db.run(`UPDATE pickup_slots SET label = ?, start_time = ?, end_time = ?, max_capacity = ?, is_active = ?, display_order = ?, updated_at = datetime('now') WHERE id = ?`, String(body.label).trim(), body.start_time, body.end_time, Math.max(1, Number(body.max_capacity || 15)), body.is_active === false ? 0 : 1, Number(body.display_order || 0), id));
        return sendJson(res, 200, { slot: normalizeSlot((await db.get('SELECT * FROM pickup_slots WHERE id = ?', id))) });
      }

      if (pathname.startsWith('/api/admin/pickup-slots/') && method === 'DELETE') {
        const id = pathname.split('/').pop();
        const hasBookings = (await db.get('SELECT COUNT(*) AS cnt FROM pickup_bookings WHERE pickup_slot_id = ?', id)).cnt;
        if (hasBookings > 0) {
          (await db.run('UPDATE pickup_slots SET is_active = 0 WHERE id = ?', id));
          return sendJson(res, 200, { ok: true, disabled: true });
        }
        (await db.run('DELETE FROM pickup_slots WHERE id = ?', id));
        return sendJson(res, 200, { ok: true });
      }

      // Store Holidays
      if (pathname === '/api/admin/holidays' && method === 'POST') {
        const body = await readBody(req);
        if (!body.holiday_date || !/^\d{4}-\d{2}-\d{2}$/.test(body.holiday_date)) return sendJson(res, 400, { error: 'Valid holiday date required.' });
        (await db.run(`INSERT INTO store_holidays (id, holiday_date, reason, is_closed) VALUES (?, ?, ?, 1)
           ON CONFLICT(holiday_date) DO UPDATE SET reason = excluded.reason, is_closed = 1`, crypto.randomUUID(), body.holiday_date, String(body.reason || 'Store Holiday').trim()));
        return sendJson(res, 201, { holiday: normalizeHoliday((await db.get('SELECT * FROM store_holidays WHERE holiday_date = ?', body.holiday_date))) });
      }

      if (pathname.startsWith('/api/admin/holidays/') && method === 'DELETE') {
        (await db.run('DELETE FROM store_holidays WHERE id = ?', pathname.split('/').pop()));
        return sendJson(res, 200, { ok: true });
      }

      // Categories CRUD
      if (pathname === '/api/admin/categories' && method === 'POST') {
        const body = await readBody(req);
        const name = String(body.name || '').trim();
        if (!name) return sendJson(res, 400, { error: 'Category name is required.' });
        const id = crypto.randomUUID();
        (await db.run(`INSERT INTO categories (id, name, name_ta, name_hi, slug, description, description_ta, description_hi, image_url, icon_name, display_order, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, name, body.name_ta || null, body.name_hi || null, slugify(body.slug || name), body.description || '', body.description_ta || null, body.description_hi || null, body.image_url || '/images/products/rice.jpg', body.icon_name || 'ShoppingBasket', Number(body.display_order || 0), body.is_active === false ? 0 : 1));
        return sendJson(res, 201, { category: normalizeCategory((await db.get('SELECT * FROM categories WHERE id = ?', id))) });
      }

      if (pathname.startsWith('/api/admin/categories/') && method === 'PUT') {
        const id = pathname.split('/').pop();
        const body = await readBody(req);
        const name = String(body.name || '').trim();
        if (!name) return sendJson(res, 400, { error: 'Category name is required.' });
        (await db.run(`UPDATE categories SET name = ?, name_ta = ?, name_hi = ?, slug = ?, description = ?, description_ta = ?, description_hi = ?, image_url = ?, icon_name = ?, display_order = ?, is_active = ?, updated_at = datetime('now') WHERE id = ?`, name, body.name_ta || null, body.name_hi || null, slugify(body.slug || name), body.description || '', body.description_ta || null, body.description_hi || null, body.image_url || '/images/products/rice.jpg', body.icon_name || 'ShoppingBasket', Number(body.display_order || 0), body.is_active === false ? 0 : 1, id));
        return sendJson(res, 200, { category: normalizeCategory((await db.get('SELECT * FROM categories WHERE id = ?', id))) });
      }

      if (pathname.startsWith('/api/admin/categories/') && method === 'DELETE') {
        (await db.run('DELETE FROM categories WHERE id = ?', pathname.split('/').pop()));
        return sendJson(res, 200, { ok: true });
      }

      // Monthly Campaigns CRUD
      if (pathname === '/api/admin/campaigns' && method === 'POST') {
        const body = await readBody(req);
        if (!body.title || !body.start_date || !body.end_date) return sendJson(res, 400, { error: 'Campaign fields required.' });
        const id = crypto.randomUUID();
        const isActive = body.is_active ? 1 : 0;
        if (isActive) (await db.run('UPDATE monthly_campaigns SET is_active = 0'));
        (await db.run(`INSERT INTO monthly_campaigns (id, title, subtitle, badge_text, banner_url, start_date, end_date, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, id, String(body.title).trim(), body.subtitle || '', body.badge_text || 'Monthly Mega Offers', body.banner_url || '/images/hero-banner.jpg', body.start_date, body.end_date, isActive));
        return sendJson(res, 201, { campaign: normalizeCampaign((await db.get('SELECT * FROM monthly_campaigns WHERE id = ?', id))) });
      }

      if (pathname.startsWith('/api/admin/campaigns/') && method === 'PUT') {
        const id = pathname.split('/').pop();
        const body = await readBody(req);
        const isActive = body.is_active ? 1 : 0;
        if (isActive) (await db.run('UPDATE monthly_campaigns SET is_active = 0 WHERE id <> ?', id));
        (await db.run(`UPDATE monthly_campaigns SET title = ?, subtitle = ?, badge_text = ?, banner_url = ?, start_date = ?, end_date = ?, is_active = ?, updated_at = datetime('now') WHERE id = ?`, String(body.title).trim(), body.subtitle || '', body.badge_text || 'Monthly Mega Offers', body.banner_url || '/images/hero-banner.jpg', body.start_date, body.end_date, isActive, id));
        return sendJson(res, 200, { campaign: normalizeCampaign((await db.get('SELECT * FROM monthly_campaigns WHERE id = ?', id))) });
      }

      if (pathname.startsWith('/api/admin/campaigns/') && method === 'DELETE') {
        (await db.run('DELETE FROM monthly_campaigns WHERE id = ?', pathname.split('/').pop()));
        return sendJson(res, 200, { ok: true });
      }

      // Store Settings (branding, min order, WhatsApp templates, Loyalty rules)
      if (pathname === '/api/admin/settings' && method === 'PUT') {
        const body = await readBody(req);
        (await db.run(`UPDATE store_settings SET
            store_name = ?, tagline = ?, logo_url = ?, phone = ?, whatsapp_number = ?,
            email = ?, address = ?, maps_url = ?, opening_hours = ?, instagram_url = ?, facebook_url = ?,
            advance_booking_days = ?, pickup_instructions = ?, timezone = 'Asia/Kolkata',
            minimum_order_value = ?, whatsapp_notifications_enabled = ?,
            whatsapp_template_en = ?, whatsapp_template_ta = ?, whatsapp_template_hi = ?,
            loyalty_enabled = ?, loyalty_points_per_100 = ?, loyalty_point_value_inr = ?,
            loyalty_max_redeem_percent = ?, loyalty_min_redeem_points = ?,
            referral_bonus_points = ?, birthday_coupon_discount = ?,
            updated_at = datetime('now')
           WHERE id = 1`, String(body.store_name || 'POONTHALIR SUPERMART').trim(),
          String(body.tagline || '').trim(),
          body.logo_url || null,
          String(body.phone || '').trim(),
          String(body.whatsapp_number || '').replace(/[^0-9]/g, ''),
          String(body.email || '').trim(),
          String(body.address || '').trim(),
          String(body.maps_url || '').trim(),
          String(body.opening_hours || '').trim(),
          String(body.instagram_url || '').trim(),
          String(body.facebook_url || '').trim(),
          Math.min(30, Math.max(1, Number(body.advance_booking_days || 7))),
          String(body.pickup_instructions || '').trim(),
          Math.max(0, Number(body.minimum_order_value || 0)),
          body.whatsapp_notifications_enabled === false ? 0 : 1,
          String(body.whatsapp_template_en || 'poonthalir_order_update_en').trim(),
          String(body.whatsapp_template_ta || 'poonthalir_order_update_ta').trim(),
          String(body.whatsapp_template_hi || 'poonthalir_order_update_hi').trim(),
          body.loyalty_enabled === false ? 0 : 1,
          Math.max(0, Math.floor(Number(body.loyalty_points_per_100 ?? 5))),
          Math.max(0, Number(body.loyalty_point_value_inr ?? 1)),
          Math.min(100, Math.max(0, Math.floor(Number(body.loyalty_max_redeem_percent ?? 25)))),
          Math.max(0, Math.floor(Number(body.loyalty_min_redeem_points ?? 20))),
          Math.max(0, Math.floor(Number(body.referral_bonus_points ?? 50))),
          Math.min(100, Math.max(0, Number(body.birthday_coupon_discount ?? 10)))));
        return sendJson(res, 200, { settings: normalizeSettings((await db.get('SELECT * FROM store_settings WHERE id = 1'))) });
      }
    }

    sendJson(res, 404, { error: 'API route not found' });
  } catch (err) {
    console.error('[API Error]', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: err?.message || 'Internal server error' });
    }
  }
});

// Serve production Vite build (dist/) for single-service Render deployment
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get(/^\/(?!api\/|uploads\/).*/, (_req, res) => {
    const indexPath = path.join(DIST_DIR, 'index.html');
    if (fs.existsSync(indexPath)) {
      return res.sendFile(indexPath);
    }
    return res.status(404).send('Frontend build not found.');
  });
}

app.use((err, _req, res, _next) => {
  console.error('[Express Unhandled Error]', err);
  if (!res.headersSent) {
    res.status(500).json({ error: err?.message || 'Internal server error' });
  }
});

const server = app.listen(PORT, HOST, () => {
  console.log(`Poonthalir Express API listening on http://${HOST}:${PORT} (db=${db.mode}, cloudinary=${isCloudinaryConfigured()})`);
});

async function shutdown(signal) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
