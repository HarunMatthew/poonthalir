import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import {
  computeOfferPricing,
  evaluateCartPricing,
  generateReferralCode,
  normalizePromo,
  tierForLifetimePoints,
  validateOfferInput,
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
import {
  createWhatsAppService,
  normalizeIndianE164,
  renderTemplateBody,
} from './whatsappService.mjs';
import { translateProductNameServer } from './translateService.mjs';
import {
  buildPayuFormParams,
  formatPayuAmount,
  generatePayuTxnId,
  getPayuConfig as resolvePayuConfigFromEnv,
  verifyPayuReverseHash,
} from './payuHash.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || process.env.API_PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const DB_PATH = process.env.SQLITE_DB_PATH
  ? path.resolve(process.env.SQLITE_DB_PATH)
  : path.join(__dirname, 'poonthalir.db');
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

const whatsappService = createWhatsAppService({ db });
await whatsappService.syncEnvSenderIfEmpty();
await whatsappService.recoverStuckJobs();
whatsappService.startWorker();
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
  const prodDefaultOrigins =
    IS_PROD && !process.env.FRONTEND_URL && extra.length === 0
      ? ['https://poonthalir-one.vercel.app']
      : [];
  return [
    ...new Set(
      [
        BETTER_AUTH_URL,
        process.env.RENDER_EXTERNAL_URL,
        process.env.FRONTEND_URL,
        ...prodDefaultOrigins,
        ...extra,
        ...devOrigins,
      ]
        .filter(Boolean)
        .map((o) => o.replace(/\/+$/, ''))
    ),
  ];
}

const ALLOWED_ORIGINS = buildAllowedOrigins();

const { auth: betterAuthInstance, handler: betterAuthHandler, getSessionFromReq, fromNodeHeaders } = createBetterAuth(db, {
  secret: AUTH_SECRET,
  baseURL: BETTER_AUTH_URL,
  allowedOrigins: ALLOWED_ORIGINS,
});


// ============================================================================
// SERVER-SIDE WHATSAPP DISPATCHER (Async queue via whatsappService, never exposes tokens)
// ============================================================================
async function dispatchWhatsAppNotification(orderId, eventType, forceRetry = false) {
  return whatsappService.enqueueOrderNotification(orderId, eventType, { forceRetry });
}

