import crypto from 'node:crypto';

const DEFAULT_API_VERSION = process.env.WHATSAPP_API_VERSION || process.env.GRAPH_API_VERSION || 'v21.0';

const EVENT_SETTING_COLUMN = {
  order_created: 'order_created_enabled',
  payment_confirmation: 'payment_confirmation_enabled',
  payment_failed: 'payment_failed_enabled',
  accepted: 'order_processing_enabled',
  preparing: 'order_processing_enabled',
  ready_for_pickup: 'ready_for_pickup_enabled',
  out_for_delivery: 'out_for_delivery_enabled',
  order_completed: 'order_completed_enabled',
  cancelled: 'cancelled_enabled',
  refund: 'refund_enabled',
};

const PAYMENT_LABELS = {
  en: {
    pending_payment: 'Pending Payment',
    paid_at_store: 'Paid at Store',
    paid_upi: 'Paid via UPI',
    paid_cashfree: 'Paid via Cashfree',
    paid_payu: 'Paid via PayU',
    refunded: 'Refunded',
  },
  ta: {
    pending_payment: 'கட்டணம் நிலுவையில்',
    paid_at_store: 'கடையில் செலுத்தப்பட்டது',
    paid_upi: 'UPI மூலம் செலுத்தப்பட்டது',
    paid_cashfree: 'Cashfree மூலம் செலுத்தப்பட்டது',
    paid_payu: 'PayU மூலம் செலுத்தப்பட்டது',
    refunded: 'திருப்பி அளிக்கப்பட்டது',
  },
  hi: {
    pending_payment: 'भुगतान लंबित',
    paid_at_store: 'स्टोर पर भुगतान किया गया',
    paid_upi: 'UPI द्वारा भुगतान किया गया',
    paid_cashfree: 'Cashfree द्वारा भुगतान किया गया',
    paid_payu: 'PayU द्वारा भुगतान किया गया',
    refunded: 'धनवापसी हो गई',
  },
};

export function normalizeIndianE164(raw) {
  const str = String(raw || '').trim();
  if (!str) return null;
  let digits = str.replace(/[^0-9]/g, '');
  if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }
  if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  }
  if (!/^[6-9]\d{9}$/.test(digits)) return null;
  return {
    local10: digits,
    metaTo: `91${digits}`,
    e164: `+91${digits}`,
  };
}

export function maskMobile(raw) {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (digits.length < 4) return '••••';
  return `••••••${digits.slice(-4)}`;
}

export function maskId(raw) {
  const str = String(raw || '').trim();
  if (str.length <= 4) return str ? '••••' : '';
  return `••••${str.slice(-4)}`;
}

