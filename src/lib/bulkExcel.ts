import * as XLSX from 'xlsx';
import type { ExtractedZipImage } from './bulkCsvZip';

export const EXCEL_SHEET_NAME = 'Products';

export const EXCEL_HEADERS = [
  'Product Name',
  'Brand',
  'Category',
  'Image Filename',
  'Tamil Name',
  'Hindi Name',
  'Pack Size',
  'Unit',
  'Stock',
  'MRP',
  'Offer Price',
] as const;

export interface ParsedExcelRow {
  rowNumber: number;
  product_name: string;
  brand: string;
  category: string;
  image_filename: string;
  name_ta: string;
  name_hi: string;
  pack_size: string;
  unit: string;
  stockRaw: string;
  mrpRaw: string;
  offerPriceRaw: string;
}

export interface ExcelRowError {
  rowNumber: number;
  product_name: string;
  brand: string;
  category: string;
  pack_size: string;
  unit: string;
  image_filename: string;
  error: string;
  categoryType: 'missing_image' | 'duplicate_variant' | 'invalid_price' | 'invalid_stock' | 'conflict' | 'validation';
}

export interface ExcelVariantPayload {
  rowNumber: number;
  variant_name: string;
  weight_value: string;
  weight_unit: string;
  stock_quantity: number;
  mrp_price: number;
  offer_price: number | '';
  image_filename: string;
  image_data_url: string | null;
}

export interface ExcelProductGroupPayload {
  groupKey: string;
  rowNumbers: number[];
  name: string;
  brand: string;
  category: string;
  name_ta: string;
  name_hi: string;
  image_filename: string;
  image_data_url: string | null;
  has_variants: boolean;
  variants: ExcelVariantPayload[];
}

export interface ExcelImportPreview {
  totalRows: number;
  parentProductsCount: number;
  variantsCount: number;
  validRowsCount: number;
  invalidRowsCount: number;
  missingImagesCount: number;
  duplicateVariantsCount: number;
  invalidPricesCount: number;
  invalidStockCount: number;
  groups: ExcelProductGroupPayload[];
  errors: ExcelRowError[];
}

const SAFE_IMAGE_RE = /^[a-zA-Z0-9._ -]+\.(png|jpe?g|webp|gif|avif)$/i;

export function buildExcelTemplateWorkbook(): Uint8Array {
  const wb = XLSX.utils.book_new();
  const rows: (string | number)[][] = [
    [...EXCEL_HEADERS, '', 'HOW TO FILL THIS SHEET (DO NOT RENAME HEADERS)'],
    [
      'Sakthi Chilli Powder',
      'Sakthi',
      'Spices',
      'chilli.jpg',
      'சக்தி மிளகாய் தூள்',
      'शक्ति मिर्च पाउडर',
      '1',
      'KG',
      20,
      400,
      350,
      '',
      '1. Same Product Name + Brand + Category rows become variants of one product.',
    ],
    [
      'Sakthi Chilli Powder',
      'Sakthi',
      'Spices',
      'chilli.jpg',
      'சக்தி மிளகாய் தூள்',
      'शक्ति मिर्च पाउडर',
      '500',
      'G',
      30,
      220,
      200,
      '',
      '2. Leave Offer Price blank if the product has no offer (MRP will be used).',
    ],
    [
      'Sakthi Chilli Powder',
      'Sakthi',
      'Spices',
      'chilli.jpg',
      'சக்தி மிளகாய் தூள்',
      'शक्ति मिर्च पाउडर',
      '250',
      'G',
      15,
      120,
      110,
      '',
      '3. Tamil Name and Hindi Name are optional.',
    ],
    [
      'Aachi Turmeric Powder',
      'Aachi',
      'Spices',
      'turmeric.jpg',
      '',
      '',
      '250',
      'G',
      40,
      100,
      '',
      '',
      '4. Put product images in a ZIP file matching the exact Image Filename.',
    ],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 24 },
    { wch: 16 },
    { wch: 16 },
    { wch: 18 },
    { wch: 22 },
    { wch: 22 },
    { wch: 12 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 12 },
    { wch: 4 },
    { wch: 58 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, EXCEL_SHEET_NAME);
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as Uint8Array;
}