async function dispatchStandaloneWhatsApp({ eventType, mobile, lang, message }) {
  const settings = await db.get('SELECT * FROM whatsapp_notification_settings WHERE id = 1');
  const storeSettings = await db.get('SELECT whatsapp_notifications_enabled FROM store_settings WHERE id = 1');
  const globalEnabled = settings ? Boolean(settings.is_enabled) : Boolean(storeSettings?.whatsapp_notifications_enabled);
  if (!globalEnabled) return null;

  const useLang = ['en', 'ta', 'hi'].includes(lang) ? lang : 'en';
  const normalized = normalizeIndianE164(mobile);
  const tpl = await db.get(
    `SELECT * FROM whatsapp_templates WHERE event_type = ? AND language = ?`,
    eventType,
    useLang
  );
  const templateName = tpl?.template_name || `poonthalir_${eventType}_${useLang}`;
  const activeSender = await whatsappService.getActiveSender();

  const id = crypto.randomUUID();
  if (!normalized) {
    await db.run(
      `INSERT INTO whatsapp_notifications (
         id, order_id, event_type, language, recipient_mobile, template_name,
         message_preview, status, error_code, error_message, is_permanent_error, attempts
       ) VALUES (?, NULL, ?, ?, ?, ?, ?, 'failed', 'INVALID_PHONE', 'Invalid Indian mobile number for E.164 +91 format.', 1, 1)`,
      id,
      eventType,
      useLang,
      String(mobile || ''),
      templateName,
      message
    );
    return db.get('SELECT * FROM whatsapp_notifications WHERE id = ?', id);
  }

  await db.run(
    `INSERT INTO whatsapp_notifications (
       id, order_id, event_type, language, recipient_mobile, template_name,
       message_preview, status, sender_id, sender_phone, attempts, max_attempts, next_retry_at
     ) VALUES (?, NULL, ?, ?, ?, ?, ?, 'pending', ?, ?, 0, 4, datetime('now'))`,
    id,
    eventType,
    useLang,
    normalized.metaTo,
    templateName,
    message,
    activeSender?.id || null,
    activeSender?.phone_number || null
  );
  void whatsappService.processQueueBatch();
  return db.get('SELECT * FROM whatsapp_notifications WHERE id = ?', id);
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

function normalizeVariant(row, includeAdminFields = false, todayIst = getIstNow().date) {
  const offerPricing = computeOfferPricing({
    mrp: row.mrp_price,
    offerPrice: row.offer_price,
    offerStartDate: row.offer_start_date,
    offerExpiryDate: row.offer_expiry_date,
    offerEnabled: row.offer_enabled !== undefined && row.offer_enabled !== null ? Boolean(row.offer_enabled) : true,
    todayIst,
  });
  const base = {
    id: row.id,
    product_id: row.product_id,
    variant_name: row.variant_name,
    weight_value: row.weight_value,
    weight_unit: row.weight_unit,
    mrp_price: Number(row.mrp_price),
    offer_price: Number(row.offer_price),
    selling_price: offerPricing.selling_price,
    is_offer_active: offerPricing.is_offer_active,
    offer_status: offerPricing.offer_status,
    offer_enabled: offerPricing.offer_enabled,
    discount_percentage: offerPricing.discount_percentage,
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
  const todayIst = getIstNow().date;
  const [allVariants, reviewRows, salesRows] = await Promise.all([
    onlyActiveVariants
      ? db.all('SELECT * FROM product_variants WHERE is_active = 1 ORDER BY display_order ASC, mrp_price DESC')
      : db.all('SELECT * FROM product_variants ORDER BY display_order ASC, mrp_price DESC'),
    db.all(
      `SELECT product_id, ROUND(AVG(rating), 1) AS avg_rating, COUNT(*) AS cnt
       FROM product_reviews WHERE is_approved = 1 GROUP BY product_id`
    ),
    db.all(
      `SELECT oi.product_id, SUM(oi.quantity) AS qty
       FROM order_items oi
       JOIN customer_orders o ON o.id = oi.order_id
       WHERE o.order_status <> 'cancelled' AND oi.product_id IS NOT NULL
       GROUP BY oi.product_id`
    ),
  ]);

  const variantsByProduct = {};
  for (const v of allVariants) {
    if (!variantsByProduct[v.product_id]) variantsByProduct[v.product_id] = [];
    variantsByProduct[v.product_id].push(normalizeVariant(v, includeAdminFields, todayIst));
  }

  const reviewMap = Object.fromEntries(
    reviewRows.map((r) => [r.product_id, { avg: Number(r.avg_rating), cnt: Number(r.cnt) }])
  );

  const salesMap = Object.fromEntries(
    salesRows.map((s) => [s.product_id, Number(s.qty)])
  );

  return products.map((row) => {
    const rev = reviewMap[row.id];
    const offerPricing = computeOfferPricing({
      mrp: row.original_price,
      offerPrice: row.offer_price,
      offerStartDate: row.offer_start_date,
      offerExpiryDate: row.offer_expiry_date,
      offerEnabled: row.offer_enabled !== undefined && row.offer_enabled !== null ? Boolean(row.offer_enabled) : true,
      todayIst,
    });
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
      selling_price: offerPricing.selling_price,
      is_offer_active: offerPricing.is_offer_active,
      offer_status: offerPricing.offer_status,
      offer_enabled: offerPricing.offer_enabled,
      discount_percentage: offerPricing.discount_percentage,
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
      sku, barcode, expiry_date, image_url, offer_start_date, offer_expiry_date, offer_enabled,
      is_active, display_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  const updateSql = `
    UPDATE product_variants SET
      variant_name = ?, weight_value = ?, weight_unit = ?,
      mrp_price = ?, offer_price = ?, cost_price = ?, discount_percentage = ?, stock_quantity = ?, low_stock_threshold = ?,
      sku = ?, barcode = ?, expiry_date = ?, image_url = ?, offer_start_date = ?, offer_expiry_date = ?, offer_enabled = ?,
      is_active = ?, display_order = ?, updated_at = datetime('now')
    WHERE id = ? AND product_id = ?
  `;

  for (let idx = 0; idx < variantsInput.length; idx += 1) {
    const v = variantsInput[idx];
    const vCheck = validateOfferInput({
      mrp: v.mrp_price,
      offerPrice: v.offer_price,
      offerStartDate: v.offer_start_date,
      offerExpiryDate: v.offer_expiry_date,
      offerEnabled: v.offer_enabled,
      label: `Variant "${v.variant_name || idx + 1}"`,
    });
    if (!vCheck.ok) throw new Error(vCheck.error);
    const mrp = vCheck.mrp;
    const offer = vCheck.offer_price;
    const cost = v.cost_price !== null && v.cost_price !== undefined && v.cost_price !== '' ? Number(v.cost_price) : null;
    const stock = Math.max(0, Math.floor(Number(v.stock_quantity ?? 0)));
    const lowThresh = Math.max(0, Math.floor(Number(v.low_stock_threshold ?? 10)));
    const disc = vCheck.discount_percentage;
    const offerEnabledInt = vCheck.offer_enabled ? 1 : 0;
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
        vCheck.offer_start_date || null,
        vCheck.offer_expiry_date || null,
        offerEnabledInt,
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
        vCheck.offer_start_date || null,
        vCheck.offer_expiry_date || null,
        offerEnabledInt,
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
      if (Number(variant.stock_quantity) < qty) {
        throw new Error(`Insufficient stock for "${product.name} (${variant.variant_name})". Only ${variant.stock_quantity} remaining.`);
      }
      const pricing = computeOfferPricing({
        mrp: variant.mrp_price,
        offerPrice: variant.offer_price,
        offerStartDate: variant.offer_start_date,
        offerExpiryDate: variant.offer_expiry_date,
        offerEnabled: variant.offer_enabled !== undefined && variant.offer_enabled !== null ? Boolean(variant.offer_enabled) : true,
        todayIst,
      });
      if (!(pricing.mrp > 0) || !(pricing.selling_price > 0)) {
        throw new Error(`Invalid pricing configured for "${product.name} (${variant.variant_name})".`);
      }
      const lineTotal = Number((pricing.selling_price * qty).toFixed(2));
      subtotal = Number((subtotal + lineTotal).toFixed(2));
      resolved.push({ product, variant, qty, unitMrp: pricing.mrp, unitPrice: pricing.selling_price, lineTotal });
    } else {
      if (Number(product.stock_quantity) < qty) {
        throw new Error(`Insufficient stock for "${product.name}". Only ${product.stock_quantity} remaining.`);
      }
      const pricing = computeOfferPricing({
        mrp: product.original_price,
        offerPrice: product.offer_price,
        offerStartDate: product.offer_start_date,
        offerExpiryDate: product.offer_expiry_date,
        offerEnabled: product.offer_enabled !== undefined && product.offer_enabled !== null ? Boolean(product.offer_enabled) : true,
        todayIst,
      });
      if (!(pricing.mrp > 0) || !(pricing.selling_price > 0)) {
        throw new Error(`Invalid pricing configured for "${product.name}".`);
      }
      const lineTotal = Number((pricing.selling_price * qty).toFixed(2));
      subtotal = Number((subtotal + lineTotal).toFixed(2));
      resolved.push({ product, variant: null, qty, unitMrp: pricing.mrp, unitPrice: pricing.selling_price, lineTotal });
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
const limitUpiAction = createRateLimiter({ windowMs: WINDOW_15M, max: 40, keyPrefix: 'upi_action' });

const UPI_PAYMENT_WINDOW_MS = 10 * 60 * 1000;

function isValidUpiId(raw) {
  const val = String(raw || '').trim();
  if (!val || val.length > 128) return false;
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}@[a-zA-Z0-9][a-zA-Z0-9.-]{1,63}$/.test(val);
}

function isValidUtrRef(raw) {
  const val = String(raw || '').trim();
  return /^[a-zA-Z0-9_-]{6,64}$/.test(val);
}

function buildUpiUri({ upiId, displayName, amount, orderNumber }) {
  const params = new URLSearchParams({
    pa: upiId,
    pn: displayName || 'POONTHALIR',
    am: Number(amount).toFixed(2),
    cu: 'INR',
    tr: orderNumber,
    tn: `Poonthalir Order ${orderNumber}`,
  });
  return `upi://pay?${params.toString()}`;
}

async function authorizeCustomerOrderAccess(req, order, urlObj) {
  const authHeader = String(req.headers.authorization || '');
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const headerToken = String(req.headers['x-payment-token'] || '').trim();
  const queryToken = urlObj?.searchParams?.get('token') || '';
  const rawToken = headerToken || bearerToken || queryToken;
  if (rawToken) {
    const verified = verifyToken(rawToken);
    if (verified) {
      if (
        verified.type === 'upi_payment' &&
        verified.order_id === order.id &&
        verified.order_number === order.order_number
      ) {
        return true;
      }
      if (verified.type === 'customer' && verified.mobile === order.customer_mobile) {
        return true;
      }
    }
  }
  const session = await getSessionFromReq(req);
  if (session?.user?.mobile && String(session.user.mobile).replace(/[^0-9]/g, '') === order.customer_mobile) {
    return true;
  }
  return false;
}

const CASHFREE_API_VERSION = process.env.CASHFREE_API_VERSION || '2025-01-01';

function getCashfreeConfig() {
  const rawEnv = String(process.env.CASHFREE_ENV || 'sandbox').trim().toLowerCase();
  if (rawEnv !== 'sandbox' && rawEnv !== 'production') {
    return { configured: false, invalidEnv: true, mode: 'sandbox', baseUrl: '', clientId: '', clientSecret: '' };
  }
  const mode = rawEnv;
  const baseUrl = mode === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg';
  const clientId = String(process.env.CASHFREE_CLIENT_ID || process.env.CASHFREE_APP_ID || '').trim();
  const clientSecret = String(process.env.CASHFREE_CLIENT_SECRET || process.env.CASHFREE_SECRET_KEY || '').trim();
  return {
    configured: Boolean(clientId && clientSecret),
    invalidEnv: false,
    mode,
    baseUrl,
    clientId,
    clientSecret,
  };
}

function isCashfreeConfigured() {
  return getCashfreeConfig().configured;
}

async function callCashfreeApi(apiPath, { method = 'GET', body } = {}) {
  const cfg = getCashfreeConfig();
  if (cfg.invalidEnv) {
    throw new Error('Invalid CASHFREE_ENV. Expected "sandbox" or "production".');
  }
  if (!cfg.configured) {
    throw new Error(`Cashfree (${cfg.mode}) credentials are not configured.`);
  }
  const targetUrl = `${cfg.baseUrl}${apiPath}`;
  if (
    !targetUrl.startsWith('https://sandbox.cashfree.com/pg/') &&
    !targetUrl.startsWith('https://api.cashfree.com/pg/')
  ) {
    throw new Error('Blocked invalid Cashfree API endpoint.');
  }
  const res = await fetch(targetUrl, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'x-api-version': CASHFREE_API_VERSION,
      'x-client-id': cfg.clientId,
      'x-client-secret': cfg.clientSecret,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const errMsg = json?.message || json?.error || `Cashfree API error (${res.status})`;
    const err = new Error(errMsg);
    err.statusCode = res.status;
    err.payload = json;
    throw err;
  }
  return json;
}

function verifyCashfreeWebhookSignature(req) {
  const cfg = getCashfreeConfig();
  if (!cfg.configured || cfg.invalidEnv) return false;
  const sigHeader = String(req.headers['x-webhook-signature'] || '').trim();
  const tsHeader = String(req.headers['x-webhook-timestamp'] || '').trim();
  const rawBody = typeof req.rawBody === 'string' ? req.rawBody : '';
  if (!sigHeader || !tsHeader || !rawBody) return false;

  const computedBase64 = crypto
    .createHmac('sha256', cfg.clientSecret)
    .update(`${tsHeader}${rawBody}`)
    .digest('base64');

  const sigBuf = Buffer.from(sigHeader, 'base64');
  const computedBuf = Buffer.from(computedBase64, 'base64');
  if (sigBuf.length === 0 || sigBuf.length !== computedBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, computedBuf);
}

function sanitizeCashfreePaymentForCustomer(row) {
  if (!row) return null;
  const { raw_order_response: _rawOrder, raw_payment_response: _rawPayment, ...safe } = row;
  return safe;
}

async function verifyAndSettleCashfreeOrder({ order, cfRow, via = 'api' }) {
  const paymentsPayload = await callCashfreeApi(
    `/orders/${encodeURIComponent(cfRow.merchant_order_id)}/payments`,
    { method: 'GET' }
  );
  const paymentsList = Array.isArray(paymentsPayload) ? paymentsPayload : [];
  const expectedAmount = Number(Number(order.total_amount).toFixed(2));

  const matchedSuccess = paymentsList.find((p) => {
    const statusOk = String(p?.payment_status || '').toUpperCase() === 'SUCCESS';
    const capturedOk = p?.is_captured !== false;
    const cfPayId = String(p?.cf_payment_id || '').trim();
    const paymentIdOk = cfPayId.length > 0;
    const orderMatch = String(p?.order_id || '') === cfRow.merchant_order_id;
    const currencyMatch = String(p?.payment_currency || '').toUpperCase() === 'INR';
    const amountMatch = Math.abs(Number(p?.payment_amount) - expectedAmount) <= 0.01;
    return statusOk && capturedOk && paymentIdOk && orderMatch && currencyMatch && amountMatch;
  });

  if (matchedSuccess) {
    const cfPaymentId = String(matchedSuccess.cf_payment_id).trim();
    const bankRef = matchedSuccess.bank_reference ? String(matchedSuccess.bank_reference) : null;
    const payGroup = matchedSuccess.payment_group ? String(matchedSuccess.payment_group) : null;
    const payMsg = matchedSuccess.payment_message ? String(matchedSuccess.payment_message) : 'Transaction successful';

    let finalOrderPaymentStatus = order.payment_status;
    let settled = false;

    await db.transaction(async (tx) => {
      const freshOrder = await tx.get('SELECT id, payment_status FROM customer_orders WHERE id = ?', order.id);
      if (!freshOrder) throw new Error('Order not found.');
      const freshCf = await tx.get('SELECT * FROM cashfree_payments WHERE id = ?', cfRow.id);
      const otherPaidCf = await tx.get(
        `SELECT id FROM cashfree_payments WHERE order_id = ? AND status = 'PAID' AND id != ? LIMIT 1`,
        order.id,
        cfRow.id
      );
      const paidUpi = await tx.get(
        `SELECT id FROM upi_payment_attempts WHERE order_id = ? AND status = 'PAID' LIMIT 1`,
        order.id
      );

      if (
        otherPaidCf ||
        paidUpi ||
        ['paid_upi', 'paid_at_store', 'refunded'].includes(freshOrder.payment_status)
      ) {
        finalOrderPaymentStatus = freshOrder.payment_status;
        settled = freshOrder.payment_status === 'paid_cashfree';
        return;
      }

      const nextVia =
        freshCf?.verified_via && freshCf.verified_via !== via ? 'both' : via;

      if (freshCf?.status !== 'PAID') {
        await tx.run(
          `UPDATE cashfree_payments
           SET status = 'PAID', cf_payment_id = ?, bank_reference = ?, payment_group = ?,
               payment_message = ?, verified_via = ?, raw_payment_response = ?,
               paid_at = datetime('now'), updated_at = datetime('now')
           WHERE id = ?`,
          cfPaymentId,
          bankRef,
          payGroup,
          payMsg,
          nextVia,
          JSON.stringify(matchedSuccess),
          cfRow.id
        );
      } else if (freshCf.verified_via !== nextVia) {
        await tx.run(
          `UPDATE cashfree_payments SET verified_via = ?, updated_at = datetime('now') WHERE id = ?`,
          nextVia,
          cfRow.id
        );
      }

      if (freshOrder.payment_status !== 'paid_cashfree') {
        await tx.run(
          `UPDATE customer_orders
           SET payment_status = 'paid_cashfree', payment_method = 'cashfree_upi', updated_at = datetime('now')
           WHERE id = ? AND payment_status = 'pending_payment'`,
          order.id
        );
      }
      const afterOrder = await tx.get('SELECT payment_status FROM customer_orders WHERE id = ?', order.id);
      finalOrderPaymentStatus = afterOrder?.payment_status || 'paid_cashfree';
      settled = finalOrderPaymentStatus === 'paid_cashfree';
    });

    const updated = await db.get('SELECT * FROM cashfree_payments WHERE id = ?', cfRow.id);
    if (settled) {
      void whatsappService.enqueueOrderNotification(order.id, 'payment_confirmation').catch(() => {});
    }
    return { settled, payment: updated, order_payment_status: finalOrderPaymentStatus };
  }

  // Not yet paid: inspect latest failed/pending attempt if any
  const latest = paymentsList[0] || null;
  if (latest) {
    const cfStatus = String(latest.payment_status || '').toUpperCase();
    const mappedStatus =
      cfStatus === 'FAILED' || cfStatus === 'USER_DROPPED' || cfStatus === 'CANCELLED'
        ? 'FAILED'
        : cfStatus === 'PENDING'
          ? 'PENDING'
          : cfRow.status;
    await db.run(
      `UPDATE cashfree_payments
       SET status = ?, cf_payment_id = COALESCE(?, cf_payment_id), payment_message = ?,
           raw_payment_response = ?, updated_at = datetime('now')
       WHERE id = ? AND status != 'PAID'`,
      mappedStatus,
      latest.cf_payment_id ? String(latest.cf_payment_id) : null,
      latest.payment_message ? String(latest.payment_message) : null,
      JSON.stringify(latest),
      cfRow.id
    );
    if (mappedStatus === 'FAILED' && cfRow.status !== 'FAILED') {
      void whatsappService.enqueueOrderNotification(order.id, 'payment_failed').catch(() => {});
    }
  }
  const updated = await db.get('SELECT * FROM cashfree_payments WHERE id = ?', cfRow.id);
  return { settled: false, payment: updated, order_payment_status: order.payment_status };
}

const PAYU_ORDER_EXPIRY_MINUTES = Math.max(5, Math.min(180, Number(process.env.PAYU_ORDER_EXPIRY_MINUTES || 30)));
const PAYU_ORDER_EXPIRY_MS = PAYU_ORDER_EXPIRY_MINUTES * 60 * 1000;

function getPayuConfig() {
  return resolvePayuConfigFromEnv(process.env);
}

function isPayuConfigured() {
  return getPayuConfig().configured;
}

async function callPayuPostService(command, var1, extraParams = {}) {
  const cfg = getPayuConfig();
  if (cfg.invalidEnv) {
    throw new Error('Invalid PAYU_ENV. Expected "test" or "production".');
  }
  if (!cfg.configured) {
    throw new Error(`PayU (${cfg.mode}) credentials are not configured.`);
  }
  if (
    cfg.postServiceUrl !== 'https://test.payu.in/merchant/postservice?form=2' &&
    cfg.postServiceUrl !== 'https://info.payu.in/merchant/postservice?form=2'
  ) {
    throw new Error('Blocked invalid PayU API endpoint.');
  }

  const hash = crypto
    .createHash('sha512')
    .update(`${cfg.key}|${command}|${var1}|${cfg.salt}`, 'utf8')
    .digest('hex')
    .toLowerCase();

  const formParams = new URLSearchParams({
    key: cfg.key,
    command,
    var1,
    ...extraParams,
    hash,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  let res;
  try {
    res = await fetch(cfg.postServiceUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: formParams.toString(),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const err = new Error(json?.msg || json?.message || `PayU API error (${res.status})`);
    err.statusCode = res.status;
    err.payload = json;
    throw err;
  }
  return json;
}

async function verifyPayuPayment(txnid, { retryNotFound = false } = {}) {
  let response = await callPayuPostService('verify_payment', txnid);
  let detail = response?.transaction_details?.[txnid] || null;
  const isNotFound =
    !detail ||
    String(detail?.status || '').toLowerCase() === 'not found' ||
    String(detail?.mihpayid || '').toLowerCase() === 'not found';
  if (retryNotFound && isNotFound) {
    await new Promise((r) => setTimeout(r, 1200));
    response = await callPayuPostService('verify_payment', txnid);
    detail = response?.transaction_details?.[txnid] || null;
  }
  return { response, detail };
}

function sanitizePayuPaymentForCustomer(row) {
  if (!row) return null;
  const { raw_init_payload: _rawInit, raw_response_payload: _rawResp, ...safe } = row;
  return safe;
}

function resolveTrustedOrigin(req, mode) {
  const candidates = [];
  if (process.env.FRONTEND_URL) candidates.push(process.env.FRONTEND_URL);
  if (req.headers.origin) {
    const normOrigin = String(req.headers.origin).trim().replace(/\/+$/, '');
    if (ALLOWED_ORIGINS.includes(normOrigin)) candidates.push(normOrigin);
  }
  if (mode === 'production' && IS_PROD) {
    candidates.push('https://poonthalir-one.vercel.app');
  }
  if (process.env.BETTER_AUTH_URL) candidates.push(process.env.BETTER_AUTH_URL);
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const protoHeader = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  if (!IS_PROD && hostHeader && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(hostHeader)) {
    candidates.push(`${protoHeader || 'http'}://${hostHeader}`);
  }
  const chosen = (candidates.find(Boolean) || ALLOWED_ORIGINS[0] || `http://127.0.0.1:${PORT}`).replace(/\/+$/, '');
  if (mode === 'production' && chosen.startsWith('http://') && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(chosen)) {
    return chosen.replace(/^http:\/\//i, 'https://');
  }
  return chosen;
}

function resolvePayuCallbackBaseUrl(req, mode) {
  if (process.env.PAYU_CALLBACK_BASE_URL) {
    return String(process.env.PAYU_CALLBACK_BASE_URL).trim().replace(/\/+$/, '');
  }
  if (process.env.RENDER_EXTERNAL_URL) {
    return String(process.env.RENDER_EXTERNAL_URL).trim().replace(/\/+$/, '');
  }
  if (process.env.BETTER_AUTH_URL) {
    return String(process.env.BETTER_AUTH_URL).trim().replace(/\/+$/, '');
  }
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const protoHeader = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  if (!IS_PROD && hostHeader && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(hostHeader)) {
    return `${protoHeader || 'http'}://${hostHeader}`;
  }
  return resolveTrustedOrigin(req, mode);
}

async function releaseOrderInventoryAtomic(
  tx,
  order,
  {
    nextOrderStatus = 'cancelled',
    cancelReason = 'Order cancelled',
    historyNote = `Updated to ${nextOrderStatus}`,
    movementType = 'order_cancel_restore',
    changedBy = 'system',
  } = {}
) {
  const claim = await tx.run(
    `UPDATE customer_orders
     SET stock_released = 1,
         order_status = ?,
         cancel_reason = COALESCE(cancel_reason, ?),
         cancellation_requested = CASE WHEN ? = 'cancelled' THEN 0 ELSE cancellation_requested END,
         updated_at = datetime('now')
     WHERE id = ? AND COALESCE(stock_released, 0) = 0 AND order_status <> 'collected'`,
    nextOrderStatus,
    cancelReason,
    nextOrderStatus,
    order.id
  );
  const changed = Number(claim?.changes ?? claim?.rowCount ?? 0);
  if (changed === 0) return false;

  const items = await tx.all('SELECT * FROM order_items WHERE order_id = ?', order.id);
  const restoreProdSql = 'UPDATE products SET stock_quantity = stock_quantity + ?, updated_at = datetime(\'now\') WHERE id = ?';
  const restoreVarSql = 'UPDATE product_variants SET stock_quantity = stock_quantity + ?, updated_at = datetime(\'now\') WHERE id = ?';
  const touched = new Set();

  for (const item of items) {
    if (item.variant_id) {
      await tx.run(restoreVarSql, item.quantity, item.variant_id);
      const afterV = await tx.get('SELECT stock_quantity FROM product_variants WHERE id = ?', item.variant_id);
      if (item.product_id && afterV) {
        await recordStockMovement(
          {
            productId: item.product_id,
            variantId: item.variant_id,
            movementType,
            quantityDelta: item.quantity,
            stockAfter: afterV.stock_quantity,
            reason: `${order.order_number}: ${historyNote}`,
            referenceId: order.id,
            adminEmail: changedBy === 'system' ? null : changedBy,
          },
          tx
        );
        touched.add(item.product_id);
      }
    } else if (item.product_id) {
      await tx.run(restoreProdSql, item.quantity, item.product_id);
      const afterP = await tx.get('SELECT stock_quantity FROM products WHERE id = ?', item.product_id);
      if (afterP) {
        await recordStockMovement(
          {
            productId: item.product_id,
            variantId: null,
            movementType,
            quantityDelta: item.quantity,
            stockAfter: afterP.stock_quantity,
            reason: `${order.order_number}: ${historyNote}`,
            referenceId: order.id,
            adminEmail: changedBy === 'system' ? null : changedBy,
          },
          tx
        );
      }
    }
  }
  for (const pid of touched) await syncProductSummaryFromVariants(pid, tx);
  await tx.run("UPDATE pickup_bookings SET status = 'cancelled' WHERE order_id = ?", order.id);

  if (order.order_status !== nextOrderStatus) {
    await tx.run(
      `INSERT INTO order_status_history (id, order_id, from_status, to_status, note, changed_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      order.id,
      order.order_status,
      nextOrderStatus,
      historyNote,
      changedBy
    );
  }
  return true;
}

async function expireAndReleaseOrderIfNeeded(orderId, { checkGateway = true } = {}) {
  const order = await db.get('SELECT * FROM customer_orders WHERE id = ?', orderId);
  if (!order) return { expired: false, settled: false, order: null };
  if (
    order.payment_status !== 'pending_payment' ||
    order.order_status === 'cancelled' ||
    Boolean(order.stock_released) ||
    !order.payment_expires_at
  ) {
    return { expired: false, settled: false, order };
  }
  const expMs = Date.parse(order.payment_expires_at);
  if (!Number.isFinite(expMs) || Date.now() < expMs) {
    return { expired: false, settled: false, order };
  }

  // Race guard: verify with gateway BEFORE releasing reserved inventory
  if (checkGateway && order.payment_method === 'payu_online' && isPayuConfigured()) {
    const attempts = await db.all(
      `SELECT * FROM payu_payments WHERE order_id = ? ORDER BY created_at DESC LIMIT 5`,
      order.id
    );
    for (const att of attempts) {
      if (att.status === 'EXPIRED' && !att.mihpayid) continue;
      try {
        const res = await verifyAndSettlePayuOrder({ order, payuRow: att, via: 'api' });
        if (res.settled) {
          const fresh = await db.get('SELECT * FROM customer_orders WHERE id = ?', order.id);
          return { expired: false, settled: true, order: fresh };
        }
      } catch {
        // If PayU verify API fails/times out right at expiry, do NOT blindly release stock if attempt is still PENDING
        return { expired: false, settled: false, order };
      }
    }
  }

  let didExpire = false;
  await db.transaction(async (tx) => {
    const fresh = await tx.get('SELECT * FROM customer_orders WHERE id = ?', order.id);
    if (!fresh || fresh.payment_status !== 'pending_payment' || fresh.order_status === 'cancelled' || Boolean(fresh.stock_released)) {
      return;
    }
    await tx.run(
      `UPDATE payu_payments SET status = 'EXPIRED', updated_at = datetime('now')
       WHERE order_id = ? AND status IN ('CREATED', 'PENDING')`,
      order.id
    );
    didExpire = await releaseOrderInventoryAtomic(tx, fresh, {
      nextOrderStatus: 'cancelled',
      cancelReason: 'Online payment reservation expired before completion',
      historyNote: 'Auto-cancelled after payment reservation expiry; reserved inventory restored',
      movementType: 'order_expired_release',
      changedBy: 'system',
    });
  });

  const after = await db.get('SELECT * FROM customer_orders WHERE id = ?', order.id);
  return { expired: didExpire, settled: false, order: after };
}

async function releaseExpiredUnpaidOrders() {
  try {
    const nowIso = new Date().toISOString();
    const candidates = await db.all(
      `SELECT id, payment_expires_at FROM customer_orders
       WHERE payment_status = 'pending_payment'
         AND order_status <> 'cancelled'
         AND COALESCE(stock_released, 0) = 0
         AND payment_expires_at IS NOT NULL
         AND payment_expires_at <= ?
       LIMIT 25`,
      nowIso
    );
    for (const c of candidates) {
      await expireAndReleaseOrderIfNeeded(c.id, { checkGateway: true }).catch(() => {});
    }
  } catch {
    // Non-fatal background sweep error
  }
}

async function verifyAndSettlePayuOrder({ order, payuRow, via = 'api', retryNotFound = false }) {
  const { response: verifyResp, detail: txnDetail } = await verifyPayuPayment(payuRow.txnid, { retryNotFound });
  const expectedAmount = Number(Number(order.total_amount).toFixed(2));
  const statusLower = String(txnDetail?.status || '').trim().toLowerCase();
  const unmappedLower = String(txnDetail?.unmappedstatus || '').trim().toLowerCase();
  const mihpayid = String(txnDetail?.mihpayid || '').trim();
  const mihpayidValid = Boolean(mihpayid) && mihpayid.toLowerCase() !== 'not found';
  const txnMatch = !txnDetail?.txnid || String(txnDetail.txnid).trim() === payuRow.txnid;
  const cfgKey = getPayuConfig().key;
  const respKey = txnDetail?.key || txnDetail?.merchant_key ? String(txnDetail.key || txnDetail.merchant_key).trim() : cfgKey;
  const keyOk = respKey === cfgKey;
  const currencyVal = txnDetail?.currency ? String(txnDetail.currency).trim().toUpperCase() : 'INR';
  const currencyOk = currencyVal === 'INR';
  const rawAmt = txnDetail?.amt ?? txnDetail?.transaction_amount ?? txnDetail?.amount;
  const parsedAmt = Number(rawAmt);
  const amountOk = Number.isFinite(parsedAmt) && Math.abs(parsedAmt - expectedAmount) <= 0.01;

  if (statusLower === 'success' && mihpayidValid && txnMatch && keyOk && currencyOk && amountOk) {
    const payMode = txnDetail?.mode ? String(txnDetail.mode).trim().toUpperCase() : null;
    const bankCode = txnDetail?.bankcode ? String(txnDetail.bankcode).trim() : null;
    const bankRefNum = txnDetail?.bank_ref_num
      ? String(txnDetail.bank_ref_num).trim()
      : txnDetail?.bank_ref_no
        ? String(txnDetail.bank_ref_no).trim()
        : null;
    const netDebit = Number.isFinite(Number(txnDetail?.net_amount_debit))
      ? Number(txnDetail.net_amount_debit)
      : null;
    const addCharges = Number.isFinite(Number(txnDetail?.additional_charges ?? txnDetail?.additionalCharges))
      ? Number(txnDetail?.additional_charges ?? txnDetail?.additionalCharges)
      : null;

    let finalOrderPaymentStatus = order.payment_status;
    let settled = false;
    let shouldSendConfirmation = false;
    let lateAfterExpiry = false;

    await db.transaction(async (tx) => {
      const freshOrder = await tx.get('SELECT * FROM customer_orders WHERE id = ?', order.id);
      if (!freshOrder) throw new Error('Order not found.');
      const freshPayu = await tx.get('SELECT * FROM payu_payments WHERE id = ?', payuRow.id);
      const otherPaidPayu = await tx.get(
        `SELECT id FROM payu_payments WHERE order_id = ? AND status = 'PAID' AND id != ? LIMIT 1`,
        order.id,
        payuRow.id
      );
      const paidCf = await tx.get(
        `SELECT id FROM cashfree_payments WHERE order_id = ? AND status = 'PAID' LIMIT 1`,
        order.id
      );
      const paidUpi = await tx.get(
        `SELECT id FROM upi_payment_attempts WHERE order_id = ? AND status = 'PAID' LIMIT 1`,
        order.id
      );

      if (
        otherPaidPayu ||
        paidCf ||
        paidUpi ||
        ['paid_cashfree', 'paid_upi', 'paid_at_store', 'refunded'].includes(freshOrder.payment_status)
      ) {
        finalOrderPaymentStatus = freshOrder.payment_status;
        settled = freshOrder.payment_status === 'paid_payu';
        return;
      }

      const prevVia = freshPayu?.verified_via || null;
      const nextVia =
        prevVia && prevVia !== via && (prevVia === 'webhook' || via === 'webhook' || prevVia === 'both')
          ? 'both'
          : prevVia === 'both'
            ? 'both'
            : via;

      // Reject settlement if order already expired/cancelled and inventory was released
      if (freshOrder.order_status === 'cancelled' || Boolean(freshOrder.stock_released)) {
        lateAfterExpiry = true;
        finalOrderPaymentStatus = freshOrder.payment_status;
        settled = false;
        const lateNote = `[Late PayU Payment mihpayid=${mihpayid} txnid=${payuRow.txnid} received after order expiry/cancellation; manual refund/review required]`;
        const nextAdminNotes = freshOrder.admin_notes?.includes(mihpayid)
          ? freshOrder.admin_notes
          : [freshOrder.admin_notes, lateNote].filter(Boolean).join('\n');
        await tx.run(
          `UPDATE payu_payments
           SET status = 'PAID', mihpayid = ?, net_amount_debit = COALESCE(?, net_amount_debit),
               additional_charges = COALESCE(?, additional_charges), unmapped_status = ?,
               payment_mode = COALESCE(?, payment_mode), bank_code = COALESCE(?, bank_code),
               bank_ref_num = COALESCE(?, bank_ref_num), payment_message = ?,
               verified_via = ?, raw_response_payload = ?, paid_at = COALESCE(paid_at, datetime('now')),
               updated_at = datetime('now')
           WHERE id = ?`,
          mihpayid,
          netDebit,
          addCharges,
          unmappedLower || 'captured',
          payMode,
          bankCode,
          bankRefNum,
          'Late payment received after order expiry/cancellation — manual refund review required',
          nextVia,
          JSON.stringify(verifyResp),
          payuRow.id
        );
        await tx.run(
          `UPDATE customer_orders SET admin_notes = ?, updated_at = datetime('now') WHERE id = ?`,
          nextAdminNotes,
          order.id
        );
        return;
      }

      if (freshPayu?.status !== 'PAID') {
        await tx.run(
          `UPDATE payu_payments
           SET status = 'PAID', mihpayid = ?, net_amount_debit = COALESCE(?, net_amount_debit),
               additional_charges = COALESCE(?, additional_charges), unmapped_status = ?,
               payment_mode = COALESCE(?, payment_mode), bank_code = COALESCE(?, bank_code),
               bank_ref_num = COALESCE(?, bank_ref_num), error_code = NULL,
               payment_message = ?, verified_via = ?, raw_response_payload = ?,
               paid_at = datetime('now'), updated_at = datetime('now')
           WHERE id = ?`,
          mihpayid,
          netDebit,
          addCharges,
          unmappedLower || 'captured',
          payMode,
          bankCode,
          bankRefNum,
          'Transaction successful',
          nextVia,
          JSON.stringify(verifyResp),
          payuRow.id
        );
      } else if (freshPayu.verified_via !== nextVia) {
        await tx.run(
          `UPDATE payu_payments SET verified_via = ?, updated_at = datetime('now') WHERE id = ?`,
          nextVia,
          payuRow.id
        );
      }

      if (freshOrder.payment_status !== 'paid_payu') {
        const upd = await tx.run(
          `UPDATE customer_orders
           SET payment_status = 'paid_payu',
               payment_method = 'payu_online',
               payment_gateway = 'payu',
               updated_at = datetime('now')
           WHERE id = ? AND payment_status = 'pending_payment' AND COALESCE(stock_released, 0) = 0 AND order_status <> 'cancelled'`,
          order.id
        );
        shouldSendConfirmation = Number(upd?.changes ?? upd?.rowCount ?? 0) > 0;
      }
      const afterOrder = await tx.get('SELECT payment_status FROM customer_orders WHERE id = ?', order.id);
      finalOrderPaymentStatus = afterOrder?.payment_status || 'pending_payment';
      settled = finalOrderPaymentStatus === 'paid_payu';
    });

    const updated = await db.get('SELECT * FROM payu_payments WHERE id = ?', payuRow.id);
    if (settled && shouldSendConfirmation) {
      void whatsappService.enqueueOrderNotification(order.id, 'payment_confirmation').catch(() => {});
    }
    return {
      settled,
      lateAfterExpiry,
      payment: updated,
      order_payment_status: finalOrderPaymentStatus,
    };
  }

  // Non-success: failure / pending / mismatch / not found — NEVER mark order paid
  let mappedStatus = payuRow.status;
  let failureMsg = null;
  if (statusLower === 'success' && (!mihpayidValid || !txnMatch || !keyOk || !currencyOk || !amountOk)) {
    mappedStatus = 'FAILED';
    failureMsg = !keyOk
      ? 'Merchant key mismatch during verification'
      : !txnMatch
      ? 'Transaction ID mismatch during verification'
      : !currencyOk
        ? `Unsupported currency: ${currencyVal}`
        : !amountOk
          ? `Amount mismatch: expected ${expectedAmount}, got ${rawAmt}`
          : 'Missing PayU payment reference';
  } else if (statusLower === 'failure') {
    mappedStatus = unmappedLower === 'usercancelled' ? 'CANCELLED' : 'FAILED';
    failureMsg = txnDetail?.error_Message || txnDetail?.field9 || 'Payment not completed';
  } else if (statusLower === 'pending') {
    mappedStatus = 'PENDING';
    failureMsg = txnDetail?.error_Message || 'Payment confirmation pending at bank';
  }

  if (mappedStatus !== payuRow.status || failureMsg || txnDetail) {
    await db.run(
      `UPDATE payu_payments
       SET status = ?,
           mihpayid = COALESCE(?, mihpayid),
           unmapped_status = COALESCE(?, unmapped_status),
           payment_mode = COALESCE(?, payment_mode),
           bank_code = COALESCE(?, bank_code),
           bank_ref_num = COALESCE(?, bank_ref_num),
           error_code = COALESCE(?, error_code),
           payment_message = COALESCE(?, payment_message),
           raw_response_payload = COALESCE(?, raw_response_payload),
           updated_at = datetime('now')
       WHERE id = ? AND status != 'PAID'`,
      mappedStatus,
      mihpayidValid ? mihpayid : null,
      unmappedLower || null,
      txnDetail?.mode ? String(txnDetail.mode).trim().toUpperCase() : null,
      txnDetail?.bankcode ? String(txnDetail.bankcode).trim() : null,
      txnDetail?.bank_ref_num ? String(txnDetail.bank_ref_num).trim() : null,
      txnDetail?.error_code || txnDetail?.error || null,
      failureMsg,
      verifyResp ? JSON.stringify(verifyResp) : null,
      payuRow.id
    );
    if ((mappedStatus === 'FAILED' || mappedStatus === 'CANCELLED') && payuRow.status !== 'FAILED' && payuRow.status !== 'CANCELLED') {
      void whatsappService.enqueueOrderNotification(order.id, 'payment_failed').catch(() => {});
    }
  }

  const updated = await db.get('SELECT * FROM payu_payments WHERE id = ?', payuRow.id);
  return {
    settled: false,
    lateAfterExpiry: false,
    mismatch: statusLower === 'success' && (!mihpayidValid || !txnMatch || !keyOk || !currencyOk || !amountOk),
    payment: updated,
    order_payment_status: order.payment_status,
  };
}

// Mount Better Auth before express.json() so it handles its own raw body parsing
app.all(/^\/api\/auth\/better(\/.*)?$/, (req, res) => betterAuthHandler(req, res));

app.use(
  express.json({
    limit: '20mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    },
  })
);
app.use(
  express.urlencoded({
    extended: false,
    limit: '2mb',
    verify: (req, _res, buf) => {
      if (req.rawBody === undefined) {
        req.rawBody = buf.toString('utf8');
      }
    },
  })
);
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
        headers: fromNodeHeaders(req.headers),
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
        headers: fromNodeHeaders(req.headers),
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
        headers: fromNodeHeaders(req.headers),
        asResponse: true,
      });
      const setCookie = result.headers.getSetCookie?.() || [];
      if (setCookie.length) res.setHeader('Set-Cookie', setCookie);
      return sendJson(res, 200, { ok: true });
    }

    // Storefront Public Data (NEVER exposes cost_price, supplier_id, target_mobile promos, or customer mobiles)
    if (pathname === '/api/storefront' && method === 'GET') {
      const { date: todayIst } = getIstNow();
      const [settingsRow, categoriesRows, campaignRow, rawProducts, promotionsRows, holidaysRows] =
        await Promise.all([
          db.get('SELECT * FROM store_settings WHERE id = 1'),
          db.all('SELECT * FROM categories WHERE is_active = 1 ORDER BY display_order ASC, name ASC'),
          db.get('SELECT * FROM monthly_campaigns WHERE is_active = 1 ORDER BY updated_at DESC LIMIT 1'),
          db.all(
            `SELECT p.*, c.name AS category_name, c.name_ta AS category_name_ta, c.name_hi AS category_name_hi, c.slug AS category_slug
             FROM products p LEFT JOIN categories c ON c.id = p.category_id
             WHERE p.is_published = 1 ORDER BY lower(p.name) ASC, p.id ASC`
          ),
          db.all(
            `SELECT * FROM promotions
             WHERE is_active = 1 AND target_mobile IS NULL AND start_date <= ? AND end_date >= ?
             ORDER BY created_at DESC`,
            todayIst,
            todayIst
          ),
          db.all('SELECT * FROM store_holidays ORDER BY holiday_date ASC'),
        ]);

      const settings = normalizeSettings(settingsRow);
      const categories = categoriesRows.map(normalizeCategory);
      const products = await hydrateProducts(rawProducts, { onlyActiveVariants: true, includeAdminFields: false });
      const promotions = promotionsRows.map(normalizePromo);
      const holidays = holidaysRows.map(normalizeHoliday);
      const payuCfg = getPayuConfig();

      res.setHeader('Cache-Control', 'no-store');
      return sendJson(res, 200, {
        settings,
        categories,
        activeCampaign: campaignRow ? normalizeCampaign(campaignRow) : null,
        products,
        promotions,
        holidays,
        online_payment_enabled: payuCfg.configured,
        payu_enabled: payuCfg.configured,
        payu_mode: payuCfg.mode,
        cashfree_enabled: false,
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
      const rawPaymentMethod = body.payment_method === undefined || body.payment_method === null || body.payment_method === ''
        ? 'pay_at_store'
        : String(body.payment_method).trim();
      if (rawPaymentMethod === 'cashfree_upi') {
        return sendJson(res, 400, {
          error: 'Cashfree online payment has been retired. Please select PayU Online Payment or Pay at Store.',
        });
      }
      if (rawPaymentMethod !== 'pay_at_store' && rawPaymentMethod !== 'payu_online') {
        return sendJson(res, 400, { error: 'Invalid payment method. Please select PayU Online Payment or Pay at Store.' });
      }
      const paymentMethod = rawPaymentMethod;
      const items = Array.isArray(body.items) ? body.items : [];
      const rawCustomerEmail = String(body.customer_email || '').trim().toLowerCase();
      let resolvedCustomerEmail = rawCustomerEmail;
      if (!resolvedCustomerEmail) {
        const custSess = await getSessionFromReq(req).catch(() => null);
        if (custSess?.user?.email) {
          resolvedCustomerEmail = String(custSess.user.email).trim().toLowerCase();
        }
      }
      const isValidEmailFormat = (val) => /^[^\s@]{1,64}@[^\s@]+\.[A-Za-z]{2,}$/.test(String(val || '').trim());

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
            payment_method: dupOrder.payment_method || 'pay_at_store',
            payment_gateway: dupOrder.payment_gateway || null,
            payment_expires_at: dupOrder.payment_expires_at || null,
            customer_token: signToken({ type: 'customer', mobile: dupOrder.customer_mobile, exp: Date.now() + 86400000 }),
            payment_token: signToken({
              type: 'upi_payment',
              order_id: dupOrder.id,
              order_number: dupOrder.order_number,
              mobile: dupOrder.customer_mobile,
              exp: Date.now() + 86400000,
            }),
          });
        }
      }

      if (paymentMethod === 'payu_online') {
        if (!isPayuConfigured()) {
          return sendJson(res, 400, { error: 'PayU online payment is not currently configured.' });
        }
        if (!resolvedCustomerEmail || !isValidEmailFormat(resolvedCustomerEmail)) {
          return sendJson(res, 400, { error: 'A valid customer email address is required for PayU online payment.' });
        }
      } else if (resolvedCustomerEmail && !isValidEmailFormat(resolvedCustomerEmail)) {
        return sendJson(res, 400, { error: 'Please enter a valid email address.' });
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

      const paymentGateway = paymentMethod === 'payu_online' ? 'payu' : 'pay_at_store';
      const paymentExpiresAt =
        paymentMethod === 'payu_online'
          ? new Date(Date.now() + PAYU_ORDER_EXPIRY_MS).toISOString()
          : null;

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
              id, order_number, customer_name, customer_mobile, customer_email, order_notes,
              pickup_date, pickup_slot_id, pickup_slot_label,
              subtotal, total_amount, promo_code, promotion_id, promo_discount,
              loyalty_points_used, loyalty_discount, loyalty_points_earned, idempotency_key,
              payment_method, payment_gateway, payment_expires_at, stock_released,
              payment_status, order_status, preferred_language, whatsapp_consent
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending_payment', 'new_order', ?, ?)`, orderId, orderNumber, customerName, cleanMobile, resolvedCustomerEmail || null, orderNotes,
            pickupDate, slot.id, slot.label, subtotal, finalTotal,
            evalRes.primary_promotion?.code || couponCode || null,
            evalRes.primary_promotion?.id || null,
            promoDiscount, loyaltyPointsUsed, loyaltyDiscount, loyaltyPointsEarned, idempotencyKey,
            paymentMethod, paymentGateway, paymentExpiresAt, preferredLanguage, whatsappConsent);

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
            const { product, variant, qty, unitMrp, unitPrice, lineTotal } = entry;
            await tx.run(
              insertItemSql,
              crypto.randomUUID(), orderId, product.id, variant ? variant.id : null,
              product.name, product.brand, variant ? variant.variant_name : product.quantity_label,
              variant ? variant.variant_name : null, variant ? variant.sku : product.sku || null,
              qty, unitMrp, unitPrice, lineTotal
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
      const paymentToken = signToken({
        type: 'upi_payment',
        order_id: orderId,
        order_number: orderNumber,
        mobile: cleanMobile,
        exp: Date.now() + 86400000,
      });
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
        payment_method: paymentMethod,
        payment_gateway: paymentGateway,
        payment_expires_at: paymentExpiresAt,
        customer_token: customerToken,
        payment_token: paymentToken,
        whatsapp_notification: notifResult
          ? { status: notifResult.status, error_message: notifResult.error_message, message_preview: notifResult.message_preview }
          : { status: 'skipped' },
      });
    }

    // Legacy manual UPI QR & UTR endpoints are retired (410 Gone)
    if (pathname === '/api/upi-payments/initiate' || pathname.startsWith('/api/upi-payments/')) {
      return sendJson(res, 410, {
        error: 'Manual UPI QR payments have been retired. Please use PayU Online Payment or Pay at Store.',
      });
    }

    // Legacy Cashfree creation is retired (410 Gone); historical verify & webhook remain read-safe for past orders
    if (pathname === '/api/cashfree/create-order' && method === 'POST') {
      return sendJson(res, 410, {
        error: 'Cashfree payment initiation has been retired. Please use PayU Online Payment or Pay at Store.',
      });
    }

    if (pathname.startsWith('/api/cashfree/verify/') && method === 'GET') {
      if (!limitUpiAction(req, res)) return;
      const orderNumber = decodeURIComponent(pathname.split('/').pop() || '').trim().toUpperCase();
      if (!orderNumber) return sendJson(res, 400, { error: 'Invalid order number.' });

      const order = await db.get('SELECT * FROM customer_orders WHERE order_number = ?', orderNumber);
      if (!order) return sendJson(res, 404, { error: 'Order not found.' });
      if (!(await authorizeCustomerOrderAccess(req, order, url))) {
        return sendJson(res, 401, { error: 'Unauthorized to verify payment for this order.' });
      }

      const latestCf = await db.get(
        `SELECT * FROM cashfree_payments
         WHERE order_id = ?
         ORDER BY CASE WHEN status = 'PAID' THEN 0 WHEN status IN ('CREATED', 'PENDING') THEN 1 ELSE 2 END ASC,
                  created_at DESC
         LIMIT 1`,
        order.id
      );
      if (!latestCf) {
        return sendJson(res, 404, { error: 'No historical Cashfree payment record found for this order.' });
      }

      if (latestCf.status === 'PAID' || order.payment_status === 'paid_cashfree' || !isCashfreeConfigured()) {
        return sendJson(res, 200, {
          settled: latestCf.status === 'PAID' && order.payment_status === 'paid_cashfree',
          historical: true,
          payment: sanitizeCashfreePaymentForCustomer(latestCf),
          order_payment_status: order.payment_status,
          order_total: order.total_amount,
        });
      }

      const result = await verifyAndSettleCashfreeOrder({ order, cfRow: latestCf, via: 'api' });
      return sendJson(res, 200, {
        settled: result.settled,
        historical: true,
        payment: sanitizeCashfreePaymentForCustomer(result.payment),
        order_payment_status: result.order_payment_status,
        order_total: order.total_amount,
      });
    }

    if (pathname === '/api/cashfree/webhook' && method === 'POST') {
      if (!verifyCashfreeWebhookSignature(req)) {
        return sendJson(res, 401, { error: 'Invalid Cashfree webhook signature.' });
      }
      const tsHeader = String(req.headers['x-webhook-timestamp'] || '').trim();
      const rawBody = typeof req.rawBody === 'string' ? req.rawBody : '';
      const eventKey = crypto.createHash('sha256').update(`${tsHeader}|${rawBody}`).digest('hex');

      const body = await readBody(req);
      const eventType = String(body?.type || '').trim();
      const merchantOrderId = String(body?.data?.order?.order_id || '').trim();
      const cfPaymentId = body?.data?.payment?.cf_payment_id ? String(body.data.payment.cf_payment_id) : null;

      // Atomically claim the webhook event key before processing
      const claimRes = await db.run(
        `INSERT INTO cashfree_webhook_events (event_key, event_type, merchant_order_id, cf_payment_id)
         VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
        eventKey,
        eventType || null,
        merchantOrderId || null,
        cfPaymentId
      );
      const claimedRows = Number(claimRes?.changes ?? claimRes?.rowCount ?? 0);
      if (claimedRows === 0) {
        return sendJson(res, 200, { ok: true, idempotent: true });
      }

      try {
        if (merchantOrderId) {
          const cfRow = await db.get('SELECT * FROM cashfree_payments WHERE merchant_order_id = ?', merchantOrderId);
          if (cfRow) {
            const order = await db.get('SELECT * FROM customer_orders WHERE id = ?', cfRow.order_id);
            if (order) {
              await verifyAndSettleCashfreeOrder({ order, cfRow, via: 'webhook' });
            }
          }
        }
        return sendJson(res, 200, { ok: true, idempotent: false });
      } catch (whErr) {
        // Release claim on transient failure so Cashfree can legitimately retry
        await db.run('DELETE FROM cashfree_webhook_events WHERE event_key = ?', eventKey).catch(() => {});
        return sendJson(res, 500, { error: whErr?.message || 'Temporary error processing Cashfree webhook.' });
      }
    }

    // PayU India Hosted Checkout Endpoints
    if (pathname === '/api/payu/create-order' && method === 'POST') {
      if (!limitUpiAction(req, res)) return;
      const payuCfg = getPayuConfig();
      if (payuCfg.maskedOrPlaceholder) {
        return sendJson(res, 400, {
          error: 'PayU credentials appear masked or placeholder. Reveal and copy the unmasked Salt v1 from your PayU Dashboard.',
        });
      }
      if (payuCfg.invalidEnv || !payuCfg.configured) {
        return sendJson(res, 400, { error: 'PayU online payment is not configured.' });
      }
      const body = await readBody(req);
      const orderNumber = String(body.order_number || '').trim().toUpperCase();
      const retry = Boolean(body.retry);
      if (!orderNumber) return sendJson(res, 400, { error: 'order_number is required.' });

      let order = await db.get('SELECT * FROM customer_orders WHERE order_number = ?', orderNumber);
      if (!order) return sendJson(res, 404, { error: 'Order not found.' });
      if (!(await authorizeCustomerOrderAccess(req, order, url))) {
        return sendJson(res, 401, { error: 'Unauthorized to access payment for this order.' });
      }

      // Check and enforce payment reservation expiry before allowing payment attempt
      const expCheck = await expireAndReleaseOrderIfNeeded(order.id, { checkGateway: true });
      if (expCheck.order) order = expCheck.order;
      if (expCheck.settled) {
        const paidRow = await db.get(
          `SELECT * FROM payu_payments WHERE order_id = ? AND status = 'PAID' ORDER BY created_at DESC LIMIT 1`,
          order.id
        );
        return sendJson(res, 409, {
          error: 'Payment for this order has already been completed.',
          settled: true,
          payment: sanitizePayuPaymentForCustomer(paidRow),
        });
      }

      if (order.order_status === 'cancelled' || Boolean(order.stock_released)) {
        return sendJson(res, 409, { error: 'Order is cancelled or payment reservation has expired. Please place a new order.' });
      }
      if (['paid_payu', 'paid_cashfree', 'paid_upi', 'paid_at_store', 'refunded'].includes(order.payment_status)) {
        return sendJson(res, 409, { error: 'Payment for this order is already completed.' });
      }

      const [existingPaidPayu, existingPaidCf, existingPaidUpi] = await Promise.all([
        db.get(`SELECT id FROM payu_payments WHERE order_id = ? AND status = 'PAID' LIMIT 1`, order.id),
        db.get(`SELECT id FROM cashfree_payments WHERE order_id = ? AND status = 'PAID' LIMIT 1`, order.id),
        db.get(`SELECT id FROM upi_payment_attempts WHERE order_id = ? AND status = 'PAID' LIMIT 1`, order.id),
      ]);
      if (existingPaidPayu || existingPaidCf || existingPaidUpi) {
        return sendJson(res, 409, { error: 'Payment for this order is already completed.' });
      }

      let customerEmail = String(order.customer_email || '').trim().toLowerCase();
      if (!customerEmail && body.customer_email) {
        customerEmail = String(body.customer_email).trim().toLowerCase();
      }
      if (!customerEmail || !/^[^\s@]{1,64}@[^\s@]+\.[A-Za-z]{2,}$/.test(customerEmail)) {
        return sendJson(res, 400, { error: 'A valid customer email address is required for PayU payment.' });
      }
      if (!order.customer_email) {
        await db.run(
          `UPDATE customer_orders SET customer_email = ?, updated_at = datetime('now') WHERE id = ? AND customer_email IS NULL`,
          customerEmail,
          order.id
        );
      }

      const callbackBase = resolvePayuCallbackBaseUrl(req, payuCfg.mode);
      const surl = `${callbackBase}/api/payu/callback`;
      const furl = `${callbackBase}/api/payu/callback`;
      const amountStr = formatPayuAmount(order.total_amount);
      const rawFirstName = String(order.customer_name || '').trim().split(/\s+/)[0] || String(order.customer_name || '');
      const rawProductInfo = `Poonthalir Order ${order.order_number}`;
      const phone = String(order.customer_mobile || '').replace(/[^0-9]/g, '').slice(-10);

      const activePayu = await db.get(
        `SELECT * FROM payu_payments WHERE order_id = ? AND status IN ('CREATED', 'PENDING') ORDER BY created_at DESC LIMIT 1`,
        order.id
      );

      if (activePayu && !retry) {
        const expMs = activePayu.expires_at ? Date.parse(activePayu.expires_at) : NaN;
        const isExpired = Number.isFinite(expMs) && Date.now() >= expMs;
        if (!isExpired && activePayu.status === 'CREATED') {
          const formParams = buildPayuFormParams({
            key: payuCfg.key,
            salt: payuCfg.salt,
            txnid: activePayu.txnid,
            amount: amountStr,
            productinfo: rawProductInfo,
            firstname: rawFirstName,
            email: customerEmail,
            phone,
            surl,
            furl,
            udf1: order.order_number,
            udf2: activePayu.id,
          });
          return sendJson(res, 200, {
            payment: sanitizePayuPaymentForCustomer(activePayu),
            checkout_url: payuCfg.checkoutUrl,
            form_params: formParams,
            payu_mode: payuCfg.mode,
          });
        }
        if (activePayu.status === 'PENDING') {
          const priorCheck = await verifyAndSettlePayuOrder({ order, payuRow: activePayu, via: 'api' });
          if (priorCheck.settled) {
            return sendJson(res, 409, {
              error: 'Payment for this order has already been completed.',
              settled: true,
              payment: sanitizePayuPaymentForCustomer(priorCheck.payment),
            });
          }
        }
      }

      if (activePayu && retry) {
        const priorCheck = await verifyAndSettlePayuOrder({ order, payuRow: activePayu, via: 'api' });
        if (priorCheck.settled) {
          return sendJson(res, 409, {
            error: 'Payment for this order has already been completed.',
            settled: true,
            payment: sanitizePayuPaymentForCustomer(priorCheck.payment),
          });
        }
      }

      const priorCountRow = await db.get('SELECT COUNT(*) AS cnt FROM payu_payments WHERE order_id = ?', order.id);
      const attemptNum = Number(priorCountRow?.cnt || 0) + 1;
      const txnid = generatePayuTxnId(order.order_number, attemptNum);
      if (txnid.length > 25) {
        return sendJson(res, 500, { error: 'Generated PayU txnid exceeded 25 characters.' });
      }
      const payuRowId = crypto.randomUUID();
      const attemptExpiresAt = order.payment_expires_at || new Date(Date.now() + PAYU_ORDER_EXPIRY_MS).toISOString();

      const formParams = buildPayuFormParams({
        key: payuCfg.key,
        salt: payuCfg.salt,
        txnid,
        amount: amountStr,
        productinfo: rawProductInfo,
        firstname: rawFirstName,
        email: customerEmail,
        phone,
        surl,
        furl,
        udf1: order.order_number,
        udf2: payuRowId,
      });
      const sanitizedInitRecord = {
        txnid: formParams.txnid,
        amount: formParams.amount,
        productinfo: formParams.productinfo,
        firstname: formParams.firstname,
        email: formParams.email,
        surl: formParams.surl,
        furl: formParams.furl,
        udf1: formParams.udf1,
        udf2: formParams.udf2,
      };

      await db.transaction(async (tx) => {
        const freshOrd = await tx.get(
          'SELECT payment_status, order_status, stock_released FROM customer_orders WHERE id = ?',
          order.id
        );
        if (
          !freshOrd ||
          freshOrd.order_status === 'cancelled' ||
          Boolean(freshOrd.stock_released) ||
          ['paid_payu', 'paid_cashfree', 'paid_upi', 'paid_at_store', 'refunded'].includes(freshOrd.payment_status)
        ) {
          throw new Error('Order cannot accept a new PayU payment attempt.');
        }
        await tx.run(
          `UPDATE payu_payments SET status = 'EXPIRED', updated_at = datetime('now')
           WHERE order_id = ? AND status IN ('CREATED', 'PENDING')`,
          order.id
        );
        await tx.run(
          `INSERT INTO payu_payments (
            id, order_id, order_number, gateway, txnid, amount, currency,
            status, expires_at, raw_init_payload
          ) VALUES (?, ?, ?, 'payu', ?, ?, 'INR', 'CREATED', ?, ?)`,
          payuRowId,
          order.id,
          order.order_number,
          txnid,
          Number(amountStr),
          attemptExpiresAt,
          JSON.stringify(sanitizedInitRecord)
        );
      });

      const saved = await db.get('SELECT * FROM payu_payments WHERE id = ?', payuRowId);
      return sendJson(res, 201, {
        payment: sanitizePayuPaymentForCustomer(saved),
        checkout_url: payuCfg.checkoutUrl,
        form_params: formParams,
        payu_mode: payuCfg.mode,
      });
    }

    if (pathname.startsWith('/api/payu/verify/') && method === 'GET') {
      if (!limitUpiAction(req, res)) return;
      const orderNumber = decodeURIComponent(pathname.split('/').pop() || '').trim().toUpperCase();
      if (!orderNumber) return sendJson(res, 400, { error: 'Invalid order number.' });

      let order = await db.get('SELECT * FROM customer_orders WHERE order_number = ?', orderNumber);
      if (!order) return sendJson(res, 404, { error: 'Order not found.' });
      if (!(await authorizeCustomerOrderAccess(req, order, url))) {
        return sendJson(res, 401, { error: 'Unauthorized to verify payment for this order.' });
      }

      const latestPayu = await db.get(
        `SELECT * FROM payu_payments
         WHERE order_id = ?
         ORDER BY CASE WHEN status = 'PAID' THEN 0 WHEN status IN ('CREATED', 'PENDING') THEN 1 ELSE 2 END ASC,
                  created_at DESC
         LIMIT 1`,
        order.id
      );
      if (!latestPayu) {
        return sendJson(res, 404, { error: 'No PayU payment attempt found for this order.' });
      }

      if (latestPayu.status === 'PAID' && order.payment_status === 'paid_payu') {
        return sendJson(res, 200, {
          settled: true,
          late_after_expiry: false,
          can_retry: false,
          payment: sanitizePayuPaymentForCustomer(latestPayu),
          order_payment_status: order.payment_status,
          order_status: order.order_status,
          order_total: order.total_amount,
        });
      }

      let result;
      try {
        result = await verifyAndSettlePayuOrder({ order, payuRow: latestPayu, via: 'api' });
      } catch (verifyErr) {
        const isTimeout = verifyErr?.name === 'AbortError' || /timeout|abort/i.test(String(verifyErr?.message || ''));
        return sendJson(res, isTimeout ? 504 : 502, {
          error: isTimeout
            ? 'PayU payment verification timed out. Please try again in a moment.'
            : verifyErr?.message || 'Unable to verify payment with PayU right now.',
        });
      }
      const expCheck = await expireAndReleaseOrderIfNeeded(order.id, { checkGateway: false });
      if (expCheck.order) order = expCheck.order;
      const freshAfterPayu = await db.get('SELECT * FROM payu_payments WHERE id = ?', latestPayu.id);
      const canRetry =
        !result.settled &&
        !result.lateAfterExpiry &&
        order.order_status !== 'cancelled' &&
        !Boolean(order.stock_released) &&
        order.payment_status === 'pending_payment' &&
        (!order.payment_expires_at || Date.now() < Date.parse(order.payment_expires_at));

      return sendJson(res, 200, {
        settled: result.settled,
        late_after_expiry: Boolean(result.lateAfterExpiry),
        can_retry: canRetry,
        payment: sanitizePayuPaymentForCustomer(freshAfterPayu || result.payment),
        order_payment_status: order.payment_status,
        order_status: order.order_status,
        order_total: order.total_amount,
      });
    }

    if (pathname === '/api/payu/callback' && method === 'POST') {
      const payuCfg = getPayuConfig();
      if (payuCfg.invalidEnv || !payuCfg.configured) {
        return sendJson(res, 503, { error: 'PayU online payment is not configured.' });
      }
      const body = await readBody(req);
      const txnid = String(body?.txnid || '').trim();
      if (!txnid || String(body?.key || '').trim() !== payuCfg.key || !verifyPayuReverseHash(body, payuCfg)) {
        return sendJson(res, 401, { error: 'Invalid PayU callback signature.' });
      }

      const payuRow = await db.get('SELECT * FROM payu_payments WHERE txnid = ?', txnid);
      if (!payuRow) {
        return sendJson(res, 404, { error: 'Unknown PayU transaction reference.' });
      }
      const order = await db.get('SELECT * FROM customer_orders WHERE id = ?', payuRow.order_id);
      if (!order) {
        return sendJson(res, 404, { error: 'Linked order not found.' });
      }

      const cbAmount = Number(body?.amount);
      if (!Number.isFinite(cbAmount) || Math.abs(cbAmount - Number(payuRow.amount)) > 0.01) {
        return sendJson(res, 400, { error: 'PayU callback amount mismatch.' });
      }

      const cbStatus = String(body?.status || '').trim().toLowerCase();
      const cbUnmapped = String(body?.unmappedstatus || '').trim().toLowerCase();
      const cbMihpayid = body?.mihpayid ? String(body.mihpayid).trim() : null;
      const cbMode = body?.mode ? String(body.mode).trim().toUpperCase() : null;
      const cbBankCode = body?.bankcode ? String(body.bankcode).trim() : null;
      const cbBankRef = body?.bank_ref_num ? String(body.bank_ref_num).trim() : body?.bank_ref_no ? String(body.bank_ref_no).trim() : null;
      const cbErrMsg = body?.error_Message || body?.field9 || null;
      const cbErrCode = body?.error || null;

      await db.run(
        `UPDATE payu_payments
         SET mihpayid = COALESCE(?, mihpayid),
             unmapped_status = COALESCE(?, unmapped_status),
             payment_mode = COALESCE(?, payment_mode),
             bank_code = COALESCE(?, bank_code),
             bank_ref_num = COALESCE(?, bank_ref_num),
             error_code = COALESCE(?, error_code),
             payment_message = COALESCE(?, payment_message),
             verified_via = COALESCE(verified_via, 'callback'),
             raw_response_payload = COALESCE(raw_response_payload, ?),
             updated_at = datetime('now')
         WHERE id = ? AND status != 'PAID'`,
        cbMihpayid,
        cbUnmapped || null,
        cbMode,
        cbBankCode,
        cbBankRef,
        cbErrCode,
        cbErrMsg,
        JSON.stringify(body),
        payuRow.id
      );

      let settled = false;
      let outcome = 'pending';
      if (cbStatus === 'success') {
        try {
          const freshAttempt = await db.get('SELECT * FROM payu_payments WHERE id = ?', payuRow.id);
          const settleRes = await verifyAndSettlePayuOrder({
            order,
            payuRow: freshAttempt || payuRow,
            via: 'callback',
            retryNotFound: true,
          });
          settled = Boolean(settleRes.settled);
          outcome = settled ? 'success' : settleRes.lateAfterExpiry ? 'expired' : 'pending';
        } catch {
          outcome = 'pending';
        }
      } else if (cbStatus === 'failure') {
        const mappedStatus = cbUnmapped === 'usercancelled' ? 'CANCELLED' : 'FAILED';
        await db.run(
          `UPDATE payu_payments
           SET status = ?, payment_message = ?, raw_response_payload = ?, updated_at = datetime('now')
           WHERE id = ? AND status != 'PAID'`,
          mappedStatus,
          cbErrMsg || (mappedStatus === 'CANCELLED' ? 'Cancelled by customer' : 'Payment failed'),
          JSON.stringify(body),
          payuRow.id
        );
        if (payuRow.status !== 'FAILED' && payuRow.status !== 'CANCELLED') {
          void whatsappService.enqueueOrderNotification(order.id, 'payment_failed').catch(() => {});
        }
        outcome = mappedStatus === 'CANCELLED' ? 'cancelled' : 'failure';
      } else {
        await db.run(
          `UPDATE payu_payments SET status = 'PENDING', updated_at = datetime('now') WHERE id = ? AND status = 'CREATED'`,
          payuRow.id
        );
        outcome = 'pending';
      }

      const frontendOrigin = resolveTrustedOrigin(req, payuCfg.mode);
      const returnDest = `${frontendOrigin}/pay/payu/return?order_number=${encodeURIComponent(order.order_number)}&txnid=${encodeURIComponent(txnid)}&status=${encodeURIComponent(outcome)}`;
      res.setHeader('Cache-Control', 'no-store');
      return res.redirect(303, returnDest);
    }

    if (pathname === '/api/payu/webhook' && method === 'POST') {
      const payuCfg = getPayuConfig();
      if (payuCfg.invalidEnv || !payuCfg.configured) {
        return sendJson(res, 503, { error: 'PayU online payment is not configured.' });
      }
      const body = await readBody(req);
      const txnid = String(body?.txnid || '').trim();
      const key = String(body?.key || '').trim();
      if (!txnid || key !== payuCfg.key || !verifyPayuReverseHash(body, payuCfg)) {
        return sendJson(res, 401, { error: 'Invalid PayU webhook signature.' });
      }

      const payuRow = await db.get('SELECT * FROM payu_payments WHERE txnid = ?', txnid);
      if (!payuRow) {
        return sendJson(res, 404, { error: 'Unknown PayU transaction reference.' });
      }
      const order = await db.get('SELECT * FROM customer_orders WHERE id = ?', payuRow.order_id);
      if (!order) {
        return sendJson(res, 404, { error: 'Linked order not found.' });
      }

      const whAmount = Number(body?.amount);
      if (!Number.isFinite(whAmount) || Math.abs(whAmount - Number(payuRow.amount)) > 0.01) {
        return sendJson(res, 400, { error: 'PayU webhook amount mismatch.' });
      }

      const mihpayid = body?.mihpayid ? String(body.mihpayid).trim() : null;
      const whStatus = String(body?.status || '').trim().toLowerCase();
      const whUnmapped = String(body?.unmappedstatus || '').trim().toLowerCase();
      const whBankRef = body?.bank_ref_num ? String(body.bank_ref_num).trim() : body?.bank_ref_no ? String(body.bank_ref_no).trim() : null;

      const eventKey = crypto
        .createHash('sha256')
        .update([mihpayid || '', txnid, whStatus, whUnmapped, String(body?.amount ?? ''), whBankRef || '', String(body?.hash || '')].join('|'))
        .digest('hex');

      const claimRes = await db.run(
        `INSERT INTO payu_webhook_events (event_key, event_type, txnid, mihpayid, status)
         VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
        eventKey,
        whStatus || null,
        txnid,
        mihpayid,
        whUnmapped || whStatus || null
      );
      const claimedRows = Number(claimRes?.changes ?? claimRes?.rowCount ?? 0);
      if (claimedRows === 0) {
        return sendJson(res, 200, { ok: true, idempotent: true });
      }

      try {
        const settleRes = await verifyAndSettlePayuOrder({ order, payuRow, via: 'webhook' });
        return sendJson(res, 200, {
          ok: true,
          idempotent: false,
          settled: Boolean(settleRes.settled),
          order_payment_status: settleRes.order_payment_status,
        });
      } catch (whErr) {
        // Release claim on transient failure so PayU can retry cleanly
        await db.run('DELETE FROM payu_webhook_events WHERE event_key = ?', eventKey).catch(() => {});
        return sendJson(res, 500, { error: whErr?.message || 'Temporary error processing PayU webhook.' });
      }
    }

    // Meta WhatsApp Cloud API Webhook Verification & Delivery Status Callbacks
    if (pathname === '/api/whatsapp/webhook' && method === 'GET') {
      const mode = url.searchParams.get('hub.mode');
      const token = url.searchParams.get('hub.verify_token');
      const challenge = url.searchParams.get('hub.challenge');
      const expectedVerifyToken = String(process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim();
      if (mode === 'subscribe' && expectedVerifyToken && token === expectedVerifyToken && challenge !== null) {
        res.status(200).type('text/plain').send(challenge);
        return;
      }
      return sendJson(res, 403, { error: 'WhatsApp webhook verification failed.' });
    }

    if (pathname === '/api/whatsapp/webhook' && method === 'POST') {
      if (!whatsappService.verifyWebhookSignature(req)) {
        return sendJson(res, 401, { error: 'Invalid Meta WhatsApp webhook signature.' });
      }
      const body = await readBody(req);
      try {
        const result = await whatsappService.processMetaWebhookPayload(body, req.rawBody);
        return sendJson(res, 200, result);
      } catch (waErr) {
        return sendJson(res, 500, { error: waErr?.message || 'Failed to process WhatsApp webhook.' });
      }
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
      const expRes = await expireAndReleaseOrderIfNeeded(order.id, { checkGateway: true }).catch(() => ({ order }));
      const freshOrder = expRes?.order || order;
      const [hydrated] = await attachItemsToOrders([freshOrder], false);
      const [latestCf, latestPayu] = await Promise.all([
        db.get(
          `SELECT status, cf_payment_id, cf_order_id, payment_group FROM cashfree_payments
           WHERE order_id = ?
           ORDER BY CASE WHEN status = 'PAID' THEN 0 WHEN status IN ('CREATED', 'PENDING') THEN 1 ELSE 2 END ASC,
                    created_at DESC
           LIMIT 1`,
          freshOrder.id
        ),
        db.get(
          `SELECT status, txnid, mihpayid, payment_mode FROM payu_payments
           WHERE order_id = ?
           ORDER BY CASE WHEN status = 'PAID' THEN 0 WHEN status IN ('CREATED', 'PENDING') THEN 1 ELSE 2 END ASC,
                    created_at DESC
           LIMIT 1`,
          freshOrder.id
        ),
      ]);
      hydrated.latest_cashfree_status = latestCf?.status || null;
      hydrated.latest_cashfree_payment_id = latestCf?.cf_payment_id || null;
      hydrated.latest_cashfree_order_id = latestCf?.cf_order_id || null;
      hydrated.latest_cashfree_payment_group = latestCf?.payment_group || null;
      hydrated.latest_payu_status = latestPayu?.status || null;
      hydrated.latest_payu_txnid = latestPayu?.txnid || null;
      hydrated.latest_payu_mihpayid = latestPayu?.mihpayid || null;
      hydrated.latest_payu_mode = latestPayu?.payment_mode || null;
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
      for (const ord of orders) {
        const [latestCf, latestPayu] = await Promise.all([
          db.get(
            `SELECT status, cf_payment_id, cf_order_id, payment_group FROM cashfree_payments
             WHERE order_id = ?
             ORDER BY CASE WHEN status = 'PAID' THEN 0 WHEN status IN ('CREATED', 'PENDING') THEN 1 ELSE 2 END ASC,
                      created_at DESC
             LIMIT 1`,
            ord.id
          ),
          db.get(
            `SELECT status, txnid, mihpayid, payment_mode FROM payu_payments
             WHERE order_id = ?
             ORDER BY CASE WHEN status = 'PAID' THEN 0 WHEN status IN ('CREATED', 'PENDING') THEN 1 ELSE 2 END ASC,
                      created_at DESC
             LIMIT 1`,
            ord.id
          ),
        ]);
        ord.latest_cashfree_status = latestCf?.status || null;
        ord.latest_cashfree_payment_id = latestCf?.cf_payment_id || null;
        ord.latest_cashfree_order_id = latestCf?.cf_order_id || null;
        ord.latest_cashfree_payment_group = latestCf?.payment_group || null;
        ord.latest_payu_status = latestPayu?.status || null;
        ord.latest_payu_txnid = latestPayu?.txnid || null;
        ord.latest_payu_mihpayid = latestPayu?.mihpayid || null;
        ord.latest_payu_mode = latestPayu?.payment_mode || null;
      }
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
        const upiAccounts = (await db.all('SELECT * FROM upi_payment_accounts ORDER BY is_active DESC, created_at DESC'))
          .map((a) => ({ ...a, is_active: Boolean(a.is_active) }));
        const upiAttempts = await db.all('SELECT * FROM upi_payment_attempts ORDER BY created_at DESC LIMIT 100');
        const cashfreePayments = await db.all(
          `SELECT id, order_id, order_number, cf_order_id, merchant_order_id, payment_session_id,
                  amount, currency, status, cf_payment_id, bank_reference, payment_group,
                  payment_message, verified_via, expires_at, paid_at, created_at, updated_at
           FROM cashfree_payments ORDER BY created_at DESC LIMIT 200`
        );
        const payuPayments = await db.all(
          `SELECT id, order_id, order_number, gateway, txnid, mihpayid, amount, net_amount_debit,
                  additional_charges, currency, status, unmapped_status, payment_mode, bank_code,
                  bank_ref_num, error_code, payment_message, verified_via, refund_request_id,
                  refund_token, refund_status, expires_at, paid_at, created_at, updated_at
           FROM payu_payments ORDER BY created_at DESC LIMIT 200`
        );
        const payuCfg = getPayuConfig();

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
          upiAccounts,
          upiAttempts,
          cashfreePayments,
          cashfreeConfigured: false,
          payuPayments,
          payuConfigured: payuCfg.configured,
          payuMode: payuCfg.mode,
          whatsappConfigured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
        });
      }

      // Admin UPI Payment Settings & Account Migration Audit
      if (pathname === '/api/admin/payment-settings' && method === 'GET') {
        const accounts = (await db.all('SELECT * FROM upi_payment_accounts ORDER BY is_active DESC, created_at DESC'))
          .map((a) => ({ ...a, is_active: Boolean(a.is_active) }));
        const activeAccount = accounts.find((a) => a.is_active) || null;
        const attempts = await db.all('SELECT * FROM upi_payment_attempts ORDER BY created_at DESC LIMIT 100');
        return sendJson(res, 200, { activeAccount, accounts, attempts });
      }

      if (pathname === '/api/admin/payment-settings/upi' && method === 'POST') {
        return sendJson(res, 410, {
          error: 'Manual UPI payment configuration has been retired. Configure PayU environment variables on the server.',
        });
      }

      if (pathname.match(/^\/api\/admin\/upi-payments\/[^/]+\/verify$/) && method === 'POST') {
        return sendJson(res, 410, {
          error: 'Manual UPI payment verification has been retired. PayU online payments are verified automatically.',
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

      // Simple 4-Column CSV + ZIP Batch Product Import (with Cloudinary upload & duplicate protection)
      if (pathname === '/api/admin/products/simple-bulk-import' && method === 'POST') {
        const body = await readBody(req);
        const rows = Array.isArray(body.rows) ? body.rows : [];
        if (!rows.length) {
          return sendJson(res, 400, { error: 'No product rows supplied in batch.' });
        }
        if (rows.length > 10) {
          return sendJson(res, 400, { error: 'Batch size exceeds maximum of 10 rows per request.' });
        }

        const { date: todayIst } = getIstNow();
        const defaultCat = await db.get('SELECT id FROM categories WHERE is_active = 1 ORDER BY display_order ASC, name ASC LIMIT 1');
        const defaultCategoryId = defaultCat?.id || null;

        const succeeded = [];
        const failed = [];
        const safeFilenameRe = /^[a-zA-Z0-9._ -]+\.(png|jpe?g|webp|gif|avif)$/i;

        for (const row of rows) {
          const rowNumber = Number(row.rowNumber || 0);
          const imageFilename = String(row.image_filename || '').trim();
          const productName = String(row.product_name || '').trim();
          const rawOffer = row.offer_price === undefined || row.offer_price === null ? '' : String(row.offer_price).trim();
          const imageDataUrl = String(row.image_data_url || '');

          const failRow = (error) => {
            failed.push({
              rowNumber,
              image_filename: imageFilename,
              product_name: productName,
              mrp: row.mrp ?? '',
              offer_price: row.offer_price ?? '',
              error,
            });
          };

          if (!productName) {
            failRow('Missing product_name');
            continue;
          }
          const offerCheck = validateOfferInput({
            mrp: row.mrp,
            offerPrice: rawOffer,
            offerStartDate: row.offer_start_date || '',
            offerExpiryDate: row.offer_expiry_date || '',
            offerEnabled: rawOffer !== '',
            label: productName,
          });
          if (!offerCheck.ok) {
            failRow(offerCheck.error);
            continue;
          }
          const mrp = offerCheck.mrp;
          const offerPrice = offerCheck.offer_price;
          const discountPercentage = offerCheck.discount_percentage;
          if (!imageFilename || imageFilename.includes('..') || imageFilename.includes('/') || imageFilename.includes('\\') || !safeFilenameRe.test(imageFilename)) {
            failRow('Unsafe or unsupported image_filename');
            continue;
          }
          if (!imageDataUrl) {
            failRow(`Missing image data for ${imageFilename}`);
            continue;
          }

          try {
            validateImageDataUrl(imageDataUrl);
          } catch (err) {
            failRow(err?.message || 'Invalid image file');
            continue;
          }

          const existing = await db.get('SELECT id FROM products WHERE lower(name) = lower(?) LIMIT 1', productName);
          if (existing) {
            failRow('Duplicate product already exists');
            continue;
          }

          let uploaded = null;
          try {
            if (isCloudinaryConfigured()) {
              uploaded = await uploadImageToCloudinary(imageDataUrl, { folder: 'poonthalir/products' });
            } else {
              const parsed = validateImageDataUrl(imageDataUrl);
              const fname = `${crypto.randomUUID()}${parsed.ext}`;
              fs.writeFileSync(path.join(UPLOADS_DIR, fname), parsed.buffer);
              uploaded = { url: `/uploads/${fname}`, publicId: null };
            }

            const productId = crypto.randomUUID();
            const defaultStock = 50;

            await db.transaction(async (tx) => {
              await tx.run(
                `INSERT INTO products (
                  id, name, brand, category_id, quantity_label, unit, stock_quantity, low_stock_threshold,
                  description, image_url, original_price, offer_price, discount_percentage,
                  offer_start_date, offer_expiry_date, offer_enabled, deal_tag, is_published, is_featured, has_variants
                ) VALUES (?, ?, 'Poonthalir Select', ?, '1 PACKET', 'PACKET', ?, 10, '', ?, ?, ?, ?, ?, ?, ?, 'monthly_offer', 1, 0, 0)`,
                productId,
                productName,
                defaultCategoryId,
                defaultStock,
                uploaded.url,
                mrp,
                offerPrice,
                discountPercentage,
                offerCheck.offer_start_date,
                offerCheck.offer_expiry_date,
                offerCheck.offer_enabled ? 1 : 0
              );
              await recordStockMovement(
                {
                  productId,
                  movementType: 'csv_import',
                  quantityDelta: defaultStock,
                  stockAfter: defaultStock,
                  reason: 'Simple CSV+ZIP bulk import',
                  adminEmail: admin.email,
                },
                tx
              );
              await recordProductActivity(
                {
                  productId,
                  action: 'created',
                  summary: `Bulk imported ${productName} (${imageFilename})`,
                  adminEmail: admin.email,
                },
                tx
              );
            });

            succeeded.push({
              rowNumber,
              id: productId,
              product_name: productName,
              image_url: uploaded.url,
              mrp,
              offer_price: offerPrice,
              discount_percentage: discountPercentage,
            });
          } catch (err) {
            if (uploaded?.publicId) {
              await deleteCloudinaryImage(uploaded.publicId);
            }
            failRow(err?.message || 'Failed to import product');
          }
        }

        return sendJson(res, 200, { ok: true, succeeded, failed });
      }

      // Excel + ZIP Bulk Product Import (single-sheet Excel with variant grouping)
      if (pathname === '/api/admin/products/excel-bulk-import' && method === 'POST') {
        const body = await readBody(req);
        const groups = Array.isArray(body.groups) ? body.groups : [];
        if (groups.length === 0) {
          return sendJson(res, 400, { error: 'No product groups supplied.' });
        }
        if (groups.length > 100) {
          return sendJson(res, 400, { error: 'Maximum 100 product groups per batch.' });
        }

        const safeFilenameRe = /^[a-zA-Z0-9._ -]+\.(png|jpe?g|webp|gif|avif)$/i;
        const succeeded = [];
        const failed = [];
        const uploadedImageCache = new Map();

        const uploadOnce = async (filename, dataUrl) => {
          if (!dataUrl) return { url: '/images/products/rice.jpg', publicId: null };
          const cacheKey = filename ? `${filename.toLowerCase()}::${dataUrl.length}` : dataUrl.slice(0, 64);
          if (uploadedImageCache.has(cacheKey)) {
            return uploadedImageCache.get(cacheKey);
          }
          validateImageDataUrl(dataUrl);
          let uploaded;
          if (isCloudinaryConfigured()) {
            uploaded = await uploadImageToCloudinary(dataUrl, { folder: 'poonthalir/products' });
          } else {
            const parsed = validateImageDataUrl(dataUrl);
            const fname = `${crypto.randomUUID()}${parsed.ext}`;
            fs.writeFileSync(path.join(UPLOADS_DIR, fname), parsed.buffer);
            uploaded = { url: `/uploads/${fname}`, publicId: null };
          }
          uploadedImageCache.set(cacheKey, uploaded);
          return uploaded;
        };

        for (const group of groups) {
          const name = String(group.name || '').trim();
          const brand = String(group.brand || '').trim();
          const categoryName = String(group.category || '').trim();
          const nameTa = String(group.name_ta || '').trim() || null;
          const nameHi = String(group.name_hi || '').trim() || null;
          const variantsInput = Array.isArray(group.variants) ? group.variants : [];

          const failGroup = (error) => {
            for (const v of variantsInput) {
              failed.push({
                rowNumber: Number(v.rowNumber || 0),
                product_name: name,
                brand,
                category: categoryName,
                pack_size: String(v.weight_value || ''),
                unit: String(v.weight_unit || ''),
                image_filename: String(v.image_filename || group.image_filename || ''),
                error,
              });
            }
          };

          if (!name || !brand || !categoryName || variantsInput.length === 0) {
            failGroup('Missing product name, brand, category, or variants.');
            continue;
          }

          const existing = await db.get(
            'SELECT id FROM products WHERE lower(name) = lower(?) AND lower(brand) = lower(?) LIMIT 1',
            name,
            brand
          );
          if (existing) {
            failGroup('Duplicate product (same name and brand) already exists');
            continue;
          }

          // Validate all variants strictly on the server
          let validationErr = null;
          const validatedVariants = [];
          const seenSizes = new Set();
          for (const v of variantsInput) {
            const wVal = String(v.weight_value || '').trim();
            const wUnit = String(v.weight_unit || '').trim().toUpperCase();
            const vName = String(v.variant_name || `${wVal} ${wUnit}`).trim();
            const sizeKey = `${wVal.toLowerCase()}::${wUnit.toLowerCase()}`;
            if (!wVal || !wUnit) {
              validationErr = 'Missing Pack Size or Unit';
              break;
            }
            if (seenSizes.has(sizeKey)) {
              validationErr = `Duplicate pack size "${vName}"`;
              break;
            }
            seenSizes.add(sizeKey);

            const stockNum = Number(v.stock_quantity);
            if (!Number.isFinite(stockNum) || !Number.isInteger(stockNum) || stockNum < 0) {
              validationErr = `Invalid Stock for "${vName}" (must be a non-negative integer)`;
              break;
            }

            const rawOffer = v.offer_price === undefined || v.offer_price === null ? '' : String(v.offer_price).trim();
            const offerCheck = validateOfferInput({
              mrp: v.mrp_price,
              offerPrice: rawOffer,
              offerStartDate: '',
              offerExpiryDate: '',
              offerEnabled: rawOffer !== '',
              label: `${name} (${vName})`,
            });
            if (!offerCheck.ok) {
              validationErr = offerCheck.error;
              break;
            }

            const imgFn = String(v.image_filename || '').trim();
            if (imgFn && (imgFn.includes('..') || imgFn.includes('/') || imgFn.includes('\\') || !safeFilenameRe.test(imgFn))) {
              validationErr = `Unsafe or unsupported image filename "${imgFn}"`;
              break;
            }

            validatedVariants.push({
              ...v,
              variant_name: vName,
              weight_value: wVal,
              weight_unit: wUnit,
              stock_quantity: stockNum,
              offerCheck,
            });
          }

          if (validationErr) {
            failGroup(validationErr);
            continue;
          }

          const createdPublicIds = [];
          try {
            const parentImgFn = String(group.image_filename || validatedVariants[0]?.image_filename || '').trim();
            const parentImgData = group.image_data_url || validatedVariants[0]?.image_data_url || null;
            const parentUploaded = await uploadOnce(parentImgFn, parentImgData);
            if (parentUploaded.publicId) createdPublicIds.push(parentUploaded.publicId);

            for (const vv of validatedVariants) {
              if (vv.image_data_url) {
                const vUp = await uploadOnce(vv.image_filename, vv.image_data_url);
                if (vUp.publicId) createdPublicIds.push(vUp.publicId);
                vv.uploaded_url = vUp.url;
              } else {
                vv.uploaded_url = parentUploaded.url;
              }
            }

            const productId = crypto.randomUUID();
            const hasVariants = validatedVariants.length > 1;

            await db.transaction(async (tx) => {
              let catRow = await tx.get(
                'SELECT id FROM categories WHERE lower(name) = lower(?) OR lower(slug) = lower(?) LIMIT 1',
                categoryName,
                categoryName
              );
              if (!catRow) {
                const newCatId = crypto.randomUUID();
                const slug =
                  categoryName
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-|-$/g, '') || `cat-${Date.now()}`;
                const existingSlug = await tx.get('SELECT id FROM categories WHERE slug = ? LIMIT 1', slug);
                if (existingSlug) {
                  catRow = existingSlug;
                } else {
                  await tx.run(
                    `INSERT INTO categories (id, name, slug, icon_name, display_order, is_active) VALUES (?, ?, ?, 'ShoppingBasket', 99, 1)`,
                    newCatId,
                    categoryName,
                    slug
                  );
                  catRow = { id: newCatId };
                }
              }

              const first = validatedVariants[0];
              const totalStock = validatedVariants.reduce((s, v) => s + v.stock_quantity, 0);
              const minMrp = Math.min(...validatedVariants.map((v) => v.offerCheck.mrp));
              const minOffer = Math.min(...validatedVariants.map((v) => v.offerCheck.offer_price));
              const disc = minMrp > 0 ? Math.round(((minMrp - minOffer) / minMrp) * 100) : 0;
              const anyOfferEnabled = validatedVariants.some((v) => v.offerCheck.offer_enabled) ? 1 : 0;
              const qtyLabel = hasVariants
                ? validatedVariants.map((v) => v.variant_name).join(' / ')
                : first.variant_name;

              await tx.run(
                `INSERT INTO products (
                  id, name, name_ta, name_hi, brand, category_id, quantity_label, unit, stock_quantity, low_stock_threshold,
                  description, image_url, original_price, offer_price, discount_percentage,
                  offer_start_date, offer_expiry_date, offer_enabled, deal_tag, is_published, is_featured, has_variants
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 10, '', ?, ?, ?, ?, '', '', ?, 'monthly_offer', 1, 0, ?)`,
                productId,
                name,
                nameTa,
                nameHi,
                brand,
                catRow.id,
                qtyLabel,
                first.weight_unit,
                totalStock,
                parentUploaded.url,
                minMrp,
                minOffer,
                disc,
                anyOfferEnabled,
                hasVariants ? 1 : 0
              );

              if (hasVariants) {
                await saveProductVariants(
                  productId,
                  validatedVariants.map((vv, idx) => ({
                    variant_name: vv.variant_name,
                    weight_value: vv.weight_value,
                    weight_unit: vv.weight_unit,
                    mrp_price: vv.offerCheck.mrp,
                    offer_price: vv.offerCheck.offer_enabled ? vv.offerCheck.offer_price : '',
                    stock_quantity: vv.stock_quantity,
                    image_url: vv.uploaded_url || parentUploaded.url,
                    offer_start_date: '',
                    offer_expiry_date: '',
                    offer_enabled: vv.offerCheck.offer_enabled,
                    is_active: true,
                    display_order: idx + 1,
                  })),
                  tx
                );
                await syncProductSummaryFromVariants(productId, tx);
              } else {
                await recordStockMovement(
                  {
                    productId,
                    movementType: 'csv_import',
                    quantityDelta: totalStock,
                    stockAfter: totalStock,
                    reason: 'Excel bulk import',
                    adminEmail: admin.email,
                  },
                  tx
                );
              }

              await recordProductActivity(
                {
                  productId,
                  action: 'created',
                  summary: `Excel bulk imported ${name}${hasVariants ? ` (${validatedVariants.length} variants)` : ''}`,
                  adminEmail: admin.email,
                },
                tx
              );
            });

            succeeded.push({
              id: productId,
              name,
              brand,
              variants_count: validatedVariants.length,
              has_variants: hasVariants,
              image_url: parentUploaded.url,
            });
          } catch (err) {
            for (const pid of createdPublicIds) {
              await deleteCloudinaryImage(pid);
            }
            failGroup(err?.message || 'Failed to import product');
          }
        }

        return sendJson(res, 200, { ok: true, succeeded, failed });
      }

      // Admin Auto-Translation (English -> Tamil & Hindi product names)
      if (pathname === '/api/admin/products/translate-name' && method === 'POST') {
        const body = await readBody(req);
        try {
          const result = await translateProductNameServer({
            name: body.name,
            brand: body.brand,
          });
          return sendJson(res, 200, result);
        } catch (err) {
          return sendJson(res, err?.statusCode || 500, {
            error: err?.message || 'Unable to generate translations.',
            code: err?.code || 'TRANSLATION_ERROR',
          });
        }
      }

      // Products CRUD (with cost_price, sku, barcode, expiry_date, supplier_id, activity log)
      if (pathname === '/api/admin/products' && method === 'POST') {
        const body = await readBody(req);
        const hasVariants = Boolean(body.has_variants);
        const variants = Array.isArray(body.variants) ? body.variants : [];
        if (!body.name || !body.brand) return sendJson(res, 400, { error: 'Product name and brand are required.' });
        let validatedProductOffer = null;
        if (hasVariants) {
          if (variants.length === 0) return sendJson(res, 400, { error: 'Add at least one variant.' });
          for (const v of variants) {
            if (!v.variant_name) {
              return sendJson(res, 400, { error: 'Variant name is required.' });
            }
            const vCheck = validateOfferInput({
              mrp: v.mrp_price,
              offerPrice: v.offer_price,
              offerStartDate: v.offer_start_date,
              offerExpiryDate: v.offer_expiry_date,
              offerEnabled: v.offer_enabled,
              label: `Variant "${v.variant_name}"`,
            });
            if (!vCheck.ok) return sendJson(res, 400, { error: vCheck.error });
          }
        } else {
          if (!body.quantity_label || !String(body.quantity_label).trim()) {
            return sendJson(res, 400, { error: 'Pack size / quantity label is required.' });
          }
          validatedProductOffer = validateOfferInput({
            mrp: body.original_price,
            offerPrice: body.offer_price,
            offerStartDate: body.offer_start_date,
            offerExpiryDate: body.offer_expiry_date,
            offerEnabled: body.offer_enabled,
            label: String(body.name).trim(),
          });
          if (!validatedProductOffer.ok) {
            return sendJson(res, 400, { error: validatedProductOffer.error });
          }
        }

        const id = crypto.randomUUID();
        await db.transaction(async (tx) => {
          const orig = hasVariants ? Math.min(...variants.map((v) => Number(v.mrp_price))) : validatedProductOffer.mrp;
          const offer = hasVariants
            ? Math.min(...variants.map((v) => {
                const vc = validateOfferInput({
                  mrp: v.mrp_price,
                  offerPrice: v.offer_price,
                  offerStartDate: v.offer_start_date,
                  offerExpiryDate: v.offer_expiry_date,
                  offerEnabled: v.offer_enabled,
                });
                return vc.ok ? vc.offer_price : Number(v.mrp_price);
              }))
            : validatedProductOffer.offer_price;
          const stock = hasVariants ? variants.reduce((s, v) => s + Math.max(0, Number(v.stock_quantity || 0)), 0) : Math.max(0, Number(body.stock_quantity ?? 50));
          const disc = hasVariants ? (orig > 0 ? Math.round(((orig - offer) / orig) * 100) : 0) : validatedProductOffer.discount_percentage;
          const startDate = hasVariants ? String(variants[0]?.offer_start_date || '') : validatedProductOffer.offer_start_date;
          const expiryDate = hasVariants ? String(variants[0]?.offer_expiry_date || '') : validatedProductOffer.offer_expiry_date;
          const offerEnabledInt = hasVariants
            ? (variants.some((v) => v.offer_enabled !== false && v.offer_enabled !== 0) ? 1 : 0)
            : (validatedProductOffer.offer_enabled ? 1 : 0);
          const qtyLabel = hasVariants ? variants.map((v) => v.variant_name).join(' / ') : String(body.quantity_label).trim();
          const costPrice = body.cost_price !== undefined && body.cost_price !== '' && body.cost_price !== null ? Number(body.cost_price) : null;

          await tx.run(`INSERT INTO products (
              id, name, name_ta, name_hi, brand, category_id, quantity_label, unit, stock_quantity, low_stock_threshold,
              sku, barcode, cost_price, expiry_date, supplier_id,
              description, description_ta, description_hi, image_url, original_price, offer_price, discount_percentage,
              offer_start_date, offer_expiry_date, offer_enabled, deal_tag, is_published, is_featured, has_variants
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, String(body.name).trim(), body.name_ta || null, body.name_hi || null, String(body.brand).trim(),
            body.category_id || null, qtyLabel, body.unit || 'KG', stock, Math.max(0, Number(body.low_stock_threshold ?? 10)),
            body.sku || null, body.barcode || null, costPrice, body.expiry_date || null, body.supplier_id || null,
            body.description || null, body.description_ta || null, body.description_hi || null,
            body.image_url || '/images/products/rice.jpg', orig, offer, disc,
            startDate, expiryDate, offerEnabledInt, body.deal_tag || 'monthly_offer',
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

        let validatedProductOffer = null;
        if (hasVariants) {
          if (variants.length === 0) return sendJson(res, 400, { error: 'Add at least one variant.' });
          for (const v of variants) {
            if (!v.variant_name) {
              return sendJson(res, 400, { error: 'Variant name is required.' });
            }
            const vCheck = validateOfferInput({
              mrp: v.mrp_price,
              offerPrice: v.offer_price,
              offerStartDate: v.offer_start_date,
              offerExpiryDate: v.offer_expiry_date,
              offerEnabled: v.offer_enabled,
              label: `Variant "${v.variant_name}"`,
            });
            if (!vCheck.ok) return sendJson(res, 400, { error: vCheck.error });
          }
        } else {
          if (!body.quantity_label || !String(body.quantity_label).trim()) {
            return sendJson(res, 400, { error: 'Pack size / quantity label is required.' });
          }
          validatedProductOffer = validateOfferInput({
            mrp: body.original_price,
            offerPrice: body.offer_price,
            offerStartDate: body.offer_start_date,
            offerExpiryDate: body.offer_expiry_date,
            offerEnabled: body.offer_enabled,
            label: String(body.name).trim(),
          });
          if (!validatedProductOffer.ok) {
            return sendJson(res, 400, { error: validatedProductOffer.error });
          }
        }

        const prevProduct = await db.get('SELECT stock_quantity, image_url FROM products WHERE id = ?', id);
        const nextImageUrl = body.image_url || '/images/products/rice.jpg';

        await db.transaction(async (tx) => {
          const prev = prevProduct;
          const orig = hasVariants ? Math.min(...variants.map((v) => Number(v.mrp_price))) : validatedProductOffer.mrp;
          const offer = hasVariants
            ? Math.min(...variants.map((v) => {
                const vc = validateOfferInput({
                  mrp: v.mrp_price,
                  offerPrice: v.offer_price,
                  offerStartDate: v.offer_start_date,
                  offerExpiryDate: v.offer_expiry_date,
                  offerEnabled: v.offer_enabled,
                });
                return vc.ok ? vc.offer_price : Number(v.mrp_price);
              }))
            : validatedProductOffer.offer_price;
          const stock = hasVariants ? variants.reduce((s, v) => s + Math.max(0, Number(v.stock_quantity || 0)), 0) : Math.max(0, Number(body.stock_quantity ?? 50));
          const disc = hasVariants ? (orig > 0 ? Math.round(((orig - offer) / orig) * 100) : 0) : validatedProductOffer.discount_percentage;
          const startDate = hasVariants ? String(variants[0]?.offer_start_date || '') : validatedProductOffer.offer_start_date;
          const expiryDate = hasVariants ? String(variants[0]?.offer_expiry_date || '') : validatedProductOffer.offer_expiry_date;
          const offerEnabledInt = hasVariants
            ? (variants.some((v) => v.offer_enabled !== false && v.offer_enabled !== 0) ? 1 : 0)
            : (validatedProductOffer.offer_enabled ? 1 : 0);
          const qtyLabel = hasVariants ? variants.map((v) => v.variant_name).join(' / ') : String(body.quantity_label).trim();
          const costPrice = body.cost_price !== undefined && body.cost_price !== '' && body.cost_price !== null ? Number(body.cost_price) : null;

          await tx.run(`UPDATE products SET
              name = ?, name_ta = ?, name_hi = ?, brand = ?, category_id = ?, quantity_label = ?, unit = ?,
              stock_quantity = ?, low_stock_threshold = ?, sku = ?, barcode = ?, cost_price = ?, expiry_date = ?, supplier_id = ?,
              description = ?, description_ta = ?, description_hi = ?, image_url = ?, original_price = ?, offer_price = ?,
              discount_percentage = ?, offer_start_date = ?, offer_expiry_date = ?, offer_enabled = ?, deal_tag = ?,
              is_published = ?, is_featured = ?, has_variants = ?, updated_at = datetime('now')
             WHERE id = ?`, String(body.name).trim(), body.name_ta || null, body.name_hi || null, String(body.brand).trim(),
            body.category_id || null, qtyLabel, body.unit || 'KG', stock, Math.max(0, Number(body.low_stock_threshold ?? 10)),
            body.sku || null, body.barcode || null, costPrice, body.expiry_date || null, body.supplier_id || null,
            body.description || null, body.description_ta || null, body.description_hi || null,
            nextImageUrl, orig, offer, disc,
            startDate, expiryDate, offerEnabledInt, body.deal_tag || 'monthly_offer',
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

      // ========================================================================
      // ADMIN WHATSAPP BUSINESS MANAGEMENT APIs
      // ========================================================================
      if (pathname === '/api/admin/whatsapp/overview' && method === 'GET') {
        const statusFilter = String(url.searchParams.get('status') || '').trim();
        const eventFilter = String(url.searchParams.get('event_type') || '').trim();
        const langFilter = String(url.searchParams.get('language') || '').trim();
        const searchFilter = String(url.searchParams.get('search') || '').trim();

        const [settings, storeWaRow, senderRows, templates, auditLogs] = await Promise.all([
          db.get('SELECT * FROM whatsapp_notification_settings WHERE id = 1'),
          db.get('SELECT whatsapp_notifications_enabled FROM store_settings WHERE id = 1'),
          db.all('SELECT * FROM whatsapp_senders ORDER BY is_active DESC, is_default DESC, created_at ASC'),
          db.all('SELECT * FROM whatsapp_templates ORDER BY event_type ASC, language ASC'),
          db.all('SELECT * FROM whatsapp_audit_logs ORDER BY created_at DESC LIMIT 50'),
        ]);

        const where = [];
        const params = [];
        if (statusFilter && statusFilter !== 'all') {
          where.push('w.status = ?');
          params.push(statusFilter);
        }
        if (eventFilter && eventFilter !== 'all') {
          where.push('w.event_type = ?');
          params.push(eventFilter);
        }
        if (langFilter && langFilter !== 'all') {
          where.push('w.language = ?');
          params.push(langFilter);
        }
        if (searchFilter) {
          where.push('(w.recipient_mobile LIKE ? OR COALESCE(o.order_number, \'\') LIKE ? OR COALESCE(o.customer_name, \'\') LIKE ?)');
          const like = `%${searchFilter}%`;
          params.push(like, like, like);
        }
        const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
        const notifications = await db.all(
          `SELECT w.*, o.order_number, o.customer_name
           FROM whatsapp_notifications w
           LEFT JOIN customer_orders o ON o.id = w.order_id
           ${whereSql}
           ORDER BY w.updated_at DESC, w.created_at DESC
           LIMIT 100`,
          ...params
        );

        const senders = senderRows.map((s) => whatsappService.sanitizeSenderForAdmin(s));
        const activeSender = senders.find((s) => s.is_active && s.is_enabled) || null;

        return sendJson(res, 200, {
          settings: settings
            ? { ...settings, is_enabled: Boolean(storeWaRow?.whatsapp_notifications_enabled ?? 1) }
            : null,
          senders,
          active_sender: activeSender,
          templates,
          notifications,
          audit_logs: auditLogs,
          env_status: {
            has_access_token: Boolean(String(process.env.WHATSAPP_ACCESS_TOKEN || '').trim()),
            has_phone_number_id: Boolean(String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim()),
            has_waba_id: Boolean(String(process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '').trim()),
            has_webhook_verify_token: Boolean(String(process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '').trim()),
            has_app_secret: Boolean(String(process.env.WHATSAPP_APP_SECRET || '').trim()),
            api_version: String(process.env.WHATSAPP_API_VERSION || 'v21.0').trim(),
            webhook_path: '/api/whatsapp/webhook',
          },
        });
      }

      if (pathname === '/api/admin/whatsapp/test-connection' && method === 'POST') {
        const body = await readBody(req);
        const result = await whatsappService.testSenderConnection(body?.sender_id ? String(body.sender_id) : null);
        await whatsappService.recordAudit({
          admin,
          action: 'test_connection',
          targetId: body?.sender_id ? String(body.sender_id) : result?.sender?.id || null,
          details: { status: result.connection_status, ok: result.ok, error: result.error || null },
        });
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/admin/whatsapp/senders' && method === 'POST') {
        if (admin.role !== 'super_admin') {
          return sendJson(res, 403, { error: 'Only Super Admins can create WhatsApp sender profiles.' });
        }
        const body = await readBody(req);
        const displayName = String(body.display_name || '').trim();
        const rawPhone = String(body.phone_number || '').trim();
        const phoneNumberId = String(body.phone_number_id || '').trim();
        const wabaId = String(body.waba_id || '').trim();
        const apiVersion = String(body.api_version || process.env.WHATSAPP_API_VERSION || 'v21.0').trim();
        const tokenEnvKey = String(body.token_env_key || 'WHATSAPP_ACCESS_TOKEN').trim();
        const wantActive = Boolean(body.is_active);
        const wantDefault = Boolean(body.is_default);
        const isEnabled = body.is_enabled === undefined ? true : Boolean(body.is_enabled);
        const verificationStatus = ['pending', 'verified', 'invalid'].includes(body.verification_status)
          ? body.verification_status
          : 'pending';

        const normalized = normalizeIndianE164(rawPhone);
        if (!displayName || !normalized || !phoneNumberId) {
          return sendJson(res, 400, {
            error: 'Display name, valid Indian +91 mobile/business number, and Meta Phone Number ID are required.',
          });
        }
        if (!/^[A-Z0-9_]+$/.test(tokenEnvKey)) {
          return sendJson(res, 400, { error: 'token_env_key must be a valid uppercase environment variable name.' });
        }
        if (wantActive && (!isEnabled || verificationStatus === 'invalid')) {
          return sendJson(res, 400, { error: 'Cannot activate a disabled or invalid WhatsApp sender profile.' });
        }

        const id = crypto.randomUUID();
        await db.transaction(async (tx) => {
          if (wantActive) {
            await tx.run('UPDATE whatsapp_senders SET is_active = 0');
          }
          if (wantDefault) {
            await tx.run('UPDATE whatsapp_senders SET is_default = 0');
          }
          await tx.run(
            `INSERT INTO whatsapp_senders (
               id, display_name, phone_number, phone_number_id, waba_id, api_version,
               token_env_key, is_active, is_default, is_enabled, verification_status, connection_status
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_configured')`,
            id,
            displayName,
            normalized.e164,
            phoneNumberId,
            wabaId || null,
            apiVersion,
            tokenEnvKey,
            wantActive ? 1 : 0,
            wantDefault ? 1 : 0,
            isEnabled ? 1 : 0,
            verificationStatus
          );
        });

        await whatsappService.recordAudit({
          admin,
          action: 'create_sender',
          targetId: id,
          details: { display_name: displayName, phone_number: normalized.e164, is_active: wantActive },
        });
        const created = await db.get('SELECT * FROM whatsapp_senders WHERE id = ?', id);
        return sendJson(res, 201, { sender: whatsappService.sanitizeSenderForAdmin(created) });
      }

      if (pathname.startsWith('/api/admin/whatsapp/senders/') && method === 'PATCH') {
        if (admin.role !== 'super_admin') {
          return sendJson(res, 403, { error: 'Only Super Admins can modify WhatsApp sender profiles.' });
        }
        const id = pathname.split('/').pop();
        const existing = await db.get('SELECT * FROM whatsapp_senders WHERE id = ?', id);
        if (!existing) return sendJson(res, 404, { error: 'WhatsApp sender profile not found.' });

        const body = await readBody(req);
        const displayName = body.display_name !== undefined ? String(body.display_name).trim() : existing.display_name;
        const wabaId = body.waba_id !== undefined ? (String(body.waba_id || '').trim() || null) : existing.waba_id;
        const apiVersion = body.api_version !== undefined ? String(body.api_version || 'v21.0').trim() : existing.api_version;
        const nextEnabled = body.is_enabled !== undefined ? (body.is_enabled ? 1 : 0) : existing.is_enabled;
        const nextVerification = ['pending', 'verified', 'invalid'].includes(body.verification_status)
          ? body.verification_status
          : existing.verification_status;
        const wantActive = body.is_active !== undefined ? Boolean(body.is_active) : Boolean(existing.is_active);
        const wantDefault = body.is_default !== undefined ? Boolean(body.is_default) : Boolean(existing.is_default);

        if (wantActive && (!nextEnabled || nextVerification === 'invalid')) {
          return sendJson(res, 400, { error: 'Cannot set a disabled or invalid sender as active.' });
        }
        if (wantActive && nextVerification !== 'verified') {
          return sendJson(res, 400, { error: 'Sender must be verified with Meta Cloud API before setting it active.' });
        }

        await db.transaction(async (tx) => {
          if (wantActive) {
            await tx.run('UPDATE whatsapp_senders SET is_active = 0 WHERE id != ?', id);
          }
          if (wantDefault) {
            await tx.run('UPDATE whatsapp_senders SET is_default = 0 WHERE id != ?', id);
          }
          await tx.run(
            `UPDATE whatsapp_senders
             SET display_name = ?, waba_id = ?, api_version = ?,
                 is_enabled = ?, is_active = ?, is_default = ?, verification_status = ?,
                 updated_at = datetime('now')
             WHERE id = ?`,
            displayName,
            wabaId,
            apiVersion,
            nextEnabled,
            nextEnabled && wantActive ? 1 : 0,
            wantDefault ? 1 : 0,
            nextVerification,
            id
          );
        });

        await whatsappService.recordAudit({
          admin,
          action: 'update_sender',
          targetId: id,
          details: { is_enabled: Boolean(nextEnabled), is_active: Boolean(nextEnabled && wantActive), verification_status: nextVerification },
        });
        const updated = await db.get('SELECT * FROM whatsapp_senders WHERE id = ?', id);
        return sendJson(res, 200, { sender: whatsappService.sanitizeSenderForAdmin(updated) });
      }

      if (pathname === '/api/admin/whatsapp/settings' && method === 'PUT') {
        if (admin.role !== 'super_admin') {
          return sendJson(res, 403, { error: 'Only Super Admins can update WhatsApp notification settings.' });
        }
        const body = await readBody(req);
        const cur = (await db.get('SELECT * FROM whatsapp_notification_settings WHERE id = 1')) || {};
        const storeCur = (await db.get('SELECT whatsapp_notifications_enabled FROM store_settings WHERE id = 1')) || {};
        const pickBool = (k, def = 1) => (body[k] !== undefined ? (body[k] ? 1 : 0) : cur[k] ?? def);
        const defaultLang = ['en', 'ta', 'hi'].includes(body.default_language)
          ? body.default_language
          : cur.default_language || 'en';
        const fallbackLang = ['en', 'ta', 'hi'].includes(body.fallback_language)
          ? body.fallback_language
          : cur.fallback_language || 'en';
        const isEnabled =
          body.is_enabled !== undefined ? (body.is_enabled ? 1 : 0) : Number(storeCur.whatsapp_notifications_enabled ?? 1);

        await db.run(
          `UPDATE whatsapp_notification_settings
           SET default_language = ?, fallback_language = ?,
               order_created_enabled = ?, payment_confirmation_enabled = ?, payment_failed_enabled = ?,
               order_processing_enabled = ?, ready_for_pickup_enabled = ?,
               out_for_delivery_enabled = ?, order_completed_enabled = ?, cancelled_enabled = ?,
               refund_enabled = ?, updated_at = datetime('now')
           WHERE id = 1`,
          defaultLang,
          fallbackLang,
          pickBool('order_created_enabled', 1),
          pickBool('payment_confirmation_enabled', 1),
          pickBool('payment_failed_enabled', 1),
          pickBool('order_processing_enabled', 1),
          pickBool('ready_for_pickup_enabled', 1),
          pickBool('out_for_delivery_enabled', 1),
          pickBool('order_completed_enabled', 1),
          pickBool('cancelled_enabled', 1),
          pickBool('refund_enabled', 1)
        );
        await db.run(
          `UPDATE store_settings SET whatsapp_notifications_enabled = ?, updated_at = datetime('now') WHERE id = 1`,
          isEnabled
        );

        await whatsappService.recordAudit({
          admin,
          action: 'update_settings',
          targetId: '1',
          details: { is_enabled: Boolean(isEnabled), default_language: defaultLang },
        });
        const updated = await db.get('SELECT * FROM whatsapp_notification_settings WHERE id = 1');
        return sendJson(res, 200, { settings: { ...updated, is_enabled: Boolean(isEnabled) } });
      }

      if (pathname.startsWith('/api/admin/whatsapp/templates/') && method === 'PUT') {
        const id = pathname.split('/').pop();
        const existing = await db.get('SELECT * FROM whatsapp_templates WHERE id = ?', id);
        if (!existing) return sendJson(res, 404, { error: 'WhatsApp template not found.' });

        const body = await readBody(req);
        const metaTemplateName =
          body.meta_template_name !== undefined
            ? String(body.meta_template_name).trim()
            : body.template_name !== undefined
              ? String(body.template_name).trim()
              : existing.meta_template_name;
        const bodyTemplate =
          body.body_template !== undefined
            ? String(body.body_template)
            : body.body_text !== undefined
              ? String(body.body_text)
              : existing.body_template;
        const metaStatus = ['approved', 'pending', 'rejected'].includes(body.meta_status)
          ? body.meta_status
          : existing.meta_status;
        const isEnabled = body.is_enabled !== undefined ? (body.is_enabled ? 1 : 0) : existing.is_enabled;

        if (!metaTemplateName || !bodyTemplate.trim()) {
          return sendJson(res, 400, { error: 'Template name and body text are required.' });
        }

        await db.run(
          `UPDATE whatsapp_templates
           SET meta_template_name = ?, body_template = ?, meta_status = ?, is_enabled = ?, updated_at = datetime('now')
           WHERE id = ?`,
          metaTemplateName,
          bodyTemplate,
          metaStatus,
          isEnabled,
          id
        );

        if (existing.event_type === 'order_created') {
          const col =
            existing.language === 'ta'
              ? 'whatsapp_template_ta'
              : existing.language === 'hi'
                ? 'whatsapp_template_hi'
                : 'whatsapp_template_en';
          await db.run(`UPDATE store_settings SET ${col} = ?, updated_at = datetime('now') WHERE id = 1`, metaTemplateName);
        }

        await whatsappService.recordAudit({
          admin,
          action: 'update_template',
          targetId: id,
          details: { event_type: existing.event_type, language: existing.language, meta_template_name: metaTemplateName, meta_status: metaStatus },
        });
        const updated = await db.get('SELECT * FROM whatsapp_templates WHERE id = ?', id);
        return sendJson(res, 200, { template: updated });
      }

      if (pathname === '/api/admin/whatsapp/templates/preview' && method === 'POST') {
        const body = await readBody(req);
        const bodyText = String(body.body_template ?? body.body_text ?? '');
        const orderTotal = String(body.order_total || '485');
        const pickupSlot = String(body.pickup_slot || '2026-12-03 (05:00 PM - 06:00 PM)');
        const sampleVars = {
          customer_name: String(body.customer_name || 'Aravind Kumar'),
          order_number: String(body.order_number || 'PNT-20261202-001'),
          order_total: orderTotal,
          amount: orderTotal,
          payment_status: String(body.payment_status || 'Paid via PayU'),
          pickup_slot: pickupSlot,
          pickup_time: pickupSlot,
          items_summary: String(body.items_summary || 'Ponni Raw Rice (5 kg) x1, Gold Winner Oil (1 L) x2'),
          refund_amount: String(body.refund_amount || '150'),
        };
        return sendJson(res, 200, { preview: renderTemplateBody(bodyText, sampleVars) });
      }

      if (pathname.match(/^\/api\/admin\/whatsapp\/notifications\/[^/]+\/retry$/) && method === 'POST') {
        const notifId = pathname.split('/')[5];
        const existing = await db.get('SELECT * FROM whatsapp_notifications WHERE id = ?', notifId);
        if (!existing) return sendJson(res, 404, { error: 'Notification record not found.' });
        if (existing.status === 'sent' || existing.status === 'delivered' || existing.status === 'read') {
          return sendJson(res, 400, { error: 'Notification has already been delivered or sent.' });
        }

        await db.run(
          `UPDATE whatsapp_notifications
           SET status = 'pending', is_permanent_error = 0, error_code = NULL, error_message = NULL,
               next_retry_at = datetime('now'), updated_at = datetime('now')
           WHERE id = ?`,
          notifId
        );
        await whatsappService.processQueueBatch();
        await whatsappService.recordAudit({
          admin,
          action: 'retry_notification',
          targetId: notifId,
          details: { event_type: existing.event_type, recipient_mobile: existing.recipient_mobile },
        });
        const updated = await db.get(
          `SELECT w.*, o.order_number, o.customer_name
           FROM whatsapp_notifications w
           LEFT JOIN customer_orders o ON o.id = w.order_id
           WHERE w.id = ?`,
          notifId
        );
        return sendJson(res, 200, { notification: updated });
      }

      // Order Management + Notes + Refunds + Status History + WhatsApp Dispatch
      if (pathname.startsWith('/api/admin/orders/') && method === 'PATCH') {
        const id = pathname.split('/').pop();
        const body = await readBody(req);
        const existing = (await db.get('SELECT * FROM customer_orders WHERE id = ?', id));
        if (!existing) return sendJson(res, 404, { error: 'Order not found.' });

        const nextOrderStatus = body.order_status || existing.order_status;
        const nextPaymentStatus = body.payment_status || existing.payment_status;

        if (body.payment_status !== undefined && nextPaymentStatus !== existing.payment_status) {
          const allowedStatuses = ['pending_payment', 'paid_at_store', 'paid_upi', 'paid_cashfree', 'paid_payu', 'refunded'];
          if (!allowedStatuses.includes(nextPaymentStatus)) {
            return sendJson(res, 400, { error: 'Invalid payment status.' });
          }
          if (nextPaymentStatus === 'paid_payu' || nextPaymentStatus === 'paid_cashfree' || nextPaymentStatus === 'paid_upi') {
            return sendJson(res, 403, {
              error: 'Online payment statuses cannot be set manually. Only verified gateway settlement can mark an online order paid.',
            });
          }
          if (
            nextPaymentStatus === 'paid_at_store' &&
            (existing.payment_method === 'payu_online' ||
              existing.payment_method === 'cashfree_upi' ||
              existing.payment_method === 'upi_qr' ||
              existing.payment_status === 'paid_payu' ||
              existing.payment_status === 'paid_cashfree' ||
              existing.payment_status === 'paid_upi')
          ) {
            return sendJson(res, 403, {
              error: 'Online payment orders cannot be manually marked Paid at Store.',
            });
          }
        }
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

          if (existing.order_status !== nextOrderStatus && nextOrderStatus !== 'cancelled') {
            await tx.run(`INSERT INTO order_status_history (id, order_id, from_status, to_status, note, changed_by)
               VALUES (?, ?, ?, ?, ?, ?)`, crypto.randomUUID(), id, existing.order_status, nextOrderStatus,
              cancelReason || body.status_note || `Updated to ${nextOrderStatus}`, admin.email);
          }

          if (existing.order_status !== 'cancelled' && nextOrderStatus === 'cancelled') {
            await tx.run(
              `UPDATE payu_payments SET status = 'EXPIRED', updated_at = datetime('now')
               WHERE order_id = ? AND status IN ('CREATED', 'PENDING')`,
              id
            );
            const restored = await releaseOrderInventoryAtomic(tx, existing, {
              nextOrderStatus: 'cancelled',
              cancelReason: cancelReason || `Cancelled by ${admin.email}`,
              historyNote: cancelReason || body.status_note || 'Order cancelled by admin',
              movementType: 'order_cancel_restore',
              changedBy: admin.email,
            });
            if (!restored) {
              await tx.run(
                `INSERT INTO order_status_history (id, order_id, from_status, to_status, note, changed_by)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                crypto.randomUUID(),
                id,
                existing.order_status,
                nextOrderStatus,
                cancelReason || body.status_note || 'Updated to cancelled',
                admin.email
              );
            }
          }
        });

        const eventMap = {
          accepted: 'accepted',
          preparing: 'preparing',
          ready_for_pickup: 'ready_for_pickup',
          out_for_delivery: 'out_for_delivery',
          collected: 'order_completed',
          cancelled: 'cancelled',
        };
        const ev = existing.order_status !== nextOrderStatus ? eventMap[nextOrderStatus] : null;
        if (ev) await dispatchWhatsAppNotification(id, ev);
        if (
          (refundAmount > 0 && Number(existing.refund_amount || 0) !== Number(refundAmount)) ||
          (existing.payment_status !== 'refunded' && nextPaymentStatus === 'refunded')
        ) {
          await dispatchWhatsAppNotification(id, 'refund');
        }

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
            store_name = ?, legal_name = ?, gstin = ?, tagline = ?, logo_url = ?, phone = ?, whatsapp_number = ?,
            email = ?, address = ?, maps_url = ?, opening_hours = ?, instagram_url = ?, facebook_url = ?,
            advance_booking_days = ?, pickup_instructions = ?, timezone = 'Asia/Kolkata',
            minimum_order_value = ?, whatsapp_notifications_enabled = ?,
            whatsapp_template_en = ?, whatsapp_template_ta = ?, whatsapp_template_hi = ?,
            loyalty_enabled = ?, loyalty_points_per_100 = ?, loyalty_point_value_inr = ?,
            loyalty_max_redeem_percent = ?, loyalty_min_redeem_points = ?,
            referral_bonus_points = ?, birthday_coupon_discount = ?,
            updated_at = datetime('now')
           WHERE id = 1`, String(body.store_name || 'POONTHALIR SUPERMART').trim(),
          body.legal_name ? String(body.legal_name).trim() : null,
          body.gstin ? String(body.gstin).trim().toUpperCase() : null,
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

const expiryReaperTimer = setInterval(() => {
  void releaseExpiredUnpaidOrders();
}, 60 * 1000);
expiryReaperTimer.unref?.();

async function shutdown(signal) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  clearInterval(expiryReaperTimer);
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