export function sanitizeSenderForAdmin(row) {
  if (!row) return null;
  const tokenConfigured = Boolean(resolveSenderToken(row));
  return {
    id: row.id,
    display_name: row.display_name,
    phone_number: row.phone_number,
    phone_number_id_masked: maskId(row.phone_number_id),
    phone_number_id: row.phone_number_id,
    waba_id: row.waba_id,
    waba_name: row.waba_name || null,
    token_env_key: row.token_env_key || 'WHATSAPP_ACCESS_TOKEN',
    token_configured: tokenConfigured,
    api_version: row.api_version || DEFAULT_API_VERSION,
    verification_status: row.verification_status,
    connection_status: tokenConfigured ? row.connection_status : 'not_configured',
    is_enabled: Boolean(row.is_enabled),
    is_active: Boolean(row.is_active),
    is_default: Boolean(row.is_default),
    last_verified_at: row.last_verified_at || null,
    last_error: row.last_error || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function resolveSenderToken(sender) {
  const envKey = String(sender?.token_env_key || 'WHATSAPP_ACCESS_TOKEN').trim();
  if (!/^[A-Z0-9_]+$/.test(envKey)) return '';
  return String(process.env[envKey] || '').trim();
}

export function classifyMetaError(httpStatus, graphJson) {
  const errObj = graphJson?.error || {};
  const code = String(errObj.code ?? httpStatus ?? 'ERR');
  const subcode = errObj.error_subcode ? String(errObj.error_subcode) : '';
  const msg = String(errObj.message || `Meta Cloud API HTTP ${httpStatus || 500}`);

  // Permanent auth / config / template / recipient errors
  if (httpStatus === 401 || code === '190') {
    return {
      permanent: true,
      connectionStatus: 'token_expired',
      errorCode: subcode ? `${code}:${subcode}` : code,
      errorMessage: msg,
    };
  }
  if (code === '100' || code === '133010' || code === '131009' || httpStatus === 404) {
    return {
      permanent: true,
      connectionStatus: 'sender_unavailable',
      errorCode: subcode ? `${code}:${subcode}` : code,
      errorMessage: msg,
    };
  }
  if (
    code === '131030' ||
    code === '132000' ||
    code === '132001' ||
    code === '131026' ||
    (httpStatus >= 400 && httpStatus < 500 && httpStatus !== 429)
  ) {
    return {
      permanent: true,
      connectionStatus: 'configuration_error',
      errorCode: subcode ? `${code}:${subcode}` : code,
      errorMessage: msg,
    };
  }
  // Transient (429 / 5xx / network)
  return {
    permanent: false,
    connectionStatus: 'connected',
    errorCode: code,
    errorMessage: msg,
  };
}

export function renderTemplateBody(bodyTemplate, variables) {
  let out = String(bodyTemplate || '');
  for (const [k, v] of Object.entries(variables || {})) {
    out = out.replaceAll(`{{${k}}}`, String(v ?? ''));
  }
  return out;
}

export function extractTemplateVariables(template) {
  const rawJson = template?.variables_json;
  if (rawJson) {
    try {
      const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((v) => String(v || '').trim()).filter(Boolean);
      }
    } catch {
      // Fallback to parsing placeholders from body_template
    }
  }
  const body = String(template?.body_template || '');
  const found = [];
  const regex = /\{\{([a-zA-Z0-9_]+)\}\}/g;
  let m;
  while ((m = regex.exec(body)) !== null) {
    const key = m[1].trim();
    if (key && !/^\d+$/.test(key) && !found.includes(key)) {
      found.push(key);
    }
  }
  return found;
}

export function resolveOrderVariables(order, eventType, lang = 'en') {
  if (!order) return {};
  const useLang = ['en', 'ta', 'hi'].includes(lang) ? lang : 'en';
  const payLabel =
    PAYMENT_LABELS[useLang]?.[order.payment_status] ||
    PAYMENT_LABELS.en[order.payment_status] ||
    String(order.payment_status || '');

  const rawTotal =
    eventType === 'refund' && Number(order.refund_amount || 0) > 0
      ? Number(order.refund_amount)
      : Number(order.total_amount ?? 0);
  const formattedAmount = Number.isFinite(rawTotal) ? rawTotal.toFixed(2) : '';
  const pickupTime =
    order.pickup_date && order.pickup_slot_label
      ? `${order.pickup_date} (${order.pickup_slot_label})`
      : String(order.pickup_slot_label || order.pickup_date || '').trim();

  return {
    customer_name: String(order.customer_name || '').trim(),
    order_number: String(order.order_number || '').trim(),
    amount: formattedAmount,
    order_total: formattedAmount,
    payment_status: String(payLabel).trim(),
    pickup_time: pickupTime,
    pickup_slot: pickupTime,
    refund_amount: Number(order.refund_amount ?? order.total_amount ?? 0).toFixed(2),
  };
}

function sanitizeMetaParamText(raw) {
  return String(raw)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {5,}/g, '    ')
    .trim()
    .slice(0, 1024);
}

export function buildMetaTemplateParameters({ template, variablesMap }) {
  const orderedKeys = extractTemplateVariables(template);
  const parameters = [];
  for (const key of orderedKeys) {
    const val = variablesMap?.[key];
    if (val === undefined || val === null) {
      return {
        ok: false,
        errorCode: 'MISSING_TEMPLATE_PARAM',
        errorMessage: `Missing required WhatsApp template parameter: ${key}`,
        parameters: [],
      };
    }
    const sanitized = sanitizeMetaParamText(val);
    if (!sanitized) {
      return {
        ok: false,
        errorCode: 'MISSING_TEMPLATE_PARAM',
        errorMessage: `Empty required WhatsApp template parameter: ${key}`,
        parameters: [],
      };
    }
    parameters.push({ type: 'text', text: sanitized });
  }
  return { ok: true, errorCode: null, errorMessage: null, parameters };
}

