const KNOWN_BRANDS = [
  'Britannia',
  'Aachi',
  'Sakthi',
  'Aavin',
  'Tata',
  'Amul',
  'Nestle',
  'Aashirvaad',
  'Fortune',
  'Gold Winner',
  'Idhayam',
  'Haldiram',
  'Parle',
  'Sunfeast',
  'Nescafe',
  'Colgate',
  'Dettol',
  'Surf Excel',
  'Poonthalir',
  'MTR',
  'ITC',
  'Bru',
  'Vim',
  'Udhaiyam',
  'Anil',
  'Naga',
];

const QUANTITY_UNIT_RE =
  /\b\d+(?:\.\d+)?\s*(?:kg|g|gm|gms|mg|l|ltr|litre|litres|ml|pcs|pc|pack|packs|packet|packets|box|dozen|units?)\b/gi;

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extracts brand names and quantity/unit tokens from an English product name
 * so they can be preserved verbatim in Tamil and Hindi translations.
 */
export function extractPreservedTokens(englishName, brand = '') {
  const tokens = [];
  const seen = new Set();
  const addToken = (tok) => {
    const clean = String(tok || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    tokens.push(clean);
  };

  const brandClean = String(brand || '').trim();
  if (brandClean && new RegExp(`\\b${escapeRegExp(brandClean)}\\b`, 'i').test(englishName)) {
    const match = englishName.match(new RegExp(`\\b${escapeRegExp(brandClean)}\\b`, 'i'));
    addToken(match ? match[0] : brandClean);
  }

  for (const kb of KNOWN_BRANDS) {
    const match = englishName.match(new RegExp(`\\b${escapeRegExp(kb)}\\b`, 'i'));
    if (match) addToken(match[0]);
  }

  const qtyMatches = englishName.match(QUANTITY_UNIT_RE) || [];
  for (const q of qtyMatches) addToken(q);

  return tokens;
}

/**
 * Ensures every extracted brand/quantity token remains present in the translated text.
 */
export function ensurePreservedTokens(translatedText, preservedTokens) {
  let out = String(translatedText || '').trim();
  if (!out) return '';
  for (const tok of preservedTokens) {
    if (!new RegExp(escapeRegExp(tok), 'i').test(out)) {
      out = `${out} ${tok}`.trim();
    }
  }
  return out;
}

export function getTranslationConfig(env = process.env) {
  const explicit = String(env.TRANSLATION_PROVIDER || '').trim().toLowerCase();
  const geminiKey = String(env.GEMINI_API_KEY || '').trim();
  const openaiKey = String(env.OPENAI_API_KEY || '').trim();
  const googleKey = String(env.GOOGLE_TRANSLATE_API_KEY || '').trim();

  if (explicit === 'gemini' || (!explicit && geminiKey)) {
    return { configured: Boolean(geminiKey), provider: 'gemini', apiKey: geminiKey };
  }
  if (explicit === 'openai' || (!explicit && openaiKey)) {
    return { configured: Boolean(openaiKey), provider: 'openai', apiKey: openaiKey };
  }
  if (explicit === 'google_translate' || (!explicit && googleKey)) {
    return { configured: Boolean(googleKey), provider: 'google_translate', apiKey: googleKey };
  }
  return { configured: false, provider: null, apiKey: '' };
}

function buildLlmPrompt(englishName, brand, preservedTokens) {
  const keepList = preservedTokens.length > 0 ? preservedTokens.join(', ') : 'none';
  return [
    'You are a supermarket product localization assistant for POONTHALIR Supermarket in Tamil Nadu, India.',
    'Translate the English grocery product name into natural, readable Tamil (ta) and Hindi (hi).',
    'Strict rules:',
    '1. Preserve brand names, product model/variant names, numbers, pack counts, and quantities/units (such as 200g, 1 kg, 500 ml, 1 litre) accurately.',
    `2. Tokens that MUST be preserved accurately: ${keepList}.`,
    brand ? `3. Brand name: "${brand}" (keep brand recognizable, do not translate brand into unrelated words).` : '',
    '4. Do not invent product information.',
    '5. Return ONLY valid JSON with exact keys: {"name_ta":"...","name_hi":"..."}.',
    `English product name: "${englishName}"`,
  ]
    .filter(Boolean)
    .join('\n');
}

function parseJsonTranslation(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned);
  if (!parsed || typeof parsed.name_ta !== 'string' || typeof parsed.name_hi !== 'string') {
    throw new Error('Translation provider returned invalid format.');
  }
  return {
    name_ta: parsed.name_ta.trim(),
    name_hi: parsed.name_hi.trim(),
  };
}

