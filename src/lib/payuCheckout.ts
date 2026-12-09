const ALLOWED_PAYU_CHECKOUT_URLS = new Set([
  'https://test.payu.in/_payment',
  'https://secure.payu.in/_payment',
]);

const PAYU_ORDERED_FIELDS = [
  'key',
  'txnid',
  'amount',
  'productinfo',
  'firstname',
  'email',
  'phone',
  'surl',
  'furl',
  'udf1',
  'udf2',
  'udf3',
  'udf4',
  'udf5',
  'hash',
] as const;

export function buildPayuSubmissionEntries(
  formParams: Record<string, string>
): Array<[string, string]> {
  const entries: Array<[string, string]> = [];
  const seen = new Set<string>();
  for (const field of PAYU_ORDERED_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(formParams, field)) {
      entries.push([field, String(formParams[field] ?? '')]);
      seen.add(field);
    }
  }
  for (const [name, value] of Object.entries(formParams)) {
    if (!seen.has(name)) {
      entries.push([name, String(value ?? '')]);
    }
  }
  return entries;
}

export function submitPayuHostedCheckout(
  checkoutUrl: string,
  formParams: Record<string, string>
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('PayU checkout requires a browser environment.');
  }
  const normalizedUrl = String(checkoutUrl || '').trim();
  const isLocalDevEndpoint =
    import.meta.env.DEV &&
    (normalizedUrl.startsWith('http://127.0.0.1:') || normalizedUrl.startsWith('http://localhost:'));
  if (!ALLOWED_PAYU_CHECKOUT_URLS.has(normalizedUrl) && !isLocalDevEndpoint) {
    throw new Error('Blocked unverified PayU checkout destination.');
  }

  const form = document.createElement('form');
  form.method = 'POST';
  form.action = normalizedUrl;
  form.style.display = 'none';
  form.setAttribute('data-payu-checkout-form', 'true');

  for (const [name, value] of buildPayuSubmissionEntries(formParams)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }

  document.body.appendChild(form);
  try {
    form.submit();
  } finally {
    window.setTimeout(() => {
      try {
        form.remove();
      } catch {
        // Ignore cleanup failure after page navigation
      }
    }, 1000);
  }
}