export function createWhatsAppService({ db }) {
  let queueTimer = null;
  let processingBatch = false;

  async function syncEnvSenderIfEmpty() {
    const countRow = await db.get('SELECT COUNT(*) AS cnt FROM whatsapp_senders');
    if (Number(countRow?.cnt || 0) > 0) return;
    const phoneId = String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
    const wabaId = String(process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '').trim();
    if (!phoneId) return;

    const settings = await db.get('SELECT store_name, whatsapp_number FROM store_settings WHERE id = 1');
    const norm = normalizeIndianE164(settings?.whatsapp_number || '');
    const tokenConfigured = Boolean(process.env.WHATSAPP_ACCESS_TOKEN);
    await db.run(
      `INSERT INTO whatsapp_senders (
        id, display_name, phone_number, phone_number_id, waba_id, waba_name,
        token_env_key, api_version, verification_status, connection_status,
        is_enabled, is_active, is_default
      ) VALUES (?, ?, ?, ?, ?, ?, 'WHATSAPP_ACCESS_TOKEN', ?, 'pending_meta_verification', ?, 1, 1, 1)
      ON CONFLICT DO NOTHING`,
      'sender_env_primary',
      `${settings?.store_name || 'POONTHALIR'} Main`,
      norm?.e164 || '+910000000000',
      phoneId,
      wabaId || 'UNSET_WABA_ID',
      settings?.store_name || 'POONTHALIR SUPERMART',
      DEFAULT_API_VERSION,
      tokenConfigured ? 'not_configured' : 'not_configured'
    );
  }

  async function recordAudit({ admin, action, targetId = null, details = '' }) {
    await db.run(
      `INSERT INTO whatsapp_audit_logs (id, admin_id, admin_email, action, target_id, details)
       VALUES (?, ?, ?, ?, ?, ?)`,
      crypto.randomUUID(),
      admin?.id || null,
      admin?.email || 'system',
      action,
      targetId,
      typeof details === 'string' ? details : details ? JSON.stringify(details) : ''
    );
  }

  async function getActiveSender() {
    const active = await db.get(
      `SELECT * FROM whatsapp_senders
       WHERE is_enabled = 1 AND is_active = 1
       ORDER BY is_default DESC, created_at ASC LIMIT 1`
    );
    if (active) return active;
    return db.get(
      `SELECT * FROM whatsapp_senders
       WHERE is_enabled = 1 AND is_default = 1
       ORDER BY created_at ASC LIMIT 1`
    );
  }

  async function testSenderConnection(senderId) {
    const sender = senderId
      ? await db.get('SELECT * FROM whatsapp_senders WHERE id = ?', senderId)
      : await getActiveSender();

    if (!sender) {
      return {
        ok: false,
        connection_status: 'not_configured',
        error: 'No enabled WhatsApp sender profile is configured.',
      };
    }

    const token = resolveSenderToken(sender);
    if (!token || !sender.phone_number_id) {
      await db.run(
        `UPDATE whatsapp_senders
         SET connection_status = 'not_configured', last_error = ?, updated_at = datetime('now')
         WHERE id = ?`,
        `Server environment variable ${sender.token_env_key || 'WHATSAPP_ACCESS_TOKEN'} is not set.`,
        sender.id
      );
      return {
        ok: false,
        connection_status: 'not_configured',
        sender: sanitizeSenderForAdmin(await db.get('SELECT * FROM whatsapp_senders WHERE id = ?', sender.id)),
        error: `Environment variable ${sender.token_env_key || 'WHATSAPP_ACCESS_TOKEN'} is not set.`,
      };
    }

    const apiVer = sender.api_version || DEFAULT_API_VERSION;
    const url = `https://graph.facebook.com/${apiVer}/${encodeURIComponent(sender.phone_number_id)}?fields=display_phone_number,verified_name,quality_rating`;
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        await db.run(
          `UPDATE whatsapp_senders
           SET verification_status = 'verified',
               connection_status = 'connected',
               waba_name = COALESCE(?, waba_name),
               phone_number = COALESCE(?, phone_number),
               last_verified_at = datetime('now'),
               last_error = NULL,
               updated_at = datetime('now')
           WHERE id = ?`,
          json?.verified_name || null,
          json?.display_phone_number || null,
          sender.id
        );
        return {
          ok: true,
          connection_status: 'connected',
          verified_name: json?.verified_name || sender.waba_name || sender.display_name,
          display_phone_number: json?.display_phone_number || sender.phone_number,
          quality_rating: json?.quality_rating || null,
          sender: sanitizeSenderForAdmin(await db.get('SELECT * FROM whatsapp_senders WHERE id = ?', sender.id)),
        };
      }

      const classified = classifyMetaError(res.status, json);
      await db.run(
        `UPDATE whatsapp_senders
         SET connection_status = ?, verification_status = CASE WHEN ? = 'sender_unavailable' THEN 'invalid' ELSE verification_status END,
             last_error = ?, updated_at = datetime('now')
         WHERE id = ?`,
        classified.connectionStatus,
        classified.connectionStatus,
        classified.errorMessage,
        sender.id
      );
      return {
        ok: false,
        connection_status: classified.connectionStatus,
        error_code: classified.errorCode,
        error: classified.errorMessage,
        sender: sanitizeSenderForAdmin(await db.get('SELECT * FROM whatsapp_senders WHERE id = ?', sender.id)),
      };
    } catch (err) {
      const msg = err?.message || 'Network error connecting to Meta Graph API';
      await db.run(
        `UPDATE whatsapp_senders SET connection_status = 'configuration_error', last_error = ?, updated_at = datetime('now') WHERE id = ?`,
        msg,
        sender.id
      );
      return {
        ok: false,
        connection_status: 'configuration_error',
        error: msg,
        sender: sanitizeSenderForAdmin(await db.get('SELECT * FROM whatsapp_senders WHERE id = ?', sender.id)),
      };
    }
  }

  async function resolveTemplateForEvent(eventType, preferredLang) {
    const nSettings = await db.get('SELECT * FROM whatsapp_notification_settings WHERE id = 1');
    const langOrder = [
      preferredLang,
      nSettings?.default_language || 'en',
      nSettings?.fallback_language || 'en',
      'en',
    ].filter((v, idx, arr) => ['en', 'ta', 'hi'].includes(v) && arr.indexOf(v) === idx);

    for (const lang of langOrder) {
      const tpl = await db.get(
        `SELECT * FROM whatsapp_templates WHERE event_type = ? AND language = ? AND is_enabled = 1`,
        eventType,
        lang
      );
      if (tpl) return tpl;
    }
    // Fallback to any template for event_type
    return db.get(`SELECT * FROM whatsapp_templates WHERE event_type = ? AND is_enabled = 1 LIMIT 1`, eventType);
  }

  async function isEventEnabled(eventType) {
    const store = await db.get('SELECT whatsapp_notifications_enabled FROM store_settings WHERE id = 1');
    if (!store?.whatsapp_notifications_enabled) return false;
    const col = EVENT_SETTING_COLUMN[eventType];
    if (!col) return true;
    const nSettings = await db.get('SELECT * FROM whatsapp_notification_settings WHERE id = 1');
    if (!nSettings) return true;
    return Boolean(nSettings[col]);
  }

  async function enqueueOrderNotification(orderId, eventType, { forceRetry = false } = {}) {
    try {
      const order = await db.get('SELECT * FROM customer_orders WHERE id = ?', orderId);
      if (!order) return null;
      if (!order.whatsapp_consent) return null;
      if (!(await isEventEnabled(eventType))) return null;

      const phone = normalizeIndianE164(order.customer_mobile);
      if (!phone) return null;

      const existing = await db.get(
        `SELECT * FROM whatsapp_notifications WHERE order_id = ? AND event_type = ? ORDER BY created_at DESC LIMIT 1`,
        orderId,
        eventType
      );
      if (existing && ['pending', 'processing', 'sent', 'delivered', 'read'].includes(existing.status) && !forceRetry) {
        return existing;
      }

      const tpl = await resolveTemplateForEvent(eventType, order.preferred_language || 'en');
      const useLang = tpl?.language || 'en';
      const templateName = tpl?.meta_template_name || `poonthalir_${eventType}_${useLang}`;
      const vars = resolveOrderVariables(order, eventType, useLang);
      const preview = tpl
        ? renderTemplateBody(tpl.body_template, vars)
        : `POONTHALIR SUPERMART: Order ${order.order_number} update (${eventType}).`;

      const sender = await getActiveSender();

      if (existing && forceRetry) {
        await db.run(
          `UPDATE whatsapp_notifications
           SET status = 'pending', language = ?, recipient_mobile = ?, template_name = ?,
               message_preview = ?, sender_id = ?, sender_phone = ?,
               error_message = NULL, error_code = NULL, is_permanent_error = 0,
               next_retry_at = datetime('now'), updated_at = datetime('now')
           WHERE id = ?`,
          useLang,
          phone.metaTo,
          templateName,
          preview,
          sender?.id || null,
          sender?.phone_number || null,
          existing.id
        );
        void processQueueBatch();
        return db.get('SELECT * FROM whatsapp_notifications WHERE id = ?', existing.id);
      }

      const notifId = crypto.randomUUID();
      await db.run(
        `INSERT INTO whatsapp_notifications (
          id, order_id, event_type, language, recipient_mobile, template_name,
          message_preview, status, sender_id, sender_phone, attempts, max_attempts, next_retry_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, 0, 4, datetime('now'))`,
        notifId,
        orderId,
        eventType,
        useLang,
        phone.metaTo,
        templateName,
        preview,
        sender?.id || null,
        sender?.phone_number || null
      );
      void processQueueBatch();
      return db.get('SELECT * FROM whatsapp_notifications WHERE id = ?', notifId);
    } catch (err) {
      console.error('[WhatsApp Enqueue Error]', err?.message || err);
      return null;
    }
  }

  async function sendSingleQueuedNotification(job) {
    const sender = job.sender_id
      ? await db.get('SELECT * FROM whatsapp_senders WHERE id = ? AND is_enabled = 1', job.sender_id)
      : await getActiveSender();

    const activeSender = sender || (await getActiveSender());
    const token = resolveSenderToken(activeSender);
    const phoneId = activeSender?.phone_number_id || '';
    const apiVer = activeSender?.api_version || DEFAULT_API_VERSION;

    if (!activeSender || !token || !phoneId) {
      await db.run(
        `UPDATE whatsapp_notifications
         SET status = 'failed', error_code = 'NOT_CONFIGURED',
             error_message = 'WhatsApp Business Cloud API sender or access token is not configured on the server.',
             is_permanent_error = 1, attempts = attempts + 1, updated_at = datetime('now')
         WHERE id = ?`,
        job.id
      );
      return;
    }

    if (activeSender.verification_status === 'invalid') {
      await db.run(
        `UPDATE whatsapp_notifications
         SET status = 'failed', error_code = 'SENDER_INVALID',
             error_message = 'Selected WhatsApp sender profile is marked invalid.',
             is_permanent_error = 1, attempts = attempts + 1, updated_at = datetime('now')
         WHERE id = ?`,
        job.id
      );
      return;
    }

    const tpl = await db.get(
      `SELECT * FROM whatsapp_templates WHERE event_type = ? AND language = ?`,
      job.event_type,
      job.language
    );

    let payload;
    if (tpl && tpl.meta_status === 'approved' && Boolean(tpl.is_enabled)) {
      const order = job.order_id
        ? await db.get('SELECT * FROM customer_orders WHERE id = ?', job.order_id)
        : null;
      const variablesMap = order ? resolveOrderVariables(order, job.event_type, job.language) : {};
      const paramResult = buildMetaTemplateParameters({ template: tpl, variablesMap });
      if (!paramResult.ok) {
        await db.run(
          `UPDATE whatsapp_notifications
           SET status = 'failed', error_code = ?, error_message = ?,
               is_permanent_error = 1, attempts = attempts + 1, updated_at = datetime('now')
           WHERE id = ?`,
          paramResult.errorCode,
          paramResult.errorMessage,
          job.id
        );
        return;
      }

      payload = {
        messaging_product: 'whatsapp',
        to: job.recipient_mobile,
        type: 'template',
        template: {
          name: tpl.meta_template_name || job.template_name,
          language: { code: job.language },
          ...(paramResult.parameters.length > 0
            ? { components: [{ type: 'body', parameters: paramResult.parameters }] }
            : {}),
        },
      };
    } else {
      payload = {
        messaging_product: 'whatsapp',
        to: job.recipient_mobile,
        type: 'text',
        text: { body: job.message_preview },
      };
    }

    try {
      const graphRes = await fetch(`https://graph.facebook.com/${apiVer}/${encodeURIComponent(phoneId)}/messages`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const graphJson = await graphRes.json().catch(() => ({}));
      if (graphRes.ok) {
        const providerMsgId = graphJson?.messages?.[0]?.id || null;
        await db.run(
          `UPDATE whatsapp_notifications
           SET status = 'sent', provider_message_id = ?, sender_id = ?, sender_phone = ?,
               error_code = NULL, error_message = NULL, is_permanent_error = 0,
               attempts = attempts + 1, sent_at = datetime('now'), updated_at = datetime('now')
           WHERE id = ?`,
          providerMsgId,
          activeSender.id,
          activeSender.phone_number,
          job.id
        );
        await db.run(
          `UPDATE whatsapp_senders SET connection_status = 'connected', last_verified_at = datetime('now'), last_error = NULL WHERE id = ?`,
          activeSender.id
        );
        return;
      }

      const classified = classifyMetaError(graphRes.status, graphJson);
      const nextAttempts = Number(job.attempts || 0) + 1;
      const maxAttempts = Number(job.max_attempts || 4);

      if (classified.permanent || nextAttempts >= maxAttempts) {
        await db.run(
          `UPDATE whatsapp_notifications
           SET status = 'failed', error_code = ?, error_message = ?,
               is_permanent_error = ?, attempts = ?, updated_at = datetime('now')
           WHERE id = ?`,
          classified.errorCode,
          classified.errorMessage,
          classified.permanent ? 1 : 0,
          nextAttempts,
          job.id
        );
        if (classified.connectionStatus !== 'connected') {
          await db.run(
            `UPDATE whatsapp_senders SET connection_status = ?, last_error = ?, updated_at = datetime('now') WHERE id = ?`,
            classified.connectionStatus,
            classified.errorMessage,
            activeSender.id
          );
        }
      } else {
        // Exponential backoff: 30s, 2m, 10m
        const backoffSec = [30, 120, 600, 1800][Math.min(nextAttempts - 1, 3)];
        const nextRetryIso = new Date(Date.now() + backoffSec * 1000).toISOString();
        await db.run(
          `UPDATE whatsapp_notifications
           SET status = 'pending', error_code = ?, error_message = ?,
               is_permanent_error = 0, attempts = ?, next_retry_at = ?, updated_at = datetime('now')
           WHERE id = ?`,
          classified.errorCode,
          classified.errorMessage,
          nextAttempts,
          nextRetryIso,
          job.id
        );
      }
    } catch (netErr) {
      const nextAttempts = Number(job.attempts || 0) + 1;
      const maxAttempts = Number(job.max_attempts || 4);
      const msg = netErr?.message || 'Network error calling Meta Cloud API';
      if (nextAttempts >= maxAttempts) {
        await db.run(
          `UPDATE whatsapp_notifications
           SET status = 'failed', error_code = 'NETWORK_ERROR', error_message = ?,
               is_permanent_error = 0, attempts = ?, updated_at = datetime('now')
           WHERE id = ?`,
          msg,
          nextAttempts,
          job.id
        );
      } else {
        const backoffSec = [30, 120, 600, 1800][Math.min(nextAttempts - 1, 3)];
        const nextRetryIso = new Date(Date.now() + backoffSec * 1000).toISOString();
        await db.run(
          `UPDATE whatsapp_notifications
           SET status = 'pending', error_code = 'NETWORK_ERROR', error_message = ?,
               is_permanent_error = 0, attempts = ?, next_retry_at = ?, updated_at = datetime('now')
           WHERE id = ?`,
          msg,
          nextAttempts,
          nextRetryIso,
          job.id
        );
      }
    }
  }

  let activeBatchPromise = null;
  async function processQueueBatch() {
    if (activeBatchPromise) return activeBatchPromise;
    activeBatchPromise = (async () => {
      try {
        const nowIso = new Date().toISOString();
        const dueJobs = await db.all(
          `SELECT * FROM whatsapp_notifications
           WHERE status = 'pending' AND is_permanent_error = 0
             AND (next_retry_at IS NULL OR next_retry_at <= ? OR next_retry_at <= datetime('now'))
           ORDER BY created_at ASC LIMIT 10`,
          nowIso
        );
        for (const job of dueJobs) {
          const claim = await db.run(
            `UPDATE whatsapp_notifications SET status = 'processing', updated_at = datetime('now')
             WHERE id = ? AND status = 'pending'`,
            job.id
          );
          if (Number(claim?.changes ?? claim?.rowCount ?? 0) === 0) continue;
          await sendSingleQueuedNotification(job);
        }
      } catch (err) {
        console.error('[WhatsApp Queue Batch Error]', err?.message || err);
      } finally {
        activeBatchPromise = null;
      }
    })();
    return activeBatchPromise;
  }

  async function recoverStuckJobs() {
    await db.run(
      `UPDATE whatsapp_notifications
       SET status = 'pending', next_retry_at = datetime('now'), updated_at = datetime('now')
       WHERE status = 'processing'`
    );
  }

  function startWorker() {
    if (queueTimer) return;
    queueTimer = setInterval(() => {
      void processQueueBatch();
    }, 15000);
    queueTimer.unref?.();
  }

  function verifyWebhookSignature(req) {
    const appSecret = String(process.env.WHATSAPP_APP_SECRET || '').trim();
    const sigHeader = String(req.headers['x-hub-signature-256'] || '').trim();
    const rawBody = typeof req.rawBody === 'string' ? req.rawBody : '';
    if (!appSecret) {
      // In production, require WHATSAPP_APP_SECRET; in local test, require signature only if secret is configured
      return process.env.NODE_ENV !== 'production';
    }
    if (!sigHeader.startsWith('sha256=') || !rawBody) return false;
    const expectedHex = crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
    const providedBuf = Buffer.from(sigHeader.slice(7), 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (providedBuf.length === 0 || providedBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(providedBuf, expectedBuf);
  }

  async function processMetaWebhookPayload(body, rawBody) {
    const entries = Array.isArray(body?.entry) ? body.entry : [];
    let processedCount = 0;
    let duplicateCount = 0;

    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const ch of changes) {
        const statuses = Array.isArray(ch?.value?.statuses) ? ch.value.statuses : [];
        for (const st of statuses) {
          const msgId = String(st?.id || '').trim();
          const stName = String(st?.status || '').toLowerCase();
          const ts = String(st?.timestamp || '').trim();
          if (!msgId || !['sent', 'delivered', 'read', 'failed'].includes(stName)) continue;

          const eventKey = crypto
            .createHash('sha256')
            .update(`${msgId}|${stName}|${ts}`)
            .digest('hex');
          const claim = await db.run(
            `INSERT INTO whatsapp_webhook_events (event_key, event_type, provider_message_id, status)
             VALUES (?, 'status_callback', ?, ?) ON CONFLICT DO NOTHING`,
            eventKey,
            msgId,
            stName
          );
          if (Number(claim?.changes ?? claim?.rowCount ?? 0) === 0) {
            duplicateCount += 1;
            continue;
          }

          const errDetail = Array.isArray(st?.errors) && st.errors[0] ? st.errors[0] : null;
          if (stName === 'delivered') {
            await db.run(
              `UPDATE whatsapp_notifications
               SET status = CASE WHEN status = 'read' THEN 'read' ELSE 'delivered' END,
                   delivered_at = COALESCE(delivered_at, datetime('now')),
                   updated_at = datetime('now')
               WHERE provider_message_id = ?`,
              msgId
            );
          } else if (stName === 'read') {
            await db.run(
              `UPDATE whatsapp_notifications
               SET status = 'read',
                   delivered_at = COALESCE(delivered_at, datetime('now')),
                   read_at = COALESCE(read_at, datetime('now')),
                   updated_at = datetime('now')
               WHERE provider_message_id = ?`,
              msgId
            );
          } else if (stName === 'failed') {
            await db.run(
              `UPDATE whatsapp_notifications
               SET status = 'failed',
                   error_code = COALESCE(?, error_code),
                   error_message = COALESCE(?, error_message),
                   updated_at = datetime('now')
               WHERE provider_message_id = ?`,
              errDetail?.code ? String(errDetail.code) : null,
              errDetail?.title || errDetail?.message || 'Delivery failed (Meta webhook)',
              msgId
            );
          } else if (stName === 'sent') {
            await db.run(
              `UPDATE whatsapp_notifications
               SET sent_at = COALESCE(sent_at, datetime('now')),
                   updated_at = datetime('now')
               WHERE provider_message_id = ?`,
              msgId
            );
          }
          processedCount += 1;
        }
      }
    }

    return { ok: true, processed: processedCount, duplicates: duplicateCount };
  }

  return {
    syncEnvSenderIfEmpty,
    recoverStuckJobs,
    startWorker,
    processQueueBatch,
    recordAudit,
    getActiveSender,
    testSenderConnection,
    enqueueOrderNotification,
    renderTemplateBody,
    verifyWebhookSignature,
    processMetaWebhookPayload,
    sanitizeSenderForAdmin,
  };
}