async function callGeminiTranslate({ englishName, brand, preservedTokens, apiKey, timeoutMs, fetchImpl }) {
  const model = process.env.GEMINI_TRANSLATE_MODEL || 'gemini-2.0-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      contents: [{ parts: [{ text: buildLlmPrompt(englishName, brand, preservedTokens) }] }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Translation provider error (${res.status}): ${errText.slice(0, 140) || 'Request failed'}`);
  }
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return parseJsonTranslation(text);
}

async function callOpenAiTranslate({ englishName, brand, preservedTokens, apiKey, timeoutMs, fetchImpl }) {
  const model = process.env.OPENAI_TRANSLATE_MODEL || 'gpt-4o-mini';
  const res = await fetchImpl('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content: buildLlmPrompt(englishName, brand, preservedTokens) }],
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Translation provider error (${res.status}): ${errText.slice(0, 140) || 'Request failed'}`);
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content || '';
  return parseJsonTranslation(text);
}

async function callGoogleTranslate({ englishName, preservedTokens, apiKey, timeoutMs, fetchImpl }) {
  let masked = englishName;
  const placeholders = [];
  preservedTokens.forEach((tok, idx) => {
    const ph = `PTLKEEP${idx}TOKEN`;
    const re = new RegExp(escapeRegExp(tok), 'gi');
    if (re.test(masked)) {
      masked = masked.replace(re, ph);
      placeholders.push({ ph, tok });
    }
  });

  const translateSingle = async (target) => {
    const url = `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`;
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ q: masked, source: 'en', target, format: 'text' }),
    });
    if (!res.ok) {
      throw new Error(`Google Translate error (${res.status})`);
    }
    const data = await res.json();
    let translated = String(data?.data?.translations?.[0]?.translatedText || '').trim();
    for (const { ph, tok } of placeholders) {
      translated = translated.replace(new RegExp(ph, 'gi'), tok);
    }
    return translated;
  };

  const [name_ta, name_hi] = await Promise.all([translateSingle('ta'), translateSingle('hi')]);
  return { name_ta, name_hi };
}

/**
 * Translates an English product name into Tamil and Hindi using the configured
 * server-side translation provider. Never invents credentials or fake translations.
 */
export async function translateProductNameServer({
  name,
  brand = '',
  env = process.env,
  timeoutMs = 8000,
  fetchImpl = globalThis.fetch,
}) {
  const englishName = String(name || '').trim();
  const brandClean = String(brand || '').trim();

  if (!englishName) {
    const err = new Error('English product name is required for translation.');
    err.statusCode = 400;
    throw err;
  }
  if (englishName.length > 200) {
    const err = new Error('Product name must be 200 characters or fewer.');
    err.statusCode = 400;
    throw err;
  }
  if (brandClean.length > 100) {
    const err = new Error('Brand name must be 100 characters or fewer.');
    err.statusCode = 400;
    throw err;
  }

  const cfg = getTranslationConfig(env);
  if (!cfg.configured) {
    const err = new Error(
      'Automatic translation is not configured on the server. Configure GEMINI_API_KEY, OPENAI_API_KEY, or GOOGLE_TRANSLATE_API_KEY, or enter Tamil and Hindi names manually.'
    );
    err.statusCode = 503;
    err.code = 'TRANSLATION_NOT_CONFIGURED';
    throw err;
  }

  const preservedTokens = extractPreservedTokens(englishName, brandClean);

  let raw;
  try {
    if (cfg.provider === 'gemini') {
      raw = await callGeminiTranslate({
        englishName,
        brand: brandClean,
        preservedTokens,
        apiKey: cfg.apiKey,
        timeoutMs,
        fetchImpl,
      });
    } else if (cfg.provider === 'openai') {
      raw = await callOpenAiTranslate({
        englishName,
        brand: brandClean,
        preservedTokens,
        apiKey: cfg.apiKey,
        timeoutMs,
        fetchImpl,
      });
    } else {
      raw = await callGoogleTranslate({
        englishName,
        preservedTokens,
        apiKey: cfg.apiKey,
        timeoutMs,
        fetchImpl,
      });
    }
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      const timeoutErr = new Error('Translation request timed out. Please retry or enter translations manually.');
      timeoutErr.statusCode = 504;
      timeoutErr.code = 'TRANSLATION_TIMEOUT';
      throw timeoutErr;
    }
    const providerErr = new Error(err?.message || 'Translation service failed. Please enter translations manually.');
    providerErr.statusCode = 502;
    providerErr.code = 'TRANSLATION_PROVIDER_ERROR';
    throw providerErr;
  }

  const name_ta = ensurePreservedTokens(raw.name_ta, preservedTokens);
  const name_hi = ensurePreservedTokens(raw.name_hi, preservedTokens);

  if (!name_ta || !name_hi) {
    const emptyErr = new Error('Translation provider returned an incomplete response. Please enter translations manually.');
    emptyErr.statusCode = 502;
    throw emptyErr;
  }

  return {
    name_ta,
    name_hi,
    provider: cfg.provider,
    preserved_tokens: preservedTokens,
  };
}
