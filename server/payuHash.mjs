import crypto from 'node:crypto';

const PAYU_ENDPOINTS = {
  test: {
    checkoutUrl: 'https://test.payu.in/_payment',
    postServiceUrl: 'https://test.payu.in/merchant/postservice?form=2',
  },
  production: {
    checkoutUrl: 'https://secure.payu.in/_payment',
    postServiceUrl: 'https://info.payu.in/merchant/postservice?form=2',
  },
};

/**
 * Detect UI-masked dashboard strings (e.g. "****************************abcd") or template placeholders.
 */
export function isMaskedOrPlaceholderCredential(value) {
  const v = String(value || '').trim();
  if (!v) return false;
  if (/\*{4,}/.test(v)) return true;
  if (/^YOUR_(TEST_|LIVE_)?(MERCHANT_)?(KEY|SALT)$/i.test(v)) return true;
  if (/^(replace|placeholder|changeme)/i.test(v)) return true;
  return false;
}

/**
 * Resolve PayU endpoint mode and server-side credentials without leaking secret material.
 */
export function getPayuConfig(env = process.env) {
  const rawEnv = String(env.PAYU_ENV || 'test').trim().toLowerCase();
  if (rawEnv !== 'test' && rawEnv !== 'production') {
    return {
      configured: false,
      invalidEnv: true,
      maskedOrPlaceholder: false,
      mode: 'test',
      checkoutUrl: '',
      postServiceUrl: '',
      key: '',
      salt: '',
    };
  }
  const mode = rawEnv;
  const { checkoutUrl, postServiceUrl } = PAYU_ENDPOINTS[mode];
  const key = String(env.PAYU_MERCHANT_KEY || '').trim();
  const salt = String(env.PAYU_MERCHANT_SALT || '').trim();
  const maskedOrPlaceholder =
    isMaskedOrPlaceholderCredential(key) || isMaskedOrPlaceholderCredential(salt);

  return {
    configured: Boolean(key && salt) && !maskedOrPlaceholder,
    invalidEnv: false,
    maskedOrPlaceholder,
    mode,
    checkoutUrl,
    postServiceUrl,
    key,
    salt,
  };
}

/**
 * Sanitize text fields (firstname, productinfo) consistently before hashing and HTML form submission.
 * Collapses control chars, pipes, and repeated spaces, then trims after truncating to avoid edge spaces.
 */