export function parseExcelProductBuffer(buffer: ArrayBuffer | Uint8Array): ParsedExcelRow[] {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames.includes(EXCEL_SHEET_NAME) ? EXCEL_SHEET_NAME : wb.SheetNames[0];
  if (!sheetName) {
    throw new Error('Excel workbook contains no worksheets.');
  }
  const ws = wb.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<(string | number | boolean | null | undefined)[]>(ws, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (matrix.length < 2) {
    throw new Error('Excel sheet must include the header row and at least one product row.');
  }

  const headerRow = matrix[0].slice(0, EXCEL_HEADERS.length).map((h) => String(h ?? '').trim());
  for (let i = 0; i < EXCEL_HEADERS.length; i++) {
    if (headerRow[i].toLowerCase() !== EXCEL_HEADERS[i].toLowerCase()) {
      throw new Error(
        `Invalid Excel columns. Column ${i + 1} must be "${EXCEL_HEADERS[i]}" (found "${headerRow[i] || 'empty'}").`
      );
    }
  }

  const parsed: ParsedExcelRow[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const cols = matrix[r];
    const slice = cols.slice(0, EXCEL_HEADERS.length).map((c) => String(c ?? '').trim());
    if (slice.every((c) => c === '')) continue;

    parsed.push({
      rowNumber: r + 1,
      product_name: slice[0],
      brand: slice[1],
      category: slice[2],
      image_filename: slice[3],
      name_ta: slice[4],
      name_hi: slice[5],
      pack_size: slice[6],
      unit: slice[7].toUpperCase(),
      stockRaw: slice[8],
      mrpRaw: slice[9],
      offerPriceRaw: slice[10],
    });
  }

  if (parsed.length === 0) {
    throw new Error('No product rows found in the Excel sheet.');
  }
  return parsed;
}

function normKey(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function buildExcelImportPlan(
  rows: ParsedExcelRow[],
  zipImages: Map<string, ExtractedZipImage>
): ExcelImportPreview {
  const errors: ExcelRowError[] = [];
  const groupsMap = new Map<string, ExcelProductGroupPayload>();
  const variantSizesByGroup = new Map<string, Set<string>>();

  let validRowsCount = 0;
  let missingImagesCount = 0;
  let duplicateVariantsCount = 0;
  let invalidPricesCount = 0;
  let invalidStockCount = 0;

  const pushError = (
    row: ParsedExcelRow,
    error: string,
    categoryType: ExcelRowError['categoryType']
  ) => {
    if (categoryType === 'missing_image') missingImagesCount += 1;
    if (categoryType === 'duplicate_variant') duplicateVariantsCount += 1;
    if (categoryType === 'invalid_price') invalidPricesCount += 1;
    if (categoryType === 'invalid_stock') invalidStockCount += 1;
    errors.push({
      rowNumber: row.rowNumber,
      product_name: row.product_name,
      brand: row.brand,
      category: row.category,
      pack_size: row.pack_size,
      unit: row.unit,
      image_filename: row.image_filename,
      error,
      categoryType,
    });
  };

  for (const row of rows) {
    if (!row.product_name) {
      pushError(row, 'Missing Product Name', 'validation');
      continue;
    }
    if (!row.brand) {
      pushError(row, 'Missing Brand', 'validation');
      continue;
    }
    if (!row.category) {
      pushError(row, 'Missing Category', 'validation');
      continue;
    }
    if (!row.pack_size || !row.unit) {
      pushError(row, 'Missing Pack Size or Unit', 'validation');
      continue;
    }

    // Stock validation (non-negative integer)
    const stockNum = Number(row.stockRaw);
    if (row.stockRaw === '' || !Number.isFinite(stockNum) || !Number.isInteger(stockNum) || stockNum < 0) {
      pushError(row, `Invalid Stock "${row.stockRaw}" (must be a whole number >= 0)`, 'invalid_stock');
      continue;
    }

    // MRP & Offer Price validation
    const mrp = Number(row.mrpRaw);
    if (row.mrpRaw === '' || !Number.isFinite(mrp) || mrp <= 0) {
      pushError(row, `Invalid MRP "${row.mrpRaw}" (must be > 0)`, 'invalid_price');
      continue;
    }

    let offerPrice: number | '' = '';
    if (row.offerPriceRaw !== '') {
      const offerNum = Number(row.offerPriceRaw);
      if (!Number.isFinite(offerNum) || offerNum <= 0 || offerNum >= mrp) {
        pushError(
          row,
          `Invalid Offer Price "${row.offerPriceRaw}" (must be > 0 and lower than MRP ₹${mrp})`,
          'invalid_price'
        );
        continue;
      }
      offerPrice = offerNum;
    }

    // Image matching against ZIP (if filename supplied)
    let matchedImage: ExtractedZipImage | null = null;
    if (row.image_filename) {
      if (
        row.image_filename.includes('..') ||
        row.image_filename.includes('/') ||
        row.image_filename.includes('\\') ||
        !SAFE_IMAGE_RE.test(row.image_filename)
      ) {
        pushError(row, `Invalid Image Filename "${row.image_filename}"`, 'missing_image');
        continue;
      }
      matchedImage = zipImages.get(row.image_filename.toLowerCase()) || null;
      if (!matchedImage) {
        pushError(
          row,
          zipImages.size > 0
            ? `Image "${row.image_filename}" not found in uploaded ZIP`
            : `Upload ZIP containing "${row.image_filename}" (or leave Image Filename blank)`,
          'missing_image'
        );
        continue;
      }
    }

    const groupKey = `${normKey(row.product_name)}::${normKey(row.brand)}::${normKey(row.category)}`;
    const variantSizeKey = `${normKey(row.pack_size)}::${normKey(row.unit)}`;
    const variantName = `${row.pack_size} ${row.unit}`.trim();

    let group = groupsMap.get(groupKey);
    if (!group) {
      group = {
        groupKey,
        rowNumbers: [row.rowNumber],
        name: row.product_name,
        brand: row.brand,
        category: row.category,
        name_ta: row.name_ta,
        name_hi: row.name_hi,
        image_filename: row.image_filename,
        image_data_url: matchedImage?.dataUrl || null,
        has_variants: false,
        variants: [],
      };
      groupsMap.set(groupKey, group);
      variantSizesByGroup.set(groupKey, new Set());
    } else {
      // Check conflicting Tamil/Hindi names
      if (row.name_ta && group.name_ta && normKey(row.name_ta) !== normKey(group.name_ta)) {
        pushError(
          row,
          `Conflicting Tamil Name "${row.name_ta}" (expected "${group.name_ta}" from row ${group.rowNumbers[0]})`,
          'conflict'
        );
        continue;
      }
      if (row.name_hi && group.name_hi && normKey(row.name_hi) !== normKey(group.name_hi)) {
        pushError(
          row,
          `Conflicting Hindi Name "${row.name_hi}" (expected "${group.name_hi}" from row ${group.rowNumbers[0]})`,
          'conflict'
        );
        continue;
      }
      if (!group.name_ta && row.name_ta) group.name_ta = row.name_ta;
      if (!group.name_hi && row.name_hi) group.name_hi = row.name_hi;
      if (!group.image_data_url && matchedImage?.dataUrl) {
        group.image_data_url = matchedImage.dataUrl;
        group.image_filename = row.image_filename;
      }
      group.rowNumbers.push(row.rowNumber);
    }

    const sizesSet = variantSizesByGroup.get(groupKey)!;
    if (sizesSet.has(variantSizeKey)) {
      pushError(row, `Duplicate pack size "${variantName}" for "${group.name}"`, 'duplicate_variant');
      continue;
    }
    sizesSet.add(variantSizeKey);

    group.variants.push({
      rowNumber: row.rowNumber,
      variant_name: variantName,
      weight_value: row.pack_size,
      weight_unit: row.unit,
      stock_quantity: stockNum,
      mrp_price: mrp,
      offer_price: offerPrice,
      image_filename: row.image_filename,
      image_data_url: matchedImage?.dataUrl || null,
    });
    group.has_variants = group.variants.length > 1;
    validRowsCount += 1;
  }

  const groups = Array.from(groupsMap.values());
  const variantsCount = groups.reduce((s, g) => s + (g.has_variants ? g.variants.length : 0), 0);

  return {
    totalRows: rows.length,
    parentProductsCount: groups.length,
    variantsCount,
    validRowsCount,
    invalidRowsCount: errors.length,
    missingImagesCount,
    duplicateVariantsCount,
    invalidPricesCount,
    invalidStockCount,
    groups,
    errors,
  };
}

export function buildExcelErrorReportCsv(errors: ExcelRowError[]): string {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  const header = ['excel_row_number', 'product_name', 'brand', 'category', 'pack_size', 'unit', 'image_filename', 'error'];
  const lines = [
    header.join(','),
    ...errors.map((e) =>
      [e.rowNumber, e.product_name, e.brand, e.category, e.pack_size, e.unit, e.image_filename, e.error]
        .map(esc)
        .join(',')
    ),
  ];
  return lines.join('\n');
}
