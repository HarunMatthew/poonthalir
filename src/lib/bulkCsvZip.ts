export interface ParsedSimpleCsvRow {
  rowNumber: number;
  image_filename: string;
  product_name: string;
  mrpRaw: string;
  offerPriceRaw: string;
  mrp: number;
  offer_price: number;
  discount_percentage: number;
}

export interface ExtractedZipImage {
  filename: string;
  mime: string;
  dataUrl: string;
  sizeBytes: number;
}

const REQUIRED_HEADERS = ['image_filename', 'product_name', 'mrp', 'offer_price'] as const;
const MAX_ZIP_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB per image
const MAX_ZIP_ENTRIES = 1000;

const EXT_TO_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
};

function parseCsvMatrix(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

export function parseSimpleProductCsv(text: string): ParsedSimpleCsvRow[] {
  const matrix = parseCsvMatrix(text);
  if (matrix.length < 2) {
    throw new Error('CSV file must include the header row and at least one product row.');
  }

  const headers = matrix[0].map((h) => h.trim().toLowerCase());
  const missing = REQUIRED_HEADERS.filter((req) => !headers.includes(req));
  if (missing.length > 0 || headers.length !== REQUIRED_HEADERS.length) {
    throw new Error(
      `CSV must have exact 4 columns: ${REQUIRED_HEADERS.join(', ')}. Found: ${headers.join(', ')}`
    );
  }

  const idxImg = headers.indexOf('image_filename');
  const idxName = headers.indexOf('product_name');
  const idxMrp = headers.indexOf('mrp');
  const idxOffer = headers.indexOf('offer_price');

  return matrix.slice(1).map((cols, i) => {
    const mrpRaw = cols[idxMrp] ?? '';
    const offerPriceRaw = (cols[idxOffer] ?? '').trim();
    const mrp = Number(mrpRaw);
    const hasOffer = offerPriceRaw !== '';
    const offer_price = hasOffer ? Number(offerPriceRaw) : (Number.isFinite(mrp) && mrp > 0 ? mrp : 0);
    const discount_percentage =
      hasOffer && Number.isFinite(mrp) && mrp > 0 && Number.isFinite(offer_price) && offer_price > 0 && offer_price < mrp
        ? Math.round(((mrp - offer_price) / mrp) * 100)
        : 0;

    return {
      rowNumber: i + 2,
      image_filename: (cols[idxImg] ?? '').trim(),
      product_name: (cols[idxName] ?? '').trim(),
      mrpRaw,
      offerPriceRaw,
      mrp,
      offer_price,
      discount_percentage,
    };
  });
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser does not support ZIP deflate decompression.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  void writer.write(copy);
  void writer.close();
  const outBuf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(outBuf);
}

export async function extractImagesFromZip(file: File): Promise<{
  images: Map<string, ExtractedZipImage>;
  skippedUnsafe: string[];
}> {
  if (file.size > MAX_ZIP_BYTES) {
    throw new Error('ZIP file exceeds the 50 MB upload limit.');
  }

  const buffer = await file.arrayBuffer();
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);

  // Locate End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let pos = bytes.length - 22; pos >= minOffset; pos -= 1) {
    if (view.getUint32(pos, true) === 0x06054b50) {
      eocdOffset = pos;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid ZIP archive (End of Central Directory not found).');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error(`ZIP archive contains too many entries (max ${MAX_ZIP_ENTRIES}).`);
  }

  const decoder = new TextDecoder('utf-8');
  const images = new Map<string, ExtractedZipImage>();
  const skippedUnsafe: string[] = [];
  let ptr = cdOffset;

  for (let i = 0; i < totalEntries; i += 1) {
    if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== 0x02014b50) {
      throw new Error('Corrupted ZIP Central Directory header.');
    }
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const uncompSize = view.getUint32(ptr + 24, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);

    const rawName = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (rawName.endsWith('/') || rawName.startsWith('__MACOSX/')) {
      continue;
    }
    // Path traversal & unsafe path check
    if (rawName.includes('..') || rawName.startsWith('/') || rawName.startsWith('\\') || /^[a-zA-Z]:/.test(rawName)) {
      skippedUnsafe.push(rawName);
      continue;
    }

    const baseName = rawName.split('/').pop()?.split('\\').pop() || rawName;
    const extMatch = baseName.toLowerCase().match(/\.(png|jpe?g|webp|gif|avif)$/);
    if (!extMatch) {
      skippedUnsafe.push(baseName);
      continue;
    }
    if (uncompSize <= 0 || uncompSize > MAX_IMAGE_BYTES) {
      skippedUnsafe.push(`${baseName} (>5MB or empty)`);
      continue;
    }

    if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error(`Corrupted local header for ${baseName}`);
    }
    const lNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const compressedSlice = bytes.subarray(dataStart, dataStart + compSize);

    let fileBytes: Uint8Array;
    if (method === 0) {
      fileBytes = compressedSlice;
    } else if (method === 8) {
      fileBytes = await inflateRawBytes(compressedSlice);
    } else {
      skippedUnsafe.push(`${baseName} (unsupported compression ${method})`);
      continue;
    }

    if (fileBytes.byteLength > MAX_IMAGE_BYTES) {
      skippedUnsafe.push(`${baseName} (>5MB)`);
      continue;
    }

    const mime = EXT_TO_MIME[`.${extMatch[1]}`] || 'image/jpeg';
    const dataUrl = `data:${mime};base64,${uint8ToBase64(fileBytes)}`;
    images.set(baseName.toLowerCase(), {
      filename: baseName,
      mime,
      dataUrl,
      sizeBytes: fileBytes.byteLength,
    });
  }

  return { images, skippedUnsafe };
}

export function buildSimpleCsvTemplate(): string {
  return [
    'image_filename,product_name,mrp,offer_price',
    'goodday.jpg,Good Day Cashew,60,45',
    'oreo.jpg,Oreo Biscuits,30,25',
    'malkist.jpg,Malkist Cheese,25,18',
  ].join('\n');
}

function escapeCsvCell(val: string | number): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildFailedRowsCsv(
  rows: { image_filename: string; product_name: string; mrp: string | number; offer_price: string | number; error: string }[]
): string {
  const header = 'image_filename,product_name,mrp,offer_price,error';
  const lines = rows.map((r) =>
    [r.image_filename, r.product_name, r.mrp, r.offer_price, r.error].map(escapeCsvCell).join(',')
  );
  return [header, ...lines].join('\n');
}

