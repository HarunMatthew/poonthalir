import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderArchive,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import type { Product } from '../../types';
import {
  buildFailedRowsCsv,
  buildSimpleCsvTemplate,
  extractImagesFromZip,
  parseSimpleProductCsv,
  type ExtractedZipImage,
  type ParsedSimpleCsvRow,
} from '../../lib/bulkCsvZip';
import {
  simpleBulkImportProducts,
  type SimpleBulkImportFailedRow,
} from '../../lib/dataService';
import { useToast } from '../../context/ToastContext';

interface AdminBulkUploadModalProps {
  existingProducts: Product[];
  onClose: () => void;
  onSuccess: () => Promise<void>;
}

const BATCH_SIZE = 5;

function downloadCsvFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function AdminBulkUploadModal({
  existingProducts,
  onClose,
  onSuccess,
}: AdminBulkUploadModalProps) {
  const { showToast } = useToast();

  const [csvName, setCsvName] = useState('');
  const [zipName, setZipName] = useState('');
  const [csvRows, setCsvRows] = useState<ParsedSimpleCsvRow[]>([]);
  const [zipImages, setZipImages] = useState<Map<string, ExtractedZipImage>>(new Map());
  const [skippedUnsafe, setSkippedUnsafe] = useState<string[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [readingFiles, setReadingFiles] = useState(false);

  const [importing, setImporting] = useState(false);
  const [batchProgress, setBatchProgress] = useState('');
  const [succeededCount, setSucceededCount] = useState<number | null>(null);
  const [failedRows, setFailedRows] = useState<SimpleBulkImportFailedRow[]>([]);

  const existingNamesSet = useMemo(
    () => new Set(existingProducts.map((p) => p.name.trim().toLowerCase())),
    [existingProducts]
  );

  const previewRows = useMemo(() => {
    const seenInCsv = new Set<string>();
    return csvRows.map((row) => {
      const nameKey = row.product_name.toLowerCase();
      const matchedImage = row.image_filename
        ? zipImages.get(row.image_filename.toLowerCase()) || null
        : null;

      let error: string | null = null;
      if (!row.product_name) {
        error = 'Missing product_name';
      } else if (!Number.isFinite(row.mrp) || row.mrp <= 0) {
        error = 'Invalid MRP (must be > 0)';
      } else if (!Number.isFinite(row.offer_price) || row.offer_price <= 0 || row.offer_price > row.mrp) {
        error = 'Invalid offer_price (must be > 0 and <= MRP)';
      } else if (existingNamesSet.has(nameKey)) {
        error = 'Duplicate product already exists';
      } else if (seenInCsv.has(nameKey)) {
        error = 'Duplicate product_name in CSV';
      } else if (!row.image_filename) {
        error = 'Missing image_filename';
      } else if (!matchedImage) {
        error = zipImages.size > 0 ? `Image "${row.image_filename}" not found in ZIP` : 'Upload ZIP with images';
      }

      if (row.product_name) {
        seenInCsv.add(nameKey);
      }

      return {
        ...row,
        matchedImage,
        error,
      };
    });
  }, [csvRows, zipImages, existingNamesSet]);

  const validRows = useMemo(() => previewRows.filter((r) => !r.error && r.matchedImage), [previewRows]);
  const invalidRows = useMemo(() => previewRows.filter((r) => Boolean(r.error)), [previewRows]);

  const handleCsvChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setSucceededCount(null);
    setFailedRows([]);
    try {
      const text = await file.text();
      const parsed = parseSimpleProductCsv(text);
      setCsvRows(parsed);
      setCsvName(file.name);
    } catch (err) {
      setCsvRows([]);
      setCsvName('');
      setParseError(err instanceof Error ? err.message : 'Unable to parse CSV file.');
    }
  };

  const handleZipChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setSucceededCount(null);
    setFailedRows([]);
    setReadingFiles(true);
    try {
      const { images, skippedUnsafe: skipped } = await extractImagesFromZip(file);
      setZipImages(images);
      setSkippedUnsafe(skipped);
      setZipName(file.name);
    } catch (err) {
      setZipImages(new Map());
      setSkippedUnsafe([]);
      setZipName('');
      setParseError(err instanceof Error ? err.message : 'Unable to read ZIP archive.');
    } finally {
      setReadingFiles(false);
    }
  };

  const handleImport = async () => {
    if (validRows.length === 0 || importing) return;
    setImporting(true);
    setSucceededCount(null);
    setFailedRows([]);

    const allFailed: SimpleBulkImportFailedRow[] = invalidRows.map((r) => ({
      rowNumber: r.rowNumber,
      image_filename: r.image_filename,
      product_name: r.product_name,
      mrp: r.mrpRaw,
      offer_price: r.offerPriceRaw,
      error: r.error || 'Validation failed',
    }));

    let importedTotal = 0;
    const totalBatches = Math.ceil(validRows.length / BATCH_SIZE);

    try {
      for (let i = 0; i < validRows.length; i += BATCH_SIZE) {
        const batchNum = Math.floor(i / BATCH_SIZE) + 1;
        setBatchProgress(`Importing batch ${batchNum} of ${totalBatches}...`);
        const chunk = validRows.slice(i, i + BATCH_SIZE).map((r) => ({
          rowNumber: r.rowNumber,
          image_filename: r.image_filename,
          product_name: r.product_name,
          mrp: r.mrp,
          offer_price: r.offer_price,
          image_data_url: r.matchedImage!.dataUrl,
        }));

        const res = await simpleBulkImportProducts(chunk);
        importedTotal += res.succeeded.length;
        allFailed.push(...res.failed);
      }

      setSucceededCount(importedTotal);
      setFailedRows(allFailed);

      if (importedTotal > 0) {
        await onSuccess();
        showToast('Bulk upload completed', 'success', `${importedTotal} product(s) imported.`);
      } else {
        showToast('No products imported', 'error', `${allFailed.length} row(s) failed.`);
      }
    } catch (err) {
      showToast('Bulk import failed', 'error', err instanceof Error ? err.message : 'Unexpected server error');
    } finally {
      setImporting(false);
      setBatchProgress('');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bulk Upload Products"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5"
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-[#151515] border border-[#D4AF37]/40 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#D4AF37]/20">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-[#D4AF37]" />
              Bulk Upload Products (CSV + ZIP)
            </h2>
            <p className="text-xs text-[#BDBDBD] mt-0.5">
              Required CSV columns: <code className="text-[#F5D76E]">image_filename, product_name, mrp, offer_price</code>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            aria-label="Close bulk upload"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#0B0B0B] text-[#BDBDBD] hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Step 1: Template & File Inputs */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/25 p-4">
            <div className="text-xs text-[#BDBDBD]">
              <p className="font-semibold text-white">1. Download the 4-column CSV template</p>
              <p className="mt-0.5">Discount % is calculated automatically from MRP and offer price.</p>
            </div>
            <button
              type="button"
              onClick={() => downloadCsvFile('poonthalir-bulk-products-template.csv', buildSimpleCsvTemplate())}
              className="inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/45 bg-[#151515] px-4 py-2 text-xs font-bold text-[#F5D76E] hover:bg-[#D4AF37] hover:text-[#0B0B0B] transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Download CSV Template
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block rounded-xl bg-[#0B0B0B] border border-dashed border-[#D4AF37]/40 p-4 cursor-pointer hover:border-[#F5D76E] transition-colors">
              <div className="flex items-center gap-3">
                <FileSpreadsheet className="h-6 w-6 text-[#D4AF37] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white">2. Select Products CSV</p>
                  <p className="text-[11px] text-[#BDBDBD] truncate">
                    {csvName ? `${csvName} (${csvRows.length} rows)` : 'Choose .csv file'}
                  </p>
                </div>
              </div>
              <input type="file" accept=".csv,text/csv" onChange={handleCsvChange} className="sr-only" disabled={importing} />
            </label>

            <label className="block rounded-xl bg-[#0B0B0B] border border-dashed border-[#D4AF37]/40 p-4 cursor-pointer hover:border-[#F5D76E] transition-colors">
              <div className="flex items-center gap-3">
                <FolderArchive className="h-6 w-6 text-[#D4AF37] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white">3. Select Product Images ZIP</p>
                  <p className="text-[11px] text-[#BDBDBD] truncate">
                    {readingFiles
                      ? 'Extracting ZIP images...'
                      : zipName
                      ? `${zipName} (${zipImages.size} images)`
                      : 'Choose .zip archive (max 50 MB)'}
                  </p>
                </div>
              </div>
              <input type="file" accept=".zip,application/zip" onChange={handleZipChange} className="sr-only" disabled={importing} />
            </label>
          </div>

          {parseError && (
            <div role="alert" className="rounded-xl bg-red-500/10 border border-red-500/35 px-4 py-3 text-xs text-red-200 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {parseError}
            </div>
          )}

          {skippedUnsafe.length > 0 && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/35 px-4 py-2.5 text-xs text-amber-200">
              Skipped {skippedUnsafe.length} unsafe/unsupported ZIP entry(s): {skippedUnsafe.slice(0, 5).join(', ')}
            </div>
          )}

          {/* Import Result Summary */}
          {succeededCount !== null && (
            <div className="rounded-xl bg-[#0B0B0B] border border-[#D4AF37]/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-4 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  Succeeded: {succeededCount}
                </span>
                <span className="inline-flex items-center gap-1.5 font-bold text-red-300">
                  <AlertTriangle className="h-4 w-4" />
                  Failed: {failedRows.length}
                </span>
              </div>
              {failedRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => downloadCsvFile('poonthalir-bulk-upload-errors.csv', buildFailedRowsCsv(failedRows))}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/40 bg-red-500/10 px-3.5 py-2 text-xs font-bold text-red-200 hover:bg-red-500/20"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Error CSV
                </button>
              )}
            </div>
          )}

          {/* Live Preview Table */}
          {previewRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-white">
                  Preview ({previewRows.length} rows)
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-emerald-400 font-semibold">Ready: {validRows.length}</span>
                  <span className="text-red-300 font-semibold">Issues: {invalidRows.length}</span>
                </div>
              </div>
              <div className="rounded-xl border border-[#D4AF37]/20 overflow-x-auto max-h-72 overflow-y-auto bg-[#0B0B0B]">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#151515] border-b border-[#D4AF37]/20 text-[10px] uppercase tracking-wider text-[#BDBDBD]">
                    <tr>
                      <th className="py-2.5 px-3">Row</th>
                      <th className="py-2.5 px-3">Image</th>
                      <th className="py-2.5 px-3">Product Name</th>
                      <th className="py-2.5 px-3">MRP</th>
                      <th className="py-2.5 px-3">Offer</th>
                      <th className="py-2.5 px-3">Discount</th>
                      <th className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {previewRows.map((row) => (
                      <tr key={row.rowNumber}>
                        <td className="py-2 px-3 text-[#BDBDBD]">{row.rowNumber}</td>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2">
                            {row.matchedImage ? (
                              <img
                                src={row.matchedImage.dataUrl}
                                alt={row.image_filename}
                                className="h-8 w-8 rounded-lg object-cover border border-[#D4AF37]/30 shrink-0"
                              />
                            ) : (
                              <div className="h-8 w-8 rounded-lg bg-red-500/10 border border-red-500/30 shrink-0" />
                            )}
                            <span className="text-[#BDBDBD] truncate max-w-[120px]">{row.image_filename || '—'}</span>
                          </div>
                        </td>
                        <td className="py-2 px-3 font-medium text-white">{row.product_name || '—'}</td>
                        <td className="py-2 px-3 text-[#BDBDBD]">₹{row.mrpRaw || '—'}</td>
                        <td className="py-2 px-3 font-bold text-[#F5D76E]">₹{row.offerPriceRaw || '—'}</td>
                        <td className="py-2 px-3 text-emerald-400">
                          {row.error ? '—' : `${row.discount_percentage}% OFF`}
                        </td>
                        <td className="py-2 px-3">
                          {row.error ? (
                            <span className="text-red-300 font-medium">{row.error}</span>
                          ) : (
                            <span className="text-emerald-400 font-semibold">Ready</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-4 border-t border-[#D4AF37]/20 bg-[#101010]">
          <span className="text-xs text-[#F5D76E]">{batchProgress}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={importing}
              className="rounded-xl border border-white/15 px-4 py-2.5 text-xs font-semibold text-[#BDBDBD] hover:text-white disabled:opacity-40"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleImport}
              disabled={importing || validRows.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-[#0B0B0B] hover:bg-[#F5D76E] disabled:opacity-45"
            >
              {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              Import {validRows.length} Product{validRows.length === 1 ? '' : 's'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