export function sanitizePayuField(raw, maxLen, allowEmailChars = false) {
  const cleaned = String(raw ?? '')
    .replace(/[\r\n\t|]+/g, ' ')
    .replace(allowEmailChars ? /[^A-Za-z0-9 ._@+\-]/g : /[^A-Za-z0-9 ._@/\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, maxLen).trim();
}

/**
 * Sanitize optional UDF1-UDF5 values identically for form payload and hash string.
 */
export function sanitizePayuUdf(raw, maxLen = 255) {
  return String(raw ?? '')
    .replace(/[\r\n\t|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
    .trim();
}

/**
 * Format PayU transaction amount strictly to two decimal places (e.g. "120.00").
 */
export function formatPayuAmount(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error('Invalid transaction amount for PayU checkout.');
  }
  return num.toFixed(2);
}

/**
 * Generate a unique alphanumeric PayU transaction ID capped at 25 characters.
 */
export function generatePayuTxnId(orderNumber, attemptNum) {
  const compact = String(orderNumber || '')
    .replace(/^PTL-/i, '')
    .replace(/[^A-Za-z0-9]/g, '');
  const rnd = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 4);
  return `PU${compact}${attemptNum}${rnd}`.slice(0, 25);
}

/**
 * Build the canonical PayU Standard Hosted Checkout request hash input sequence:
 * key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||SALT
 */
export function buildPayuHashInput(params, salt) {
  const parts = [
    String(params.key ?? ''),
    String(params.txnid ?? ''),
    String(params.amount ?? ''),
    String(params.productinfo ?? ''),
    String(params.firstname ?? ''),
    String(params.email ?? ''),
    String(params.udf1 ?? ''),
    String(params.udf2 ?? ''),
    String(params.udf3 ?? ''),
    String(params.udf4 ?? ''),
    String(params.udf5 ?? ''),
    '',
    '',
    '',
    '',
    '',
    String(salt ?? ''),
  ];
  return parts.join('|');
}

/**
 * Compute lowercase UTF-8 SHA-512 forward request hash for PayU Standard Hosted Checkout.
 */
export function generatePayuRequestHash(params, salt) {
  return crypto
    .createHash('sha512')
    .update(buildPayuHashInput(params, salt), 'utf8')
    .digest('hex')
    .toLowerCase();
}

/**
 * Build normalized PayU Hosted Checkout form fields and calculate the request hash
 * from the exact normalized values placed into the submitted HTML form.
 */
export function buildPayuFormParams({
  key,
  salt,
  txnid,
  amount,
  productinfo,
  firstname,
  email,
  phone,
  surl,
  furl,
  udf1 = '',
  udf2 = '',
  udf3 = '',
  udf4 = '',
  udf5 = '',
}) {
  const formParams = {
    key: String(key ?? '').trim(),
    txnid: sanitizePayuUdf(txnid, 25),
    amount: formatPayuAmount(amount),
    productinfo: sanitizePayuField(productinfo, 100) || 'Poonthalir Order',
    firstname: sanitizePayuField(firstname, 60) || 'Customer',
    email: String(email ?? '').replace(/[\r\n\t|]+/g, '').trim().toLowerCase(),
    phone: String(phone ?? '').replace(/[^0-9]/g, '').slice(-10),
    surl: String(surl ?? '').trim(),
    furl: String(furl ?? '').trim(),
    udf1: sanitizePayuUdf(udf1, 255),
    udf2: sanitizePayuUdf(udf2, 255),
    udf3: sanitizePayuUdf(udf3, 255),
    udf4: sanitizePayuUdf(udf4, 255),
    udf5: sanitizePayuUdf(udf5, 255),
    hash: '',
  };
  formParams.hash = generatePayuRequestHash(formParams, String(salt ?? ''));
  return formParams;
}

/**
 * Verify PayU callback/webhook reverse SHA-512 signature with timing-safe equality.
 */
export function verifyPayuReverseHash(payload, cfg) {
  if (!cfg?.configured || cfg.invalidEnv || !payload || typeof payload !== 'object') return false;
  const receivedHash = String(payload.hash || '').trim().toLowerCase();
  if (!/^[0-9a-f]{128}$/.test(receivedHash)) return false;

  const baseFields = [
    String(cfg.salt || ''),
    String(payload.status || ''),
    String(payload.udf10 || ''),
    String(payload.udf9 || ''),
    String(payload.udf8 || ''),
    String(payload.udf7 || ''),
    String(payload.udf6 || ''),
    String(payload.udf5 || ''),
    String(payload.udf4 || ''),
    String(payload.udf3 || ''),
    String(payload.udf2 || ''),
    String(payload.udf1 || ''),
    String(payload.email || ''),
    String(payload.firstname || ''),
    String(payload.productinfo || ''),
    String(payload.amount ?? ''),
    String(payload.txnid || ''),
    String(payload.key || ''),
  ];
  const extraCharges = String(payload.additionalCharges ?? payload.additional_charges ?? '').trim();
  const sequence = extraCharges !== '' ? [extraCharges, ...baseFields] : baseFields;
  const expectedHash = crypto
    .createHash('sha512')
    .update(sequence.join('|'), 'utf8')
    .digest('hex')
    .toLowerCase();

  const receivedBuf = Buffer.from(receivedHash, 'utf8');
  const expectedBuf = Buffer.from(expectedHash, 'utf8');
  if (receivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(receivedBuf, expectedBuf);
}
